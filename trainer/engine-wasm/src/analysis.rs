mod choices;
mod denials;
mod moments;
mod obligations;
mod recorded;
mod recording;
mod repairs;
mod repeats;
mod trials;
#[cfg(test)]
mod validation;
use crate::live::{
    CommandInfo, LiveSession, Mode, NamedCount, PressOutcome, SessionReport, TallySummary,
    TrainerConfig, commands,
};
use forever::player::Player;

use forever::stats::Add;
use moments::{Moment, Review};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::BTreeMap;

#[derive(Serialize, Deserialize)]
struct Distribution {
    mean: f64,
    sd: f64,
    p10: f64,
    p50: f64,
    p90: f64,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Expectation {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    config: Option<TrainerConfig>,
    #[serde(default)]
    stats: Value,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    coaching_samples: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    coaching_offset: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    press_clock: Option<Vec<String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) replay: Option<bool>,
    iterations: u32,
    seed: u32,
    dps: Distribution,
    per_fight: TallySummary,
}

fn quantile(sorted: &[f64], fraction: f64) -> f64 {
    let index = (sorted.len() - 1) as f64 * fraction;
    let lo = sorted[index.floor() as usize];
    lo + (sorted[index.ceil() as usize] - lo) * index.fract()
}

fn distribution(samples: &mut [f64], mean: f64, sd: f64) -> Distribution {
    samples.sort_unstable_by(f64::total_cmp);
    Distribution {
        mean,
        sd,
        p10: quantile(samples, 0.1),
        p50: quantile(samples, 0.5),
        p90: quantile(samples, 0.9),
    }
}

fn scripted_distribution(
    config: &TrainerConfig,
    player: &Player,
    iterations: u32,
    seed: u32,
) -> Result<(Distribution, TallySummary), String> {
    let mut tally = crate::sim::Tally::new(player);
    let mut samples = Vec::new();
    let mut wishes = 0.;
    let mut intercept = [0.; 3];
    let mut damage = 0.;
    for i in 0..iterations {
        let script = LiveSession::new(
            config.clone(),
            u64::from(seed) + u64::from(i),
            Mode::Autopilot,
        )?
        .run_script()?;
        samples.push(script.damage / script.tally.seconds);
        damage += script.damage;
        wishes += f64::from(script.death_wishes);
        for (sum, value) in intercept.iter_mut().zip(script.intercept) {
            *sum += value;
        }
        tally.merge(&script.tally);
    }
    let n = f64::from(iterations);
    let mean = samples.iter().sum::<f64>() / n;
    let sd = (samples.iter().map(|v| (v - mean).powi(2)).sum::<f64>() / n).sqrt();
    let mut per_fight = TallySummary::from_tally(player, &tally, iterations);
    per_fight.damage = damage / n;
    per_fight.dps = mean;
    per_fight.utility.push(NamedCount {
        name: "Death Wish".into(),
        count: wishes / n,
        damage: None,
    });
    if intercept[1] > 0.0 {
        per_fight.sources.push(crate::live::SourceLine {
            source: "intercept".into(),
            label: "Intercept".into(),
            damage: intercept[0] / n,
            count: intercept[1] / n,
            crits: intercept[2] / n,
        });
    }
    Ok((distribution(&mut samples, mean, sd), per_fight))
}

pub fn expectation(
    config: &TrainerConfig,
    iterations: u32,
    seed: u32,
) -> Result<Expectation, String> {
    if iterations == 0 {
        return Err("iterations must be positive".into());
    }
    let (player, enc) = config.build()?;
    let passive = config.encounter.events.iter().all(|event| match event {
        crate::live::encounter::EncounterEvent::Marker { .. } => true,
    });
    let (dps, per_fight) = if config.session.starting_distance.is_none() && passive {
        let (out, mut samples) =
            crate::run::simulate_distribution(&player, &enc, iterations.into(), seed.into());
        let mut summary = TallySummary::from_tally(&player, &out.tally, iterations);
        let measured = iterations.min(32);
        let mut wishes = 0.;
        for i in 0..measured {
            let session = LiveSession::new(
                config.clone(),
                u64::from(seed) + u64::from(i),
                Mode::Autopilot,
            )?;
            wishes += f64::from(session.run_script()?.death_wishes);
        }
        summary.utility.push(NamedCount {
            name: "Death Wish".into(),
            count: wishes / f64::from(measured),
            damage: None,
        });
        (
            distribution(
                &mut samples,
                out.dps,
                out.stderr * f64::from(iterations).sqrt(),
            ),
            summary,
        )
    } else {
        scripted_distribution(config, &player, iterations, seed)?
    };
    let s = &player.stats;
    Ok(Expectation {
        config: Some(config.clone()),
        coaching_samples: None,
        coaching_offset: None,
        press_clock: None,
        replay: None,
        stats: json!({
            "attackPower": s.attack_power(), "crit": s.crit_pct() + 3.0, "hit": s.hit_pct(),
            "haste": (s.haste() - 1.0) * 100.0, "expertise": s.expertise_pct(),
            "strength": s.strength(), "agility": s.agility(), "stamina": s.get(Add::Sta),
            "armorPenetration": s.get(Add::Arpen), "physicalDamage": s.get(Add::PhysDmg),
            "mainHandHit": s.hit_pct() + s.get(Add::MhHitPct),
            "offHandHit": s.hit_pct() + s.get(Add::OhHitPct),
            "mainHandCrit": s.crit_pct() + 3.0 + s.get(Add::MhCritPct),
            "offHandCrit": s.crit_pct() + 3.0 + s.get(Add::OhCritPct),
            "hitRating": s.get(Add::HitRating), "critRating": s.get(Add::CritRating),
            "hasteRating": s.get(Add::HasteRating), "expertiseRating": s.get(Add::ExpertiseRating)
        }),
        iterations,
        seed,
        dps,
        per_fight,
    })
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Finding {
    id: String,
    severity: &'static str,
    title: String,
    detail: String,
    dps_gap: Option<f64>,
    evidence: Value,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    spans: Vec<Moment>,
}

fn info(id: &str, title: &str, detail: String, evidence: Value) -> Finding {
    Finding {
        id: id.into(),
        severity: "info",
        title: title.into(),
        detail,
        dps_gap: None,
        spans: vec![],
        evidence,
    }
}

fn utility(t: &TallySummary, name: &str) -> f64 {
    t.utility
        .iter()
        .chain(&t.uses)
        .find(|u| u.name == name)
        .map_or(0.0, |u| u.count)
}

fn count(t: &TallySummary, id: &str) -> f64 {
    t.sources
        .iter()
        .find(|s| s.source == id)
        .map_or(0.0, |s| s.count)
}

fn casts(t: &TallySummary, c: &CommandInfo) -> f64 {
    match c.id.as_str() {
        "whirlwind" => count(t, "whirlwind_mh"),
        "heroic_strike" | "execute" | "bloodthirst" | "overpower" | "hamstring" => count(t, &c.id),
        _ => utility(t, &c.name),
    }
}

fn timing(c: &CommandInfo, r: &SessionReport, p: &Player) -> Option<String> {
    if c.name == "Diamond Flask" {
        return None;
    }
    let o = &p.opts;
    let cd = c.cooldown;
    let rule = match c.id.as_str() {
        "execute" => format!("Below {}% health, press Execute every free global cooldown at ≥{} rage unless Overpower takes priority.",
            (r.config.encounter.execute_fraction * 10_000.0).round() / 100.0, c.rage_cost?),
        "whirlwind" => format!("In Berserker Stance, use Whirlwind every {cd} s before Bloodthirst when Execute is unavailable."),
        "bloodthirst" => format!("Press Bloodthirst every {cd} s when Execute and Whirlwind are unavailable. Save {} rage for it.", c.rage_cost?),
        "overpower" if o.use_overpower => format!("After a dodge at ≤{} rage, switch to Battle Stance, hit Overpower within 5 s, then switch back.", o.overpower_rage_limit),
        "heroic_strike" => format!("Before Execute, queue Heroic Strike for the next swing at ≥{} rage after Whirlwind and Bloodthirst.", o.heroic_strike_threshold),
        "rend" if o.use_rend => format!("Before Execute, switch to Battle Stance at ≤{} rage for Rend only when the bleed is down. Switch back after.", o.rend_rage_limit),
        "hamstring" if o.use_hamstring && p.has_windfury => "Before Execute, fill gaps between Whirlwind and Bloodthirst with Hamstring for a chance at Windfury.".into(),
        "sunder_armor" if o.sunder_help => "Use Sunder Armor first while the target has fewer than five stacks.".into(),
        "reckless_swings" => format!("Use Reckless Swings every {cd} s in a free global after attacks, before the next four swings."),
        "bloodrage" => format!("Use Bloodrage every {cd} s below 90 rage with over 60 s left, then to fund Execute or in the final 2 s."),
        "berserker_rage" => format!("Use Berserker Rage every {cd} s in Berserker Stance when Whirlwind and Bloodthirst are both a full global away."),
        "death_wish" => format!("Save {} rage for Death Wish. Time the last use for the final {} s of the fight.", c.rage_cost?, p.buffs[p.builtin.death_wish].duration),
        _ if c.kind == "cooldown" => {
            let u = p.on_use.iter().find(|u| u.name == c.name)?;
            format!("Use {} off the global cooldown. Time the last use for the final {} s.", c.name, u.duration)
        }
        _ => return None,
    };
    Some(rule)
}

fn diagnostics(rows: &mut Vec<Finding>, r: &SessionReport, p: &Player, commands: &[CommandInfo]) {
    for c in commands {
        let duration = if c.id == "death_wish" {
            p.buffs[p.builtin.death_wish].duration
        } else if c.kind == "cooldown" && c.id.starts_with("use_") {
            let Some(u) = p.on_use.iter().find(|u| u.name == c.name) else {
                continue;
            };
            u.duration
        } else {
            continue;
        };
        let last = if let Some(trace) = &r.timeline {
            trace
                .lanes
                .iter()
                .find(|l| l.command == c.id)
                .and_then(|l| l.casts.last().copied())
        } else {
            r.presses
                .iter()
                .rev()
                .find(|q| q.command == c.id && q.outcome == PressOutcome::Cast)
                .map(|q| q.t)
        };
        let Some(last) = last else { continue };
        let left = r.tally.seconds - last;
        if left > duration
            && left <= c.cooldown + duration / 2.0
            && let Some(rule) = timing(c, r, p)
        {
            let id = if c.id == "death_wish" {
                "timing.death_wish"
            } else {
                "timing.racial"
            };
            rows.push(info(
                id,
                &format!("{} timing", c.name),
                format!("{} went off at {:.1} s. {rule}", c.name, last),
                json!({"ability":c.name,"lastUse":last,"targetTime": r.tally.seconds-duration}),
            ));
        } else if c.id == "death_wish" {
            rows.push(info(
                "timing.death_wish",
                "Death Wish timing",
                format!("Death Wish cast at {last:.2} s with {left:.2} s of the fight left."),
                json!({"ability":c.name,"lastUse":last,"coveredSeconds":left.min(duration)}),
            ));
        }
    }
    if !rows.iter().any(|f| f.id == "idle") {
        rows.push(info(
            "idle",
            "Global cooldown idle time",
            format!(
                "{:.1} s free, including {:.1} s with an ability advised.",
                r.gcd_idle_seconds, r.castable_idle_seconds
            ),
            json!({"seconds":r.gcd_idle_seconds,"castable":r.castable_idle_seconds}),
        ));
    }
    rows.extend(denials::grouped(r, commands));
    let name = |id: &str| {
        commands
            .iter()
            .find(|c| c.id == id)
            .map_or("Unknown ability", |c| c.name.as_str())
    };
    let mut mismatches = BTreeMap::new();
    let mut matched = 0;
    let mut total = 0;
    for d in &r.decisions {
        if r.timeline.is_none()
            && r.presses
                .iter()
                .any(|p| p.t == d.t && p.command == d.pressed && p.outcome == PressOutcome::Denied)
        {
            continue;
        }
        total += 1;
        if d.advised.as_ref() == Some(&d.pressed) {
            matched += 1;
        } else {
            *mismatches
                .entry((name(&d.pressed), d.advised.as_deref().map_or("Wait", name)))
                .or_insert(0u32) += 1;
        }
    }
    rows.push(info(
        "agreement",
        "Advisor agreement",
        format!("{matched} of {total} global cooldown casts matched the script."),
        json!({"matched":matched,"total":total}),
    ));
    let mut mismatches: Vec<_> = mismatches.into_iter().collect();
    mismatches.sort_by_key(|(_, count)| std::cmp::Reverse(*count));
    for (rank, ((pressed, advised), count)) in mismatches.into_iter().take(3).enumerate() {
        rows.push(info(
            &format!("mismatch.{}", rank + 1),
            "Different choices",
            format!("Cast {pressed} × {count}. Advisor suggested {advised}."),
            json!({"pressed":pressed,"advised":advised,"count":count}),
        ));
    }
}

pub fn findings(r: &SessionReport, expected: &Expectation) -> Result<Vec<Finding>, String> {
    if r.tally.seconds <= 0.0 || expected.per_fight.seconds <= 0.0 {
        return Err("report and expectation must both contain positive fight seconds".into());
    }
    if expected
        .config
        .as_ref()
        .is_some_and(|c| json!(c) != json!(r.config))
    {
        return Err("The session and script use different configurations. Recompute the expectation for this session.".into());
    }
    if expected.replay == Some(true) {
        return Ok(vec![info("replay", "Replay on trainer dice",
            "Only logged actions and times were supplied. Trainer damage, rage, dodges, denials and Execute timing are simulated. The log cannot establish death, movement or missed opportunities. No player costs are assigned.".into(),
            json!({"replay":1, "source":"Trainer dice"}))]);
    }
    let (player, _) = r.config.build_for(r.mode)?;
    let mut commands = commands(&player);
    commands.retain(|c| crate::character::learned(&player.talents, &c.id));
    let mut rows = if r.mode == Mode::Manual
        && let Some(trace) = r.timeline.as_ref().filter(|v| !v.samples.is_empty())
    {
        repairs::analyze(&mut Review::new(r, trace), expected, &player, &commands)?
    } else {
        Vec::new()
    };
    let wasted = r.tally.rage_wasted;
    rows.push(info(
        "trainer.rage",
        "Trainer rage",
        format!("Trainer rage lost at cap was {wasted:.1}."),
        json!({"rageSource":"Trainer session","wasted":wasted}),
    ));
    diagnostics(&mut rows, r, &player, &commands);
    Ok(rows)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::defaults;

    use forever::run::simulate;

    #[test]
    fn distribution_uses_batch_seeds_and_interpolated_quantiles() {
        let mut config = defaults("Orc").unwrap();
        config.session.starting_distance = None;
        let (player, enc) = config.build().unwrap();
        let expected = simulate(&player, &enc, 501, 7);
        let (batch, _) = forever::run::simulate_distribution(&player, &enc, 501, 7);
        assert_eq!(batch.dps, expected.dps);
        assert_eq!(batch.tally.seconds, expected.tally.seconds);
        let mut sum = 0.;
        let mut seconds = 0.;
        for seed in 7..508 {
            let mut fight = crate::sim::Sim::new(&player, seed);
            sum += fight.run(&enc);
            seconds += fight.tally.seconds;
        }
        let result = expectation(&config, 501, 7).unwrap();
        assert_eq!(result.dps.mean, expected.dps);
        assert_eq!(result.per_fight.seconds, expected.tally.seconds / 501.);
        let (live, tally) = scripted_distribution(&config, &player, 501, 7).unwrap();
        assert_eq!(live.mean, sum / 501.);
        assert_eq!(tally.seconds, seconds / 501.);
        assert_eq!(quantile(&[5.0, 15.0, 25.0, 35.0], 0.1), 8.0);
        assert_eq!(quantile(&[5.0, 15.0, 25.0, 35.0], 0.5), 20.0);
        assert_eq!(quantile(&[5.0, 15.0, 25.0, 35.0], 0.9), 32.0);
    }
}
