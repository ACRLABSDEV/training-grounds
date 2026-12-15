use super::moments::Press;
use super::repairs::{GCD, Repair};
use super::*;
use crate::live::DenyReason;

fn competes(id: &str) -> bool {
    matches!(
        id,
        "overpower"
            | "rend"
            | "bloodthirst"
            | "whirlwind"
            | "hamstring"
            | "sunder_armor"
            | "berserker_rage"
            | "reckless_swings"
    )
}

pub(super) fn narrow(review: &Review, c: &CommandInfo, spans: &mut Vec<Moment>) {
    if !competes(&c.id) || !c.on_gcd {
        return;
    }
    let Some(lane) = review.lane(&c.id) else {
        return;
    };
    let r = review.r;
    let reaction = r.config.rotation.reaction.max(0.1);
    let mut pieces = Vec::new();
    for original in spans.drain(..) {
        let alternative = |t: f64| {
            r.decisions.iter().find(|d| {
                (d.t - t).abs() < 1e-8 && d.advised.as_deref() == Some(&c.id) && d.pressed != c.id
            })
        };
        let mut intervals = lane
            .advised
            .iter()
            .filter_map(|w| {
                let start = w.start.max(original.start);
                let end = w.end.min(original.end);
                (end > start && (end - start >= reaction || alternative(end).is_some()))
                    .then_some((start, end))
            })
            .collect::<Vec<_>>();
        if intervals.is_empty()
            && let Some(d) = r.decisions.iter().find(|d| {
                d.t >= original.start
                    && d.t < original.end
                    && d.advised.as_deref() == Some(&c.id)
                    && d.pressed != c.id
            })
        {
            intervals.push((d.t, d.t));
        }
        for (start, end) in intervals {
            let mut m = review.measure(start, end, Some(lane));
            m.rage = review.sample(start, end > start).rage;
            m.asked_at = start;
            m.first_ready = lane
                .ready
                .iter()
                .find(|w| end > start && w.start < end && w.end > start)
                .map(|w| w.start.max(start));
            m.ready_rage = m.first_ready.map(|t| review.sample(t, true).rage);
            if let Some(d) = alternative(end) {
                m.answer = format!("Cast {}", review.name(&d.pressed));
                m.answered_at = Some(d.t);
                m.cost = if end > start {
                    format!(
                        "{:.3} s advised before {}",
                        end - start,
                        review.name(&d.pressed)
                    )
                } else {
                    format!("{} used this global cooldown", review.name(&d.pressed))
                };
            }
            if let Some(ready) = m.first_ready
                && let Some(key) = r
                    .presses
                    .iter()
                    .rev()
                    .find(|p| p.command == c.id && p.t < ready)
                && key.reason == Some(DenyReason::Gcd)
                && !key.client_only
                && key.t >= ready - GCD
                && key.t + r.config.session.queue_window_ms / 1000. < ready
                && r.decisions
                    .iter()
                    .any(|d| (d.t + GCD - ready).abs() < 1e-8 && d.t <= key.t)
            {
                m.refused = Some(Press {
                    t: key.t,
                    name: c.name.clone(),
                    outcome: PressOutcome::Denied,
                    reason: key.reason,
                });
            }
            if m.first_ready.is_none()
                && matches!(c.id.as_str(), "overpower" | "rend")
                && review
                    .lane("battle_stance")
                    .is_some_and(|b| b.ready.iter().any(|w| w.start <= start && w.end > start))
            {
                m.ask = format!("Battle Stance, then {}", c.name);
                m.cost = format!(
                    "{:.0} ms advised. No directly castable {} in this opening.",
                    (end - start) * 1000.,
                    c.name
                );
            }
            pieces.push(m);
        }
    }
    pieces.sort_by(|a, b| b.idle_seconds.total_cmp(&a.idle_seconds));
    *spans = pieces;
}

pub(super) fn explain(review: &Review, rows: &mut [Repair]) {
    let r = review.r;
    for row in rows {
        let f = &mut row.finding;
        if f.evidence["method"] == "recorded" {
            continue;
        }
        let Some(span) = f.spans.first() else {
            continue;
        };
        let Some(lane) = review.trace.lanes.iter().find(|l| l.name == span.ready) else {
            continue;
        };
        if !competes(&lane.command) || !(f.id.starts_with("cast.") || f.id == "overpower") {
            continue;
        }
        let swap = matches!(lane.command.as_str(), "overpower" | "rend")
            && span.first_ready.is_none()
            && review.lane("battle_stance").is_some_and(|b| {
                b.ready
                    .iter()
                    .any(|w| w.start <= span.start && w.end > span.start)
            });
        let other = r.decisions.iter().find(|d| {
            (d.t - span.end).abs() < 1e-8
                && d.advised.as_deref() == Some(&lane.command)
                && d.pressed != lane.command
        });
        let early = span.refused.as_ref().zip(span.first_ready);
        if !swap
            && other.is_none()
            && early.is_none()
            && !matches!(lane.command.as_str(), "overpower" | "bloodthirst")
        {
            continue;
        }
        f.evidence["reviewOnly"] = json!(1);
        f.evidence["directSeconds"] = json!(span.ready_seconds);
        f.evidence["advisedSeconds"] = json!(span.idle_seconds);
        f.evidence["priority"] = json!(0);
        let mut why = Vec::new();
        if swap {
            f.evidence["prerequisite"] = json!("Battle Stance");
            why.push(format!(
                "{} required Battle Stance first. The advisor showed it from {:.3} to {:.3} s.",
                lane.name, span.start, span.end
            ));
            if lane.command == "overpower"
                && let Some(w) = review
                    .trace
                    .dodges
                    .iter()
                    .find(|w| w.start <= span.start && span.start < w.end)
            {
                f.evidence["dodgeAt"] = json!(w.start);
                why.push(format!("The dodge opened at {:.3} s.", w.start));
            }
        }
        if let Some((key, ready)) = early {
            let opens = (ready - r.config.session.queue_window_ms / 1000.).max(0.);
            f.evidence["queueOpensAt"] = json!(opens);
            f.evidence["refusedAt"] = json!(key.t);
            why.push(format!("The {:.3} s press came {:.0} ms early. The queue opened at {opens:.3} s for a {ready:.3} s cast.",key.t,(opens-key.t)*1000.));
        }
        if let Some(d) = other {
            let name = review.name(&d.pressed);
            f.evidence["alternative"] = json!(name);
            f.evidence["alternativeAt"] = json!(d.t);
            f.title = format!("{} or {name}", lane.name);
            why.push(format!("{name} used the global cooldown at {:.3} s.", d.t));
        }
        if let Some(t) = lane.casts.iter().find(|&&t| t >= span.end) {
            why.push(format!("{} fired at {t:.3} s.", lane.name));
        }
        if !why.is_empty() {
            f.detail = why.join(" ");
        }
        f.evidence["unpriced"] = json!(if other.is_some() {
            "These actions compete for one global cooldown. Their damage difference from this position is unknown."
        } else {
            "This choice could not be tested from the recorded position."
        });
    }
}
