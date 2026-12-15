mod analysis;
mod character;
mod config;
mod setup;

#[cfg(target_arch = "wasm32")]
pub use forever::{data, player, rng, stats};
#[cfg(target_arch = "wasm32")]
#[path = "../../../src/run.rs"]
pub mod run;
#[cfg(target_arch = "wasm32")]
#[path = "../../../src/sim.rs"]
pub mod sim;
#[cfg(not(target_arch = "wasm32"))]
pub use forever::{run, sim};
use sim::live;

#[derive(serde::Deserialize)]
struct Configuration {
    #[serde(flatten)]
    base: TrainerConfig,
    #[serde(rename = "useRacial")]
    racial: Option<bool>,
}

use forever::talents::Talents;
use live::{CombatEvent, LiveSession, Mode, MotionInput, TrainerConfig};
use serde::{Serialize, de::DeserializeOwned};
use wasm_bindgen::prelude::*;

fn parse<T: DeserializeOwned>(json: &str, what: &str) -> Result<T, JsError> {
    serde_json::from_str(json).map_err(|e| JsError::new(&format!("Invalid {what}: {e}")))
}

fn encode(value: impl Serialize) -> Result<String, JsError> {
    serde_json::to_string(&value)
        .map_err(|e| JsError::new(&format!("Could not encode engine result: {e}")))
}

fn error(message: String) -> JsError {
    JsError::new(&message)
}

fn configuration(json: &str) -> Result<Configuration, JsError> {
    let config: Configuration = parse(json, "config")?;
    config::validate(&config.base).map_err(error)?;
    Ok(config)
}

fn encode_configured(payload: impl Serialize, racial: Option<bool>) -> Result<String, JsError> {
    let Some(enabled) = racial else {
        return encode(payload);
    };
    let mut value = serde_json::to_value(payload).map_err(|e| error(e.to_string()))?;
    value["config"]["useRacial"] = enabled.into();
    encode(value)
}

#[wasm_bindgen]
pub fn engine_abi() -> u32 {
    5
}

#[wasm_bindgen]
pub fn engine_version() -> String {
    live::VERSION.into()
}

#[wasm_bindgen]
pub fn default_config(race: &str) -> Result<String, JsError> {
    encode(config::defaults(race).map_err(error)?)
}

#[wasm_bindgen]
pub fn describe_config() -> Result<String, JsError> {
    encode(config::fields().map_err(error)?)
}

#[wasm_bindgen]
pub fn catalog() -> Result<String, JsError> {
    encode(config::catalog())
}

#[wasm_bindgen]
pub fn talent_plan(code: &str) -> Result<String, JsError> {
    encode(character::plan(code).map_err(error)?)
}

#[wasm_bindgen]
pub fn commands(config_json: &str) -> Result<String, JsError> {
    let config = configuration(config_json)?;
    let (player, _) =
        setup::configured(config.racial, || config.base.build_for(Mode::Manual)).map_err(error)?;
    let mut commands = config.base.available_commands(&player);
    commands.retain(|c| character::learned(&player.talents, &c.id));
    encode(commands)
}

#[wasm_bindgen]
pub fn expectation(config_json: &str, iterations: u32, seed: u32) -> Result<String, JsError> {
    let config = configuration(config_json)?;
    let result = setup::configured(config.racial, || {
        analysis::expectation(&config.base, iterations, seed)
    })
    .map_err(error)?;
    encode_configured(result, config.racial)
}

#[wasm_bindgen]
pub fn analyze(report_json: &str, expectation_json: &str) -> Result<String, JsError> {
    #[derive(serde::Deserialize)]
    struct Options {
        #[serde(rename = "useRacial")]
        racial: Option<bool>,
    }
    #[derive(serde::Deserialize)]
    struct Metadata {
        config: Option<Options>,
        replay: Option<bool>,
    }
    let session: Metadata = parse(report_json, "report")?;
    let estimate: Metadata = parse(expectation_json, "expectation")?;
    let racial = session.config.and_then(|c| c.racial);
    if let Some(config) = estimate.config
        && config.racial.unwrap_or(true) != racial.unwrap_or(true)
    {
        return Err(JsError::new(
            "The report and expectation must use the same racial ability setting.",
        ));
    }
    let report = parse(report_json, "report")?;
    let mut expected: analysis::Expectation = parse(expectation_json, "expectation")?;
    if session.replay == Some(true) {
        expected.replay = Some(true);
    }
    encode(setup::configured(racial, || analysis::findings(&report, &expected)).map_err(error)?)
}

#[derive(Serialize)]
struct TimedEvent {
    elapsed: f64,
    #[serde(flatten)]
    event: CombatEvent,
}

#[wasm_bindgen]
pub struct Session {
    inner: LiveSession,
    talents: Talents,
    racial: Option<bool>,
}

#[wasm_bindgen]
impl Session {
    #[wasm_bindgen(constructor)]
    pub fn new(config_json: &str, seed: u32, mode: &str) -> Result<Session, JsError> {
        let mode = match mode {
            "manual" => Mode::Manual,
            "autopilot" => Mode::Autopilot,
            _ => return Err(JsError::new("mode must be manual or autopilot")),
        };
        let config = configuration(config_json)?;
        Ok(Self {
            talents: Talents::parse(&config.base.talents).map_err(error)?,
            racial: config.racial,
            inner: setup::configured(config.racial, || {
                LiveSession::new(config.base, seed.into(), mode)
            })
            .map_err(error)?,
        })
    }

    pub fn start(&mut self) {
        self.inner.start();
    }

    pub fn motion(&mut self, input_json: &str) -> Result<(), JsError> {
        let input: MotionInput = parse(input_json, "motion")?;
        for (axis, value) in [
            ("forward", input.forward),
            ("strafe", input.strafe),
            ("turn", input.turn),
        ] {
            if !(-1.0..=1.0).contains(&value) {
                return Err(JsError::new(&format!(
                    "motion.{axis} must be between -1 and 1"
                )));
            }
        }
        self.inner.motion(input);
        Ok(())
    }

    pub fn advance(&mut self, seconds: f64) -> Result<String, JsError> {
        if !seconds.is_finite() || seconds < 0.0 {
            return Err(JsError::new("advance requires finite nonnegative seconds"));
        }
        let events = self.inner.advance(seconds);
        if events.is_empty() {
            return Ok("[]".into());
        }
        let pull = self.inner.pull_elapsed();
        let start = events
            .iter()
            .position(|e| matches!(e, CombatEvent::Phase { phase: "start", .. }));
        let timed = events.into_iter().enumerate().map(|(i, event)| {
            let t = match &event {
                CombatEvent::Damage { t, .. }
                | CombatEvent::Cast { t, .. }
                | CombatEvent::CastStarted { t, .. }
                | CombatEvent::CastEnded { t, .. }
                | CombatEvent::AreaStarted { t, .. }
                | CombatEvent::AreaEnded { t, .. }
                | CombatEvent::Aura { t, .. }
                | CombatEvent::Stance { t, .. }
                | CombatEvent::Phase { t, .. }
                | CombatEvent::Denied { t, .. }
                | CombatEvent::Health { t, .. }
                | CombatEvent::Marker { t, .. } => *t,
            };
            let elapsed = if start.is_some_and(|index| i < index) {
                t
            } else {
                pull + t
            };
            TimedEvent { elapsed, event }
        });
        encode(timed.collect::<Vec<_>>())
    }

    pub fn press(&mut self, command: &str) -> Result<String, JsError> {
        encode(self.inner.press(command))
    }

    pub fn press_at(&mut self, command: &str, x: f64, z: f64) -> Result<String, JsError> {
        if !x.is_finite() || !z.is_finite() {
            return Err(JsError::new("Ground coordinates must be finite"));
        }
        encode(self.inner.press_at(command, x, z))
    }

    pub fn snapshot(&self) -> Result<String, JsError> {
        let mut snapshot = self.inner.snapshot();
        snapshot
            .commands
            .retain(|id, _| character::learned(&self.talents, id));
        encode(snapshot)
    }

    pub fn motion_frame(&self) -> Result<String, JsError> {
        encode(self.inner.motion_frame())
    }

    pub fn advise(&self) -> Option<String> {
        self.inner.advise()
    }
    pub fn finish(&mut self) -> Result<String, JsError> {
        let mut report = self.inner.finish();
        if let Some(warning) = character::plan(&report.config.talents)
            .map_err(error)?
            .warning
        {
            report.warnings.push(warning);
        }
        if let Some(timeline) = &mut report.timeline {
            timeline
                .lanes
                .retain(|lane| character::learned(&self.talents, &lane.command));
        }
        encode_configured(report, self.racial)
    }
}
