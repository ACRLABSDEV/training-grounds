import { strict as assert } from "node:assert"
import { spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { readFileSync, writeFileSync } from "node:fs"
import { registerHooks } from "node:module"
import { resolve } from "node:path"
import { test } from "node:test"
import type { SkinnedMesh, Vector3 } from "../../../app/node_modules/@types/three"
import type { CombatEvent, GearEntry, Snapshot } from "../../../contracts/engine"
import type { WarriorSetup } from "../../../contracts/scene"

const root = resolve(import.meta.dirname, "../../..")
const files = (name: string) => resolve(import.meta.dirname, "r4/haste-" + name)
const T: typeof import("../../../app/node_modules/@types/three") = await import(
  resolve(root, "app/node_modules/three/build/three.module.js")
)
const { GLTFLoader }: typeof import("../../../app/node_modules/@types/three/examples/jsm/loaders/GLTFLoader") =
  await import(resolve(root, "app/node_modules/three/examples/jsm/loaders/GLTFLoader.js"))
const baseline = process.argv.includes("--baseline")
const fit = process.argv.includes("--fit")
const capture = process.argv.includes("--targets")
const holdMs = Number(process.argv.find((s) => s.startsWith("--hold="))?.split("=")[1] ?? 0)
const specials = ["bloodthirst", "execute", "hamstring", "sunder_armor"]
const asset = (name: string) => {
  if (["warrior_clips.glb", "manifest.d/clips.json"].includes(name)) {
    if (fit) return files("fit." + name.split(".").at(-1))
    if (baseline) return resolve(import.meta.dirname, "r4/base", name.split("/").at(-1)!)
  }
  return resolve(root, "art/out", name)
}
const read = (name: string) => JSON.parse(readFileSync(name, "utf8"))
const profile: { gear: { trainer: GearEntry[] }; talents: { trainer: { string: string } } } = read(
  resolve(root, "profile/profile.json"),
)
const manifest = Object.assign(
  {},
  ...["clips", "armor", "body", "target"].map((f) => read(asset("manifest.d/" + f + ".json")).assets),
)
const { clips } = manifest.warriorClips
const animationData = readFileSync(asset(manifest.warriorClips.path))
const probeMS = process.argv.includes("--sweep") ? Array.from({ length: 23 }, (_, i) => 32 - 2 * i) : []
const pkg = resolve(root, "engine-wasm/pkg/forever_trainer_engine")
const wasm = await import(pkg + ".js")
wasm.initSync({ module: readFileSync(pkg + "_bg.wasm") })
registerHooks({
  resolve(id, ctx, next) {
    return next(
      id.startsWith(".") && ctx.parentURL?.includes("/app/src/") && !id.split("/").at(-1)!.includes(".")
        ? id + ".ts"
        : id,
      ctx,
    )
  },
})
const { wrap } = await import("../../../app/src/engine/wasmEngine.ts")
const { animation } = await import("../../../app/src/scene/animation.ts")
const { warrior } = await import("../../../app/src/scene/warrior.ts")
const { target } = await import("../../../app/src/scene/target.ts")
const engine = wrap(wasm)
const dt = 1 / 60
const sides = ["main", "off"] as const
type Hand = (typeof sides)[number]
const columns = [
  "jointDeg",
  "legDeg",
  "torsoDeg",
  "wristStepMM",
  "headStepMM",
  "hipStepMM",
  "toeMaxMM",
  "toeMinMM",
] as const
type Row = Record<(typeof columns)[number], number> & { f: number; fastest: string; pair: boolean; spin: boolean }

const digest = (path: string) => createHash("sha256").update(readFileSync(path)).digest("hex")
const hashes: Record<string, string> = {
  playback: digest(resolve(root, "app/src/scene/animation.ts")),
  wasm: digest(pkg + "_bg.wasm"),
  fragment: digest(asset("manifest.d/clips.json")),
}
async function model(key: string) {
  const data = key === "warriorClips" ? animationData : readFileSync(asset(manifest[key].path))
  const hash = createHash("sha256").update(data).digest("hex")
  if (key in hashes) assert.equal(hash, hashes[key], key + " changed during run")
  hashes[key] = hash
  const end = 20 + data.readUInt32LE(12)
  const doc = JSON.parse(data.toString("utf8", 20, end))
  if (doc.images) {
    delete doc.images
    delete doc.materials
    delete doc.textures
    for (const m of doc.meshes) for (const p of m.primitives) delete p.material
    const header = JSON.stringify(doc)
    assert.ok(Buffer.byteLength(header) <= end - 20)
    data.fill(32, 20, end)
    data.write(header, 20)
  }
  const result = await new GLTFLoader().parseAsync(
    data.buffer.slice(data.byteOffset, data.byteOffset + data.length),
    "",
  )
  return result
}

function record(fast: boolean) {
  const config = engine.defaultConfig("troll")
  config.encounter.duration = 24
  config.encounter.variation = 0
  if (fast) {
    config.gear.find((g) => g.slot === "mainHand")!.id = 14555
    config.gear.find((g) => g.slot === "offHand")!.id = 13368
  } else {
    config.gear = profile.gear.trainer
      .filter((g) => g.id > 0)
      .map(({ slot, id, enchant }) => ({ slot, id, enchant }))
    config.talents = profile.talents.trainer.string
  }
  const session = engine.createSession(config, 5, "autopilot")
  const ready = session.snapshot()
  session.start()
  const frames = Array.from({ length: 1439 }, (_, i) => ({
    f: i + 1,
    events: session.advance(dt),
    snapshot: session.snapshot(),
  }))
  session.dispose()
  const timers = Object.fromEntries(
    sides.map((h) => [h, Math.min(...frames.map((r) => r.snapshot.swing[h]!.total))]),
  )
  const count = { main: 0, off: 0 }
  const hits = frames.flatMap(({ events, f }) =>
    events.flatMap((e) => {
      if (e.kind !== "damage" || !e.hand || !["mh_white", "oh_white", "heroic_strike"].includes(e.source))
        return []
      const hand = e.hand
      const id = e.source === "heroic_strike" ? e.source : clipsFor(hand)[count[hand]++ % 3]
      return [{ f, hand, id, t: e.t, outcome: e.outcome, damaging: e.amount > 0 }]
    }),
  )
  const pairs = hits.slice(1).flatMap((b, i) => {
    const a = hits[i]
    return a.hand !== b.hand && b.t - a.t < 0.09 ? [{ a: a.f, b: b.f, ms: (b.t - a.t) * 1000 }] : []
  })
  const shortestGaps = Object.fromEntries(
    sides.map((hand) => {
      const strikes = hits.filter((h) => h.hand === hand)
      const gaps = strikes.slice(1).map((h, i) => h.t - strikes[i].t)
      return [hand, Math.min(...gaps)]
    }),
  )
  return { frames, gear: config.gear, ready, timers, shortestGaps, hits, pairs }
}
const clipsFor = (hand: Hand) =>
  Object.keys(clips)
    .filter((k) => clips[k].group === (hand === "main" ? "attack_mh" : "attack_oh"))
    .sort()
const vec = () => new T.Vector3()
const deg = T.MathUtils.radToDeg
const feet = ["toes_l", "toes_r"]
const tracked = [...feet, "hand_l", "hand_r", "hips", "head"]
const camera = new T.PerspectiveCamera(60, 1728 / 1117, 0.08, 130)
camera.position.set(0, 1.2 + 18 * Math.sin(0.5), 0.9 + 18 * Math.cos(0.5))
camera.lookAt(0, 1.2, 0.9)
camera.updateMatrixWorld()
const screen = (v: Vector3) => {
  const p = v.clone().project(camera)
  return new T.Vector2((p.x * 864 * 160) / 267, (p.y * 558.5 * 170) / 283)
}

function stretchContact(clip: InstanceType<typeof T.AnimationClip>, ms: number) {
  if (!clip.name.startsWith("attack_") && ![...specials, "heroic_strike"].includes(clip.name)) return
  const c = clips[clip.name].markers.contact
  const extra = ms / 1000
  const rate = (clip.duration - c - extra) / (clip.duration - c)
  assert.ok(rate > 0)
  for (const channel of clip.tracks) {
    const i = Math.round(c * 30)
    const stride = channel.getValueSize()
    const values = [...channel.values]
    const times = [...channel.times].map((t, k) => (k <= i ? t : c + extra + (t - c) * rate))
    assert.ok(Math.abs(times[i] - c) < 1e-5)
    values.splice((i + 1) * stride, 0, ...values.slice(i * stride, (i + 1) * stride))
    times.splice(i + 1, 0, c + extra)
    if (stride > 4) {
      values.fill(0, (i + 1) * stride - stride / 3, (i + 1) * stride + stride / 3)
      for (let j = i + 1; j < times.length; j++)
        for (let k = 0; k < stride; k++)
          if (k < stride / 3 || k >= (2 * stride) / 3) values[j * stride + k] /= rate
    }
    channel.times = Float32Array.from(times)
    channel.values = Float32Array.from(values)
  }
}

async function replay(
  trial: string,
  recording: ReturnType<typeof record>,
  gear: GearEntry[],
  scan: boolean,
  noOffset = false,
  hold = 0,
) {
  const { frames, ready, timers, shortestGaps, pairs } = recording
  const hits = structuredClone(recording.hits)
  const setup = {
    scene: new T.Scene(),
    assets: { manifest, model, rig: async () => read(asset("skeleton.json")) },
    loadout: { gear, twoHand: false, shield: false },
  } as unknown as WarriorSetup
  const actor = await warrior(setup)
  if (hold) actor.clips.forEach((clip) => stretchContact(clip, hold))
  const assets = noOffset ? { ...setup.assets, manifest: { ...manifest, target: undefined } } : setup.assets
  const player = animation({ ...setup, assets, warrior: actor })
  const dummy = await target({ ...setup, warrior: actor, animation: player })
  const { bones } = actor
  assert.equal(bones.size, 74)
  assert.ok(!actor.standIn && !dummy.standIn)
  const weapons = Object.fromEntries(
    sides.map((h) => {
      const slot = gear.find((g) => g.slot === h + "Hand")!
      const name = manifest.weapons.models[slot.id]
      return [h, actor.sockets[h === "main" ? "hand_r" : "hand_l"]!.getObjectByName(name)!]
    }),
  )
  const names = sides.map((h) => weapons[h].name)
  const mesh = dummy.root.getObjectByProperty("isSkinnedMesh", true) as SkinnedMesh
  assert.equal(mesh.skeleton.bones.length, 15)
  const rows: Row[] = []
  const at = (name: string) => vec().setFromMatrixPosition(bones.get(name)!.matrixWorld)
  const snaps = new Map()
  const restHits: { f: number; id: string; hand: Hand }[] = []
  const probes: Record<string, number[][]> = {}
  function sample(f: number) {
    const matrices = mesh.skeleton.bones.map((b, i) =>
      mesh.matrixWorld
        .clone()
        .multiply(mesh.bindMatrixInverse)
        .multiply(b.matrixWorld)
        .multiply(mesh.skeleton.boneInverses[i])
        .multiply(mesh.bindMatrix)
        .toArray(),
    )
    snaps.set(f, { matrices, hands: Object.fromEntries(sides.map((h) => [h, weapons[h].matrixWorld.toArray()])) })
  }
  if (scan && trial === "profile") {
    const check = animation({ ...setup, warrior: actor })
    for (const hand of sides)
      for (const id of [...clipsFor(hand), ...(hand === "main" ? ["heroic_strike", ...specials] : [])]) {
        const f = -100 + restHits.length * 5
        restHits.push({ f, id, hand })
        for (const d of [-1, 0, 1, 2]) {
          check.pose(id, clips[id].markers.contact + d / 30)
          setup.scene.updateMatrixWorld(true)
          sample(f + d)
        }
        if (probeMS.length)
          probes[id] = probeMS.map((ms) => {
            check.pose(id, clips[id].markers.contact - ms / 1000)
            setup.scene.updateMatrixWorld(true)
            return weapons[hand].matrixWorld.toArray()
          })
      }
    check.pose("idle_combat", 0)
  }
  const old = new Map()
  const poses = new Map()
  const anchors = new Map()
  const footDist = (name: string) => at(name).distanceTo(anchors.get(name)) * 1000
  const step = (name: string) => at(name).distanceTo(poses.get(name)) * 1000
  const selected = new Set(hits.flatMap(({ f }) => [-1, 0, 1, 2].map((d) => f + d)))
  const abilities: { f: number; id: string; hand: Hand; damaging: boolean; t: number }[] = []
  const inPair = (f: number) => pairs.some(({ a, b }) => a - 5 <= f && f <= b + 5)
  const spins = frames
    .filter(({ events }) => events.some((e) => e.kind === "cast" && e.command === "whirlwind"))
    .map((i) => i.f)
  for (let f = -178; f <= frames.length; f++) {
    const { snapshot, events }: { snapshot: Snapshot; events: CombatEvent[] } = frames[f - 1] ?? {
      snapshot: ready,
      events: [],
    }
    const time = 3 + (f - 1) * dt
    const frame = {
      time,
      dt,
      snapshot,
      events: events.map((e) => ({ ...e, contactTime: time })),
      frozen: false,
      hudVisible: true,
    }
    player.update(frame)
    for (const e of player.contacts) {
      if (e.kind !== "damage" || !specials.includes(e.source) || e.amount <= 0) continue
      const due = f + Math.ceil((e.contactTime - time) / dt - 1e-7)
      if (due + 2 > frames.length) continue
      abilities.push({ f: due, id: e.source, hand: "main", damaging: true, t: e.t })
      for (const delta of [-1, 0, 1, 2]) selected.add(due + delta)
    }
    dummy.update(frame)
    setup.scene.updateMatrixWorld(true)
    const pair = inPair(f)
    const spin = spins.some((i) => i <= f && f <= i + 32)
    let fastest = "",
      jointDeg = 0,
      legDeg = 0,
      torsoDeg = 0
    for (const [name, b] of bones) {
      const q = b.quaternion
      assert.ok(Number.isFinite(q.lengthSq()) && Math.abs(q.lengthSq() - 1) < 1e-4)
      if (old.has(name)) {
        const angle = deg(old.get(name).angleTo(q))
        if (angle > jointDeg) {
          jointDeg = angle
          fastest = name
        }
        if (/^(thigh|shin|foot|toes)_/.test(name)) legDeg = Math.max(legDeg, angle)
        if (/^(hips|spine|head|neck)/.test(name)) torsoDeg = Math.max(torsoDeg, angle)
      }
      old.set(name, q.clone())
    }
    if (f === -178) for (const name of feet) anchors.set(name, at(name))
    if (f > 0) {
      const row = {
        f,
        fastest,
        jointDeg,
        legDeg,
        torsoDeg,
        pair,
        spin,
        wristStepMM: Math.max(step("hand_l"), step("hand_r")),
        headStepMM: step("head"),
        hipStepMM: step("hips"),
        toeMaxMM: Math.max(...feet.map(footDist)),
        toeMinMM: Math.min(...feet.map(footDist)),
      }
      rows.push(row)
      if (hits.some((r) => r.f === f)) {
        for (const hit of hits.filter((r) => r.f === f)) {
          assert.ok(
            player.contacts.some(
              (e) =>
                e.kind === "damage" &&
                e.t === hit.t &&
                e.hand === hit.hand &&
                Math.abs(e.contactTime - time) < 1e-7,
            ),
          )
          const w = weapons[hit.hand]
          const tip = manifest.weapons.trails[w.name].trail_tip
          const radius = screen(vec().fromArray(tip).applyMatrix4(w.matrixWorld)).distanceTo(screen(at("hips")))
          Object.assign(hit, { criticTipFromHipsPX: radius })
        }
      }
      if ((scan || capture) && selected.has(f)) sample(f)
    }
    for (const name of tracked) poses.set(name, at(name))
  }
  if (capture && ["profile", "speedOnProfile"].includes(trial)) {
    const contacts = [...hits, ...abilities]
      .filter((h) => h.damaging)
      .map((h) => ({ ...h, matrices: snaps.get(h.f).matrices }))
    writeFileSync(
      files((trial === "profile" ? "profile" : "fast") + "-targets.json"),
      JSON.stringify({ hashes, contacts }),
    )
  }
  let isolated: Record<string, { static: number[] }> | undefined
  let contacts: ((typeof hits)[number] & { pairsAtMinus1OnPlus1Plus2?: number[] })[] = hits
  let abilityContacts: ((typeof abilities)[number] & { pairsAtMinus1OnPlus1Plus2?: number[] })[] = abilities
  if (scan) {
    const result = spawnSync(
      "blender",
      [
        "-b",
        "--factory-startup",
        "--python-exit-code",
        "1",
        "-P",
        resolve(import.meta.dirname, "r4/haste-contact.py"),
      ],
      {
        input: JSON.stringify({
          names,
          hits: [...hits, ...abilities, ...restHits],
          frames: Object.fromEntries(snaps),
          probes,
          probeMS,
        }),
        encoding: "utf8",
      },
    )
    if (result.status !== 0) throw new Error(result.stderr + result.stdout)
    const { overlaps, fit } = JSON.parse(result.stdout.split("CONTACT ")[1].split("\n")[0])
    contacts = hits.map((hit, i) => ({ ...hit, pairsAtMinus1OnPlus1Plus2: overlaps[i] }))
    abilityContacts = abilities.map((hit, i) => ({ ...hit, pairsAtMinus1OnPlus1Plus2: overlaps[i + hits.length] }))
    if (restHits.length) {
      const rest = overlaps.slice(hits.length + abilities.length)
      isolated = Object.fromEntries(restHits.map(({ id }, i) => [id, { static: rest[i], ...fit[id] }]))
      console.log("Genuine clip on static target at 30 Hz", isolated)
    }
  }
  const metrics = (subset: Row[]) =>
    Object.fromEntries(
      columns.map((k) => {
        const top = subset.reduce((best, r) => (r[k] > best[k] ? r : best))
        return [k, { peak: top[k], at: top.f, ...(k === "jointDeg" ? { bone: top.fastest } : {}) }]
      }),
    )
  const close = rows.filter((r) => r.pair)
  const fair = rows.filter((r) => !r.spin && r.f > 35)
  function tally(events: { damaging: boolean; pairsAtMinus1OnPlus1Plus2?: number[] }[]) {
    if (!scan) return
    const frames = events.filter((h) => h.damaging).map((h) => h.pairsAtMinus1OnPlus1Plus2!)
    return {
      damageEvents: frames.length,
      touching: [0, 1, 2, 3].map((i) => frames.filter((f) => f[i] > 0).length),
      deadlineAndNext: frames.filter((f) => f[1] && f[2]).length,
      anyOfFour: frames.filter((f) => f.some((n) => n > 0)).length,
    }
  }
  return {
    names,
    timers,
    shortestGaps,
    swingMesh: tally(contacts),
    abilityMesh: tally(abilityContacts),
    updates: rows.length,
    swings: hits.length,
    all: metrics(rows),
    withoutSpinOrOpening: metrics(fair),
    close: close.length ? metrics(close) : undefined,
    closeRows: close,
    pairs,
    isolated,
    contacts,
    abilityContacts,
  }
}

test("Fast and profile clocks on equipped Three.js playback", async () => {
  const fast = record(true),
    usual = record(false)
  const scan = process.argv.includes("--mesh") || probeMS.length > 0
  const runs: Record<string, Awaited<ReturnType<typeof replay>>> = {}
  const trials: [string, typeof fast, GearEntry[], boolean?, number?][] = [
    ["speed", fast, fast.gear],
    ["profile", usual, usual.gear],
    ["speedOnProfile", fast, usual.gear],
    ["profileWithoutPlaybackOffsets", usual, usual.gear, true],
  ]
  if (holdMs)
    trials.push(
      ["speedOnProfileZero", fast, usual.gear, true],
      ["profileWithHold", usual, usual.gear, true, holdMs],
      ["speedOnProfileWithHold", fast, usual.gear, true, holdMs],
    )
  for (const [name, clock, gear, reset, hold] of trials) {
    const run = await replay(name, clock, gear, scan, reset, hold)
    runs[name] = run
    console.log(
      name,
      run.names,
      run.timers,
      run.swings,
      "swings",
      run.pairs.length,
      "close pairs",
      run.all,
      run.close,
    )
    if (scan) console.log("Damaging swings", run.swingMesh, "abilities", run.abilityMesh)
  }
  if (scan) assert.equal(Object.keys(runs.profile.isolated ?? {}).length, 11)
  assert.equal(hashes.warriorClips, digest(asset(manifest.warriorClips.path)), "Clips changed during run")
  assert.equal(hashes.fragment, digest(asset("manifest.d/clips.json")), "Timing changed during run")
  const recording = { dt, seed: 5, mode: "autopilot", duration: 24, variation: 0, three: T.REVISION }
  writeFileSync(
    resolve(
      import.meta.dirname,
      "r4/haste" +
        (fit ? "-trial" : baseline ? "-base" : "") +
        (holdMs ? "-hold" + holdMs : "") +
        (probeMS.length ? "-sweep" : scan ? "-mesh" : "") +
        ".json",
    ),
    JSON.stringify(
      { hashes, recording, probeMS, holdMs, runs },
      (_, v) => (typeof v === "number" ? +v.toFixed(7) : v),
      2,
    ) + "\n",
  )
  assert.ok(fast.pairs.length > 0 && fast.hits.length > 40)
  assert.ok(fast.timers.main < 0.9 && fast.timers.off < 1)
  for (const hand of sides)
    for (const name of [...clipsFor(hand), ...(hand === "main" ? ["heroic_strike"] : [])]) {
      assert.ok(clips[name].length < fast.timers[hand], name)
    }
  for (const run of Object.values(runs)) {
    assert.ok(run.all.jointDeg.peak < 60, JSON.stringify(run.all.jointDeg))
    for (const [id, measurement] of Object.entries(run.isolated ?? {})) {
      const [before, contact] = measurement.static
      assert.equal(before, 0, id + " early overlap")
      assert.ok(contact > 0, id + " missed static contact")
    }
  }
})
