use super::repairs::GCD;
use crate::live::{
    CombatSample, CommandInfo, DenyReason, Interval, Lane, PressOutcome, SessionReport, Timeline,
};
use serde::Serialize;
use std::collections::BTreeMap;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Moment {
    pub start: f64,
    pub end: f64,
    pub ask: String,
    pub asked_at: f64,
    pub answer: String,
    pub answered_at: Option<f64>,
    pub cost: String,
    pub ready: String,
    pub rage: f64,
    pub pressed_instead: Vec<Press>,
    pub idle_seconds: f64,
    #[serde(skip_serializing_if = "BTreeMap::is_empty")]
    pub idle_by_ability: BTreeMap<String, f64>,
    pub ready_seconds: f64,
    pub first_ready: Option<f64>,
    pub ready_rage: Option<f64>,
    pub cap_loss: f64,
    pub swap_loss: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub refused: Option<Press>,
}

#[derive(Serialize)]
pub(super) struct Press {
    pub t: f64,
    pub name: String,
    pub outcome: PressOutcome,
    pub reason: Option<DenyReason>,
}

pub(super) fn overlap(w: &Interval, start: f64, end: f64) -> f64 {
    (end.min(w.end) - start.max(w.start)).max(0.0)
}

pub(super) struct Review<'a> {
    pub r: &'a SessionReport,
    pub trace: &'a Timeline,
    pub gaps: Vec<Interval>,
    pub active: Vec<Interval>,
}

impl<'a> Review<'a> {
    pub fn new(r: &'a SessionReport, trace: &'a Timeline) -> Self {
        let mut last = 0.0;
        let mut gaps = Vec::new();
        let mut active = Vec::new();
        let mut start = 0.0;
        let mut boundaries = r
            .presses
            .iter()
            .map(|p| p.t)
            .chain([r.tally.seconds])
            .collect::<Vec<_>>();
        for w in trace.out_of_range.iter().chain(&trace.wrong_facing) {
            boundaries.push(w.start);
            boundaries.push(w.end);
        }
        boundaries.sort_by(f64::total_cmp);
        for end in boundaries {
            if end <= last {
                continue;
            }
            if trace
                .out_of_range
                .iter()
                .chain(&trace.wrong_facing)
                .any(|w| w.start <= last && end <= w.end)
            {
                if last > start {
                    active.push(Interval { start, end: last });
                }
                start = end;
                last = end;
                continue;
            }
            let advised = trace
                .lanes
                .iter()
                .map(|l| l.advised.iter().map(|v| overlap(v, last, end)).sum::<f64>())
                .sum::<f64>();
            let primaries = trace
                .lanes
                .iter()
                .filter(|l| {
                    matches!(l.command.as_str(), "whirlwind" | "bloodthirst")
                        && l.ready
                            .iter()
                            .any(|w| overlap(w, last, end) >= r.config.rotation.reaction)
                })
                .count();
            let switching = r.presses.iter().any(|p| {
                p.t == last && p.command == "battle_stance" && p.outcome == PressOutcome::Cast
            }) && r.presses.iter().any(|p| {
                p.t == end
                    && matches!(p.command.as_str(), "overpower" | "rend")
                    && p.outcome == PressOutcome::Cast
            });
            let execute_chain = last >= trace.execute_at
                && [last, end].iter().all(|t| {
                    r.presses.iter().any(|p| {
                        p.t == *t && p.command == "execute" && p.outcome == PressOutcome::Cast
                    })
                });
            let single_slot = execute_chain
                && trace
                    .lanes
                    .iter()
                    .find(|l| l.command == "execute")
                    .is_some_and(|l| {
                        let ready = l.ready.iter().map(|w| overlap(w, last, end)).sum::<f64>();
                        ready < 2. * GCD && advised - ready < 2. * GCD
                    });
            let missing_rotation = primaries > 1 && end <= trace.execute_at && advised >= GCD;
            let sustained = advised >= 2.0 * GCD
                && trace.lanes.iter().any(|l| {
                    l.command != "death_wish"
                        && l.advised.iter().any(|w| overlap(w, last, end) > 0.)
                });
            if r.presses.is_empty()
                || (!switching && !single_slot && (sustained || missing_rotation))
            {
                if last > start {
                    active.push(Interval { start, end: last });
                }
                gaps.push(Interval { start: last, end });
                start = end;
            }
            last = end;
        }
        if start < last {
            active.push(Interval { start, end: last });
        }
        Self {
            r,
            trace,
            gaps,
            active,
        }
    }

    pub fn sample(&self, t: f64, inclusive: bool) -> &CombatSample {
        let samples = &self.trace.samples;
        let i = samples.partition_point(|s| s.t < t || (inclusive && s.t == t));
        &samples[i.saturating_sub(1)]
    }

    pub fn lane(&self, id: &str) -> Option<&Lane> {
        self.trace.lanes.iter().find(|l| l.command == id)
    }

    pub fn name<'b>(&'b self, id: &'b str) -> &'b str {
        self.lane(id).map_or(id, |l| l.name.as_str())
    }

    pub fn measure(&self, start: f64, end: f64, lane: Option<&Lane>) -> Moment {
        let gap = lane.is_none();
        let before = self.sample(start, gap);
        let after = self.sample(end, false);
        let advised = |l: &Lane| l.advised.iter().map(|w| overlap(w, start, end)).sum();
        let mut idle_by_ability = BTreeMap::new();
        if gap {
            for l in &self.trace.lanes {
                let idle: f64 = advised(l);
                if idle > 0.0 {
                    idle_by_ability.insert(l.name.clone(), idle);
                }
            }
        }
        let idle_seconds: f64 = lane.map_or_else(|| idle_by_ability.values().sum(), advised);
        let ready = match lane {
            Some(l) => l.name.clone(),
            None if idle_by_ability.is_empty() => "No move advised".into(),
            None => idle_by_ability
                .keys()
                .cloned()
                .collect::<Vec<_>>()
                .join(", "),
        };
        let ready_seconds = lane.map_or(idle_seconds, |l| {
            l.ready.iter().map(|w| overlap(w, start, end)).sum()
        });
        let first_ready = lane.and_then(|l| {
            l.ready
                .iter()
                .chain(&l.advised)
                .filter(|w| overlap(w, start, end) > 0.0)
                .map(|w| w.start.max(start))
                .min_by(f64::total_cmp)
        });
        let decision = self.r.decisions.iter().find(|d| {
            d.t >= start
                && d.t < end
                && lane.is_some_and(|l| d.advised.as_ref() == Some(&l.command))
        });
        let first_ready = first_ready
            .into_iter()
            .chain(decision.map(|d| d.t))
            .min_by(f64::total_cmp);
        let asked_at = lane
            .into_iter()
            .flat_map(|l| &l.advised)
            .filter(|w| overlap(w, start, end) > 0.)
            .map(|w| w.start.max(start))
            .chain(decision.map(|d| d.t))
            .min_by(f64::total_cmp)
            .or(first_ready)
            .unwrap_or(start);
        let actual = self
            .r
            .decisions
            .iter()
            .find(|d| d.t >= asked_at && d.t < end);
        let next_cast = lane.and_then(|l| l.casts.iter().copied().find(|t| *t >= end));
        let next_press = self
            .r
            .presses
            .iter()
            .find(|p| p.t >= end && p.t < self.r.tally.seconds);
        let (answer, answered_at) = if gap {
            match next_press {
                Some(p) => (format!("Pressed {}", self.name(&p.command)), Some(p.t)),
                None => ("No more presses".into(), None),
            }
        } else if let Some(d) = actual {
            (format!("Cast {}", self.name(&d.pressed)), Some(d.t))
        } else if let Some(t) = next_cast {
            (format!("Cast {ready} later"), Some(t))
        } else if lane.is_some_and(|l| {
            !l.casts.is_empty()
                || self.trace.prep_casts.iter().any(|c| c.command == l.command)
                || super::utility(&self.r.tally, &l.name) > 0.
        }) {
            (format!("No repeat of {ready} in this opening"), None)
        } else {
            (format!("No {ready} cast in this opening"), None)
        };
        let cost = if gap {
            format!("{idle_seconds:.1} s with an advised global ready")
        } else if let Some(t) = next_cast {
            format!("{ready} followed {:.1} s after the opening", t - asked_at)
        } else if idle_seconds > 0.05 {
            format!("{idle_seconds:.1} s of advised time unused")
        } else {
            format!("{ready} went unused in this window")
        };
        let pressed_instead = self
            .r
            .presses
            .iter()
            .filter(|p| !gap && p.t >= start && p.t < end)
            .filter(|p| {
                !(lane.is_some_and(|l| l.command == p.command)
                    && p.outcome == PressOutcome::Queued
                    && end - p.t <= self.r.config.session.queue_window_ms / 1000.0 + 1e-9)
            })
            .map(|p| Press {
                t: p.t,
                name: self
                    .lane(&p.command)
                    .map_or_else(|| p.command.clone(), |l| l.name.clone()),
                outcome: p.outcome.clone(),
                reason: p.reason,
            })
            .collect();
        Moment {
            start,
            end,
            ask: ready.clone(),
            asked_at,
            answer,
            answered_at,
            cost,
            ready,
            rage: before.rage,
            pressed_instead,
            idle_seconds,
            idle_by_ability,
            ready_seconds,
            first_ready,
            ready_rage: first_ready.map(|t| self.sample(t, true).rage),
            cap_loss: (after.wasted - before.wasted).max(0.0),
            swap_loss: (after.swap_loss - before.swap_loss).max(0.0),
            refused: None,
        }
    }

    pub fn silence(&self, gap: &Interval) -> Moment {
        self.measure(gap.start, gap.end, None)
    }

    pub fn without(&self, spans: &[Interval]) -> Vec<Interval> {
        let mut active = self.active.clone();
        for w in spans {
            let mut next = Vec::new();
            for part in active {
                if overlap(w, part.start, part.end) <= 0. {
                    next.push(part);
                } else {
                    if part.start < w.start {
                        next.push(Interval {
                            start: part.start,
                            end: w.start,
                        });
                    }
                    if part.end > w.end {
                        next.push(Interval {
                            start: w.end,
                            end: part.end,
                        });
                    }
                }
            }
            active = next;
        }
        active
    }

    pub fn swaps(&self, returns: bool) -> Vec<Moment> {
        let (Some(entries), Some(back)) =
            (self.lane("battle_stance"), self.lane("berserker_stance"))
        else {
            return vec![];
        };
        let mut spans = Vec::new();
        for &at in &entries.casts {
            let until = back
                .casts
                .iter()
                .copied()
                .find(|t| *t > at)
                .unwrap_or(self.r.tally.seconds);
            let hit = ["overpower", "rend"].iter().any(|id| {
                self.lane(id)
                    .is_some_and(|l| l.casts.iter().any(|t| *t >= at && *t < until))
            });
            if !returns && hit {
                continue;
            }
            let start = if returns { at + 1.0 } else { at };
            for w in &self.active {
                if overlap(w, start, until) <= 0.0 {
                    continue;
                }
                let mut m = self.measure(
                    start.max(w.start),
                    until.min(w.end),
                    Some(if returns { back } else { entries }),
                );
                if !returns {
                    m.ready = self
                        .trace
                        .lanes
                        .iter()
                        .find(|l| l.advised.iter().any(|i| i.start < at && at <= i.end))
                        .map_or("No global advised", |l| l.name.as_str())
                        .into();
                    m.first_ready = None;
                    m.ready_rage = None;
                    m.ready_seconds = 0.0;
                    if m.end == until {
                        m.swap_loss = self.sample(until, true).swap_loss
                            - self.sample(m.start, false).swap_loss;
                    }
                    if m.swap_loss <= 0.0 {
                        continue;
                    }
                }
                spans.push(m);
            }
        }
        spans.sort_by(|a, b| {
            if returns {
                (b.end - b.start).total_cmp(&(a.end - a.start))
            } else {
                b.swap_loss.total_cmp(&a.swap_loss)
            }
        });
        spans
    }

    fn windows(&self, c: &CommandInfo, lane: &Lane, start: f64, end: f64) -> Vec<Interval> {
        if c.id == "execute" {
            return lane.ready.clone();
        }
        if c.id == "overpower" {
            return self
                .trace
                .dodges
                .iter()
                .filter(|w| !lane.casts.contains(&w.end))
                .cloned()
                .collect();
        }
        if matches!(
            c.id.as_str(),
            "rend" | "sunder_armor" | "hamstring" | "berserker_rage"
        ) {
            return lane.advised.clone();
        }
        if matches!(
            c.id.as_str(),
            "heroic_strike" | "bloodrage" | "reckless_swings"
        ) {
            return lane.ready.clone();
        }
        let mut windows = Vec::new();
        let mut from = if matches!(c.id.as_str(), "bloodthirst" | "whirlwind") {
            lane.ready.first().map_or(start, |w| w.start.max(start))
        } else {
            start
        };
        for cast in &lane.casts {
            let press = self.r.presses.iter().rev().find(|p| {
                p.command == c.id
                    && p.t <= *cast
                    && p.outcome != PressOutcome::Denied
                    && cast - p.t <= self.r.config.session.queue_window_ms / 1000.0 + 1e-9
            });
            let to = press.map_or(*cast, |p| p.t);
            if to.min(end) > from {
                windows.push(Interval {
                    start: from,
                    end: to.min(end),
                });
            }
            from = cast + c.cooldown;
        }
        if from < end {
            windows.push(Interval { start: from, end })
        }
        windows
    }

    pub fn spans(&self, c: &CommandInfo, start: f64, end: f64) -> Vec<Moment> {
        let Some(lane) = self.lane(&c.id) else {
            return vec![];
        };
        let last = self.r.presses.iter().rev().find(|p| p.command == c.id);
        let mut spans = Vec::new();
        for window in self.windows(c, lane, start, end) {
            for w in &self.active {
                let from = window.start.max(w.start).max(start);
                let to = window.end.min(w.end).min(end);
                if to - from < 1e-8 {
                    continue;
                }
                let mut m = self.measure(from, to, Some(lane));
                m.rage = self.sample(from, true).rage;
                if m.ready_seconds + m.idle_seconds < 1e-8 && c.id != "overpower" {
                    continue;
                }
                if let Some(p) = last
                    && (matches!(p.reason, Some(DenyReason::Gcd | DenyReason::Cooldown))
                        || (c.id == "execute"
                            && p.t < self.trace.execute_at
                            && p.reason == Some(DenyReason::Unavailable)))
                    && let Some(first) = m.first_ready
                    && (!c.on_gcd || m.idle_seconds >= self.r.config.rotation.reaction)
                    && p.t >= w.start
                    && p.t < first
                    && to - first >= self.r.config.rotation.reaction
                    && !lane.casts.iter().any(|t| *t > p.t)
                    && !spans.iter().any(|s: &Moment| s.refused.is_some())
                {
                    m.refused = Some(Press {
                        t: p.t,
                        name: c.name.clone(),
                        outcome: PressOutcome::Denied,
                        reason: p.reason,
                    });
                }
                spans.push(m);
            }
        }
        for d in &self.r.decisions {
            if !c.on_gcd
                || d.advised.as_ref() != Some(&c.id)
                || d.pressed == c.id
                || d.t < start
                || d.t >= end
                || spans.iter().any(|s| s.start <= d.t && d.t < s.end)
            {
                continue;
            }
            let Some(active) = self.active.iter().find(|w| w.start <= d.t && d.t < w.end) else {
                continue;
            };
            let to = lane
                .casts
                .iter()
                .copied()
                .find(|t| *t > d.t)
                .unwrap_or(end)
                .min(end)
                .min(active.end)
                .min(d.t + GCD);
            if to > d.t {
                spans.push(self.measure(d.t, to, Some(lane)));
            }
        }
        let score = |m: &Moment| {
            if c.id == "heroic_strike" {
                m.cap_loss + m.ready_seconds
            } else if c.id == "execute" {
                m.ready_seconds
            } else if c.on_gcd {
                m.idle_seconds
            } else {
                m.ready_seconds
            }
        };
        spans.sort_by(|a, b| score(b).total_cmp(&score(a)));
        spans
    }
}
