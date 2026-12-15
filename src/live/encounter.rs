use super::spatial::{Motion, Vec3};
use super::{AuraView, CombatEvent, Command, CommandInfo, EncounterConfig, LiveSession};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeSet, VecDeque};

#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq)]
#[serde(tag = "kind", rename_all = "lowercase", deny_unknown_fields)]
pub enum Trigger {
    Time { at: f64 },
    Health { remaining: f64 },
}

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq)]
#[serde(tag = "kind", rename_all = "lowercase", deny_unknown_fields)]
pub enum EncounterEvent {
    Marker { id: String, trigger: Trigger },
}

pub struct EncounterPlan<'a> {
    events: &'a [EncounterEvent],
    reaction: f64,
}

impl EncounterConfig {
    pub fn plan(&self, reaction: f64) -> Result<EncounterPlan<'_>, String> {
        if reaction < 0.001 || !reaction.is_finite() {
            return Err("rotation.reaction must be at least 0.001 seconds".into());
        }
        let mut ids = BTreeSet::new();
        for (index, event) in self.events.iter().enumerate() {
            let EncounterEvent::Marker { id, trigger } = event;
            if id.trim().is_empty() || !ids.insert(id.trim()) {
                return Err(format!(
                    "encounter.events[{index}] needs a unique, nonempty id"
                ));
            }
            match *trigger {
                Trigger::Time { at } if !(0.0..=self.duration + self.variation).contains(&at) => {
                    return Err(format!(
                        "encounter.events[{index}] time must be within the longest fight"
                    ));
                }
                Trigger::Health { remaining } if !(0.0..=1.0).contains(&remaining) => {
                    return Err(format!(
                        "encounter.events[{index}] remaining health must be in [0,1]"
                    ));
                }
                _ => {}
            }
        }
        Ok(EncounterPlan {
            events: &self.events,
            reaction,
        })
    }
}

impl EncounterPlan<'_> {
    pub fn start(&self, duration: f64) -> EncounterState {
        let mut pending = Vec::with_capacity(self.events.len());
        for event in self.events {
            let EncounterEvent::Marker { id, trigger } = event;
            let t = match *trigger {
                Trigger::Time { at } => at,
                Trigger::Health { remaining } => duration * (1.0 - remaining),
            };
            if t <= duration {
                pending.push((t, id.clone()));
            }
        }
        pending.sort_by(|a, b| a.0.total_cmp(&b.0));
        EncounterState {
            pending: pending.into(),
            reaction: self.reaction,
            through: f64::NEG_INFINITY,
            player: None,
            casts: Vec::new(),
            areas: Vec::new(),
        }
    }
}

pub struct EncounterState {
    pending: VecDeque<(f64, String)>,
    reaction: f64,
    through: f64,
    player: Option<PlayerCast>,
    casts: Vec<CastView>,
    areas: Vec<AreaView>,
}

impl EncounterState {
    pub fn next(&self) -> f64 {
        let marker = self.pending.front().map_or(f64::INFINITY, |row| row.0);
        let boundary = |start: f64, duration: f64| {
            let end = start + duration;
            if end <= start || end <= self.through {
                f64::INFINITY
            } else if start > self.through {
                start
            } else {
                end
            }
        };
        self.casts
            .iter()
            .map(|cast| boundary(cast.start, cast.duration))
            .chain(
                self.areas
                    .iter()
                    .map(|area| boundary(area.start, area.duration)),
            )
            .fold(marker, f64::min)
    }

    fn process(&mut self, now: f64, events: &mut Vec<CombatEvent>) {
        loop {
            let t = self.next();
            if !t.is_finite() || t > now {
                return;
            }
            while let Some((_, id)) = self.pending.pop_front_if(|(at, _)| *at <= t) {
                events.push(CombatEvent::Marker {
                    t,
                    id,
                    reaction_at: t + self.reaction,
                });
            }
            for cast in self
                .casts
                .extract_if(.., |c| c.start + c.duration == t && c.start < t)
            {
                events.push(CombatEvent::CastEnded {
                    t,
                    cast,
                    interrupted_by: None,
                });
            }
            for area in self
                .areas
                .extract_if(.., |a| a.start + a.duration == t && a.start < t)
            {
                events.push(CombatEvent::AreaEnded { t, area });
            }
            for cast in self.casts.iter().filter(|c| c.start == t && c.active(t)) {
                events.push(CombatEvent::CastStarted {
                    t,
                    cast: cast.clone(),
                });
            }
            for area in self.areas.iter().filter(|a| a.start == t && a.active(t)) {
                events.push(CombatEvent::AreaStarted {
                    t,
                    area: area.clone(),
                });
            }
            self.through = t;
        }
    }

    pub(super) fn interrupt(
        &mut self,
        actor_id: &str,
        t: f64,
        source: &'static str,
        events: &mut Vec<CombatEvent>,
    ) -> bool {
        let Some(index) = self
            .casts
            .iter()
            .position(|cast| cast.actor_id == actor_id && cast.interruptible && cast.active(t))
        else {
            return false;
        };
        events.push(CombatEvent::CastEnded {
            t,
            cast: self.casts.remove(index),
            interrupted_by: Some(source),
        });
        true
    }
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ActorView {
    pub id: &'static str,
    pub name: &'static str,
    pub position: Vec3,
    pub facing: f64,
    pub velocity: Vec3,
    pub grounded: bool,
    pub turn: f64,
    pub health: f64,
    pub max_health: f64,
    pub auras: Vec<AuraView>,
}

impl ActorView {
    fn new(
        id: &'static str,
        name: &'static str,
        motion: Motion,
        health: f64,
        max_health: f64,
        auras: &[AuraView],
    ) -> Self {
        Self {
            id,
            name,
            position: motion.position,
            facing: motion.facing,
            velocity: motion.velocity,
            grounded: motion.grounded,
            turn: motion.turn,
            health,
            max_health,
            auras: auras.to_vec(),
        }
    }
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CastView {
    pub id: String,
    pub actor_id: &'static str,
    pub name: String,
    pub start: f64,
    pub duration: f64,
    pub interruptible: bool,
}

impl CastView {
    fn active(&self, t: f64) -> bool {
        self.start <= t && t < self.start + self.duration
    }
}

#[derive(Clone, Copy)]
struct PlayerCast {
    action: Command,
    end: f64,
    duration: f64,
}

impl PlayerCast {
    fn view(self, commands: &[CommandInfo]) -> Option<CastView> {
        let command = commands.iter().find(|info| info.action == self.action)?;
        Some(CastView {
            id: command.id.clone(),
            actor_id: "player",
            name: command.name.clone(),
            start: self.end - self.duration,
            duration: self.duration,
            interruptible: false,
        })
    }
}

#[derive(Clone, Debug, Serialize)]
pub struct AreaView {
    pub id: String,
    pub name: String,
    pub position: Vec3,
    pub radius: f64,
    pub start: f64,
    pub duration: f64,
}

impl AreaView {
    fn active(&self, t: f64) -> bool {
        self.start <= t && t < self.start + self.duration
    }
}

#[derive(Debug, Serialize)]
pub struct WorldView {
    pub actors: Vec<ActorView>,
    pub casts: Vec<CastView>,
    pub areas: Vec<AreaView>,
}

impl LiveSession {
    fn player_cast(&self) -> Option<PlayerCast> {
        let s = &self.sim;
        let (action, duration) = s.recorder.active_cast?;
        (s.cast_until > s.t).then_some(PlayerCast {
            action,
            end: s.cast_until,
            duration,
        })
    }

    pub(super) fn sync_casts(&mut self, reason: Option<&'static str>) {
        let current = self.player_cast();
        let previous = std::mem::replace(&mut self.encounter.player, current);
        let t = self.sim.t;
        if let (Some(old), Some(new)) = (previous, current)
            && old.action == new.action
            && old.end > t
        {
            return;
        }
        if let Some(old) = previous
            && let Some(cast) = old.view(&self.commands)
        {
            self.sim.recorder.events.push(CombatEvent::CastEnded {
                t: t.min(old.end),
                cast,
                interrupted_by: reason.filter(|_| t < old.end),
            });
        }
        if let Some(cast) = current.and_then(|cast| cast.view(&self.commands)) {
            self.sim
                .recorder
                .events
                .push(CombatEvent::CastStarted { t, cast });
        }
    }

    pub(super) fn process_encounter(&mut self) {
        self.encounter
            .process(self.sim.t, &mut self.sim.recorder.events);
    }

    pub(super) fn target_health_pct(&self) -> f64 {
        if self.started {
            1.0 - self.sim.t / self.sim.end
        } else {
            1.0
        }
    }

    pub(super) fn world_view(&self, auras: &[AuraView], target_auras: &[AuraView]) -> WorldView {
        let s = &self.sim;
        let health = s.player_health();
        let actors = vec![
            ActorView::new(
                "player",
                "Player",
                self.spatial.player,
                health.current,
                health.max,
                auras,
            ),
            ActorView::new(
                "target",
                "Training Dummy",
                self.spatial.target,
                self.target_health_pct(),
                1.0,
                target_auras,
            ),
        ];
        let mut casts: Vec<_> = self
            .encounter
            .casts
            .iter()
            .filter(|cast| self.started && cast.active(s.t))
            .cloned()
            .collect();
        if let Some(cast) = self
            .player_cast()
            .and_then(|cast| cast.view(&self.commands))
        {
            casts.push(cast);
        }
        let areas = self
            .encounter
            .areas
            .iter()
            .filter(|area| self.started && area.active(s.t))
            .cloned()
            .collect();
        WorldView {
            actors,
            casts,
            areas,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::live::{Mode, PressOutcome, TrainerConfig};
    use crate::reference::{test_gear, test_settings};
    use crate::sim::{Encounter, Sim};
    use serde_json::{Value, json};

    fn config() -> TrainerConfig {
        let mut config = TrainerConfig::new(
            test_settings(),
            test_gear(),
            Encounter {
                duration: 8.0,
                variation: 0.0,
                execute_fraction: 0.125,
            },
        );
        config.rotation.reaction = 0.25;
        config
    }

    fn marked() -> TrainerConfig {
        let mut value = json!(config());
        value["encounter"]["events"] = json!([
            {"kind":"marker","id":"quarter","trigger":{"kind":"health","remaining":0.25}},
            {"kind":"marker","id":"pull","trigger":{"kind":"time","at":0}},
            {"kind":"marker","id":"end","trigger":{"kind":"health","remaining":0}},
            {"kind":"marker","id":"six","trigger":{"kind":"time","at":6}},
            {"kind":"marker","id":"early","trigger":{"kind":"time","at":0.125}}
        ]);
        serde_json::from_value(value).unwrap()
    }

    fn markers(events: Vec<CombatEvent>) -> Vec<Value> {
        events
            .into_iter()
            .filter(|event| matches!(event, CombatEvent::Marker { .. }))
            .map(|event| json!(event))
            .collect()
    }

    #[test]
    fn old_saves_start_a_silent_dummy_and_serialize_the_same_auras_and_health() {
        let mut value = json!(config());
        value["encounter"].as_object_mut().unwrap().remove("events");
        let saved: TrainerConfig = serde_json::from_value(value).unwrap();
        assert!(saved.encounter.events.is_empty());
        let mut session = LiveSession::new(saved, 7, Mode::Manual).unwrap();
        session.start();
        assert!(markers(session.advance(2.0)).is_empty());
        let snapshot = json!(session.snapshot());
        let actors = snapshot["actors"].as_array().unwrap();
        assert_eq!(actors.len(), 2);
        let player = actors.iter().find(|row| row["id"] == "player").unwrap();
        let target = actors.iter().find(|row| row["id"] == "target").unwrap();
        assert!(!player["auras"].as_array().unwrap().is_empty());
        assert_eq!(player["auras"], snapshot["auras"]);
        assert_eq!(player["health"], snapshot["playerHealth"]["current"]);
        assert!(player["maxHealth"].as_f64().unwrap() > 0.0);
        assert_eq!(target["auras"], snapshot["targetAuras"]);
        assert_eq!(target["health"], 0.75);
        assert_eq!(target["maxHealth"], 1.0);
        assert_eq!(snapshot["targetHealthPct"], target["health"]);
        assert_eq!(snapshot["casts"], json!([]));
        assert_eq!(snapshot["areas"], json!([]));
        assert_eq!(
            json!(session.finish())["config"]["encounter"]["events"],
            json!([])
        );
    }

    #[test]
    fn markers_follow_pull_time_and_health_once_in_stable_order_without_moving_damage() {
        let saved = marked();
        let (player, encounter) = saved.build().unwrap();
        let expected = Sim::new(&player, 42).run(&encounter);
        for mode in [Mode::Manual, Mode::Autopilot] {
            for steps in [&[30.0][..], &[0.0, 0.125, 1.0, 4.875, 0.0, 2.0][..]] {
                let mut session = LiveSession::new(saved.clone(), 42, mode).unwrap();
                session.start();
                let events = steps.iter().flat_map(|dt| session.advance(*dt)).collect();
                assert_eq!(
                    markers(events),
                    [
                        json!({"kind":"marker","t":0.0,"id":"pull","reactionAt":0.25}),
                        json!({"kind":"marker","t":0.125,"id":"early","reactionAt":0.375}),
                        json!({"kind":"marker","t":6.0,"id":"quarter","reactionAt":6.25}),
                        json!({"kind":"marker","t":6.0,"id":"six","reactionAt":6.25}),
                        json!({"kind":"marker","t":8.0,"id":"end","reactionAt":8.25}),
                    ]
                );
                assert!(session.snapshot().finished);
                assert!(session.advance(1.0).is_empty());
                let report = session.finish();
                assert_eq!(report.config.encounter.events, saved.encounter.events);
                if mode == Mode::Autopilot {
                    assert_eq!(report.tally.dps, expected);
                }
            }
        }
    }

    #[test]
    fn preparation_does_not_spend_markers_and_actor_position_follows_actual_charge() {
        let mut saved = marked();
        saved.session.starting_distance = Some(15.0);
        saved.session.auto_prepull = false;
        let mut session = LiveSession::new(saved, 11, Mode::Manual).unwrap();
        assert!(markers(session.advance(20.0)).is_empty());
        let actors = session.snapshot().world.actors;
        assert_eq!(actors[0].position.z, 15.0);
        assert_eq!(actors[1].position.z, 0.0);
        assert_eq!(actors[1].health, 1.0);
        assert_eq!(session.press("battle_stance").outcome, PressOutcome::Cast);
        assert_eq!(session.press("charge").outcome, PressOutcome::Cast);
        let fired = markers(session.advance(0.125));
        assert_eq!(fired.len(), 2);
        assert_eq!(fired[0]["id"], "pull");
        assert_eq!(fired[1]["t"], 0.125);
        let frame = session.snapshot();
        let player = &frame.world.actors[0];
        assert!(player.velocity.z < 0.0);
        assert!(player.position.z < 15.0 && player.position.z > 4.5);
        assert_eq!(player.position.z, frame.distance);
    }

    #[test]
    fn variation_uses_the_actual_health_clock_and_drops_unreached_times() {
        let mut saved = marked();
        saved.encounter.variation = 3.0;
        saved.session.starting_distance = Some(15.0);
        let mut plain = saved.clone();
        plain.encounter.events.clear();
        let mut skipped = 0;
        for seed in 1..=20 {
            let trial = |config| {
                LiveSession::new(config, seed, Mode::Autopilot)
                    .unwrap()
                    .run_script()
                    .unwrap()
            };
            let script = trial(saved.clone());
            let control = trial(plain.clone());
            assert_eq!(script.tally.seconds, control.tally.seconds);
            assert_eq!(script.tally.damage, control.tally.damage);
            assert_eq!(script.damage, control.damage);
            let mut watch = LiveSession::new(saved.clone(), seed, Mode::Autopilot).unwrap();
            let fired = markers(watch.advance(30.0));
            let duration = watch.snapshot().duration;
            assert_eq!(script.tally.seconds, duration);
            assert_eq!(script.damage, watch.finish().tally.damage);
            assert!(watch.encounter.next().is_infinite());
            let quarter = fired.iter().find(|e| e["id"] == "quarter").unwrap();
            assert_eq!(quarter["t"], duration * 0.75);
            assert_eq!(fired.last().unwrap()["t"], duration);
            assert_eq!(fired.iter().any(|e| e["id"] == "six"), duration >= 6.0);
            skipped += usize::from(duration < 6.0);
        }
        assert!((1..20).contains(&skipped));
    }

    #[test]
    fn active_player_item_uses_real_cast_duration_and_expires_at_the_boundary() {
        let mut saved = config();
        saved.encounter.duration = 65.0;
        let mut session = LiveSession::new(saved, 11, Mode::Manual).unwrap();
        session.start();
        let id = session
            .commands()
            .iter()
            .find(|item| item.name == "Ez-Thro Dynamite II")
            .unwrap()
            .id
            .clone();
        assert_eq!(session.press(&id).outcome, PressOutcome::Cast);
        let starts = transitions(session.advance(0.25));
        let frame = session.snapshot();
        assert_eq!(frame.cast_remaining, 0.75);
        assert_eq!(
            json!(frame.world.casts),
            json!([{
                "id":id,"actorId":"player","name":"Ez-Thro Dynamite II",
                "start":0.0,"duration":1.0,"interruptible":false
            }])
        );
        let cast = json!(frame.world.casts[0]);
        assert_eq!(starts, [json!({"kind":"castStarted","t":0.0,"cast":cast})]);
        assert_eq!(
            transitions(session.advance(0.75)),
            [json!({"kind":"castEnded","t":1.0,"cast":cast})]
        );
        assert!(session.snapshot().world.casts.is_empty());
        session.advance(59.0);
        assert_eq!(session.press("thorium_grenade").outcome, PressOutcome::Cast);
        let frame = session.snapshot();
        assert_eq!(frame.world.casts.len(), 1);
        assert_eq!(frame.world.casts[0].id, "thorium_grenade");
        assert_eq!(frame.world.casts[0].start, 60.0);
        let cast = json!(frame.world.casts[0]);
        assert_eq!(
            transitions(session.advance(2.0)),
            [
                json!({"kind":"castStarted","t":60.0,"cast":cast}),
                json!({"kind":"castEnded","t":61.0,"cast":cast}),
            ]
        );
        assert!(session.snapshot().world.casts.is_empty());
    }

    fn transitions(events: Vec<CombatEvent>) -> Vec<Value> {
        events
            .into_iter()
            .filter(|e| {
                matches!(
                    e,
                    CombatEvent::CastStarted { .. }
                        | CombatEvent::CastEnded { .. }
                        | CombatEvent::AreaStarted { .. }
                        | CombatEvent::AreaEnded { .. }
                )
            })
            .map(|e| json!(e))
            .collect()
    }

    #[test]
    fn player_cancellation_reports_one_early_end_without_later_expiry() {
        for source in ["movement", "stop_casting"] {
            let mut saved = config();
            saved.rotation.prepull = false;
            saved.rotation.starting_rage = 50.0;
            let mut s = LiveSession::new(saved, 42, Mode::Manual).unwrap();
            s.start();
            assert_eq!(s.press("slam").outcome, PressOutcome::Cast);
            let rows = transitions(s.advance(0.25));
            assert_eq!(rows.len(), 1);
            assert_eq!(rows[0]["kind"], "castStarted");
            assert_eq!(rows[0]["cast"], json!(s.snapshot().world.casts[0]));
            if source == "movement" {
                s.motion(crate::live::MotionInput {
                    strafe: 1.0,
                    ..Default::default()
                });
            } else {
                assert_eq!(s.press(source).outcome, PressOutcome::Cast);
            }
            assert!(s.snapshot().world.casts.is_empty());
            assert_eq!(
                transitions(s.advance(2.0)),
                [json!({
                    "kind":"castEnded","t":0.25,"cast":rows[0]["cast"],"interruptedBy":source
                })]
            );
        }
    }

    #[test]
    fn player_cast_crosses_pull_without_restarting_or_spending_fight_windows_early() {
        let mut saved = config();
        saved.session.starting_distance = Some(15.0);
        saved.session.auto_prepull = false;
        let mut s = LiveSession::new(saved, 42, Mode::Manual).unwrap();
        s.encounter.areas.push(AreaView {
            id: "a".into(),
            name: "a".into(),
            position: Vec3::default(),
            radius: 1.0,
            start: 0.0,
            duration: 2.0,
        });
        assert!(transitions(s.advance(1.5)).is_empty());
        assert!(s.snapshot().world.areas.is_empty());
        let action = s
            .commands()
            .iter()
            .find(|c| c.name == "Ez-Thro Dynamite II")
            .unwrap()
            .action;
        s.sim.cast_until = 2.5;
        s.sim.recorder.active_cast = Some((action, 1.0));
        s.sync_casts(None);
        let starts = transitions(s.advance(0.25));
        assert_eq!(starts.len(), 1);
        assert_eq!(starts[0]["cast"]["start"], 1.5);
        s.pull();
        let frame = s.snapshot();
        assert_eq!(frame.world.casts[0].start, -0.25);
        let cast = json!(frame.world.casts[0]);
        let area = json!(frame.world.areas[0]);
        assert_eq!(
            transitions(s.advance(2.0)),
            [
                json!({"kind":"areaStarted","t":0.0,"area":area}),
                json!({"kind":"castEnded","t":0.75,"cast":cast}),
                json!({"kind":"areaEnded","t":2.0,"area":area}),
            ]
        );
    }

    #[test]
    fn subframe_intervals_emit_once_in_order_including_ties_and_empty_windows() {
        let mut results = Vec::new();
        for slices in [&[2.0][..], &[0.0, 0.125, 0.125, 0.125, 0.0, 1.625][..]] {
            let mut s = LiveSession::new(config(), 11, Mode::Manual).unwrap();
            let cast = CastView {
                id: "a".into(),
                actor_id: "target",
                name: "a".into(),
                start: 0.125,
                duration: 0.125,
                interruptible: true,
            };
            let area = AreaView {
                id: "b".into(),
                name: "b".into(),
                position: Vec3::default(),
                radius: 1.0,
                start: 0.25,
                duration: 0.125,
            };
            let second = AreaView {
                id: "c".into(),
                start: 0.125,
                duration: 0.25,
                ..area.clone()
            };
            s.encounter.casts.extend([
                cast.clone(),
                CastView {
                    duration: 0.0,
                    ..cast.clone()
                },
            ]);
            s.encounter.areas.extend([
                area.clone(),
                second.clone(),
                AreaView {
                    duration: 0.0,
                    ..area.clone()
                },
            ]);
            s.start();
            let rows = transitions(slices.iter().flat_map(|dt| s.advance(*dt)).collect());
            assert_eq!(
                rows,
                [
                    json!({"kind":"castStarted","t":0.125,"cast":cast}),
                    json!({"kind":"areaStarted","t":0.125,"area":second}),
                    json!({"kind":"castEnded","t":0.25,"cast":cast}),
                    json!({"kind":"areaStarted","t":0.25,"area":area}),
                    json!({"kind":"areaEnded","t":0.375,"area":area}),
                    json!({"kind":"areaEnded","t":0.375,"area":second}),
                ]
            );
            assert!(s.encounter.next().is_infinite());
            assert!(s.snapshot().world.areas.is_empty());
            assert!(s.snapshot().world.casts.is_empty());
            assert!(transitions(s.advance(0.0)).is_empty());
            results.push(s.finish().tally.damage);
        }
        let mut plain = LiveSession::new(config(), 11, Mode::Manual).unwrap();
        plain.start();
        assert!(transitions(plain.advance(2.0)).is_empty());
        assert_eq!(results, [plain.finish().tally.damage; 2]);
    }

    #[test]
    fn cutoff_closes_only_due_windows_and_the_script_keeps_the_same_damage() {
        let fixture = || {
            let mut s = LiveSession::new(config(), 42, Mode::Autopilot).unwrap();
            s.encounter.casts.push(CastView {
                id: "a".into(),
                actor_id: "target",
                name: "a".into(),
                start: 7.75,
                duration: 1.0,
                interruptible: true,
            });
            s.encounter.areas.push(AreaView {
                id: "b".into(),
                name: "b".into(),
                position: Vec3::default(),
                radius: 1.0,
                start: 7.5,
                duration: 0.5,
            });
            s
        };
        let mut watch = fixture();
        watch.start();
        let mut events = watch.advance(20.0);
        assert!(matches!(
            events.last(),
            Some(CombatEvent::Phase {
                t: 8.0,
                phase: "end"
            })
        ));
        events.retain(|event| {
            !matches!(event,
            CombatEvent::CastStarted { cast, .. } | CombatEvent::CastEnded { cast, .. }
                if cast.actor_id == "player")
        });
        let rows = transitions(events);
        assert_eq!(rows.len(), 3);
        assert_eq!(rows[0]["kind"], "areaStarted");
        assert_eq!(rows[1]["kind"], "castStarted");
        assert_eq!(rows[2]["kind"], "areaEnded");
        assert_eq!(rows[2]["t"], 8.0);
        let snapshot = watch.snapshot();
        assert!(snapshot.finished);
        assert!(snapshot.world.areas.is_empty());
        assert_eq!(json!(snapshot.world.casts[0]), rows[1]["cast"]);
        assert!(watch.advance(1.0).is_empty());
        let script = fixture().run_script().unwrap();
        let unmarked = LiveSession::new(config(), 42, Mode::Autopilot)
            .unwrap()
            .run_script()
            .unwrap();
        assert_eq!(script.tally.damage, unmarked.tally.damage);
        assert_eq!(script.damage, watch.finish().tally.damage);
    }

    #[test]
    fn list_windows_are_half_open_and_interrupts_only_remove_eligible_casts() {
        let mut session = LiveSession::new(config(), 11, Mode::Manual).unwrap();
        session.start();
        for (id, interruptible) in [("a", false), ("b", true)] {
            session.encounter.casts.push(CastView {
                id: id.into(),
                actor_id: "target",
                name: id.into(),
                start: 0.5,
                duration: 1.0,
                interruptible,
            });
        }
        session.encounter.areas.push(AreaView {
            id: "c".into(),
            name: "c".into(),
            position: Vec3::default(),
            radius: 1.0,
            start: 0.5,
            duration: 1.0,
        });
        let mut events = Vec::new();
        assert!(
            !session
                .encounter
                .interrupt("target", 0.0, "pummel", &mut events)
        );
        assert!(session.snapshot().world.casts.is_empty());
        assert!(session.snapshot().world.areas.is_empty());
        session.advance(0.5);
        assert_eq!(session.snapshot().world.casts.len(), 2);
        assert_eq!(session.snapshot().world.areas.len(), 1);
        assert!(
            !session
                .encounter
                .interrupt("player", 0.5, "pummel", &mut events)
        );
        assert!(
            session
                .encounter
                .interrupt("target", 0.5, "pummel", &mut events)
        );
        assert!(
            !session
                .encounter
                .interrupt("target", 0.5, "pummel", &mut events)
        );
        assert_eq!(events.len(), 1);
        assert_eq!(json!(events[0])["cast"]["id"], "b");
        assert_eq!(json!(events[0])["interruptedBy"], "pummel");
        assert_eq!(session.snapshot().world.casts[0].id, "a");
        let remaining = transitions(session.advance(1.0));
        assert_eq!(remaining.len(), 2);
        assert_eq!(remaining[0]["cast"]["id"], "a");
        assert!(
            !session
                .encounter
                .interrupt("target", 1.5, "pummel", &mut events)
        );
        assert_eq!(events.len(), 1);
        assert!(session.snapshot().world.casts.is_empty());
        assert!(session.snapshot().world.areas.is_empty());
    }

    #[test]
    fn pummel_interrupt_follows_the_actual_hit_roll() {
        let mut saved = config();
        saved.rotation.prepull = false;
        saved.rotation.starting_rage = 50.0;
        let mut observed = [false; 2];
        for seed in 1..=128 {
            let mut session = LiveSession::new(saved.clone(), seed, Mode::Manual).unwrap();
            session.encounter.casts.push(CastView {
                id: "test".into(),
                actor_id: "target",
                name: "test".into(),
                start: 0.0,
                duration: 1.0,
                interruptible: true,
            });
            session.start();
            assert_eq!(session.press("pummel").outcome, PressOutcome::Cast);
            let events = session.advance(0.0);
            let landed = events
                .iter()
                .find_map(|event| match event {
                    CombatEvent::Damage {
                        source: "pummel",
                        amount,
                        ..
                    } => Some(*amount > 0.0),
                    _ => None,
                })
                .unwrap();
            assert_eq!(session.snapshot().world.casts.is_empty(), landed);
            let mut rows = transitions(events);
            assert_eq!(rows.len(), if landed { 2 } else { 1 });
            rows.extend(transitions(session.advance(1.0)));
            assert_eq!(rows.len(), 2);
            assert_eq!(rows[0]["kind"], "castStarted");
            assert_eq!(rows[1]["kind"], "castEnded");
            assert_eq!(rows[1]["cast"], rows[0]["cast"]);
            assert_eq!(rows[1]["t"], if landed { 0.0 } else { 1.0 });
            assert_eq!(
                rows[1]["interruptedBy"].as_str(),
                landed.then_some("pummel")
            );
            observed[usize::from(landed)] = true;
            if observed == [true; 2] {
                break;
            }
        }
        assert_eq!(observed, [true; 2]);
    }

    #[test]
    fn unsupported_effects_and_ambiguous_triggers_never_silently_change_the_fight() {
        for reaction in [0.0, 0.0009, f64::INFINITY, f64::NAN] {
            let mut value = config();
            value.rotation.reaction = reaction;
            assert!(value.build().is_err());
        }
        for invalid in [
            json!({"kind":"unknown","id":"a","trigger":{"kind":"time","at":1}}),
            json!({"kind":"marker","id":"a","trigger":{"kind":"time","at":1,"remaining":0.5}}),
            json!({"kind":"marker","id":"a","trigger":{"kind":"time","at":1},"damage":1}),
        ] {
            assert!(serde_json::from_value::<EncounterEvent>(invalid).is_err());
        }
        for (id, trigger) in [
            (" ", Trigger::Time { at: 0.0 }),
            (" pull ", Trigger::Time { at: 1.0 }),
            ("a", Trigger::Time { at: -1.0 }),
            ("a", Trigger::Time { at: 8.1 }),
            ("a", Trigger::Health { remaining: 1.1 }),
            (
                "a",
                Trigger::Health {
                    remaining: f64::NAN,
                },
            ),
        ] {
            let mut value = marked();
            value.encounter.events.push(EncounterEvent::Marker {
                id: id.into(),
                trigger,
            });
            assert!(value.build().is_err());
            assert!(LiveSession::new(value, 1, Mode::Manual).is_err());
        }
    }
}
