use super::{Command, CommandInfo, Interval, MotionInput, Stance};
use std::f64::consts::PI;
use std::rc::Rc;

pub struct ScriptRun {
    pub tally: super::Tally,
    pub damage: f64,
    pub intercept: [f64; 3],
    pub death_wishes: u32,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Change {
    Omit(Command),
    Pause,
    StayInBattle,
    BloodthirstFirst,
}

#[derive(Clone, Debug)]
pub struct Drill {
    change: Change,
    windows: Rc<[Interval]>,
}

impl Drill {
    pub fn omit(command: &CommandInfo, windows: Vec<Interval>) -> Self {
        Self {
            change: Change::Omit(command.action),
            windows: windows.into(),
        }
    }

    pub fn pause(window: Interval) -> Self {
        Self {
            change: Change::Pause,
            windows: vec![window].into(),
        }
    }

    pub fn battle(windows: Vec<Interval>) -> Self {
        Self {
            change: Change::StayInBattle,
            windows: windows.into(),
        }
    }

    pub fn bloodthirst_first(windows: Vec<Interval>) -> Self {
        Self {
            change: Change::BloodthirstFirst,
            windows: windows.into(),
        }
    }

    fn active(&self, t: f64) -> bool {
        self.windows.iter().any(|w| t >= w.start && t < w.end)
    }

    pub(in crate::sim) fn pauses(&self, t: f64) -> bool {
        self.change == Change::Pause && self.active(t)
    }

    pub(in crate::sim) fn holds_battle(&self, t: f64) -> bool {
        self.change == Change::StayInBattle && self.active(t)
    }

    pub(in crate::sim) fn bt_first(&self, t: f64) -> bool {
        self.change == Change::BloodthirstFirst && self.active(t)
    }

    pub(in crate::sim) fn skips(&self, command: Command, t: f64) -> bool {
        match self.change {
            Change::Omit(action) => action == command && self.active(t),
            Change::StayInBattle => command == Command::Stance(Stance::Berserker) && self.active(t),
            _ => false,
        }
    }
}

impl super::LiveSession {
    pub fn set_drill(&mut self, drill: Drill) -> Result<(), String> {
        if self.mode != super::Mode::Autopilot || self.started || self.finished {
            return Err("Drills apply only to a fresh scripted fight".into());
        }
        self.sim.recorder.drill = Some(drill);
        Ok(())
    }

    fn heading(&mut self, at: f64, facing: f64) {
        self.advance((at - self.sim.t).max(0.0));
        if self.finished {
            return;
        }
        let input = MotionInput {
            facing: Some(facing),
            ..MotionInput::default()
        };
        if self.travel.is_some() {
            self.pending_motion = Some(input);
        } else {
            self.spatial.motion(input);
            self.sync_contact();
        }
    }

    pub fn run_script(self) -> Result<ScriptRun, String> {
        self.run_facing(&[], false)
    }

    pub fn run_facing(
        mut self,
        windows: &[Interval],
        turn_away: bool,
    ) -> Result<ScriptRun, String> {
        if self.mode != super::Mode::Autopilot || self.started || self.finished {
            return Err("A trial needs a fresh scripted fight".into());
        }
        self.skip_measurements();
        if self.config.session.starting_distance.is_none() {
            self.start();
        }
        let encounter = &self.config.encounter;
        let approach =
            self.config.session.starting_distance.unwrap_or_default() / super::WALK_SPEED;
        let budget = encounter.duration
            + encounter.variation
            + approach
            + super::SCRIPT.last().unwrap().0
            + 1.0;
        if !windows.is_empty() {
            if self.preparing {
                self.advance_preparation(budget);
            }
            for w in windows {
                self.heading(w.start, if turn_away { PI } else { 0. });
                self.heading(w.end, 0.);
            }
        }
        self.advance(budget);
        if !self.finished || self.sim.tally.seconds <= 0.0 {
            return Err("The scripted fight did not finish".into());
        }
        if self.encounter.next() <= self.sim.end {
            return Err("The script did not process all scheduled encounter events".into());
        }
        Ok(ScriptRun {
            damage: self.sim.dmg,
            intercept: self.intercept,
            death_wishes: self.sim.recorder.death_wishes,
            tally: self.sim.tally,
        })
    }
}
