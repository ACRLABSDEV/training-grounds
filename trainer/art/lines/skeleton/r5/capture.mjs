import assert from 'node:assert/strict'
import { join } from 'node:path'
import { proof, save } from './scene.mjs'

const [pass] = process.argv.slice(2)
assert(/^[a-z0-9_-]+$/i.test(pass))
const out = join(proof, pass)
const steps = []
const step = (action, data = {}) => steps.push({ do: action, quiet: true, ...data })
const evaluate = js => step('eval', { js })
const capture = (name, action = '') => {
  evaluate(`(() => {
    const p=__trainer
    ${action}
    const a=p.scene(), s=p.state()
    return {name:"${name}",phase:s?.phase,t:a.time,height:a.rigHeight,clips:a.clips,
      poses:a.poses,standIn:a.standIn,camera:a.camera,player:a.player,target:a.target,
      sockets:a.sockets,bones:a.bones,tips:a.tips,stats:p.stats()}
  })()`)
  step('shot', { path: join(out, name + '.png') })
}
step('open', { query: '?duration=30' })
step('viewport', { w: 1728, h: 1117 })
evaluate('__trainer.freeze(true); true')
step('start', { mode: 'manual', seed: 7 })
capture('ready', 'p.step(.5)')
step('realkey', { k: 'Meta+1' })
step('realkey', { k: 'Digit2' })
capture('charge', 'p.step(.25)')
capture('arrive', 'p.step(.25)')
capture('fight', 'p.step(.83)')
step('keydown', { k: 'KeyD' })
step('realkey', { k: 'Space' })
capture('jump', 'p.step(.4)')
step('keyup', { k: 'KeyD' })
capture('land', 'p.step(.5)')
capture('results', 'p.step(35);p.step(3)')
step('start', { mode: 'manual', seed: 7 })
step('realkey', { k: 'Meta+1' })
step('realkey', { k: 'Digit2' })
evaluate('const p=__trainer; p.step(.55); p.step(3); p.hud(false); p.view("play"); p.pose("target","idle",0); true')
step('viewport', { w: 3456, h: 2234 })
for (const [name, clip, time] of [
  ['guard', 'idle_combat', 0], ['idle', 'idle_combat', .5],
  ['main', 'attack_mh', .25], ['off', 'attack_oh', .25], ['spin', 'whirlwind', .4],
]) capture(name, `p.pose("warrior","${clip}",${time})`)
step('viewport', { w: 1728, h: 1117 })
for (const view of ['side', 'back', 'front', 'close'])
  capture(view, `p.pose("warrior","idle_combat",.5);p.view("warrior_${view}")`)
save(pass + '/steps.json', steps)
