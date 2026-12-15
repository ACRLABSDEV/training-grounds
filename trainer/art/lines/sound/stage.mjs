import { createHash } from "node:crypto";
import { copyFile, readFile, readdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { proof } from "./native.mjs";

const name = process.argv[2];
if (!/^pass[0-9]+$/.test(name)) throw Error("Expected private sound build folder name");
const output = resolve(proof, name);
const engine = resolve(proof, "../bridge/pkg");
const preview = resolve(proof, "../locomotion/preview");
const sources = resolve(import.meta.dirname, "../../../app/src/audio");
const info = async (path) => JSON.parse(await readFile(path, "utf8"));
const assets = (await info(resolve(preview, "manifest.d/locomotion.json"))).assets;
const path = resolve(output, "assets/manifest.json");
const manifest = await info(path);
const digest = async (file) => createHash("sha256").update(await readFile(file)).digest("hex");
const audit = { build: name, files: {}, sources: {} };
async function overlay(from, to) {
  const destination = resolve(output, to);
  await copyFile(from, destination);
  audit.files[to] = await digest(destination);
}
for (const name of await readdir(sources)) audit.sources[name] = await digest(resolve(sources, name));
for (const file of ["forever_trainer_engine.js", "forever_trainer_engine_bg.wasm"])
  await overlay(resolve(engine, file), "engine/" + file);
for (const asset of Object.values(assets)) await overlay(resolve(preview, asset.path), "assets/" + asset.path);
Object.assign(manifest.assets, assets);
await writeFile(path, JSON.stringify(manifest));
audit.files["assets/manifest.json"] = await digest(path);
for (const file of await readdir(resolve(output, "assets"))) {
  if (/^index-.*\.js$|^synthesis.*\.js$/.test(file)) audit.files["assets/" + file] = await digest(resolve(output, "assets", file));
}
await writeFile(resolve(proof, name + "-inputs.json"), JSON.stringify(audit, null, 2));
