use serde::{Deserialize, Deserializer, Serialize};
use std::f64::consts::{PI, TAU};

pub(crate) const ARRIVAL: f64 = 4.5;
pub(crate) const RUN_SPEED: f64 = 7.0;
const WALK_SPEED: f64 = 2.5;
const BACKPEDAL_SPEED: f64 = 4.5;
const TURN_SPEED: f64 = PI;
const JUMP_SPEED: f64 = 7.5;
const GRAVITY: f64 = 18.75;
pub(crate) const MELEE: f64 = 5.0;
const STEP: f64 = 1.0 / 240.0;
const EPS: f64 = 1e-10;

const PLAYER_RADIUS: f64 = 0.8;
const DUMMY_RADIUS: f64 = 2.7;
const YARD_RADIUS: f64 = 50.0;
const LANE_HALF_WIDTH: f64 = 12.0;
const LANE_END: f64 = 110.0;
const PIER_RADIUS: f64 = 1.5;
const PRACTICE_POST_CONTACT: PostContact = PostContact::PassThrough;

#[derive(Clone, Copy, Debug, PartialEq)]
enum PostContact {
    PassThrough,
    Solid,
}

const PIERS: [(f64, f64); 6] = [
    (-34.0, -22.0),
    (-8.0, -43.0),
    (27.0, -32.0),
    (42.0, 8.0),
    (21.0, 36.0),
    (-38.0, 20.0),
];

#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase", deny_unknown_fields)]
pub struct MotionInput {
    pub forward: f64,
    pub strafe: f64,
    pub turn: f64,
    #[serde(skip_serializing_if = "Option::is_none", deserialize_with = "heading")]
    pub facing: Option<f64>,
    pub jump: bool,
    pub walk: bool,
}

fn heading<'de, D: Deserializer<'de>>(de: D) -> Result<Option<f64>, D::Error> {
    f64::deserialize(de).map(Some)
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Vec3 {
    pub x: f64,
    pub y: f64,
    pub z: f64,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Motion {
    pub position: Vec3,
    pub facing: f64,
    pub velocity: Vec3,
    pub grounded: bool,
    pub turn: f64,
}

impl Default for Motion {
    fn default() -> Self {
        Self {
            position: Vec3::default(),
            facing: 0.0,
            velocity: Vec3::default(),
            grounded: true,
            turn: 0.0,
        }
    }
}

impl Motion {
    fn faces(&self, other: &Self) -> bool {
        let (sin, cos) = self.facing.sin_cos();
        let dx = other.position.x - self.position.x;
        let dz = other.position.z - self.position.z;
        dx * dx + dz * dz > EPS * EPS && dx * sin - dz * cos >= -EPS
    }

    fn fall(&mut self, dt: f64, gravity: f64) -> f64 {
        let v = self.velocity.y;
        let landing = (v + (v * v + 2.0 * gravity * self.position.y).sqrt()) / gravity;
        if landing <= dt + EPS {
            self.position.y = 0.0;
            self.velocity.y = 0.0;
            self.grounded = true;
            landing.min(dt)
        } else {
            self.position.y += (v - 0.5 * gravity * dt) * dt;
            self.velocity.y -= gravity * dt;
            dt
        }
    }

    fn contact(&mut self, nx: f64, nz: f64, depth: f64) {
        self.position.x += nx * depth.max(0.0);
        self.position.z += nz * depth.max(0.0);
        let inward = (self.velocity.x * nx + self.velocity.z * nz).min(0.0);
        self.velocity.x -= inward * nx;
        self.velocity.z -= inward * nz;
    }

    fn avoid(&mut self, x: f64, z: f64, radius: f64) {
        let dx = self.position.x - x;
        let dz = self.position.z - z;
        let r = radius + PLAYER_RADIUS;
        let d2 = dx * dx + dz * dz;
        if d2 <= (r + EPS) * (r + EPS) {
            let d = d2.sqrt();
            if d > EPS {
                self.contact(dx / d, dz / d, r - d);
            } else {
                self.contact(0.0, 1.0, r);
            }
        }
    }

    fn constrain(&mut self, target: Vec3, post: PostContact) {
        if post == PostContact::Solid {
            self.avoid(target.x, target.z, DUMMY_RADIUS);
        }
        let Vec3 { x, z, .. } = self.position;
        let r2 = x * x + z * z;
        for (px, pz) in PIERS {
            self.avoid(px, pz, PIER_RADIUS);
        }
        let edge = YARD_RADIUS - PLAYER_RADIUS;
        if r2 < (edge - EPS) * (edge - EPS) {
            return;
        }
        let r = r2.sqrt();
        let corner = (YARD_RADIUS.powi(2) - LANE_HALF_WIDTH.powi(2)).sqrt();
        if z <= 0.0 || x.abs() * YARD_RADIUS >= LANE_HALF_WIDTH * r {
            self.contact(-x / r, -z / r, r - edge);
        } else if z < corner {
            self.avoid(LANE_HALF_WIDTH.copysign(x), corner, 0.0);
        } else {
            let side = x.abs() - (LANE_HALF_WIDTH - PLAYER_RADIUS);
            if side >= -EPS {
                self.contact(-x.signum(), 0.0, side);
            }
            let end = z - (LANE_END - PLAYER_RADIUS);
            if end >= -EPS {
                self.contact(0.0, -1.0, end);
            }
        }
    }
}

#[derive(Clone, Copy, Debug)]
pub struct Spatial {
    pub player: Motion,
    pub target: Motion,
    post: PostContact,
    held: MotionInput,
    speed: f64,
    travel: bool,
    partial: Option<(Motion, f64)>,
}

fn wrap(angle: f64) -> f64 {
    if (-PI..=PI).contains(&angle) {
        angle
    } else {
        (angle + PI).rem_euclid(TAU) - PI
    }
}

fn axis(value: f64) -> f64 {
    if value.is_finite() {
        value.clamp(-1.0, 1.0)
    } else {
        0.0
    }
}

impl Spatial {
    pub fn new(distance: f64, in_front: bool) -> Self {
        let mut player = Motion::default();
        player.position.z = distance
            .max(DUMMY_RADIUS + PLAYER_RADIUS)
            .min(LANE_END - PLAYER_RADIUS);
        Self {
            player,
            post: PRACTICE_POST_CONTACT,
            target: Motion {
                facing: if in_front { PI } else { 0.0 },
                ..Motion::default()
            },
            held: MotionInput::default(),
            speed: RUN_SPEED,
            travel: false,
            partial: None,
        }
    }

    fn radius(&self) -> f64 {
        let dx = self.target.position.x - self.player.position.x;
        let dz = self.target.position.z - self.player.position.z;
        (dx * dx + dz * dz).sqrt()
    }

    pub fn distance(&self) -> f64 {
        let radius = self.radius();
        let whole = radius.round();
        if (whole - radius).abs() <= EPS {
            whole
        } else {
            radius
        }
    }

    pub fn in_melee(&self) -> bool {
        self.distance() <= MELEE
    }

    pub fn facing_target(&self) -> bool {
        self.player.faces(&self.target)
    }

    pub fn in_front(&self) -> bool {
        self.target.faces(&self.player)
    }

    pub fn airborne(&self) -> bool {
        !self.player.grounded
    }

    pub fn moving(&self) -> bool {
        self.player.velocity.x.abs() > EPS || self.player.velocity.z.abs() > EPS
    }

    pub fn active(&self) -> bool {
        self.travel
            || self.airborne()
            || self.held.forward != 0.0
            || self.held.strafe != 0.0
            || self.held.turn != 0.0
    }

    pub fn motion(&mut self, input: MotionInput) {
        let held = MotionInput {
            forward: axis(input.forward),
            strafe: axis(input.strafe),
            turn: axis(input.turn),
            walk: input.walk,
            ..MotionInput::default()
        };
        let facing = input
            .facing
            .filter(|h| h.is_finite())
            .map(wrap)
            .unwrap_or(self.player.facing);
        let jump = input.jump && self.player.grounded;
        if self.held == held && facing == self.player.facing && !jump {
            return;
        }
        self.held = held;
        if self.travel {
            return;
        }
        self.partial = None;
        self.player.facing = facing;
        self.refresh();
        if jump {
            self.player.velocity.y = JUMP_SPEED;
            self.player.grounded = false;
        }
    }

    fn velocity(&self, heading: f64) -> Vec3 {
        let forward = self.held.forward;
        let right = self.held.strafe;
        let limit = if self.held.walk {
            WALK_SPEED / RUN_SPEED
        } else if forward < 0.0 {
            BACKPEDAL_SPEED / RUN_SPEED
        } else {
            1.0
        };
        let scale = self.speed * limit / (forward * forward + right * right).sqrt().max(1.0);
        let (sin, cos) = heading.sin_cos();
        Vec3 {
            x: (forward * sin + right * cos) * scale,
            y: 0.0,
            z: (right * sin - forward * cos) * scale,
        }
    }

    fn refresh(&mut self) {
        self.player.turn = self.held.turn * TURN_SPEED;
        if self.player.grounded {
            self.player.velocity = self.velocity(self.player.facing);
        }
        self.player.constrain(self.target.position, self.post);
    }

    pub fn advance(&mut self, dt: f64, speed: f64) {
        if !dt.is_finite() || dt < 0.0 || !speed.is_finite() || speed < 0.0 {
            return;
        }
        if self.speed != speed {
            self.partial = None;
            self.speed = speed;
            if !self.travel {
                self.refresh();
            }
        }
        if self.travel || dt == 0.0 || !self.active() {
            return;
        }
        let mut duration = dt;
        if let Some((previous, elapsed)) = self.partial.take() {
            self.player = previous;
            duration += elapsed;
        }
        let steps = (duration / STEP).floor();
        for _ in 0..steps as usize {
            if self.player.grounded && !self.moving() && self.player.turn == 0.0 {
                return;
            }
            self.integrate(STEP);
        }
        let remaining = duration - steps * STEP;
        if remaining > 0.0 {
            self.partial = Some((self.player, remaining));
            self.integrate(remaining);
        }
    }

    fn integrate(&mut self, mut dt: f64) {
        if self.airborne() {
            let v = self.player.velocity;
            let flight = self.player.fall(dt, GRAVITY);
            self.player.position.x += v.x * flight;
            self.player.position.z += v.z * flight;
            self.player.facing = wrap(self.player.facing + self.player.turn * flight);
            if self.airborne() {
                self.player.constrain(self.target.position, self.post);
                return;
            }
            self.refresh();
            dt -= flight;
        }
        let half = self.player.turn * dt * 0.5;
        let velocity = self.velocity(self.player.facing + half);
        let scale = if half == 0.0 {
            dt
        } else {
            dt * half.sin() / half
        };
        self.player.position.x += velocity.x * scale;
        self.player.position.z += velocity.z * scale;
        self.player.facing = wrap(self.player.facing + 2.0 * half);
        self.refresh();
    }

    pub fn travel(&mut self, distance: f64, speed: f64) {
        if !distance.is_finite() || !speed.is_finite() {
            return;
        }
        self.partial = None;
        let radius = self.radius();
        let p = &mut self.player;
        let target = self.target.position;
        if !p.grounded {
            let prior_speed = if self.travel {
                p.velocity.x.hypot(p.velocity.z)
            } else {
                speed
            };
            if distance <= ARRIVAL || prior_speed <= EPS {
                p.position.y = 0.0;
                p.velocity.y = 0.0;
                p.grounded = true;
            } else if distance < radius {
                let time_left = (radius - ARRIVAL) / prior_speed;
                let gravity = 2.0 * (p.position.y + p.velocity.y * time_left) / time_left.powi(2);
                p.fall((radius - distance) / prior_speed, gravity.max(GRAVITY));
            }
        }
        self.travel = true;
        let (nx, nz) = if radius < EPS {
            (0.0, 1.0)
        } else {
            (
                (p.position.x - target.x) / radius,
                (p.position.z - target.z) / radius,
            )
        };
        p.position.x = target.x + nx * distance;
        p.position.z = target.z + nz * distance;
        p.facing = (-nx).atan2(nz);
        p.velocity.x = -nx * speed;
        p.velocity.z = -nz * speed;
        p.turn = 0.0;
        p.constrain(target, self.post);
    }

    pub fn arrive(&mut self) {
        self.travel = false;
        self.partial = None;
        if self.airborne() {
            let v = self.velocity(self.player.facing);
            self.player.velocity.x = v.x;
            self.player.velocity.z = v.z;
        }
        self.refresh();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::f64::consts::{FRAC_PI_2, FRAC_PI_4};

    fn input(forward: f64, strafe: f64, turn: f64) -> MotionInput {
        MotionInput {
            forward,
            strafe,
            turn,
            ..MotionInput::default()
        }
    }

    fn at(x: f64, z: f64) -> Spatial {
        let mut s = Spatial::new(15.0, false);
        s.player.position = Vec3 { x, y: 0.0, z };
        s
    }

    fn near(a: f64, b: f64) {
        assert!((a - b).abs() < 1e-9, "{a} != {b}");
    }

    fn same_point(a: Vec3, b: Vec3) {
        near(a.x, b.x);
        near(a.y, b.y);
        near(a.z, b.z);
    }

    fn sliced(s: &mut Spatial, interval: f64, speed: f64) {
        let mut remaining = interval;
        for dt in [0.011_f64, 0.007, 0.102, 0.0003, 0.031, 0.003]
            .into_iter()
            .cycle()
        {
            if remaining <= dt {
                s.advance(remaining, speed);
                break;
            }
            s.advance(dt, speed);
            remaining -= dt;
        }
    }

    #[test]
    fn neutral_motion_round_trips_and_bad_wire_inputs_fail() {
        let motion = MotionInput::default();
        let json = serde_json::to_string(&motion).unwrap();
        assert_eq!(serde_json::from_str::<MotionInput>(&json).unwrap(), motion);
        let right = serde_json::from_str::<MotionInput>(r#"{"facing":1.1,"turn":1}"#).unwrap();
        assert_eq!(right.facing, Some(1.1));
        assert_eq!(right.turn, 1.0);
        for bad in [
            r#"{"forward":null}"#,
            r#"{"facing":null}"#,
            r#"{"stafe":1}"#,
            r#"{"walk":1}"#,
        ] {
            assert!(serde_json::from_str::<MotionInput>(bad).is_err());
        }
    }

    #[test]
    fn movement_begins_and_ends_on_input_without_a_physics_tick() {
        let mut s = Spatial::new(15.0, false);
        assert!(!s.active());
        s.motion(input(1.0, 0.0, 0.0));
        assert!(s.active() && s.moving());
        near(s.player.velocity.z, -7.0);
        s.advance(0.001, 7.0);
        near(s.distance(), 14.993);
        s.advance(0.499, 7.0);
        near(s.distance(), 11.5);
        s.advance(0.0, 7.7);
        near(s.player.velocity.z, -7.7);
        s.advance(0.5, 7.7);
        near(s.distance(), 7.65);
        s.motion(MotionInput::default());
        assert!(!s.active() && !s.moving());
        s.advance(3.0, 7.0);
        near(s.distance(), 7.65);
    }

    #[test]
    fn diagonals_never_gain_speed_and_reverse_and_walk_are_distinct() {
        let mut s = Spatial::new(15.0, false);
        s.motion(input(1.0, -1.0, 0.0));
        s.advance(1.0, 7.0);
        near(s.player.position.x, -4.949747468305833);
        near(s.player.position.z, 10.050252531694166);
        s.motion(input(-1.0, 0.0, 0.0));
        near(s.player.velocity.z, 4.5);
        s.motion(input(-1.0, 1.0, 0.0));
        near(s.player.velocity.x.hypot(s.player.velocity.z), 4.5);
        s.motion(MotionInput {
            walk: true,
            ..input(-1.0, 1.0, 0.0)
        });
        near(s.player.velocity.x.hypot(s.player.velocity.z), 2.5);
        s.motion(input(0.0, 1.0, 0.0));
        near(s.player.velocity.x, 7.0);
        near(s.player.velocity.z, 0.0);
    }

    #[test]
    fn exact_melee_and_dash_edges_survive_fractional_frame_times() {
        let mut s = Spatial::new(4.5, false);
        s.motion(input(-1.0, 0.0, 0.0));
        sliced(&mut s, 0.5 / 4.5, 7.0);
        assert!(s.in_melee());
        assert_eq!(s.distance(), 5.0);
        sliced(&mut s, 3.0 / 4.5, 7.0);
        assert_eq!(s.distance(), 8.0);
        sliced(&mut s, 17.0 / 4.5, 7.0);
        assert_eq!(s.distance(), 25.0);
        s.advance(0.000001, 7.0);
        assert!(s.distance() > 25.0);
    }

    #[test]
    fn facing_is_independent_of_distance_and_the_targets_front_arc() {
        let mut s = Spatial::new(5.0, false);
        assert!(s.in_melee() && s.facing_target() && !s.in_front());
        s.motion(input(0.0, 0.0, 1.0));
        assert!(s.active() && !s.moving());
        s.advance(0.5, 7.0);
        near(s.player.facing, FRAC_PI_2);
        assert!(s.facing_target());
        s.advance(0.001, 7.0);
        assert!(s.in_melee() && !s.facing_target() && !s.in_front());
        s.motion(MotionInput {
            facing: Some(0.0),
            ..input(-1.0, 0.0, 0.0)
        });
        assert!(s.facing_target());
        s.advance(0.001, 7.0);
        assert!(!s.in_melee());
        let front = Spatial::new(15.0, true);
        assert!(front.in_front() && front.facing_target() && !front.in_melee());
    }

    #[test]
    fn strafing_a_full_orbit_keeps_melee_and_tracks_the_true_target_side() {
        let mut s = Spatial::new(4.5, false);
        s.motion(input(0.0, 1.0, -7.0 / (4.5 * PI)));
        let quarter = 4.5 * FRAC_PI_2 / 7.0;
        for (x, z) in [(4.5, 0.0), (0.0, -4.5), (-4.5, 0.0), (0.0, 4.5)] {
            sliced(&mut s, quarter, 7.0);
            near(s.player.position.x, x);
            near(s.player.position.z, z);
            assert!(s.facing_target() && s.in_melee());
            assert_eq!(s.in_front(), z <= 0.0);
        }
        near(s.player.facing, 0.0);
    }

    #[test]
    fn jump_turn_carries_takeoff_velocity_and_resumes_held_direction_at_landing() {
        let mut s = Spatial::new(15.0, false);
        s.motion(MotionInput {
            jump: true,
            ..input(1.0, 0.0, 0.0)
        });
        assert!(s.airborne());
        near(s.player.velocity.y, 7.5);
        s.advance(0.4, 7.0);
        near(s.player.position.y, 1.5);
        near(s.player.velocity.y, 0.0);
        near(s.distance(), 12.2);
        s.motion(MotionInput {
            jump: true,
            facing: Some(FRAC_PI_2),
            ..input(1.0, 0.0, 0.0)
        });
        near(s.player.velocity.y, 0.0);
        s.advance(0.399, 7.7);
        assert!(s.airborne());
        near(s.player.position.x, 0.0);
        s.advance(0.001, 7.7);
        assert!(!s.airborne());
        near(s.player.position.z, 9.4);
        near(s.player.position.y, 0.0);
        near(s.player.velocity.x, 7.7);
        s.advance(0.1, 7.7);
        near(s.player.position.x, 0.77);
    }

    #[test]
    fn jumping_in_place_neither_moves_the_melee_edge_nor_repeats_at_landing() {
        let mut s = Spatial::new(5.0, false);
        s.motion(MotionInput {
            jump: true,
            ..MotionInput::default()
        });
        assert!(s.active() && !s.moving());
        s.advance(0.4, 7.0);
        assert!(s.in_melee() && s.airborne());
        s.advance(2.0, 7.0);
        assert!(!s.active() && !s.airborne());
        near(s.player.position.y, 0.0);
    }

    #[test]
    fn dash_stays_on_the_cast_ray_from_an_oblique_angle_and_releases_control() {
        let mut s = at(9.0, -12.0);
        s.travel(15.0, 21.0);
        s.motion(MotionInput {
            jump: true,
            facing: Some(0.1),
            ..input(0.0, 1.0, 0.0)
        });
        assert!(s.facing_target() && s.in_front() && !s.airborne());
        near(s.player.velocity.x, -12.6);
        near(s.player.velocity.z, 16.8);
        s.travel(9.75, 21.0);
        near(s.player.position.x, 5.85);
        near(s.player.position.z, -7.8);
        s.travel(4.5, 21.0);
        s.arrive();
        near(s.player.position.x, 2.7);
        near(s.player.position.z, -3.6);
        near(s.player.velocity.x, -5.6);
        near(s.player.velocity.z, -4.2);
        assert!(s.moving() && s.in_melee());
        s.motion(MotionInput::default());
        assert!(!s.active());
    }

    #[test]
    fn a_mid_jump_dash_preserves_height_and_lands_by_contact_even_if_speed_changes() {
        let mut s = Spatial::new(8.7, false);
        s.motion(MotionInput {
            jump: true,
            ..MotionInput::default()
        });
        s.advance(0.4, 7.0);
        s.travel(8.7, 21.0);
        assert!(s.airborne());
        near(s.player.position.y, 1.5);
        let mut sliced = s;
        sliced.travel(7.65, 21.0);
        sliced.travel(6.6, 21.0);
        s.travel(6.6, 21.0);
        same_point(s.player.position, sliced.player.position);
        same_point(s.player.velocity, sliced.player.velocity);
        near(s.player.position.y, 1.125);
        near(s.player.velocity.y, -7.5);
        s.travel(6.6, 19.0);
        near(s.player.position.y, 1.125);
        near(s.player.velocity.y, -7.5);
        s.travel(4.501, 19.0);
        assert!(s.player.position.y < 0.001);
        s.travel(4.5, 0.0);
        s.arrive();
        assert!(!s.airborne() && !s.active());
        near(s.player.position.y, 0.0);
        near(s.player.velocity.y, 0.0);
    }

    #[test]
    fn the_solid_post_and_all_six_real_piers_stop_the_body_and_release_on_reverse() {
        for (x, z, clearance) in [
            (0.0, 0.0, 3.5),
            (-34.0, -22.0, 2.3),
            (-8.0, -43.0, 2.3),
            (27.0, -32.0, 2.3),
            (42.0, 8.0, 2.3),
            (21.0, 36.0, 2.3),
            (-38.0, 20.0, 2.3),
        ] {
            let mut s = at(x, z + 4.0);
            s.post = PostContact::Solid;
            s.motion(MotionInput {
                jump: true,
                ..input(1.0, 0.0, 0.0)
            });
            s.advance(2.0, 10.5);
            near(s.player.position.z, z + clearance);
            assert!(s.active() && !s.moving());
            s.motion(input(-1.0, 0.0, 0.0));
            s.advance(0.1, 7.0);
            near(s.player.position.z, z + clearance + 0.45);
        }
    }

    #[test]
    fn the_entrance_and_both_shoulders_are_continuous_but_rails_are_solid() {
        let mut s = Spatial::new(100.0, false);
        s.motion(input(-1.0, 0.0, 0.0));
        s.advance(4.0, 7.0);
        near(s.player.position.z, 109.2);
        assert!(!s.moving());
        s.motion(input(1.0, 0.0, 0.0));
        s.advance(14.0, 7.0);
        near(s.player.position.z, 11.2);
        for side in [-1.0, 1.0] {
            let mut s = at(0.0, 75.0);
            s.motion(input(0.0, side, 0.0));
            s.advance(3.0, 7.0);
            near(s.player.position.x, 11.2 * side);
            assert!(!s.moving());
            s.motion(input(1.0, side, 0.0));
            s.advance(5.5, 7.0);
            assert!(s.player.position.x.abs() > 11.2 && s.player.position.z < 48.1);
            assert!(s.distance() <= 49.2 + 1e-9);
            let mut edge = at(47.0 * side, 0.0);
            edge.motion(input(0.0, side, 0.0));
            edge.advance(4.0, 7.0);
            near(edge.player.position.x, 49.2 * side);
            assert!(!edge.moving());
        }
    }

    #[test]
    fn sliding_a_glancing_hit_around_the_dummy_does_not_stick_or_tunnel() {
        let mut s = at(0.9, 5.0);
        s.post = PostContact::Solid;
        s.motion(input(1.0, 0.0, 0.0));
        for _ in 0..120 {
            s.advance(1.0 / 60.0, 7.0);
            assert!(s.distance() >= 3.5 - 1e-9);
        }
        assert!(s.player.position.z < -5.0 && s.player.position.x > 3.49);
        near(s.player.velocity.z, -7.0);
    }

    #[test]
    fn close_strafe_with_mouse_steering_can_circle_back_out_and_recover() {
        for side in [-1.0, 1.0] {
            let mut s = Spatial::new(15.0, false);
            s.post = PostContact::Solid;
            s.motion(input(1.0, 0.0, 0.0));
            s.advance(1.6, 7.0);
            near(s.distance(), 3.8);
            assert!(s.moving());
            s.advance(0.1, 7.0);
            near(s.distance(), 3.5);
            assert!(!s.moving());
            for _ in 0..90 {
                let p = s.player.position;
                s.motion(MotionInput {
                    facing: Some((-p.x).atan2(p.z)),
                    ..input(0.0, side, 0.0)
                });
                s.advance(1.0 / 60.0, 7.0);
                assert!(s.moving() && s.facing_target() && s.in_melee());
                near(
                    (s.player.position.x - p.x).hypot(s.player.position.z - p.z),
                    7.0 / 60.0,
                );
            }
            assert!(s.in_front());
            let p = s.player.position;
            s.motion(MotionInput {
                facing: Some((-p.x).atan2(p.z)),
                ..input(-1.0, 0.0, 0.0)
            });
            let start = s.distance();
            s.advance(0.5, 7.0);
            assert!(!s.in_melee());
            near(s.distance(), start + 2.25);
            s.motion(input(1.0, 0.0, 0.0));
            s.advance((start + 2.25 - 4.5) / 7.0, 7.0);
            s.motion(MotionInput::default());
            s.advance(0.5, 7.0);
            near(s.distance(), 4.5);
            assert!(s.in_melee() && s.facing_target() && !s.moving());
        }
    }

    #[test]
    fn spawn_and_strafe_can_use_the_full_melee_band_without_passing_through_the_base() {
        let mut s = Spatial::new(0.0, false);
        s.post = PostContact::Solid;
        near(s.distance(), 3.5);
        s.motion(input(0.0, 1.0, 0.0));
        s.advance(0.5, 7.0);
        near(s.player.position.x, 3.5);
        near(s.player.position.z, 3.5);
        assert!(s.in_melee() && s.facing_target());
        s.advance(0.02, 7.0);
        assert!(!s.in_melee());
        s.motion(input(0.0, -1.0, 0.0));
        s.advance(0.52, 7.0);
        near(s.distance(), 3.5);
        s.motion(input(1.0, 1.0, 0.0));
        s.advance(0.25, 7.0);
        assert!(s.player.position.x > 1.0 && s.player.position.z < 3.5);
        near(s.distance(), 3.5);
    }

    #[test]
    fn holding_forward_straight_into_the_post_never_turns_into_creeping_sideways() {
        for i in 0..64 {
            let yaw = i as f64 * TAU / 64.0;
            let (sin, cos) = yaw.sin_cos();
            let mut s = at(-5.0 * sin, 5.0 * cos);
            s.post = PostContact::Solid;
            s.motion(MotionInput {
                facing: Some(yaw),
                ..input(1.0, 0.0, 0.0)
            });
            s.advance(35.0, 7.0);
            near(s.player.position.x, -3.5 * sin);
            near(s.player.position.z, 3.5 * cos);
            assert!(!s.moving());
            s.motion(input(1.0, 0.0, 1.0));
            s.advance(0.25, 7.0);
            assert!(s.moving());
        }
    }

    #[test]
    fn a_full_body_fits_the_walkable_mesh_during_angled_approaches_to_the_gate() {
        for x in [-14.0, -11.0, 11.0, 14.0] {
            for yaw in -16..=16 {
                let mut s = at(x, 46.0);
                s.motion(MotionInput {
                    facing: Some(PI + yaw as f64 * PI / 32.0),
                    ..input(1.0, 0.0, 0.0)
                });
                for _ in 0..90 {
                    s.advance(1.0 / 60.0, 10.5);
                    for sample in 0..32 {
                        let (dx, dz) = (sample as f64 * TAU / 32.0).sin_cos();
                        let x = s.player.position.x + 0.8 * dx;
                        let z = s.player.position.z + 0.8 * dz;
                        assert!(
                            x.hypot(z) <= 50.0 + 1e-9 || x.abs() <= 12.0 + 1e-9 && z <= 110.0,
                            "rail overlap at ({x},{z}), yaw {yaw}"
                        );
                    }
                }
            }
        }
    }

    #[test]
    fn practice_passage_keeps_speed_and_flips_bearing_without_a_turn() {
        let mut s = Spatial::new(4.5, false);
        assert_eq!(s.post, PostContact::PassThrough);
        assert!(s.facing_target() && !s.in_front());
        s.motion(input(1.0, 0.0, 0.0));
        sliced(&mut s, 4.5 / 7.0, 7.0);
        near(s.distance(), 0.0);
        assert!(!s.facing_target() && !s.in_front());
        assert!(s.in_melee() && s.moving());
        near(s.player.velocity.z, -7.0);
        s.advance(1.0 / 60.0, 7.0);
        near(s.player.position.z, -7.0 / 60.0);
        near(s.player.facing, 0.0);
        assert!(!s.facing_target() && s.in_front());
        s.motion(MotionInput {
            facing: Some(PI),
            ..MotionInput::default()
        });
        assert!(s.facing_target() && s.in_front() && !s.moving());
        s.advance(1.0, 7.0);
        near(s.player.position.z, -7.0 / 60.0);
    }

    #[test]
    fn a_stopped_crossing_can_leave_in_any_direction() {
        let mut s = Spatial::new(0.0, false);
        near(s.distance(), 3.5);
        s.motion(input(1.0, 0.0, 0.0));
        s.advance(0.5, 7.0);
        s.motion(MotionInput::default());
        s.advance(1.0, 7.0);
        near(s.distance(), 0.0);
        assert!(!s.active() && !s.facing_target() && !s.in_front());
        for i in 0..16 {
            let mut moving = s;
            let yaw = i as f64 * TAU / 16.0;
            moving.motion(MotionInput {
                facing: Some(yaw),
                ..input(1.0, 0.0, 0.0)
            });
            moving.advance(1.0, 7.0);
            near(moving.player.position.x, 7.0 * yaw.sin());
            near(moving.player.position.z, -7.0 * yaw.cos());
            assert!(moving.moving() && !moving.in_melee());
        }
    }

    #[test]
    fn practice_strafes_near_the_post_preserve_their_longitudinal_coordinate() {
        for side in [-1.0, 1.0] {
            for z in [-3.5, -0.5, 0.0, 0.5, 3.5] {
                let mut s = at(-3.5 * side, z);
                s.motion(input(0.0, side, 0.0));
                for frame in 1..=60 {
                    s.advance(1.0 / 60.0, 7.0);
                    near(
                        s.player.position.x,
                        side * (7.0 * frame as f64 / 60.0 - 3.5),
                    );
                    near(s.player.position.z, z);
                    near(s.player.velocity.z, 0.0);
                }
            }
        }
    }

    #[test]
    fn practice_post_does_not_remove_pier_collision_or_change_the_arrival() {
        let mut s = Spatial::new(15.0, false);
        s.travel(15.0, 21.0);
        s.travel(4.5, 0.0);
        s.arrive();
        near(s.distance(), 4.5);
        assert!(!s.moving() && s.facing_target());
        s.motion(input(1.0, 0.0, 0.0));
        s.advance(1.0, 7.0);
        near(s.player.position.z, -2.5);
        for (x, z) in PIERS {
            let mut p = at(x, z + 4.0);
            p.motion(input(1.0, 0.0, 0.0));
            p.advance(1.0, 7.0);
            near(p.player.position.z, z + 2.3);
            assert!(!p.moving());
        }
    }

    #[test]
    fn arbitrary_frame_cuts_match_one_step_in_air_in_turns_and_at_contact() {
        for post in [PostContact::Solid, PostContact::PassThrough] {
            check_frame_cuts(post);
        }
    }

    fn check_frame_cuts(post: PostContact) {
        let mut a = at(0.25, 9.0);
        a.post = post;
        let mut b = a;
        for (dt, speed, control) in [
            (1.389, 7.7, input(1.0, 0.0, 0.0)),
            (
                0.093,
                7.0,
                MotionInput {
                    jump: true,
                    ..input(0.0, -1.0, 0.75)
                },
            ),
            (
                1.236,
                7.0,
                MotionInput {
                    facing: Some(FRAC_PI_4),
                    ..input(-1.0, 1.0, 0.0)
                },
            ),
            (12.0, 10.5, input(1.0, 1.0, 0.0)),
            (0.631, 7.0, input(1.0, 0.0, -1.0)),
            (3.222, 7.0, input(1.0, -1.0, -0.34)),
        ] {
            a.motion(control);
            b.motion(control);
            a.advance(dt, speed);
            sliced(&mut b, dt, speed);
            same_point(a.player.position, b.player.position);
            same_point(a.player.velocity, b.player.velocity);
            near(a.player.facing, b.player.facing);
            assert_eq!(a.in_front(), b.in_front());
            assert_eq!(a.in_melee(), b.in_melee());
            assert_eq!(a.facing_target(), b.facing_target());
        }
    }
}
