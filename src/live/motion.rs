use super::*;

#[derive(Clone, Copy)]
pub(super) struct Reach {
    pub min: Option<f64>,
    pub max: f64,
    facing: bool,
    pub ground_radius: Option<f64>,
}

impl Command {
    pub(super) fn reach(self, p: &Player) -> Option<Reach> {
        let radius = |max| Reach {
            min: None,
            max,
            facing: false,
            ground_radius: None,
        };
        let target = |max| Reach {
            facing: true,
            ..radius(max)
        };
        let band = |min, max| Reach {
            min: Some(min),
            ..target(max)
        };
        let ground = |max, splash| Reach {
            ground_radius: Some(splash),
            ..radius(max)
        };
        Some(match self {
            Self::Charge | Self::Intercept => band(DASH_MIN, DASH_MAX),
            Self::Whirlwind => radius(WHIRLWIND_RADIUS),
            Self::Reactive(actions::Reactive::Grenade) => ground(45.0, 3.0),
            Self::Reactive(action) if !action.melee() => radius(action.max_range(p)?),
            Self::Use(i) => match &p.on_use[i].action {
                Action::Explosive { self_max: 0.0, .. } => ground(30.0, 5.0),
                Action::Explosive { .. } => radius(10.0),
                Action::ExtraAttack { .. } => target(spatial::MELEE),
                _ => match p.on_use[i].name.as_str() {
                    "Linken's Boomerang" => band(8.0, 30.0),
                    "Thunderbrew's Boot Flask" => target(10.0),
                    "Smokey's Lighter" => target(15.0),
                    "Everlook Pathcarver" => target(8.0),
                    "Everlook Delivery Bot" => target(30.0),
                    "Blackhand's Breadth" => target(100.0),
                    "Helm of Fire" => target(40.0),
                    "Cloak of Fire" => radius(8.0),
                    _ => return None,
                },
            },
            _ if self.melee() => target(spatial::MELEE),
            _ => return None,
        })
    }
}

#[derive(Clone, Copy)]
pub(super) struct Contact {
    pub in_melee: bool,
    pub facing: bool,
    pub in_front: bool,
    distance: f64,
    traveling: bool,
}

impl Contact {
    fn new(spatial: &Spatial, traveling: bool) -> Self {
        Self {
            in_melee: spatial.in_melee(),
            facing: spatial.facing_target(),
            in_front: spatial.in_front(),
            distance: spatial.distance(),
            traveling,
        }
    }

    pub(super) fn check(self, command: Command, p: &Player) -> Result<(), DenyReason> {
        let Some(reach) = command.reach(p) else {
            return Ok(());
        };
        if self.distance > reach.max
            || reach.min.is_some_and(|min| self.distance < min)
            || self.traveling
        {
            return Err(DenyReason::OutOfRange);
        }
        if reach.facing && !self.facing {
            return Err(DenyReason::WrongFacing);
        }
        Ok(())
    }

    fn changed(self, other: Self, ranges: &[f64]) -> bool {
        self.in_melee != other.in_melee
            || self.in_front != other.in_front
            || self.facing != other.facing
            || ranges
                .iter()
                .any(|r| self.distance.total_cmp(r) != other.distance.total_cmp(r))
    }
}

impl LiveSession {
    pub fn motion(&mut self, input: MotionInput) {
        if self.mode != Mode::Manual || self.finished || !(self.started || self.preparing) {
            return;
        }
        if !input.forward.is_finite()
            || !input.strafe.is_finite()
            || !input.turn.is_finite()
            || input.facing.is_some_and(|f| !f.is_finite())
        {
            return;
        }
        self.direct = None;
        if !self.replaying {
            self.timeline.movement.push(MotionSample {
                t: self.sim.t,
                input,
                before_press: Some(self.timeline.prep_presses.len() + self.presses.len()),
            });
        }
        if let Some(path) = self.travel {
            if path.kind != "walk" {
                self.pending_motion = Some(MotionInput {
                    facing: input
                        .facing
                        .or_else(|| self.pending_motion.and_then(|m| m.facing)),
                    ..input
                });
                return;
            }
            self.travel = None;
            self.spatial.arrive();
        }
        self.spatial.advance(0.0, self.run_speed());
        self.spatial.motion(input);
        self.sync_contact();
        if self.can_pull_on_contact() && (self.spatial.active() || input.facing.is_some()) {
            self.pull();
        }
    }

    pub(super) fn can_pull_on_contact(&self) -> bool {
        self.preparing
            && self.travel.is_none()
            && !self.sim.recorder.attack_stopped
            && self.spatial.in_melee()
            && self.spatial.facing_target()
    }

    pub(super) fn run_speed(&self) -> f64 {
        if self.sim.recorder.speed_until > self.sim.t {
            WALK_SPEED * 1.1
        } else {
            WALK_SPEED
        }
    }

    pub(super) fn contact(&self) -> Contact {
        Contact::new(&self.spatial, self.travel.is_some())
    }

    pub(super) fn sync_contact(&mut self) {
        let contact = self.contact();
        let s = &mut self.sim;
        let moving = self.spatial.moving() || self.spatial.airborne();
        let started_moving = moving && !s.recorder.moving;
        s.recorder.moving = moving;
        if started_moving {
            s.cancel_slam();
        }
        s.recorder.wrong_facing = !contact.facing;
        s.recorder.attack_blocked = contact.traveling || !contact.in_melee || !contact.facing;
        s.recorder.whirlwind_blocked = contact.traveling || contact.distance > WHIRLWIND_RADIUS;
        if s.recorder.in_front != contact.in_front {
            s.recorder.in_front = contact.in_front;
            s.refresh();
        }
        if started_moving {
            self.sync_casts(Some("movement"));
        }
    }

    pub(super) fn forecast(&self, until: f64) -> (f64, Spatial) {
        let mut at = self.sim.t;
        let mut position = self.spatial;
        if until <= at {
            return (until, position);
        }
        if let Some(path) = self.travel {
            let start = path.start - self.pull_at;
            let speed = (path.from - path.to) / path.duration;
            let contact = start + (path.from - spatial::MELEE) / speed;
            let until = if at < contact {
                until.min(contact)
            } else {
                until
            };
            let distance = path.from - speed * (until - start).clamp(0.0, path.duration);
            position.travel(distance, speed);
            return (until, position);
        }
        if !position.active() {
            return (until, position);
        }
        let speed = self.run_speed();
        let original = self.contact();
        let changed = |pos: &Spatial| original.changed(Contact::new(pos, false), &self.ranges);
        while at < until {
            let end = until.min((at + 1.0 / 120.0).max(at.next_up()));
            let mut trial = position;
            trial.advance(end - at, speed);
            if changed(&trial) {
                let (mut lo, mut hi) = (at, end);
                while hi - lo > 1e-10 && lo.next_up() < hi {
                    let mid = lo.midpoint(hi);
                    let mut probe = position;
                    probe.advance(mid - at, speed);
                    if changed(&probe) {
                        trial = probe;
                        hi = mid;
                    } else {
                        lo = mid;
                    }
                }
                return (hi, trial);
            }
            let stationary = position.player == trial.player && !position.airborne();
            position = trial;
            at = end;
            if !position.active() || stationary {
                break;
            }
        }
        (until, position)
    }

    pub(super) fn finish_speed(&mut self) {
        let t = self.sim.t;
        self.sim.recorder.speed_until = 0.0;
        self.sim
            .recorder
            .effect(t, "bloodthirst", "Bloodthirst", "self", "fade");
        if let Some(mut path) = self.travel {
            path.from = self.position();
            path.start = self.pull_at + t;
            let speed = self.run_speed() * if path.kind == "walk" { 1.0 } else { 3.0 };
            path.duration = (path.from - path.to) / speed;
            self.spatial.travel(path.from, speed);
            self.travel = Some(path);
        } else {
            self.spatial.advance(0.0, self.run_speed());
        }
    }
}
