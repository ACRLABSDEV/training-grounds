import { readFile, writeFile, readdir, mkdir, rename, rm, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { resolve, basename, sep } from "node:path";
import { spawn } from "node:child_process";

const trainer = resolve(process.argv[2]);
const requests = resolve(trainer, ".eyes/requests");
const results = resolve(trainer, ".eyes/results");
const taken = resolve(trainer, ".eyes/taken");
const builds = resolve(trainer, "gauntlet/rounds") + sep;
const standardFile = resolve(trainer, ".eyes/standard.json");
for (const dir of [requests, results, taken]) await mkdir(dir, { recursive: true });

const run = (cmd, args, cwd, env, limitMs) =>
  new Promise((done) => {
    const child = spawn(cmd, args, { cwd, env: { ...process.env, ...env } });
    let out = "";
    let err = "";
    const timer = setTimeout(() => child.kill("SIGKILL"), limitMs);
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("close", (code) => {
      clearTimeout(timer);
      done({ code, out, err });
    });
  });

const confine = (step, outDir) => {
  const next = { ...step };
  if (typeof next.path === "string") next.path = resolve(outDir, basename(next.path));
  if (typeof next.dir === "string") next.dir = outDir;
  return next;
};

async function serve(file) {
  const id = basename(file, ".json").replace(/[^a-zA-Z0-9_-]/g, "_");
  const outDir = resolve(results, id);
  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });
  const log = [];
  let ok = false;
  const started = Date.now();
  try {
    const request = JSON.parse(await readFile(resolve(taken, id + ".json"), "utf8"));
    if (!Array.isArray(request.steps) || request.steps.length > 600) throw new Error("steps must be an array of at most 600 steps");
    let dist = resolve(trainer, String(request.dist));
    if (request.freeze) {
      const name = String(request.freeze.name);
      if (!/^r6[a-z0-9]{2,24}$/.test(name)) throw new Error("freeze name must match r6 plus 2 to 24 lowercase letters or digits");
      const standard = JSON.parse(await readFile(standardFile, "utf8"));
      const overlays = Array.isArray(request.freeze.overlays) ? request.freeze.overlays.map(String) : standard.overlays;
      const home = resolve(trainer, "gauntlet/rounds/r5", name);
      dist = resolve(home, "dist");
      if (existsSync(resolve(home, "freeze.json")) && existsSync(resolve(dist, "index.html"))) {
        log.push("freeze reused");
      } else {
        if (existsSync(home)) throw new Error("that freeze name belongs to an interrupted build, ask again with a new name");
        const args = ["gauntlet/tools/freeze.py", name, ...overlays.flatMap((dir) => ["--overlay", dir]), "--engine", String(request.freeze.engine ?? standard.engine)];
        const built = await run("python3", args, trainer, {}, 420000);
        await writeFile(resolve(outDir, "freeze.log"), built.out + built.err);
        log.push("freeze exit " + built.code);
        if (built.code !== 0) throw new Error("freeze failed, read freeze.log");
      }
    }
    if (!dist.startsWith(builds) || !existsSync(resolve(dist, "index.html"))) throw new Error("dist must be a built folder under gauntlet/rounds: " + request.dist);
    const stepsFile = resolve(outDir, "steps.json");
    await writeFile(stepsFile, JSON.stringify(request.steps.map((step) => confine(step, outDir))));
    const drive = await run("node", ["gauntlet/tools/drive.mjs", "app", stepsFile], trainer, { GAUNTLET_DIST: dist }, 420000);
    await writeFile(resolve(outDir, "run.jsonl"), drive.out);
    await writeFile(resolve(outDir, "drive.err"), drive.err);
    log.push("drive exit " + drive.code);
    ok = drive.code === 0;
  } catch (error) {
    log.push("error " + String(error));
  }
  log.push("seconds " + Math.round((Date.now() - started) / 1000));
  await writeFile(resolve(outDir, "log.txt"), log.join("\n"));
  await writeFile(resolve(outDir, "done.json"), JSON.stringify({ ok, files: await readdir(outDir) }));
  console.log(new Date().toTimeString().slice(0, 8), id, ok ? "ok" : "failed", log.join(" | "));
}

for (const name of await readdir(taken)) {
  const id = basename(name, ".json");
  const age = Date.now() - (await stat(resolve(taken, name))).mtimeMs;
  if (name.endsWith(".json") && age < 20 * 60 * 1000 && !existsSync(resolve(results, id, "done.json"))) {
    await rename(resolve(taken, name), resolve(requests, name));
    console.log("requeued", id);
  }
}
console.log("eyes2 watching", requests);
const active = new Set();
for (;;) {
  const files = (await readdir(requests)).filter((n) => n.endsWith(".json")).sort();
  const limit = Number(JSON.parse(await readFile(standardFile, "utf8")).parallel ?? 2);
  for (const file of files) {
    if (active.size >= limit) break;
    const id = basename(file, ".json").replace(/[^a-zA-Z0-9_-]/g, "_");
    await rename(resolve(requests, file), resolve(taken, id + ".json"));
    const job = serve(file).finally(() => active.delete(job));
    active.add(job);
  }
  await new Promise((r) => setTimeout(r, 1000));
}
