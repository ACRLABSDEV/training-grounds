use super::recording::{Change, Recording};
use super::repairs::{GCD, Repair};
use super::*;
use crate::live::Lane;

fn response(review: &Review) -> f64 {
    review.r.config.rotation.reaction.max(0.3)
}

pub(super) fn cooldown(review: &Review, lane: &Lane, from: f64, to: f64) -> Option<(Moment, f64)> {
    if review.r.decisions.is_empty() || !lane.casts.is_empty() {
        return None;
    }
    for available in &lane.ready {
        for advised in &lane.advised {
            let at = available.start.max(advised.start).max(from);
            if at >= available.end.min(advised.end).min(to) {
                continue;
            }
            let Some(window) = review
                .active
                .iter()
                .chain(&review.gaps)
                .find(|w| w.start <= at && at < w.end)
            else {
                continue;
            };
            let start = window.start.max(available.start).max(from);
            let end = window.end.min(available.end).min(to);
            if end - start < GCD + response(review) {
                continue;
            }
            let mut span = review.measure(start, end, Some(lane));
            span.rage = review.sample(start, true).rage;
            span.asked_at = start;
            if let Some(press) = review
                .r
                .presses
                .iter()
                .rev()
                .find(|k| k.command == lane.command)
                && press.reason == Some(crate::live::DenyReason::Rage)
                && press.t < start
            {
                span.answer = format!("Too little rage at {:.2} s. No later cast.", press.t);
                span.answered_at = None;
            }
            span.cost = format!("{:.2} s ready with no {} cast", end - start, lane.name);
            return Some((span, at));
        }
    }
    None
}

fn opportunity(review: &Review, row: &Repair, c: &CommandInfo) -> Option<(usize, f64)> {
    let lane = review.lane(&c.id)?;
    for (index, m) in row.finding.spans.iter().enumerate() {
        let at = m.asked_at + response(review);
        if at + 0.15 > m.end || !lane.ready.iter().any(|w| w.start <= at && w.end > at) {
            continue;
        }
        if c.on_gcd
            && review
                .r
                .decisions
                .iter()
                .any(|d| at <= d.t && d.t < at + GCD - 1e-8)
        {
            continue;
        }
        return Some((index, at));
    }
    None
}

fn test_press(
    review: &Review,
    tape: &Recording,
    row: &mut Repair,
    c: &CommandInfo,
) -> Result<(), String> {
    let r = review.r;
    if c.id == "execute"
        && (row.finding.spans.len() > 1 || row.finding.spans[0].ready_seconds >= 2. * GCD)
    {
        return Ok(());
    }
    let Some((index, at)) = opportunity(review, row, c) else {
        return Ok(());
    };
    let result = tape.insert(at, &c.id)?;
    let Some(key) = result.inserted else {
        return Ok(());
    };
    let queued = c.id == "heroic_strike" && key.outcome == PressOutcome::Queued;
    if key.outcome != PressOutcome::Cast && !queued || (key.t - at).abs() > 1e-6 {
        return Ok(());
    }
    let alt = &result.report.tally;
    if (alt.seconds - r.tally.seconds).abs() > 1e-6 {
        return Ok(());
    }
    let delta = (alt.damage - r.tally.damage) / r.tally.seconds;
    let f = &mut row.finding;
    f.spans.swap(0, index);
    if row.command == "pause" {
        f.title = format!("{} in the gap", c.name);
        f.detail = format!(
            "Try {} at {at:.2} s if you can stay on target. Check for forced downtime in this gap.",
            c.name
        );
        f.evidence["ability"] = json!(c.name);
        f.evidence["command"] = json!(c.id);
    }
    f.evidence["cost"] = json!(f.spans[0].cost);
    f.evidence["method"] = json!("recorded");
    f.evidence["testedAt"] = json!(at);
    f.evidence["effect"] = json!(delta);
    f.evidence["reproducedDps"] = json!(r.tally.damage / r.tally.seconds);
    f.evidence["testedDps"] = json!(alt.damage / alt.seconds);
    let before = f.evidence["yourCasts"]
        .as_f64()
        .unwrap_or_else(|| casts(&r.tally, c));
    f.evidence["extraCasts"] = json!(casts(alt, c) - before);
    let action = if queued { "queue" } else { "press" };
    let trial = format!(
        "Tested one {} {action} at {at:.2} s on your seed, keeping all original inputs and movement. Later casts and rolls can change.",
        c.name
    );
    f.evidence["trial"] = json!(trial);
    if delta > 0. {
        f.dps_gap = Some(delta);
        f.severity = if delta >= 20. { "high" } else { "medium" };
    } else {
        f.detail = format!(
            "An extra {} {action} at {at:.2} s did not improve this recording.",
            c.name
        );
    }

    Ok(())
}

fn prepare(review: &Review, tape: &Recording, row: &mut Repair) -> Result<(), String> {
    let r = review.r;
    let f = &mut row.finding;
    if !review.lane("charge").is_some_and(|l| l.casts.contains(&0.))
        || review.trace.movement.iter().any(|m| m.t < 0.)
        || review
            .trace
            .prep_presses
            .iter()
            .any(|p| p.command != "battle_stance")
        || !r
            .config
            .session
            .starting_distance
            .is_some_and(|d| (8.0..=25.0).contains(&d))
        || f.evidence["canPrepareIntercept"] != 1
    {
        return Ok(());
    }
    let result = tape.retest(
        Change {
            prep: true,
            ..Change::default()
        },
        None,
    )?;
    let alt = &result.report;
    if !result
        .inserted
        .is_some_and(|p| p.outcome == PressOutcome::Cast)
        || !alt
            .timeline
            .as_ref()
            .is_some_and(|t| t.prep_casts.len() == 4)
        || (alt.tally.seconds - r.tally.seconds).abs() > 1e-6
    {
        return Ok(());
    }
    let delta = (alt.tally.damage - r.tally.damage) / r.tally.seconds;
    f.evidence.as_object_mut().unwrap().remove("unpriced");
    f.evidence["method"] = json!("recorded");
    f.evidence["correction"] = json!("prep");
    f.evidence["testedAt"] = json!(0.);
    f.evidence["testedDps"] = json!(alt.tally.damage / alt.tally.seconds);
    f.evidence["reproducedDps"] = json!(r.tally.damage / r.tally.seconds);
    f.evidence["effect"] = json!(delta);
    f.evidence["order"] =
        json!("Berserker Rage → Bloodrage → Battle Shout → Reckless Swings → Intercept");
    f.evidence["trial"] = json!(
        "Tested Berserker Rage 3.6 s before Intercept, Bloodrage and Battle Shout 2.1 s before and Reckless Swings 0.6 s before. Replaced Charge with Intercept and skipped Berserker Stance, Bloodrage and Reckless Swings presses in the first 10 s."
    );
    f.title = "Intercept after preparation".into();
    f.detail = if delta > 0. {
        "Open in Berserker Stance. Start with Berserker Rage, use Bloodrage and Battle Shout 1.5 s later, then Reckless Swings after another 1.5 s. Intercept 0.6 s later."
    } else {
        "The prepared Intercept opener did not improve this recording."
    }
    .into();
    if delta > 0. {
        f.dps_gap = Some(delta);
        f.severity = if delta >= 20. { "high" } else { "medium" };
    }
    f.spans[0].ask = "Prepare in Berserker Stance and Intercept".into();
    Ok(())
}

pub(super) fn measure(
    review: &Review,
    tape: &Recording,
    commands: &[CommandInfo],
    rows: &mut Vec<Repair>,
) -> Result<(), String> {
    let r = review.r;
    if r.decisions.is_empty() {
        return Ok(());
    }
    for row in rows.iter_mut() {
        if row.finding.spans.is_empty() {
            continue;
        }
        if row.command == "opener" {
            prepare(review, tape, row)?;
            continue;
        }
        let Some(c) = commands.iter().find(|c| c.id == row.command) else {
            continue;
        };
        test_press(review, tape, row, c)?;
    }
    let tested = rows
        .iter()
        .filter(|row| row.finding.evidence["method"] == "recorded")
        .map(|row| {
            let m = &row.finding.spans[0];
            (m.ask.clone(), m.start, m.end)
        })
        .collect::<Vec<_>>();
    rows.retain(|row| {
        let Some(m) = row.finding.spans.first() else {
            return true;
        };
        row.command != "pause"
            || m.end - m.start >= 2. * GCD
            || !tested
                .iter()
                .any(|(name, start, end)| m.ask == *name || m.start < *end && *start < m.end)
    });
    for row in rows.iter_mut().filter(|r| r.command == "pause") {
        let Some(m) = row.finding.spans.first() else {
            continue;
        };
        if m.end - m.start >= 4. * GCD || tested.iter().any(|(name, _, _)| *name == m.ask) {
            continue;
        }
        let Some(c) = commands.iter().find(|c| c.name == m.ask) else {
            continue;
        };
        test_press(review, tape, row, c)?;
    }
    Ok(())
}
