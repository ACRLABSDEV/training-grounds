import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { Profile } from "../../../contracts/profile";
import { wrap } from "../engine/wasmEngine";

const pkg = process.env.TRAINER_TEST_ENGINE ?? fileURLToPath(new URL("../../../engine-wasm/pkg", import.meta.url));
const path = pkg + "/forever_trainer_engine";
const wasm = await import(path + ".js");
await wasm.default({ module_or_path: await readFile(path + "_bg.wasm") });
export const engine = wrap(wasm);
const directory = process.env.TRAINER_TEST_PROFILE ?? fileURLToPath(new URL("../../../profile", import.meta.url));
export const profile: Profile = JSON.parse(await readFile(directory + "/profile.json", "utf8"));
