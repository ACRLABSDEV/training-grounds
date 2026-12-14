use forever::setup::Race;
use forever::talents::Talents;
use serde_json::{Value, json};

pub fn learned(t: &Talents, id: &str) -> bool {
    match id {
        "bloodthirst" => t.bloodthirst > 0,
        "death_wish" => t.death_wish > 0,
        "reckless_swings" => t.reckless_swings > 0,
        _ => true,
    }
}

pub fn races() -> Vec<Value> {
    use Race::*;
    let skyborne = "+2% haste and 5% more damage against elementals.";
    [
        (Human, "Human", "+1% critical strike chance.", None),
        (Dwarf, "Dwarf", "+1% hit and spell hit. Deals 5% more damage against beasts.", None),
        (NightElf, "Night Elf", "Elune’s Light grants +10% crit for 15 seconds every 3 minutes.", Some("Elune's Light")),
        (Gnome, "Gnome", "Eureka! grants 10% more ability damage and 10% lower rage costs for 8 seconds every 2 minutes. The simulator does not model it.", None),
        (HighOrderSkyborne, "High Order Skyborne", skyborne, None),
        (Orc, "Orc", "Blood Fury grants +10% attack power for 15 seconds every 2 minutes.", Some("Blood Fury")),
        (Undead, "Undead", "On hit, Touch of the Grave has a 20% chance to deal 5% of your health as damage, with a 15 second cooldown.", Some("Touch of the Grave")),
        (Tauren, "Tauren", "Only base attributes affect this simulation.", None),
        (Troll, "Troll", "Berserking grants +10% haste for 15 seconds every 3 minutes. Trolls also deal 5% more damage against beasts.", Some("Berserking")),
        (WindshaperSkyborne, "Windshaper Skyborne", skyborne, None),
    ].into_iter().map(|(race,label,effect,ability)| json!({
        "value":format!("{race:?}"), "label":label, "effect":effect, "ability":ability, "passive":race==Undead
    })).collect()
}

mod effects;
pub mod enchants;

use serde::{Deserialize, Serialize};
use std::sync::OnceLock;

#[derive(Deserialize, Serialize)]
pub struct Tree {
    name: String,
    talents: Vec<Talent>,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct Talent {
    order: usize,
    name: String,
    field_name: String,
    spell_id: u32,
    row: u8,
    column: u8,
    max_rank: u8,
    required_points: u8,
    #[serde(skip_serializing_if = "Option::is_none")]
    prerequisite: Option<usize>,
    #[serde(flatten, skip_deserializing)]
    description: effects::Effect,
}

pub fn trees() -> &'static [Tree] {
    #[derive(Deserialize)]
    struct Data {
        trees: Vec<Tree>,
    }
    static DATA: OnceLock<Data> = OnceLock::new();
    &DATA.get_or_init(|| {
        let mut data: Data = serde_json::from_str(include_str!("character/warrior.json"))
            .expect("invalid warrior talent catalog");
        for tree in &mut data.trees {
            for t in &mut tree.talents {
                t.description = effects::describe(&t.field_name);
            }
        }
        data
    }).trees
}

#[derive(Serialize)]
pub struct Rank {
    locked: Option<String>,
    stranded: Option<String>,
}

#[derive(Serialize)]
pub struct Plan {
    trees: Vec<Vec<Rank>>,
    pub warning: Option<String>,
    reasons: Vec<String>,
}

fn locks(tree: &Tree, ranks: &[u8]) -> Vec<Option<String>> {
    let mut locks: Vec<Option<String>> = Vec::with_capacity(tree.talents.len());
    let mut row = 0;
    let mut above = 0;
    let mut eligible = 0;
    for talent in &tree.talents {
        if talent.row != row {
            row = talent.row;
            above = eligible;
        }
        let mut missing = Vec::new();
        if above < talent.required_points {
            missing.push(format!(
                "{} {} points in earlier rows ({} eligible)", talent.required_points, tree.name, above
            ));
        }
        if let Some(p) = talent.prerequisite {
            let parent = &tree.talents[p];
            if locks[p].is_some() || ranks[p] < parent.max_rank {
                missing.push(format!("{} at {}/{}", parent.name, parent.max_rank, parent.max_rank));
            }
        }
        if missing.is_empty() {
            eligible += ranks[talent.order];
            locks.push(None);
        } else {
            locks.push(Some(format!("{} requires {}.", talent.name, missing.join(" and "))));
        }
    }
    locks
}

pub fn plan(code: &str) -> Result<Plan, String> {
    Talents::parse(code)?;
    let mut codes = code.split('-');
    let mut warnings = Vec::new();
    let mut state = Vec::new();
    for tree in trees() {
        let mut ranks: Vec<u8> = codes.next().unwrap_or_default().bytes().map(|b| b - b'0').collect();
        ranks.resize(tree.talents.len(), 0);
        let locked = locks(tree, &ranks);
        let mut nodes = Vec::new();
        for (i, reason) in locked.iter().enumerate() {
            let mut stranded = None;
            if ranks[i] > 0 {
                if let Some(reason) = reason {
                    warnings.push(reason.clone());
                } else {
                    ranks[i] -= 1;
                    let after = locks(tree, &ranks);
                    stranded = after.into_iter().enumerate().find_map(|(j, reason)| {
                        if ranks[j] > 0 && locked[j].is_none() { reason } else { None }
                    });
                    ranks[i] += 1;
                }
            }
            nodes.push(Rank { locked: reason.clone(), stranded });
        }
        state.push(nodes);
    }
    Ok(Plan {
        trees: state,
        warning: (!warnings.is_empty()).then(|| format!("This build is not legal in the game. {}", warnings.join(" "))),
        reasons: warnings,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn catalog_matches_parser_boundaries() {
        for race in races() {
            assert_eq!(
                Race::parse(race["label"].as_str().unwrap()),
                Race::parse(race["value"].as_str().unwrap())
            );
            assert!(Race::parse(race["label"].as_str().unwrap()).is_some());
        }
        for (tree, rows) in trees().iter().enumerate() {
            let mut prefix = "-".repeat(tree);
            for (index, talent) in rows.talents.iter().enumerate() {
                assert_eq!(talent.order, index);
                assert!(Talents::parse(&format!("{prefix}{}", talent.max_rank)).is_ok());
                assert!(Talents::parse(&format!("{prefix}{}", talent.max_rank + 1)).is_err());
                prefix.push('0');
            }
            assert!(Talents::parse(&format!("{prefix}1")).is_err());
        }
        let arms = Talents::parse("30303213002").unwrap();
        assert!(!learned(&arms, "bloodthirst"));
        assert!(learned(&arms, "whirlwind"));
    }

    #[test]
    fn bloodthirst_needs_the_row_and_death_wish() {
        let short = plan("-0505300451221001").unwrap();
        assert!(short.trees[1][17].locked.as_ref().unwrap().contains("29 eligible"));
        assert!(plan("-0505300451221002").unwrap().trees[1][17].locked.is_none());
        assert!(plan("-05053004512200023").unwrap().trees[1][17].locked.as_ref().unwrap().contains("Death Wish"));
        let odd = plan("00000000000-000000000000000001").unwrap();
        let message = odd.warning.unwrap();
        for word in ["not legal in the game", "Bloodthirst", "30 Fury", "Death Wish at 1/1"] {
            assert!(message.contains(word));
        }
        assert!(odd.trees[1][17].stranded.is_none());
    }

    #[test]
    fn removals_cannot_strand_other_points() {
        let default = plan(forever::talents::FURY_DUAL_WIELD).unwrap();
        assert!(default.warning.is_none());
        let fury = &default.trees[1];
        assert!(fury[12].stranded.as_ref().unwrap().contains("Bloodthirst"));
        assert!(fury[1].stranded.as_ref().unwrap().contains("Unbridled Wrath"));
        assert!(fury[16].stranded.is_none());
        let minimum = plan("-050530045122100201").unwrap();
        assert!(minimum.trees[1][15].stranded.as_ref().unwrap().contains("Bloodthirst"));
        assert!(minimum.trees[1][17].stranded.is_none());
    }

    #[test]
    fn broken_points_unlock_nothing_and_can_be_repaired() {
        let broken = plan("35203003002").unwrap();
        let impale = broken.trees[0][10].locked.as_ref().unwrap();
        assert!(impale.contains("13 eligible"));
        assert!(impale.contains("Deep Wounds"));
        assert!(plan("35303003002").unwrap().warning.is_none());
        assert!(plan("--24400002").unwrap().warning.unwrap().contains("Shield Specialization"));
        assert!(plan("30003213002-250530055122100231").unwrap().warning.is_some());
        assert!(plan("-050530045122100239").is_err());
    }
}
