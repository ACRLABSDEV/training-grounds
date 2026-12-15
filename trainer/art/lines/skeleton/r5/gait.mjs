import { join, relative, resolve } from 'node:path'
import { assembled, fragments, glb, hold, save, staged, trainer } from './scene.mjs'
import { compare, deform, legend, mask, montage, play } from './outline.mjs'

const [pass, folder = staged, locomotion = folder] = process.argv.slice(2)
const dir = resolve(folder)
const travel = resolve(locomotion)
const manifest = fragments(dir, ['skeleton', 'body', 'armor', 'clips', 'locomotion'])
if (dir !== travel) manifest.warriorLocomotion = fragments(travel, ['locomotion']).warriorLocomotion
const models = {}
for (const key of ['warriorBody', 'warriorArmor', 'warriorClips', 'warriorLocomotion', 'weapons'])
  models[key] = await glb(join(key === 'warriorLocomotion' ? travel : dir, manifest[key].path))
const actor = await assembled(dir, manifest, models)
const settings = { distance: 12.65 * 2.686635, height: .664 * 2.686635, pitch: .3855, yaw: .415 }
const camera = play(settings)
const empty = mask([], camera)
const inputs = Object.fromEntries(Object.entries(models).map(([key, model]) => [key, model.sha256]))
const poses = {}
const stats = []
for (const name of ['idle_combat', 'prepull_idle', 'run', 'walk', 'strafe_l', 'strafe_r', 'backpedal', 'turn_l', 'jump', 'charge']) {
  const clip = actor.clips.find(a => a.name === name)
  const values = poses[name] = []
  const row = []
  for (let i = 0; i < 8; i++) {
    const time = i * clip.duration / (['jump','charge'].includes(name) ? 7 : 8)
    const reset = hold(actor.root, clip, time)
    const { pixels, metrics: m } = compare(mask(deform(actor.root), camera), empty)
    const { head, feet, hand_l, hand_r, shoulder } = m.bounds
    const gloveWidth = Math.max(hand_l[2], hand_r[2]) - Math.min(hand_l[0], hand_r[0])
    const height = feet[3] - head[1]
    const shoulderWidth = shoulder[2] - shoulder[0]
    const { mace, axe, legs, ear, ivory } = m.count
    row.push(pixels)
    values.push({ time, height, gloveWidth, shoulderWidth, width: m.width, heightWidth: height / m.width,
      heightGlove: height / gloveWidth, heightShoulder: height / shoulderWidth, lowGlove: m.lowGlove,
      mace, axe, legs, ear, ivory })
    reset()
  }
  save(pass + '/gait/' + name + '.png', montage(row, 4))
  const med = key => {
    const list = values.map(row => row[key]).sort((a, b) => a - b)
    return +((list[3] + list[4]) / 2).toFixed(3)
  }
  stats.push({ name, height: med('height'), width: med('width'), gloves: med('gloveWidth'), HW: med('heightWidth'),
    HS: med('heightShoulder'), low: med('lowGlove'), mace: med('mace'), axe: med('axe'), legs: med('legs') })
}
console.table(stats)
save(pass + '/gait/measurements.json', { inputs, directory: relative(trainer, dir), travel: relative(trainer, travel), legend, settings, stats, poses })
