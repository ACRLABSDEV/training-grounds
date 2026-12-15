use super::{AuraView, LiveSession};
use crate::setup::{CONSUMABLES, ConsumableDef};
use crate::sim::{WINDFURY_AP, WINDFURY_CHANCE};

#[derive(Clone, Debug, Default)]
pub(super) struct Applied {
    player: Vec<AuraView>,
    target: Vec<AuraView>,
    minor: Vec<AuraView>,
    raid_shout: Option<(f64, AuraView)>,
    off_hand_stone: Option<AuraView>,
}

fn permanent(setting: &'static str, name: impl Into<String>) -> AuraView {
    AuraView {
        id: format!("setting:{setting}"),
        name: name.into(),
        remaining: None,
        stacks: 1,
        setting: Some(setting),
    }
}

fn active_items(names: &[String]) -> Vec<&'static ConsumableDef> {
    let mut items: Vec<&ConsumableDef> = Vec::new();
    for name in names {
        if let Some(item) = CONSUMABLES
            .iter()
            .find(|c| c.name.eq_ignore_ascii_case(name))
            && !items.iter().any(|other| other.group == item.group)
        {
            items.push(item);
        }
    }
    items
}

fn consumable(item: &ConsumableDef, shared_crit: bool) -> AuraView {
    let stats = item
        .stats
        .iter()
        .map(|&(key, value)| {
            let unit = match key {
                "str" => " strength",
                "agi" => " agility",
                "sta" => " stamina",
                "ap" => " AP",
                "elixirCritPct" if shared_crit => "% crit, shared",
                "elixirCritPct" | "meleeCritPct" => "% crit",
                "meleeHitPct" => "% hit",
                "expertisePct" => "% expertise",
                "meleeHastePct" => "% haste",
                _ => return format!("{value:+} {key}"),
            };
            format!("{value:+}{unit}")
        })
        .collect::<Vec<_>>()
        .join(", ");
    let mut row = permanent("consumables.statItems", format!("{} ({stats})", item.name));
    row.id.push(':');
    row.id.push_str(item.name);
    row
}

impl Applied {
    fn new(session: &LiveSession) -> Self {
        let mut rows = Self::default();
        let p = &session.sim.p;
        let b = &session.config.buffs;
        if b.kings {
            rows.player.push(permanent(
                "buffs.kings",
                "Blessing of Kings (+10% strength, agility, stamina)",
            ));
        }
        if b.might > 0 {
            let ap = [0, 112, 133][b.might.min(2) as usize];
            rows.player.push(permanent(
                "buffs.might",
                format!("Blessing of Might (+{ap} AP)"),
            ));
        }
        if b.mark_of_the_wild {
            rows.player.push(permanent(
                "buffs.markOfTheWild",
                "Mark of the Wild (+16 strength, agility, stamina)",
            ));
        }
        if b.fortitude {
            rows.player.push(permanent(
                "buffs.fortitude",
                "Power Word: Fortitude (+70 stamina)",
            ));
        }
        if b.strength_of_earth > 0 {
            let strength = [0, 42, 53][b.strength_of_earth.min(2) as usize];
            rows.player.push(permanent(
                "buffs.strengthOfEarth",
                format!("Strength of Earth (+{strength} strength)"),
            ));
        }
        if b.grace_of_air > 0 {
            let agility = [0, 77, 89][b.grace_of_air.min(2) as usize];
            rows.player.push(permanent(
                "buffs.graceOfAir",
                format!("Grace of Air (+{agility} agility)"),
            ));
        }
        if p.has_windfury {
            let chance = WINDFURY_CHANCE * 100.0;
            rows.player.push(permanent(
                "buffs.windfury",
                format!("Windfury Totem ({chance}% extra attack, +{WINDFURY_AP} AP)"),
            ));
        }
        if b.leader_of_the_pack {
            rows.player.push(permanent(
                "buffs.leaderOfThePack",
                "Leader of the Pack (+3% crit)",
            ));
        }
        if b.raid_battle_shout > 0 {
            let ap = [0.0, 115.0, 139.0, 169.0][b.raid_battle_shout.min(3) as usize];
            rows.raid_shout = Some((
                ap,
                permanent(
                    "buffs.raidBattleShout",
                    format!("Raid Battle Shout (+{ap} AP)"),
                ),
            ));
        }
        let c = &session.config.consumables;
        let items = active_items(&c.stat_items);
        let shared_crit = items
            .iter()
            .filter(|item| item.stats.iter().any(|&(key, _)| key == "elixirCritPct"))
            .count()
            > 1;
        rows.player
            .extend(items.into_iter().map(|item| consumable(item, shared_crit)));
        if c.main_hand_stone && p.mh.item_id != 0 {
            rows.player.push(permanent(
                "consumables.mainHandStone",
                "Main-hand stone (+8 damage)",
            ));
        }
        if c.off_hand_stone {
            rows.off_hand_stone = Some(permanent(
                "consumables.offHandStone",
                "Off-hand stone (+8 damage)",
            ));
        }
        let d = &session.config.debuffs;
        if p.target.expose_armor {
            rows.target.push(permanent(
                "debuffs.exposeArmor",
                "Expose Armor (−2250 armor)",
            ));
        }
        if p.target.flat_phys_taken > 0.0 {
            rows.target.push(permanent(
                "debuffs.giftOfArthas",
                format!(
                    "Gift of Arthas (+{} physical damage)",
                    p.target.flat_phys_taken
                ),
            ));
        }
        let shared = if d.faerie_fire && d.curse_of_recklessness {
            ", shared"
        } else {
            ""
        };
        for (enabled, path, name) in [
            (d.faerie_fire, "debuffs.faerieFire", "Faerie Fire"),
            (
                d.curse_of_recklessness,
                "debuffs.curseOfRecklessness",
                "Curse of Recklessness",
            ),
        ] {
            if enabled {
                rows.minor.push(permanent(
                    path,
                    format!("{name} (−{} armor{shared})", p.target.minor_armor),
                ));
            }
        }
        rows
    }
}

impl LiveSession {
    pub(super) fn settings_auras(&self, own: &mut Vec<AuraView>, other: &mut Vec<AuraView>) {
        let rows = self.settings.get_or_init(|| Applied::new(self));
        let s = &self.sim;
        if let Some((ap, raid)) = &rows.raid_shout {
            let personal = own.iter().position(|a| a.id == "battle_shout");
            if personal.is_none() || *ap > s.p.opts.battle_shout_ap {
                if let Some(index) = personal {
                    own.remove(index);
                }
                own.push(raid.clone());
            }
        }
        own.extend_from_slice(&rows.player);
        if s.p.oh.is_some()
            && let Some(stone) = &rows.off_hand_stone
        {
            own.push(stone.clone());
        }
        if s.p.target.raid_sunder
            && let Some(sunder) = other.iter_mut().find(|a| a.id == "sunder_armor")
        {
            sunder.setting = Some("debuffs.sunderArmor");
        }
        other.extend_from_slice(&rows.target);
        if s.sunder_stacks > 0
            && let Some(expose) = other
                .iter_mut()
                .find(|a| a.setting == Some("debuffs.exposeArmor"))
        {
            expose.name = "Expose Armor (−2250 armor, shared)".into();
        }
        if !s.p.minor_armor_buffs.iter().any(|&i| {
            -s.p.buffs[i].target_armor * f64::from(s.auras[i].stacks) > s.p.target.minor_armor
        }) {
            other.extend_from_slice(&rows.minor);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::live::{Mode, PressOutcome, TrainerConfig};
    use crate::reference::{test_gear, test_settings};
    use crate::setup::{Buffs, Consumables, Debuffs};
    use crate::sim::Encounter;
    use crate::stats::Add;
    use serde_json::json;

    fn config() -> TrainerConfig {
        let mut c = TrainerConfig::new(
            test_settings(),
            test_gear(),
            Encounter {
                duration: 30.0,
                variation: 0.0,
                execute_fraction: 0.2,
            },
        );
        c.session.starting_distance = Some(15.0);
        c.session.auto_prepull = false;
        c.session.prepull_rage = true;
        c.rotation.prepull = false;
        c.rotation.starting_rage = 50.0;
        c
    }

    fn session(c: TrainerConfig) -> LiveSession {
        LiveSession::new(c, 42, Mode::Manual).unwrap()
    }

    fn row<'a>(rows: &'a [AuraView], key: &str) -> &'a AuraView {
        let mut matches = rows.iter().filter(|a| a.setting == Some(key));
        let first = matches.next().unwrap_or_else(|| panic!("missing {key}"));
        assert!(matches.next().is_none(), "duplicate {key}");
        assert_eq!(first.remaining, None);
        first
    }

    #[test]
    fn raid_rows_report_the_engine_ranks_and_current_sunder_stacks() {
        let mut c = config();
        c.buffs.might = 2;
        c.buffs.strength_of_earth = 2;
        c.buffs.grace_of_air = 2;
        let mut bare = c.clone();
        bare.buffs = Buffs::none();
        bare.debuffs = Debuffs::none();
        let control = session(bare);
        let mut s = session(c);
        let frame = s.snapshot();
        assert_eq!(json!(frame.auras), json!(frame.world.actors[0].auras));
        assert_eq!(
            json!(frame.target_auras),
            json!(frame.world.actors[1].auras)
        );
        for (path, bonus) in [
            ("buffs.kings", "+10%"),
            ("buffs.might", "+133 AP"),
            ("buffs.markOfTheWild", "+16"),
            ("buffs.fortitude", "+70 stamina"),
            ("buffs.strengthOfEarth", "+53 strength"),
            ("buffs.graceOfAir", "+89 agility"),
            ("buffs.leaderOfThePack", "+3% crit"),
            ("buffs.windfury", "20% extra attack"),
            ("buffs.raidBattleShout", "+115 AP"),
        ] {
            assert!(row(&frame.auras, path).name.contains(bonus));
        }
        for (stat, difference) in [
            (Add::Str, 69.0),
            (Add::Agi, 105.0),
            (Add::Sta, 86.0),
            (Add::Ap, 248.0),
            (Add::CritPct, 3.0),
        ] {
            assert_eq!(s.sim.cur.get(stat) - control.sim.cur.get(stat), difference);
        }
        assert!(!frame.target_auras.iter().any(|a| a.id == "sunder_armor"));
        for path in ["debuffs.faerieFire", "debuffs.curseOfRecklessness"] {
            assert!(
                row(&frame.target_auras, path)
                    .name
                    .contains("505 armor, shared")
            );
        }
        assert_eq!(s.sim.p.target.minor_armor, 505.0);
        assert!(
            row(&frame.target_auras, "debuffs.giftOfArthas")
                .name
                .contains("+8")
        );
        s.start();
        let frame = s.snapshot();
        assert_eq!(row(&frame.target_auras, "debuffs.sunderArmor").stacks, 1);
        assert!(
            row(&frame.target_auras, "debuffs.exposeArmor")
                .name
                .contains("shared")
        );
        s.advance(6.0);
        assert_eq!(
            row(&s.snapshot().target_auras, "debuffs.sunderArmor").stacks,
            5
        );
        assert!(
            control
                .snapshot()
                .target_auras
                .iter()
                .all(|a| a.setting.is_none())
        );
    }

    #[test]
    fn first_usable_item_per_group_and_only_one_crit_bonus_match_player_stats() {
        let mut c = config();
        c.consumables = Consumables::none();
        let control = session(c.clone());
        c.consumables.stat_items = [
            "elixir of the grizzly",
            "Juju Power",
            "Elixir of the Mongoose",
            "Smoked Desert Dumplings",
            "Bear Bruscitti",
        ]
        .map(String::from)
        .to_vec();
        let s = session(c);
        let frame = s.snapshot();
        let items: Vec<_> = frame
            .auras
            .iter()
            .filter(|a| a.setting == Some("consumables.statItems"))
            .collect();
        assert_eq!(items.len(), 3);
        assert_eq!(
            items[0].name,
            "Elixir of the Grizzly (+25 strength, +2% crit, shared)"
        );
        assert_eq!(
            items[1].name,
            "Elixir of the Mongoose (+25 agility, +2% crit, shared)"
        );
        assert_eq!(items[2].name, "Smoked Desert Dumplings (+20 strength)");
        assert!(items.iter().all(|a| a.stacks == 1 && a.remaining.is_none()));
        assert_ne!(items[0].id, items[1].id);
        for (stat, difference) in [(Add::Str, 45.0), (Add::Agi, 25.0), (Add::CritPct, 2.0)] {
            assert_eq!(s.sim.cur.get(stat) - control.sim.cur.get(stat), difference);
        }
    }

    #[test]
    fn stronger_shout_replaces_the_other_then_falls_back_at_real_expiry() {
        for (rank, personal, differential) in [(1, 169.0, 54.0), (3, 115.0, 0.0)] {
            let mut c = config();
            c.buffs.raid_battle_shout = rank;
            c.rotation.own_battle_shout = true;
            c.rotation.battle_shout_ap = personal;
            let mut s = session(c);
            let initial = s.sim.cur.get(Add::Ap);
            let raid = row(&s.snapshot().auras, "buffs.raidBattleShout")
                .name
                .clone();
            assert_eq!(s.press("battle_shout").outcome, PressOutcome::Cast);
            assert_eq!(s.sim.cur.get(Add::Ap) - initial, differential);
            let frame = s.snapshot();
            let shouts: Vec<_> = frame
                .auras
                .iter()
                .filter(|a| a.name.contains("Battle Shout"))
                .collect();
            assert_eq!(shouts.len(), 1);
            if differential > 0.0 {
                assert_eq!(shouts[0].id, "battle_shout");
                assert_eq!(shouts[0].remaining, Some(180.0));
            } else {
                assert_eq!(shouts[0].name, raid);
            }
            s.advance(180.0);
            assert_eq!(s.sim.cur.get(Add::Ap), initial);
            assert_eq!(row(&s.snapshot().auras, "buffs.raidBattleShout").name, raid);
        }
    }

    #[test]
    fn stone_rows_follow_equipped_weapons_and_exclude_unarmed_slots() {
        let mut c = config();
        c.consumables.main_hand_stone = false;
        c.consumables.off_hand_stone = false;
        let control = session(c.clone());
        c.consumables.main_hand_stone = true;
        c.consumables.off_hand_stone = true;
        let mut s = session(c.clone());
        let frame = s.snapshot();
        assert_eq!(s.sim.p.mh.min - control.sim.p.mh.min, 8.0);
        assert_eq!(
            s.sim.p.oh.as_ref().unwrap().max - control.sim.p.oh.as_ref().unwrap().max,
            8.0
        );
        row(&frame.auras, "consumables.mainHandStone");
        row(&frame.auras, "consumables.offHandStone");
        s.start();
        assert_eq!(
            s.press("equip_immovable_object").outcome,
            PressOutcome::Cast
        );
        assert!(
            !s.snapshot()
                .auras
                .iter()
                .any(|a| a.setting == Some("consumables.offHandStone"))
        );
        s.advance(1.5);
        assert_eq!(s.press("equip_frostbite").outcome, PressOutcome::Cast);
        row(&s.snapshot().auras, "consumables.offHandStone");
        c.gear.clear();
        let unarmed = session(c);
        assert!(
            !unarmed
                .snapshot()
                .auras
                .iter()
                .any(|a| a.setting.is_some_and(|k| k.ends_with("HandStone")))
        );
    }

    #[test]
    fn reading_settings_never_advances_dice_or_applies_instant_consumables() {
        let mut c = config();
        c.rotation.prepull = true;
        for seed in [1, 7, 42, 101] {
            let build = || LiveSession::new(c.clone(), seed, Mode::Autopilot).unwrap();
            let mut observed = build();
            let mut untouched = build();
            for _ in 0..40 {
                let frame = observed.snapshot();
                assert!(frame.auras.iter().all(|a| !matches!(
                    a.setting,
                    Some("consumables.ragePotion" | "consumables.sapper" | "consumables.dynamite")
                )));
                assert_eq!(json!(observed.advance(1.0)), json!(untouched.advance(1.0)));
            }
            assert!(untouched.settings.get().is_none());
            assert_eq!(
                json!(observed.finish().tally),
                json!(untouched.finish().tally)
            );
        }
    }
}
