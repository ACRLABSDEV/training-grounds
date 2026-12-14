use super::*;
use crate::live::PressResult;
pub(super) const GCD: f64 = 1.5;
use std::collections::BTreeSet;

struct Repair {
    cooldown: f64,
    finding: Finding,
    command: String,
    omit: Vec<usize>,
}

impl Repair {
    fn new(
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
            omit: vec![],
            cooldown: 0.,
        }
    }
}

fn detect(review: &Review, e: &Expectation, p: &Player, commands: &[CommandInfo]) -> Vec<Repair> {
    let r = review.r;
    let end = r.tally.seconds;
    let exec = review.trace.execute_at.min(end);
    let reaction = p.opts.reaction.max(0.1);
    let mut out = vec![];
    for (i, w) in review.gaps.iter().enumerate() {
        let span = review.silence(w);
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
            format!("Resume with {name} at {t:.1} s and follow the advisor.")
        } else {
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
        let actual = casts(&r.tally, c);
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
        let mut spans = review.spans(c, from, to);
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
                    m.ready_seconds >= reaction
                        && (m.idle_seconds >= reaction
                            || m.ready_seconds >= GCD - reaction
                            || skipped)
                }
                "heroic_strike" => {
                    m.cap_loss > 0.
                        && m.ready_seconds >= reaction
                        && m.rage.max(m.ready_rage.unwrap_or_default())
                            >= p.opts.heroic_strike_threshold
                }
                "bloodrage" => actual < target && m.ready_seconds >= GCD && m.rage < 90.,
                "overpower" => m.idle_seconds >= reaction || skipped,
                "death_wish" => {
                    m.ready_seconds >= reaction
                        && (lane.casts.is_empty() || m.idle_seconds >= GCD || skipped)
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
        if spans.is_empty() {
            continue;
        }
        let id = match c.id.as_str() {
            "overpower" => "overpower".into(),
            "heroic_strike" => "rage".into(),
            _ => format!("cast.{}", c.id),
        };
        let mut evidence = json!({"ability":c.name,"yourCasts":actual,"expectedCasts":target,"rule":rule,"windows":spans.len()});
        if c.id == "heroic_strike" {
            evidence["wasted"] = json!(r.tally.rage_wasted);
            evidence["queued"] = json!(utility(&r.tally, "Heroic Strike queues"));
            evidence["strikes"] = json!(actual);
        }
        if c.id == "overpower" {
            evidence["opened"] = json!(r.overpower_windows.opened);
            evidence["used"] = json!(r.overpower_windows.used);
            evidence["missed"] = json!(
                r.overpower_windows
                    .opened
                    .saturating_sub(r.overpower_windows.used)
            );
        }
        let title = if c.id == "heroic_strike" {
            "Heroic Strike · rage at cap".into()
        } else {
            format!(
                "{} · {actual:.0} {}",
                c.name,
                if actual == 1. { "cast" } else { "casts" }
            )
        };
        let mut action = Repair::new(&id, &title, rule, &c.id, spans, evidence);
        action.cooldown = c.cooldown;
        for span in &action.finding.spans {
            if let Some(key) = &span.refused
                && let Some(i) = r
                    .presses
                    .iter()
                    .position(|p| p.command == c.id && p.t == key.t)
            {
                action.omit.push(i);
            }
        }
        out.push(action);
    }
    let swaps = review.swaps(false);
    if !swaps.is_empty() {
        let omit = r
            .presses
            .iter()
            .enumerate()
            .filter_map(|(i, p)| {
                (matches!(p.command.as_str(), "battle_stance" | "berserker_stance")
                    && swaps
                        .iter()
                        .any(|m| p.t >= m.start - 0.001 && p.t <= m.end + 0.001))
                .then_some(i)
            })
            .collect();
        let mut plan = Repair::new(
            "stance.rage",
            "Battle Stance · no follow-up",
            "Stay in Berserker Stance until you can use Overpower or Rend.".into(),
            "omit",
            swaps,
            json!({"ability":"Battle Stance","rageLost":r.stance_changes.rage_lost}),
        );
        plan.omit = omit;
        out.push(plan);
    }
    out
}

fn start(r: &SessionReport, seed: u64, fast: bool) -> Result<LiveSession, String> {
    let mut config = r.config.clone();
    if seed != r.seed || config.encounter.variation == 0. {
        config.encounter.duration = r.tally.seconds;
        config.encounter.variation = 0.;
    }
    let mut s = LiveSession::new(config, seed, Mode::Manual)?;
    if fast {
        s.skip_measurements();
    }
    if let Some(tr) = &r.timeline
        && let Some(pull) = tr.pull_at
    {
        let mut last = 0.;
        s.advance(0.);
        for action in &tr.prep_presses {
            s.advance(action.t - last);
            s.press(&action.command);
            s.advance(0.);
            last = action.t;
        }
        s.advance(pull - last);
    } else {
        s.start();
    }
    Ok(s)
}

fn starvation(
    review: &Review,
    p: &Player,
    commands: &[CommandInfo],
) -> Result<Option<Repair>, String> {
    let r = review.r;
    let threshold = p.opts.heroic_strike_threshold;
    let mut lost = Vec::new();
    let mut omit = vec![];
    let mut observed = start(r, r.seed, true)?;
    let mut prev = 0.;
    for (i, key) in r.presses.iter().enumerate() {
        observed.advance(key.t - prev);
        prev = key.t;
        let before = if key.command == "heroic_strike" && key.outcome == PressOutcome::Queued {
            Some(observed.snapshot().rage)
        } else {
            None
        };
        observed.press(&key.command);
        if key.command != "heroic_strike"
            || key.outcome != PressOutcome::Queued
            || key.t >= review.trace.execute_at
        {
            continue;
        }
        let Some(rage) = before else {
            continue;
        };
        let both_delayed = ["whirlwind", "bloodthirst"].iter().all(|id| {
            let cd = commands
                .iter()
                .find(|c| c.id == *id)
                .map_or(0., |c| c.cooldown);
            review
                .lane(id)
                .and_then(|l| l.casts.iter().rev().find(|&&t| t <= key.t))
                .is_some_and(|&t| t + cd >= key.t + GCD)
        });
        if rage >= threshold || both_delayed && rage > p.opts.heroic_strike_delay_threshold {
            continue;
        }
        let horizon = r.presses[i + 1..]
            .iter()
            .find(|v| matches!(v.command.as_str(), "heroic_strike" | "cleave"))
            .map_or(review.trace.execute_at, |v| v.t)
            .min(key.t + 8.0)
            .min(review.trace.execute_at);
        let horizon = review
            .gaps
            .iter()
            .filter(|w| w.start >= key.t)
            .map(|w| w.start)
            .fold(horizon, f64::min);
        if horizon - key.t < p.opts.reaction {
            continue;
        }
        let mut s = start(r, r.seed, false)?;
        let mut now = 0.;
        for (j, k) in r
            .presses
            .iter()
            .enumerate()
            .take_while(|(_, k)| k.t < horizon)
        {
            if i == j {
                continue;
            }
            s.advance(k.t - now);
            s.press(&k.command);
            now = k.t;
        }
        s.advance(horizon - now);
        let alt = s.finish();
        let Some(trace) = alt.timeline else { continue };
        let opening = trace
            .lanes
            .iter()
            .filter(|l| matches!(l.command.as_str(), "whirlwind" | "bloodthirst"))
            .flat_map(|l| l.advised.iter().map(move |w| (l, w)))
            .find(|(l, w)| {
                let cost = commands
                    .iter()
                    .find(|c| c.id == l.command)
                    .and_then(|c| c.rage_cost)
                    .unwrap_or_default();
                w.start >= key.t
                    && w.end - w.start >= p.opts.reaction
                    && review.sample(w.start, true).rage < cost
                    && review.lane(&l.command).is_some_and(|orig| {
                        !orig
                            .ready
                            .iter()
                            .any(|u| u.start <= w.start && w.start < u.end)
                    })
            });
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
            omit.push(i);
            lost.push(m);
        }
    }
    if lost.is_empty() {
        return Ok(None);
    }
    lost.sort_by(|a, b| b.ready_seconds.total_cmp(&a.ready_seconds));
    let mut repair = Repair::new(
        "starved",
        "Heroic Strike · short on rage",
        format!(
            "Wait for {threshold} rage. Skipping these queues opened an earlier Whirlwind or Bloodthirst on this roll."
        ),
        "omit",
        lost,
        json!({"ability":"Heroic Strike","threshold":threshold,"starved":omit.len()}),
    );
    repair.omit = omit;
    Ok(Some(repair))
}

enum Event<'a> {
    Original(&'a PressResult),
    Try(&'a str),
    Return,
}

struct Schedule<'a>(Vec<(f64, Event<'a>)>);

impl<'a> Schedule<'a> {
    fn build(
        r: &'a SessionReport,
        e: &Expectation,
        repairs: impl IntoIterator<Item = &'a Repair>,
    ) -> Self {
        let mut events = vec![];
        let mut omit = BTreeSet::new();
        for x in repairs {
            omit.extend(x.omit.iter().copied());
            let cmd = x.command.as_str();
            if cmd == "omit" {
                continue;
            }
            for m in &x.finding.spans {
                let mut at = if cmd == "pause" {
                    m.start + 0.001
                } else {
                    m.first_ready.unwrap_or(m.start)
                };
                let to = if matches!(cmd, "whirlwind" | "bloodthirst")
                    && r.presses
                        .iter()
                        .any(|p| p.command == cmd && (p.t - m.end).abs() < 0.001)
                {
                    let cd = x.cooldown;
                    (m.end - cd + r.config.session.queue_window_ms / 1000.).max(at + 0.001)
                } else {
                    m.end
                };
                while at < to - 1e-7 {
                    events.push((at, Event::Try(cmd)));
                    if matches!(cmd, "overpower" | "rend" | "pause") && at + 1.0 < r.tally.seconds {
                        events.push((at + 1.0, Event::Return));
                    }
                    at += 0.25;
                }
            }
        }
        for (i, p) in r.presses.iter().enumerate() {
            if !omit.contains(&i) {
                let when = e
                    .press_clock
                    .as_ref()
                    .and_then(|v| v.get(i))
                    .and_then(|s| s.parse::<f64>().ok())
                    .filter(|t| (t - p.t).abs() < 1e-9)
                    .unwrap_or(p.t);
                events.push((when, Event::Original(p)));
            }
        }
        events.sort_by(|a, b| a.0.total_cmp(&b.0));
        Self(events)
    }

    fn run(&self, r: &SessionReport, seed: u64) -> Result<TallySummary, String> {
        let mut s = start(r, seed, true)?;
        let mut last = 0.;
        let mut back = false;
        for (at, event) in &self.0 {
            s.advance(*at - last);
            last = *at;
            match event {
                Event::Original(p) => {
                    s.press(&p.command);
                }
                Event::Return => {
                    if back && s.ready_now("berserker_stance") {
                        s.press("berserker_stance");
                        back = false;
                    }
                }
                Event::Try(id) => {
                    let next;
                    let cmd = match *id {
                        "pause" => {
                            let Some(advice) = s.advise() else { continue };
                            next = advice;
                            next.as_str()
                        }
                        "heroic_strike" => {
                            if !s.ready_now(id)
                                || s.snapshot().rage < r.config.rotation.heroic_strike_threshold
                            {
                                continue;
                            }
                            *id
                        }
                        "bloodrage" => {
                            if !s.ready_now(id) || s.snapshot().rage >= 90. {
                                continue;
                            }
                            *id
                        }
                        name if name.starts_with("use_") => name,
                        name => {
                            if !matches!(name, "overpower" | "rend") && !s.ready_now(name) {
                                continue;
                            }
                            if s.advise().as_deref() != Some(name) {
                                continue;
                            }
                            name
                        }
                    };
                    if matches!(cmd, "overpower" | "rend")
                        && !s.ready_now(cmd)
                        && s.ready_now("battle_stance")
                    {
                        s.press("battle_stance");
                        back = true;
                    }
                    if s.ready_now(cmd) {
                        s.press(cmd);
                    }
                }
            }
        }
        s.advance(r.tally.seconds - last + 0.001);
        Ok(s.finish().tally)
    }
}

#[derive(Default, Clone, Copy)]
struct Stats {
    sum: f64,
    squares: f64,
    n: u32,
}
impl Stats {
    fn add(&mut self, x: f64) {
        self.n += 1;
        self.sum += x;
        self.squares += x * x;
    }
    fn mean(&self) -> f64 {
        self.sum / f64::from(self.n)
    }
    fn error(&self) -> f64 {
        let n = f64::from(self.n);
        ((self.squares - self.sum * self.mean()).max(0.) / (n * (n - 1.))).sqrt()
    }
}

pub(super) fn analyze(
    review: &Review,
    e: &Expectation,
    p: &Player,
    commands: &[CommandInfo],
) -> Result<Vec<Finding>, String> {
    let r = review.r;
    let mut plans = detect(review, e, p, commands);
    if r.presses.iter().any(|x| x.command == "heroic_strike")
        && let Some(hs) = starvation(review, p, commands)?
    {
        plans.push(hs);
    }
    let samples = e
        .coaching_samples
        .unwrap_or(if e.replay == Some(true) { 512 } else { 0 });
    if samples == 0 {
        for x in &mut plans {
            x.finding.evidence["pending"] = json!(1);
        }
        return Ok(plans.into_iter().map(|x| x.finding).collect());
    }
    let n = samples.clamp(2, 8192);
    let unchanged = Schedule::build(r, e, []);
    let check = unchanged.run(r, r.seed)?;
    let mut base = vec![];
    let mut counts = BTreeMap::<String, f64>::new();
    let mut by_source = BTreeMap::<String, f64>::new();
    let seed =
        |i: u32| 0x524f5400 + u64::from(e.coaching_offset.unwrap_or_default()) + u64::from(i);
    let mut average = Stats::default();
    for i in 0..n {
        let t = unchanged.run(r, seed(i))?;
        average.add(t.dps);
        base.push(t.dps);
        for src in t.sources {
            *counts.entry(src.source.clone()).or_default() += src.count / f64::from(n);
            *by_source.entry(src.source).or_default() +=
                src.damage / r.tally.seconds / f64::from(n);
        }
    }
    let paired = |schedule: Schedule, source: Option<&str>| -> Result<(Stats, f64), String> {
        let mut stats = Stats::default();
        let mut casts = 0.;
        for i in 0..n {
            let changed = schedule.run(r, seed(i))?;
            stats.add(changed.dps - base[i as usize]);
            if let Some(id) = source {
                casts += count(&changed, id) / f64::from(n);
            }
        }
        Ok((stats, casts))
    };
    let mut joint = Stats {
        n,
        ..Default::default()
    };
    for x in &mut plans {
        let source = match x.command.as_str() {
            "whirlwind" => Some("whirlwind_mh"),
            "bloodthirst" | "execute" | "overpower" | "hamstring" => Some(x.command.as_str()),
            _ => None,
        };
        let (delta, casts) = paired(Schedule::build(r, e, [&*x]), source)?;
        joint = delta;
        let f = &mut x.finding;
        if let Some(id) = source {
            f.evidence["extraCasts"] = json!(casts - counts.get(id).copied().unwrap_or_default());
        }
        f.evidence["effect"] = json!(delta.mean());
        f.evidence["standardError"] = json!(delta.error());
        f.evidence["samples"] = json!(n);
        if delta.mean() > 0. && (x.command != "pause" || delta.mean() >= 1.) {
            f.dps_gap = Some(delta.mean());
            f.severity = if delta.mean() >= 20. {
                "high"
            } else {
                "medium"
            };
        }
    }
    if plans.len() > 1 {
        joint = paired(Schedule::build(r, e, &plans), None)?.0;
    }
    plans.sort_by(|a, b| {
        b.finding.evidence["effect"]
            .as_f64()
            .unwrap()
            .total_cmp(&a.finding.evidence["effect"].as_f64().unwrap())
    });
    let total: f64 = plans
        .iter()
        .map(|x| x.finding.evidence["effect"].as_f64().unwrap())
        .sum();
    base.sort_by(f64::total_cmp);
    let source = |id: &str| {
        damage(&r.tally, id) / r.tally.seconds - by_source.get(id).copied().unwrap_or_default()
    };
    let mut rows: Vec<_> = plans.into_iter().map(|x| x.finding).collect();
    rows.push(info("paired","Same presses on different rolls",format!("{} paired fights per repair.",n),
      json!({"samples":n,"mean":average.mean(),"standardError":average.error(),"p10":quantile(&base,0.1),"p90":quantile(&base,0.9),"roll":r.tally.dps-average.mean(),"referenceGap":e.dps.mean-average.mean(),"sum":total,"joint":joint.mean(),"jointError":joint.error(),"interaction":joint.mean()-total,"remaining":e.dps.mean-average.mean()-joint.mean(),"mainHandRoll":source("mh_white"),"offHandRoll":source("oh_white"),"windfuryRoll":source("windfury"),"itemRoll":source("item_proc"),"reproducedDps":check.dps})));
    if e.coaching_offset.is_some() {
        rows.last_mut().unwrap().rolls = base;
    }
    Ok(rows)
}

#[cfg(test)]
mod tests {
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
        close(price, paired(&first)["joint"].as_f64().unwrap());
        close(
            r.tally.dps,
            paired(&first)["reproducedDps"].as_f64().unwrap(),
        );
        close(first[0].spans[0].cap_loss, r.tally.rage_wasted);
        r.tally.dps = e.dps.mean + 200.;
        e.dps.p10 = 5.;
        let high = findings(&r, &e).unwrap();
        close(high[0].dps_gap.unwrap(), price);
        assert!(paired(&high)["roll"].as_f64().unwrap() > 0.);
        assert!(paired(&first)["standardError"].as_f64().unwrap() > 0.);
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
        let again = Schedule::build(&r, &e, []).run(&r, r.seed).unwrap();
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
            let again = Schedule::build(&r, &estimate(&cfg), [])
                .run(&r, r.seed)
                .unwrap();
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
        let v = |id: &str| all[id].as_f64().unwrap();
        close(v("joint"), v("sum") + v("interaction"));
        close(
            e.dps.mean - r.tally.dps,
            v("joint") + v("remaining") - v("roll"),
        );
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
