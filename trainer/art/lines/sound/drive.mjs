import { spawn } from "node:child_process";
import { deepStrictEqual } from "node:assert";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const root = resolve(import.meta.dirname, "../../..");
export const open = { do: "open", query: "?duration=30", quiet: true };

export async function drive(steps, label, driver = process.argv.includes("--driver")) {
  const capture = process.env.SOUND_CAPTURE;
  const prefix = "sound-r4-" + label + "-";
  const id = capture || prefix + randomUUID().slice(0, 8);
  if (!id.startsWith(prefix) || !/^[a-z0-9-]+$/.test(id)) throw Error("Invalid capture name");
  const directory = resolve(root, ".eyes/results", id);
  console.error(directory);
  if (capture) {
    const request = JSON.parse(await readFile(resolve(root, ".eyes/taken", id + ".json"), "utf8"));
    deepStrictEqual(request.steps, steps);
    if (!JSON.parse(await readFile(resolve(directory, "done.json"), "utf8")).ok) throw Error("Failed capture");
  } else if (driver) {
    await mkdir(directory, { recursive: true });
    const path = resolve(directory, "steps.json");
    await writeFile(path, JSON.stringify(steps));
    const child = spawn(process.execPath, ["gauntlet/tools/drive.mjs", "app", path], {
      cwd: root, env: { ...process.env, GAUNTLET_DIST: process.env.GAUNTLET_DIST ?? resolve(root, "app/dist") },
      stdio: ["ignore", "pipe", "inherit"],
    });
    const chunks = [];
    child.stdout.on("data", (chunk) => chunks.push(chunk));
    const code = await new Promise((done) => child.on("close", done));
    if (code !== 0) throw Error("Driver exit " + code);
    await writeFile(resolve(directory, "drive.out"), Buffer.concat(chunks));
  } else {
    const request = resolve(root, ".eyes/requests", id);
    await writeFile(request + ".tmp", JSON.stringify({ video: false, steps }));
    await rename(request + ".tmp", request + ".json");
    const done = resolve(directory, "done.json");
    for (let i = 0; i < 180 && !existsSync(done); i++) await delay(1000);
    if (!existsSync(done)) throw Error("Capture queued. Once done, rerun this command with SOUND_CAPTURE=" + id);
    if (!JSON.parse(await readFile(done, "utf8")).ok)
      throw Error("Capture failed. See " + directory + "/log.txt and drive.out");
  }
  const stdout = await readFile(resolve(directory, "drive.out"), "utf8");
  return stdout.trim().split("\n").map((line) => JSON.parse(line)).filter((r) => r.step?.do === "eval").map((r) => r.value);
}
