import { readFile, writeFile, readdir, mkdir, rename, cp, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { resolve, basename } from "node:path";
import { spawn } from "node:child_process";

const trainer = resolve(process.argv[2]);
const scratch = resolve(process.argv[3]);
const requests = resolve(trainer, ".eyes/requests");
const results = resolve(trainer, ".eyes/results");
const taken = resolve(trainer, ".eyes/taken");
await mkdir(requests, { recursive: true });
await mkdir(results, { recursive: true });
await mkdir(taken, { recursive: true });

const run = (cmd, args, cwd, env, limitMs) =>
  new Promise((done) => {
    const child = spawn(cmd, args, { cwd, env: { ...process.env, ...env } });
    let out = "";
    const timer = setTimeout(() => child.kill("SIGKILL"), limitMs);
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("close", (code) => {
      clearTimeout(timer);
      done({ code, out });
    });
  });

const copyIfThere = async (from, to) => {
  if (existsSync(from)) await cp(from, to, { recursive: true, force: true });
};

async function serve(file) {
  const id = basename(file, ".json").replace(/[^a-zA-Z0-9_-]/g, "_");
  const outDir = resolve(results, id);
  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });
  const log = [];
  let ok = false;
  try {
    const request = JSON.parse(await readFile(resolve(requests, file), "utf8"));
    await rename(resolve(requests, file), resolve(taken, id + ".json"));
    const steps = (Array.isArray(request) ? request : request.steps).slice(0, 400).map((step) => (step.do === "shot" ? { ...step, path: resolve(outDir, basename(String(step.path))) } : step));
    const wantsVideo = !Array.isArray(request) && request.video === true;
    for (const name of await readdir(resolve(trainer, "art/out")).catch(() => [])) if (/\.(glb|json|hdr|png|jpg|ktx2|ogg|wav|mp3)$/.test(name)) await cp(resolve(trainer, "art/out", name), resolve(trainer, "app/public/assets", name), { force: true });
    const fragments = resolve(trainer, "art/out/manifest.d");
    if (existsSync(fragments)) {
      const target = resolve(trainer, "app/public/assets/manifest.json");
      const manifest = JSON.parse(await readFile(target, "utf8"));
      for (const name of (await readdir(fragments)).filter((n) => n.endsWith(".json")).sort()) Object.assign(manifest.assets, JSON.parse(await readFile(resolve(fragments, name), "utf8")).assets ?? {});
      await writeFile(target, JSON.stringify(manifest, null, 1));
    }
    await copyIfThere(resolve(trainer, "engine-wasm/pkg/forever_trainer_engine.js"), resolve(trainer, "app/public/engine/forever_trainer_engine.js"));
    await copyIfThere(resolve(trainer, "engine-wasm/pkg/forever_trainer_engine_bg.wasm"), resolve(trainer, "app/public/engine/forever_trainer_engine_bg.wasm"));
    await copyIfThere(resolve(trainer, "profile/profile.json"), resolve(trainer, "app/public/profile/profile.json"));
    const dist = resolve(scratch, "eyes_dist_" + id);
    const build = await run("pnpm", ["exec", "vite", "build", "--outDir", dist, "--emptyOutDir"], resolve(trainer, "app"), {}, 120000);
    log.push("build exit " + build.code, build.out.slice(-1500));
    if (build.code === 0) {
      const stepsFile = resolve(outDir, "steps.json");
      await writeFile(stepsFile, JSON.stringify(steps));
      const videoDir = resolve(scratch, "eyes_video_" + id);
      const drive = await run("node", ["gauntlet/tools/drive.mjs", "app", stepsFile, ...(wantsVideo ? [videoDir] : [])], trainer, { GAUNTLET_DIST: dist }, 240000);
      log.push("drive exit " + drive.code);
      await writeFile(resolve(outDir, "drive.out"), drive.out);
      if (wantsVideo && existsSync(videoDir)) {
        const clip = (await readdir(videoDir)).find((n) => n.endsWith(".webm"));
        if (clip) {
          const mp4 = resolve(outDir, "video.mp4");
          const conv = await run("ffmpeg", ["-v", "error", "-y", "-i", resolve(videoDir, clip), "-r", "25", "-c:v", "libx264", "-crf", "20", "-pix_fmt", "yuv420p", "-an", mp4], trainer, {}, 120000);
          log.push("video exit " + conv.code);
        }
        await rm(videoDir, { recursive: true, force: true });
      }
      ok = drive.code === 0;
    }
    await rm(dist, { recursive: true, force: true });
  } catch (error) {
    log.push("error " + String(error));
  }
  await writeFile(resolve(outDir, "log.txt"), log.join("\n"));
  await writeFile(resolve(outDir, "done.json"), JSON.stringify({ ok, files: await readdir(outDir) }));
  console.log(new Date().toTimeString().slice(0, 8), id, ok ? "ok" : "failed");
}

console.log("eyes watching", requests);
for (;;) {
  const files = (await readdir(requests)).filter((n) => n.endsWith(".json")).sort();
  for (const file of files) await serve(file);
  await new Promise((r) => setTimeout(r, 1500));
}
