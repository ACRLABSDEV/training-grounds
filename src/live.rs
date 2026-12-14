use super::*;
use serde::Deserialize;
use std::collections::BTreeMap;
use std::rc::Rc;

pub const VERSION: &str = env!("CARGO_PKG_VERSION");

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Mode {
    Manual,
    Autopilot,
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq, PartialOrd, Ord)]
#[serde(rename_all = "snake_case")]
pub enum DenyReason {
    Gcd,
    Cooldown,
    Rage,
    Stance,
    OutOfRange,
    InCombat,
    Traveling,
    NoOnUse,
    SwingQueued,
    Unavailable,
    NotModeled,
    NotStarted,
    FightOver,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum PressOutcome {
    Cast,
    Queued,
    Denied,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
pub struct PressResult {
    pub t: f64,
    pub command: String,
    pub outcome: PressOutcome,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<DenyReason>,
    #[serde(rename = "clearedSwing", skip_serializing_if = "Option::is_none")]
    pub cleared_swing: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(
    tag = "kind",
    rename_all = "lowercase",
    rename_all_fields = "camelCase"
)]
pub enum CombatEvent {
    Damage {
        t: f64,
        source: &'static str,
        label: &'static str,
        amount: f64,
        outcome: Outcome,
        #[serde(skip_serializing_if = "Option::is_none")]
        hand: Option<&'static str>,
    },
    Cast {
        t: f64,
        command: String,
        queued: bool,
    },
    Aura {
        t: f64,
        id: String,
        name: String,
        change: &'static str,
        on: &'static str,
    },
    Stance {
        t: f64,
        to: Stance,
        rage_lost: f64,
    },
    Phase {
        t: f64,
        phase: &'static str,
    },
    Denied {
        t: f64,
        command: String,
        reason: DenyReason,
    },
}

const SOURCE_IDS: [&str; N_SRC] = [
    "mh_white",
    "oh_white",
    "heroic_strike",
    "bloodthirst",
    "whirlwind_mh",
    "whirlwind_oh",
    "execute",
    "overpower",
    "hamstring",
    "rend",
    "deep_wounds",
    "windfury",
    "extra_attack",
    "item_proc",
    "explosive",
];

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum Command {
    Charge,
    Intercept,
    Walk,
    StartAttack,
    StopAttack,
    StopCasting,
    Bloodthirst,
    Whirlwind,
    Execute,
    Overpower,
    Hamstring,
    Rend,
    Sunder,
    HeroicStrike,
    Cleave,
    Stance(Stance),
    Bloodrage,
    BerserkerRage,
    DeathWish,
    RecklessSwings,
    Recklessness,
    BattleShout,
    Use(usize),
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CommandInfo {
    pub id: String,
    pub name: String,
    pub kind: &'static str,
    pub spell_names: Vec<String>,
    pub on_gcd: bool,
    pub rage_cost: Option<f64>,
    pub stances: Option<Vec<Stance>>,
    pub cooldown: f64,
    #[serde(skip)]
    action: Command,
}

impl Command {
    fn melee(self) -> bool {
        matches!(
            self,
            Self::Bloodthirst
                | Self::Whirlwind
                | Self::Execute
                | Self::Overpower
                | Self::Hamstring
                | Self::Rend
                | Self::Sunder
        )
    }

    fn id(self) -> String {
        match self {
            Self::Charge => "charge",
            Self::Intercept => "intercept",
            Self::Walk => "walk",
            Self::StartAttack => "start_attack",
            Self::StopAttack => "stop_attack",
            Self::StopCasting => "stop_casting",
            Self::Bloodthirst => "bloodthirst",
            Self::Whirlwind => "whirlwind",
            Self::Execute => "execute",
            Self::Overpower => "overpower",
            Self::Hamstring => "hamstring",
            Self::Rend => "rend",
            Self::Sunder => "sunder_armor",
            Self::HeroicStrike => "heroic_strike",
            Self::Cleave => "cleave",
            Self::Stance(Stance::Battle) => "battle_stance",
            Self::Stance(Stance::Defensive) => "defensive_stance",
            Self::Stance(Stance::Berserker) => "berserker_stance",
            Self::Bloodrage => "bloodrage",
            Self::BerserkerRage => "berserker_rage",
            Self::DeathWish => "death_wish",
            Self::RecklessSwings => "reckless_swings",
            Self::Recklessness => "recklessness",
            Self::BattleShout => "battle_shout",
            Self::Use(i) => return format!("use_{i}"),
        }
        .into()
    }

    fn info(self, p: &Player) -> CommandInfo {
        let id = self.id();
        let name = match self {
            Self::Use(i) => p.on_use[i].name.clone(),
            _ => id
                .split('_')
                .map(|s| s[..1].to_uppercase() + &s[1..])
                .collect::<Vec<_>>()
                .join(" "),
        };
        let kind = match self {
            Self::Use(_)
                if !matches!(name.as_str(), "Blood Fury" | "Berserking" | "Elune's Light") =>
            {
                "item"
            }
            Self::Use(_)
            | Self::DeathWish
            | Self::Recklessness
            | Self::RecklessSwings
            | Self::Bloodrage
            | Self::BerserkerRage => "cooldown",
            Self::Stance(_) => "stance",
            Self::HeroicStrike | Self::Cleave => "attack",
            _ => "ability",
        };
        CommandInfo {
            id,
            spell_names: match self {
                Self::StartAttack => vec![name.clone(), "startattack".into(), "Attack".into()],
                Self::StopAttack => vec![name.clone(), "stopattack".into()],
                Self::StopCasting => vec![name.clone(), "stopcasting".into()],
                _ => vec![name.clone()],
            },
            name,
            kind,
            action: self,
            on_gcd: self.on_gcd(p),
            rage_cost: (!matches!(self, Self::Use(_) | Self::Stance(_))).then(|| self.cost(p)),
            stances: match self {
                Self::Charge => Some(vec![Stance::Battle]),
                Self::Rend => Some(vec![Stance::Battle, Stance::Defensive]),
                Self::Hamstring | Self::Execute => Some(vec![Stance::Battle, Stance::Berserker]),
                _ => self.required_stance().map(|s| vec![s]),
            },
            cooldown: self.cooldown(p),
        }
    }
}

pub fn commands(p: &Player) -> Vec<CommandInfo> {
    use Command::*;
    [
        Bloodthirst,
        Whirlwind,
        Execute,
        Overpower,
        Hamstring,
        Rend,
        Sunder,
        HeroicStrike,
        Cleave,
        Stance(super::Stance::Battle),
        Stance(super::Stance::Defensive),
        Stance(super::Stance::Berserker),
        Bloodrage,
        BerserkerRage,
        DeathWish,
        RecklessSwings,
        Recklessness,
        BattleShout,
        Charge,
        Intercept,
        Walk,
        StartAttack,
        StopAttack,
        StopCasting,
    ]
    .into_iter()
    .chain((0..p.on_use.len()).map(Use))
    .map(|c| c.info(p))
    .collect()
}

fn target(def: &BuffDef) -> bool {
    def.target_armor != 0.0 || def.target_phys_taken_pct != 0.0 || def.target_flat_taken != 0.0
}

#[derive(Clone, Default)]
pub(super) struct Trace {
    pub defensive: Option<usize>,
    pub berserker_rage: Option<usize>,
    pub cleave_queued: bool,
    attack_stopped: bool,
    replace_queued_attack: bool,
    pub cleave: [f64; 3],
    pub events: Vec<CombatEvent>,
    pub windows: u32,
    pub gcd_total: f64,
    manual: bool,
    queued: bool,
    last: Option<Command>,
    death_wishes: u32,
    advising: bool,
}

impl Recorder for Trace {
    fn trace(&mut self) -> Option<&mut Trace> {
        Some(self)
    }
    fn manual(&self) -> bool {
        self.manual
    }
    fn auto_attacking(&self) -> bool {
        !self.attack_stopped
    }
}

impl Trace {
    pub fn decision(&mut self, c: Command) {
        if self.advising {
            self.last = Some(c);
        }
    }
    pub fn cast(&mut self, t: f64, c: Command) {
        self.decision(c);
        if !self.advising {
            if c == Command::DeathWish {
                self.death_wishes += 1;
            }
            self.events.push(CombatEvent::Cast {
                t,
                command: c.id(),
                queued: self.queued || matches!(c, Command::HeroicStrike | Command::Cleave),
            });
        }
    }
    pub fn damage(&mut self, t: f64, src: Src, amount: f64, outcome: Outcome) {
        let hand = match src {
            Src::OhWhite | Src::WhirlwindOh => Some("off"),
            Src::MhWhite
            | Src::WhirlwindMh
            | Src::Windfury
            | Src::ExtraAttack
            | Src::HeroicStrike => Some("main"),
            _ => None,
        };
        self.events.push(CombatEvent::Damage {
            t,
            source: SOURCE_IDS[src as usize],
            label: SRC_NAMES[src as usize],
            amount,
            outcome,
            hand,
        });
    }
    pub fn aura(&mut self, t: f64, i: usize, def: &BuffDef, change: &'static str) {
        self.events.push(CombatEvent::Aura {
            t: t.max(0.0),
            id: format!("buff_{i}"),
            name: def.name.clone(),
            on: if target(def) { "target" } else { "self" },
            change,
        });
    }
    pub fn effect(&mut self, t: f64, id: &str, name: &str, on: &'static str, change: &'static str) {
        self.events.push(CombatEvent::Aura {
            t,
            id: id.into(),
            name: name.into(),
            on,
            change,
        });
    }
}

use crate::data::GEAR_SLOTS;
use crate::setup::{
    Buffs, Consumables, Debuffs, Gear, Piece, Race, RagePotion, Settings, build_player, empty_gear,
};

#[derive(Serialize, Deserialize)]
#[serde(remote = "Buffs", rename_all = "camelCase", deny_unknown_fields)]
struct BuffConfig {
    kings: bool,
    might: u8,
    mark_of_the_wild: bool,
    fortitude: bool,
    strength_of_earth: u8,
    grace_of_air: u8,
    windfury: bool,
    leader_of_the_pack: bool,
    raid_battle_shout: u8,
}

#[derive(Serialize, Deserialize)]
#[serde(remote = "Debuffs", rename_all = "camelCase", deny_unknown_fields)]
struct DebuffConfig {
    sunder_armor: bool,
    expose_armor: bool,
    faerie_fire: bool,
    curse_of_recklessness: bool,
    gift_of_arthas: bool,
}

mod json_string {
    use serde::{Deserialize, Deserializer, Serialize, Serializer, de::DeserializeOwned};
    pub fn serialize<T: Serialize, S: Serializer>(value: &T, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&serde_json::to_string(value).map_err(serde::ser::Error::custom)?)
    }
    pub fn deserialize<'de, T: DeserializeOwned, D: Deserializer<'de>>(
        d: D,
    ) -> Result<T, D::Error> {
        serde_json::from_str(&String::deserialize(d)?).map_err(serde::de::Error::custom)
    }
}

fn read_potion<'de, D: serde::Deserializer<'de>>(d: D) -> Result<RagePotion, D::Error> {
    #[derive(Deserialize)]
    #[serde(untagged)]
    enum Choice {
        Current(RagePotion),
        Legacy(bool),
    }
    Ok(match Choice::deserialize(d)? {
        Choice::Current(potion) => potion,
        Choice::Legacy(true) => RagePotion::Mighty,
        Choice::Legacy(false) => RagePotion::None,
    })
}

#[derive(Serialize, Deserialize)]
#[serde(remote = "Consumables", rename_all = "camelCase", deny_unknown_fields)]
struct ConsumableConfig {
    #[serde(with = "json_string")]
    stat_items: Vec<String>,
    main_hand_stone: bool,
    off_hand_stone: bool,
    #[serde(alias = "mightyRagePotion", deserialize_with = "read_potion")]
    rage_potion: RagePotion,
    dynamite: bool,
    dynamite_name: String,
    #[serde(with = "json_string")]
    dynamite_damage: (f64, f64),
    sapper: bool,
}

#[derive(Serialize, Deserialize)]
#[serde(remote = "Options", rename_all = "camelCase", deny_unknown_fields)]
struct RotationConfig {
    starting_rage: f64,
    queue_delay: f64,
    reaction: f64,
    stance_snapshot: bool,
    use_overpower: bool,
    use_rend: bool,
    use_hamstring: bool,
    use_recklessness: bool,
    prepull: bool,
    in_front: bool,
    own_battle_shout: bool,
    sunder_help: bool,
    heroic_strike_bonus: f64,
    battle_shout_ap: f64,
    heroic_strike_threshold: f64,
    heroic_strike_delay_threshold: f64,
    overpower_rage_limit: f64,
    rend_rage_limit: f64,
    hamstring_needs_delay_check: bool,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct GearEntry {
    pub slot: String,
    pub id: u32,
    pub enchant: u32,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct EncounterConfig {
    pub duration: f64,
    pub variation: f64,
    pub execute_fraction: f64,
    pub target_level: u32,
    pub target_armor: f64,
    pub mob_type: Option<String>,
    pub in_front: bool,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SessionConfig {
    pub queue_window_ms: f64,
    pub auto_prepull: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub starting_distance: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub repeat_heroic_strike_cancels: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub stop_casting_clears_queue: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub replace_queued_attack: Option<bool>,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct TrainerConfig {
    pub race: String,
    pub talents: String,
    pub gear: Vec<GearEntry>,
    #[serde(with = "BuffConfig")]
    pub buffs: Buffs,
    #[serde(with = "DebuffConfig")]
    pub debuffs: Debuffs,
    #[serde(with = "ConsumableConfig")]
    pub consumables: Consumables,
    #[serde(with = "RotationConfig")]
    pub rotation: Options,
    pub encounter: EncounterConfig,
    pub session: SessionConfig,
}

pub fn lower_first(value: impl std::fmt::Debug) -> String {
    let mut s = format!("{value:?}");
    s[..1].make_ascii_lowercase();
    s
}

impl TrainerConfig {
    fn vanguard(&self) -> bool {
        self.talents
            .split('-')
            .nth(2)
            .and_then(|tree| tree.as_bytes().get(11))
            == Some(&b'1')
    }

    pub fn available_commands(&self, player: &Player) -> Vec<CommandInfo> {
        let mut list = commands(player);
        if self.vanguard()
            && let Some(c) = list.iter_mut().find(|c| c.action == Command::Charge)
        {
            c.stances = Some(vec![Stance::Battle, Stance::Defensive]);
        }
        list
    }

    pub fn new(settings: Settings, gear: Gear, enc: Encounter) -> Self {
        let gear = GEAR_SLOTS
            .iter()
            .filter_map(|slot| {
                let piece = gear[*slot as usize]?;
                Some(GearEntry {
                    slot: lower_first(slot),
                    id: piece.item,
                    enchant: piece.enchant,
                })
            })
            .collect();
        Self {
            race: format!("{:?}", settings.race),
            talents: settings.talents,
            gear,
            buffs: settings.buffs,
            debuffs: settings.debuffs,
            consumables: settings.consumables,
            encounter: EncounterConfig {
                duration: enc.duration,
                variation: enc.variation,
                execute_fraction: enc.execute_fraction,
                target_level: settings.target_level,
                target_armor: settings.target_armor,
                mob_type: settings.mob_type,
                in_front: settings.opts.in_front,
            },
            session: SessionConfig {
                queue_window_ms: 400.0,
                auto_prepull: settings.opts.prepull,
                starting_distance: None,
                repeat_heroic_strike_cancels: None,
                stop_casting_clears_queue: None,
                replace_queued_attack: None,
            },
            rotation: settings.opts,
        }
    }

    pub fn build(&self) -> Result<(Player, Encounter), String> {
        self.build_for(Mode::Autopilot)
    }

    pub fn build_for(&self, mode: Mode) -> Result<(Player, Encounter), String> {
        if self
            .session
            .starting_distance
            .is_some_and(|d| !(0.0..=100.0).contains(&d))
        {
            return Err("Starting distance must be between 0 and 100 yards".into());
        }
        let e = &self.encounter;
        if !e.duration.is_finite() || e.duration <= 0.0 || !(0.0..e.duration).contains(&e.variation)
        {
            return Err(
                "encounter.duration must be positive and greater than nonnegative variation".into(),
            );
        }
        if !(0.0..=1.0).contains(&e.execute_fraction) {
            return Err("executeFraction must be in [0,1]".into());
        }
        if e.target_level == 0 || e.target_level > i32::MAX as u32 || e.target_armor < 0.0 {
            return Err("invalid targetLevel or targetArmor".into());
        }
        if self.rotation.reaction < 0.001 || !self.rotation.reaction.is_finite() {
            return Err("rotation.reaction must be at least 0.001 seconds".into());
        }
        if self.rotation.queue_delay < 0.0 || self.session.queue_window_ms < 0.0 {
            return Err("queueDelay and queueWindowMs must be nonnegative".into());
        }
        let (lo, hi) = self.consumables.dynamite_damage;
        if lo < 0.0 || hi < lo {
            return Err("dynamiteDamage requires nonnegative [min,max]".into());
        }
        let mut gear = empty_gear();
        for entry in &self.gear {
            let index = GEAR_SLOTS
                .iter()
                .position(|s| lower_first(s) == entry.slot)
                .ok_or_else(|| format!("unknown gear slot '{}'", entry.slot))?;
            if gear[index].is_some() {
                return Err(format!("duplicate gear slot '{}'", entry.slot));
            }
            gear[index] = Some(Piece {
                item: entry.id,
                enchant: entry.enchant,
            });
        }
        let mut opts = self.rotation.clone();
        if self.session.starting_distance.is_none() {
            opts.prepull &= self.session.auto_prepull;
        }
        opts.in_front |= e.in_front;
        let settings = Settings {
            race: Race::parse(&self.race).ok_or_else(|| format!("unknown race '{}'", self.race))?,
            talents: self.talents.clone(),
            buffs: self.buffs.clone(),
            debuffs: self.debuffs.clone(),
            consumables: self.consumables.clone(),
            opts,
            target_level: e.target_level,
            target_armor: e.target_armor,
            mob_type: e.mob_type.clone().filter(|m| !m.is_empty()),
            ..Settings::default()
        };
        let mut player = build_player(&settings, &gear)?;
        for entry in self
            .gear
            .iter()
            .filter(|g| matches!(g.slot.as_str(), "trinket1" | "trinket2"))
        {
            let Some(item) = crate::data::db().item(entry.id) else {
                continue;
            };
            if player.on_use.iter().any(|u| u.name == item.name) {
                continue;
            }
            for effect in &item.effects {
                let (ap, duration, cooldown, shared, cast_time) = match effect.spell {
                    Some(25891) => (280.0, 20.0, 120.0, 20.0, 0.0),
                    Some(28777) => (260.0, 20.0, 120.0, 20.0, 0.0),
                    Some(363881) => (0.0, 5.0, 360.0, 60.0, 5.0),
                    _ => continue,
                };
                player
                    .warnings
                    .retain(|w| !w.starts_with(&format!("{}:", item.name)));
                if cast_time > 0.0 {
                    player.warnings.push("Diamond Flask models the channel and potion lockout. Healing and a possible Strength bonus are excluded.".into());
                }
                let buff = player.add_buff(BuffDef {
                    name: item.name.clone(),
                    duration,
                    stats: StatBlock::default().with(Add::Ap, ap),
                    ..BuffDef::default()
                });
                player.on_use.push(OnUse {
                    name: item.name.clone(),
                    cooldown,
                    duration,
                    cast_time,
                    shared_lockout: shared,
                    lock_group: if cast_time > 0.0 {
                        LOCK_NONE
                    } else {
                        LOCK_TRINKET
                    },
                    off_gcd: true,
                    action: Action::Buff(buff),
                    policy: UsePolicy::AlignEnd,
                });
                break;
            }
        }
        if mode == Mode::Manual {
            let alternate = match self.consumables.rage_potion {
                RagePotion::Mighty => RagePotion::Great,
                RagePotion::Great => RagePotion::Mighty,
                RagePotion::None => RagePotion::None,
            };
            alternate.add_to(&mut player);
        }
        Ok((
            player,
            Encounter {
                duration: e.duration,
                variation: e.variation,
                execute_fraction: e.execute_fraction,
            },
        ))
    }
}

#[derive(Debug, Serialize, Deserialize)]
pub struct SourceLine {
    pub source: String,
    pub label: String,
    pub damage: f64,
    pub count: f64,
    pub crits: f64,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct NamedCount {
    pub name: String,
    pub count: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub damage: Option<f64>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TallySummary {
    pub seconds: f64,
    pub damage: f64,
    pub dps: f64,
    pub sources: Vec<SourceLine>,
    pub procs: Vec<NamedCount>,
    pub uses: Vec<NamedCount>,
    pub utility: Vec<NamedCount>,
    pub rage_gained: f64,
    pub rage_wasted: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rage_source: Option<String>,
    pub flurry_uptime: f64,
    pub enrage_uptime: f64,
    pub battle_stance_share: f64,
}

impl TallySummary {
    pub fn from_tally(p: &Player, t: &Tally, fights: u32) -> Self {
        let n = fights as f64;
        let damage = t.damage.iter().sum::<f64>() / n;
        let ratio = |v: f64| if t.seconds > 0.0 { v / t.seconds } else { 0.0 };
        let sources = (0..N_SRC)
            .map(|i| SourceLine {
                source: SOURCE_IDS[i].into(),
                label: SRC_NAMES[i].into(),
                damage: t.damage[i] / n,
                count: t.count[i] / n,
                crits: t.crits[i] / n,
            })
            .collect();
        let named = |name: &str, count: f64, damage: Option<f64>| NamedCount {
            name: name.into(),
            count: count / n,
            damage: damage.map(|v| v / n),
        };
        let procs = p
            .procs
            .iter()
            .enumerate()
            .map(|(i, pr)| named(&pr.name, t.proc_count[i], Some(t.proc_damage[i])))
            .collect();
        let uses = p
            .on_use
            .iter()
            .enumerate()
            .map(|(i, u)| {
                named(
                    &u.name,
                    t.use_count[i],
                    Some(t.proc_damage[p.procs.len() + i]),
                )
            })
            .collect();
        let utility = [
            "Reckless Swings",
            "Bloodrage",
            "Berserker Rage",
            "Sunder Armor",
            "Stance changes",
            "Rage lost on stance changes",
            "Rend",
            "Heroic Strike queues",
            "Battle Shout",
        ]
        .into_iter()
        .zip(t.utility_casts)
        .chain(std::iter::once((
            "Explosives",
            p.on_use
                .iter()
                .zip(&t.use_count)
                .filter(|(u, _)| matches!(u.action, Action::Explosive { .. }))
                .map(|(_, count)| count)
                .sum(),
        )))
        .map(|(name, count)| named(name, count, None))
        .collect();
        Self {
            seconds: t.seconds / n,
            damage,
            dps: ratio(damage * n),
            sources,
            procs,
            uses,
            utility,
            rage_gained: t.rage_gained / n,
            rage_wasted: t.rage_wasted / n,
            rage_source: None,
            flurry_uptime: ratio(t.flurry_uptime),
            enrage_uptime: ratio(t.enrage_uptime),
            battle_stance_share: ratio(t.battle_stance_time),
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Decision {
    pub t: f64,
    pub pressed: String,
    pub advised: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct Windows {
    pub opened: u32,
    pub used: u32,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StanceChanges {
    pub count: u32,
    pub rage_lost: f64,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
pub struct Interval {
    pub start: f64,
    pub end: f64,
}

fn extend_interval(list: &mut Vec<Interval>, start: f64, end: f64) {
    if let Some(prev) = list.last_mut()
        && prev.end == start
    {
        prev.end = end;
    } else {
        list.push(Interval { start, end });
    }
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
pub struct Lane {
    pub command: String,
    pub name: String,
    pub casts: Vec<f64>,
    pub ready: Vec<Interval>,
    pub advised: Vec<Interval>,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CombatSample {
    pub t: f64,
    pub rage: f64,
    pub damage: f64,
    pub wasted: f64,
    pub swap_loss: f64,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Timeline {
    pub execute_at: f64,
    pub lanes: Vec<Lane>,
    pub samples: Vec<CombatSample>,
    pub dodges: Vec<Interval>,
    #[serde(default)]
    pub denied_at_release: Vec<PressResult>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pull_at: Option<f64>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub prep_presses: Vec<PressResult>,
}

impl Timeline {
    fn measure(
        &mut self,
        s: &LiveSim,
        commands: &[CommandInfo],
        to: f64,
        advised: Option<Command>,
        moving: bool,
    ) {
        for (lane, info) in self.lanes.iter_mut().zip(commands) {
            if matches!(
                info.action,
                Command::Charge | Command::Intercept | Command::Walk
                    | Command::StartAttack | Command::StopAttack | Command::StopCasting
            ) || moving && info.action.melee()
            {
                continue;
            }
            if s.cast_time(info.action, s.t).is_ok() {
                extend_interval(&mut lane.ready, s.t, to);
            }
            if Some(info.action) == advised {
                extend_interval(&mut lane.advised, s.t, to);
            }
        }
    }

    fn record(&mut self, s: &LiveSim, from: usize) {
        for event in &s.recorder.events[from..] {
            if let CombatEvent::Cast { t, command, .. } = event {
                if let Some(lane) = self.lanes.iter_mut().find(|l| l.command == *command) {
                    lane.casts.push(*t);
                }
                if command == "overpower"
                    && let Some(window) = self.dodges.last_mut()
                {
                    window.end = window.end.min(*t);
                }
            }
        }
        if s.op_exp > s.t && s.op_gained == s.t {
            if let Some(window) = self.dodges.last_mut()
                && window.end > s.t
            {
                window.end = s.op_exp.min(s.end);
            } else {
                self.dodges.push(Interval {
                    start: s.t,
                    end: s.op_exp.min(s.end),
                });
            }
        }
        let sample = CombatSample {
            t: s.t,
            rage: s.rage,
            damage: s.dmg,
            wasted: s.tally.rage_wasted,
            swap_loss: s.tally.utility_casts[5],
        };
        if self.samples.last().is_none_or(|prev| {
            prev.rage != sample.rage
                || prev.damage != sample.damage
                || prev.wasted != sample.wasted
                || prev.swap_loss != sample.swap_loss
        }) {
            self.samples.push(sample);
        }
    }
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionReport {
    pub engine_version: String,
    pub config: TrainerConfig,
    pub seed: u64,
    pub mode: Mode,
    pub tally: TallySummary,
    pub presses: Vec<PressResult>,
    pub denied_by_reason: BTreeMap<DenyReason, u32>,
    pub gcd_idle_seconds: f64,
    pub castable_idle_seconds: f64,
    #[serde(default)]
    pub idle_by_command: BTreeMap<String, f64>,
    #[serde(default)]
    pub timeline: Option<Timeline>,
    pub overpower_windows: Windows,
    pub stance_changes: StanceChanges,
    pub decisions: Vec<Decision>,
    pub agreement: Option<f64>,
    #[serde(default)]
    pub warnings: Vec<String>,
}

#[derive(Debug, Serialize)]
pub struct Timer {
    pub remaining: f64,
    pub total: f64,
}
#[derive(Debug, Serialize)]
pub struct Swing {
    pub main: Timer,
    pub off: Option<Timer>,
}
#[derive(Debug, Serialize)]
pub struct AuraView {
    pub id: String,
    pub name: String,
    pub remaining: Option<f64>,
    pub stacks: u32,
}
#[derive(Debug, Serialize)]
pub struct CommandState {
    pub usable: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<DenyReason>,
    pub cooldown: Timer,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot<'a> {
    pub phase: &'static str,
    pub elapsed: f64,
    pub distance: f64,
    pub travel: Option<Travel>,
    pub t: f64,
    pub duration: f64,
    pub started: bool,
    pub finished: bool,
    pub rage: f64,
    pub stance: Stance,
    pub gcd: Timer,
    pub cast_remaining: f64,
    pub swing: Swing,
    pub auto_attacking: bool,
    pub heroic_strike_queued: bool,
    pub cleave_queued: bool,
    pub overpower_window: f64,
    pub in_execute: bool,
    pub target_health_pct: f64,
    pub attack_power: f64,
    pub damage: f64,
    pub dps: f64,
    pub commands: BTreeMap<&'a str, CommandState>,
    pub auras: Vec<AuraView>,
    pub target_auras: Vec<AuraView>,
    pub warnings: &'a [String],
}

type LiveSim = Engine<Rc<Player>, Trace>;

impl LiveSim {
    fn ready_at(&self, c: Command) -> f64 {
        match c {
            Command::Bloodthirst => self.bt_ready,
            Command::Whirlwind => self.ww_ready,
            Command::Overpower => self.op_ready,
            Command::Stance(_) => self.stance_ready,
            Command::Bloodrage => self.bloodrage_ready,
            Command::BerserkerRage => self.berserker_rage_ready,
            Command::DeathWish => self.death_wish_ready,
            Command::RecklessSwings => self.reckless_swings_ready,
            Command::Recklessness => self.recklessness_ready,
            Command::HeroicStrike | Command::Cleave => self.hs_icd,
            Command::Use(i) => self.use_ready[i].max(self.group_lock[self.p.on_use[i].lock_group]),
            _ => -INF,
        }
    }

    fn cast_time(&self, c: Command, deadline: f64) -> Result<f64, DenyReason> {
        let gcd = if c.on_gcd(&self.p) { self.gcd } else { self.t };
        if gcd > deadline {
            return Err(DenyReason::Gcd);
        }
        if c.required_stance().is_some_and(|s| self.stance != s)
            || c == Command::Rend && self.stance == Stance::Berserker
            || matches!(c, Command::Execute | Command::Hamstring)
                && self.stance == Stance::Defensive
        {
            return Err(DenyReason::Stance);
        }
        if matches!(c, Command::HeroicStrike | Command::Cleave)
            && !self.recorder.replace_queued_attack
            && (self.hs_queued || self.hs_pending != INF || self.recorder.cleave_queued)
        {
            return Err(DenyReason::SwingQueued);
        }
        let ready = self.ready_at(c);
        if ready > deadline || self.cast_until > self.t {
            return Err(DenyReason::Cooldown);
        }
        let talent = &self.p.talents;
        let available = match c {
            Command::Overpower => self.op_exp > self.t,
            Command::Execute => self.in_execute(),
            Command::Stance(to) => to != self.stance,
            Command::Bloodthirst => talent.bloodthirst > 0,
            Command::DeathWish => talent.death_wish > 0,
            Command::RecklessSwings => talent.reckless_swings > 0,
            _ => true,
        };
        if !available {
            return Err(DenyReason::Unavailable);
        }
        if self.rage < c.cost(&self.p) {
            return Err(DenyReason::Rage);
        }
        Ok(self.t.max(gcd).max(ready))
    }

    fn start_attack(&mut self) {
        if self.recorder.attack_stopped {
            self.recorder.attack_stopped = false;
            let after_press = self.t.next_up();
            self.mh_at = self.mh_at.max(after_press);
            self.oh_at = self.oh_at.max(after_press);
        }
    }

    fn clear_swing(&mut self) -> Option<String> {
        let removed = if self.hs_queued || self.hs_pending.is_finite() {
            Some(Command::HeroicStrike.id())
        } else if self.recorder.cleave_queued {
            Some(Command::Cleave.id())
        } else {
            None
        };
        self.hs_queued = false;
        self.hs_pending = INF;
        self.recorder.cleave_queued = false;
        removed
    }

    fn manual_cast(&mut self, c: Command, queued: bool) {
        self.recorder.queued = queued;
        match c {
            Command::Walk | Command::Charge | Command::Intercept => unreachable!(),
            Command::StartAttack | Command::StopAttack | Command::StopCasting => unreachable!(),
            Command::Bloodthirst => self.cast_bloodthirst(),
            Command::Whirlwind => self.cast_whirlwind(),
            Command::Execute => self.cast_execute(c.cost(&self.p)),
            Command::Overpower => self.cast_overpower(),
            Command::Hamstring => self.cast_hamstring(),
            Command::Rend => self.cast_rend(),
            Command::Sunder => self.cast_sunder(),
            Command::HeroicStrike => self.queue_heroic_strike(0.0),
            Command::Cleave => self.recorder.cleave_queued = true,
            Command::Stance(to) => self.swap_stance(to),
            Command::Bloodrage => self.cast_bloodrage(),
            Command::BerserkerRage => self.cast_berserker_rage(),
            Command::DeathWish => self.cast_death_wish(),
            Command::RecklessSwings => self.cast_reckless_swings(),
            Command::Recklessness => self.cast_recklessness(),
            Command::BattleShout => self.cast_battle_shout(),
            Command::Use(i) => self.use_item(i),
        }
        self.flush_extra();
        self.recorder.queued = false;
    }

    fn advice_at(&self, t: f64, process_event: bool) -> Option<Command> {
        if t < self.cast_until || t < self.gcd {
            return None;
        }
        let mut copy = self.clone();
        copy.t = t;
        copy.recorder = Trace {
            defensive: self.recorder.defensive,
            attack_stopped: self.recorder.attack_stopped,
            advising: true,
            manual: true,
            ..Trace::default()
        };
        if process_event {
            copy.step();
        }
        copy.use_ready.fill(INF);
        copy.bloodrage_ready = INF;
        copy.in_rot = true;
        while copy.next_action() {
            if let Some(c) = copy.recorder.last.take()
                && c.on_gcd(&copy.p)
            {
                return Some(c);
            }
        }
        None
    }

    fn measured_step(&mut self, commands: &[CommandInfo], decisions: &mut Vec<Decision>) {
        if self.recorder.manual || !self.gcd_free() {
            self.step();
            return;
        }
        let advised = self.advice_at(self.t, true);
        let start = self.recorder.events.len();
        self.step();
        for event in &self.recorder.events[start..] {
            if let CombatEvent::Cast { t, command, .. } = event
                && commands.iter().any(|c| c.on_gcd && c.id == *command)
            {
                decisions.push(Decision {
                    t: *t,
                    pressed: command.clone(),
                    advised: advised.map(Command::id),
                });
            }
        }
    }

    fn aura_views(&self) -> (Vec<AuraView>, Vec<AuraView>) {
        let mut own = Vec::new();
        let mut other = Vec::new();
        let view = |id: String, name: &str, expiry: f64, stacks: u32| AuraView {
            id,
            name: name.into(),
            remaining: expiry.is_finite().then_some((expiry - self.t).max(0.0)),
            stacks,
        };
        for (i, a) in self.auras.iter().enumerate() {
            if a.stacks == 0 {
                continue;
            }
            let def = &self.p.buffs[i];
            let row = view(
                format!("buff_{i}"),
                &def.name,
                a.expires,
                a.charges.max(a.stacks),
            );
            if target(def) {
                other.push(row);
            } else {
                own.push(row);
            }
        }
        if self.sunder_stacks > 0 {
            other.push(view(
                "sunder_armor".into(),
                "Sunder Armor",
                self.sunder_exp,
                self.sunder_stacks,
            ));
        }
        if self.rend_ticks > 0 {
            other.push(view(
                "rend".into(),
                "Rend",
                self.rend_tick + BLEED_PERIOD * f64::from(self.rend_ticks - 1),
                1,
            ));
        }
        if self.dw_exp.is_finite() {
            other.push(view("deep_wounds".into(), "Deep Wounds", self.dw_exp, 1));
        }
        for (slot, &left) in self.item_dot_ticks.iter().enumerate() {
            if left > 0
                && let (name, Action::Damage(d)) = Self::item_effect(&self.p, slot)
            {
                other.push(view(
                    format!("dot_{slot}"),
                    name,
                    self.item_dot_tick[slot] + d.dot_period * f64::from(left - 1),
                    1,
                ));
            }
        }
        if self.bloodrage_ticks > 0 {
            own.push(view(
                "bloodrage".into(),
                "Bloodrage",
                self.bloodrage_tick + BLOODRAGE_PERIOD * f64::from(self.bloodrage_ticks - 1),
                1,
            ));
        }
        if self.battle_shout_exp.is_finite() && self.battle_shout_exp > self.t {
            own.push(view(
                "battle_shout".into(),
                "Battle Shout",
                self.battle_shout_exp,
                1,
            ));
        }
        (own, other)
    }
}

struct QueuedPress {
    command: Command,
    at: f64,
}

#[derive(Clone, Copy, Debug, Serialize)]
pub struct Travel {
    pub from: f64,
    pub to: f64,
    pub start: f64,
    pub duration: f64,
    pub kind: &'static str,
}

const ARRIVAL: f64 = 4.5;
const WALK_SPEED: f64 = 7.0;
const SCRIPT: [(f64, Command); 5] = [
    (0.0, Command::BerserkerRage),
    (1.5, Command::Bloodrage),
    (1.5, Command::BattleShout),
    (3.0, Command::RecklessSwings),
    (3.6, Command::Intercept),
];

pub struct LiveSession {
    replaying: bool,
    sim: LiveSim,
    config: TrainerConfig,
    seed: u64,
    mode: Mode,
    commands: Vec<CommandInfo>,
    started: bool,
    finished: bool,
    queued: Option<QueuedPress>,
    presses: Vec<PressResult>,
    decisions: Vec<Decision>,
    denied: BTreeMap<DenyReason, u32>,
    idle: f64,
    idle_by_command: BTreeMap<String, f64>,
    timeline: Timeline,
    time_error: f64,
    preparing: bool,
    direct: Option<Encounter>,
    script: usize,
    pull_at: f64,
    distance: f64,
    travel: Option<Travel>,
    decay_at: f64,
    dash_ready: [f64; 2],
    stun_end: f64,
    intercept: Option<f64>,
}

impl LiveSession {
    pub fn new(config: TrainerConfig, seed: u64, mode: Mode) -> Result<Self, String> {
        let (mut p, enc) = config.build_for(mode)?;
        let berserker_rage = p.add_buff(BuffDef {
            name: "Berserker Rage".into(),
            duration: 10.0,
            ..BuffDef::default()
        });
        let defensive = p.add_buff(BuffDef {
            name: "Defensive Stance".into(),
            stats: StatBlock {
                dmg_mult: 0.9,
                ..StatBlock::default()
            },
            ..BuffDef::default()
        });
        let commands = config.available_commands(&p);
        let mut sim = Engine::create(
            Rc::new(p),
            seed,
            Trace {
                defensive: Some(defensive),
                berserker_rage: Some(berserker_rage),
                manual: mode == Mode::Manual,
                replace_queued_attack: config.session.replace_queued_attack.unwrap_or(false),
                gcd_total: GCD,
                ..Trace::default()
            },
        );
        sim.reset(&enc);
        sim.recorder.events.clear();
        let automatic = match mode {
            Mode::Manual => config.session.auto_prepull,
            Mode::Autopilot => config.rotation.prepull,
        };
        let mut session = Self {
            replaying: false,
            distance: config.session.starting_distance.unwrap_or(ARRIVAL),
            direct: config.session.starting_distance.map(|_| enc),
            preparing: false,
            script: if automatic { 0 } else { SCRIPT.len() },
            pull_at: 0.0,
            travel: None,
            decay_at: INF,
            dash_ready: [-INF; 2],
            stun_end: -INF,
            intercept: None,
            timeline: Timeline {
                execute_at: sim.exec_at,
                lanes: commands
                    .iter()
                    .map(|c| Lane {
                        command: c.id.clone(),
                        name: c.name.clone(),
                        ..Lane::default()
                    })
                    .collect(),
                ..Timeline::default()
            },
            sim,
            config,
            seed,
            mode,
            commands,
            started: false,
            finished: false,
            queued: None,
            presses: Vec::new(),
            decisions: Vec::new(),
            denied: BTreeMap::new(),
            idle: 0.0,
            idle_by_command: BTreeMap::new(),
            time_error: 0.0,
        };
        if session.direct.is_some() {
            session.prepare();
        }
        Ok(session)
    }

    pub fn commands(&self) -> &[CommandInfo] {
        &self.commands
    }

    fn shout_bonus(&self) -> f64 {
        let raid = [0.0, 115.0, 139.0, 169.0][self.config.buffs.raid_battle_shout.min(3) as usize];
        (self.sim.p.opts.battle_shout_ap - raid).max(0.0)
    }

    fn prepare(&mut self) {
        self.preparing = true;
        let bonus = self.shout_bonus();
        let s = &mut self.sim;
        s.recorder.manual = true;
        s.rage = if self.script == 0 {
            s.p.opts.starting_rage.clamp(0.0, MAX_RAGE)
        } else {
            0.0
        };
        s.mh_at = INF;
        s.oh_at = INF;
        s.rot_at = INF;
        s.anger_tick = INF;
        s.raid_sunder_tick = INF;
        s.sunder_stacks = 0;
        s.sunder_seen = 0;
        if s.p.opts.own_battle_shout {
            s.cur.bump(Add::Ap, -bonus);
        }
        s.refresh();
        self.reset_decay();
    }

    fn reset_decay(&mut self) {
        let s = &self.sim;
        self.decay_at = if s.rage <= 0.0 || s.bloodrage_ticks > 0 {
            INF
        } else {
            s.t + 3.0 + f64::from(s.p.talents.lingering_rage)
        };
    }

    fn position(&self) -> f64 {
        let Some(path) = self.travel else {
            return self.distance;
        };
        let progress = ((self.pull_at + self.sim.t - path.start) / path.duration).clamp(0.0, 1.0);
        path.from + (path.to - path.from) * progress
    }

    fn pull(&mut self) {
        if self.started {
            return;
        }
        self.preparing = false;
        self.direct = None;
        self.started = true;
        let s = &mut self.sim;
        self.pull_at = s.t;
        self.timeline.pull_at = Some(s.t);
        self.time_error = 0.0;
        if let Some(q) = &mut self.queued {
            q.at -= s.t;
        }
        for timer in [
            &mut s.gcd,
            &mut s.stance_ready,
            &mut s.stance_aura_at,
            &mut s.cast_until,
            &mut s.bloodrage_ready,
            &mut s.berserker_rage_ready,
            &mut s.death_wish_ready,
            &mut s.reckless_swings_ready,
            &mut s.recklessness_ready,
            &mut s.battle_shout_exp,
            &mut s.bloodrage_tick,
            &mut s.next_aura_expiry,
            &mut s.hs_icd,
            &mut s.hs_pending,
        ]
        .into_iter()
        .chain(s.use_ready.iter_mut())
        .chain(s.group_lock.iter_mut())
        {
            *timer -= s.t;
        }
        for aura in &mut s.auras {
            aura.expires -= s.t;
            aura.gained = 0.0;
        }
        s.t = 0.0;
        let prep_uses = std::mem::take(&mut s.tally.use_count);
        s.tally = Tally::new(&s.p);
        for (i, u) in s.p.on_use.iter().enumerate() {
            if s.use_ready[i] > 0.0
                && match u.action {
                    Action::Buff(b) | Action::RagePotion { buff: Some(b), .. } => s.active(b),
                    Action::RagePotion { buff: None, .. } => prep_uses[i] > 0.0,
                    _ => false,
                }
            {
                s.tally.use_count[i] = 1.0;
            }
        }
        s.recorder.death_wishes = u32::from(s.active(s.p.builtin.death_wish));
        s.battle_since = 0.0;
        s.enrage_since = 0.0;
        s.flurry_since = 0.0;
        if s.p.talents.anger_management > 0 {
            s.anger_tick = if self.mode == Mode::Manual {
                1.0 / 3.0
            } else {
                0.5
            };
        }
        if s.p.target.raid_sunder {
            s.raid_sunder_tick = 0.0;
            s.raid_sunder_left = 5;
        }
        s.recorder.events.push(CombatEvent::Phase {
            t: 0.0,
            phase: "start",
        });
        if s.in_execute() {
            s.recorder.events.push(CombatEvent::Phase {
                t: 0.0,
                phase: "execute",
            });
        }
        self.timeline.record(s, s.recorder.events.len());
        if self.travel.is_none() {
            self.arrive();
        }
    }

    fn arrive(&mut self) {
        let s = &mut self.sim;
        if let Some(path) = self.travel.take() {
            self.distance = path.to;
            if path.kind == "intercept" && s.p.target.level < 63 {
                let (amount, outcome) = if s.rng.chance(s.spell_miss) {
                    (0.0, Outcome::Miss)
                } else if s.rng.chance(s.spell_crit) {
                    (65.0 * SPELL_CRIT_MULT, Outcome::Crit)
                } else {
                    (65.0, Outcome::Hit)
                };
                if outcome.landed() {
                    self.stun_end = s.t + 3.0;
                    s.recorder
                        .effect(s.t, "stun", "Intercept Stun", "target", "gain");
                }
                self.intercept = Some(amount);
                s.dmg += amount;
                s.recorder.events.push(CombatEvent::Damage {
                    t: s.t,
                    source: "intercept",
                    label: "Intercept",
                    amount,
                    outcome,
                    hand: None,
                });
            }
        }
        s.recorder.manual = self.mode == Mode::Manual;
        s.mh_at = s.t.max(s.cast_until);
        s.oh_at = s.p.oh.as_ref().map_or(INF, |w| s.t + w.speed / 2.0);
        s.rot_at = s.t.max(s.cast_until);
    }

    fn movement(&mut self, c: Command) {
        let from = self.position();
        let walk = c == Command::Walk;
        if walk && self.travel.is_some() {
            self.distance = from;
            self.travel = None;
            self.sim.cast_event(c);
            return;
        }
        let speed = WALK_SPEED * if walk { 1.0 } else { 3.0 };
        let duration = ((from - ARRIVAL) / speed * 1000.0).floor() / 1000.0;
        self.travel = (duration > 0.0).then_some(Travel {
            from,
            to: ARRIVAL,
            start: self.pull_at + self.sim.t,
            duration,
            kind: match c {
                Command::Intercept => "intercept",
                Command::Charge => "charge",
                _ => "walk",
            },
        });
        if !walk || self.travel.is_none() {
            self.pull();
        }
        let s = &mut self.sim;
        let start = s.recorder.events.len();
        s.cast_event(c);
        if !walk {
            self.dash_ready[usize::from(c == Command::Intercept)] = s.t + c.cooldown(&s.p);
            if c == Command::Charge {
                s.add_rage(15.0 + 3.0 * f64::from(s.p.talents.improved_charge));
                if s.p.target.level < 63 {
                    self.stun_end = s.t + 1.0;
                    s.recorder
                        .effect(s.t, "stun", "Charge Stun", "target", "gain");
                }
            } else {
                s.rage -= c.cost(&s.p);
            }
        }
        if self.started {
            self.timeline.record(s, start);
        }
    }

    fn scripted_cast(&mut self, mut c: Command) {
        if c == Command::BattleShout && !self.sim.p.opts.own_battle_shout {
            return;
        }
        if c == Command::Intercept {
            if self.travel.is_some() {
                return;
            }
            if self.sim.stance == Stance::Battle {
                c = Command::Charge;
            }
            if self.check_action(c, self.sim.t).is_err() {
                c = Command::Walk;
            }
        }
        match self.check_action(c, self.sim.t) {
            Ok(_) => self.cast(c, false),
            Err(reason) => self.deny(&c.id(), reason),
        }
    }

    fn advance_preparation(&mut self, seconds: f64) -> f64 {
        let goal = self.sim.t + seconds;
        if self.mode == Mode::Autopilot && !self.config.rotation.prepull && self.travel.is_none() {
            self.movement(Command::Walk);
            if self.started {
                return seconds;
            }
        }
        loop {
            let script_at = SCRIPT.get(self.script).map_or(INF, |step| step.0);
            let arrival = self.travel.map_or(INF, |p| p.start + p.duration);
            let next = goal
                .min(script_at)
                .min(arrival)
                .min(self.decay_at)
                .min(self.queued.as_ref().map_or(INF, |q| q.at))
                .min(self.sim.next_event())
                .min(self.sim.battle_shout_exp);
            self.sim.t = next;
            if self.sim.battle_shout_exp <= next {
                self.expire_shout();
            }
            if self.sim.next_event() <= next {
                let ticking = self.sim.bloodrage_ticks > 0;
                self.sim.step();
                if ticking && self.sim.bloodrage_ticks == 0 {
                    self.reset_decay();
                }
            }
            if self.decay_at <= next {
                self.sim.rage = (self.sim.rage - 1.0).max(0.0);
                self.decay_at = if self.sim.rage > 0.0 { next + 1.0 } else { INF };
            }
            if next == arrival {
                self.distance = ARRIVAL;
                self.travel = None;
                self.pull();
            } else if next == script_at {
                let c = SCRIPT[self.script].1;
                self.script += 1;
                self.scripted_cast(c);
            } else if let Some(q) = self.queued.take_if(|q| q.at <= next) {
                match self.check_action(q.command, next) {
                    Ok(_) => self.cast(q.command, true),
                    Err(reason) => self.deny(&q.command.id(), reason),
                }
            } else if next == goal {
                return 0.0;
            }
            if self.started {
                return goal - next;
            }
        }
    }

    fn expire_shout(&mut self) {
        let bonus = self.shout_bonus();
        let s = &mut self.sim;
        s.battle_shout_exp = INF;
        s.cur.bump(Add::Ap, -bonus);
        s.refresh();
        s.recorder
            .effect(s.t, "battle_shout", "Battle Shout", "self", "fade");
    }

    pub fn start(&mut self) {
        if self.started || self.finished {
            return;
        }
        if self.preparing {
            let Some(enc) = self.direct.take() else {
                if self.travel.is_none() {
                    self.movement(Command::Walk);
                }
                return;
            };
            self.preparing = false;
            self.sim.rng = Rng::new(self.seed);
            self.sim.recorder.manual = self.mode == Mode::Manual;
            self.sim.reset(&enc);
            self.sim.recorder.events.clear();
        }
        self.distance = ARRIVAL;
        self.started = true;
        let s = &mut self.sim;
        s.recorder.events.push(CombatEvent::Phase {
            t: 0.0,
            phase: "start",
        });
        let start = s.recorder.events.len();
        s.prepull();
        s.t = 0.0;
        s.recorder.events.truncate(start);
        let (own, other) = s.aura_views();
        for (on, auras) in [("self", own), ("target", other)] {
            for aura in auras {
                s.recorder.events.push(CombatEvent::Aura {
                    t: 0.0,
                    id: aura.id,
                    name: aura.name,
                    on,
                    change: "gain",
                });
            }
        }
        if s.in_execute() {
            s.recorder.events.push(CombatEvent::Phase {
                t: 0.0,
                phase: "execute",
            });
        }
        self.timeline.record(s, s.recorder.events.len());
        while s.next_event() <= 0.0 {
            let start = s.recorder.events.len();
            s.measured_step(&self.commands, &mut self.decisions);
            self.timeline.record(s, start);
        }
    }

    pub fn skip_measurements(&mut self) {
        self.replaying = true;
        self.timeline.lanes.clear();
    }

    pub fn ready_now(&self, id: &str) -> bool {
        self.commands.iter().find(|c| c.id == id).is_some_and(|c|
            self.check_action(c.action, self.sim.t).is_ok()
                && !(id == "heroic_strike" && self.sim.hs_queued))
    }

    pub fn advise(&self) -> Option<String> {
        if !self.started || self.finished || self.travel.is_some() {
            return None;
        }
        self.sim.advice_at(self.sim.t, false).map(Command::id)
    }

    fn check_press(&self, c: Option<Command>, deadline: f64) -> Result<(Command, f64), DenyReason> {
        if self.finished {
            return Err(DenyReason::FightOver);
        }
        if !self.started && !self.preparing {
            return Err(DenyReason::NotStarted);
        }
        let c = c.ok_or(DenyReason::NotModeled)?;
        if self.mode == Mode::Autopilot {
            return Err(DenyReason::Unavailable);
        }
        self.check_action(c, deadline)
    }

    fn check_action(&self, c: Command, deadline: f64) -> Result<(Command, f64), DenyReason> {
        match c {
            Command::StartAttack | Command::StopAttack | Command::StopCasting => {
                return Ok((c, self.sim.t));
            }
            Command::Charge | Command::Intercept => {
                if self.started && c == Command::Charge {
                    return Err(DenyReason::InCombat);
                }
                if (c == Command::Charge
                    && self.sim.stance != Stance::Battle
                    && !(self.config.vanguard() && self.sim.stance == Stance::Defensive))
                    || (c == Command::Intercept && self.sim.stance != Stance::Berserker)
                {
                    return Err(DenyReason::Stance);
                }
                if self.travel.is_some_and(|p| p.kind != "walk") {
                    return Err(DenyReason::Traveling);
                }
                if !(8.0..=25.0).contains(&self.position()) {
                    return Err(DenyReason::OutOfRange);
                }
                if self.dash_ready[usize::from(c == Command::Intercept)] > self.sim.t {
                    return Err(DenyReason::Cooldown);
                }
            }
            Command::Walk if self.started => return Err(DenyReason::InCombat),
            Command::Walk if self.travel.is_some() => return Ok((c, self.sim.t)),
            _ if c.melee() && (self.position() > 5.0 || self.started && self.travel.is_some()) => {
                return Err(DenyReason::OutOfRange);
            }
            Command::Execute if !self.started => return Err(DenyReason::Unavailable),
            _ => {}
        }
        if c == Command::HeroicStrike && self.sim.hs_queued
            || c == Command::Cleave && self.sim.recorder.cleave_queued
        {
            return Ok((c, self.sim.t));
        }
        Ok((c, self.sim.cast_time(c, deadline)?))
    }

    fn deny(&mut self, id: &str, reason: DenyReason) {
        if self.started {
            *self.denied.entry(reason).or_default() += 1;
        }
        self.sim.recorder.events.push(CombatEvent::Denied {
            t: self.sim.t,
            command: id.into(),
            reason,
        });
    }

    pub fn press(&mut self, id: &str) -> PressResult {
        self.direct = None;
        let t = self.sim.t;
        let command = self
            .commands
            .iter()
            .find(|info| info.id == id)
            .map(|info| info.action);
        let window = self.config.session.queue_window_ms / 1000.0;
        let deadline =
            if window > 0.0 && !matches!(command, Some(Command::HeroicStrike | Command::Cleave)) {
                t + window + 1e-12
            } else {
                t
            };
        let checked = self.check_press(command, deadline);
        if let Ok((c, _)) = checked
            && (c.melee() || matches!(c, Command::Charge | Command::Intercept
                | Command::HeroicStrike | Command::Cleave))
        {
            self.sim.start_attack();
        }
        let mut cleared_swing = None;
        let outcome = match checked {
            Err(r) => {
                self.deny(id, r);
                PressOutcome::Denied
            }
            Ok((Command::StartAttack, _)) => {
                self.sim.start_attack();
                if self.preparing && self.position() <= 5.0 && self.travel.is_none() {
                    self.pull();
                    self.sim.mh_at = self.sim.mh_at.max(self.sim.t.next_up());
                }
                PressOutcome::Cast
            }
            Ok((Command::StopAttack, _)) => {
                self.sim.recorder.attack_stopped = true;
                PressOutcome::Cast
            }
            Ok((Command::StopCasting, _)) => {
                if self.config.session.stop_casting_clears_queue.unwrap_or(true) {
                    cleared_swing = self.sim.clear_swing();
                }
                PressOutcome::Cast
            }
            Ok((Command::HeroicStrike, _)) if self.sim.hs_queued => {
                if self.config.session.repeat_heroic_strike_cancels == Some(true) {
                    cleared_swing = self.sim.clear_swing();
                    PressOutcome::Cast
                } else {
                    PressOutcome::Queued
                }
            }
            Ok((Command::Cleave, _)) if self.sim.recorder.cleave_queued => {
                cleared_swing = self.sim.clear_swing();
                PressOutcome::Cast
            }
            Ok((command, at)) if at > t => {
                self.queued = Some(QueuedPress { command, at });
                PressOutcome::Queued
            }
            Ok((c, _)) => {
                if matches!(c, Command::HeroicStrike | Command::Cleave) {
                    cleared_swing = self.sim.clear_swing();
                }
                self.cast(c, false);
                if c.on_gcd(&self.sim.p) || self.sim.cast_until > t {
                    self.queued = None;
                }
                if matches!(c, Command::HeroicStrike | Command::Cleave) {
                    PressOutcome::Queued
                } else {
                    PressOutcome::Cast
                }
            }
        };
        let result = PressResult {
            t: if self.started { self.sim.t } else { 0.0 },
            command: id.into(),
            outcome,
            reason: checked.err(),
            cleared_swing,
        };
        if self.started { self.presses.push(result.clone()); }
        else if self.preparing { self.timeline.prep_presses.push(PressResult { t, ..result.clone() }); }
        result
    }

    fn cast(&mut self, c: Command, queued: bool) {
        if matches!(c, Command::Walk | Command::Charge | Command::Intercept) {
            self.movement(c);
            return;
        }
        let hostile = match c {
            Command::Use(i) => matches!(
                self.sim.p.on_use[i].action,
                Action::Explosive { .. } | Action::Damage(_) | Action::ExtraAttack { .. }
            ),
            _ => c.melee(),
        };
        if self.preparing && hostile {
            if self.position() > 5.0 && self.travel.is_none() {
                self.movement(Command::Walk);
            }
            self.pull();
        }
        let bonus = self.shout_bonus();
        let s = &mut self.sim;
        if !self.replaying && self.started && c.on_gcd(&s.p) {
            self.decisions.push(Decision {
                t: s.t,
                pressed: c.id(),
                advised: s.advice_at(s.t, false).map(Command::id),
            });
        }
        let start = s.recorder.events.len();
        if c == Command::BattleShout
            && !s.battle_shout_exp.is_finite()
            && self.config.session.starting_distance.is_some()
        {
            s.cur.bump(Add::Ap, bonus);
            s.refresh();
        }
        let before = s.rage;
        s.manual_cast(c, queued);
        if self.started {
            self.timeline.record(s, start);
        } else if before < s.rage || c == Command::Bloodrage {
            self.reset_decay();
        }
    }

    fn close(&mut self) {
        if self.finished {
            return;
        }
        self.finished = true;
        let s = &mut self.sim;
        if !self.started {
            s.t = 0.0;
            s.tally = Tally::new(&s.p);
            s.recorder.death_wishes = 0;
            return;
        }
        if let Some(window) = self.timeline.dodges.last_mut() {
            window.end = window.end.min(s.t);
        }
        s.close_uptimes(s.t);
        s.tally.seconds = s.t;
        s.recorder.events.push(CombatEvent::Phase {
            t: s.t,
            phase: "end",
        });
    }

    pub fn advance(&mut self, seconds: f64) -> Vec<CombatEvent> {
        let mut events = std::mem::take(&mut self.sim.recorder.events);
        if self.finished || !seconds.is_finite() || seconds < 0.0 {
            return events;
        }
        if seconds > 0.0 || self.script < SCRIPT.len() || self.mode == Mode::Autopilot {
            self.direct = None;
        }
        let seconds = if self.preparing {
            self.advance_preparation(seconds)
        } else {
            seconds
        };
        events.append(&mut self.sim.recorder.events);
        if !self.started {
            return events;
        }
        let delta = seconds - self.time_error;
        let goal = (self.sim.t + delta).min(self.sim.end);
        self.time_error = (goal - self.sim.t) - delta;
        while self.sim.t < goal || self.sim.next_event() <= self.sim.t && self.sim.t < self.sim.end
        {
            let landing = self
                .travel
                .map_or(INF, |p| (p.start - self.pull_at) + p.duration);
            let s = &mut self.sim;
            let event = s.next_event();
            let mut next = goal.min(event).min(s.next_decision_boundary()).min(landing);
            if self.stun_end > s.t {
                next = next.min(self.stun_end);
            }
            if let Some(q) = &self.queued {
                next = next.min(q.at);
            }
            if !s.in_execute() {
                next = next.min(s.exec_at);
            }
            if !self.replaying && next > s.t {
                let dt = next - s.t;
                let advised = if s.gcd_free() {
                    self.idle += dt;
                    if self.travel.is_none() {
                        s.advice_at(s.t + dt * 0.5, false)
                    } else {
                        None
                    }
                } else {
                    None
                };
                if let Some(c) = advised {
                    *self.idle_by_command.entry(c.id()).or_default() += dt;
                }
                self.timeline
                    .measure(s, &self.commands, next, advised, self.travel.is_some());
            }
            let enter = !s.in_execute() && next >= s.exec_at;
            let fade = s.t < s.battle_shout_exp && next >= s.battle_shout_exp;
            s.t = next;
            if next == self.stun_end {
                let name = if self.dash_ready[0].is_finite() {
                    "Charge Stun"
                } else {
                    "Intercept Stun"
                };
                s.recorder.effect(next, "stun", name, "target", "fade");
                self.stun_end = -INF;
            }
            if next >= s.end {
                self.close();
                break;
            }
            if enter {
                events.push(CombatEvent::Phase {
                    t: next,
                    phase: "execute",
                });
            }
            if fade {
                if self.config.session.starting_distance.is_some() {
                    self.expire_shout();
                } else {
                    s.recorder
                        .effect(next, "battle_shout", "Battle Shout", "self", "fade");
                }
            }
            if next == landing {
                self.arrive();
            }
            let s = &mut self.sim;
            if next == event || next == landing {
                let start = s.recorder.events.len();
                s.measured_step(&self.commands, &mut self.decisions);
                self.timeline.record(s, start);
            }
            if let Some(q) = self.queued.take_if(|q| q.at <= next) {
                let c = q.command;
                if let Err(reason) = self.check_action(c, next) {
                    self.timeline.denied_at_release.push(PressResult {
                        t: next,
                        command: c.id(),
                        outcome: PressOutcome::Denied,
                        reason: Some(reason),
                        cleared_swing: None,
                    });
                    self.deny(&c.id(), reason);
                } else {
                    self.cast(c, true);
                }
            }
            events.append(&mut self.sim.recorder.events);
        }
        events.append(&mut self.sim.recorder.events);
        events
    }

    pub fn snapshot(&self) -> Snapshot<'_> {
        let s = &self.sim;
        let t = s.t;
        let timer = |at: f64, total: f64| Timer {
            remaining: if at.is_finite() {
                (at - t).max(0.0)
            } else {
                0.0
            },
            total,
        };
        let commands = self
            .commands
            .iter()
            .map(|info| {
                let c = info.action;
                let reason = self.check_press(Some(c), t).err();
                let ready = match c {
                    Command::Charge => self.dash_ready[0],
                    Command::Intercept => self.dash_ready[1],
                    _ => s.ready_at(c),
                };
                (
                    info.id.as_str(),
                    CommandState {
                        usable: reason.is_none(),
                        reason,
                        cooldown: timer(ready, info.cooldown.max(ready - t)),
                    },
                )
            })
            .collect();
        let (auras, mut target_auras) = s.aura_views();
        if self.stun_end > t {
            target_auras.push(AuraView {
                id: "stun".into(),
                name: "Stunned".into(),
                remaining: Some(self.stun_end - t),
                stacks: 1,
            });
        }
        Snapshot {
            phase: if self.started { "fight" } else { "prepull" },
            elapsed: self.pull_at + t,
            distance: self.position(),
            travel: self.travel,
            t: if self.started { t } else { 0.0 },
            duration: s.end,
            started: self.started,
            finished: self.finished,
            rage: s.rage,
            stance: s.stance,
            gcd: timer(s.gcd, s.recorder.gcd_total),
            cast_remaining: (s.cast_until - t).max(0.0),
            swing: Swing {
                main: timer(s.mh_at, s.swing_duration(Hand::Main)),
                off: s
                    .p
                    .oh
                    .as_ref()
                    .map(|_| timer(s.oh_at, s.swing_duration(Hand::Off))),
            },
            auto_attacking: s.recorder.auto_attacking(),
            heroic_strike_queued: s.hs_queued || s.hs_pending.is_finite(),
            cleave_queued: s.recorder.cleave_queued,
            overpower_window: (s.op_exp - t).max(0.0),
            in_execute: self.started && s.in_execute(),
            target_health_pct: if self.started { 1.0 - t / s.end } else { 1.0 },
            attack_power: s.ap,
            damage: s.dmg,
            dps: if t > 0.0 { s.dmg / t } else { 0.0 },
            commands,
            auras,
            target_auras,
            warnings: &s.p.warnings,
        }
    }

    pub fn finish(&mut self) -> SessionReport {
        self.close();
        let s = &self.sim;
        let mut tally = TallySummary::from_tally(&s.p, &s.tally, 1);
        let [damage, count, crits] = s.recorder.cleave;
        if count > 0.0 {
            tally.sources.push(SourceLine {
                source: "cleave".into(),
                label: "Cleave".into(),
                damage,
                count,
                crits,
            });
        }
        if let Some(damage) = self.intercept {
            tally.sources.push(SourceLine {
                source: "intercept".into(),
                label: "Intercept".into(),
                damage,
                count: 1.0,
                crits: if damage > 65.0 { 1.0 } else { 0.0 },
            });
        }
        tally.utility.push(NamedCount {
            name: "Death Wish".into(),
            count: f64::from(s.recorder.death_wishes),
            damage: None,
        });
        tally.rage_source = Some("Trainer session".into());
        tally.damage = s.dmg;
        tally.dps = if s.t > 0.0 { s.dmg / s.t } else { 0.0 };
        let matched = self
            .decisions
            .iter()
            .filter(|d| d.advised.as_ref() == Some(&d.pressed))
            .count();
        SessionReport {
            engine_version: VERSION.into(),
            config: self.config.clone(),
            seed: self.seed,
            mode: self.mode,
            tally,
            presses: self.presses.clone(),
            denied_by_reason: self.denied.clone(),
            gcd_idle_seconds: self.idle,
            castable_idle_seconds: self.idle_by_command.values().sum::<f64>().min(self.idle),
            idle_by_command: self.idle_by_command.clone(),
            timeline: Some(self.timeline.clone()),
            overpower_windows: Windows {
                opened: s.recorder.windows,
                used: s.tally.count[Src::Overpower as usize] as u32,
            },
            stance_changes: StanceChanges {
                count: s.tally.utility_casts[4] as u32,
                rage_lost: s.tally.utility_casts[5],
            },
            decisions: self.decisions.clone(),
            agreement: (!self.decisions.is_empty())
                .then(|| matched as f64 / self.decisions.len() as f64),
            warnings: s.p.warnings.clone(),
        }
    }
}
