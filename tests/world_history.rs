use forever::live::{
    CombatHistoryEntry, DenyReason, HistoryOutcome, LiveSession, Mode, MotionInput, PressOutcome,
    TrainerConfig,
};
use forever::reference::prebis_gear;
use forever::setup::{Race, RagePotion, Settings};
use forever::sim::{Encounter, Outcome};

fn fury() -> TrainerConfig {
    let mut cfg = TrainerConfig::new(
        Settings {
            race: Race::Troll,
            ..Default::default()
        },
        prebis_gear(),
        Encounter {
            duration: 30.0,
            variation: 0.0,
            execute_fraction: 0.2,
        },
    );
    cfg.session.starting_distance = Some(15.);
    cfg.session.auto_prepull = false;
    cfg.session.prepull_rage = true;
    cfg.rotation.starting_rage = 0.;
    cfg.consumables.rage_potion = RagePotion::Great;
    cfg.consumables.dynamite = false;
    for (row, (id, enchant)) in cfg.gear.iter_mut().zip([
        (16731, 0),
        (22150, 0),
        (226858, 0),
        (272414, 0),
        (272479, 0),
        (12936, 927),
        (226861, 927),
        (272403, 0),
        (226859, 2543),
        (226857, 0),
        (272408, 0),
        (19325, 0),
        (274444, 0),
        (20130, 0),
        (22384, 1900),
        (19103, 1900),
        (19107, 0),
    ]) {
        row.id = id;
        row.enchant = enchant;
    }
    cfg
}

fn descendants(rows: &[CombatHistoryEntry], root: usize) -> Vec<&CombatHistoryEntry> {
    let mut ids = vec![root];
    rows.iter()
        .filter(|row| {
            let child = row.parent_id.is_some_and(|parent| ids.contains(&parent));
            if child {
                ids.push(row.id);
            }
            child
        })
        .collect()
}

fn validate(rows: &[CombatHistoryEntry], damage: f64) {
    let mut ids = std::collections::BTreeSet::new();
    for row in rows {
        assert!(row.parent_id.is_none_or(|id| ids.contains(&id)), "{row:?}");
        assert!(row.trigger_id.is_none_or(|id| ids.contains(&id)), "{row:?}");
        assert!(ids.insert(row.id));
        if row.source.as_deref() == Some("deep_wounds") {
            assert_eq!(row.parent_id, None);
        }
    }
    assert!((rows.iter().filter_map(|r| r.amount).sum::<f64>() - damage).abs() < 1e-8);
}

#[test]
fn charge_then_whirlwind_attributes_each_hit_and_only_the_real_cast() {
    let mut session = LiveSession::new(fury(), 7, Mode::Manual).unwrap();
    session.advance(10. / 60.);
    let prep = session.press("battle_stance");
    session.advance(108. / 60.);
    let charge = session.press("charge");
    session.advance(62. / 60.);
    session.press("sunder_armor");
    session.advance(110. / 60.);
    session.press("berserker_stance");
    session.advance(48. / 60.);
    let ww = session.press("whirlwind");
    assert_eq!(ww.outcome, PressOutcome::Cast);
    session.advance(3. / 60.);
    let retry = session.press("whirlwind");
    session.advance(9. / 60.);
    let retry2 = session.press("whirlwind");
    let report = session.finish();
    let rows = report.timeline.unwrap().history;
    validate(&rows, report.tally.damage);
    let root = |id: Option<usize>| rows.iter().find(|r| Some(r.id) == id).unwrap();
    assert!(root(prep.history_id).prep && root(prep.history_id).t < 0.);
    assert!(!root(charge.history_id).prep && root(charge.history_id).t == 0.);
    for denied in [retry, retry2] {
        assert_eq!(root(denied.history_id).reason, Some(DenyReason::Gcd));
        assert!(descendants(&rows, denied.history_id.unwrap()).is_empty());
    }
    let hits = descendants(&rows, ww.history_id.unwrap());
    let cast = hits[0];
    assert_eq!(cast.kind, "cast");
    assert_eq!(cast.command.as_deref(), Some("whirlwind"));
    assert_eq!(cast.rage_before, root(ww.history_id).rage_before);
    assert_eq!(cast.rage_after, root(ww.history_id).rage_after);
    let hands: Vec<_> = hits
        .iter()
        .filter(|r| r.parent_id == Some(cast.id) && r.kind == "damage")
        .map(|r| r.hand.as_deref())
        .collect();
    assert_eq!(hands, [Some("main"), Some("off")]);
    let main = hits
        .iter()
        .find(|r| r.source.as_deref() == Some("whirlwind_mh"))
        .unwrap();
    let proc = hits
        .iter()
        .find(|r| r.kind == "proc" && r.source.as_deref() == Some("windfury"))
        .unwrap();
    let extra = hits
        .iter()
        .find(|r| r.kind == "damage" && r.source.as_deref() == Some("windfury"))
        .unwrap();
    assert_eq!(main.outcome, Some(HistoryOutcome::Attack(Outcome::Crit)));
    assert_eq!(proc.parent_id, Some(main.id));
    assert_eq!(extra.parent_id, Some(proc.id));
    assert_eq!(extra.rage_after, cast.rage_after);
    let total: f64 = hits.iter().filter_map(|r| r.amount).sum();
    println!(
        "whirlwind {total} {}",
        serde_json::to_string(&hits).unwrap()
    );
    assert_eq!((total * 100.).round(), 144605.);
    assert!((total - 1446.0534518436123).abs() < 1e-9);
}

#[test]
fn denied_release_points_to_the_real_queue_and_not_the_later_button() {
    let mut cfg = fury();
    cfg.rotation.starting_rage = 100.;
    cfg.rotation.prepull = false;
    let mut s = LiveSession::new(cfg, 41, Mode::Manual).unwrap();
    s.start();
    s.press("whirlwind");
    s.advance(1.2);
    let queued = s.press("bloodthirst");
    assert_eq!(queued.outcome, PressOutcome::Queued);
    s.motion(MotionInput {
        facing: Some(std::f64::consts::PI),
        ..Default::default()
    });
    s.advance(0.4);
    let denied = s.press("bloodthirst");
    let report = s.finish();
    let rows = report.timeline.unwrap().history;
    validate(&rows, report.tally.damage);
    let hits = descendants(&rows, queued.history_id.unwrap());
    assert_eq!(hits.len(), 1);
    assert_eq!(hits[0].kind, "release");
    assert_eq!(hits[0].reason, Some(DenyReason::WrongFacing));
    assert!(descendants(&rows, denied.history_id.unwrap()).is_empty());
}

#[test]
fn independent_dodge_and_hit_keep_the_two_attack_outcomes_and_no_invented_children() {
    let mut cfg = fury();
    cfg.rotation.starting_rage = 100.;
    cfg.rotation.prepull = false;
    for seed in 1..=160 {
        let mut s = LiveSession::new(cfg.clone(), seed, Mode::Manual).unwrap();
        s.start();
        let w = s.press("whirlwind");
        s.advance(2.);
        let r = s.finish();
        let rows = r.timeline.unwrap().history;
        validate(&rows, r.tally.damage);
        let kids = descendants(&rows, w.history_id.unwrap());
        let hands: Vec<_> = kids
            .iter()
            .filter(|h| h.parent_id == Some(kids[0].id) && h.kind == "damage")
            .collect();
        assert_eq!(hands.len(), 2);
        if let Some(dodge) = hands
            .iter()
            .find(|h| h.outcome == Some(HistoryOutcome::Attack(Outcome::Dodge)))
            && hands
                .iter()
                .any(|h| h.outcome == Some(HistoryOutcome::Attack(Outcome::Hit)))
        {
            assert_eq!(dodge.amount, Some(0.));
            println!(
                "dodge seed {seed} {}",
                serde_json::to_string(&kids).unwrap()
            );
            return;
        }
    }
    panic!("no mixed outcome");
}

#[test]
fn movement_frames_match_complete_snapshots_except_for_command_states() {
    let mut s = LiveSession::new(fury(), 7, Mode::Manual).unwrap();
    for dt in [0., 0.5, 1.25, 0.1, 1., 30.] {
        s.advance(dt);
        let mut full = serde_json::to_value(s.snapshot()).unwrap();
        assert!(full.as_object_mut().unwrap().remove("commands").is_some());
        assert_eq!(serde_json::to_value(s.motion_frame()).unwrap(), full);
        s.motion(MotionInput {
            forward: 1.,
            ..MotionInput::default()
        });
    }
}

#[test]
fn queued_next_swing_keeps_the_first_press_and_drops_a_cancelled_one() {
    let mut config = fury();
    config.rotation.starting_rage = 100.;
    config.rotation.prepull = false;
    config.session.repeat_heroic_strike_cancels = Some(false);
    config.session.stop_casting_clears_queue = Some(true);
    let mut s = LiveSession::new(config, 7, Mode::Manual).unwrap();
    s.start();
    s.advance(0.1);
    let cancelled = s.press("heroic_strike");
    s.press("stop_casting");
    let first = s.press("heroic_strike");
    let repeated = s.press("heroic_strike");
    s.advance(4.);
    let r = s.finish();
    let rows = r.timeline.unwrap().history;
    validate(&rows, r.tally.damage);
    for p in [cancelled, repeated] {
        assert!(descendants(&rows, p.history_id.unwrap()).is_empty());
    }
    let kids = descendants(&rows, first.history_id.unwrap());
    assert!(
        kids.iter()
            .any(|r| r.command.as_deref() == Some("heroic_strike"))
    );
    assert!(
        kids.iter()
            .any(|r| r.source.as_deref() == Some("heroic_strike"))
    );
}

#[test]
fn tracing_does_not_change_damage_cooldowns_inputs_or_rolls() {
    for mode in [Mode::Manual, Mode::Autopilot] {
        for seed in 1..=12 {
            let compare = |fast: bool| {
                let mut s = LiveSession::new(fury(), seed, mode).unwrap();
                if fast {
                    s.skip_measurements();
                }
                s.start();
                for _ in 0..30 {
                    s.advance(1.);
                    if mode == Mode::Manual {
                        s.press("whirlwind");
                        s.press("heroic_strike");
                    }
                }
                s.finish()
            };
            let full = compare(false);
            let fast = compare(true);
            assert_eq!(full.presses, fast.presses);
            assert_eq!(full.tally.damage, fast.tally.damage);
            assert_eq!(full.tally.rage_gained, fast.tally.rage_gained);
            assert_eq!(full.tally.rage_wasted, fast.tally.rage_wasted);
            assert!(fast.timeline.unwrap().history.is_empty());
            validate(&full.timeline.unwrap().history, full.tally.damage);
        }
    }
}
