use super::{
    recording::{Change, Recording},
    trials::Stats,
    *,
};

fn plan(f: &Finding) -> Option<Change<'_>> {
    let e = &f.evidence;
    if e["method"] != "recorded" {
        return None;
    }
    if e["correction"] == "prep" {
        return Some(Change {
            prep: true,
            ..Change::default()
        });
    }
    Some(Change {
        press: Some((e["testedAt"].as_f64()?, e["command"].as_str()?)),
        ..Change::default()
    })
}

pub(super) fn check(
    rows: &mut [Finding],
    review: &Review,
    e: &Expectation,
) -> Result<usize, String> {
    let r = review.r;
    let n = e.coaching_samples.unwrap_or(0).min(64);
    let jobs = rows.iter().filter(|f| plan(f).is_some()).count();
    if jobs == 0 {
        return Ok(0);
    }
    if r.config.encounter.variation > 0. && !r.config.encounter.events.is_empty() {
        return Ok(0);
    }
    for f in rows.iter_mut().filter(|f| plan(f).is_some()) {
        f.evidence["repeatTrial"] = json!(
            "Repeated the same schedule with and without this change on new seeds. Later presses can fail. A player could choose differently."
        );
        if n < 2 {
            f.evidence["pending"] = json!(1);
        }
    }
    if n < 2 {
        return Ok(0);
    }
    let tape = Recording::new(r, e);
    let start = 0x52455000 + u64::from(e.coaching_offset.unwrap_or(0));
    let mut controls = Vec::with_capacity(n as usize);
    for seed in start..start + u64::from(n) {
        let original = tape.retest(Change::default(), Some(seed))?;
        controls.push((seed, original.report.tally));
    }
    for f in rows {
        let Some(change) = plan(f) else { continue };
        let mut stats = Stats::default();
        let (mut wins, mut losses, mut applied) = (0, 0, 0);
        let mut complete = true;
        for (seed, base) in &controls {
            let test = tape.retest(change, Some(*seed))?;
            let alt = &test.report.tally;
            if (alt.seconds - r.tally.seconds).abs() > 1e-6
                || (base.seconds - alt.seconds).abs() > 1e-6
            {
                complete = false;
                break;
            }
            let accepted = test
                .inserted
                .as_ref()
                .is_some_and(|p| p.outcome != PressOutcome::Denied);
            let delta = if accepted {
                (alt.damage - base.damage) / base.seconds
            } else {
                0.
            };
            wins += i32::from(delta > 0.);
            losses += i32::from(delta < 0.);
            applied += i32::from(accepted);
            stats.add(delta);
        }
        if !complete {
            f.evidence["repeatUnavailable"] =
                json!("The new seeds did not keep the same fight length.");
            continue;
        }
        f.evidence["repeatSamples"] = json!(n);
        f.evidence["repeatMean"] = json!(stats.mean());
        f.evidence["repeatSE"] = json!(stats.error());
        f.evidence["repeatWins"] = json!(wins);
        f.evidence["repeatLosses"] = json!(losses);
        f.evidence["repeatApplied"] = json!(applied);
    }
    Ok(jobs)
}
