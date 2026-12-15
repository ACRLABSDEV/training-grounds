use forever::live::{
    CombatEvent, DenyReason, LiveSession, Mode, MotionInput, PressOutcome, TrainerConfig,
};
use forever::reference;
use forever::sim::{Encounter, Outcome};
use std::f64::consts::{FRAC_PI_2, PI};

fn config(distance: f64) -> TrainerConfig {
    let mut cfg = TrainerConfig::new(
        reference::test_settings(),
        reference::test_gear(),
        Encounter {
            duration: 60.0,
            variation: 0.0,
            execute_fraction: 0.2,
        },
    );
    cfg.session.auto_prepull = false;
    cfg.session.starting_distance = Some(distance);
    cfg.session.prepull_rage = true;
    cfg.rotation.starting_rage = 100.0;
    cfg.rotation.prepull = false;
    cfg
}

fn session(distance: f64) -> LiveSession {
    LiveSession::new(config(distance), 42, Mode::Manual).unwrap()
}

fn run(forward: f64) -> MotionInput {
    MotionInput {
        forward,
        ..MotionInput::default()
    }
}

fn look(facing: f64) -> MotionInput {
    MotionInput {
        facing: Some(facing),
        ..MotionInput::default()
    }
}

fn near(actual: f64, expected: f64) {
    assert!((actual - expected).abs() < 1e-8, "{actual} vs {expected}");
}

fn hands(events: &[CombatEvent]) -> Vec<(&'static str, f64)> {
    events
        .iter()
        .filter_map(|event| match event {
            CombatEvent::Damage { source, t, .. }
                if matches!(
                    *source,
                    "mh_white" | "oh_white" | "heroic_strike" | "cleave"
                ) =>
            {
                Some((*source, *t))
            }
            _ => None,
        })
        .collect()
}

#[test]
fn held_movement_survives_first_contact_and_release_on_the_same_clock() {
    let mut s = session(15.0);
    s.motion(run(1.0));
    let snap = s.snapshot();
    assert!(!snap.started && snap.moving && !snap.in_melee && snap.facing_target);
    near(snap.world.actors[0].velocity.z, -7.0);
    assert!(s.advance(1.0 / 60.0).is_empty());
    near(s.snapshot().distance, 15.0 - 7.0 / 60.0);
    s.advance(0.5 - 1.0 / 60.0);
    s.motion(run(0.0));
    s.advance(4.0);
    near(s.snapshot().distance, 11.5);
    assert!(!s.snapshot().moving && !s.snapshot().started);
    s.motion(run(1.0));
    let events = s.advance(1.1);
    let snap = s.snapshot();
    assert!(snap.started && snap.moving && snap.in_melee && snap.travel.is_none());
    near(snap.elapsed, 5.6);
    near(snap.t, 1.1 - 6.5 / 7.0);
    near(snap.world.actors[0].position.z, 3.8);
    near(snap.world.actors[1].position.z, 0.0);
    assert_eq!(hands(&events), [("mh_white", 0.0)]);
    s.motion(run(0.0));
    s.advance(1.0);
    near(s.snapshot().distance, 3.8);
    let timeline = s.finish().timeline.unwrap();
    let pull = timeline.pull_at.unwrap();
    near(pull, 4.5 + 6.5 / 7.0);
    assert_eq!(timeline.movement.len(), 4);
    near(timeline.movement[0].t, -pull);
    near(timeline.movement[3].t, 5.6 - pull);
    assert!(timeline.out_of_range.is_empty());
}

#[test]
fn walking_through_the_target_holds_both_hands_until_the_player_turns_back() {
    let mut s = session(4.5);
    s.start();
    s.motion(run(1.0));
    s.advance(4.5 / 7.0);
    let center = s.snapshot();
    near(center.distance, 0.0);
    assert!(center.in_melee && !center.facing_target && !center.in_front);
    assert!(hands(&s.advance(2.0 / 7.0)).is_empty());
    s.motion(run(0.0));
    let far = s.snapshot();
    near(far.world.actors[0].position.z, -2.0);
    assert!(far.in_melee && !far.facing_target && far.in_front);
    assert_eq!(s.press("bloodthirst").reason, Some(DenyReason::WrongFacing));
    assert!(hands(&s.advance(5.0)).is_empty());
    let t = s.snapshot().t;
    s.motion(look(PI));
    assert!(s.snapshot().facing_target && s.snapshot().in_front);
    assert_eq!(hands(&s.advance(0.0)), [("mh_white", t), ("oh_white", t)]);
    assert!(hands(&s.advance(0.01)).is_empty());
    let timeline = s.finish().timeline.unwrap();
    near(timeline.wrong_facing[0].start, 4.5 / 7.0);
    near(timeline.wrong_facing[0].end, t);
    assert!(timeline.out_of_range.is_empty());
}

#[test]
fn a_continuous_run_can_enter_cross_exit_and_return_without_a_frame_at_the_center() {
    for frames in [1, 144] {
        let mut s = session(15.0);
        s.motion(run(1.0));
        for _ in 0..frames {
            s.advance(3.0 / f64::from(frames));
        }
        let gone = s.snapshot();
        near(gone.world.actors[0].position.z, -6.0);
        near(gone.t, 3.0 - 10.0 / 7.0);
        assert!(gone.in_front && !gone.facing_target && !gone.in_melee);
        s.motion(MotionInput {
            forward: 1.0,
            facing: Some(PI),
            ..MotionInput::default()
        });
        s.advance(0.5);
        let back = s.snapshot();
        near(back.world.actors[0].position.z, -2.5);
        assert!(back.in_front && back.facing_target && back.in_melee);
        let timeline = s.finish().timeline.unwrap();
        near(timeline.wrong_facing[0].start, 5.0 / 7.0);
        near(timeline.out_of_range[0].start, 10.0 / 7.0);
        near(timeline.out_of_range[0].end, 12.0 / 7.0);
    }
}

#[test]
fn both_hands_wait_without_banking_extra_swings_and_queues_survive_a_long_exit() {
    for queued in ["heroic_strike", "cleave"] {
        let mut s = session(4.5);
        s.press("start_attack");
        s.advance(0.1);
        assert_eq!(s.press(queued).outcome, PressOutcome::Queued);
        s.motion(run(-1.0));
        assert!(hands(&s.advance(1.0)).is_empty());
        s.motion(run(0.0));
        assert!(hands(&s.advance(6.0)).is_empty());
        let snap = s.snapshot();
        near(snap.distance, 9.0);
        assert!(!snap.in_melee && snap.auto_attacking);
        assert_eq!(snap.swing.main.remaining, 0.0);
        assert_eq!(snap.swing.off.unwrap().remaining, 0.0);
        assert_eq!(snap.heroic_strike_queued, queued == "heroic_strike");
        assert_eq!(snap.cleave_queued, queued == "cleave");
        assert_eq!(s.press("bloodthirst").reason, Some(DenyReason::OutOfRange));
        s.motion(run(1.0));
        let returned = hands(&s.advance(0.6));
        assert_eq!(returned.len(), 2);
        assert_eq!(returned[0].0, queued);
        assert_eq!(returned[1].0, "oh_white");
        near(returned[0].1, 7.1 + 4.0 / 7.0);
        near(returned[1].1, returned[0].1);
        s.motion(run(0.0));
        assert!(hands(&s.advance(0.25)).is_empty());
        assert!(!s.snapshot().heroic_strike_queued && !s.snapshot().cleave_queued);
        let timeline = s.finish().timeline.unwrap();
        assert_eq!(timeline.out_of_range.len(), 1);
        near(timeline.out_of_range[0].start, 0.1 + 0.5 / 4.5);
        near(timeline.out_of_range[0].end, returned[0].1);
        assert_eq!(timeline.blocked_swings.len(), 1);
        assert!(timeline.blocked_swings[0].start > timeline.out_of_range[0].start);
        near(timeline.blocked_swings[0].end, returned[0].1);
    }
}

#[test]
fn a_brief_turn_does_not_reset_the_weapon_or_consume_the_queued_strike() {
    let mut s = session(4.5);
    s.press("start_attack");
    s.advance(0.05);
    let due = s.snapshot().swing.main.remaining;
    s.motion(look(PI));
    assert!(s.snapshot().in_melee && !s.snapshot().facing_target);
    assert_eq!(s.press("bloodthirst").reason, Some(DenyReason::WrongFacing));
    assert_eq!(s.press("heroic_strike").outcome, PressOutcome::Queued);
    s.advance(0.25);
    s.motion(look(0.0));
    near(s.snapshot().swing.main.remaining, due - 0.25);
    let attacks = hands(&s.advance(due));
    near(
        attacks.iter().find(|h| h.0 == "heroic_strike").unwrap().1,
        due + 0.05,
    );
    let trace = s.finish().timeline.unwrap();
    assert!(trace.out_of_range.is_empty() && trace.blocked_swings.is_empty());
    near(trace.wrong_facing[0].start, 0.05);
    near(trace.wrong_facing[0].end, 0.30);
}

#[test]
fn delayed_ability_rechecks_geometry_at_release_and_records_no_phantom_cost() {
    for turn in [false, true] {
        let mut s = session(4.5);
        s.press("start_attack");
        s.press("whirlwind");
        s.advance(1.2);
        assert_eq!(s.press("bloodthirst").outcome, PressOutcome::Queued);
        let reason = if turn {
            DenyReason::WrongFacing
        } else {
            DenyReason::OutOfRange
        };
        s.motion(if turn { look(PI) } else { run(-1.0) });
        let events = s.advance(0.5);
        assert!(events.iter().any(|e| matches!(e,
            CombatEvent::Denied { t: 1.5, command, reason: r } if command == "bloodthirst" && *r == reason
        )));
        assert_eq!(s.snapshot().commands["bloodthirst"].cooldown.remaining, 0.0);
        assert_eq!(s.snapshot().commands["bloodthirst"].reason, Some(reason));
        near(s.snapshot().speed, 7.0);
        let report = s.finish();
        let refused = report.timeline.unwrap().denied_at_release;
        assert_eq!(refused.len(), 1);
        assert_eq!(refused[0].reason, Some(reason));
        assert_eq!(report.denied_by_reason[&reason], 1);
    }
}

#[test]
fn radial_abilities_reach_beyond_weapon_range_but_do_not_force_an_approach() {
    for (distance, accepted) in [(6.0, true), (8.0, true), (8.001, false)] {
        let mut s = session(distance);
        s.motion(look(PI));
        assert!(!s.snapshot().started);
        assert_eq!(s.press("bloodthirst").reason, Some(DenyReason::OutOfRange));
        let ww = s.press("whirlwind");
        assert_eq!(ww.outcome == PressOutcome::Cast, accepted);
        let events = s.advance(1.0);
        assert!(hands(&events).is_empty());
        assert_eq!(
            events.iter().any(|e| matches!(
                e,
                CombatEvent::Damage {
                    source: "whirlwind_mh",
                    ..
                }
            )),
            accepted
        );
        near(s.snapshot().distance, distance);
        assert!(!s.snapshot().moving && s.snapshot().travel.is_none());
    }
}

#[test]
fn speed_buff_changes_foot_travel_instantly_and_expires_at_ten_seconds() {
    let mut s = session(4.5);
    s.press("start_attack");
    s.motion(MotionInput {
        strafe: 1.0,
        ..MotionInput::default()
    });
    assert_eq!(s.press("bloodthirst").outcome, PressOutcome::Cast);
    near(s.snapshot().world.actors[0].velocity.x, 7.7);
    s.advance(0.2);
    near(s.snapshot().world.actors[0].position.x, 1.54);
    s.motion(run(0.0));
    s.advance(9.6);
    s.motion(MotionInput {
        strafe: 1.0,
        ..MotionInput::default()
    });
    let events = s.advance(0.6);
    near(
        s.snapshot().world.actors[0].position.x,
        1.54 + 7.7 * 0.2 + 7.0 * 0.4,
    );
    near(s.snapshot().speed, 7.0);
    assert!(events.iter().any(|e| matches!(e, CombatEvent::Aura { id, change: "fade", t: 10.0, .. } if id == "bloodthirst")));
}

#[test]
fn intercept_from_a_lateral_position_uses_actual_facing_speed_and_remaining_swings() {
    let mut s = session(4.5);
    s.press("start_attack");
    s.press("bloodthirst");
    s.motion(MotionInput {
        strafe: 1.0,
        ..MotionInput::default()
    });
    s.advance(1.0);
    let distance = (7.7_f64.powi(2) + 4.5_f64.powi(2)).sqrt();
    near(s.snapshot().distance, distance);
    s.motion(look(FRAC_PI_2));
    assert_eq!(s.press("intercept").reason, Some(DenyReason::WrongFacing));
    s.motion(look(-7.7_f64.atan2(4.5)));
    let due = s.snapshot().swing.main.remaining;
    assert_eq!(s.press("intercept").outcome, PressOutcome::Cast);
    let flight = s.snapshot().travel.unwrap();
    near(
        flight.duration,
        ((distance - 4.5) / 23.1 * 1000.0).floor() / 1000.0,
    );
    s.advance(flight.duration / 2.0);
    near(s.snapshot().distance, (distance + 4.5) / 2.0);
    s.motion(MotionInput {
        strafe: -1.0,
        ..MotionInput::default()
    });
    let landing = s.advance(flight.duration / 2.0 + 0.001);
    assert!(!hands(&landing).iter().any(|h| h.0 == "mh_white"));
    let snap = s.snapshot();
    assert!(snap.moving && snap.in_melee && snap.travel.is_none());
    near(snap.swing.main.remaining, due - flight.duration - 0.001);
}

#[test]
fn standing_on_the_far_side_changes_parry_chance_without_changing_target_facing() {
    let mut parries = [0, 0];
    for seed in 1..=64 {
        for (index, front) in [false, true].into_iter().enumerate() {
            let mut s = LiveSession::new(config(4.5), seed, Mode::Manual).unwrap();
            s.press("stop_attack");
            if front {
                s.motion(MotionInput {
                    strafe: 1.0,
                    ..MotionInput::default()
                });
                s.advance(4.5 / 7.0);
                s.motion(run(1.0));
                s.advance(9.0 / 7.0);
                s.motion(MotionInput {
                    strafe: -1.0,
                    ..MotionInput::default()
                });
                s.advance(4.5 / 7.0);
                s.motion(look(PI));
            }
            let snap = s.snapshot();
            assert!(!snap.started && snap.facing_target && snap.in_melee);
            assert_eq!(snap.in_front, front);
            near(snap.world.actors[1].facing, 0.0);
            near(
                snap.world.actors[0].position.z,
                if front { -4.5 } else { 4.5 },
            );
            s.press("start_attack");
            let events = s.advance(10.0);
            parries[index] += events
                .iter()
                .filter(|e| {
                    matches!(
                        e,
                        CombatEvent::Damage {
                            outcome: Outcome::Parry,
                            ..
                        }
                    )
                })
                .count();
        }
    }
    assert_eq!(parries[0], 0);
    assert!(parries[1] > 20);
}

#[test]
fn stop_remains_distinct_from_a_spatial_hold_across_preparation_and_combat() {
    let mut s = session(9.0);
    s.press("stop_attack");
    s.motion(run(1.0));
    assert!(s.advance(0.7).is_empty());
    s.motion(run(0.0));
    assert!(s.snapshot().in_melee && !s.snapshot().started);
    s.press("start_attack");
    assert_eq!(hands(&s.advance(0.1)).len(), 1);
    s.press("heroic_strike");
    s.press("stop_attack");
    s.motion(run(-1.0));
    s.advance(2.0);
    s.motion(run(1.0));
    assert!(hands(&s.advance(1.25)).is_empty());
    assert!(s.snapshot().in_melee && !s.snapshot().auto_attacking);
    s.motion(run(0.0));
    assert!(s.snapshot().heroic_strike_queued);
    s.press("start_attack");
    let resumed = hands(&s.advance(0.01));
    assert_eq!(resumed[0].0, "heroic_strike");
    assert_eq!(resumed.len(), 2);
    let trace = s.finish().timeline.unwrap();
    assert!(!trace.out_of_range.is_empty());
    assert!(trace.blocked_swings.is_empty());
}

#[test]
fn first_approach_and_blocked_timers_match_across_render_cadences() {
    for hz in [1, 24, 30, 60, 90, 144, 240] {
        let mut s = session(15.0);
        let slice = |s: &mut LiveSession, duration: f64| {
            let mut events = Vec::new();
            let n = (duration * f64::from(hz)).ceil() as usize;
            for _ in 0..n {
                events.extend(s.advance(duration / n as f64));
            }
            events
        };
        s.press("battle_stance");
        s.press("charge");
        let opener = hands(&slice(&mut s, 0.5));
        assert_eq!(opener, [("mh_white", 0.5)]);
        s.motion(look(PI));
        slice(&mut s, 4.0);
        s.motion(look(0.0));
        let hits = hands(&s.advance(0.0));
        assert_eq!(hits.len(), 2);
        near(hits[0].1, 4.5);
        near(hits[1].1, 4.5);
        let trace = s.finish().timeline.unwrap();
        near(trace.out_of_range[0].end, 10.0 / 21.0);
        near(trace.wrong_facing[0].start, 0.5);
        near(trace.wrong_facing[0].end, 4.5);
        assert_eq!(trace.blocked_swings.len(), 1);
        assert!(trace.blocked_swings[0].start > 0.5);
        near(trace.blocked_swings[0].end, 4.5);
    }
}

#[test]
fn steering_toward_the_dummy_restores_contact_while_still_turning() {
    let mut s = session(4.5);
    s.press("start_attack");
    s.advance(0.15);
    s.motion(look(PI));
    s.advance(4.0);
    s.motion(MotionInput {
        turn: 1.0,
        ..MotionInput::default()
    });
    let events = s.advance(0.75);
    let swings = hands(&events);
    assert_eq!(swings.len(), 2);
    near(swings[0].1, 4.65);
    near(swings[1].1, 4.65);
    near(s.snapshot().turning, PI);
    assert!(s.snapshot().facing_target && !s.snapshot().moving);
    let trace = s.finish().timeline.unwrap();
    near(trace.wrong_facing[0].end, 4.65);
}

#[test]
fn bloodthirst_expiry_retimes_the_remaining_dash_without_moving_the_endpoint() {
    let mut s = session(4.5);
    s.press("bloodthirst");
    s.advance(6.8);
    s.motion(run(-1.0));
    s.advance(3.0);
    s.motion(run(0.0));
    let from = s.snapshot().distance;
    near(from, 19.35);
    assert_eq!(s.press("intercept").outcome, PressOutcome::Cast);
    let launch = s.snapshot().travel.unwrap();
    let travel = (from - 4.5) / launch.duration;
    s.advance(0.2);
    let snap = s.snapshot();
    let halfway = from - 0.2 * travel;
    near(snap.distance, halfway);
    near(snap.world.actors[0].velocity.z, -21.0);
    let remaining = (halfway - 4.5) / 21.0;
    near(snap.travel.unwrap().duration, remaining);
    s.advance(remaining + 0.001);
    assert!(s.snapshot().travel.is_none());
    near(s.snapshot().distance, 4.5);
}

#[test]
fn contact_geometry_is_observed_by_commands_queue_and_advice_consistently() {
    let mut s = session(4.5);
    s.press("start_attack");
    s.advance(0.2);
    s.motion(look(PI));
    assert_eq!(
        s.snapshot().commands["pummel"].reason,
        Some(DenyReason::WrongFacing)
    );
    assert!(s.ready_now("whirlwind"));
    assert!(!s.ready_now("bloodthirst"));
    if let Some(choice) = s.advise() {
        assert!(s.ready_now(&choice), "{choice}");
    }
    s.motion(look(0.0));
    assert_eq!(s.press("bloodthirst").outcome, PressOutcome::Cast);
    let snap = s.snapshot();
    assert_eq!(snap.commands["bloodthirst"].reason, Some(DenyReason::Gcd));
    assert_eq!(
        snap.commands["bloodthirst"].underlying_reason,
        Some(DenyReason::Cooldown)
    );
    let trace = s.finish().timeline.unwrap();
    assert_eq!(trace.movement[0].before_press, Some(1));
    assert_eq!(trace.movement[1].before_press, Some(1));
    let encoded = serde_json::to_value(&trace).unwrap();
    assert_eq!(encoded["movement"][0]["beforePress"], 1);
    let replay: forever::live::Timeline = serde_json::from_value(encoded).unwrap();
    assert_eq!(trace, replay);
}

#[test]
fn explosive_range_uses_the_selected_item_and_ranged_pull_keeps_the_caster_position() {
    for (name, limit) in [
        ("Goblin Sapper Charge", 10.0),
        ("Ez-Thro Dynamite II", 30.0),
    ] {
        for delta in [0.0, 0.001] {
            let distance = limit + delta;
            let mut s = session(distance);
            let item = s.commands().iter().find(|c| c.name == name).unwrap();
            let id = item.id.clone();
            assert_eq!(item.max_range, Some(limit));
            let p = s.press(&id);
            assert_eq!(p.reason, (delta > 0.0).then_some(DenyReason::OutOfRange));
            let events = s.advance(3.0);
            assert_eq!(s.snapshot().started, delta == 0.0);
            assert!(hands(&events).is_empty());
            near(s.snapshot().distance, distance);
            assert!(!s.snapshot().moving);
        }
    }
}

#[test]
fn preparations_honor_opted_in_starting_rage_without_changing_legacy_saves() {
    for opted_in in [false, true] {
        for mode in [Mode::Autopilot, Mode::Manual] {
            let mut cfg = config(15.0);
            cfg.rotation.starting_rage = 23.0;
            cfg.session.prepull_rage = opted_in;
            let mut s = LiveSession::new(cfg, 42, mode).unwrap();
            assert_eq!(s.snapshot().rage, if opted_in { 23.0 } else { 0.0 });
            s.motion(run(-1.0));
            s.advance(0.5);
            near(
                s.snapshot().distance,
                if mode == Mode::Manual { 17.25 } else { 11.5 },
            );
        }
    }
}

#[test]
fn heading_jump_and_position_lock_on_the_last_frame() {
    let mut s = session(4.5);
    s.press("start_attack");
    s.advance(59.75);
    s.motion(MotionInput {
        jump: true,
        strafe: 1.0,
        turn: 1.0,
        ..MotionInput::default()
    });
    s.advance(2.0);
    let last = s.snapshot();
    near(last.t, 60.0);
    near(last.world.actors[0].position.x, 1.75);
    near(last.world.actors[0].facing, PI * 0.25);
    assert!(last.finished && last.airborne);
    let locked = serde_json::to_string(&last).unwrap();
    s.motion(look(0.0));
    s.advance(1.0);
    assert_eq!(serde_json::to_string(&s.snapshot()).unwrap(), locked);
}

#[test]
fn precast_movement_state_survives_ending_before_contact() {
    let mut s = session(15.0);
    s.motion(MotionInput {
        strafe: 1.0,
        jump: true,
        ..MotionInput::default()
    });
    s.advance(0.4);
    let before = s.snapshot();
    near(before.elapsed, 0.4);
    near(before.world.actors[0].position.y, 1.5);
    let report = s.finish();
    assert_eq!(report.tally.seconds, 0.0);
    let done = s.snapshot();
    assert!(!done.started && done.finished);
    near(done.elapsed, 0.4);
    near(done.world.actors[0].position.x, 2.8);
    near(done.world.actors[0].position.y, 1.5);
    near(done.t, 0.0);
}

#[test]
fn approved_cooldown_queue_state_uses_the_same_validation_as_a_real_press() {
    let mut c = config(4.5);
    c.session.queue_window_ms = 400.0;
    let mut s = LiveSession::new(c, 42, Mode::Manual).unwrap();
    assert_eq!(s.press("whirlwind").outcome, PressOutcome::Cast);
    s.advance(1.099);
    assert!(!s.snapshot().commands["bloodthirst"].queueable);
    s.advance(0.001);
    assert!(s.snapshot().commands["bloodthirst"].queueable);
    assert!(!s.snapshot().commands["whirlwind"].queueable);
    s.motion(look(PI));
    assert!(!s.snapshot().commands["bloodthirst"].queueable);
    assert_eq!(s.press("bloodthirst").reason, Some(DenyReason::WrongFacing));
    s.motion(look(0.0));
    assert_eq!(s.press("bloodthirst").outcome, PressOutcome::Queued);
    s.advance(6.0);
    assert!(s.snapshot().commands["bloodthirst"].queueable);
    assert_eq!(s.press("bloodthirst").outcome, PressOutcome::Queued);
}

#[test]
fn cooldown_lanes_start_at_the_actual_reactive_deadline_during_a_long_frame() {
    let mut s = session(4.5);
    s.press("start_attack");
    s.advance(0.123);
    assert_eq!(s.press("pummel").outcome, PressOutcome::Cast);
    s.advance(11.0);
    let timeline = s.finish().timeline.unwrap();
    let lane = timeline
        .lanes
        .iter()
        .find(|lane| lane.command == "pummel")
        .unwrap();
    near(lane.casts[0], 0.123);
    near(lane.ready.last().unwrap().start, 10.123);
}

fn item(s: &LiveSession, name: &str) -> String {
    s.commands()
        .iter()
        .find(|cmd| cmd.name == name)
        .unwrap()
        .id
        .clone()
}

#[test]
fn ground_throws_validate_caster_to_point_then_point_to_enemy() {
    for (name, range, radius) in [
        ("Ez-Thro Dynamite II", 30.0, 5.0),
        ("Thorium Grenade", 45.0, 3.0),
    ] {
        let mut s = session(range + radius);
        let id = item(&s, name);
        assert_eq!(s.press(&id).reason, Some(DenyReason::OutOfRange));
        assert_eq!(
            s.press_at(&id, 0.0, radius - 0.001).reason,
            Some(DenyReason::OutOfRange)
        );
        let hit = s.press_at(&id, 0.0, radius);
        assert_eq!(hit.outcome, PressOutcome::Cast);
        assert!(s.snapshot().started);
        near(s.snapshot().distance, range + radius);
        near(s.snapshot().commands[id.as_str()].cooldown.remaining, 60.0);
        let mut miss = session(15.0);
        let thrown = miss.press_at(&id, radius + 0.001, 0.0);
        assert_eq!(thrown.outcome, PressOutcome::Cast);
        near(thrown.ground.unwrap().x, radius + 0.001);
        assert!(!miss.snapshot().started);
        near(
            miss.snapshot().commands[id.as_str()].cooldown.remaining,
            60.0,
        );
        let events = miss.advance(0.5);
        assert!(events.iter().any(|event| matches!(
            event,
            CombatEvent::Damage {
                amount: 0.0,
                outcome: Outcome::Miss,
                ..
            }
        )));
        near(miss.snapshot().damage, 0.0);
        assert!(miss.snapshot().cast_remaining > 0.0);
        let record = miss.finish().timeline.unwrap().prep_presses.pop().unwrap();
        assert_eq!(record.ground, thrown.ground);
    }
}

#[test]
fn cursor_placement_is_never_silently_retargeted_on_release() {
    let mut c = config(15.0);
    c.encounter.duration = 70.0;
    c.session.queue_window_ms = 400.0;
    let mut s = LiveSession::new(c, 42, Mode::Manual).unwrap();
    let sapper = item(&s, "Goblin Sapper Charge");
    let id = item(&s, "Ez-Thro Dynamite II");
    assert_eq!(
        s.press_at(&sapper, 0.0, 0.0).reason,
        Some(DenyReason::Unavailable)
    );
    assert_eq!(
        s.press_at("bloodthirst", 0.0, 0.0).reason,
        Some(DenyReason::Unavailable)
    );
    assert_eq!(
        s.press_at(&id, f64::NAN, 0.0).reason,
        Some(DenyReason::OutOfRange)
    );
    assert_eq!(s.press_at(&id, 0.0, 0.0).outcome, PressOutcome::Cast);
    s.advance(59.8);
    let queued = s.press_at(&id, 0.0, -15.0);
    assert_eq!(queued.outcome, PressOutcome::Queued);
    s.motion(run(-1.0));
    s.advance(0.5);
    let report = s.finish();
    let refused = report.timeline.unwrap().denied_at_release;
    assert_eq!(refused.len(), 1);
    assert_eq!(refused[0].ground, queued.ground);
    assert_eq!(refused[0].reason, Some(DenyReason::OutOfRange));
    near(refused[0].t, 60.0);
}

#[test]
fn gear_utility_is_manual_only_and_unknown_gear_does_not_grant_it() {
    let mut c = config(4.5);
    let bare = LiveSession::new(c.clone(), 42, Mode::Manual).unwrap();
    assert!(
        !bare
            .commands()
            .iter()
            .any(|cmd| cmd.id == "greater_insignia_of_the_horde")
    );
    for (slot, id) in [("trinket1", 274444), ("trinket2", 20130)] {
        let item = c.gear.iter_mut().find(|item| item.slot == slot).unwrap();
        item.id = id;
        item.enchant = 0;
    }
    let manual = LiveSession::new(c.clone(), 42, Mode::Manual).unwrap();
    assert!(
        manual
            .commands()
            .iter()
            .any(|cmd| cmd.id == "greater_insignia_of_the_horde")
    );
    assert!(
        manual
            .commands()
            .iter()
            .any(|cmd| cmd.name == "Diamond Flask")
    );
    let script = LiveSession::new(c, 42, Mode::Autopilot).unwrap();
    for session in [&manual, &script] {
        let warnings = session.snapshot().warnings;
        assert!(
            warnings
                .iter()
                .any(|w| w.contains("Greater Insignia") && w.contains("crowd control"))
        );
        assert!(
            warnings
                .iter()
                .any(|w| w.contains("Diamond Flask") && w.contains("Strength"))
        );
        assert!(
            warnings
                .iter()
                .all(|w| !w.contains("CHUG!") && !w.contains("438273"))
        );
    }
    assert!(
        !script
            .commands()
            .iter()
            .any(|cmd| cmd.name == "Diamond Flask")
    );
}

#[test]
fn shared_trinkets_keep_the_same_command_id_in_either_slot_with_a_manual_utility() {
    for (id, name) in [(21180, "Earthstrike"), (23041, "Slayer's Crest")] {
        for pair in [[id, 20130], [20130, id]] {
            let mut c = config(4.5);
            for (slot, id) in ["trinket1", "trinket2"].into_iter().zip(pair) {
                let trinket = c.gear.iter_mut().find(|item| item.slot == slot).unwrap();
                trinket.id = id;
                trinket.enchant = 0;
            }
            let manual = LiveSession::new(c.clone(), 42, Mode::Manual).unwrap();
            let script = LiveSession::new(c, 42, Mode::Autopilot).unwrap();
            assert_eq!(item(&manual, name), item(&script, name));
            assert_ne!(item(&manual, name), item(&manual, "Diamond Flask"));
        }
    }
}

#[test]
fn a_boomerang_uses_throw_range_despite_rolling_on_the_melee_table() {
    for (distance, reaches) in [
        (4.5, false),
        (7.999, false),
        (8.0, true),
        (15.0, true),
        (30.0, true),
        (30.001, false),
    ] {
        let mut c = config(distance);
        c.gear.iter_mut().find(|g| g.slot == "trinket2").unwrap().id = 11905;
        let mut s = LiveSession::new(c, 42, Mode::Manual).unwrap();
        let boomerang = s
            .commands()
            .iter()
            .find(|c| c.name == "Linken's Boomerang")
            .unwrap();
        assert_eq!(boomerang.min_range, Some(8.0));
        assert_eq!(boomerang.max_range, Some(30.0));
        let id = boomerang.id.clone();
        assert_eq!(s.snapshot().commands[id.as_str()].usable, reaches);
        let pressed = s.press(&id);
        assert_eq!(pressed.outcome == PressOutcome::Cast, reaches);
        assert_eq!(pressed.reason, (!reaches).then_some(DenyReason::OutOfRange));
        assert_eq!(s.snapshot().started, reaches);
        near(s.snapshot().distance, distance);
    }
}

#[test]
fn a_frame_ending_at_the_published_absolute_dash_endpoint_delivers_the_impact() {
    for (start, strafe) in [(15.0, 0.31), (100.0, 0.0)] {
        let mut s = session(start);
        if strafe > 0.0 {
            s.motion(MotionInput {
                strafe: 1.0,
                ..MotionInput::default()
            });
            s.advance(strafe);
        } else {
            s.motion(run(1.0));
            s.advance((start - 15.0) / 7.0);
        }
        s.motion(MotionInput::default());
        s.press("battle_stance");
        assert_eq!(s.press("charge").outcome, PressOutcome::Cast);
        s.advance(0.0);
        let path = s.snapshot().travel.unwrap();
        let endpoint = path.start + path.duration;
        for _ in 0..(path.duration * 60.0).floor() as usize - 2 {
            assert!(hands(&s.advance(1.0 / 60.0)).is_empty());
        }
        let before = endpoint - 1.0 / 60.0 - s.snapshot().elapsed;
        assert!(hands(&s.advance(before)).is_empty());
        let impact = hands(&s.advance(endpoint - s.snapshot().elapsed));
        assert_eq!(impact, [("mh_white", path.duration)]);
        assert!(s.snapshot().travel.is_none());
        assert!(hands(&s.advance(1.0 / 60.0)).is_empty());
        s.advance(s.snapshot().duration + path.start - s.snapshot().elapsed);
        assert!(s.snapshot().finished);
    }
}

#[test]
fn prep_cast_receipts_and_active_utility_follow_execution_instead_of_requests() {
    for time in [2.9, 3.0, 3.1] {
        let mut c = config(15.0);
        c.rotation.own_battle_shout = true;
        c.session.queue_window_ms = 400.0;
        let mut s = LiveSession::new(c, 42, Mode::Manual).unwrap();
        s.press("berserker_rage");
        s.advance(1.5);
        s.press("bloodrage");
        s.press("battle_shout");
        s.advance(time - 1.5);
        let press = s.press("reckless_swings");
        assert_eq!(
            press.outcome,
            if time < 3.0 {
                PressOutcome::Queued
            } else {
                PressOutcome::Cast
            }
        );
        s.advance(3.6 - time);
        s.press("intercept");
        let report = s.finish();
        let trace = report.timeline.unwrap();
        let casts = trace
            .prep_casts
            .iter()
            .filter(|c| c.command == "reckless_swings")
            .collect::<Vec<_>>();
        assert_eq!(casts.len(), 1);
        near(casts[0].t, time.max(3.0));
        assert_eq!(casts[0].queued, time < 3.0);
        near(trace.pull_at.unwrap(), 3.6);
        for name in [
            "Reckless Swings",
            "Bloodrage",
            "Berserker Rage",
            "Battle Shout",
        ] {
            assert_eq!(
                report
                    .tally
                    .utility
                    .iter()
                    .find(|u| u.name == name)
                    .unwrap()
                    .count,
                1.0,
                "{name}"
            );
        }
    }
}

#[test]
fn omitted_superseded_or_expired_prep_effects_give_no_utility_credit() {
    for action in ["omit", "supersede", "expire"] {
        let mut c = config(15.0);
        c.rotation.own_battle_shout = true;
        c.session.queue_window_ms = 400.0;
        let mut s = LiveSession::new(c, 42, Mode::Manual).unwrap();
        s.press("battle_shout");
        s.advance(1.4);
        if action != "omit" {
            assert_eq!(s.press("reckless_swings").outcome, PressOutcome::Queued);
        }
        if action == "supersede" {
            assert_eq!(s.press("berserker_rage").outcome, PressOutcome::Queued);
        }
        s.advance(if action == "expire" { 10.0 } else { 0.4 });
        s.press("intercept");
        let report = s.finish();
        let trace = report.timeline.unwrap();
        assert!(trace.pull_at.is_some());
        let recorded = trace
            .prep_casts
            .iter()
            .filter(|c| c.command == "reckless_swings")
            .count();
        assert_eq!(recorded, usize::from(action == "expire"));
        assert_eq!(
            report
                .tally
                .utility
                .iter()
                .find(|u| u.name == "Reckless Swings")
                .unwrap()
                .count,
            0.0
        );
    }
}

#[test]
fn the_script_and_scripted_preparation_record_one_reckless_swings_at_three_seconds() {
    for mode in [Mode::Autopilot, Mode::Manual] {
        let mut c = config(15.0);
        c.rotation.prepull = true;
        c.rotation.own_battle_shout = true;
        c.session.auto_prepull = true;
        let mut s = LiveSession::new(c, 42, mode).unwrap();
        s.advance(3.61);
        let report = s.finish();
        let trace = report.timeline.unwrap();
        assert!(trace.prep_presses.is_empty());
        assert_eq!(
            trace
                .prep_casts
                .iter()
                .filter(|c| c.command == "reckless_swings" && c.t == 3.0)
                .count(),
            1
        );
        assert_eq!(
            report
                .tally
                .utility
                .iter()
                .find(|u| u.name == "Reckless Swings")
                .unwrap()
                .count,
            1.0
        );
    }
}

#[test]
fn a_direct_legacy_start_has_identical_shout_stats_with_and_without_a_spawn_setting() {
    let mut control = config(15.0);
    control.encounter.duration = 185.754;
    control.rotation.own_battle_shout = true;
    control.rotation.battle_shout_ap = 115.0;
    control.buffs.raid_battle_shout = 0;
    let run = |distance, oversized| {
        let mut c = control.clone();
        c.session.starting_distance = distance;
        let mut s = LiveSession::new(c, 75, Mode::Manual).unwrap();
        s.start();
        s.advance(37.928);
        let next = if oversized { 185.754 } else { 185.754 - 37.928 };
        let events = s.advance(next);
        assert!(s.snapshot().finished);
        let ap = s.snapshot().attack_power;
        let report = s.finish();
        assert!(report.timeline.as_ref().unwrap().prep_casts.is_empty());
        assert!(report.timeline.as_ref().unwrap().pull_at.is_none());
        let late = events
            .iter()
            .filter_map(|e| match e {
                CombatEvent::Damage { t, amount, .. } if *t > 180.0 => Some((*t, *amount)),
                _ => None,
            })
            .collect::<Vec<_>>();
        assert!(!late.is_empty());
        (ap, report.tally.damage, late)
    };
    let baseline = run(None, false);
    for pair in [(None, true), (Some(15.0), false), (Some(15.0), true)] {
        assert_eq!(run(pair.0, pair.1), baseline);
    }
    let mut live = LiveSession::new(control, 75, Mode::Manual).unwrap();
    live.press("stop_attack");
    let base = live.snapshot().attack_power;
    assert_eq!(live.press("battle_shout").outcome, PressOutcome::Cast);
    live.advance(1.6);
    assert_eq!(live.press("intercept").outcome, PressOutcome::Cast);
    live.press("stop_attack");
    assert!(live.snapshot().attack_power > base);
    live.advance(179.0);
    near(live.snapshot().attack_power, base);
}

#[test]
fn whirlwind_does_not_spend_a_queued_weapon_attack_on_an_unreachable_extra_swing() {
    let mut near_target = config(4.5);
    near_target
        .gear
        .iter_mut()
        .find(|g| g.slot == "trinket1")
        .unwrap()
        .id = 11815;
    let strike = |cfg: &TrainerConfig, seed| {
        let mut s = LiveSession::new(cfg.clone(), seed, Mode::Manual).unwrap();
        assert_eq!(s.press("heroic_strike").outcome, PressOutcome::Queued);
        assert_eq!(s.press("whirlwind").outcome, PressOutcome::Cast);
        !s.snapshot().heroic_strike_queued
    };
    let seed = (1..=1000)
        .find(|&seed| strike(&near_target, seed))
        .expect("Hand of Justice proc");
    let mut far_target = near_target.clone();
    far_target.session.starting_distance = Some(6.0);
    assert!(!strike(&far_target, seed));
}
