use forever::data::db;
use crate::live::{TrainerConfig, lower_first};
use forever::reference;
use forever::setup::{CONSUMABLES, Race, Settings};
use crate::sim::Encounter;
use serde_json::{Value, json};

pub fn defaults(race: &str) -> Result<TrainerConfig, String> {
    let race = Race::parse(race).ok_or_else(|| format!("unknown race '{race}'"))?;
    let mut config = TrainerConfig::new(
        Settings {
            race,
            ..Settings::default()
        },
        reference::prebis_gear(),
        Encounter::default(),
    );
    config.rotation.starting_rage = 0.0;
    config.session.prepull_rage = true;
    config.session.starting_distance = Some(15.0);
    config.session.auto_prepull = false;
    config.session.repeat_heroic_strike_cancels = Some(false);
    config.session.stop_casting_clears_queue = Some(true);
    config.session.replace_queued_attack = Some(false);
    Ok(config)
}

fn label(key: &str) -> String {
    let title = match key {
        "duration" => "Fight length (seconds)",
        "variation" => "Fight length variation (seconds)",
        "targetLevel" => "Target level",
        "executeFraction" => "Execute phase (fraction of fight)",
        "mobType" => "Target type",
        "inFront" => "Attack from the front",
        "autoPrepull" => "Automatic pre-pull",
        "repeatHeroicStrikeCancels" => "Repeat to cancel a queued strike",
        "stopCastingClearsQueue" => "Stop Casting clears the queued attack",
        "replaceQueuedAttack" => "Replace the queued attack",
        "reaction" => "Reaction time (seconds)",
        "queueDelay" => "Heroic Strike queue delay (seconds)",
        "queueWindowMs" => "Spell queue window (ms)",
        "ownBattleShout" => "Cast my own Battle Shout",
        "battleShoutAp" => "Attack power from my Battle Shout",
        "raidBattleShout" => "Raid Battle Shout",
        "sunderHelp" => "Help apply Sunder Armor",
        "sunderArmor" => "Raid Sunder Armor",
        "heroicStrikeBonus" => "Bonus damage from Heroic Strike",
        "heroicStrikeThreshold" => "Minimum rage for Heroic Strike",
        "heroicStrikeDelayThreshold" => "Rage threshold for delayed Heroic Strike",
        "overpowerRageLimit" => "Maximum rage for Overpower",
        "rendRageLimit" => "Maximum rage for Rend",
        "hamstringNeedsDelayCheck" => "Only use Hamstring when other attacks can wait",
        "stanceSnapshot" => "Keep the previous stance bonus for 0.01 seconds",
        "might" => "Blessing of Might",
        "kings" => "Blessing of Kings",
        "graceOfAir" => "Grace of Air",
        "strengthOfEarth" => "Strength of Earth",
        "markOfTheWild" => "Mark of the Wild",
        "leaderOfThePack" => "Leader of the Pack",
        "faerieFire" => "Faerie Fire",
        "curseOfRecklessness" => "Curse of Recklessness",
        "exposeArmor" => "Expose Armor",
        "giftOfArthas" => "Gift of Arthas",
        "ragePotion" => "Rage potion",
        "sapper" => "Goblin Sapper Charge",
        "dynamiteName" => "Dynamite",
        "statItems" => "Consumables",
        "useOverpower" => "Use Overpower",
        "useRecklessness" => "Use Recklessness",
        "useHamstring" => "Use Hamstring",
        "useRend" => "Use Rend",
        _ => "",
    };
    if !title.is_empty() {
        return title.into();
    }
    let mut text = String::new();
    for ch in key.chars() {
        if ch.is_uppercase() {
            text.push(' ');
        }
        if text.is_empty() {
            text.push(ch.to_ascii_uppercase());
        } else {
            text.push(ch.to_ascii_lowercase());
        }
    }
    text.replace(" ap", " AP").replace(" ms", " (ms)")
}

fn choices(entries: &[(&str, &str)]) -> Value {
    entries
        .iter()
        .map(|(value, label)| json!({"value":value,"label":label}))
        .collect()
}

fn options(path: &str, default: &Value) -> Value {
    match path {
        "encounter.mobType" => choices(&[
            ("", "Unspecified"),
            ("beast", "Beast"),
            ("elemental", "Elemental"),
            ("mechanical", "Mechanical"),
            ("humanoid", "Humanoid"),
            ("demon", "Demon"),
            ("dragonkin", "Dragonkin"),
            ("undead", "Undead"),
        ]),
        "consumables.ragePotion" => choices(&[
            ("none", "None"),
            ("great", "Great Rage Potion"),
            ("mighty", "Mighty Rage Potion"),
        ]),
        "consumables.dynamiteName" => json!([
            {"value":"SAF-T Clever Dynamite","label":"SAF-T Clever Dynamite · 340–460","damage":"[340.0,460.0]"},
            {"value":"Ez-Thro Dynamite II","label":"Ez-Thro Dynamite II · 213–287","damage":"[213.0,287.0]"}
        ]),
        "consumables.dynamiteDamage" => {
            choices(&[("[340.0,460.0]", "340–460"), ("[213.0,287.0]", "213–287")])
        }
        "consumables.statItems" => {
            let mut presets = vec![
                json!({"value":default,"label":"Standard"}),
                json!({"value":"[]","label":"None"}),
                json!({"value":json!(reference::test_settings().consumables.stat_items).to_string(),"label":"Reference test"}),
            ];
            presets.extend(
                CONSUMABLES
                    .iter()
                    .map(|item| json!({"value":json!([item.name]).to_string(),"label":item.name,"category":item.group})),
            );
            Value::Array(presets)
        }
        _ => Value::Null,
    }
}

fn bounds(key: &str) -> Option<(f64, f64, f64)> {
    Some(match key {
        "might" | "strengthOfEarth" | "graceOfAir" => (0.0, 2.0, 1.0),
        "raidBattleShout" => (0.0, 3.0, 1.0),
        "battleShoutAp" => (9.0, 169.0, 1.0),
        "heroicStrikeBonus" => (11.0, 157.0, 1.0),
        "startingDistance" => (0.0, 100.0, 0.1),
        "startingRage" | "heroicStrikeDelayThreshold"
        | "heroicStrikeThreshold" | "overpowerRageLimit" | "rendRageLimit" => (0.0, 100.0, 1.0),
        "reaction" => (0.01, 5.0, 0.001),
        "queueDelay" => (0.0, 5.0, 0.01),
        "queueWindowMs" => (0.0, 400.0, 1.0),
        "duration" => (1.0, 600.0, 0.01),
        "variation" => (0.0, 299.5, 0.01),
        "executeFraction" => (0.0, 1.0, 0.01),
        "targetLevel" => (57.0, 63.0, 1.0),
        "targetArmor" => (0.0, 25000.0, 1.0),
        _ => return None,
    })
}

pub fn validate(config: &TrainerConfig) -> Result<(), String> {
    let data = serde_json::to_value(config).map_err(|e| e.to_string())?;
    for group in ["buffs", "debuffs", "consumables", "rotation", "encounter", "session"] {
        for (key, value) in data[group].as_object().ok_or_else(|| format!("missing {group}"))? {
            let Some(number) = value.as_f64() else { continue };
            let (min, max, step) = bounds(key).ok_or_else(|| format!("Missing range for {key}"))?;
            if !(min..=max).contains(&number) {
                return Err(format!("{} must be {min} to {max}.", label(key)));
            }
            if step == 1.0 && number.fract() != 0.0 {
                return Err(format!("{} must be a whole number from {min} to {max}.", label(key)));
            }
        }
    }
    let e = &config.encounter;
    if e.duration + 1e-10 < 1.0 + e.variation || e.duration + e.variation > 600.0 + 1e-10 {
        return Err("Fight length with variation must stay between 1 and 600 seconds.".into());
    }
    Ok(())
}

pub fn fields() -> Result<Vec<Value>, String> {
    let config = serde_json::to_value(defaults("Orc")?).map_err(|e| e.to_string())?;
    let mut fields = vec![];
    for group in [
        "buffs",
        "debuffs",
        "consumables",
        "rotation",
        "encounter",
        "session",
    ] {
        for (key, value) in config[group]
            .as_object()
            .ok_or_else(|| format!("missing {group}"))?
        {
            let path = format!("{group}.{key}");
            if matches!(path.as_str(), "encounter.events" | "session.prepullRage") {
                continue;
            }
            let mut field = json!({"group":group,"path":path,"label":label(key)});
            if value.is_boolean() {
                field["type"] = json!("boolean");
            } else if value.is_number() {
                field["type"] = json!("number");
                let (min, max, step) = bounds(key).ok_or_else(|| format!("Missing range for {path}"))?;
                field["min"] = json!(min);
                field["max"] = json!(max);
                field["step"] = json!(step);
            } else {
                field["type"] = json!("choice");
                field["choices"] = options(&path, value);
            }
            if let Some(help) = match key.as_str() {
                "faerieFire" | "curseOfRecklessness" => Some("Faerie Fire and Curse of Recklessness share one 505 armor reduction. Either provides the full effect."),
                "might" => Some("Off, +112 or +133 attack power."),
                "graceOfAir" => Some("Off, +77 or +89 agility."),
                "strengthOfEarth" => Some("Off, +42 or +53 strength."),
                "raidBattleShout" => Some("Off, +115, +139 or +169 attack power. Only the stronger shout applies."),
                "inFront" => Some("Start in front of the target. Move behind it to avoid parries."),
                "ragePotion" => Some("Practice and its estimate use the potion on your bar. A different rank is a hypothetical comparison. None disables both."),
                "prepull" => Some("Use the scripted opener before the pull in both the demonstration and the damage estimate."),
                "autoPrepull" => Some("Prepare and pull for me. Leave off to press my own opener."),
                "repeatHeroicStrikeCancels" => Some("Trainer input preference. Off holds Heroic Strike and Cleave through wheel rolls. On lets repeats cancel either. A button press still toggles Cleave."),
                "stopCastingClearsQueue" => Some("Stop Casting interrupts Slam. Turn this on to also clear a queued Heroic Strike or Cleave."),
                "replaceQueuedAttack" => Some("Let Heroic Strike replace Cleave and vice versa when you have enough rage."),
                "startingDistance" => Some("Starts below 3.5 yards begin at 3.5 yards from the dummy’s center. In combat you can run through the stationary dummy. Charge or Intercept from 8–25 yards."),
                "startingRage" => Some("You and the script start preparation with this much rage."),
                "battleShoutAp" => Some("At level 60, the trained shout gives 115 AP and the manual gives 139. Three pieces of Wrath add 30."),
                "heroicStrikeBonus" => Some("At level 60, rank 8 adds 138 damage and rank 9 adds 157."),
                "targetArmor" => Some("Before reductions. Damage reduction caps at 75% with 16,500 armor after reductions."),
                "duration" => Some("Practice fights run for 1 to 600 seconds including variation."),
                "variation" => Some("Seconds above or below the fight length."),
                "queueDelay" => Some(
                    "Scripted Heroic Strike queue delay in seconds. Live presses queue immediately.",
                ),
                "reaction" => Some("The script and the damage estimate use the same reaction time in seconds."),
                _ => None,
            } {
                field["help"] = json!(help);
            }
            fields.push(field);
        }
    }
    Ok(fields)
}

pub fn catalog() -> Value {
    use crate::character::enchants;
    let database = db();
    let mut items = database.items.values().collect::<Vec<_>>();
    items.sort_unstable_by_key(|i| i.id);
    let items: Vec<_> = items
        .into_iter()
        .map(|i| {
            json!({
                "id": i.id, "name": i.name, "slot": lower_first(i.slot),
                "itemLevel": i.ilvl, "quality": i.quality.to_string(),
                "enchantTypes": enchants::types(i),
                "stats": i.stats.iter().chain(i.pseudo.iter()).collect::<std::collections::BTreeMap<_, _>>(),
                "weapon": i.weapon.as_ref().map(|w| json!({"min":w.min,"max":w.max,"speed":w.speed}))
            })
        })
        .collect();
    let mut enchants = vec![];
    for e in &database.enchants {
        for slot in std::iter::once(e.slot)
            .chain(e.extra_slots.iter().copied())
            .flatten()
        {
            enchants.push(json!({
                "id":e.effect_id, "name":e.name.as_deref().unwrap_or(""), "slot":lower_first(slot),
                "type":enchants::kind(e), "effect":enchants::effect(e.effect_id),
                "forWarrior":e.class_allowlist.is_empty() || e.class_allowlist.contains(&1)
            }));
        }
    }
    let races = crate::character::races();
    json!({"items":items,"enchants":enchants,
        "races":races.iter().map(|race| &race["label"]).collect::<Vec<_>>(),
        "raceDetails":races, "talentTrees":crate::character::trees(), "talentPoints":51})
}
