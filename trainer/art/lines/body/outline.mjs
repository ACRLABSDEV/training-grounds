import assert from "node:assert/strict"
import { writeFileSync } from "node:fs"
import { join } from "node:path"
import { assembled, fragments, glb, hold, json, staged, trainer } from "../skeleton/r5/scene.mjs"
import { compare, deform, legend, mask, montage, play } from "../skeleton/r5/outline.mjs"

const folder = join(trainer, "gauntlet/rounds/r5/body/pass4")
const manifest = fragments(staged, ["skeleton", "body", "armor", "clips", "locomotion"])
const models = {}
const hashes = {}
for (const key of ["warriorBody", "warriorArmor", "warriorClips", "warriorLocomotion", "weapons"]) {
  const model = await glb(join(staged, manifest[key].path))
  assert.equal(model.bytes, manifest[key].bytes)
  models[key] = model
  hashes[key] = model.sha256
}
assert.equal(manifest.warriorArmor.bodySha256, hashes.warriorBody)
const actor = await assembled(staged, manifest, models)
const height = json(join(staged, manifest.skeleton.path)).height
const settings = { height: .664 * height, distance: 12.65 * height, pitch: .3855, fov: 54 }
const yaws = [0, .415, -.415]
const looks = yaws.map(yaw => play({ ...settings, yaw }))
const floor = mask([], looks[0])
const frames = [
  ["idle_combat", .5], ["attack_mh", .25], ["attack_mh", 13 / 30],
  ["attack_oh", 13 / 30], ["whirlwind", .4], ["battle_shout", .25],
  ["charge", .15], ["run", .18], ["jump", .42],
]
const strips = [[], [], []]
const poses = []
for (const [name, seconds] of frames) {
  const clip = actor.clips.find(clip => clip.name === name)
  const release = hold(actor.root, clip, seconds)
  const geometry = deform(actor.root)
  const views = looks.map((camera, index) => {
    const { metrics, pixels } = compare(mask(geometry, camera), floor)
    const { ear, ivory, hair } = metrics.count
    const { width, height, heightWidth, dressedHeads, lowGlove, earEdge, ivoryEdge } = metrics
    strips[index].push(pixels)
    return { yaw: yaws[index], width, height, heightWidth, dressedHeads, lowGlove, ear, ivory, hair, earEdge, ivoryEdge }
  })
  poses.push({ name, seconds, views })
  release()
}
const atPlay = poses.map(({ name, views }) => ({ name, ...views[1] }))
console.table(atPlay)
const round = (_, value) => typeof value === "number" ? +value.toFixed(6) : value
const report = JSON.stringify({ hashes, settings, legend, poses }, round, 2)
writeFileSync(join(folder, "outline.json"), report + "\n")
writeFileSync(join(folder, "play-outline.png"), montage(strips[1], 3))
writeFileSync(join(folder, "angles.png"), montage(strips.flatMap(row => [row[0], row[1], row[8]]), 3))
