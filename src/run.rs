use crate::player::Player;
use crate::sim::{Encounter, Sim, Tally};
#[cfg(not(target_arch = "wasm32"))]
use rayon::prelude::*;

#[derive(Clone, Debug)]
pub struct Outcome {
    pub dps: f64,
    pub stderr: f64,
    pub iterations: u64,
    pub tally: Tally,
}

const CHUNK: u64 = 250;

fn chunk_seed(seed: u64, chunk: u64) -> u64 {
    seed.wrapping_mul(0x9E37_79B9_7F4A_7C15)
        ^ chunk.wrapping_mul(0xD1B5_4A32_D192_ED03).rotate_left(17)
}

type Part = (f64, f64, u64, Tally);

fn run_chunk(
    player: &Player,
    enc: &Encounter,
    iterations: u64,
    seed: u64,
    c: u64,
    mut sample: impl FnMut(f64),
) -> Part {
    let n = CHUNK.min(iterations - c * CHUNK);
    let mut sim = Sim::new(player, chunk_seed(seed, c));
    let mut sum = 0.0;
    let mut sq = 0.0;
    for _ in 0..n {
        let dps = sim.run(enc);
        sample(dps);
        sum += dps;
        sq += dps * dps;
    }
    (sum, sq, n, sim.tally)
}

pub fn simulate(player: &Player, enc: &Encounter, iterations: u64, seed: u64) -> Outcome {
    let chunks = 0..iterations.div_ceil(CHUNK).max(1);
    #[cfg(not(target_arch = "wasm32"))]
    let chunks = chunks.into_par_iter();
    let parts: Vec<_> = chunks
        .map(|c| run_chunk(player, enc, iterations, seed, c, |_| {}))
        .collect();
    combine(player, parts)
}

pub fn simulate_distribution(
    player: &Player,
    enc: &Encounter,
    iterations: u64,
    seed: u64,
) -> (Outcome, Vec<f64>) {
    let mut samples = Vec::new();
    let parts = (0..iterations.div_ceil(CHUNK))
        .map(|c| run_chunk(player, enc, iterations, seed, c, |dps| samples.push(dps)));
    (combine(player, parts), samples)
}

fn combine(player: &Player, parts: impl IntoIterator<Item = Part>) -> Outcome {
    let mut tally = Tally::new(player);
    let (mut sum, mut sq, mut n) = (0.0, 0.0, 0u64);
    for (s, q, k, t) in parts {
        sum += s;
        sq += q;
        n += k;
        tally.merge(&t);
    }
    let mean = sum / n as f64;
    let var = (sq / n as f64 - mean * mean).max(0.0);
    Outcome {
        dps: mean,
        stderr: (var / n as f64).sqrt(),
        iterations: n,
        tally,
    }
}
