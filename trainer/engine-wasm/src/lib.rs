mod analysis;
mod character;
mod config;
mod setup;

#[cfg(target_arch = "wasm32")]
pub use forever::{data, player, rng, stats};
#[cfg(target_arch = "wasm32")]
#[path = "../../../src/sim.rs"]
pub mod sim;
#[cfg(target_arch = "wasm32")]
#[path = "../../../src/run.rs"]
pub mod run;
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

use live::{LiveSession, Mode, TrainerConfig};
use forever::talents::Talents;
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
    let config: Configuration = parse(config_json, "config")?;
    let (player, _) = setup::configured(config.racial, || config.base.build_for(Mode::Manual)).map_err(error)?;
    let mut commands = config.base.available_commands(&player);
    commands.retain(|c| character::learned(&player.talents, &c.id));
    encode(commands)
}

#[wasm_bindgen]
pub fn expectation(config_json: &str, iterations: u32, seed: u32) -> Result<String, JsError> {
    let config: Configuration = parse(config_json, "config")?;
    config::validate_estimate(&config.base).map_err(error)?;
    encode(setup::configured(config.racial, || analysis::expectation(&config.base, iterations, seed)).map_err(error)?)
}

#[wasm_bindgen]
pub fn analyze(report_json: &str, expectation_json: &str) -> Result<String, JsError> {
    #[derive(serde::Deserialize)]
    struct Options {
        #[serde(rename = "useRacial")]
        racial: Option<bool>,
    }
    #[derive(serde::Deserialize)]
    struct Report { config: Options }
    let options: Report = parse(report_json, "report")?;
    let report = parse(report_json, "report")?;
    let expected = parse(expectation_json, "expectation")?;
    encode(setup::configured(options.config.racial, || analysis::findings(&report, &expected)).map_err(error)?)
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
        let config: Configuration = parse(config_json, "config")?;
        Ok(Self {
            talents: Talents::parse(&config.base.talents).map_err(error)?,
            racial: config.racial,
            inner: setup::configured(config.racial, || LiveSession::new(config.base, seed.into(), mode)).map_err(error)?,
        })
    }

    pub fn start(&mut self) {
        self.inner.start();
    }

    pub fn advance(&mut self, seconds: f64) -> Result<String, JsError> {
        if !seconds.is_finite() || seconds < 0.0 {
            return Err(JsError::new("advance requires finite nonnegative seconds"));
        }
        encode(self.inner.advance(seconds))
    }

    pub fn press(&mut self, command: &str) -> Result<String, JsError> {
        encode(self.inner.press(command))
    }
    pub fn snapshot(&self) -> Result<String, JsError> {
        let mut snapshot = self.inner.snapshot();
        snapshot.commands.retain(|id, _| character::learned(&self.talents, id));
        encode(snapshot)
    }
    pub fn advise(&self) -> Option<String> {
        self.inner.advise()
    }
    pub fn finish(&mut self) -> Result<String, JsError> {
        let mut report = self.inner.finish();
        if let Some(warning) = character::plan(&report.config.talents).map_err(error)?.warning {
            report.warnings.push(warning);
        }
        if let Some(timeline) = &mut report.timeline {
            timeline.lanes.retain(|lane| character::learned(&self.talents, &lane.command));
        }
        let mut value = serde_json::to_value(report).map_err(|e| error(e.to_string()))?;
        if let Some(enabled) = self.racial {
            value["config"]["useRacial"] = enabled.into();
        }
        encode(value)
    }
}
