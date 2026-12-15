use super::repairs::Repair;
use super::*;
use crate::live::{
    Interval,
    drills::{Drill, ScriptRun},
    encounter::{EncounterEvent, Trigger},
};
use crate::sim::Src;

#[derive(Default, Clone, Copy)]
pub(super) struct Stats {
    mean: f64,
    m2: f64,
    n: u32,
    changed: u32,
    extra: f64,
}

impl Stats {
    pub(super) fn add(&mut self, x: f64) {
        self.n += 1;
        self.changed += u32::from(x != 0.);
        let shift = x - self.mean;
        self.mean += shift / f64::from(self.n);
        self.m2 += shift * (x - self.mean);
    }
    pub(super) fn mean(&self) -> f64 {
        self.mean
    }
    pub(super) fn error(&self) -> f64 {
        let n = f64::from(self.n);
        (self.m2.max(0.) / (n * (n - 1.))).sqrt()
    }
}

enum Variation {
    Decision(Drill),
    Facing(Vec<Interval>),
    NoPrep,
    QueueAt(f64),
}

struct Trial {
    variation: Variation,
    source: Option<Src>,
    stats: Stats,
}

fn test_for(row: &mut Repair, review: &Review, commands: &[CommandInfo]) -> Option<Trial> {
    let f = &mut row.finding;
    let windows = f
        .spans
        .iter()
        .map(|s| Interval {
            start: if row.command == "battle" {
                s.start
            } else {
                s.asked_at
            },
            end: s.end,
        })
        .collect::<Vec<_>>();
    let full = Interval {
        start: 0.,
        end: review.r.tally.seconds,
    };
    let exec = review.trace.execute_at.min(full.end);
    let uninterrupted = review.active.len() == 1
        && review.active[0].end == full.end
        && (review.active[0].start == 0.
            || ["intercept", "charge"].iter().any(|id| {
                review.lane(id).is_some_and(|l| l.casts.contains(&0.))
                    && review
                        .trace
                        .out_of_range
                        .first()
                        .is_some_and(|w| w.start == 0. && w.end == review.active[0].start)
            }));
    let mut source = None;
    let (variation, description) = match row.command.as_str() {
        "face" => (Variation::Facing(windows), "Compare staying turned toward the target with turning away for the marked intervals. Both scripts stay in melee after the approach.".to_owned()),
        "pause" => {
            let w = &windows[0];
            (Variation::Decision(Drill::pause(w.clone())), format!("Pause scripted decisions from {:.2} to {:.2} s. Auto attacks continue.", w.start, w.end))
        }
        "battle" => (Variation::Decision(Drill::battle(windows)), "Hold Battle Stance for the marked intervals when stance changes are available.".to_owned()),
        "opener" if f.evidence["emptyPrep"] == 1 && review.r.config.rotation.starting_rage == 0. =>
            (Variation::NoPrep, "Walk into melee without the script’s preparation. Both runs start with zero rage and measure DPS from each pull.".to_owned()),
        "starved" => {
            let min = f.evidence["lowest"].as_f64()?.floor();
            (Variation::QueueAt(min), format!("Set the script’s Heroic Strike threshold to {min} rage before Execute, down from {}. The test uses the lowest observed queue rounded down.", review.r.config.rotation.heroic_strike_threshold))
        }
        "priority" => {
            source = Some(Src::WhirlwindMh);
            let repeat = f.spans.len() >= 2 && uninterrupted;
            let windows = if repeat { vec![Interval { start: 0., end: exec }] } else { windows };
            let during = if repeat { "before Execute" } else { "during the marked openings" };
            (Variation::Decision(Drill::bloodthirst_first(windows)), format!("Give Bloodthirst priority over Whirlwind when both are ready {during}."))
        }
        id => {
            let c = commands.iter().find(|c| c.id == id)?;
            source = match id {
                "whirlwind" => Some(Src::WhirlwindMh),
                "bloodthirst" => Some(Src::Bloodthirst),
                "heroic_strike" => Some(Src::HeroicStrike),
                "execute" => Some(Src::Execute),
                "overpower" => Some(Src::Overpower),
                "hamstring" => Some(Src::Hamstring),
                _ => None,
            };
            let absent = review.lane(id).is_some_and(|l| l.casts.is_empty());
            let skip_all = absent && (id == "death_wish" || uninterrupted && matches!(id, "heroic_strike" | "execute" | "whirlwind" | "bloodthirst" | "overpower"));
            let (intervals, when) = if skip_all {
                (vec![full], "for the whole fight")
            } else {
                (windows, "from each marked opening to its end")
            };
            (Variation::Decision(Drill::omit(c, intervals)), format!("Skip {} {when}. Keep choosing from the other available actions.", c.name))
        }
    };
    f.evidence["trial"] = json!(description);
    f.evidence["method"] = json!("adaptive");
    Some(Trial {
        variation,
        source,
        stats: Stats::default(),
    })
}

impl Trial {
    fn sample(
        &mut self,
        cfg: &TrainerConfig,
        seed: u64,
        control: &ScriptRun,
    ) -> Result<(), String> {
        let mut changed = cfg.clone();
        match self.variation {
            Variation::NoPrep => changed.rotation.prepull = false,
            Variation::QueueAt(value) => changed.rotation.heroic_strike_threshold = value,
            Variation::Decision(_) | Variation::Facing(_) => {}
        }
        let mut session = LiveSession::new(changed, seed, Mode::Autopilot)?;
        if let Variation::Decision(ref drill) = self.variation {
            session.set_drill(drill.clone())?;
        }
        let steady;
        let (control, variant) = if let Variation::Facing(ref windows) = self.variation {
            steady =
                LiveSession::new(cfg.clone(), seed, Mode::Autopilot)?.run_facing(windows, false)?;
            (&steady, session.run_facing(windows, true)?)
        } else {
            (control, session.run_script()?)
        };
        if control.tally.seconds != variant.tally.seconds {
            return Err("Paired scripts used different fight durations".into());
        }
        self.stats
            .add((control.damage - variant.damage) / control.tally.seconds);
        if let Some(source) = self.source {
            let k = source as usize;
            self.stats.extra += control.tally.count[k] - variant.tally.count[k];
        }
        Ok(())
    }

    fn publish(self, f: &mut Finding, worker_batch: bool) {
        let s = self.stats;
        f.evidence["samples"] = json!(s.n);
        f.evidence["changed"] = json!(s.changed);
        if !worker_batch && (s.changed == 0 || s.error() == 0.) {
            f.evidence["unpriced"] =
                json!("No variable difference in these script trials. The DPS cost is unresolved.");
            return;
        }
        f.evidence["effect"] = json!(s.mean());
        f.evidence["standardError"] = json!(s.error());
        if self.source.is_some() {
            f.evidence["extraCasts"] = json!(s.extra / f64::from(s.n));
        }
        if s.mean() > 2. * s.error() && s.error() > 0. {
            f.dps_gap = Some(s.mean());
            f.severity = if s.mean() >= 20. { "high" } else { "medium" };
        }
    }
}

pub(super) fn measure(
    mut plans: Vec<Repair>,
    review: &Review,
    e: &Expectation,
    commands: &[CommandInfo],
    reproduced: Option<f64>,
) -> Result<Vec<Finding>, String> {
    let r = review.r;
    let n = e.coaching_samples.unwrap_or(0).min(8192);
    let mut tests = Vec::new();
    for (index, row) in plans.iter_mut().enumerate() {
        if row.finding.evidence.get("unpriced").is_some()
            || row.finding.evidence["method"] == "recorded"
        {
            continue;
        }
        if let Some(trial) = test_for(row, review, commands) {
            if n < 2 {
                row.finding.evidence["pending"] = json!(1);
            } else {
                tests.push((index, trial));
            }
        } else {
            row.finding.evidence["unpriced"] =
                json!("There is no equivalent change to the script for this opening.");
        }
    }
    let mut cfg = r.config.clone();
    cfg.encounter.duration = r.tally.seconds;
    cfg.encounter.variation = 0.;
    cfg.encounter.events.retain(|event| !matches!(event, EncounterEvent::Marker { trigger: Trigger::Time { at }, .. } if *at > r.tally.seconds));
    let mut rows = plans.into_iter().map(|p| p.finding).collect::<Vec<_>>();
    let recorded = repeats::check(&mut rows, review, e)?;
    if !tests.is_empty() {
        let start = 0x524f5400 + u64::from(e.coaching_offset.unwrap_or(0));
        for seed in start..start + u64::from(n) {
            let control = LiveSession::new(cfg.clone(), seed, Mode::Autopilot)?.run_script()?;
            for (_, trial) in &mut tests {
                trial.sample(&cfg, seed, &control)?;
            }
        }
        for (index, trial) in tests {
            trial.publish(&mut rows[index], e.coaching_offset.is_some());
        }
        let mut evidence =
            json!({"samples":n, "method":"adaptive", "reproduced":u8::from(reproduced.is_some())});
        if let Some(dps) = reproduced {
            evidence["reproducedDps"] = json!(dps);
        }
        rows.push(info("paired", "Matched script trials",
            format!("{n} paired scripts per change. Each follows its own rage, dodges and cooldowns for {:.1} s. The results overlap and cannot be added.", r.tally.seconds),
            evidence));
    } else if recorded > 0 {
        rows.push(info("paired","Checks on new seeds", format!("{} pairs per recorded change, with your inputs held fixed.", n.min(64)), json!({"samples":n.min(64),"method":"recordedChecks","reproduced":1,"reproducedDps":reproduced})));
    }
    rows.sort_by(|a, b| {
        let priority = |f: &Finding| f.evidence["priority"].as_i64().unwrap_or_default();
        let measured = |f: &Finding| {
            if f.evidence["method"] == "recorded" {
                f.dps_gap.unwrap_or(-1.)
            } else {
                0.
            }
        };
        measured(b)
            .total_cmp(&measured(a))
            .then_with(|| priority(b).cmp(&priority(a)))
            .then_with(|| {
                b.dps_gap
                    .unwrap_or_default()
                    .total_cmp(&a.dps_gap.unwrap_or_default())
            })
    });
    Ok(rows)
}
