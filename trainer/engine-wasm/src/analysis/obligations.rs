use super::moments::overlap;
use super::repairs::{GCD, Repair};
use super::*;
use crate::live::{DenyReason, Interval};

pub(super) fn movement(review: &Review) -> Vec<Repair> {
    let trace = review.trace;
    let r = review.r;
    let mut rows = Vec::new();
    for (id, kind, denial, intervals, ask, response, next) in [
        (
            "movement.range",
            "move",
            DenyReason::OutOfRange,
            &trace.out_of_range,
            "Stay in melee range",
            "Back in melee range",
            "Close the distance until the target is in melee range. Keep moving around the target instead of backing away.",
        ),
        (
            "movement.facing",
            "face",
            DenyReason::WrongFacing,
            &trace.wrong_facing,
            "Face the target",
            "Facing the target again",
            "Turn toward the target and strafe to maintain facing. Whirlwind can still be used while facing away.",
        ),
    ] {
        let mut spans = Vec::new();
        let mut held = 0.;
        let mut denied = 0;
        for w in intervals {
            let seconds = w.end - w.start;
            let delayed: f64 = trace
                .blocked_swings
                .iter()
                .map(|x| overlap(x, w.start, w.end))
                .sum::<f64>()
                .abs();
            let attempts = r
                .presses
                .iter()
                .chain(&trace.denied_at_release)
                .filter(|p| p.reason == Some(denial) && p.t >= w.start && p.t < w.end)
                .count();
            let approach = w.start <= 1e-8
                && kind == "move"
                && ["intercept", "charge"]
                    .iter()
                    .any(|id| review.lane(id).is_some_and(|l| l.casts.contains(&0.)));
            if approach && delayed == 0.
                || seconds < r.config.rotation.reaction && delayed == 0. && attempts == 0
            {
                continue;
            }
            let mut m = review.measure(w.start, w.end, None);
            m.pressed_instead = r
                .presses
                .iter()
                .chain(&trace.denied_at_release)
                .filter(|p| p.t >= w.start && p.t < w.end)
                .map(|p| moments::Press {
                    t: p.t,
                    name: review.name(&p.command).into(),
                    reason: p.reason,
                    outcome: p.outcome.clone(),
                })
                .collect();
            m.ask = ask.into();
            m.asked_at = w.start;
            m.answered_at = (w.end < r.tally.seconds).then_some(w.end);
            m.answer = if m.answered_at.is_none() {
                "No recovery before the end".into()
            } else if kind == "face" && trace.out_of_range.iter().any(|g| g.start == w.end) {
                "Moved out of range".into()
            } else {
                response.into()
            };
            let state = if kind == "face" {
                "facing away"
            } else {
                "out of melee range"
            };
            m.cost = format!(
                "{seconds:.2} s {state} · {delayed:.2} s with a swing waiting · {attempts} denied"
            );
            if let Some(ww) = review.lane("whirlwind") {
                if let Some(at) = ww.casts.iter().find(|&&t| t > w.start && t < w.end) {
                    m.cost.push_str(&format!(" · Whirlwind cast at {at:.2} s"));
                } else if let Some(a) = ww
                    .advised
                    .iter()
                    .find(|a| overlap(a, w.start, w.end) >= r.config.rotation.reaction)
                {
                    let at = a.start.max(w.start);
                    m.cost
                        .push_str(&format!(" · Whirlwind still advised at {at:.2} s"));
                }
            }
            spans.push(m);
            held += delayed;
            denied += attempts;
        }
        if spans.is_empty() {
            continue;
        }
        let seconds = spans.iter().map(|s| s.end - s.start).sum::<f64>();
        let cause = if kind == "face" {
            "Facing away"
        } else {
            "Out of melee range"
        };
        let cost = format!("{held:.2} s with a swing waiting · {denied} denied");
        let priority = if held >= GCD || seconds >= GCD && denied >= 2 {
            160
        } else if held > 0. || denied > 0 {
            60
        } else {
            30
        };
        let mut evidence = json!({"seconds":seconds,"blockedSeconds":held,"denied":denied,"cost":cost,
            "priority":priority});
        if kind == "move" {
            evidence["unpriced"] =
                json!("A swing can land when contact returns. Damage on another path is unknown.");
        } else if held == 0. && denied == 0 {
            evidence["unpriced"] =
                json!("No delayed swing or denied press was recorded while facing away.");
        }
        rows.push(Repair::new(
            id,
            &format!("{cause} · {seconds:.1} s"),
            next.into(),
            kind,
            spans,
            evidence,
        ));
    }
    rows
}

pub(super) fn preparation<'a>(
    review: &Review<'a>,
    reproduced: Option<&'a SessionReport>,
) -> &'a SessionReport {
    let trace = review.trace;
    let prep = &trace.prep_presses;
    let recovered = reproduced.filter(|report| {
        trace.prep_casts.is_empty()
            && prep.iter().any(|p| p.outcome == PressOutcome::Queued)
            && report.timeline.as_ref().is_some_and(|other| {
                trace
                    .pull_at
                    .zip(other.pull_at)
                    .is_some_and(|(a, b)| (a - b).abs() < 1e-6)
                    && prep.iter().filter(|p| !p.client_only).count() == other.prep_presses.len()
                    && prep
                        .iter()
                        .filter(|p| !p.client_only)
                        .zip(&other.prep_presses)
                        .all(|(a, b)| {
                            a.command == b.command
                                && (a.t - b.t).abs() < 1e-6
                                && a.ground == b.ground
                                && a.outcome == b.outcome
                                && a.reason == b.reason
                        })
            })
    });
    recovered.unwrap_or(review.r)
}

pub(super) fn opener(review: &Review, p: &Player, prepared: &SessionReport) -> Option<Repair> {
    let r = review.r;
    let trace = review.trace;
    let prep = &trace.prep_presses;
    if r.config.session.auto_prepull || !r.config.rotation.prepull || trace.pull_at.is_none() {
        return None;
    }
    let confirmed = prepared.timeline.as_ref().unwrap_or(trace);
    let tally = &prepared.tally;
    let mut plan = vec![];
    if p.talents.improved_berserker_rage > 0 {
        plan.push("berserker_rage");
    }
    plan.push("bloodrage");
    let raid = [0., 115., 139., 169.][r.config.buffs.raid_battle_shout.min(3) as usize];
    if p.opts.own_battle_shout && p.opts.battle_shout_ap > raid {
        plan.push("battle_shout");
    }
    if p.talents.reckless_swings > 0 {
        plan.push("reckless_swings");
    }
    let done = |id: &&str| {
        if review
            .lane(id)
            .is_some_and(|l| l.casts.iter().any(|&t| t <= 0.1 + 1e-8))
        {
            return true;
        }
        let release = confirmed.prep_casts.iter().any(|cast| cast.command == **id);
        let carried = review
            .lane(id)
            .is_some_and(|lane| utility(tally, &lane.name) > lane.casts.len() as f64);
        if confirmed.prep_casts.is_empty() {
            return prep.iter().any(|k| {
                k.command == **id
                    && (k.outcome == PressOutcome::Cast
                        || (k.outcome == PressOutcome::Queued && carried))
            });
        }
        release && (*id != "reckless_swings" || carried)
    };
    let mut missing: Vec<&str> = plan.iter().copied().filter(|id| !done(id)).collect();
    if missing.is_empty() {
        return None;
    }
    let empty = missing.len() == plan.len();
    let approach = ["charge", "intercept"]
        .into_iter()
        .find(|id| review.lane(id).is_some_and(|l| l.casts.contains(&0.)));
    let walk = approach.is_none()
        && (prep
            .iter()
            .any(|k| k.command == "walk" && k.outcome == PressOutcome::Cast)
            || trace.movement.iter().any(|m| m.t < 0.));
    if walk
        && r.config
            .session
            .starting_distance
            .is_some_and(|d| (8.0..=25.0).contains(&d))
    {
        plan.push("intercept");
        missing.push("intercept");
    }
    let first = review.name(missing[0]);
    let absent = missing
        .iter()
        .map(|id| review.name(id))
        .collect::<Vec<_>>()
        .join(", ");
    let order = plan
        .iter()
        .map(|id| review.name(id))
        .collect::<Vec<_>>()
        .join(" → ");
    let answer = approach.map(|id| review.name(id)).unwrap_or(if walk {
        "Moved into range"
    } else {
        "Started combat"
    });
    let start_rage = trace.samples.first()?.rage;
    let mut cost = format!("{start_rage:.1} rage before the pull. Missing at the pull — {absent}.");
    if missing.contains(&"reckless_swings") {
        if confirmed
            .prep_casts
            .iter()
            .any(|cast| cast.command == "reckless_swings")
        {
            cost.push_str(" Reckless Swings had worn off.");
        } else if let Some(key) = prep
            .iter()
            .find(|p| p.command == "reckless_swings" && p.outcome == PressOutcome::Queued)
        {
            cost.push_str(&format!(
                " Queued at {:.2} s of preparation without a confirmed release before the pull.",
                key.t
            ));
        }
    }
    let mut m = review.measure(0., 0., None);
    m.ask = format!("Before the pull, use {order}");
    m.answer = answer.into();
    m.answered_at = Some(0.);
    m.cost = cost.clone();
    m.rage = start_rage;
    m.ready = first.into();
    let mut evidence = json!({"priority":150,"ability":first,"keyAbility":first,"missing":absent,"order":order,
        "emptyPrep":u8::from(empty && walk),"rage":start_rage, "cost":cost});
    if empty
        && approach == Some("charge")
        && plan
            == [
                "berserker_rage",
                "bloodrage",
                "battle_shout",
                "reckless_swings",
            ]
    {
        evidence["canPrepareIntercept"] = json!(1);
    }
    if !empty || !walk || r.config.rotation.starting_rage != 0. {
        evidence["unpriced"] = json!("A partial opener has no matching script trial.");
    }
    Some(Repair::new(
        "opener",
        "Prepare before the pull",
        format!("Use {order}. The setup script prepares before starting the fight clock."),
        "opener",
        vec![m],
        evidence,
    ))
}

pub(super) fn stance(review: &mut Review) -> Option<Repair> {
    let battle = review.lane("battle_stance")?;
    let back = review.lane("berserker_stance")?;
    let mut spans = Vec::new();
    let mut remove = vec![];
    for &entry in &battle.casts {
        let to = ["berserker_stance", "defensive_stance"]
            .into_iter()
            .filter_map(|id| review.lane(id))
            .flat_map(|l| &l.casts)
            .copied()
            .filter(|t| *t > entry)
            .min_by(f64::total_cmp)
            .unwrap_or(review.r.tally.seconds);
        for w in &review.active {
            let from = entry.max(w.start);
            let end = to.min(w.end);
            if end - from < 3. * GCD {
                continue;
            }
            let mut m = review.measure(from, end, Some(back));
            let Some(return_at) = m.first_ready else {
                continue;
            };
            let delayed = end - return_at;
            let ww = review
                .lane("whirlwind")
                .and_then(|l| {
                    l.advised
                        .iter()
                        .find(|a| overlap(a, return_at, end) >= review.r.config.rotation.reaction)
                        .map(|a| a.start.max(return_at))
                })
                .or_else(|| {
                    review
                        .r
                        .decisions
                        .iter()
                        .find(|d| {
                            d.t >= return_at
                                && d.t < end
                                && d.advised.as_deref() == Some("whirlwind")
                        })
                        .map(|d| d.t)
                });
            if delayed < 2. * GCD || ww.is_none() && delayed < 5. * GCD {
                continue;
            }
            m.ask = "Return to Berserker Stance".into();
            m.asked_at = return_at;
            m.answered_at = back.casts.contains(&end).then_some(end);
            m.answer = if m.answered_at.is_some() {
                "Returned to Berserker Stance".into()
            } else {
                "No return in this interval".into()
            };
            m.cost = format!("{delayed:.1} s in Battle Stance after the return became available");
            if let Some(at) = ww {
                m.cost
                    .push_str(&format!(" · Whirlwind advised at {at:.1} s"));
            }
            remove.push(Interval { start: from, end });
            spans.push(m);
        }
    }
    if spans.is_empty() {
        return None;
    }
    let duration = spans.iter().map(|m| m.end - m.start).sum::<f64>();
    review.active = review.without(&remove);
    Some(Repair::new(
        "stance.return",
        &format!("Battle Stance · {duration:.1} s"),
        "Switch back to Berserker Stance after Overpower or Rend. Whirlwind requires it.".into(),
        "battle",
        spans,
        json!({"ability":"Berserker Stance","keyAbility":"Berserker Stance","seconds":duration,"priority":150}),
    ))
}
