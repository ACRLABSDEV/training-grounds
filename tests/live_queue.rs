use forever::live::{CombatEvent, DenyReason, LiveSession, Mode, PressOutcome, TrainerConfig};
use forever::reference;
use forever::sim::{Encounter, Stance};

fn session(window_ms: f64) -> LiveSession {
    let mut config = TrainerConfig::new(
        reference::test_settings(),
        reference::test_gear(),
        Encounter::default(),
    );
    config.rotation.starting_rage = 100.0;
    config.session.auto_prepull = false;
    config.session.queue_window_ms = window_ms;
    let mut s = LiveSession::new(config, 5, Mode::Manual).unwrap();
    s.start();
    s
}

fn casts(events: &[CombatEvent]) -> Vec<(&str, f64, bool)> {
    events
        .iter()
        .filter_map(|e| match e {
            CombatEvent::Cast { command, t, queued } => Some((command.as_str(), *t, *queued)),
            _ => None,
        })
        .collect()
}

#[test]
fn own_cooldown_holds_the_last_twenty_ms_and_casts_once_at_expiry() {
    for (id, cd) in [
        ("whirlwind", 8.0),
        ("bloodthirst", 6.0),
        ("reckless_swings", 15.0),
        ("bloodrage", 60.0),
    ] {
        let mut s = session(400.0);
        assert_eq!(s.press(id).outcome, PressOutcome::Cast);
        s.advance(cd - 0.02);
        let press = s.press(id);
        assert_eq!(press.outcome, PressOutcome::Queued, "{id}");
        assert_eq!(press.reason, None);
        assert!(casts(&s.advance(0.019)).is_empty());
        assert_eq!(casts(&s.advance(0.5)), [(id, cd, true)]);
        assert!(s.finish().denied_by_reason.is_empty());
    }
}

#[test]
fn stance_swap_back_waits_twenty_ms_and_ignores_the_running_gcd() {
    let mut s = session(400.0);
    s.press("battle_stance");
    s.press("hamstring");
    s.advance(0.98);
    assert_eq!(s.press("berserker_stance").outcome, PressOutcome::Queued);
    assert_eq!(s.snapshot().stance, Stance::Battle);
    assert_eq!(casts(&s.advance(0.02)), [("berserker_stance", 1.0, true)]);
    assert_eq!(s.snapshot().stance, Stance::Berserker);
    assert_eq!(s.snapshot().gcd.remaining, 0.5);
}

#[test]
fn only_the_configured_window_is_queueable_including_its_edge() {
    for (first, second, cd) in [
        ("whirlwind", "whirlwind", 8.0),
        ("battle_stance", "berserker_stance", 1.0),
    ] {
        let mut s = session(100.0);
        s.press(first);
        s.advance(cd - 0.101);
        assert_eq!(s.press(second).reason, Some(DenyReason::Cooldown));
        s.advance(0.001);
        assert_eq!(s.press(second).outcome, PressOutcome::Queued);
        assert_eq!(casts(&s.advance(0.2)), [(second, cd, true)]);

        let mut s = session(0.0);
        s.press(first);
        s.advance(cd - 0.02);
        assert_eq!(s.press(second).outcome, PressOutcome::Denied);
        assert!(casts(&s.advance(0.2)).is_empty());
    }
}

#[test]
fn both_timers_must_fit_and_the_later_one_controls_the_cast() {
    for (hamstring_at, due) in [(6.25, 8.0), (6.75, 8.25)] {
        let mut s = session(400.0);
        s.press("whirlwind");
        s.advance(hamstring_at);
        s.press("hamstring");
        s.advance(1.125);
        if hamstring_at == 6.25 {
            assert_eq!(s.press("whirlwind").reason, Some(DenyReason::Cooldown));
            s.advance(0.25);
        }
        assert_eq!(s.press("whirlwind").outcome, PressOutcome::Queued);
        assert_eq!(casts(&s.advance(1.0)), [("whirlwind", due, true)]);
    }
}

#[test]
fn a_new_queue_replaces_the_old_one_and_invalid_presses_do_not() {
    let mut s = session(400.0);
    s.press("whirlwind");
    s.advance(6.75);
    s.press("bloodthirst");
    s.advance(1.125);
    assert_eq!(s.press("whirlwind").outcome, PressOutcome::Queued);
    assert_eq!(s.press("hamstring").outcome, PressOutcome::Queued);
    assert_eq!(s.press("bloodthirst").outcome, PressOutcome::Denied);
    assert_eq!(s.press("rend").reason, Some(DenyReason::Stance));
    assert_eq!(casts(&s.advance(1.0)), [("hamstring", 8.25, true)]);
}

#[test]
fn an_own_cooldown_queue_requires_rage_at_press_and_at_cast() {
    let mut s = session(400.0);
    s.press("bloodthirst");
    s.advance(5.98);
    assert_eq!(s.press("bloodthirst").outcome, PressOutcome::Queued);
    assert_eq!(s.press("battle_stance").outcome, PressOutcome::Cast);
    assert_eq!(s.snapshot().rage, 25.0);
    assert_eq!(s.press("bloodthirst").reason, Some(DenyReason::Rage));
    let events = s.advance(0.1);
    assert_eq!(casts(&events), [("battle_stance", 5.98, false)]);
    assert!(events.iter().any(|e| matches!(
        e,
        CombatEvent::Denied { t: 6.0, command, reason: DenyReason::Rage }
            if command == "bloodthirst"
    )));
}

#[test]
fn immediate_gcd_cast_replaces_a_pending_swap_but_an_instant_off_gcd_does_not() {
    for id in ["hamstring", "bloodrage"] {
        let mut s = session(400.0);
        s.press("battle_stance");
        s.advance(0.75);
        assert_eq!(s.press("berserker_stance").outcome, PressOutcome::Queued);
        assert_eq!(s.press(id).outcome, PressOutcome::Cast);
        let events = s.advance(1.0);
        if id == "hamstring" {
            assert_eq!(casts(&events), [(id, 0.75, false)]);
        } else {
            assert_eq!(
                casts(&events),
                [(id, 0.75, false), ("berserker_stance", 1.0, true)]
            );
        }
    }
}
