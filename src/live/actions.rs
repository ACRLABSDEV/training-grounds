use super::*;

const BASE_HEALTH: f64 = 1689.0;
const REGEN_PERIOD: f64 = 2.02;
const IMMOVABLE_OBJECT: u32 = 19321;
const FROSTBITE: u32 = 19103;

#[derive(Clone, Copy, Debug, Serialize, PartialEq)]
pub struct Health {
    pub current: f64,
    pub max: f64,
    pub base: f64,
}

#[derive(Clone, Debug, Default, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Equipment {
    pub off_hand_id: Option<u32>,
    pub off_hand_name: Option<String>,
    pub shield: bool,
    pub two_handed: bool,
}

macro_rules! commands {
    ($($variant:ident => ($id:literal, $name:literal)),+ $(,)?) => {
        #[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
        pub(in crate::sim) enum Reactive {
            $($variant),+
        }

        impl Reactive {
            pub(super) fn id(self) -> &'static str {
                match self { $(Self::$variant => $id),+ }
            }

            fn name(self) -> &'static str {
                match self { $(Self::$variant => $name),+ }
            }
        }

        pub(super) fn commands() -> impl Iterator<Item = Command> {
            [$(Reactive::$variant),+].into_iter().map(Command::Reactive)
        }
    }
}

commands! {
    Pummel => ("pummel", "Pummel"),
    Slam => ("slam", "Slam"),
    ShieldBash => ("shield_bash", "Shield Bash"),
    ShieldBlock => ("shield_block", "Shield Block"),
    ShieldWall => ("shield_wall", "Shield Wall"),
    Retaliation => ("retaliation", "Retaliation"),
    Revenge => ("revenge", "Revenge"),
    Taunt => ("taunt", "Taunt"),
    ThunderClap => ("thunder_clap", "Thunder Clap"),
    VictoryRush => ("victory_rush", "Victory Rush"),
    Disarm => ("disarm", "Disarm"),
    MockingBlow => ("mocking_blow", "Mocking Blow"),
    ChallengingShout => ("challenging_shout", "Challenging Shout"),
    IntimidatingShout => ("intimidating_shout", "Intimidating Shout"),
    DemoralizingShout => ("demoralizing_shout", "Demoralizing Shout"),
    PiercingHowl => ("piercing_howl", "Piercing Howl"),
    SpearingStrike => ("spearing_strike", "Spearing Strike"),
    SweepingStrikes => ("sweeping_strikes", "Sweeping Strikes"),
    LastStand => ("last_stand", "Last Stand"),
    HealingPotion => ("major_healing_potion", "Major Healing Potion"),
    Healthstone => ("major_healthstone", "Major Healthstone"),
    Tuber => ("whipper_root_tuber", "Whipper Root Tuber"),
    Frenzy => ("major_frenzy_potion", "Major Frenzy Potion"),
    Stoneshield => ("greater_stoneshield_potion", "Greater Stoneshield Potion"),
    FireProtection => ("greater_fire_protection_potion", "Greater Fire Protection Potion"),
    Grenade => ("thorium_grenade", "Thorium Grenade"),
    Insignia => ("greater_insignia_of_the_horde", "Greater Insignia of the Horde"),
    EquipShield => ("equip_immovable_object", "The Immovable Object"),
    EquipFrostbite => ("equip_frostbite", "Frostbite"),
}

use Reactive::*;

impl Reactive {
    pub(super) fn info(self, p: &Player) -> CommandInfo {
        let kind = match self {
            ShieldWall | Retaliation | LastStand => "cooldown",
            EquipShield | EquipFrostbite | Grenade | Healthstone | Tuber | Insignia => "item",
            _ if self.potion() => "item",
            _ => "ability",
        };
        CommandInfo {
            min_range: None,
            max_range: self.max_range(p),
            id: self.id().into(),
            name: self.name().into(),
            kind,
            action: Command::Reactive(self),
            spell_names: vec![self.name().into()],
            on_gcd: self.on_gcd(),
            rage_cost: (kind != "item").then(|| self.cost(p)),
            stances: match self {
                ShieldBash | ThunderClap => Some(vec![Stance::Battle, Stance::Defensive]),
                _ => self.required_stance().map(|s| vec![s]),
            },
            cooldown: self.cooldown(p),
        }
    }

    pub(in crate::sim) fn required_stance(self) -> Option<Stance> {
        match self {
            Pummel => Some(Stance::Berserker),
            ShieldBlock | ShieldWall | Revenge | Taunt | Disarm => Some(Stance::Defensive),
            Retaliation | MockingBlow | SpearingStrike | SweepingStrikes => Some(Stance::Battle),
            _ => None,
        }
    }

    pub(in crate::sim) fn cost(self, p: &Player) -> f64 {
        let base = match self {
            Revenge | ChallengingShout => 5.0,
            Pummel | ShieldBash | ShieldBlock | MockingBlow | DemoralizingShout | PiercingHowl => {
                10.0
            }
            SpearingStrike | Slam => 15.0,
            ThunderClap | Disarm => 20.0,
            IntimidatingShout => 25.0,
            SweepingStrikes => 30.0,
            _ => 0.0,
        };
        if matches!(
            self,
            ChallengingShout | IntimidatingShout | DemoralizingShout | PiercingHowl
        ) {
            base * (1.0 - 0.05 * f64::from(p.talents.booming_voice))
        } else {
            base
        }
    }

    pub(in crate::sim) fn cooldown(self, p: &Player) -> f64 {
        match self {
            ShieldBlock | Revenge => 5.0,
            ThunderClap => 6.0,
            Taunt => 8.0,
            Pummel => 10.0,
            ShieldBash => 12.0,
            Slam => 15.0 - 2.5 * f64::from(p.talents.improved_slam),
            SpearingStrike => 20.0,
            VictoryRush | SweepingStrikes => 30.0,
            Disarm | Grenade => 60.0,
            MockingBlow | HealingPotion | Healthstone | Tuber | Frenzy | Stoneshield
            | FireProtection => 120.0,
            LastStand | IntimidatingShout => 180.0,
            Insignia => 300.0,
            ChallengingShout => 600.0,
            ShieldWall | Retaliation => 900.0,
            DemoralizingShout | PiercingHowl | EquipShield | EquipFrostbite => 0.0,
        }
    }

    pub(in crate::sim) fn on_gcd(self) -> bool {
        !self.potion()
            && !matches!(
                self,
                ShieldBlock
                    | Taunt
                    | SweepingStrikes
                    | LastStand
                    | Healthstone
                    | Tuber
                    | Grenade
                    | Insignia
                    | EquipShield
                    | EquipFrostbite
            )
    }

    pub(super) fn melee(self) -> bool {
        matches!(
            self,
            Pummel
                | Slam
                | ShieldBash
                | Revenge
                | Disarm
                | MockingBlow
                | SpearingStrike
                | VictoryRush
                | Taunt
        )
    }

    pub(super) fn hostile(self) -> bool {
        self.melee()
            || matches!(
                self,
                ThunderClap
                    | ChallengingShout
                    | IntimidatingShout
                    | DemoralizingShout
                    | PiercingHowl
                    | Grenade
            )
    }

    pub(super) fn max_range(self, p: &Player) -> Option<f64> {
        match self {
            ThunderClap => Some(8.0),
            ChallengingShout | DemoralizingShout => Some(10.0 + f64::from(p.talents.booming_voice)),
            PiercingHowl | IntimidatingShout => Some(10.0),
            Grenade => Some(45.0),
            _ if self.melee() => Some(5.0),
            _ => None,
        }
    }

    fn potion(self) -> bool {
        matches!(self, HealingPotion | Frenzy | Stoneshield | FireProtection)
    }

    fn timer(self) -> Self {
        match self {
            ShieldBash => Pummel,
            Tuber => Healthstone,
            _ if self.potion() => HealingPotion,
            _ => self,
        }
    }

    fn duration(self) -> f64 {
        match self {
            Taunt => 3.0,
            ChallengingShout | MockingBlow | PiercingHowl => 6.0,
            ShieldBlock => 7.0,
            IntimidatingShout => 8.0,
            Disarm => 10.0,
            ShieldWall => 12.0,
            Retaliation => 15.0,
            LastStand | SweepingStrikes => 20.0,
            ThunderClap | Frenzy => 30.0,
            DemoralizingShout => 45.0,
            Stoneshield | FireProtection => 120.0,
            _ => 0.0,
        }
    }

    fn stacks(self) -> u32 {
        match self {
            ShieldBlock => 2,
            SweepingStrikes => 5,
            Retaliation => 30,
            _ => 1,
        }
    }

    fn aura_on(self) -> &'static str {
        if self.hostile() { "target" } else { "self" }
    }
}

#[derive(Clone, Default)]
struct ActionTally {
    count: u32,
    damage: f64,
    crits: u32,
}

#[derive(Clone)]
struct Loadout {
    weapon: Option<Weapon>,
    stats: StatBlock,
    armor_ignore: f64,
    skill_bonus: f64,
    proc_masks: Vec<u8>,
    max_health: f64,
}

#[derive(Clone, Copy)]
enum HealingProc {
    Crusader,
    Resolve,
}

#[derive(Clone)]
pub(in crate::sim) struct Actions {
    ready: BTreeMap<Reactive, f64>,
    expires: BTreeMap<Reactive, f64>,
    tally: BTreeMap<Reactive, ActionTally>,
    health: Health,
    health_rng: Rng,
    healing_procs: Rc<[Option<HealingProc>]>,
    regen: f64,
    regen_at: f64,
    flask_slot: Option<usize>,
    flask_at: f64,
    flask_ticks: u8,
    slam_at: f64,
    holding_swing: bool,
    gore_rank: u8,
    gore_charges: u32,
    gore_until: f64,
    sapper: Option<(f64, f64)>,
    last_stand: bool,
    last_stand_bonus: f64,
    absorb: f64,
    shield: bool,
    in_combat: bool,
    double_spear: bool,
    interrupt: Option<&'static str>,
    loadouts: Option<Rc<[Loadout; 2]>>,
}

impl Default for Actions {
    fn default() -> Self {
        Self {
            ready: BTreeMap::new(),
            expires: BTreeMap::new(),
            tally: BTreeMap::new(),
            health: Health {
                current: BASE_HEALTH,
                max: BASE_HEALTH,
                base: BASE_HEALTH,
            },
            health_rng: Rng::new(0),
            healing_procs: Rc::default(),
            regen: 0.0,
            regen_at: INF,
            flask_slot: None,
            flask_at: INF,
            flask_ticks: 0,
            slam_at: INF,
            holding_swing: false,
            gore_rank: 0,
            gore_charges: 0,
            gore_until: INF,
            sapper: None,
            last_stand: false,
            last_stand_bonus: 0.0,
            absorb: 0.0,
            shield: false,
            in_combat: false,
            double_spear: false,
            interrupt: None,
            loadouts: None,
        }
    }
}

impl Actions {
    pub(super) fn holding_swing(&self) -> bool {
        self.holding_swing
    }

    pub(super) fn reset_tally(&mut self) {
        self.tally.clear();
    }

    pub(super) fn add_tally(&self, tally: &mut TallySummary) {
        for (&a, result) in &self.tally {
            if matches!(
                a,
                Pummel | ShieldBash | MockingBlow | SpearingStrike | ThunderClap | Grenade | Slam
            ) {
                tally.sources.push(SourceLine {
                    source: a.id().into(),
                    label: a.name().into(),
                    count: f64::from(result.count),
                    damage: result.damage,
                    crits: f64::from(result.crits),
                });
            } else {
                tally.utility.push(NamedCount {
                    name: a.name().into(),
                    count: f64::from(result.count),
                    damage: None,
                });
            }
        }
    }
}

fn max_health(config: &TrainerConfig, stats: StatBlock) -> f64 {
    let stamina = (stats.get(Add::Sta) * if config.buffs.kings { 1.1 } else { 1.0 }).floor();
    let endurance = if Race::parse(&config.race) == Some(Race::Tauren) {
        1.05
    } else {
        1.0
    };
    (BASE_HEALTH + stamina.min(20.0) + (stamina - 20.0).max(0.0) * 15.0) * endurance
}

fn troll_regen(config: &TrainerConfig) -> f64 {
    if Race::parse(&config.race) != Some(Race::Troll) {
        return 0.0;
    }
    let db = crate::data::db();
    let mut spirit = 46.0;
    if config.buffs.mark_of_the_wild {
        spirit += 16.0;
    }
    for g in &config.gear {
        if let Some(item) = db.item(g.id) {
            spirit += item.stats.get("spi").copied().unwrap_or(0.0);
            if let Some(enchant) = db.enchant(g.enchant, item.slot) {
                spirit += enchant.stats.get("spi").copied().unwrap_or(0.0);
            }
        }
    }
    if config.buffs.kings {
        spirit = (spirit * 1.1).floor();
    }
    (spirit.min(50.0) * 0.625 + (spirit - 50.0).max(0.0) * 0.5) * 1.517 * 0.24
}

impl Loadout {
    fn build(config: &TrainerConfig, original: &Player, shield: bool) -> Option<Self> {
        let mut variant = config.clone();
        let old = variant.gear.iter().find(|e| e.slot == "offHand");
        let enchant = old.filter(|e| e.id == FROSTBITE).map_or(0, |e| e.enchant);
        variant.gear.retain(|e| e.slot != "offHand");
        if !shield {
            variant.gear.push(GearEntry {
                slot: "offHand".into(),
                id: FROSTBITE,
                enchant,
            });
        }
        let (mut p, _) = variant.build_for(Mode::Manual).ok()?;
        if shield {
            p.stats.bump(Add::Sta, 14.0);
        }
        let proc_masks = original
            .procs
            .iter()
            .map(|pr| {
                p.procs
                    .iter()
                    .find(|q| q.name == pr.name && q.event == pr.event && q.mask & pr.mask != 0)
                    .map_or(0, |q| pr.mask & q.mask)
            })
            .collect();
        Some(Self {
            weapon: p.oh,
            stats: p.stats,
            armor_ignore: p.armor_ignore,
            skill_bonus: p.mh.skill_bonus,
            proc_masks,
            max_health: max_health(config, p.stats),
        })
    }
}

impl LiveSim {
    pub(super) fn init_actions(&mut self, config: &TrainerConfig) {
        let max = max_health(config, self.p.stats);
        let mut rng = self.rng.clone();
        let protection = config
            .talents
            .split('-')
            .nth(2)
            .unwrap_or_default()
            .as_bytes();
        let loadouts = if self.p.mh.two_hand || !self.recorder.manual {
            None
        } else {
            Loadout::build(config, &self.p, false)
                .zip(Loadout::build(config, &self.p, true))
                .map(|(axe, shield)| Rc::new([axe, shield]))
        };
        self.recorder.actions = Actions {
            health: Health {
                current: max,
                max,
                base: BASE_HEALTH,
            },
            health_rng: Rng::new(rng.next_u64()),
            healing_procs: self
                .p
                .procs
                .iter()
                .map(|proc| match proc.action {
                    Action::Buff(i) if self.p.buffs[i].name == "Holy Strength" => {
                        Some(HealingProc::Crusader)
                    }
                    Action::Rage(10.0)
                        if matches!(
                            proc.name.as_str(),
                            "Battlegear of Heroism (4-piece bonus)"
                                | "Battlegear of Valor (5-piece bonus)"
                        ) =>
                    {
                        Some(HealingProc::Resolve)
                    }
                    _ => None,
                })
                .collect(),
            regen: troll_regen(config),
            flask_slot: self
                .p
                .on_use
                .iter()
                .position(|item| item.name == "Diamond Flask"),
            gore_rank: self.p.talents.gore_drinker,
            sapper: self.p.on_use.iter().find_map(|item| match item.action {
                Action::Explosive {
                    self_min, self_max, ..
                } if self_max > 0.0 => Some((self_min, self_max)),
                _ => None,
            }),
            double_spear: config.encounter.mob_type.as_ref().is_some_and(|name| {
                name.eq_ignore_ascii_case("giant") || name.eq_ignore_ascii_case("dragonkin")
            }),
            last_stand: protection.get(6) == Some(&b'1'),
            loadouts,
            ..Actions::default()
        };
    }

    pub(super) fn player_health(&self) -> Health {
        self.recorder.actions.health
    }

    pub(super) fn change_health(&mut self, source: &'static str, amount: f64) {
        self.recorder.change_health(self.t, source, amount);
    }

    pub(super) fn equipment(&self) -> Equipment {
        if self.recorder.actions.shield {
            return Equipment {
                off_hand_id: Some(IMMOVABLE_OBJECT),
                off_hand_name: Some(EquipShield.name().into()),
                shield: true,
                two_handed: false,
            };
        }
        Equipment {
            off_hand_id: self.p.oh.as_ref().map(|w| w.item_id),
            off_hand_name: self.p.oh.as_ref().map(|w| w.name.clone()),
            shield: false,
            two_handed: self.p.mh.two_hand,
        }
    }

    fn change_max_health(&mut self, source: &'static str, delta: f64) {
        let health = &mut self.recorder.actions.health;
        health.max += delta;
        let amount = delta.max((1.0 - health.current).min(0.0));
        self.change_health(source, amount);
    }

    fn equip(&mut self, a: Reactive) {
        let shield = a == EquipShield;
        let Some(choices) = self.recorder.actions.loadouts.clone() else {
            return;
        };
        let set = &choices[usize::from(shield)];
        self.recorder.actions.shield = shield;
        if !shield {
            self.fade_action(ShieldBlock);
            self.fade_action(ShieldWall);
        }
        let player = Rc::make_mut(&mut self.p);
        self.cur.remove(&player.stats);
        self.cur.accumulate(&set.stats);
        player.stats = set.stats;
        player.oh = set.weapon.clone();
        player.armor_ignore = set.armor_ignore;
        player.mh.skill_bonus = set.skill_bonus;
        for (proc, &mask) in player.procs.iter_mut().zip(&set.proc_masks) {
            proc.mask = mask;
        }
        self.refresh();
        self.change_max_health(
            a.id(),
            set.max_health + self.recorder.actions.last_stand_bonus - self.player_health().max,
        );
        self.oh_at = INF;
        if self.recorder.actions.in_combat {
            if self.gcd < self.t + GCD {
                self.start_gcd(GCD);
            }
            self.mh_at = self.t + self.swing_duration(Hand::Main);
            if !shield {
                self.oh_at = self.t + self.swing_duration(Hand::Off);
            }
        }
    }

    pub(super) fn apply_prepull_health(&mut self) {
        if self.p.opts.prepull {
            self.recorder.apply_health_cost(-3.0, Command::Bloodrage);
            if self.p.talents.reckless_swings > 0 {
                self.recorder
                    .apply_health_cost(-1.5, Command::RecklessSwings);
            }
        }
    }

    pub(super) fn rebase_actions(&mut self, delta: f64) {
        let state = &mut self.recorder.actions;
        state.in_combat = true;
        for t in state.ready.values_mut().chain(state.expires.values_mut()) {
            *t -= delta;
        }
        state.gore_until -= delta;
        state.flask_at -= delta;
        state.slam_at -= delta;
        if state.regen > 0.0 && state.health.current < state.health.max {
            state.regen_at = REGEN_PERIOD;
        }
    }

    pub(super) fn next_action_event(&self) -> f64 {
        let state = &self.recorder.actions;
        state.expires.values().copied().fold(
            state
                .gore_until
                .min(state.regen_at)
                .min(state.flask_at)
                .min(state.slam_at),
            f64::min,
        )
    }

    pub(super) fn process_action_events(&mut self) {
        let t = self.t;
        if self.recorder.actions.slam_at <= t {
            self.complete_slam();
        }
        while let Some(a) = self
            .recorder
            .actions
            .expires
            .iter()
            .find_map(|(&a, &until)| (until <= t).then_some(a))
        {
            self.fade_action(a);
        }
        if self.recorder.actions.gore_until <= t {
            self.recorder.fade_gore(t);
        }
        if self.recorder.actions.flask_at <= t {
            self.change_health("diamond_flask", 224.0);
            let state = &mut self.recorder.actions;
            state.flask_ticks -= 1;
            state.flask_at = if state.flask_ticks > 0 {
                state.flask_at + 1.0
            } else {
                INF
            };
        }
        if self.recorder.actions.regen_at <= t {
            self.change_health("regeneration", self.recorder.actions.regen);
            let state = &mut self.recorder.actions;
            state.regen_at =
                if state.health.current > 0.0 && state.health.current < state.health.max {
                    state.regen_at + REGEN_PERIOD
                } else {
                    INF
                };
        }
    }

    pub(super) fn action_auras(&self, own: &mut Vec<AuraView>, other: &mut Vec<AuraView>) {
        let state = &self.recorder.actions;
        for (&a, &until) in &state.expires {
            let list = if a.hostile() { &mut *other } else { &mut *own };
            list.push(AuraView {
                setting: None,
                id: a.id().into(),
                name: a.name().into(),
                remaining: Some((until - self.t).max(0.0)),
                stacks: a.stacks(),
            });
        }
        if state.gore_charges > 0 {
            own.push(AuraView {
                setting: None,
                id: "gore_drinker".into(),
                name: "Gore Drinker".into(),
                remaining: Some((state.gore_until - self.t).max(0.0)),
                stacks: state.gore_charges,
            });
        }
    }

    pub(super) fn take_interrupt(&mut self) -> Option<&'static str> {
        self.recorder.actions.interrupt.take()
    }
}

impl Trace {
    fn change_health(&mut self, t: f64, source: &'static str, delta: f64) {
        let state = &mut self.actions;
        let h = &mut state.health;
        let before = h.current;
        h.current = (h.current + delta).clamp(0.0, h.max);
        if state.in_combat && state.regen > 0.0 && !state.regen_at.is_finite() && h.current < h.max
        {
            state.regen_at = ((t.max(0.0) / REGEN_PERIOD).floor() + 1.0) * REGEN_PERIOD;
        }
        if h.current != before {
            self.events.push(CombatEvent::Health {
                t,
                actor_id: "player",
                source,
                amount: h.current - before,
                current: h.current,
                max: h.max,
            });
        }
    }

    pub(super) fn apply_health_cost(&mut self, t: f64, c: Command) {
        match c {
            Command::Bloodrage => self.change_health(t, "bloodrage", -BASE_HEALTH * 0.20),
            Command::RecklessSwings => {
                self.change_health(t, "reckless_swings", -BASE_HEALTH * 0.25)
            }
            Command::BerserkerRage | Command::DeathWish => {}
            Command::Use(i) if self.actions.flask_slot == Some(i) => {
                self.actions.flask_at = t + 1.0;
                self.actions.flask_ticks = 5;
                return;
            }
            _ => return,
        }
        self.gain_gore(t);
    }

    pub(in crate::sim) fn action_proc(&mut self, t: f64, slot: usize, crit: f64) {
        if self.advising {
            return;
        }
        let Some(Some(proc)) = self.actions.healing_procs.get(slot) else {
            return;
        };
        let rng = &mut self.actions.health_rng;
        let (source, amount) = match proc {
            HealingProc::Crusader => ("holy_strength", rng.range(75.0, 125.0)),
            HealingProc::Resolve => {
                let roll = rng.range(88.0, 132.0).round();
                (
                    "warriors_resolve",
                    if rng.chance(crit) {
                        roll * SPELL_CRIT_MULT
                    } else {
                        roll
                    },
                )
            }
        };
        self.change_health(t, source, amount);
    }

    pub(super) fn action_aura(&mut self, t: f64, def: &BuffDef, change: &'static str) {
        if !self.advising && def.name == "Enrage" && change != "fade" {
            self.gain_gore(t);
        }
    }

    pub(in crate::sim) fn sapper_damage(
        &mut self,
        t: f64,
        stance: Stance,
        crit: f64,
        death_wish: bool,
        recklessness: bool,
    ) {
        if self.advising {
            return;
        }
        let Some((min, max)) = self.actions.sapper else {
            return;
        };
        let mut amount = self.actions.health_rng.range(min, max).round();
        if self.actions.health_rng.chance(crit) {
            amount *= SPELL_CRIT_MULT;
        }
        amount *= match stance {
            Stance::Battle => 1.0,
            Stance::Defensive => 0.9,
            Stance::Berserker => 1.1,
        };
        if death_wish {
            amount *= 1.05;
        }
        if recklessness {
            amount *= 1.2;
        }
        if self.actions.expires.contains_key(&ShieldWall) {
            amount *= 0.4;
        }
        if self.actions.absorb > 0.0 {
            let absorbed = amount.min(self.actions.absorb);
            amount -= absorbed;
            self.actions.absorb -= absorbed;
            if self.actions.absorb <= 0.0 {
                self.actions.expires.remove(&FireProtection);
                self.effect(
                    t,
                    FireProtection.id(),
                    FireProtection.name(),
                    "self",
                    "fade",
                );
            }
        }
        self.change_health(t, "goblin_sapper_charge", -amount);
    }

    fn gain_gore(&mut self, t: f64) {
        if self.actions.gore_rank == 0 {
            return;
        }
        let change = if self.actions.gore_charges == 0 {
            "gain"
        } else {
            "refresh"
        };
        self.actions.gore_charges = 3;
        self.actions.gore_until = t + 8.0;
        self.effect(t, "gore_drinker", "Gore Drinker", "self", change);
    }

    fn fade_gore(&mut self, t: f64) {
        self.actions.gore_charges = 0;
        self.actions.gore_until = INF;
        self.effect(t, "gore_drinker", "Gore Drinker", "self", "fade");
    }

    fn consume_gore(&mut self, t: f64) {
        if self.actions.gore_charges == 0 || self.actions.gore_until <= t {
            return;
        }
        let heal = self.actions.health.max * 0.005 * f64::from(self.actions.gore_rank);
        self.change_health(t, "gore_drinker", heal);
        self.actions.gore_charges -= 1;
        if self.actions.gore_charges == 0 {
            self.fade_gore(t);
        }
    }

    pub(in crate::sim) fn action_hit(&mut self, t: f64, src: Src, amount: f64, outcome: Outcome) {
        if self.advising || self.actions.gore_rank == 0 || !outcome.landed() || amount <= 0.0 {
            return;
        }
        if !matches!(
            src,
            Src::Rend | Src::DeepWounds | Src::ItemProc | Src::Explosive
        ) {
            self.consume_gore(t);
        }
        if src == Src::Bloodthirst {
            self.gain_gore(t);
        }
    }
}

impl LiveSim {
    pub(super) fn check_reactive(&self, c: Command) -> Result<(), DenyReason> {
        let state = &self.recorder.actions;
        let Command::Reactive(a) = c else {
            return Ok(());
        };
        let talents = &self.p.talents;
        if a == Slam && self.recorder.moving {
            return Err(DenyReason::Moving);
        }
        if a.required_stance().is_some_and(|s| s != self.stance)
            || matches!(a, ShieldBash | ThunderClap) && self.stance == Stance::Berserker
        {
            return Err(DenyReason::Stance);
        }
        match a {
            ShieldBash | ShieldBlock | ShieldWall if !state.shield => {
                Err(DenyReason::ShieldRequired)
            }
            EquipShield | EquipFrostbite if self.p.mh.two_hand => Err(DenyReason::TwoHanded),
            EquipShield | EquipFrostbite if state.loadouts.is_none() => {
                Err(DenyReason::Unavailable)
            }
            EquipFrostbite if self.p.mh.item_id == FROSTBITE => Err(DenyReason::Unavailable),
            VictoryRush => Err(DenyReason::NeedsKill),
            Revenge => Err(DenyReason::NeedsDefense),
            LastStand if !state.last_stand => Err(DenyReason::Talent),
            SpearingStrike if talents.spearing_strike == 0 => Err(DenyReason::Talent),
            SweepingStrikes if talents.sweeping_strikes == 0 => Err(DenyReason::Talent),
            PiercingHowl if talents.piercing_howl == 0 => Err(DenyReason::Talent),
            HealingPotion | Healthstone | Tuber if state.health.current >= state.health.max => {
                Err(DenyReason::Health)
            }
            _ => Ok(()),
        }
    }

    pub(super) fn reactive_ready(&self, a: Reactive) -> f64 {
        let mut ready = self
            .recorder
            .actions
            .ready
            .get(&a.timer())
            .copied()
            .unwrap_or(-INF);
        match a {
            Grenade => ready = ready.max(self.group_lock[LOCK_EXPLOSIVE]),
            Revenge => ready = ready.max(self.op_ready),
            _ if a.potion() => {
                for (i, item) in self.p.on_use.iter().enumerate() {
                    if matches!(item.action, Action::RagePotion { .. }) {
                        ready = ready.max(self.use_ready[i]);
                    } else if item.name == "Diamond Flask" {
                        ready = ready.max(self.use_ready[i] - item.cooldown + 60.0);
                    }
                }
            }
            _ => {}
        }
        ready
    }

    fn gain_action(&mut self, a: Reactive) {
        let change = if self
            .recorder
            .actions
            .expires
            .insert(a, self.t + a.duration())
            .is_some()
        {
            "refresh"
        } else {
            "gain"
        };
        self.recorder
            .effect(self.t, a.id(), a.name(), a.aura_on(), change);
        match a {
            LastStand => {
                let bonus = self.player_health().max * 0.30;
                self.recorder.actions.last_stand_bonus = bonus;
                self.change_max_health(a.id(), bonus);
            }
            Frenzy if change == "gain" => {
                self.cur.bump(Add::Ap, 80.0);
                self.refresh();
            }
            FireProtection => {
                self.recorder.actions.absorb = self
                    .recorder
                    .actions
                    .health_rng
                    .range(1950.0, 3250.0)
                    .round();
            }
            _ => {}
        }
    }

    fn fade_action(&mut self, a: Reactive) {
        if self.recorder.actions.expires.remove(&a).is_none() {
            return;
        }
        self.recorder
            .effect(self.t, a.id(), a.name(), a.aura_on(), "fade");
        match a {
            LastStand => {
                let bonus = std::mem::take(&mut self.recorder.actions.last_stand_bonus);
                self.change_max_health(a.id(), -bonus);
            }
            Frenzy => {
                self.cur.bump(Add::Ap, -80.0);
                self.refresh();
            }
            FireProtection => self.recorder.actions.absorb = 0.0,
            _ => {}
        }
    }

    fn action_damage(&mut self, a: Reactive, amount: f64, outcome: Outcome) {
        let tally = self.recorder.actions.tally.entry(a).or_default();
        tally.damage += amount;
        tally.crits += u32::from(outcome == Outcome::Crit);
        self.dmg += amount;
        self.recorder.history.damage(
            self.t,
            a.id(),
            a.name(),
            a.melee().then_some("main"),
            amount,
            outcome,
            self.rage,
        );
        self.recorder.events.push(CombatEvent::Damage {
            t: self.t,
            source: a.id(),
            label: a.name(),
            amount,
            outcome,
            hand: a.melee().then_some("main"),
        });
        if a.melee() && amount > 0.0 {
            self.recorder.consume_gore(self.t);
        }
    }

    fn action_strike(&mut self, a: Reactive) -> bool {
        let base = match a {
            Pummel => 50.0,
            Slam => self.weapon_damage(Hand::Main, false, 0.0) + 87.0,
            ShieldBash => 45.0,
            MockingBlow => 93.0,
            SpearingStrike => self.weapon_damage(Hand::Main, true, 0.0) * 0.75,
            Disarm => 0.0,
            _ => unreachable!(),
        };
        let (mut outcome, mult) =
            self.yellow_outcome(Hand::Main, 0.0, self.ability_crit_mult(), true);
        if a == Disarm && outcome == Outcome::Crit {
            outcome = Outcome::Hit;
        }
        if a != Disarm || !outcome.landed() {
            let bonus = if a == SpearingStrike && self.recorder.actions.double_spear {
                2.0
            } else {
                1.0
            };
            let damage = if outcome.landed() {
                self.mitigate(base, 1.0) * mult * bonus
            } else {
                0.0
            };
            self.action_damage(a, damage, outcome);
        }
        if a == ShieldBash {
            self.after_attack(Hand::Main, 0, outcome, false, false, usize::MAX - 1);
        } else {
            self.special_followup(Hand::Main, MH_SPECIAL, outcome);
        }
        if outcome.landed() {
            if matches!(a, Pummel | ShieldBash) {
                self.recorder.actions.interrupt = Some(a.id());
            }
        } else {
            self.add_rage(a.cost(&self.p) * MISS_REFUND);
        }
        outcome.landed()
    }

    fn action_spell(&mut self, a: Reactive) -> bool {
        if (a == Grenade && self.recorder.ground_miss) || self.rng.chance(self.spell_miss) {
            self.action_damage(a, 0.0, Outcome::Miss);
            return false;
        }
        let amount = match a {
            ThunderClap => self.mitigate(103.0 + 0.07 * self.ap, 1.0),
            Grenade => self.rng.range(300.0, 500.0).round(),
            _ => return true,
        };
        if self.rng.chance(self.spell_crit) {
            self.action_damage(a, amount * SPELL_CRIT_MULT, Outcome::Crit);
        } else {
            self.action_damage(a, amount, Outcome::Hit);
        }
        true
    }

    fn start_slam(&mut self) {
        let duration = 1.5 - 0.25 * f64::from(self.p.talents.improved_slam);
        self.start_gcd(duration.max(1.0));
        self.cast_until = self.t + duration;
        self.recorder.active_cast = Some((Command::Reactive(Slam), duration));
        self.recorder.actions.holding_swing = self.p.talents.improved_slam == 0;
        self.recorder.actions.slam_at = self.cast_until;
    }

    pub(super) fn cancel_slam(&mut self) {
        if self.recorder.actions.slam_at == INF {
            return;
        }
        if self.recorder.moving {
            self.recorder
                .history
                .deny_slam(self.t, DenyReason::Moving, self.rage);
            self.recorder.events.push(CombatEvent::Denied {
                t: self.t,
                command: Slam.id().into(),
                reason: DenyReason::Moving,
            });
        }
        self.cast_until = self.t;
        self.recorder.active_cast = None;
        self.recorder.actions.slam_at = INF;
        self.recorder.actions.holding_swing = false;
    }

    fn complete_slam(&mut self) {
        let reset = self.recorder.actions.holding_swing;
        self.cancel_slam();
        self.recorder.history.resume_slam(self.rage);
        let cost = Slam.cost(&self.p);
        if self.recorder.attack_blocked || self.rage < cost {
            let reason = if self.recorder.wrong_facing {
                DenyReason::WrongFacing
            } else if self.recorder.attack_blocked {
                DenyReason::OutOfRange
            } else {
                DenyReason::Rage
            };
            self.recorder.history.deny_slam(self.t, reason, self.rage);
            self.recorder.history.finish(self.rage);
            self.recorder.events.push(CombatEvent::Denied {
                t: self.t,
                command: Slam.id().into(),
                reason,
            });
            return;
        }
        if reset {
            self.mh_at = self.t + self.swing_duration(Hand::Main);
            if self.p.oh.is_some() {
                self.oh_at = self.t + self.swing_duration(Hand::Off);
            }
        }
        self.rage -= cost;
        self.recorder
            .actions
            .ready
            .insert(Slam, self.t + Slam.cooldown(&self.p));
        self.recorder.actions.tally.entry(Slam).or_default().count += 1;
        self.action_strike(Slam);
        self.flush_extra();
        self.recorder.history.finish(self.rage);
    }

    pub(super) fn cast_reactive(&mut self, a: Reactive) {
        if (a == EquipShield && self.recorder.actions.shield)
            || (a == EquipFrostbite && self.p.oh.as_ref().is_some_and(|w| w.item_id == FROSTBITE))
        {
            return;
        }
        self.cast_event(Command::Reactive(a));
        if a == Slam {
            return self.start_slam();
        }
        self.recorder.actions.tally.entry(a).or_default().count += 1;
        self.rage -= a.cost(&self.p);
        if a.on_gcd() {
            self.start_gcd(GCD);
        }
        let ready = self.t + a.cooldown(&self.p);
        self.recorder.actions.ready.insert(a.timer(), ready);
        if a.potion() {
            for (i, item) in self.p.on_use.iter().enumerate() {
                if matches!(item.action, Action::RagePotion { .. }) {
                    self.use_ready[i] = self.use_ready[i].max(ready);
                } else if item.name == "Diamond Flask" {
                    self.use_ready[i] = self.use_ready[i].max(self.t + 60.0);
                }
            }
        }
        let landed = match a {
            EquipShield | EquipFrostbite => return self.equip(a),
            HealingPotion | Healthstone | Tuber => {
                let rng = &mut self.recorder.actions.health_rng;
                let base = match a {
                    HealingPotion => rng.range(1312.5, 2187.5).round(),
                    Healthstone => 1800.0,
                    _ => rng.range(875.0, 1125.0).round(),
                };
                let amount = if rng.chance(self.spell_crit) {
                    base * SPELL_CRIT_MULT
                } else {
                    base
                };
                return self.change_health(a.id(), amount);
            }
            Grenade => {
                self.group_lock[LOCK_EXPLOSIVE] = ready;
                self.cast_until = self.t + 1.0;
                self.recorder.active_cast = Some((Command::Reactive(a), 1.0));
                self.clear_swing();
                self.action_spell(a)
            }
            Pummel | ShieldBash | MockingBlow | SpearingStrike | Disarm => self.action_strike(a),
            ThunderClap | Taunt | ChallengingShout | IntimidatingShout | DemoralizingShout
            | PiercingHowl => self.action_spell(a),
            Revenge | VictoryRush => unreachable!(),
            _ => true,
        };
        if landed && a.duration() > 0.0 {
            self.gain_action(a);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn profile() -> TrainerConfig {
        let mut config =
            TrainerConfig::new(Settings::default(), empty_gear(), Encounter::default());
        config.talents = "30303213002-050530045122100231".into();
        config.gear = [
            ("head", 16731, 0),
            ("neck", 22150, 0),
            ("shoulder", 226858, 0),
            ("back", 272414, 0),
            ("chest", 272479, 0),
            ("wrist", 12936, 927),
            ("hands", 226861, 927),
            ("waist", 272403, 0),
            ("legs", 226859, 2543),
            ("feet", 226857, 0),
            ("finger1", 272408, 0),
            ("finger2", 19325, 0),
            ("trinket1", 274444, 0),
            ("trinket2", 20130, 0),
            ("mainHand", 22384, 1900),
            ("offHand", 19103, 1900),
            ("ranged", 19107, 0),
        ]
        .map(|(slot, id, enchant)| GearEntry {
            slot: slot.into(),
            id,
            enchant,
        })
        .into();
        config.race = "Troll".into();
        config.buffs = Buffs::none();
        config.debuffs = Debuffs::none();
        config.consumables = Consumables::none();
        config.consumables.rage_potion = RagePotion::Great;
        config.encounter.variation = 0.0;
        config.encounter.target_armor = 0.0;
        config.rotation.prepull = false;
        config.rotation.stance_snapshot = false;
        config.rotation.starting_rage = 80.0;
        config.session.auto_prepull = false;
        config
    }

    fn manual(config: TrainerConfig, seed: u64) -> LiveSession {
        let preparing = config.session.starting_distance.is_some();
        let mut session = LiveSession::new(config, seed, Mode::Manual).unwrap();
        if !preparing {
            session.start();
        }
        session
    }

    fn cast(s: &mut LiveSession, id: &str) {
        let result = s.press(id);
        assert_eq!(result.outcome, PressOutcome::Cast, "{result:?}");
    }

    fn near(actual: f64, expected: f64) {
        assert!(
            (actual - expected).abs() < 1e-7,
            "got {actual} expected {expected}"
        );
    }

    #[test]
    fn saved_kick_slam_and_both_equips_resolve_against_real_commands() {
        let saved: serde_json::Value =
            serde_json::from_str(include_str!("../../trainer/profile/profile.json")).unwrap();
        let commands = manual(profile(), 42);
        for (key, macro_name, names) in [
            (
                "F",
                "Kick",
                ["Pummel", "Shield Bash", "Berserker Stance"].as_slice(),
            ),
            (
                "META-2",
                "DefShield",
                ["Defensive Stance", "The Immovable Object"].as_slice(),
            ),
            (
                "META-3",
                "ZerkDual",
                ["Berserker Stance", "Frostbite"].as_slice(),
            ),
            ("META-6", "Slam", ["Slam"].as_slice()),
        ] {
            let bind = saved["binds"]
                .as_array()
                .unwrap()
                .iter()
                .find(|b| b["key"] == key)
                .unwrap();
            let slot = bind["slot"].to_string();
            assert_eq!(saved["slots"][slot]["name"], macro_name);
            let body = saved["macros"][macro_name]["body"].as_str().unwrap();
            for &name in names {
                assert!(body.contains(name));
                assert_eq!(
                    commands
                        .commands()
                        .iter()
                        .filter(|c| c.spell_names.iter().any(|n| n == name))
                        .count(),
                    1,
                    "{name}"
                );
            }
        }
    }

    #[test]
    fn pummel_rolls_a_real_main_hand_special_without_a_cast_to_interrupt() {
        let cfg = profile();
        let mut seen = [0; 3];
        for seed in 1..=256 {
            let mut s = manual(cfg.clone(), seed);
            cast(&mut s, "pummel");
            let snap = s.snapshot();
            near(snap.gcd.remaining, 1.5);
            near(snap.commands["pummel"].cooldown.remaining, 10.0);
            near(snap.commands["shield_bash"].cooldown.remaining, 10.0);
            let rage = snap.rage;
            let events = s.advance(0.0);
            let (amount, result) = events
                .iter()
                .find_map(|e| match e {
                    CombatEvent::Damage {
                        source: "pummel",
                        amount,
                        outcome,
                        hand: Some("main"),
                        ..
                    } => Some((*amount, *outcome)),
                    _ => None,
                })
                .unwrap();
            let expected = match result {
                Outcome::Hit => {
                    seen[0] += 1;
                    50.0
                }
                Outcome::Crit => {
                    seen[1] += 1;
                    110.0
                }
                Outcome::Dodge | Outcome::Miss => {
                    seen[2] += 1;
                    0.0
                }
                _ => panic!("unexpected {result:?}"),
            };
            near(amount, expected);
            near(rage, if result.landed() { 70.0 } else { 78.0 });
            let report = s.finish();
            let line = report
                .tally
                .sources
                .iter()
                .find(|row| row.source == "pummel")
                .unwrap();
            near(line.damage, expected);
            near(line.count, 1.0);
            near(line.crits, if result == Outcome::Crit { 1.0 } else { 0.0 });
            near(
                report.tally.damage,
                report.tally.sources.iter().map(|row| row.damage).sum(),
            );
        }
        assert!(seen.iter().all(|&count| count > 0));
        println!("Pummel over 256 seeds, hit/crit/avoided {seen:?}");
    }

    #[test]
    fn defshield_then_kick_and_zerkdual_change_swing_damage_health_and_cooldowns() {
        let mut cfg = profile();
        cfg.session.starting_distance = Some(4.5);
        cfg.buffs.windfury = true;
        let mut s = manual(cfg, 42);
        let ap = s.snapshot().attack_power;
        let full = s.snapshot().player_health.max;
        assert_eq!(s.snapshot().equipment.off_hand_id, Some(19103));
        cast(&mut s, "defensive_stance");
        assert_eq!(
            s.press("shield_bash").reason,
            Some(DenyReason::ShieldRequired)
        );
        cast(&mut s, "equip_immovable_object");
        let snap = s.snapshot();
        assert_eq!(snap.equipment.off_hand_id, Some(19321));
        assert!(snap.equipment.shield && snap.swing.off.is_none());
        near(snap.attack_power, ap - 30.0);
        near(snap.player_health.max, full + 210.0);
        near(snap.gcd.remaining, 0.0);
        cast(&mut s, "bloodrage");
        cast(&mut s, "start_attack");
        cast(&mut s, "shield_bash");
        let events = s.advance(0.0);
        assert!(events.iter().any(|e| matches!(
            e,
            CombatEvent::Damage {
                source: "shield_bash",
                ..
            }
        )));
        assert!(!events.iter().any(|e| matches!(
            e,
            CombatEvent::Damage {
                source: "windfury",
                ..
            }
        )));
        near(s.snapshot().commands["pummel"].cooldown.remaining, 12.0);
        assert!(!s.advance(4.0).iter().any(|e| matches!(
            e,
            CombatEvent::Damage {
                hand: Some("off"),
                ..
            }
        )));
        cast(&mut s, "berserker_stance");
        cast(&mut s, "equip_frostbite");
        let snap = s.snapshot();
        assert_eq!(snap.equipment.off_hand_id, Some(19103));
        near(snap.player_health.max, full);
        near(snap.gcd.remaining, 1.5);
        near(snap.swing.main.remaining, snap.swing.main.total);
        let off = snap.swing.off.unwrap();
        near(off.remaining, off.total);
        near(snap.commands["pummel"].cooldown.remaining, 8.0);
        s.advance(1.5);
        assert_eq!(s.press("pummel").reason, Some(DenyReason::Cooldown));
        assert!(s.advance(2.0).iter().any(|e| matches!(
            e,
            CombatEvent::Damage {
                hand: Some("off"),
                ..
            }
        )));
    }

    #[test]
    fn paid_health_and_recovery_cross_the_pull_without_moving_combat_dice() {
        let mut cfg = profile();
        cfg.session.starting_distance = Some(4.5);
        let mut s = manual(cfg, 42);
        let hp = s.snapshot().player_health;
        near(hp.base, 1689.0);
        near(hp.max, 5534.0);
        near(hp.current, hp.max);
        cast(&mut s, "bloodrage");
        cast(&mut s, "reckless_swings");
        let events = s.advance(0.5);
        let deltas: Vec<_> = events
            .iter()
            .filter_map(|e| match e {
                CombatEvent::Health {
                    actor_id: "player",
                    source,
                    amount,
                    ..
                } => Some((*source, *amount)),
                _ => None,
            })
            .collect();
        assert_eq!(deltas.len(), 2);
        assert_eq!(deltas[0].0, "bloodrage");
        assert_eq!(deltas[1].0, "reckless_swings");
        near(deltas[0].1, -337.8);
        near(deltas[1].1, -422.25);
        cast(&mut s, "start_attack");
        cast(&mut s, "stop_attack");
        near(s.snapshot().player_health.current, hp.max - 760.05);
        s.advance(2.01);
        near(s.snapshot().player_health.current, hp.max - 760.05);
        let ticks = s.advance(0.02);
        assert!(ticks.iter().any(|e| matches!(
            e,
            CombatEvent::Health {
                source: "regeneration",
                t: 2.02,
                ..
            }
        )));
        near(
            s.snapshot().player_health.current,
            hp.max - 760.05 + 11.92362,
        );
        let mut rng = s.sim.rng.clone();
        cast(&mut s, "major_healing_potion");
        near(s.snapshot().player_health.current, hp.max);
        assert_eq!(rng.next_u64(), s.sim.rng.clone().next_u64());
        let great = s
            .commands()
            .iter()
            .find(|c| c.name == "Great Rage Potion")
            .unwrap()
            .id
            .clone();
        assert_eq!(s.press(&great).reason, Some(DenyReason::Cooldown));
        near(
            s.snapshot().commands[great.as_str()].cooldown.remaining,
            120.0,
        );
    }

    #[test]
    fn health_spending_is_clamped_and_separate_from_damage() {
        let mut s = manual(profile(), 42);
        cast(&mut s, "stop_attack");
        s.sim.change_health("test", -5514.0);
        cast(&mut s, "bloodrage");
        near(s.snapshot().player_health.current, 0.0);
        let events = s.advance(2.02);
        assert!(events.iter().any(|e| matches!(
            e,
            CombatEvent::Health {
                t: 0.0,
                source: "bloodrage",
                amount: -20.0,
                current: 0.0,
                ..
            }
        )));
        assert!(
            !events
                .iter()
                .any(|e| matches!(e, CombatEvent::Damage { .. }))
        );
        near(s.snapshot().player_health.current, 11.92362);
        assert!(!s.snapshot().finished);
        println!(
            "20 HP test boundary at t=0, Bloodrage spends 20, zero HP until Troll tick at 2.02 s"
        );
    }

    #[test]
    fn gore_drinker_uses_three_charges_on_landed_melee_only() {
        let mut cfg = profile();
        assert_eq!(manual(cfg.clone(), 42).sim.recorder.actions.gore_rank, 0);
        cfg.talents = "30303213002-050530025122120231".into();
        let mut s = manual(cfg, 42);
        let trace = &mut s.sim.recorder;
        assert_eq!(trace.actions.gore_rank, 2);
        trace.apply_health_cost(0.0, Command::Bloodrage);
        let paid = trace.actions.health.current;
        trace.action_hit(0.0, Src::Bloodthirst, 0.0, Outcome::Miss);
        trace.action_hit(0.5, Src::DeepWounds, 35.0, Outcome::Hit);
        assert_eq!(trace.actions.gore_charges, 3);
        for t in 1..=4 {
            trace.action_hit(f64::from(t), Src::HeroicStrike, 180.0, Outcome::Hit);
        }
        near(
            trace.actions.health.current,
            paid + 0.03 * trace.actions.health.max,
        );
        assert_eq!(trace.actions.gore_charges, 0);
        trace.action_hit(5.0, Src::Bloodthirst, 230.0, Outcome::Hit);
        assert_eq!(trace.actions.gore_charges, 3);
        near(trace.actions.gore_until, 13.0);
    }

    #[test]
    fn a_buffered_kick_rechecks_contact_and_stance_before_spending() {
        for (stance, reason) in [(false, DenyReason::WrongFacing), (true, DenyReason::Stance)] {
            let mut s = manual(profile(), 13);
            cast(&mut s, "reckless_swings");
            s.advance(0.7);
            assert_eq!(s.press("pummel").outcome, PressOutcome::Queued);
            if stance {
                cast(&mut s, "battle_stance");
            } else {
                s.motion(MotionInput {
                    facing: Some(std::f64::consts::PI),
                    ..MotionInput::default()
                });
            }
            let events = s.advance(0.31);
            assert!(events.iter().any(|e| matches!(e, CombatEvent::Denied {
                command, t: 1.0, reason: r, ..
            } if command == "pummel" && *r == reason)));
            assert!(!events.iter().any(|e| matches!(
                e,
                CombatEvent::Damage {
                    source: "pummel",
                    ..
                }
            )));
            near(s.snapshot().commands["shield_bash"].cooldown.remaining, 0.0);
            assert_eq!(s.finish().denied_by_reason[&reason], 1);
        }
    }

    #[test]
    fn shield_locks_and_auras_follow_the_equipped_hand() {
        let mut s = manual(profile(), 17);
        cast(&mut s, "defensive_stance");
        assert_eq!(
            s.press("shield_block").reason,
            Some(DenyReason::ShieldRequired)
        );
        assert_eq!(s.press("revenge").reason, Some(DenyReason::NeedsDefense));
        assert_eq!(s.press("victory_rush").reason, Some(DenyReason::NeedsKill));
        assert_eq!(s.press("last_stand").reason, Some(DenyReason::Talent));
        assert_eq!(s.press("piercing_howl").reason, Some(DenyReason::Talent));
        cast(&mut s, "equip_immovable_object");
        cast(&mut s, "shield_block");
        near(s.snapshot().rage, 15.0);
        near(
            s.snapshot().commands["shield_block"].cooldown.remaining,
            5.0,
        );
        let snap = s.snapshot();
        let block = snap.auras.iter().find(|a| a.id == "shield_block").unwrap();
        assert_eq!(block.stacks, 2);
        assert_eq!(block.remaining, Some(7.0));
        assert_eq!(s.press("shield_wall").reason, Some(DenyReason::Gcd));
        s.advance(0.5);
        cast(&mut s, "equip_immovable_object");
        near(s.snapshot().gcd.remaining, 1.0);
        s.advance(1.0);
        cast(&mut s, "shield_wall");
        near(
            s.snapshot().commands["shield_wall"].cooldown.remaining,
            900.0,
        );
        cast(&mut s, "equip_frostbite");
        assert!(
            !s.snapshot()
                .auras
                .iter()
                .any(|a| a.id == "shield_block" || a.id == "shield_wall")
        );
        let events = s.advance(0.0);
        for removed in ["shield_wall", "shield_block"] {
            assert!(events.iter().any(
                |e| matches!(e, CombatEvent::Aura { id, change: "fade", .. } if id == removed)
            ));
        }
    }

    #[test]
    fn direct_and_radial_range_are_distinct_and_two_hands_stay_two_hands() {
        let mut cfg = profile();
        cfg.session.starting_distance = Some(8.0);
        let mut s = manual(cfg.clone(), 27);
        assert_eq!(s.press("pummel").reason, Some(DenyReason::OutOfRange));
        cast(&mut s, "battle_stance");
        cast(&mut s, "bloodrage");
        let great = s
            .commands()
            .iter()
            .find(|item| item.name == "Great Rage Potion")
            .unwrap()
            .id
            .clone();
        cast(&mut s, &great);
        s.motion(MotionInput {
            facing: Some(std::f64::consts::PI),
            ..MotionInput::default()
        });
        cast(&mut s, "thunder_clap");
        near(
            s.snapshot().commands["thunder_clap"].cooldown.remaining,
            6.0,
        );
        let events = s.advance(0.0);
        assert!(events.iter().any(|e| matches!(
            e,
            CombatEvent::Damage {
                source: "thunder_clap",
                ..
            }
        )));
        cfg.gear.retain(|entry| entry.slot != "offHand");
        cfg.gear
            .iter_mut()
            .find(|entry| entry.slot == "mainHand")
            .unwrap()
            .id = 647;
        let mut two = manual(cfg, 27);
        assert!(two.snapshot().equipment.two_handed);
        for item in ["equip_frostbite", "equip_immovable_object"] {
            assert_eq!(two.press(item).reason, Some(DenyReason::TwoHanded));
        }
        assert!(two.snapshot().swing.off.is_none());
    }

    #[test]
    fn gear_procs_heal_using_the_original_triggers_and_keep_batch_parity() {
        let mut cfg = profile();
        cfg.rotation.prepull = true;
        cfg.session.auto_prepull = true;
        cfg.consumables.sapper = true;
        let (p, enc) = cfg.build().unwrap();
        let mut counts = [0; 3];
        for seed in 1..=10 {
            let mut s = LiveSession::new(cfg.clone(), seed, Mode::Autopilot).unwrap();
            s.start();
            let mut batch = Sim::new(&p, seed);
            let dps = batch.run(&enc);
            let mut health = s.snapshot().player_health.max - 337.8 - 422.25;
            let events = s.advance(enc.duration);
            for event in &events {
                if let CombatEvent::Health {
                    source,
                    amount,
                    current,
                    max,
                    ..
                } = event
                {
                    assert!((0.0..=*max).contains(current));
                    match *source {
                        "holy_strength" => {
                            assert!(
                                *amount > 0.0
                                    && *amount <= 125.0 + 1e-7
                                    && (*amount >= 75.0 - 1e-7 || current == max),
                                "{event:?}"
                            );
                            counts[0] += 1;
                        }
                        "warriors_resolve" => {
                            assert!(
                                *amount > 0.0
                                    && *amount <= 198.0 + 1e-7
                                    && (*amount >= 88.0 - 1e-7 || current == max),
                                "{event:?}"
                            );
                            counts[1] += 1;
                        }
                        "goblin_sapper_charge" => {
                            assert!(*amount < 0.0);
                            counts[2] += 1;
                        }
                        _ => {}
                    }
                    health += amount;
                    near(health, *current);
                }
            }
            near(health, s.snapshot().player_health.current);
            assert_eq!(s.finish().tally.dps, dps);
        }
        assert!(counts.iter().all(|&n| n > 0));
        println!(
            "Ten scripted 180 s fights vs batch, Holy Strength/Resolve/Sapper health events {counts:?}"
        );
    }

    #[test]
    fn diamond_flask_heals_five_ticks_and_keeps_the_existing_channel_lock() {
        let mut s = manual(profile(), 41);
        cast(&mut s, "stop_attack");
        s.sim.change_health("test", -2000.0);
        let flask = s
            .commands()
            .iter()
            .find(|item| item.name == "Diamond Flask")
            .unwrap()
            .id
            .clone();
        cast(&mut s, &flask);
        near(
            s.snapshot().commands["major_healing_potion"]
                .cooldown
                .remaining,
            60.0,
        );
        near(s.snapshot().cast_remaining, 5.0);
        s.advance(0.99);
        let events = s.advance(5.0);
        let heals: Vec<_> = events
            .iter()
            .filter_map(|e| match e {
                CombatEvent::Health {
                    source: "diamond_flask",
                    t,
                    amount,
                    ..
                } => Some((*t, *amount)),
                _ => None,
            })
            .collect();
        assert_eq!(heals.len(), 5);
        for (tick, (t, amount)) in heals.into_iter().enumerate() {
            near(t, (tick + 1) as f64);
            near(amount, 224.0);
        }
    }

    #[test]
    fn slam_commits_only_at_completion_and_resets_both_swings() {
        let mut s = manual(profile(), 42);
        let before = s.snapshot().rage;
        cast(&mut s, "slam");
        let snap = s.snapshot();
        near(snap.gcd.remaining, 1.5);
        near(snap.cast_remaining, 1.5);
        assert_eq!(snap.world.casts[0].id, "slam");
        near(snap.world.casts[0].duration, 1.5);
        let early = s.advance(1.25);
        assert!(
            !early
                .iter()
                .any(|e| matches!(e, CombatEvent::Damage { .. }))
        );
        near(s.snapshot().rage, before + 0.3);
        near(s.snapshot().commands["slam"].cooldown.remaining, 0.0);
        let mut rng = s.sim.rng.clone();
        let w = s.sim.weapon(Hand::Main);
        let expected = s.sim.mitigate(
            87.0 + rng.range(w.min, w.max) + w.speed * s.sim.ap / AP_PER_DPS,
            1.0,
        );
        let impact = s.advance(0.25);
        let (result, amount) = impact
            .iter()
            .find_map(|event| match event {
                CombatEvent::Damage {
                    source: "slam",
                    t: 1.5,
                    hand: Some("main"),
                    amount,
                    outcome,
                    ..
                } => Some((*outcome, *amount)),
                _ => None,
            })
            .unwrap();
        let snap = s.snapshot();
        near(
            amount,
            match result {
                Outcome::Hit => expected,
                Outcome::Crit => expected * 2.2,
                _ => 0.0,
            },
        );
        near(
            snap.rage,
            before + 0.4 - if result.landed() { 15.0 } else { 3.0 },
        );
        near(snap.commands["slam"].cooldown.remaining, 15.0);
        near(snap.gcd.remaining, 0.0);
        near(snap.swing.main.remaining, snap.swing.main.total);
        let off = snap.swing.off.unwrap();
        near(off.remaining, off.total);
        assert!(snap.world.casts.is_empty());
        let report = s.finish();
        let entry = report
            .tally
            .sources
            .iter()
            .find(|row| row.source == "slam")
            .unwrap();
        near(entry.count, 1.0);
        near(entry.damage, amount);
    }

    #[test]
    fn lost_facing_movement_and_stopcasting_cancel_slam_without_payment() {
        for mode in ["stop_casting", "moving", "wrong_facing"] {
            let mut s = manual(profile(), 42);
            cast(&mut s, "slam");
            cast(&mut s, "stop_attack");
            s.advance(0.25);
            match mode {
                "moving" => s.motion(MotionInput {
                    strafe: 1.0,
                    ..MotionInput::default()
                }),
                "wrong_facing" => s.motion(MotionInput {
                    facing: Some(std::f64::consts::PI),
                    ..MotionInput::default()
                }),
                _ => cast(&mut s, "stop_casting"),
            }
            if mode != "wrong_facing" {
                near(s.snapshot().cast_remaining, 0.0);
                assert!(s.snapshot().world.casts.is_empty());
            }
            near(s.snapshot().gcd.remaining, 1.25);
            let events = s.advance(1.25);
            assert!(
                !events
                    .iter()
                    .any(|event| matches!(event, CombatEvent::Damage { source: "slam", .. }))
            );
            if mode == "wrong_facing" {
                assert!(events.iter().any(|event| matches!(event, CombatEvent::Denied{reason:DenyReason::WrongFacing, command, ..} if command == "slam")));
            }
            if mode == "moving" {
                assert!(events.iter().any(|event| matches!(event, CombatEvent::Denied{reason:DenyReason::Moving, command, t:0.25} if command == "slam")));
            }
            near(s.snapshot().commands["slam"].cooldown.remaining, 0.0);
            near(s.snapshot().rage, 80.4);
            assert!(!s.sim.recorder.actions.holding_swing());
        }
        let mut moving = manual(profile(), 42);
        moving.motion(MotionInput {
            strafe: 1.0,
            ..MotionInput::default()
        });
        assert_eq!(moving.press("slam").reason, Some(DenyReason::Moving));
    }

    #[test]
    fn improved_slam_keeps_melee_timers_and_has_a_one_second_gcd_floor() {
        for (rank, cast_time, cooldown) in [(1, 1.25, 12.5), (2, 1.0, 10.0)] {
            let mut cfg = profile();
            cfg.talents = format!("30303213012115{rank}");
            let mut s = manual(cfg, 42);
            cast(&mut s, "slam");
            near(s.snapshot().gcd.remaining, cast_time);
            near(s.snapshot().cast_remaining, cast_time);
            let events = s.advance(cast_time);
            assert!(
                events.iter().any(
                    |e| matches!(e,CombatEvent::Damage{source:"mh_white",t,..} if *t<cast_time)
                )
            );
            assert!(
                events
                    .iter()
                    .any(|e| matches!(e,CombatEvent::Damage{source:"slam",t,..} if *t==cast_time))
            );
            near(s.snapshot().commands["slam"].cooldown.remaining, cooldown);
            near(s.snapshot().gcd.remaining, 0.0);
        }
    }

    #[test]
    fn unstocked_practice_heals_use_current_spell_rows_and_two_categories() {
        for (id, lo, hi, shared, independent) in [
            (
                "major_healthstone",
                1800.0,
                1800.0,
                "whipper_root_tuber",
                "major_healing_potion",
            ),
            (
                "whipper_root_tuber",
                875.0,
                1125.0,
                "major_healthstone",
                "major_healing_potion",
            ),
            (
                "major_healing_potion",
                1312.0,
                2188.0,
                "major_frenzy_potion",
                "major_healthstone",
            ),
        ] {
            let mut s = manual(profile(), 42);
            cast(&mut s, "stop_attack");
            s.sim.change_health("test", -4000.0);
            let start = s.snapshot().player_health.current;
            let mut rng = s.sim.rng.clone();
            cast(&mut s, id);
            let frame = s.snapshot();
            let heal = frame.player_health.current - start;
            assert!(
                (lo..=hi).contains(&heal) || (lo * 1.5..=hi * 1.5).contains(&heal),
                "{id} {heal}"
            );
            near(frame.commands[shared].cooldown.remaining, 120.0);
            near(frame.commands[independent].cooldown.remaining, 0.0);
            assert_eq!(rng.next_u64(), s.sim.rng.clone().next_u64());
        }
    }

    #[test]
    fn pvp_trinket_has_its_own_timer_only_when_worn() {
        let mut cfg = profile();
        let mut s = manual(cfg.clone(), 42);
        let id = "greater_insignia_of_the_horde";
        cast(&mut s, id);
        near(s.snapshot().commands[id].cooldown.remaining, 300.0);
        near(s.snapshot().gcd.remaining, 0.0);
        let flask = s
            .commands()
            .iter()
            .find(|item| item.name == "Diamond Flask")
            .unwrap();
        near(
            s.snapshot().commands[flask.id.as_str()].cooldown.remaining,
            0.0,
        );
        cfg.gear.retain(|item| item.id != 274444);
        assert!(!manual(cfg, 42).snapshot().commands.contains_key(id));
    }

    #[test]
    fn repeated_shield_bashes_never_proc_windfury_or_a_weapon_enchant() {
        let mut cfg = profile();
        cfg.buffs.windfury = true;
        cfg.session.starting_distance = Some(4.5);
        let mut outcomes = [0; 3];
        for seed in 1..=256 {
            let mut s = manual(cfg.clone(), seed);
            cast(&mut s, "defensive_stance");
            cast(&mut s, "equip_immovable_object");
            cast(&mut s, "bloodrage");
            cast(&mut s, "start_attack");
            cast(&mut s, "shield_bash");
            let events = s.advance(0.0);
            let (amount, outcome) = events
                .iter()
                .find_map(|e| match e {
                    CombatEvent::Damage {
                        source: "shield_bash",
                        amount,
                        outcome,
                        ..
                    } => Some((*amount, *outcome)),
                    _ => None,
                })
                .unwrap();
            match outcome {
                Outcome::Hit => {
                    outcomes[0] += 1;
                    near(amount, 40.5);
                }
                Outcome::Crit => {
                    outcomes[1] += 1;
                    near(amount, 89.1);
                }
                Outcome::Dodge | Outcome::Miss => {
                    outcomes[2] += 1;
                    near(amount, 0.0);
                }
                _ => panic!("unexpected {outcome:?}"),
            }
            near(s.snapshot().rage, if outcome.landed() { 0.0 } else { 8.0 });
            assert!(!events.iter().any(|e| matches!(
                e,
                CombatEvent::Damage {
                    source: "windfury",
                    ..
                } | CombatEvent::Health {
                    source: "holy_strength",
                    ..
                }
            )));
        }
        assert!(outcomes.iter().all(|&count| count > 0));
        println!("Shield Bash over 256 seeds, hit/crit/avoided {outcomes:?}");
    }
}
