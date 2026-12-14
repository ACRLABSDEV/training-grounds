use forever::live::{DenyReason, LiveSession, Mode, PressOutcome, TrainerConfig};
use forever::reference;
use forever::setup::{Consumables, RagePotion, build_player};
use forever::sim::{Encounter, Sim};

fn preparation(seed: u64) -> LiveSession {
    let mut config = TrainerConfig::new(
        reference::test_settings(),
        reference::test_gear(),
        Encounter::default(),
    );
    config.session.starting_distance = Some(15.0);
    config.session.auto_prepull = false;
    LiveSession::new(config, seed, Mode::Manual).unwrap()
}

fn potion(s: &LiveSession, name: &str) -> String {
    let c = s.commands().iter().find(|c| c.name == name).unwrap();
    assert_eq!(c.cooldown, 120.0);
    assert!(!c.on_gcd);
    c.id.clone()
}

#[test]
fn batch_and_script_use_only_the_chosen_potion_and_keep_the_cli_default() {
    assert_eq!(Consumables::standard().rage_potion, RagePotion::Mighty);
    assert_eq!(Consumables::none().rage_potion, RagePotion::None);
    let enc = Encounter {
        duration: 30.0,
        variation: 0.0,
        execute_fraction: 0.2,
    };
    for (choice, name) in [
        (RagePotion::None, None),
        (RagePotion::Great, Some("Great Rage Potion")),
        (RagePotion::Mighty, Some("Mighty Rage Potion")),
    ] {
        let mut settings = reference::test_settings();
        settings.consumables.rage_potion = choice;
        let gear = reference::test_gear();
        let player = build_player(&settings, &gear).unwrap();
        let potions: Vec<_> = player
            .on_use
            .iter()
            .filter(|u| u.name.ends_with("Rage Potion"))
            .map(|u| u.name.as_str())
            .collect();
        assert_eq!(potions, name.into_iter().collect::<Vec<_>>());
        let config = TrainerConfig::new(settings, gear, enc.clone());
        for seed in 1..=5 {
            let mut batch = Sim::new(&player, seed);
            let expected = batch.run(&enc);
            let mut s = LiveSession::new(config.clone(), seed, Mode::Autopilot).unwrap();
            s.start();
            s.advance(enc.duration);
            let report = s.finish();
            assert_eq!(report.tally.dps, expected);
            let used: Vec<_> = report
                .tally
                .uses
                .iter()
                .filter(|u| u.name.ends_with("Rage Potion"))
                .map(|u| (u.name.as_str(), u.count))
                .collect();
            assert_eq!(used, name.map(|n| (n, 1.0)).into_iter().collect::<Vec<_>>());
        }
    }
}

#[test]
fn great_rage_potion_rolls_thirty_to_sixty_in_tenths_without_strength() {
    let mut low = 100.0_f64;
    let mut high = 0.0_f64;
    for seed in 1..=512 {
        let mut s = preparation(seed);
        let great = potion(&s, "Great Rage Potion");
        let ap = s.snapshot().attack_power;
        assert_eq!(s.press(&great).outcome, PressOutcome::Cast);
        let snap = s.snapshot();
        assert!((30.0..=60.0).contains(&snap.rage));
        assert_eq!((snap.rage * 10.0).fract(), 0.0);
        low = low.min(snap.rage);
        high = high.max(snap.rage);
        assert_eq!(snap.gcd.remaining, 0.0);
        assert_eq!(snap.attack_power, ap);
        assert!(!snap.auras.iter().any(|a| a.name == "Mighty Rage"));
    }
    assert!(low < 31.0 && high > 59.0);
}

#[test]
fn great_and_mighty_share_the_potion_cooldown_across_the_pull_in_both_directions() {
    for (first, second) in [
        ("Great Rage Potion", "Mighty Rage Potion"),
        ("Mighty Rage Potion", "Great Rage Potion"),
    ] {
        let mut s = preparation(42);
        let used = potion(&s, first);
        let other = potion(&s, second);
        assert_ne!(used, other);
        assert_eq!(s.press(&used).outcome, PressOutcome::Cast);
        for id in [&used, &other] {
            assert_eq!(s.snapshot().commands[id.as_str()].cooldown.remaining, 120.0);
            assert_eq!(s.press(id).reason, Some(DenyReason::Cooldown));
        }
        s.press("walk");
        s.advance(1.5);
        assert!(s.snapshot().started);
        assert_eq!(
            s.snapshot().commands[other.as_str()].cooldown.remaining,
            118.5
        );
        s.advance(118.0);
        assert_eq!(s.press(&other).reason, Some(DenyReason::Cooldown));
        s.advance(0.5);
        assert_eq!(s.press(&other).outcome, PressOutcome::Cast);
        assert_eq!(s.press(&used).reason, Some(DenyReason::Cooldown));
        let report = s.finish();
        for name in [first, second] {
            let entry = report.tally.uses.iter().find(|u| u.name == name).unwrap();
            assert_eq!(entry.count, 1.0);
        }
    }
}
