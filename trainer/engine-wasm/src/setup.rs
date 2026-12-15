#[cfg(target_arch = "wasm32")]
pub use forever::setup::{
    Buffs, CONSUMABLES, ConsumableDef, Consumables, Debuffs, Gear, Piece, Race, RagePotion,
    Settings, empty_gear,
};
use std::cell::Cell;

thread_local! {
    static USE_RACIAL: Cell<bool> = const { Cell::new(true) };
}

pub fn configured<T>(enabled: Option<bool>, run: impl FnOnce() -> T) -> T {
    let previous = USE_RACIAL.replace(enabled.unwrap_or(true));
    let result = run();
    USE_RACIAL.set(previous);
    result
}

#[cfg(target_arch = "wasm32")]
pub fn build_player(settings: &Settings, gear: &Gear) -> Result<forever::player::Player, String> {
    if USE_RACIAL.get() {
        return forever::setup::build_player(settings, gear);
    }
    let mut disabled = settings.clone();
    disabled.use_racial = false;
    forever::setup::build_player(&disabled, gear)
}
