use super::recording::Recording;
use super::*;
use crate::config::defaults;
use crate::live::{DenyReason, Interval, MotionInput};
use std::f64::consts::PI;

fn config() -> TrainerConfig {
    let mut cfg = defaults("Troll").unwrap();
    cfg.encounter.duration = 30.;
    cfg.encounter.variation = 0.;
    cfg.rotation.starting_rage = 75.;
    cfg
}

fn estimate(cfg: &TrainerConfig) -> Expectation {
    let mut e = expectation(cfg, 32, 41).unwrap();
    e.coaching_samples = Some(48);
    e
}

fn find<'a>(rows: &'a [Finding], id: &str) -> &'a Finding {
    rows.iter().find(|f| f.id == id).unwrap_or_else(|| {
        panic!(
            "No {id} in {:?}",
            rows.iter().map(|f| &f.id).collect::<Vec<_>>()
        )
    })
}

#[test]
fn scripted_turns_have_a_split_identical_control_and_use_actual_contact() {
    let windows = [
        Interval {
            start: 2.135,
            end: 9.662,
        },
        Interval {
            start: 13.433,
            end: 21.2,
        },
    ];
    let mut cfg = config();
    cfg.encounter.variation = 3.;
    for (distance, prepull) in [
        (Some(15.), true),
        (Some(15.), false),
        (Some(30.), true),
        (None, true),
    ] {
        cfg.session.starting_distance = distance;
        cfg.rotation.prepull = prepull;
        let mut delta = 0.;
        for seed in 1..=48 {
            let script = || LiveSession::new(cfg.clone(), seed, Mode::Autopilot).unwrap();
            let plain = script().run_script().unwrap();
            let control = script().run_facing(&windows, false).unwrap();
            let turned = script().run_facing(&windows, true).unwrap();
            assert_eq!(plain.damage, control.damage);
            assert_eq!(plain.tally.count, control.tally.count);
            assert_eq!(plain.tally.seconds, control.tally.seconds);
            assert_eq!(control.intercept, turned.intercept);
            assert_eq!(control.tally.seconds, turned.tally.seconds);
            delta += control.damage - turned.damage;
        }
        assert!(delta > 0.);
    }
}

#[test]
fn movement_owns_its_time_and_contact_recovers_on_the_original_seed() {
    let cfg = config();
    let mut s = LiveSession::new(cfg.clone(), 7, Mode::Manual).unwrap();
    s.start();
    s.advance(3.);
    assert_eq!(s.press("bloodthirst").outcome, PressOutcome::Cast);
    s.motion(MotionInput {
        facing: Some(PI),
        ..MotionInput::default()
    });
    assert_eq!(s.press("bloodthirst").reason, Some(DenyReason::WrongFacing));
    s.advance(5.);
    s.motion(MotionInput {
        facing: Some(0.),
        forward: -1.,
        ..MotionInput::default()
    });
    s.advance(1.);
    s.motion(MotionInput::default());
    assert_eq!(s.press("bloodthirst").reason, Some(DenyReason::OutOfRange));
    s.advance(4.);
    s.motion(MotionInput {
        forward: 1.,
        ..MotionInput::default()
    });
    s.advance(1.);
    s.motion(MotionInput::default());
    s.press("whirlwind");
    s.advance(30.);
    let mut report = s.finish();
    let mut client = report.presses[1].clone();
    client.command = "bloodrage".into();
    client.reason = Some(DenyReason::Unavailable);
    client.client_only = true;
    report.presses.insert(1, client);
    let e = estimate(&cfg);
    let original = Recording::new(&report, &e).reproduce().unwrap().unwrap();
    assert_eq!(original.report.tally.damage, report.tally.damage);
    let rows = findings(&report, &e).unwrap();
    let face = find(&rows, "movement.facing");
    let range = find(&rows, "movement.range");
    assert_eq!(face.spans[0].asked_at, 3.);
    assert_eq!(face.spans[0].answered_at, Some(8.));
    assert!(
        face.evidence["trial"]
            .as_str()
            .unwrap()
            .contains("turning away")
    );
    assert!(face.evidence["changed"].as_u64().unwrap() > 0);
    assert!(range.evidence["unpriced"].is_string());
    assert!(range.dps_gap.is_none());
    for f in [face, range] {
        assert_eq!(f.spans.len(), 1);
        assert_eq!(f.evidence["denied"], 1);
        assert!(f.evidence["blockedSeconds"].as_f64().unwrap() > 0.);
        let span = &f.spans[0];
        assert!(
            rows.iter()
                .filter(|r| !r.id.starts_with("movement."))
                .flat_map(|r| &r.spans)
                .all(|m| m.end <= span.start || m.start >= span.end)
        );
    }
}

#[test]
fn immediate_retries_are_distinct_from_a_denied_press_on_a_later_cooldown() {
    let cfg = config();
    for queued in [false, true] {
        let mut s = LiveSession::new(cfg.clone(), 13, Mode::Manual).unwrap();
        s.start();
        s.advance(3.);
        if queued {
            assert_eq!(s.press("bloodthirst").outcome, PressOutcome::Cast);
            s.advance(1.3);
            assert_eq!(s.press("whirlwind").outcome, PressOutcome::Queued);
            s.advance(0.2);
        } else {
            assert_eq!(s.press("whirlwind").outcome, PressOutcome::Cast);
        }
        for dt in [0.058, 0.15, 0.192, 0.001, 0.4] {
            s.advance(dt);
            assert_eq!(s.press("whirlwind").outcome, PressOutcome::Denied);
        }
        s.advance(30.);
        let mut r = s.finish();
        let commands = s.commands();
        let rows = denials::grouped(&r, commands);
        let f = find(&rows, "denied.whirlwind");
        assert_eq!(f.evidence["repeats"], 3);
        assert_eq!(f.evidence["count"], 5);
        assert!(
            f.evidence["reason"]
                .as_str()
                .unwrap()
                .contains("2 ability cooldown")
        );
        assert!(f.dps_gap.is_none());
        let first = r
            .presses
            .iter()
            .position(|p| p.outcome == PressOutcome::Denied)
            .unwrap();
        r.presses[first].t = if queued { 4.5 } else { 3. };
        let rows = denials::grouped(&r, commands);
        assert_eq!(find(&rows, "denied.whirlwind").evidence["repeats"], 0);
    }
}

#[test]
fn real_markers_do_not_change_script_dice_and_old_reports_cannot_borrow_prices() {
    use crate::live::encounter::{EncounterEvent, Trigger};
    for distance in [Some(15.), None] {
        let mut cfg = config();
        cfg.session.starting_distance = distance;
        let mut old = estimate(&cfg);
        cfg.encounter.events.push(EncounterEvent::Marker {
            id: "phase".into(),
            trigger: Trigger::Time { at: 3. },
        });
        let mut s = LiveSession::new(cfg.clone(), 41, Mode::Autopilot).unwrap();
        if distance.is_none() {
            s.start();
        }
        s.advance(60.);
        let report = s.finish();
        let e = estimate(&cfg);
        assert_eq!(old.dps.mean, e.dps.mean);
        assert_eq!(old.dps.sd, e.dps.sd);
        assert!(findings(&report, &old).is_err());
        old.config = None;
        assert!(
            findings(&report, &old)
                .unwrap()
                .iter()
                .all(|f| f.dps_gap.is_none())
        );
        if distance.is_some() {
            let single = expectation(&cfg, 1, 41).unwrap();
            assert_eq!(single.per_fight.damage, report.tally.damage);
            assert_eq!(single.per_fight.seconds, report.tally.seconds);
        }
    }
}

#[test]
fn replay_preserves_aim_and_ignores_client_only_inventory_denials() {
    let mut cfg = config();
    cfg.consumables.dynamite = true;
    let estimate = estimate(&cfg);
    for (x, z) in [(0., 0.), (12., 0.), (75., 0.)] {
        let mut session = LiveSession::new(cfg.clone(), 7, Mode::Manual).unwrap();
        let id = session
            .commands()
            .iter()
            .find(|c| c.name == cfg.consumables.dynamite_name)
            .unwrap()
            .id
            .clone();
        session.start();
        session.advance(4.);
        let aimed = session.press_at(&id, x, z);
        assert_eq!(aimed.ground.unwrap().x, x);
        assert_eq!(aimed.outcome == PressOutcome::Denied, x == 75.);
        session.advance(30.);
        let mut report = session.finish();
        let mut client = aimed.clone();
        client.ground = None;
        client.client_only = true;
        client.reason = Some(DenyReason::Unavailable);
        client.outcome = PressOutcome::Denied;
        report.presses.insert(0, client);
        let again = Recording::new(&report, &estimate)
            .reproduce()
            .unwrap()
            .unwrap();
        assert_eq!(again.report.presses, vec![aimed]);
        assert_eq!(again.report.tally.damage, report.tally.damage);
    }
}

#[test]
fn across_a_walk_the_first_fight_press_keeps_its_clock() {
    let cfg = config();
    let mut estimate = estimate(&cfg);
    for wait in [0., 77.] {
        for step in [0.05, 1. / 60., 0.017] {
            let mut session = LiveSession::new(cfg.clone(), 29, Mode::Manual).unwrap();
            session.advance(wait);
            session.motion(MotionInput {
                forward: 1.,
                ..MotionInput::default()
            });
            while !session.snapshot().started {
                session.advance(step);
            }
            session.motion(MotionInput::default());
            session.press("bloodrage");
            session.press("battle_shout");
            session.advance(1.5);
            session.press("sunder_armor");
            session.advance(1.5);
            session.press("bloodthirst");
            session.advance(30.);
            let report = session.finish();
            estimate.press_clock = Some(report.presses.iter().map(|p| p.t.to_string()).collect());
            let public: SessionReport =
                serde_json::from_str(&serde_json::to_string(&report).unwrap()).unwrap();
            let again = Recording::new(&public, &estimate)
                .play(None, 30.)
                .unwrap()
                .report;
            assert_eq!(report.presses, again.presses, "wait {wait} step {step}");
            assert_eq!(report.tally.damage, again.tally.damage);
        }
    }
}

#[test]
fn credit_one_carried_cast_only_after_the_opener_really_fires() {
    for (frame, replaced) in [
        (87, false),
        (90, false),
        (93, false),
        (0, false),
        (87, true),
    ] {
        let mut cfg = config();
        cfg.rotation.starting_rage = if replaced { 20. } else { 0. };
        let success = frame != 0 && !replaced;
        let mut s = LiveSession::new(cfg.clone(), 1971149349, Mode::Manual).unwrap();
        s.advance(0.);
        assert_eq!(s.press("berserker_rage").outcome, PressOutcome::Cast);
        for step in 1..=108 {
            s.advance(1. / 30.);
            if step == 45 {
                s.press("bloodrage");
                s.press("battle_shout");
            }
            if step == frame {
                let key = s.press("reckless_swings");
                assert_eq!(
                    key.outcome,
                    if frame < 93 {
                        PressOutcome::Queued
                    } else {
                        PressOutcome::Cast
                    }
                );
                if replaced {
                    assert_eq!(s.press("battle_shout").outcome, PressOutcome::Queued);
                }
            }
        }
        let charges = s
            .snapshot()
            .auras
            .iter()
            .find(|a| a.name == "Reckless Swings")
            .map_or(0, |a| a.stacks);
        assert_eq!(charges, if success { 4 } else { 0 });
        assert_eq!(s.press("intercept").outcome, PressOutcome::Cast);
        s.advance(30.);
        let r = s.finish();
        let casts = r
            .timeline
            .as_ref()
            .unwrap()
            .prep_casts
            .iter()
            .filter(|c| c.command == "reckless_swings")
            .collect::<Vec<_>>();
        assert_eq!(casts.len(), usize::from(success));
        if success {
            assert_eq!(casts[0].queued, frame < 93);
        }
        assert_eq!(
            utility(&r.tally, "Reckless Swings"),
            if success { 1. } else { 0. }
        );
        let rows = findings(&r, &estimate(&cfg)).unwrap();
        assert_eq!(rows.iter().any(|f| f.id == "opener"), !success);
        if !success {
            assert_eq!(find(&rows, "opener").evidence["missing"], "Reckless Swings");
        }
    }
}

#[test]
fn a_short_denial_does_not_outrank_a_sustained_pause_but_delayed_swings_can() {
    let cfg = config();
    let e = estimate(&cfg);
    for seconds in [0.76, 4.85] {
        let mut s = LiveSession::new(cfg.clone(), 19, Mode::Manual).unwrap();
        s.start();
        s.advance(3.);
        if seconds < 1. {
            s.press("stop_attack");
        }
        s.motion(MotionInput {
            forward: -1.,
            ..MotionInput::default()
        });
        s.advance(0.5);
        s.motion(MotionInput::default());
        assert_eq!(s.press("sunder_armor").reason, Some(DenyReason::OutOfRange));
        s.advance(seconds - (0.5 - 0.5 / 4.5) - 1.75 / 7.);
        s.motion(MotionInput {
            forward: 1.,
            ..MotionInput::default()
        });
        s.advance(0.4);
        s.motion(MotionInput::default());
        s.press("start_attack");
        s.advance(30.);
        let r = s.finish();
        let rows = findings(&r, &e).unwrap();
        let range = find(&rows, "movement.range");
        assert_eq!(range.evidence["denied"], 1);
        assert!((range.evidence["seconds"].as_f64().unwrap() - seconds).abs() < 1e-6);
        assert!(!range.spans[0].cost.contains("-0.00"));
        assert_eq!(rows[0].id == "movement.range", seconds > 1.);
    }
}

fn recorded_pull(extra: &[(f64, &str)]) -> SessionReport {
    #[derive(Deserialize)]
    struct Example {
        config: TrainerConfig,
        seed: u64,
        pull: String,
        inputs: Vec<(String, Value)>,
    }
    let fixture: Example = serde_json::from_str(include_str!("recorded-test.json")).unwrap();
    let mut s = LiveSession::new(fixture.config, fixture.seed, Mode::Manual).unwrap();
    let mut last = -fixture.pull.parse::<f64>().unwrap();
    s.advance(0.);
    let mut actions = fixture
        .inputs
        .into_iter()
        .map(|(t, v)| (t.parse::<f64>().unwrap(), v))
        .collect::<Vec<_>>();
    actions.extend(extra.iter().map(|(t, id)| (*t, json!(id))));
    actions.sort_by(|a, b| a.0.total_cmp(&b.0));
    for (at, input) in actions {
        s.advance(at - last);
        last = at;
        if let Some(command) = input.as_str() {
            s.press(command);
        } else {
            s.motion(serde_json::from_value(input).unwrap());
        }
    }
    s.advance(30. - last);
    s.finish()
}

#[test]
fn a_denied_buff_gets_one_reproducible_repair_and_two_gains_in_sequence() {
    let mut b = recorded_pull(&[]);
    let c = recorded_pull(&[(5.6, "death_wish")]);
    let mut e = estimate(&b.config);
    let close = |a: f64, b: f64| assert!((a - b).abs() < 1e-6, "{a} != {b}");
    close(b.tally.dps, 597.018122489009);
    close(c.tally.dps, 705.5211848738816);
    assert!(
        b.tally
            .sources
            .iter()
            .zip(&c.tally.sources)
            .all(|(a, b)| a.count == b.count)
    );
    for size in [None, Some(48)] {
        e.coaching_samples = size;
        let rows = findings(&b, &e).unwrap();
        let f = &rows[0];
        assert_eq!(f.id, "cast.death_wish");
        assert_eq!(f.evidence["method"], "recorded");
        close(f.evidence["testedAt"].as_f64().unwrap(), 5.6);
        close(f.spans[0].asked_at, 5.3);
        close(f.dps_gap.unwrap(), c.tally.dps - b.tally.dps);
        assert!(f.evidence.get("samples").is_none());
        assert!(f.evidence.get("standardError").is_none());
        assert!(
            rows.iter().all(
                |g| !g.id.starts_with("no_input.") || g.evidence["firstMove"] != "Sunder Armor"
            )
        );
        let after = findings(&c, &e).unwrap();
        assert!(
            after
                .iter()
                .all(|g| g.id != "cast.death_wish" && g.id != "opener")
        );
        close(
            find(&after, "timing.death_wish").evidence["lastUse"]
                .as_f64()
                .unwrap(),
            5.6,
        );
        let first = &after[0];
        assert_eq!(first.evidence["method"], "recorded");
        assert_eq!(first.evidence["command"], "hamstring");
        close(first.evidence["testedAt"].as_f64().unwrap(), 16.2);
        let next = recorded_pull(&[
            (5.6, "death_wish"),
            (
                first.evidence["testedAt"].as_f64().unwrap(),
                first.evidence["command"].as_str().unwrap(),
            ),
        ]);
        close(first.dps_gap.unwrap(), next.tally.dps - c.tally.dps);
        close(next.tally.dps, 755.440657533616);
        assert!(next.tally.dps > c.tally.dps);
        eprintln!(
            "First {:.3} → {:.3} → {:.3} via {} at {}",
            b.tally.dps, c.tally.dps, next.tally.dps, first.id, first.evidence["testedAt"]
        );
    }
    b.tally.damage += 1.;
    assert!(
        findings(&b, &e)
            .unwrap()
            .iter()
            .all(|f| f.evidence["method"] != "recorded")
    );
}

#[test]
fn a_verified_old_queue_can_recover_its_release_without_rewriting_the_report() {
    let mut cfg = config();
    cfg.rotation.starting_rage = 0.;
    let mut s = LiveSession::new(cfg.clone(), 2550139190, Mode::Manual).unwrap();
    for frame in 0..222 {
        s.advance(1. / 60.);
        match frame + 1 {
            6 => {
                s.press("berserker_rage");
            }
            96 => {
                s.press("bloodrage");
                assert_eq!(s.press("battle_shout").outcome, PressOutcome::Queued);
            }
            186 => {
                assert_eq!(s.press("reckless_swings").outcome, PressOutcome::Queued);
            }
            _ => {}
        }
    }
    assert_eq!(s.press("intercept").outcome, PressOutcome::Cast);
    s.advance(2.);
    s.press("death_wish");
    s.advance(30.);
    let mut r = s.finish();
    let e = estimate(&cfg);
    let trace = r.timeline.as_mut().unwrap();
    assert_eq!(trace.prep_casts.iter().filter(|c| c.queued).count(), 2);
    trace.prep_casts.clear();
    for u in &mut r.tally.utility {
        if ["Reckless Swings", "Battle Shout"].contains(&u.name.as_str()) {
            assert_eq!(u.count, 1.);
            u.count = 0.;
        }
    }
    let before = json!(&r);
    let rows = findings(&r, &e).unwrap();
    assert!(rows.iter().all(|f| f.id != "opener"));
    assert_eq!(json!(&r), before);
    r.tally.damage += 1.;
    let mismatch = findings(&r, &e).unwrap();
    assert!(mismatch.iter().all(|f| f.evidence["method"] != "recorded"));
    assert!(find(&mismatch, "opener").evidence["unpriced"].is_string());
}

#[test]
fn a_shared_global_and_a_stance_prerequisite_never_inherit_strategy_prices() {
    let fixture: Value = serde_json::from_str(include_str!("recorded-test.json")).unwrap();
    let cfg: TrainerConfig = serde_json::from_value(fixture["config"].clone()).unwrap();
    let e = estimate(&cfg);
    let close = |a: f64, b: f64| assert!((a - b).abs() < 1e-6, "{a} != {b}");
    for (retreat, late) in [(false, false), (true, false), (true, true)] {
        let mut s = LiveSession::new(cfg.clone(), 7, Mode::Manual).unwrap();
        s.advance(0.);
        for frame in 1..=118 {
            s.advance(1. / 60.);
            if frame == 10 {
                s.press("battle_stance");
            }
        }
        let keys = [
            (0, "charge"),
            (62, "sunder_armor"),
            (172, "berserker_stance"),
            (220, "whirlwind"),
            (223, "whirlwind"),
            (232, "whirlwind"),
            (328, "bloodrage"),
            (341, "bloodthirst"),
            (450, "sunder_armor"),
            (540, "reckless_swings"),
            (632, "sunder_armor"),
            (671, "bloodthirst"),
            (743, "whirlwind"),
            (780, "heroic_strike"),
            (864, "death_wish"),
            (864, "use_0"),
            (if late { 933 } else { 924 }, "bloodthirst"),
            (1038, "berserker_rage"),
            (1104, "sunder_armor"),
            (1222, "whirlwind"),
            (1312, "bloodthirst"),
            (1400, "heroic_strike"),
            (1494, "execute"),
            (1589, "execute"),
            (1683, "execute"),
            (1778, "execute"),
        ];
        for frame in 0..=1800 {
            if frame > 0 {
                s.advance(1. / 60.);
            }
            if frame == 632 && retreat {
                s.motion(MotionInput::default());
            }
            for &(_, key) in keys.iter().filter(|k| k.0 == frame) {
                s.press(key);
            }
            let mut input = MotionInput::default();
            match frame {
                68 => input.forward = 1.,
                84 => input.jump = true,
                151 => input.strafe = -1.,
                165 => input.strafe = 1.,
                253 => input.turn = -1.,
                265 => input.turn = 1.,
                350 => input.facing = Some(0.5326401224401676),
                364 => input.facing = Some(0.2176401224401676),
                179 | 276 => {}
                540 if retreat => input.forward = -1.,
                671 if retreat => input.forward = 1.,
                721 if retreat => {}
                _ => continue,
            }
            s.motion(input);
        }
        let report = s.finish();
        let rows = findings(&report, &e).unwrap();
        assert!(rows.iter().all(|f| f.id != "cast.death_wish"));
        let review = |id: &str| {
            let f = find(&rows, id);
            assert_eq!(f.evidence["reviewOnly"], 1, "{id}");
            assert!(f.evidence.get("trial").is_none() && f.dps_gap.is_none());
            f
        };
        if !retreat {
            let op = review("overpower");
            assert_eq!(op.evidence["prerequisite"], "Battle Stance");
            assert_eq!(op.evidence["alternative"], "Execute");
            let m = &op.spans[0];
            close(m.end, 28.05);
            close(m.idle_seconds, 4. / 60.);
            assert_eq!(m.ready_seconds, 0.);
            assert!(m.first_ready.is_none());
        }
        if late {
            assert_eq!(report.presses[16].outcome, PressOutcome::Queued);
            assert!(rows.iter().all(|f| f.id != "cast.bloodthirst"));
        } else {
            let bt = review("cast.bloodthirst");
            assert_eq!(bt.evidence["alternative"], "Berserker Rage");
            close(bt.evidence["queueOpensAt"].as_f64().unwrap(), 15.5);
            close(bt.evidence["refusedAt"].as_f64().unwrap(), 15.4);
            close(bt.spans[0].start, 15.9);
            close(bt.spans[0].end, 17.3);
            let wish = report
                .timeline
                .as_ref()
                .unwrap()
                .lanes
                .iter()
                .find(|l| l.command == "death_wish")
                .unwrap();
            assert!(bt.spans.iter().all(|m| {
                wish.advised
                    .iter()
                    .all(|w| w.end <= m.start || m.end <= w.start)
            }));
        }
    }
}

#[test]
fn a_verified_correction_reports_the_variation_of_the_paired_differences() {
    let r = recorded_pull(&[]);
    let mut e = estimate(&r.config);
    e.coaching_samples = Some(64);
    let rows = findings(&r, &e).unwrap();
    let f = find(&rows, "cast.death_wish");
    assert_eq!(f.evidence["repeatSamples"], 64);
    let mut changes = Vec::new();
    let mut applied = 0;
    let mut control = recorded_pull(&[]);
    for seed in 0x52455000..0x52455040 {
        control.seed = seed;
        let tape = Recording::new(&control, &e);
        let a = tape.play(None, r.tally.seconds).unwrap();
        let b = tape.insert(5.6, "death_wish").unwrap();
        applied += i32::from(b.inserted.unwrap().outcome != PressOutcome::Denied);
        changes.push(b.report.tally.dps - a.report.tally.dps);
    }
    let mean = changes.iter().sum::<f64>() / 64.;
    let se = (changes.iter().map(|v| (v - mean).powi(2)).sum::<f64>() / (64. * 63.)).sqrt();
    assert_eq!(f.evidence["repeatApplied"], applied);
    assert_eq!(
        f.evidence["repeatWins"],
        changes.iter().filter(|&&v| v > 0.).count()
    );
    assert_eq!(
        f.evidence["repeatLosses"],
        changes.iter().filter(|&&v| v < 0.).count()
    );
    assert!((f.evidence["repeatMean"].as_f64().unwrap() - mean).abs() < 1e-6);
    assert!((f.evidence["repeatSE"].as_f64().unwrap() - se).abs() < 1e-6);
    assert!((f.dps_gap.unwrap() - 108.50306238487258).abs() < 1e-6);
}
