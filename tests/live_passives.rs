use forever::live::{CombatEvent, LiveSession, Mode, PressOutcome, TrainerConfig};
use forever::reference;
use forever::sim::{Encounter, Outcome};

fn config() -> TrainerConfig {
    let mut c = TrainerConfig::new(
        reference::test_settings(),
        reference::test_gear(),
        Encounter::default(),
    );
    c.session.auto_prepull = false;
    c
}

#[test]
fn anger_management_pays_tenths_during_the_first_five_seconds() {
    let mut c = config();
    c.rotation.reaction = 10.0;
    c.rotation.starting_rage = 11.7;
    let mut s = LiveSession::new(c.clone(), 11, Mode::Manual).unwrap();
    s.start();
    assert!(s.snapshot().swing.main.remaining > 5.1);
    for (t, rage) in [(0.32, 11.7), (0.34, 11.8), (0.99, 11.9), (1.0, 12.0)] {
        s.advance(t - s.snapshot().t);
        assert_eq!(s.snapshot().rage, rage);
    }
    assert_eq!(s.press("heroic_strike").outcome, PressOutcome::Queued);
    s.advance(4.0);
    assert_eq!(s.snapshot().rage, 13.2);
    c.talents.replace_range(6..7, "0");
    let mut untalented = LiveSession::new(c, 11, Mode::Manual).unwrap();
    untalented.start();
    untalented.advance(5.1);
    assert_eq!(untalented.snapshot().rage, 11.7);
}

#[test]
fn deep_wounds_keeps_tick_phase_and_fades_twelve_seconds_after_the_last_crit() {
    let mut refreshed_fades = 0;
    let mut refreshed_after_four = 0;
    let mut unrefreshed_fades = 0;
    for seed in 1..=10 {
        let mut s = LiveSession::new(config(), seed, Mode::Manual).unwrap();
        s.start();
        let mut active = false;
        let mut first = 0.0;
        let mut last = 0.0;
        let mut next_tick = 0.0;
        let mut full_ticks = 0;
        let mut terminal = None;
        let mut crit = None;
        for _ in 0..1800 {
            for e in s.advance(0.1) {
                match e {
                    CombatEvent::Damage {
                        t,
                        outcome: Outcome::Crit,
                        hand: Some(_),
                        ..
                    } => {
                        assert!(crit.replace(t).is_none());
                    }
                    CombatEvent::Aura { t, id, change, .. } if id == "deep_wounds" => {
                        if change == "fade" {
                            assert!(active);
                            assert!((t - last - 12.0_f64).abs() < 1e-9);
                            assert_eq!(full_ticks, 4);
                            if first == last {
                                unrefreshed_fades += 1;
                            } else {
                                refreshed_fades += 1;
                                terminal = Some(t);
                            }
                            active = false;
                        } else {
                            assert_eq!(crit.take(), Some(t));
                            assert_eq!(change, if active { "refresh" } else { "gain" });
                            if !active {
                                first = t;
                                next_tick = t + 3.0;
                            } else if full_ticks == 4 {
                                refreshed_after_four += 1;
                            }
                            last = t;
                            full_ticks = 0;
                            active = true;
                        }
                    }
                    CombatEvent::Damage {
                        source: "deep_wounds",
                        t,
                        amount,
                        ..
                    } => {
                        if amount == 1.0 {
                            assert_eq!(terminal.take(), Some(t));
                        } else {
                            assert!(active);
                            assert!((t - next_tick).abs() < 1e-9);
                            next_tick += 3.0;
                            full_ticks += 1;
                        }
                    }
                    _ => {}
                }
            }
            assert!(terminal.is_none());
            assert!(crit.is_none());
            let snap = s.snapshot();
            let bleed = snap.target_auras.iter().find(|a| a.id == "deep_wounds");
            assert_eq!(bleed.is_some(), active);
            if let Some(a) = bleed {
                assert!((snap.t + a.remaining.unwrap() - last - 12.0).abs() < 1e-9);
            }
            if snap.finished {
                break;
            }
        }
    }
    assert!(refreshed_fades > 0 && unrefreshed_fades > 0 && refreshed_after_four > 0);
}
