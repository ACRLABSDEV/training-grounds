use super::recording::Recording;
use super::*;
pub(super) const GCD: f64 = 1.5;

pub(super) struct Repair {
    pub finding: Finding,
    pub command: String,
}

impl Repair {
    pub(super) fn new(
        id: &str,
        title: &str,
        detail: String,
        command: &str,
        spans: Vec<Moment>,
        mut evidence: Value,
    ) -> Self {
        let idle: f64 = spans.iter().map(|s| s.idle_seconds).sum();
        evidence["idleSeconds"] = json!(idle);
        evidence["command"] = json!(command);
        evidence["rageSource"] = json!("Trainer session");
        if evidence.get("priority").is_none() {
            evidence["priority"] = json!(100);
        }
        if evidence.get("cost").is_none() {
            evidence["cost"] = json!(spans[0].cost);
        }
        let mut finding = info(id, title, detail, evidence);
        finding.spans = spans;
        if let Some((p, t)) = finding
            .spans
            .iter()
            .find_map(|s| s.refused.as_ref().zip(s.first_ready))
        {
            finding
                .detail
                .push_str(&format!(" Refused at {:.1} s. Retry at {t:.1} s.", p.t));
            finding.evidence["refusedAt"] = json!(p.t);
        }
        Self {
            finding,
            command: command.into(),
        }
    }
}

fn detect(
    review: &Review,
    e: &Expectation,
    p: &Player,
    commands: &[CommandInfo],
    credited: &TallySummary,
) -> Vec<Repair> {
    let r = review.r;
    let end = r.tally.seconds;
    let exec = review.trace.execute_at.min(end);
    let reaction = p.opts.reaction.max(0.1);
    let mut out = vec![];
    for (i, w) in review.gaps.iter().enumerate() {
        let mut span = review.silence(w);
        let duration = w.end - w.start;
        let until = if w.end == end {
            "the end".to_string()
        } else {
            format!("{:.1} s", w.end)
        };
        let first = review
            .trace
            .lanes
            .iter()
            .flat_map(|l| {
                l.advised
                    .iter()
                    .filter(move |a| a.start < w.end && a.end > w.start)
                    .map(move |a| (a.start.max(w.start), &l.name))
            })
            .min_by(|a, b| a.0.total_cmp(&b.0));
        let mut evidence = json!({"seconds":duration,"wasted":span.cap_loss,"trainerDamage":review.sample(w.end,false).damage-review.sample(w.start,true).damage});
        let next = if let Some((t, name)) = first {
            evidence["firstMove"] = json!(name);
            evidence["priority"] = json!(if duration >= 6.0 { 140 } else { 80 });
            span.ask = name.clone();
            span.asked_at = t;
            span.first_ready = Some(t);
            span.ready_rage = Some(review.sample(t, true).rage);
            format!("Resume with {name} at {t:.1} s and follow the advisor.")
        } else {
            evidence["unpriced"] = json!("No advised global could be established.");
            "Resume the rotation when possible.".into()
        };
        out.push(Repair::new(
            &format!("no_input.{}", i + 1),
            &format!("No input from {:.1} s to {until}", w.start),
            format!("{next} Check for forced downtime during this {duration:.1} s break."),
            "pause",
            vec![span],
            evidence,
        ));
    }
    for c in commands {
        let Some(rule) = timing(c, r, p) else {
            continue;
        };
        let Some(lane) = review.lane(&c.id) else {
            continue;
        };
        let actual = casts(credited, c).max(lane.casts.len() as f64);
        if actual > 0. && (c.id == "death_wish" || c.id.starts_with("use_")) {
            continue;
        }
        let target = casts(&e.per_fight, c);
        let (from, to) = match c.id.as_str() {
            "execute" => (exec, end),
            "death_wish" if target <= 1.0 => ((end - 30.0).max(0.0), end),
            "heroic_strike" | "bloodthirst" | "whirlwind" | "hamstring" | "rend" => (0., exec),
            _ if c.id.starts_with("use_") => {
                let Some(u) = p.on_use.iter().find(|u| u.name == c.name) else {
                    continue;
                };
                ((end - u.duration).max(0.), end)
            }
            _ => (0., end),
        };
        let mut advised_at = None;
        let mut spans = if c.id == "death_wish"
            && let Some((span, advised)) = recorded::cooldown(review, lane, from, to)
        {
            advised_at = Some(advised);
            vec![span]
        } else {
            review.spans(c, from, to)
        };
        if c.id == "heroic_strike" {
            for m in &mut spans {
                if let Some(t) = std::iter::once(m.start)
                    .chain(
                        review
                            .trace
                            .samples
                            .iter()
                            .filter(|s| s.t > m.start && s.t < m.end)
                            .map(|s| s.t),
                    )
                    .find(|t| review.sample(*t, true).rage >= p.opts.heroic_strike_threshold)
                {
                    m.asked_at = t;
                    m.ready_rage = Some(review.sample(t, true).rage);
                    m.first_ready = Some(t);
                    m.cost = format!("{:.1} rage lost at cap", m.cap_loss);
                    m.answer = "No Heroic Strike queue while rage capped".into();
                    m.answered_at = None;
                }
            }
        }
        spans.retain(|m| {
            if m.refused.is_some() {
                return true;
            }
            let skipped = r.decisions.iter().any(|d| {
                d.t >= m.start
                    && d.t < m.end
                    && d.advised.as_deref() == Some(&c.id)
                    && d.pressed != c.id
            });
            let committed = review.lane("battle_stance").is_some_and(|l| {
                l.casts.iter().any(|t| {
                    let leave = review
                        .lane("berserker_stance")
                        .and_then(|l| l.casts.iter().find(|b| *b > t))
                        .copied()
                        .unwrap_or(end);
                    *t < m.end
                        && leave >= m.start
                        && m.first_ready
                            .is_some_and(|a| a + reaction >= *t && a <= leave)
                        && (review
                            .lane("overpower")
                            .is_some_and(|l| l.casts.iter().any(|x| x >= t && *x <= leave))
                            || leave == end)
                })
            });
            if committed && matches!(c.id.as_str(), "execute" | "bloodthirst" | "rend") {
                return false;
            }
            match c.id.as_str() {
                "execute" => {
                    skipped
                        || m.ready_seconds >= reaction
                            && (m.idle_seconds >= reaction || m.ready_seconds >= GCD - reaction)
                }
                "heroic_strike" => {
                    m.cap_loss > 0.
                        && m.ready_seconds >= reaction
                        && m.ready_rage
                            .is_some_and(|rage| rage >= p.opts.heroic_strike_threshold)
                        && m.end - m.asked_at >= reaction
                }
                "bloodrage" => {
                    actual == 0.
                        && target > 0.
                        && m.ready_seconds >= GCD
                        && m.rage < 90.
                        && (m.end > end - 2. || end - m.start > 60.)
                }
                "overpower" => m.idle_seconds >= reaction || skipped,
                "death_wish" => {
                    skipped
                        || m.ready_seconds >= reaction
                            && (lane.casts.is_empty() || m.idle_seconds >= GCD)
                }
                _ if c.id.starts_with("use_") => {
                    target > 0. && actual == 0. && m.ready_seconds >= reaction
                }
                "reckless_swings" | "hamstring" | "rend" | "sunder_armor" | "berserker_rage" => {
                    m.idle_seconds >= GCD - reaction || skipped
                }
                _ => m.idle_seconds >= reaction || skipped,
            }
        });
        choices::narrow(review, c, &mut spans);
        if spans.is_empty() {
            continue;
        }
        let id = match c.id.as_str() {
            "overpower" => "overpower".into(),
            "heroic_strike" => "rage".into(),
            _ => format!("cast.{}", c.id),
        };
        let mut evidence = json!({"ability":c.name,"yourCasts":actual,"expectedCasts":target,"rule":rule,"windows":spans.len()});
        if let Some(t) = advised_at {
            evidence["advisedAt"] = json!(t);
        }
        if c.id == "heroic_strike" {
            evidence["wasted"] = json!(r.tally.rage_wasted);
            evidence["queued"] = json!(utility(&r.tally, "Heroic Strike queues"));
            evidence["strikes"] = json!(actual);
        }
        if c.id == "overpower" {
            evidence["opened"] = json!(r.overpower_windows.opened);
            evidence["used"] = json!(r.overpower_windows.used);
            evidence["unusedDodges"] = json!(
                r.overpower_windows
                    .opened
                    .saturating_sub(r.overpower_windows.used)
            );
        }
        let priority = c.id == "whirlwind"
            && spans.iter().all(|m| {
                m.end - m.asked_at <= 2. * GCD + reaction
                    && r.decisions.iter().any(|d| {
                        d.t >= m.start
                            && d.t <= m.end
                            && d.pressed == "bloodthirst"
                            && d.advised.as_deref() == Some("whirlwind")
                    })
            });
        let title = if priority {
            "Whirlwind before Bloodthirst".into()
        } else if c.id == "heroic_strike" {
            "Heroic Strike · rage at cap".into()
        } else {
            format!(
                "{} · {actual:.0} {}",
                c.name,
                if actual == 1. { "cast" } else { "casts" }
            )
        };
        let command = if priority { "priority" } else { &c.id };
        if matches!(
            c.id.as_str(),
            "execute" | "death_wish" | "whirlwind" | "heroic_strike"
        ) && actual == 0.
        {
            evidence["priority"] = json!(125);
        }
        out.push(Repair::new(&id, &title, rule, command, spans, evidence));
    }
    let mut swaps = review.swaps(false);
    if !swaps.is_empty() {
        for m in &mut swaps {
            m.ask = "Wait for Overpower or Rend before switching".into();
            m.asked_at = m.start;
            m.answer = "Entered Battle Stance without either follow-up".into();
            m.answered_at = Some(m.start);
            m.cost = format!("{:.1} rage lost on stance changes", m.swap_loss);
        }
        out.push(Repair::new(
            "stance.rage",
            "Battle Stance · no follow-up",
            "Stay in Berserker Stance until you can use Overpower or Rend.".into(),
            "omit",
            swaps,
            json!({"ability":"Battle Stance","keyAbility":"Berserker Stance", "rageLost":r.stance_changes.rage_lost, "unpriced":"The observed rage loss has no fixed damage value."}),
        ));
    }
    out
}

fn starvation(
    review: &Review,
    p: &Player,
    commands: &[CommandInfo],
    tape: &Recording,
    queues: &[(usize, f64)],
) -> Result<Option<Repair>, String> {
    let r = review.r;
    let threshold = p.opts.heroic_strike_threshold;
    let mut lost = Vec::new();
    let mut low = Vec::new();
    for &(i, rage) in queues {
        let key = &r.presses[i];
        if key.t >= review.trace.execute_at {
            continue;
        }
        let Some(active) = review
            .active
            .iter()
            .find(|w| key.t >= w.start && key.t < w.end)
        else {
            continue;
        };
        let both_delayed = ["whirlwind", "bloodthirst"].iter().all(|id| {
            let Some(c) = commands.iter().find(|c| c.id == *id) else {
                return true;
            };
            review
                .lane(id)
                .and_then(|l| l.casts.iter().rev().find(|&&t| t <= key.t))
                .is_some_and(|&t| t + c.cooldown >= key.t + GCD)
        });
        if rage >= threshold || both_delayed && rage > p.opts.heroic_strike_delay_threshold {
            continue;
        }
        low.push((key.t, rage));
        let horizon = r.presses[i + 1..]
            .iter()
            .find(|v| matches!(v.command.as_str(), "heroic_strike" | "cleave"))
            .map_or(review.trace.execute_at, |v| v.t)
            .min(key.t + 8.0)
            .min(review.trace.execute_at);
        let horizon = horizon.min(active.end);
        if horizon - key.t < p.opts.reaction {
            continue;
        }
        let alt = tape.play(Some(i), horizon)?.report;
        let Some(trace) = alt.timeline else { continue };
        let opening = trace
            .lanes
            .iter()
            .filter(|l| matches!(l.command.as_str(), "whirlwind" | "bloodthirst"))
            .flat_map(|l| l.advised.iter().map(move |w| (l, w)))
            .filter(|(l, w)| {
                let cost = commands
                    .iter()
                    .find(|c| c.id == l.command)
                    .and_then(|c| c.rage_cost)
                    .unwrap_or_default();
                w.start >= key.t
                    && w.end - w.start >= p.opts.reaction.max(0.1)
                    && review.sample(w.start, true).rage < cost
                    && review.lane(&l.command).is_some_and(|orig| {
                        !orig
                            .casts
                            .iter()
                            .any(|&t| t >= key.t && t <= w.start + p.opts.reaction)
                            && !orig
                                .ready
                                .iter()
                                .any(|u| u.start <= w.start && key.t < u.end)
                    })
            })
            .min_by(|(_, a), (_, b)| a.start.total_cmp(&b.start));
        if let Some((lane, w)) = opening {
            let Some(hs) = review.lane("heroic_strike") else {
                continue;
            };
            let mut m = review.measure(key.t, w.end, Some(hs));
            m.ready = lane.name.clone();
            m.first_ready = Some(w.start);
            m.ready_rage = trace
                .samples
                .iter()
                .rev()
                .find(|sample| sample.t <= w.start)
                .map(|sample| sample.rage);
            m.rage = rage;
            m.ready_seconds = w.end - w.start;
            m.ask = format!("Save rage for {}", lane.name);
            m.asked_at = key.t;
            m.answer = format!("Queued Heroic Strike at {rage:.1} rage");
            m.answered_at = Some(key.t);
            m.cost = format!(
                "Without this queue, {} was advised at {:.2} s on the recorded seed",
                lane.name, w.start
            );
            lost.push(m);
        }
    }
    if lost.is_empty() {
        let Some(&(first, rage)) = low.first() else {
            return Ok(None);
        };
        let count = low.len();
        let title = format!("Heroic Strike · {count} below {threshold} rage");
        let detail = format!(
            "First queued at {first:.2} s with {rage:.1} rage. The script normally waits for {threshold}. No earlier Whirlwind or Bloodthirst was established by skipping one queue."
        );
        return Ok(Some(Repair {
            command: "heroic_strike".into(),
            finding: info(
                "heroic.threshold",
                &title,
                detail,
                json!({"ability":"Heroic Strike","command":"heroic_strike","threshold":threshold,"count":count,
                    "firstAt":first,"rage":rage,"unpriced":"An early queue alone establishes no damage loss."}),
            ),
        }));
    }
    lost.sort_by(|a, b| b.ready_seconds.total_cmp(&a.ready_seconds));
    let count = lost.len();
    let lowest = low
        .iter()
        .map(|(_, rage)| *rage)
        .fold(f64::INFINITY, f64::min);
    let repair = Repair::new(
        "starved",
        "Heroic Strike · short on rage",
        format!(
            "Wait for {threshold} rage. Skipping each marked queue separately opened an earlier Whirlwind or Bloodthirst on this seed."
        ),
        "starved",
        lost,
        json!({"ability":"Heroic Strike","threshold":threshold,"starved":count,"lowest":lowest,"priority":130}),
    );
    Ok(Some(repair))
}

pub(super) fn analyze(
    review: &mut Review,
    e: &Expectation,
    p: &Player,
    commands: &[CommandInfo],
) -> Result<Vec<Finding>, String> {
    let r = review.r;
    let tape = Recording::new(r, e);
    let check = tape.reproduce()?;
    let prepared = obligations::preparation(review, check.as_ref().map(|play| &play.report));
    let mut plans = obligations::movement(review);
    plans.extend(obligations::opener(review, p, prepared));
    plans.extend(obligations::stance(review));
    plans.extend(detect(review, e, p, commands, &prepared.tally));
    if let Some(played) = &check
        && !played.queues.is_empty()
        && let Some(hs) = starvation(review, p, commands, &tape, &played.queues)?
    {
        plans.push(hs);
    }
    if check.is_some() {
        recorded::measure(review, &tape, commands, &mut plans)?;
    }
    choices::explain(review, &mut plans);
    trials::measure(
        plans,
        review,
        e,
        commands,
        check.map(|p| p.report.tally.dps),
    )
}

#[cfg(test)]
mod tests {
    use super::trials::Stats;
    use super::*;
    use crate::config::defaults;

    fn setup() -> TrainerConfig {
        let mut cfg = defaults("Troll").unwrap();
        cfg.encounter.duration = 60.;
        cfg.encounter.variation = 0.;
        cfg.session.auto_prepull = true;
        cfg
    }

    fn estimate(cfg: &TrainerConfig) -> Expectation {
        let mut e = expectation(cfg, 64, 41).unwrap();
        e.coaching_samples = Some(24);
        e
    }

    fn session(cfg: &TrainerConfig) -> LiveSession {
        let mut s = LiveSession::new(cfg.clone(), 17, Mode::Manual).unwrap();
        s.start();
        s
    }

    fn paired(rows: &[Finding]) -> &Value {
        &rows.iter().find(|f| f.id == "paired").unwrap().evidence
    }

    fn close(a: f64, b: f64) {
        assert!((a - b).abs() < 1e-6, "{a} != {b}");
    }

    #[test]
    fn an_uninterrupted_silence_is_one_repair_even_above_the_mean() {
        let cfg = setup();
        let mut s = session(&cfg);
        s.advance(60.);
        let mut r = s.finish();
        let mut e = estimate(&cfg);
        let first = findings(&r, &e).unwrap();
        assert_eq!(first[0].id, "no_input.1");
        assert_eq!(first.iter().filter(|f| f.dps_gap.is_some()).count(), 1);
        let price = first[0].dps_gap.unwrap();
        assert!(price > 10.);
        close(price, first[0].evidence["effect"].as_f64().unwrap());
        assert_eq!(first[0].evidence["changed"], 24);
        close(
            r.tally.dps,
            paired(&first)["reproducedDps"].as_f64().unwrap(),
        );
        close(first[0].spans[0].cap_loss, r.tally.rage_wasted);
        r.tally.dps = e.dps.mean + 200.;
        e.dps.p10 = 5.;
        let high = findings(&r, &e).unwrap();
        close(high[0].dps_gap.unwrap(), price);
        assert_eq!(paired(&high), paired(&first));
        assert!(paired(&high).get("roll").is_none());
        assert!(first[0].evidence["standardError"].as_f64().unwrap() > 0.);
    }

    #[test]
    fn replay_carries_prep_into_intercept_and_never_charges_the_wait() {
        let mut cfg = setup();
        cfg.session.auto_prepull = false;
        let mut s = LiveSession::new(cfg.clone(), 7, Mode::Manual).unwrap();
        s.advance(77.);
        s.press("bloodrage");
        s.advance(0.4);
        s.press("intercept");
        s.advance(3.);
        s.press("bloodthirst");
        s.advance(57.);
        let r = s.finish();
        let tr = r.timeline.as_ref().unwrap();
        close(tr.pull_at.unwrap(), 77.4);
        assert_eq!(tr.prep_presses[0].command, "bloodrage");
        close(tr.prep_presses[0].t, 77.);
        assert_eq!(r.presses[0].command, "intercept");
        close(r.presses[0].t, 0.);
        close(r.tally.seconds, 60.);
        let e = estimate(&cfg);
        let again = Recording::new(&r, &e)
            .reproduce()
            .unwrap()
            .unwrap()
            .report
            .tally;
        close(r.tally.damage, again.damage);
        close(r.tally.rage_gained, again.rage_gained);
        assert!(
            findings(&r, &e)
                .unwrap()
                .iter()
                .flat_map(|f| &f.spans)
                .all(|m| m.start >= 0. && m.end <= 60.)
        );
    }

    #[test]
    fn walking_arrival_and_scripted_preparation_use_the_fight_clock() {
        for auto in [true, false] {
            let mut cfg = setup();
            cfg.session.auto_prepull = auto;
            let mut s = LiveSession::new(cfg.clone(), 81, Mode::Manual).unwrap();
            s.advance(0.);
            if !auto {
                s.advance(31.);
                s.press("walk");
            }
            s.advance(5.);
            s.press("whirlwind");
            s.advance(61.);
            let r = s.finish();
            assert!(r.timeline.as_ref().unwrap().pull_at.is_some());
            let again = Recording::new(&r, &estimate(&cfg))
                .reproduce()
                .unwrap()
                .unwrap()
                .report
                .tally;
            close(r.tally.damage, again.damage);
            close(r.tally.rage_gained, again.rage_gained);
        }
    }

    #[test]
    fn late_execute_is_priced_from_free_slots_and_an_early_refusal_can_be_moved() {
        let cfg = setup();
        let mut s = session(&cfg);
        for i in 1..60 {
            s.advance(1.);
            if i == 31 {
                s.press("death_wish");
            } else if i == 47 {
                s.press("execute");
            } else if i < 46 {
                s.press("bloodthirst");
            } else {
                s.press("not_modeled");
            }
        }
        s.advance(1.);
        let r = s.finish();
        let e = estimate(&cfg);
        let rows = findings(&r, &e).unwrap();
        let exec = rows.iter().find(|f| f.id == "cast.execute").unwrap();
        assert!(exec.spans.iter().all(|m| m.start >= 48.));
        assert_eq!(exec.evidence["refusedAt"], 47.);
        assert!(exec.dps_gap.unwrap() > 0.);
        assert!(exec.evidence["standardError"].as_f64().unwrap() > 0.);
        let all = paired(&rows);
        assert_eq!(all["method"], "adaptive");
        assert_eq!(all["samples"], 24);
        assert!(
            ["mean", "roll", "joint", "sum", "interaction", "remaining"]
                .iter()
                .all(|key| all.get(key).is_none())
        );
        assert!(exec.evidence["extraCasts"].as_f64().unwrap() > 1.);
        assert!(exec.evidence["trial"].as_str().unwrap().contains("Execute"));
    }

    #[test]
    fn good_execute_cadence_has_no_finding_even_with_an_impossible_count_target() {
        let cfg = setup();
        let mut s = session(&cfg);
        for _ in 0..1200 {
            if s.ready_now("execute") {
                s.press("execute");
            }
            s.advance(0.05);
        }
        let r = s.finish();
        assert!(r.presses.iter().any(|p| p.command == "execute"));
        let mut e = estimate(&cfg);
        e.per_fight
            .sources
            .iter_mut()
            .find(|v| v.source == "execute")
            .unwrap()
            .count = 100.;
        assert!(
            !findings(&r, &e)
                .unwrap()
                .iter()
                .any(|f| f.id == "cast.execute")
        );
    }

    #[test]
    fn stops_own_only_their_spans_and_include_short_breaks() {
        let cfg = setup();
        let mut s = session(&cfg);
        for i in 0..60 {
            if !(20..30).contains(&i) {
                s.press("bloodthirst");
            }
            s.advance(1.);
        }
        let r = s.finish();
        let rows = findings(&r, &estimate(&cfg)).unwrap();
        let stop = &rows.iter().find(|f| f.id == "no_input.1").unwrap().spans[0];
        close(stop.start, 19.);
        close(stop.end, 30.);
        assert!(
            rows.iter()
                .filter(|f| !f.id.starts_with("no_input."))
                .flat_map(|f| &f.spans)
                .all(|m| m.end <= stop.start || m.start >= stop.end)
        );
        for f in rows.iter().filter(|f| f.dps_gap.is_some()) {
            assert!(!f.spans.is_empty());
            close(
                f.spans.iter().map(|v| v.idle_seconds).sum(),
                f.evidence["idleSeconds"].as_f64().unwrap(),
            );
        }
    }

    #[test]
    fn quick_analysis_is_untagged_for_price_and_replay_is_labeled() {
        let cfg = setup();
        let mut s = session(&cfg);
        s.advance(60.);
        let mut r = s.finish();
        let mut e = expectation(&cfg, 32, 4).unwrap();
        let quick = findings(&r, &e).unwrap();
        assert!(quick.iter().all(|f| f.dps_gap.is_none()));
        assert_eq!(quick[0].evidence["pending"], 1);
        e.coaching_samples = Some(12);
        e.replay = Some(true);
        let rows = findings(&r, &e).unwrap();
        assert!(rows.iter().all(|f| f.evidence["source"] == "Trainer dice"));
        assert!(rows.iter().any(|f| f.id == "replay"));
        r.timeline = None;
        assert!(
            findings(&r, &e)
                .unwrap()
                .iter()
                .all(|f| f.dps_gap.is_none())
        );
    }

    #[test]
    fn paired_standard_error_uses_the_sample_variance_of_differences() {
        let mut stat = Stats::default();
        for v in [2., 4., 6.] {
            stat.add(v);
        }
        close(stat.mean(), 4.);
        close(stat.error(), (4.0_f64 / 3.).sqrt());
    }
}
