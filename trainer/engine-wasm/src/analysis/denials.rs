use super::*;
use crate::live::{DenyReason, PressResult};

fn follows_cast(id: &str) -> bool {
    !matches!(
        id,
        "heroic_strike" | "cleave" | "stop_attack" | "start_attack" | "stop_casting" | "walk"
    ) && !id.ends_with("_stance")
        && !id.starts_with("equip_")
}

fn repeats(r: &SessionReport) -> Vec<bool> {
    let mut flags = vec![false; r.presses.len()];
    let mut events = Vec::new();
    if let Some(trace) = &r.timeline {
        for lane in &trace.lanes {
            if !follows_cast(&lane.command) {
                continue;
            }
            for &at in &lane.casts {
                let before = r.presses.partition_point(|p| p.t < at);
                let direct = r.presses[before..]
                    .iter()
                    .take_while(|p| p.t == at)
                    .any(|p| p.command == lane.command && p.outcome == PressOutcome::Cast);
                if !direct
                    && r.presses[..before]
                        .iter()
                        .rev()
                        .take_while(|p| at - p.t <= r.config.session.queue_window_ms / 1000. + 1e-9)
                        .any(|p| p.command == lane.command && p.outcome == PressOutcome::Queued)
                {
                    events.push((at, Some(lane.command.as_str()), None));
                }
            }
        }
        for p in &trace.denied_at_release {
            events.push((p.t, None, None));
        }
    }
    for (i, p) in r.presses.iter().enumerate() {
        events.push((p.t, None, Some(i)));
    }
    events.sort_by(|a, b| a.0.total_cmp(&b.0));
    let mut last: Option<(&str, f64)> = None;
    for (t, released, pressed) in events {
        let Some(i) = pressed else {
            last = released.map(|id| (id, t));
            continue;
        };
        let p = &r.presses[i];
        if p.outcome == PressOutcome::Denied
            && matches!(p.reason, Some(DenyReason::Cooldown | DenyReason::Gcd))
            && last.is_some_and(|(id, at)| id == p.command && t > at && t <= at + 0.4 + 1e-9)
        {
            flags[i] = true;
            continue;
        }
        last = (p.outcome == PressOutcome::Cast
            && p.cleared_swing.is_none()
            && follows_cast(&p.command))
        .then_some((&p.command, t));
    }
    flags
}

pub(super) fn grouped(r: &SessionReport, commands: &[CommandInfo]) -> Vec<Finding> {
    let mut by_ability: BTreeMap<&str, Vec<(&PressResult, bool)>> = BTreeMap::new();
    let following = repeats(r);
    for (i, press) in r
        .presses
        .iter()
        .chain(r.timeline.iter().flat_map(|t| &t.denied_at_release))
        .enumerate()
    {
        if press.outcome == PressOutcome::Denied {
            by_ability
                .entry(&press.command)
                .or_default()
                .push((press, following.get(i).copied().unwrap_or(false)));
        }
    }
    let mut rows = Vec::new();
    for (id, mut presses) in by_ability {
        presses.sort_by(|a, b| a.0.t.total_cmp(&b.0.t));
        let command = commands.iter().find(|c| c.id == id);
        let name = command.map_or(id, |c| c.name.as_str());
        let lane = r
            .timeline
            .as_ref()
            .and_then(|t| t.lanes.iter().find(|l| l.command == id));
        let mut reasons = BTreeMap::new();
        let mut repeats = 0;
        let mut next = None;
        for &(p, repeat) in &presses {
            if repeat {
                repeats += 1;
                continue;
            }
            let mut reason = p.reason;
            if matches!(reason, Some(DenyReason::Cooldown | DenyReason::Gcd))
                && let Some(last) =
                    lane.and_then(|l| l.casts.iter().rev().copied().find(|t| *t <= p.t))
            {
                let ready = last + command.map_or(0., |c| c.cooldown);
                if matches!(id, "whirlwind" | "bloodthirst")
                    && ready > p.t + r.config.session.queue_window_ms / 1000. + 1e-9
                {
                    reason = Some(DenyReason::Cooldown);
                    next.get_or_insert(ready);
                }
            }
            let code = json!(reason);
            let desc = match code.as_str().unwrap_or_default() {
                "gcd" => "global cooldown".into(),
                "cooldown" => "ability cooldown".into(),
                "rage" => "short on rage".into(),
                "" => "unknown".into(),
                s => s.replace('_', " "),
            };
            *reasons.entry(desc).or_insert(0) += 1;
        }
        let first = presses[0].0.t;
        let last = presses.last().unwrap().0.t;
        let count = presses.len();
        let mut observed = reasons
            .iter()
            .map(|(cause, n)| format!("{n} {cause}"))
            .collect::<Vec<_>>();
        if repeats > 0 {
            let word = if repeats == 1 { "repeat" } else { "repeats" };
            observed.push(format!("{repeats} {word} within 400 ms of a cast"));
        }
        let breakdown = observed.join(", ");
        let action = if count == repeats {
            "The cast had already succeeded.".into()
        } else if let Some(at) = next {
            format!(
                "Wait for {name} to light up. Its first recorded cooldown here runs until {at:.1} s."
            )
        } else if reasons.contains_key("global cooldown") {
            format!(
                "Queue {name} in the last {:.0} ms of the global cooldown.",
                r.config.session.queue_window_ms
            )
        } else if reasons.contains_key("short on rage") {
            command.and_then(|c| c.rage_cost).map_or_else(
                || "Wait for rage.".into(),
                |rage| format!("Wait for {rage} rage."),
            )
        } else if reasons.contains_key("out of range") {
            "Check the distance before pressing again.".into()
        } else if reasons.contains_key("wrong facing") {
            "Face the target before pressing again.".into()
        } else if reasons.contains_key("stance") {
            "Check your stance before the next press.".into()
        } else {
            "Check availability before repeating the input.".into()
        };
        let begin = format!("{first:.2}");
        let end = format!("{last:.2}");
        let times = if begin == end {
            begin
        } else {
            format!("{begin}–{end}")
        };
        let detail = format!("{name} · {times} s · {breakdown}. {action}");
        rows.push(info(&format!("denied.{id}"), &format!("{name} · {count} denied"), detail,
            json!({"ability":name, "command":id, "reason":breakdown, "repeats":repeats,
                "count":count, "firstAt":first, "lastAt":last, "cost":"A refusal alone establishes no damage loss."})));
    }
    rows.sort_by_key(|f| std::cmp::Reverse(f.evidence["count"].as_u64()));
    rows
}
