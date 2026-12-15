import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Profile } from "../../../contracts/profile";
import { wrap } from "../engine/wasmEngine";

const directory = process.env.TRAINER_TEST_ENGINE ?? process.env.TRAINER_WASM_DIR ?? "../engine-wasm/pkg";
const path = resolve(directory, "forever_trainer_engine");
const wasm = await import(path + ".js");
wasm.initSync({ module: readFileSync(path + "_bg.wasm") });

export const engine = wrap(wasm);
const profilePath = process.env.TRAINER_TEST_PROFILE ?? "../profile/profile.json";
export const imported: Profile = JSON.parse(readFileSync(profilePath, "utf8"));
