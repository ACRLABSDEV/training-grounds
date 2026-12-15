use super::*;
use crate::live::{MotionInput, PressResult};

enum Input<'a> {
    Prep(&'a PressResult),
    Motion(MotionInput),
    Press(usize),
}

#[derive(Clone, Copy, Default)]
pub(super) struct Change<'a> {
    pub press: Option<(f64, &'a str)>,
    pub prep: bool,
}

pub(super) struct Recording<'a> {
    report: &'a SessionReport,
    events: Vec<(f64, (usize, bool), Input<'a>)>,
}

pub(super) struct Playback {
    pub report: SessionReport,
    pub queues: Vec<(usize, f64)>,
    pub inserted: Option<PressResult>,
}

fn send(session: &mut LiveSession, press: &PressResult) {
    if let Some(point) = press.ground {
        session.press_at(&press.command, point.x, point.z);
    } else {
        session.press(&press.command);
    }
}

impl<'a> Recording<'a> {
    pub fn new(r: &'a SessionReport, e: &Expectation) -> Self {
        let mut events = vec![];
        let mut prep = 0;
        if let Some(timeline) = &r.timeline {
            let pull = timeline.pull_at.unwrap_or_default();
            for p in timeline.prep_presses.iter().filter(|p| !p.client_only) {
                events.push((p.t - pull, (prep, true), Input::Prep(p)));
                prep += 1;
            }
            for m in &timeline.movement {
                events.push((
                    m.t,
                    (m.before_press.unwrap_or(prep), false),
                    Input::Motion(m.input),
                ));
            }
        }
        let mut order = prep;
        for (i, p) in r.presses.iter().enumerate() {
            if p.client_only {
                continue;
            }
            let when = e
                .press_clock
                .as_ref()
                .and_then(|clock| clock.get(i))
                .and_then(|s| s.parse::<f64>().ok())
                .filter(|t| (t - p.t).abs() < 1e-9)
                .unwrap_or(p.t);
            events.push((when, (order, true), Input::Press(i)));
            order += 1;
        }
        if r.timeline
            .as_ref()
            .is_some_and(|t| t.movement.iter().all(|m| m.before_press.is_some()))
        {
            events.sort_by_key(|event| event.1);
        } else {
            events.sort_by(|a, b| a.0.total_cmp(&b.0).then_with(|| a.1.cmp(&b.1)));
        }
        Self { report: r, events }
    }

    pub fn play(&self, omit: Option<usize>, end: f64) -> Result<Playback, String> {
        self.run(omit, end, Change::default(), None)
    }

    pub fn insert(&self, at: f64, id: &str) -> Result<Playback, String> {
        self.retest(
            Change {
                press: Some((at, id)),
                ..Change::default()
            },
            None,
        )
    }

    pub fn retest(&self, change: Change<'_>, seed: Option<u64>) -> Result<Playback, String> {
        self.run(None, self.report.tally.seconds, change, seed)
    }

    fn run(
        &self,
        omit: Option<usize>,
        end: f64,
        change: Change<'_>,
        seed: Option<u64>,
    ) -> Result<Playback, String> {
        let r = self.report;

        let mut cfg = r.config.clone();
        if seed.is_some() && cfg.encounter.variation > 0. {
            cfg.encounter.duration = r.tally.seconds;
            cfg.encounter.variation = 0.;
        }
        let mut session = LiveSession::new(cfg, seed.unwrap_or(r.seed), Mode::Manual)?;
        let mut insert = change.press;
        if omit.is_none() {
            session.skip_measurements();
        }
        let mut inserted = None;
        let mut last = if change.prep {
            session.advance(0.);
            session.advance(0.1);
            session.press("berserker_rage");
            session.advance(1.5);
            session.press("bloodrage");
            session.press("battle_shout");
            session.advance(1.5);
            session.press("reckless_swings");
            session.advance(0.6);
            inserted = Some(session.press("intercept"));
            0.
        } else if let Some(pull) = r.timeline.as_ref().and_then(|t| t.pull_at) {
            session.advance(0.);
            -pull
        } else {
            session.start();
            0.
        };
        let mut queues = Vec::new();
        let advance = |session: &mut LiveSession, mut last: f64, at: f64| {
            if last < 0. && at > 0. {
                let margin = at.min(1e-8);
                session.advance(margin - last);
                let state = session.snapshot();
                last = if state.started { state.t } else { margin };
            }
            session.advance((at - last).max(0.));
            last.max(at)
        };
        for &(at, _, ref input) in &self.events {
            if change.prep && (at < 0. || matches!(input, Input::Prep(_))) {
                continue;
            }
            if at >= end {
                break;
            }
            if let Some((t, id)) = insert
                && t < at
            {
                last = advance(&mut session, last, t);
                inserted = Some(session.press(id));
                insert = None;
            }
            last = advance(&mut session, last, at);
            match *input {
                Input::Prep(press) => send(&mut session, press),
                Input::Motion(motion) => session.motion(motion),
                Input::Press(i) if omit != Some(i) => {
                    let press = &r.presses[i];
                    if change.prep
                        && (press.command == "charge" && at == 0.
                            || at < 10.
                                && matches!(
                                    press.command.as_str(),
                                    "berserker_stance" | "bloodrage" | "reckless_swings"
                                ))
                    {
                        continue;
                    }
                    if seed.is_none()
                        && !change.prep
                        && change.press.is_none()
                        && omit.is_none()
                        && press.command == "heroic_strike"
                        && press.outcome == PressOutcome::Queued
                    {
                        let state = session.snapshot();
                        if !state.heroic_strike_queued {
                            queues.push((i, state.rage));
                        }
                    }
                    send(&mut session, press);
                }
                _ => {}
            }
        }
        if let Some((t, id)) = insert {
            last = advance(&mut session, last, t);
            inserted = Some(session.press(id));
        }
        session.advance((end - last).max(0.));
        Ok(Playback {
            report: session.finish(),
            queues,
            inserted,
        })
    }

    pub fn reproduce(&self) -> Result<Option<Playback>, String> {
        let r = self.report;
        let played = self.play(None, r.tally.seconds)?;
        let trial = &played.report;
        let equal = |a: f64, b: f64| (a - b).abs() < 1e-6;
        let matched = equal(r.tally.damage, trial.tally.damage)
            && equal(r.tally.seconds, trial.tally.seconds)
            && equal(r.tally.rage_gained, trial.tally.rage_gained)
            && equal(r.tally.rage_wasted, trial.tally.rage_wasted)
            && r.presses.iter().filter(|p| !p.client_only).count() == trial.presses.len()
            && r.presses
                .iter()
                .filter(|p| !p.client_only)
                .zip(&trial.presses)
                .all(|(p, q)| {
                    p.command == q.command
                        && p.outcome == q.outcome
                        && p.reason == q.reason
                        && p.cleared_swing == q.cleared_swing
                        && p.ground == q.ground
                });
        Ok(matched.then_some(played))
    }
}
