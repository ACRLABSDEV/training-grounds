use forever::live::{CombatEvent, DenyReason, LiveSession, Mode, PressOutcome, TrainerConfig};
use forever::reference;
use forever::setup::Consumables;
use forever::sim::{Encounter, Sim};

fn config(rage: f64, delay: f64) -> TrainerConfig {
    let mut config = TrainerConfig::new(
        reference::test_settings(),
        reference::test_gear(),
        Encounter::default(),
    );
    config.session.auto_prepull = false;
    config.rotation.starting_rage = rage;
    config.rotation.queue_delay = delay;
    config
}

fn session(rage: f64, delay: f64) -> LiveSession {
    let mut s = LiveSession::new(config(rage, delay), 11, Mode::Manual).unwrap();
    s.start();
    s
}

#[test]
fn scripted_queue_delay_still_controls_the_opener_and_matches_batch() {
    for (delay, expected) in [(0.0, "heroic_strike"), (0.25, "mh_white")] {
        let mut settings = reference::test_settings();
        settings.opts.prepull = false;
        settings.opts.starting_rage = 100.0;
        settings.opts.queue_delay = delay;
        settings.consumables = Consumables::none();
        let config = TrainerConfig::new(settings, reference::test_gear(), Encounter::default());
        let (player, encounter) = config.build().unwrap();
        let mut batch = Sim::new(&player, 11);
        let mut s = LiveSession::new(config, 11, Mode::Autopilot).unwrap();
        s.start();
        let events = s.advance(0.11);
        assert!(events.iter().any(|e| matches!(e,
            CombatEvent::Damage { source, .. } if *source == expected
        )));
        s.advance(s.snapshot().duration);
        assert_eq!(s.finish().tally.dps, batch.run(&encounter));
    }
}

#[test]
fn live_strike_converts_the_swing_even_fifty_ms_or_one_microsecond_before_it() {
    for (delay, lead) in [(0.25, 0.05), (3.0, 0.000001)] {
        let mut s = session(12.0, delay);
        let swing = s.snapshot().swing.main.remaining;
        assert!(swing > lead);
        s.advance(swing - lead);
        assert_eq!(s.press("heroic_strike").outcome, PressOutcome::Queued);
        assert!(s.snapshot().heroic_strike_queued);
        assert_eq!(s.snapshot().rage, 12.0);
        let events = s.advance(lead + 0.001);
        assert!(events.iter().any(|e| matches!(e,
            CombatEvent::Cast { command, t, queued: true } if command == "heroic_strike" && *t == swing
        )));
        assert!(!events.iter().any(|e| matches!(
            e,
            CombatEvent::Damage {
                source: "mh_white",
                ..
            }
        )));
        assert!(!s.snapshot().heroic_strike_queued);
        assert_eq!(s.snapshot().commands["heroic_strike"].cooldown.total, 0.0);
    }
}

#[test]
fn wheel_repeats_leave_one_queued_strike_even_after_spending_the_rage() {
    for spend in [false, true] {
        let mut s = session(12.0, 0.25);
        let swing = s.snapshot().swing.main.remaining;
        assert_eq!(s.press("heroic_strike").outcome, PressOutcome::Queued);
        if spend {
            assert_eq!(s.press("battle_shout").outcome, PressOutcome::Cast);
        }
        let rage = s.snapshot().rage;
        for _ in 0..3 {
            let repeat = s.press("heroic_strike");
            assert_eq!(repeat.outcome, PressOutcome::Queued);
            assert_eq!(repeat.reason, None);
            assert!(s.snapshot().heroic_strike_queued);
            assert_eq!(s.snapshot().rage, rage);
        }
        let events = s.advance(0.11);
        let expected = if spend { "mh_white" } else { "heroic_strike" };
        assert!(events.iter().any(|e| matches!(e,
            CombatEvent::Damage { source, t, .. } if *source == expected && *t == swing
        )));
        assert!(!s.snapshot().heroic_strike_queued);
        let report = s.finish();
        let queues = report
            .tally
            .utility
            .iter()
            .find(|u| u.name == "Heroic Strike queues")
            .unwrap();
        assert_eq!(queues.count, 1.0);
    }
}

#[test]
fn opt_in_repeat_cancels_immediately_even_after_spending_the_rage() {
    for spend in [false, true] {
        let mut c = config(12.0, 0.25);
        c.session.repeat_heroic_strike_cancels = Some(true);
        let mut s = LiveSession::new(c, 11, Mode::Manual).unwrap();
        s.start();
        assert_eq!(s.press("heroic_strike").outcome, PressOutcome::Queued);
        if spend {
            assert_eq!(s.press("battle_shout").outcome, PressOutcome::Cast);
        }
        let rage = s.snapshot().rage;
        assert!(s.snapshot().commands["heroic_strike"].usable);
        assert_eq!(s.press("heroic_strike").outcome, PressOutcome::Cast);
        assert!(!s.snapshot().heroic_strike_queued);
        assert_eq!(s.snapshot().rage, rage);
        let events = s.advance(4.0);
        assert!(events.iter().any(|e| matches!(
            e,
            CombatEvent::Damage {
                source: "mh_white",
                ..
            }
        )));
        assert!(!events.iter().any(|e| matches!(e,
            CombatEvent::Cast { command, .. } if command == "heroic_strike"
        )));
    }
}

#[test]
fn rage_is_required_at_press_and_rechecked_before_the_swing_awards_rage() {
    let mut low = session(11.9, 0.25);
    assert_eq!(low.press("heroic_strike").reason, Some(DenyReason::Rage));
    assert!(!low.snapshot().heroic_strike_queued);

    let mut s = session(12.0, 0.25);
    assert_eq!(s.press("heroic_strike").outcome, PressOutcome::Queued);
    assert_eq!(s.press("battle_shout").outcome, PressOutcome::Cast);
    assert_eq!(s.snapshot().rage, 2.0);
    assert!(s.snapshot().heroic_strike_queued);
    let events = s.advance(0.11);
    assert!(events.iter().any(|e| matches!(
        e,
        CombatEvent::Damage {
            source: "mh_white",
            ..
        }
    )));
    assert!(!s.snapshot().heroic_strike_queued);
    assert!(!s.advance(4.0).iter().any(|e| matches!(e,
        CombatEvent::Cast { command, .. } if command == "heroic_strike"
    )));
}

#[test]
fn stop_attack_silences_both_hands_while_stop_casting_only_clears_the_queue() {
    for id in ["heroic_strike", "cleave"] {
        let mut s = session(100.0, 0.25);
        assert_eq!(s.press("battle_shout").outcome, PressOutcome::Cast);
        assert_eq!(s.press(id).outcome, PressOutcome::Queued);
        assert_eq!(s.press("stop_attack").outcome, PressOutcome::Cast);
        let held = s.snapshot();
        assert!(!held.auto_attacking);
        assert_eq!(held.heroic_strike_queued, id == "heroic_strike");
        assert_eq!(held.cleave_queued, id == "cleave");
        let cleared = s.press("stop_casting");
        assert_eq!(cleared.outcome, PressOutcome::Cast);
        assert_eq!(cleared.cleared_swing.as_deref(), Some(id));
        assert_eq!(s.press("stop_casting").cleared_swing, None);
        let stopped = s.snapshot();
        assert!(!stopped.auto_attacking);
        assert!(!stopped.heroic_strike_queued && !stopped.cleave_queued);
        assert_eq!(stopped.gcd.remaining, 1.5);
        let events = s.advance(9.0);
        assert!(
            !events
                .iter()
                .any(|e| matches!(e, CombatEvent::Damage { .. }))
        );
        assert_eq!(s.press("start_attack").outcome, PressOutcome::Cast);
        assert!(s.snapshot().auto_attacking);
        let events = s.advance(0.01);
        for hand in ["mh_white", "oh_white"] {
            assert_eq!(
                events
                    .iter()
                    .filter(|e| matches!(e,
                        CombatEvent::Damage { source, .. } if *source == hand
                    ))
                    .count(),
                1
            );
        }
    }
}

#[test]
fn stop_casting_alone_preserves_swing_deadlines_and_can_leave_the_queue_intact() {
    for clears in [true, false] {
        let mut c = config(100.0, 0.25);
        c.session.stop_casting_clears_queue = Some(clears);
        let mut s = LiveSession::new(c, 11, Mode::Manual).unwrap();
        s.start();
        let swing = s.snapshot().swing.main.remaining;
        s.press("cleave");
        assert_eq!(
            s.press("stop_casting").cleared_swing.as_deref(),
            clears.then_some("cleave")
        );
        assert_eq!(s.snapshot().cleave_queued, !clears);
        assert!(s.snapshot().auto_attacking);
        s.press("stop_attack");
        s.advance(swing / 2.0);
        s.press("start_attack");
        let expected = if clears { "mh_white" } else { "cleave" };
        assert!(s.advance(swing).iter().any(|e| matches!(e,
            CombatEvent::Damage { source, t, .. } if *source == expected && *t == swing
        )));
    }
}

#[test]
fn competing_strikes_require_opt_in_and_an_affordable_replacement() {
    for (first, second) in [("heroic_strike", "cleave"), ("cleave", "heroic_strike")] {
        for replace in [false, true] {
            let mut c = config(100.0, 0.25);
            c.session.replace_queued_attack = Some(replace);
            let mut s = LiveSession::new(c, 11, Mode::Manual).unwrap();
            s.start();
            assert_eq!(s.press(first).outcome, PressOutcome::Queued);
            let result = s.press(second);
            assert_eq!(result.cleared_swing.as_deref(), replace.then_some(first));
            let expected = if replace {
                assert_eq!(result.outcome, PressOutcome::Queued);
                second
            } else {
                assert_eq!(result.reason, Some(DenyReason::SwingQueued));
                first
            };
            let held = s.snapshot();
            assert_eq!(held.rage, 100.0);
            assert_eq!(held.heroic_strike_queued, expected == "heroic_strike");
            assert_eq!(held.cleave_queued, expected == "cleave");
            let events = s.advance(4.0);
            let strikes: Vec<_> = events
                .iter()
                .filter_map(|e| match e {
                    CombatEvent::Cast {
                        command,
                        queued: true,
                        ..
                    } => Some(command.as_str()),
                    _ => None,
                })
                .collect();
            assert_eq!(strikes, [expected]);
        }
    }
    let mut c = config(12.0, 0.25);
    c.session.replace_queued_attack = Some(true);
    let mut s = LiveSession::new(c, 11, Mode::Manual).unwrap();
    s.start();
    s.press("heroic_strike");
    assert_eq!(s.press("cleave").reason, Some(DenyReason::Rage));
    assert!(s.snapshot().heroic_strike_queued);
    assert!(!s.snapshot().cleave_queued);
}

#[test]
fn a_bare_melee_ability_resumes_auto_attack_only_when_accepted() {
    let mut s = session(100.0, 0.25);
    s.press("stop_attack");
    assert_eq!(s.press("battle_shout").outcome, PressOutcome::Cast);
    assert_eq!(s.press("bloodthirst").reason, Some(DenyReason::Gcd));
    assert!(!s.snapshot().auto_attacking);
    s.advance(2.0);
    assert_eq!(s.press("bloodthirst").outcome, PressOutcome::Cast);
    assert!(s.snapshot().auto_attacking);
    assert!(s.advance(0.01).iter().any(|e| matches!(
        e,
        CombatEvent::Damage {
            source: "mh_white",
            ..
        }
    )));
}
