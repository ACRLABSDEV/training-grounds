use serde::Serialize;

#[derive(Clone, Copy, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Effect {
    model: &'static str,
    summary: &'static str,
    effect: &'static str,
}

pub fn describe(field: &str) -> Effect {
    let modelled = "modelled";
    let omitted = "not modelled";
    let utility = "no effect on damage";
    let (model, summary, effect) = match field {
        "improvedHeroicStrike" => (modelled, "−1 rage per rank", "Heroic Strike costs 1 less rage per rank."),
        "deflection" => (utility, "+1% parry per rank", "Increases your chance to parry by 1% per rank."),
        "improvedRend" => (modelled, "+12/23/35% bleed", "Increases Rend damage by 12%, 23% or 35%."),
        "improvedCharge" => (modelled, "+3 rage per rank", "Charge generates 3 more rage per rank in practice."),
        "improvedTacticalMastery" => (modelled, "Keep +5 rage/rank", "Keep up to 5 more rage per rank when changing stance."),
        "improvedOverpower" => (modelled, "+25% crit per rank", "Adds 25% Overpower crit chance per rank."),
        "angerManagement" => (modelled, "0.3 rage per second", "Grants an average of 0.3 rage each second in combat."),
        "deepWounds" => (modelled, "Crits cause bleeds", "Critical strikes cause bleeding for 20% of average weapon damage per rank."),
        "spearingStrike" => (omitted, "75% weapon dmg", "Deals 75% weapon damage, doubled against giants, dragonkin and mounted targets."),
        "twohandedWeaponSpecialization" => (modelled, "+2% damage/rank", "Adds 2% two-handed melee damage per rank."),
        "impale" => (modelled, "+10% crit bonus", "Increases the critical damage bonus of abilities by 10% per rank."),
        "bloodthrill" => (omitted, "Rend aids Overpower", "Main-hand hits on a target with Rend have a 10% or 20% chance to enable Overpower."),
        "sweepingStrikes" => (omitted, "5 hits also cleave", "Your next five melee attacks also hit a nearby enemy."),
        "weaponmaster" => (modelled, "Crit, pierce or swing", "Per rank, axes and polearms gain 1% crit, maces and staves ignore 3% armor, and swords gain a 1% extra attack chance."),
        "improvedSlam" => (omitted, "Faster Slam", "Each rank cuts the cooldown by 2.5 seconds and the cast and global cooldown by 0.25 seconds. Slam no longer delays swings."),
        "improvedHamstring" => (utility, "Chance to root", "Hamstring has a 5% chance per rank to root the target for 5 seconds."),
        "mortalStrike" => (omitted, "Hit and halve healing", "Deals weapon damage plus a bonus and reduces healing received by 50% for 10 seconds."),
        "boomingVoice" => (omitted, "−5% shout cost/rank", "Expands shout range and cuts the rage cost of shouts and howls by 5% per rank."),
        "cruelty" => (modelled, "+1% crit per rank", "Adds 1% melee critical strike chance per rank."),
        "lingeringRage" => (modelled, "Delay decay +1s/rank", "Delays rage decay before the pull by 1 second per rank in practice."),
        "unbridledWrath" => (modelled, "Rage on melee hits", "Each rank adds a 12% chance to gain rage on a melee hit."),
        "furiousPrecision" => (modelled, "Off-hand hit +4–10%", "Increases off-hand hit chance by 4%, 7% or 10%."),
        "piercingHowl" => (utility, "50% slow for 6 sec", "Slows nearby enemies by 50% for 6 seconds."),
        "bloodCraze" => (utility, "Heal after heavy hits", "Regain 1% of max health per rank over 6 seconds after taking a crit or a hit over 20% of max health."),
        "enrage" => (modelled, "Hit taken boosts dmg", "Increases damage by 2% per rank when triggered. The simulator checks self-damaging explosives with a 25% chance."),
        "dualWieldSpecialization" => (modelled, "Off-hand dmg + rage", "Each rank adds 5% off-hand damage and 10% base off-hand rage. Bonus rage from critical strikes is unchanged."),
        "recklessSwings" => (modelled, "+5 rage for 4 hits", "The next four swings within 8 seconds each generate 5 extra rage."),
        "improvedExecute" => (modelled, "−3/5 rage", "Execute costs 3 or 5 less rage."),
        "improvedBerserkerRage" => (modelled, "+5 rage per rank", "Berserker Rage immediately grants 5 rage per rank."),
        "deathWish" => (modelled, "+20% dmg for 30s", "Increases physical damage by 20% for 30 seconds. The spell also grants fear immunity and increases incoming damage by 5%."),
        "goreDrinker" => (utility, "Melee hits heal", "Enrage, Berserker Rage, Bloodrage, Death Wish, Reckless Swings and Bloodthirst make subsequent melee attacks restore health."),
        "improvedIntercept" => (modelled, "−5s cooldown/rank", "Reduces the cooldown of Intercept by 5 seconds per rank in practice."),
        "improvedWhirlwind" => (modelled, "−1s, +15% per rank", "Each rank cuts the cooldown by 1 second and adds 15% damage to the closest enemy."),
        "flurry" => (modelled, "Crits grant haste", "Each rank grants 10% melee attack speed after a critical strike."),
        "bloodthirst" => (modelled, "45% of AP + 48", "Instantly deals 45% of attack power plus 48 damage at level 60."),
        "improvedBloodrage" => (modelled, "+25% rage per rank", "Increases all rage from Bloodrage by 25% per rank."),
        "shieldSpecialization" => (omitted, "Block for rage", "Each rank adds 1% block chance and a 20% chance to gain 5 rage on a block."),
        "ironWill" => (utility, "Stun/fear duration", "Changes the duration of stuns and fears. The reference text says shorter, but its rank data says longer."),
        "anticipation" => (utility, "+4 defense per rank", "Increases defense skill by 4 per rank."),
        "improvedRevenge" => (omitted, "+20% damage/rank", "Adds 20% Revenge damage per rank."),
        "improvedThunderClap" => (omitted, "−2 rage per rank", "Thunder Clap costs 2 less rage per rank."),
        "lastStand" => (utility, "+30% health", "Grants 30% more maximum health for 20 seconds."),
        "masterOfDefense" => (omitted, "Rage on avoidance", "With a shield, each rank adds a 50% chance to gain 5 rage on dodge or parry."),
        "improvedDisarm" => (utility, "−7/13/20s cooldown", "Reduces the cooldown of Disarm by 7, 13 or 20 seconds."),
        "defiance" => (utility, "+7/13/20% threat", "In Defensive Stance with a shield, increases threat by 7%, 13% or 20%."),
        "improvedSunderArmor" => (omitted, "−1 rage per rank", "Sunder Armor costs 1 less rage per rank."),
        "vanguard" => (modelled, "Defensive Charge", "Allows Charge out of combat in Defensive Stance in practice."),
        "improvedShieldBash" => (utility, "Chance to silence", "Each rank gives Shield Bash a 50% chance to silence for 3 seconds."),
        "improvedShieldWall" => (utility, "−5.5 min per rank", "Each rank reduces the cooldown of Shield Wall by 5.5 minutes."),
        "concussionBlow" => (utility, "Stun for 5 sec", "Stuns the target for 5 seconds."),
        "focusedRage" => (omitted, "−1 rage per rank", "Offensive abilities cost 1 less rage per rank."),
        "bastion" => (omitted, "+2% dmg with shield", "Each rank adds 2% damage while wearing a shield."),
        "shieldSlam" => (omitted, "Block adds damage", "Deals damage that scales with block value and has a 50% chance to dispel one magic effect."),
        _ => (omitted, "no description in the data", "no description in the data"),
    };
    Effect { model, summary, effect }
}
