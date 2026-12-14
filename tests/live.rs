use forever::live::{CombatEvent, DenyReason, LiveSession, Mode, PressOutcome, TrainerConfig};
use forever::reference;
use forever::rng::Rng;
use forever::setup::{Consumables, build_player};
use forever::sim::{Encounter, Sim, Src, Stance};

fn manual(rage: f64) -> LiveSession {
    let mut settings = reference::test_settings();
    settings.opts.prepull = false;
    settings.opts.starting_rage = rage;
    let cfg = TrainerConfig::new(
        settings,
        reference::test_gear(),
        Encounter {
            duration: 60.0,
            variation: 0.0,
            execute_fraction: 0.2,
        },
    );
    LiveSession::new(cfg, 5, Mode::Manual).unwrap()
}

#[test]
fn autopilot_exactly_matches_batch_over_even_and_uneven_slices() {
    let player = build_player(&reference::test_settings(), &reference::test_gear()).unwrap();
    let enc = Encounter::default();
    let cfg = TrainerConfig::new(
        reference::test_settings(),
        reference::test_gear(),
        enc.clone(),
    );
    for seed in 1..=20 {
        let mut batch = Sim::new(&player, seed);
        let dps = batch.run(&enc);
        for uneven in [false, true] {
            let mut rng = Rng::new(seed + 100);
            let mut session = LiveSession::new(cfg.clone(), seed, Mode::Autopilot).unwrap();
            session.start();
            let mut damage = 0.0;
            let mut phases = vec![];
            let mut end = false;
            for _ in 0..12000 {
                let dt = if uneven {
                    rng.range(0.001, 0.31)
                } else {
                    1.0 / 60.0
                };
                for event in session.advance(dt) {
                    match event {
                        CombatEvent::Phase { phase, t } => {
                            phases.push((phase, t));
                            end = phase == "end";
                        }
                        CombatEvent::Damage { amount, .. } => damage += amount,
                        _ => {}
                    }
                }
                if end {
                    break;
                }
            }
            assert_eq!(
                phases,
                [
                    ("start", 0.0),
                    ("execute", batch.tally.seconds * 0.8),
                    ("end", batch.tally.seconds)
                ]
            );
            let report = session.finish();
            assert_eq!(report.tally.seconds, batch.tally.seconds);
            assert_eq!(report.tally.dps, dps);
            assert_eq!(report.tally.damage, damage);
            assert_eq!(
                report.tally.flurry_uptime,
                batch.tally.flurry_uptime / batch.tally.seconds
            );
            for (i, line) in report.tally.sources.iter().enumerate() {
                assert_eq!(line.damage, batch.tally.damage[i]);
                assert_eq!(line.count, batch.tally.count[i]);
                assert_eq!(line.crits, batch.tally.crits[i]);
            }
        }
    }
}

#[test]
fn no_input_leaves_white_swings_and_passives_only() {
    let mut s = manual(0.0);
    s.start();
    let events = s.advance(60.0);
    assert!(!events.iter().any(|e| matches!(e, CombatEvent::Cast { .. })));
    let report = s.finish();
    assert_eq!(report.gcd_idle_seconds, 60.0);
    assert_eq!(report.tally.seconds, 60.0);
    assert!(report.tally.sources[Src::MhWhite as usize].count > 10.0);
    assert!(report.tally.sources[Src::OhWhite as usize].count > 10.0);
    for src in [
        Src::Bloodthirst,
        Src::WhirlwindMh,
        Src::WhirlwindOh,
        Src::Execute,
        Src::Overpower,
        Src::HeroicStrike,
        Src::Hamstring,
        Src::Rend,
        Src::Explosive,
    ] {
        assert_eq!(report.tally.sources[src as usize].count, 0.0);
    }
    assert!(
        report
            .tally
            .uses
            .iter()
            .chain(&report.tally.utility)
            .all(|u| u.count == 0.0)
    );
}

#[test]
fn bloodthirst_checks_rage_and_both_cooldowns() {
    let mut s = manual(0.0);
    assert_eq!(s.press("bloodthirst").reason, Some(DenyReason::NotStarted));
    s.start();
    assert_eq!(s.press("bloodthirst").reason, Some(DenyReason::Rage));
    s.advance(12.0);
    assert_eq!(s.press("bloodthirst").outcome, PressOutcome::Cast);
    assert_eq!(s.snapshot().gcd.remaining, 1.5);
    assert_eq!(s.snapshot().commands["bloodthirst"].cooldown.remaining, 6.0);
    assert_eq!(s.press("bloodthirst").reason, Some(DenyReason::Gcd));
    s.advance(1.5);
    assert_eq!(s.press("bloodthirst").reason, Some(DenyReason::Cooldown));
    s.advance(60.0);
    assert_eq!(s.press("bloodthirst").reason, Some(DenyReason::FightOver));
}

#[test]
fn stance_swap_preserves_tactical_mastery_rage_and_starts_lockout() {
    let mut s = manual(80.0);
    s.start();
    assert_eq!(s.press("overpower").reason, Some(DenyReason::Stance));
    assert_eq!(s.press("battle_stance").outcome, PressOutcome::Cast);
    assert_eq!(s.snapshot().rage, 25.0);
    assert_eq!(s.snapshot().stance, Stance::Battle);
    assert_eq!(
        s.press("berserker_stance").reason,
        Some(DenyReason::Cooldown)
    );
    assert!(s.advance(1.0).iter().any(|e| matches!(
        e,
        CombatEvent::Stance {
            to: Stance::Battle,
            rage_lost: 55.0,
            ..
        }
    )));
    assert_eq!(s.press("berserker_stance").outcome, PressOutcome::Cast);
    assert_eq!(s.finish().stance_changes.count, 2);
}

#[test]
fn queue_replaces_one_press_and_fires_at_gcd_end() {
    let mut s = manual(100.0);
    s.start();
    s.press("bloodthirst");
    s.advance(1.3);
    assert_eq!(s.press("hamstring").outcome, PressOutcome::Queued);
    assert_eq!(s.press("whirlwind").outcome, PressOutcome::Queued);
    let events = s.advance(1.0);
    let casts: Vec<_> = events
        .iter()
        .filter_map(|e| match e {
            CombatEvent::Cast { t, command, queued } => Some((*t, command.as_str(), *queued)),
            _ => None,
        })
        .collect();
    assert_eq!(casts, [(1.5, "whirlwind", true)]);
    let r = s.finish();
    assert_eq!(r.decisions.len(), 2);
    assert_eq!(r.decisions[1].pressed, "whirlwind");
    assert_eq!(r.decisions[1].t, 1.5);
}

#[test]
fn queued_action_rechecks_stance_and_off_gcd_does_not_replace_it() {
    let mut s = manual(100.0);
    s.start();
    s.press("reckless_swings");
    assert_eq!(s.snapshot().gcd.total, 1.0);
    s.advance(0.8);
    s.press("whirlwind");
    s.press("battle_stance");
    let events = s.advance(0.3);
    assert!(events.iter().any(|e| matches!(
        e,
        CombatEvent::Denied {
            t: 1.0,
            reason: DenyReason::Stance,
            ..
        }
    )));
    let r = s.finish();
    assert_eq!(r.denied_by_reason[&DenyReason::Stance], 1);
    assert_eq!(r.decisions.len(), 1);
    let failed = r.timeline.unwrap().denied_at_release;
    assert_eq!(failed.len(), 1);
    assert_eq!(failed[0].t, 1.0);
    assert_eq!(failed[0].command, "whirlwind");
}

#[test]
fn heroic_strike_replaces_the_next_swing_without_gcd() {
    let mut s = manual(80.0);
    s.start();
    assert_eq!(s.press("heroic_strike").outcome, PressOutcome::Queued);
    let snapshot = s.snapshot();
    assert!(snapshot.heroic_strike_queued);
    assert_eq!(snapshot.gcd.remaining, 0.0);
    let next = snapshot.swing.main.remaining;
    let events = s.advance(next);
    assert!(events.iter().any(|e|matches!(e,CombatEvent::Cast{command,t,queued:true} if command=="heroic_strike" && *t==next)));
    assert!(!s.snapshot().heroic_strike_queued);
    assert!(
        events
            .iter()
            .any(|e| matches!(e,CombatEvent::Damage{t,source:"heroic_strike",..} if *t==next))
    );
}

#[test]
fn advisor_is_read_only_and_idle_is_split_at_gcd_end() {
    let mut settings = reference::test_settings();
    settings.consumables = Consumables::none();
    settings.race = forever::setup::Race::Human;
    settings.opts.starting_rage = 100.0;
    settings.opts.sunder_help = false;
    let cfg = TrainerConfig::new(settings, reference::test_gear(), Encounter::default());
    let mut s = LiveSession::new(cfg, 9, Mode::Manual).unwrap();
    s.start();
    let before = serde_json::to_string(&s.snapshot()).unwrap();
    assert_eq!(s.advise().as_deref(), Some("whirlwind"));
    assert_eq!(before, serde_json::to_string(&s.snapshot()).unwrap());
    s.advance(0.02);
    s.press("whirlwind");
    s.advance(1.8);
    let r = s.finish();
    assert!((r.gcd_idle_seconds - 0.32).abs() < 1e-10);
    assert!((r.castable_idle_seconds - 0.32).abs() < 1e-10);
    assert_eq!(r.agreement, Some(1.0));
}

#[test]
fn prepull_and_item_cooldowns_match_the_built_player() {
    let mut settings = reference::test_settings();
    settings.opts.starting_rage = 0.0;
    let cfg = TrainerConfig::new(settings, reference::test_gear(), Encounter::default());
    let mut s = LiveSession::new(cfg, 1, Mode::Manual).unwrap();
    s.start();
    let snap = s.snapshot();
    assert_eq!(snap.rage, 13.0);
    assert_eq!(snap.commands["bloodrage"].cooldown.remaining, 57.0);
    assert_eq!(snap.commands["berserker_rage"].cooldown.remaining, 25.5);
    assert_eq!(snap.commands["reckless_swings"].cooldown.remaining, 13.5);
    let id = |name: &str| {
        s.commands()
            .iter()
            .find(|u| u.name == name)
            .unwrap()
            .id
            .clone()
    };
    let sapper = id("Goblin Sapper Charge");
    let dynamite = id("Ez-Thro Dynamite II");
    let potion = id("Mighty Rage Potion");
    assert_eq!(s.press(&sapper).outcome, PressOutcome::Cast);
    assert_eq!(s.press(&dynamite).reason, Some(DenyReason::Cooldown));
    assert_eq!(s.press(&potion).outcome, PressOutcome::Cast);
    assert!(s.snapshot().rage >= 58.0);
}

#[test]
fn execute_follows_time_and_finish_does_not_play_unelapsed_time() {
    let mut s = manual(100.0);
    s.start();
    s.advance(47.5);
    assert_eq!(s.press("execute").reason, Some(DenyReason::Unavailable));
    let events = s.advance(0.5);
    assert!(events.iter().any(|e| matches!(
        e,
        CombatEvent::Phase {
            t: 48.0,
            phase: "execute"
        }
    )));
    assert!((s.snapshot().target_health_pct - 0.2).abs() < 1e-12);
    assert_eq!(s.press("execute").outcome, PressOutcome::Cast);
    assert_eq!(s.finish().tally.seconds, 48.0);
    let damage = s.snapshot().damage;
    s.advance(50.0);
    assert_eq!(s.finish().tally.damage, damage);
}

#[test]
fn advisor_idle_and_damage_are_independent_of_frame_size() {
    let mut reference = manual(100.0);
    let mut sliced = manual(100.0);
    for s in [&mut reference, &mut sliced] {
        s.start();
        let items: Vec<_> = s
            .commands()
            .iter()
            .filter(|c| c.id.starts_with("use_"))
            .map(|c| c.id.clone())
            .collect();
        for item in items {
            s.press(&item);
        }
    }
    reference.advance(60.0);
    for _ in 0..3600 {
        sliced.advance(1.0 / 60.0);
    }
    let r = reference.finish();
    let s = sliced.finish();
    assert_eq!(s.tally.damage, r.tally.damage);
    assert!(r.castable_idle_seconds > 1.0);
    assert!((s.castable_idle_seconds - r.castable_idle_seconds).abs() < 1e-9);
}

#[test]
fn delayed_heroic_strike_is_cancelled_by_cast_time_item() {
    let mut config = TrainerConfig::new(
        forever::setup::Settings::default(),
        reference::prebis_gear(),
        Encounter::default(),
    );
    config.session.auto_prepull = false;
    let mut s = LiveSession::new(config, 10, Mode::Manual).unwrap();
    s.start();
    assert_eq!(s.snapshot().rage, 50.0);
    let dynamite = s
        .commands()
        .iter()
        .find(|c| c.name == "SAF-T Clever Dynamite")
        .unwrap()
        .id
        .clone();
    assert_eq!(s.press("heroic_strike").outcome, PressOutcome::Queued);
    assert_eq!(s.press(&dynamite).outcome, PressOutcome::Cast);
    assert_eq!(s.press("whirlwind").reason, Some(DenyReason::Cooldown));
    s.advance(1.0);
    assert!(!s.snapshot().heroic_strike_queued);
    assert_eq!(s.press("whirlwind").outcome, PressOutcome::Cast);
}

#[test]
fn autopilot_decisions_cover_the_actual_gcd_casts() {
    let cfg = TrainerConfig::new(
        forever::setup::Settings::default(),
        reference::prebis_gear(),
        Encounter {
            duration: 60.0,
            variation: 0.0,
            execute_fraction: 0.2,
        },
    );
    for seed in [7, 11, 42] {
        let mut s = LiveSession::new(cfg.clone(), seed, Mode::Autopilot).unwrap();
        s.start();
        let events = s.advance(60.0);
        let gcd_casts: Vec<_> = events
            .iter()
            .filter_map(|e| match e {
                CombatEvent::Cast { command, t, .. }
                    if s.commands().iter().any(|c| &c.id == command && c.on_gcd) =>
                {
                    Some((*t, command.as_str()))
                }
                _ => None,
            })
            .collect();
        let r = s.finish();
        assert!(gcd_casts.len() > 20);
        assert_eq!(
            gcd_casts,
            r.decisions
                .iter()
                .map(|d| (d.t, d.pressed.as_str()))
                .collect::<Vec<_>>()
        );
        assert!(r.agreement.unwrap() >= 0.9, "{:?}", r.decisions);
        assert!(
            r.decisions
                .iter()
                .filter_map(|d| d.advised.as_ref())
                .all(|id| !id.starts_with("use_"))
        );
        assert_eq!(
            r.tally
                .utility
                .iter()
                .find(|u| u.name == "Death Wish")
                .unwrap()
                .count,
            1.0
        );
    }
}

#[test]
fn idle_and_queued_advice_look_past_unused_items() {
    let mut settings = reference::test_settings();
    settings.opts.sunder_help = false;
    settings.opts.starting_rage = 100.0;
    let cfg = TrainerConfig::new(settings, reference::test_gear(), Encounter::default());
    let mut s = LiveSession::new(cfg, 9, Mode::Manual).unwrap();
    s.start();
    assert!(s.commands().iter().any(|c| c.name == "Mighty Rage Potion"));
    assert_eq!(s.advise().as_deref(), Some("whirlwind"));
    s.advance(0.05);
    s.press("whirlwind");
    s.advance(1.3);
    assert_eq!(s.press("bloodthirst").outcome, PressOutcome::Queued);
    s.advance(0.3);
    let r = s.finish();
    assert_eq!(r.decisions[1].advised.as_deref(), Some("bloodthirst"));
    assert_eq!(r.agreement, Some(1.0));
    assert!((r.idle_by_command["whirlwind"] - 0.05).abs() < 1e-9);
    assert!((r.castable_idle_seconds - 0.05).abs() < 1e-9);
}

#[test]
fn timeline_measures_legal_intervals_and_only_successful_decisions() {
    let mut s = manual(100.0);
    s.start();
    s.press("bloodthirst");
    s.advance(2.0);
    assert_eq!(s.press("bloodthirst").reason, Some(DenyReason::Cooldown));
    s.advance(6.0);
    s.press("bloodthirst");
    s.advance(52.0);
    let r = s.finish();
    assert_eq!(r.decisions.len(), 2);
    let trace = r.timeline.unwrap();
    let lane = |id: &str| trace.lanes.iter().find(|x| x.command == id).unwrap();
    assert_eq!(lane("bloodthirst").casts, [0.0, 8.0]);
    let ready = &lane("bloodthirst").ready;
    assert_eq!((ready[0].start, ready[0].end), (6.0, 8.0));
    assert_eq!(lane("execute").ready[0].start, 48.0);
    assert_eq!(trace.samples.last().unwrap().wasted, r.tally.rage_wasted);
    assert_eq!(trace.dodges.len(), r.overpower_windows.opened as usize);
    for (id, idle) in r.idle_by_command {
        let sum: f64 = lane(&id).advised.iter().map(|w| w.end - w.start).sum();
        assert!((sum - idle).abs() < 1e-9);
    }
}
