use forever::live::{CombatEvent, DenyReason, LiveSession, Mode, PressOutcome, TrainerConfig};
use forever::reference;
use forever::sim::{Encounter, Stance};

fn config(distance: f64) -> TrainerConfig {
    let mut c = TrainerConfig::new(
        reference::test_settings(),
        reference::test_gear(),
        Encounter {
            duration: 60.0,
            variation: 0.0,
            execute_fraction: 0.2,
        },
    );
    c.session.auto_prepull = false;
    c.session.starting_distance = Some(distance);
    c.rotation.own_battle_shout = true;
    c.buffs.raid_battle_shout = 0;
    c.encounter.target_level = 63;
    c
}

fn manual(c: TrainerConfig) -> LiveSession {
    LiveSession::new(c, 42, Mode::Manual).unwrap()
}

#[test]
fn preparation_is_unbounded_and_has_no_fight_samples_or_passive_anger() {
    let mut session = manual(config(15.0));
    assert_eq!(session.snapshot().rage, 0.0);
    assert!(session.snapshot().commands["bloodrage"].usable);
    assert!(session.advance(3600.0).is_empty());
    let s = session.snapshot();
    assert!(!s.started && !s.finished && !s.in_execute);
    assert_eq!((s.t, s.elapsed, s.rage, s.damage), (0.0, 3600.0, 0.0, 0.0));
    assert_eq!(
        session.press("bloodthirst").reason,
        Some(DenyReason::OutOfRange)
    );
    let report = session.finish();
    assert!(report.presses.is_empty() && report.denied_by_reason.is_empty());
    assert!(report.timeline.unwrap().samples.is_empty());
    assert_eq!(report.tally.seconds, 0.0);
    assert_eq!(report.gcd_idle_seconds, 0.0);
}

#[test]
fn rage_ticks_decay_delay_and_berserker_gain_follow_the_build() {
    for (code, delay, rage) in [("-000000000002", 3.0, 10.0), ("-005000000001", 8.0, 5.0)] {
        let mut c = config(15.0);
        c.talents = code.into();
        let mut s = manual(c);
        assert_eq!(s.press("berserker_rage").outcome, PressOutcome::Cast);
        assert_eq!(s.snapshot().rage, rage);
        s.advance(delay - 0.001);
        assert_eq!(s.snapshot().rage, rage);
        s.advance(0.002);
        assert_eq!(s.snapshot().rage, rage - 1.0);
        s.advance(60.0);
        assert_eq!(s.snapshot().rage, 0.0);
        s.press("bloodrage");
        s.advance(9.999);
        assert_eq!(s.snapshot().rage, 19.0);
        s.advance(0.001);
        assert_eq!(s.snapshot().rage, 20.0);
        s.advance(delay);
        assert_eq!(s.snapshot().rage, 19.0);
    }
}

#[test]
fn shout_can_expire_before_contact_without_a_permanent_ap_bonus() {
    let mut s = manual(config(15.0));
    let initial = s.snapshot().attack_power;
    s.press("bloodrage");
    s.press("battle_shout");
    assert!(s.snapshot().attack_power > initial);
    s.advance(180.0);
    assert_eq!(s.snapshot().attack_power, initial);
    assert!(!s.snapshot().auras.iter().any(|a| a.name == "Battle Shout"));
}

#[test]
fn charge_and_intercept_use_inclusive_range_and_never_swing_in_flight() {
    for distance in [7.99, 8.0, 15.0, 25.0, 25.01] {
        for dash in ["charge", "intercept"] {
            let mut s = manual(config(distance));
            if dash == "charge" {
                assert_eq!(s.press(dash).reason, Some(DenyReason::Stance));
                s.press("battle_stance");
            } else {
                s.press("bloodrage");
            }
            if !(8.0..=25.0).contains(&distance) {
                assert_eq!(s.press(dash).reason, Some(DenyReason::OutOfRange));
                assert!(!s.snapshot().started);
                continue;
            }
            s.advance(60.0);
            if dash == "intercept" {
                s.press("bloodrage");
            }
            assert_eq!(s.press(dash).outcome, PressOutcome::Cast);
            let snap = s.snapshot();
            assert_eq!(snap.t, 0.0);
            assert_eq!(snap.rage, if dash == "charge" { 15.0 } else { 0.0 });
            assert_eq!(snap.gcd.remaining, 0.0);
            let travel = snap.travel.unwrap();
            assert_eq!(travel.start, 60.0);
            assert_eq!(travel.to, 4.5);
            assert_eq!(travel.kind, dash);
            assert_eq!(s.press("charge").reason, Some(DenyReason::InCombat));
            let before = s.advance(travel.duration - 0.001);
            assert!(
                !before
                    .iter()
                    .any(|e| matches!(e, CombatEvent::Damage { .. }))
            );
            let arrival = s.advance(0.002);
            assert!(arrival.iter().any(|e| matches!(e, CombatEvent::Damage { t, source:"mh_white", .. } if *t == travel.duration)));
            assert!(!arrival.iter().any(|e| matches!(
                e,
                CombatEvent::Damage {
                    source: "intercept",
                    ..
                }
            )));
            assert!(!s.snapshot().target_auras.iter().any(|a| a.id == "stun"));
            assert_eq!(s.snapshot().distance, 4.5);
        }
    }
}

#[test]
fn talents_and_lower_level_targets_change_dashes() {
    let mut c = config(15.0);
    c.encounter.target_level = 60;
    c.talents = "0002-000000000000002-000000000001".into();
    let mut charge = manual(c.clone());
    charge.press("defensive_stance");
    charge.press("charge");
    assert_eq!(charge.snapshot().rage, 21.0);
    assert_eq!(
        charge.snapshot().commands["charge"].cooldown.remaining,
        15.0
    );
    assert!(
        charge
            .snapshot()
            .target_auras
            .iter()
            .any(|a| a.id == "stun" && a.remaining == Some(1.0))
    );
    let mut intercept = manual(c);
    intercept.press("bloodrage");
    intercept.press("intercept");
    assert_eq!(
        intercept.snapshot().commands["intercept"]
            .cooldown
            .remaining,
        20.0
    );
    let events = intercept.advance(0.5);
    assert!(events.iter().any(|e| matches!(
        e,
        CombatEvent::Damage {
            source: "intercept",
            amount: 65.0 | 97.5,
            ..
        }
    )));
    assert!(
        intercept
            .snapshot()
            .target_auras
            .iter()
            .any(|a| a.id == "stun" && a.remaining == Some(3.0))
    );
}

#[test]
fn walking_interrupt_and_queue_survive_phase_boundary() {
    let mut s = manual(config(15.0));
    s.press("walk");
    s.advance(0.5);
    s.press("walk");
    s.advance(20.0);
    assert_eq!(s.snapshot().distance, 11.5);
    s.press("bloodrage");
    s.press("berserker_rage");
    s.advance(1.2);
    assert_eq!(s.press("reckless_swings").outcome, PressOutcome::Queued);
    s.press("intercept");
    assert!((s.snapshot().gcd.remaining - 0.3).abs() < 1e-9);
    assert!(s.advance(0.31).iter().any(|e| matches!(e, CombatEvent::Cast { t, command, queued: true } if command == "reckless_swings" && (*t - 0.3).abs() < 1e-9)));
    assert!((s.snapshot().commands["bloodrage"].cooldown.remaining - 58.49).abs() < 1e-9);
    assert_eq!(s.finish().presses.len(), 1);
}

#[test]
fn defensive_stance_keeps_tactical_mastery_and_respects_the_shared_lockout() {
    for (talents, keep) in [("", 10.0), ("00003", 25.0)] {
        let mut c = config(15.0);
        c.talents = talents.into();
        c.consumables.rage_potion = forever::setup::RagePotion::Mighty;
        let mut s = manual(c);
        let potion = s
            .commands()
            .iter()
            .find(|c| c.name == "Mighty Rage Potion")
            .unwrap()
            .id
            .clone();
        s.press(&potion);
        s.press("defensive_stance");
        assert_eq!(s.snapshot().stance, Stance::Defensive);
        assert_eq!(s.snapshot().rage, keep);
        assert_eq!(s.press("battle_stance").reason, Some(DenyReason::Cooldown));
        assert_eq!(s.press("charge").reason, Some(DenyReason::Stance));
        s.advance(0.7);
        assert!(
            s.snapshot()
                .auras
                .iter()
                .any(|a| a.name == "Defensive Stance")
        );
        assert_eq!(s.press("berserker_stance").outcome, PressOutcome::Queued);
        s.advance(0.32);
        assert_eq!(s.snapshot().stance, Stance::Berserker);
        assert!(
            !s.snapshot()
                .auras
                .iter()
                .any(|a| a.name == "Defensive Stance")
        );
    }
}

#[test]
fn cleave_drops_to_a_white_swing_when_rage_was_spent_before_contact() {
    let mut s = manual(config(15.0));
    s.press("bloodrage");
    s.press("berserker_rage");
    assert_eq!(s.press("cleave").outcome, PressOutcome::Queued);
    s.press("intercept");
    assert_eq!(s.snapshot().rage, 10.0);
    let events = s.advance(0.5);
    assert!(!s.snapshot().cleave_queued);
    assert!(events.iter().any(|e| matches!(
        e,
        CombatEvent::Damage {
            source: "mh_white",
            ..
        }
    )));
    assert!(!events.iter().any(|e| matches!(
        e,
        CombatEvent::Damage {
            source: "cleave",
            ..
        }
    )));
}
