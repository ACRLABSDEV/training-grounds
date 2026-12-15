import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { legend } from './outline.mjs'
import { json, proof, trainer } from './scene.mjs'

const names = Object.keys(legend)
const width = 380
const height = 370
const lin = Array.from({ length: 256 }, (_, i) => {
  const x = i / 255
  return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4
})
const curve = v => v > .008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116
const lab = (rgb, n) => {
  const r = lin[rgb[n * 3]], g = lin[rgb[n * 3 + 1]], b = lin[rgb[n * 3 + 2]]
  const x = curve((.4124 * r + .3576 * g + .1805 * b) / .95047)
  const y = curve(.2126 * r + .7152 * g + .0722 * b)
  const z = curve((.0193 * r + .1192 * g + .9505 * b) / 1.08883)
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
}

function describe(rows) {
  const percentile = (key, p) => rows.map(r => r[key]).sort((a, b) => a - b)[Math.floor(p * rows.length)]
  return {
    count: rows.length, medianAbsoluteDeltaL: percentile('dl', .5), medianDeltaE: percentile('de', .5),
    p10DeltaE: percentile('de', .1), fractionBelow10: rows.filter(s => s.de < 10).length / rows.length,
  }
}

export function boundary(path, pixels) {
  assert.equal(pixels.length, width * height)
  const rgb = execFileSync('magick', ['-limit', 'thread', '2', path, '-crop',
    width + 'x' + height + '+' + (1728 - width / 2) + '+' + (1117 - height / 2),
    '+repage', '-depth', '8', 'rgb:-'])
  assert.equal(rgb.length, width * height * 3)
  const values = {}
  for (let i = 0; i < pixels.length; ++i) {
    if (pixels[i] < 2 || i % width < 2 || i % width > width - 3 || i < 2 * width || i >= (height - 2) * width) continue
    for (const step of [1, -1, width, -width]) {
      const outside = pixels[i + step]
      if (outside > 1 || pixels[i - step] < 2 || pixels[i + 2 * step] !== outside) continue
      const insideLab = lab(rgb, i - step)
      const outsideLab = lab(rgb, i + 2 * step)
      const [l, a, b] = insideLab.map((c, k) => c - outsideLab[k])
      const sample = { dl: Math.abs(l), de: Math.hypot(l, a, b) }
      const name = names[pixels[i]]
      const where = outside ? 'target' : 'scene'
      const buckets = [where, where + '.' + name]
      if (['head', 'hair', 'ear', 'ivory'].includes(name)) buckets.push(where + '.headAndHair')
      for (const bucket of buckets) (values[bucket] ??= []).push(sample)
    }
  }
  return Object.fromEntries(Object.entries(values).map(([k, v]) => [k, describe(v)]))
}

export function comparison(pass, metrics) {
  const game = json(join(trainer, 'art/lines/skeleton/r4/independent/landmarks.json')).observations
  const previous = json(join(proof, 'trial02/runtime.json'))
  const args = ['-limit', 'thread', '2']
  const tile = (path, x, y, height) => {
    const size = Math.round(height * 2)
    const region = size + 'x' + size + '+' + Math.round(x - height) + '+' + Math.round(y - height / 2)
    args.push('(', path, '-crop', region, '+repage', '-resize', '288x288', ')')
  }
  for (const [i, name] of ['idle', 'main'].entries()) {
    const ref = game[i]
    args.push('(')
    tile(join(trainer, ref.path), ref.headCenterX, ref.crownY, ref.heightPx)
    for (const [label, data] of [['trial02', previous], [pass, metrics]]) {
      const pose = data[name].projected3456
      const file = name === 'idle' ? 'play2x_idle_combat_050.png' : 'play2x_attack_mh_025.png'
      tile(join(proof, '..', 'stage', label, file), 1728, pose.bounds.head[1], pose.height)
    }
    args.push('+append', ')')
  }
  return execFileSync('magick', [...args, '-append', '-depth', '8', 'png24:-'], { maxBuffer: 2000000 })
}
