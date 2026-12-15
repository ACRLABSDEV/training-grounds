import assert from 'node:assert/strict'
import { T } from './scene.mjs'

const point = node => new T.Vector3().setFromMatrixPosition(node.matrixWorld)
const rotationError = (a, b) => a.clone().normalize().angleTo(new T.Quaternion().fromArray(b).normalize())
const places = (boneMap, guard) => {
  let angle = 0, distance = 0
  for (const [name, local] of Object.entries(guard)) {
    const bone = boneMap.get(name)
    angle = Math.max(angle, rotationError(bone.quaternion, local.rotation))
    if (local.translation) distance = Math.max(distance, bone.position.distanceTo(new T.Vector3().fromArray(local.translation)))
  }
  return { angle, distance }
}
function soles(root) {
  const samples = { l: [], r: [] }
  root.traverseVisible(mesh => {
    if (!mesh.isSkinnedMesh || !/^(armor_feet|Reef_feet|Reef_Claws)/.test(mesh.name)) return
    const { position } = mesh.geometry.attributes
    for (let i = 0; i < position.count; ++i) {
      const side = position.getX(i) > 0 ? 'l' : 'r'
      samples[side].push({ mesh, i })
    }
  })
  const v = new T.Vector3()
  return side => {
    let y = Infinity
    for (const { mesh, i } of samples[side]) {
      mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld)
      y = Math.min(y, v.y)
    }
    assert(Number.isFinite(y), 'Missing sole ' + side)
    return y
  }
}

export function exercise(actor, manifest, guard) {
  const { root, bones, sockets, rig, clips } = actor
  const summary = { samples: 0, plants: 0, maxGuardRad: 0, maxGuardMetres: 0, maxSocketError: 0,
    combatBallDrift: 0, gaitBallDrift: 0, chargeLocalDrift: 0, chargeUniformTravelDrift: 0 }
  summary.pairwise = { combat: 0, gait: 0, dash: 0 }
  const takes = {}
  const joins = {}
  const mixer = new T.AnimationMixer(root)
  const sole = soles(root)
  const sides = ['l', 'r']
  const tips = Object.fromEntries(sides.map(side => {
    const model = manifest.weapons.slots[side === 'r' ? 'mainHand' : 'offHand'].model
    const object = sockets['hand_' + side].getObjectByName(model)
    const marker = object.children.find(n => n.userData.role === 'trail_tip')
    assert(marker, model + ' trail tip not mounted')
    return [side, marker]
  }))
  const locals = Object.entries(rig.sockets).map(([key, socket]) => {
    const bone = bones.get(socket.bone)
    const world = new T.Vector3().fromArray(socket.position).applyMatrix4(root.matrixWorld)
    const local = world.applyMatrix4(bone.matrixWorld.clone().invert())
    return { key, bone, local }
  })
  for (const clip of clips) {
    const name = clip.name
    const combat = manifest.warriorClips.clips[name]
    const meta = combat ?? manifest.warriorLocomotion.clips[name]
    const rush = name === 'charge' || name === 'intercept'
    const action = mixer.clipAction(clip).setLoop(T.LoopOnce, 1)
    action.clampWhenFinished = true
    action.play()
    const speed = meta.metersPerSecond ?? 0
    const velocity = new T.Vector3().fromArray(meta.direction ?? [0, 0, 0]).multiplyScalar(-speed)
    const contacts = [meta.markers.contact, meta.markers.contact_oh].filter(Number.isFinite)
    const total = Math.ceil(clip.duration * 240)
    const ts = new Set(Array.from({ length: total + 1 }, (_, i) => i * clip.duration / total))
    const plants = []
    for (const side of sides) {
      for (let [start, end] of meta.plantWindows['foot_' + side]) {
        assert(start >= 0 && end >= start && end <= clip.duration + 1e-5, name + ' invalid plant interval')
        start = Math.min(start, clip.duration)
        end = Math.min(end, clip.duration)
        ts.add(start)
        ts.add(end)
        plants.push({ side, start, end, drift: 0, carried: 0 })
      }
    }
    for (const t of contacts) ts.add(Math.min(t, clip.duration))
    const take = takes[name] = { plants, markers: [] }
    const points = new Map(plants.map(plant => [plant, []]))
    const category = combat ? 'combat' : rush ? 'dash' : 'gait'
    summary.plants += plants.length
    for (const t of [...ts].sort((a, b) => a - b)) {
      summary.samples++
      root.rotation.y = Math.PI + (meta.yawPerSecond ?? 0) * t
      root.position.copy(velocity).multiplyScalar(rush ? 0 : t)
      mixer.setTime(t)
      root.updateMatrixWorld(true)
      if (t === 0 || t === clip.duration) {
        const begin = t === 0
        const isGuard = combat || rush || name === 'prepull_idle' || (begin ? name === 'jump' : name === 'land' || name === 'arrive')
        if ((name === 'jump' && !begin) || (name === 'land' && begin)) {
          joins[name] = Object.fromEntries([...bones].map(([id, node]) =>
            [id, { rotation: node.quaternion.toArray(), translation: node.position.toArray() }]))
        }
        if (isGuard) {
          const result = places(bones, guard)
          take[begin ? 'entry' : 'exit'] = result
          summary.maxGuardRad = Math.max(summary.maxGuardRad, result.angle)
          summary.maxGuardMetres = Math.max(summary.maxGuardMetres, result.distance)
        }
      }
      for (const { key, bone, local } of locals) {
        const error = local.clone().applyMatrix4(bone.matrixWorld).distanceTo(point(sockets[key]))
        summary.maxSocketError = Math.max(summary.maxSocketError, error)
      }
      for (const plant of plants) {
        if (t < plant.start || t > plant.end) continue
        const ball = point(bones.get('toes_' + plant.side))
        plant.origin ??= ball.clone()
        const delta = plant.origin.distanceTo(ball)
        if (delta > plant.drift) {
          plant.drift = delta
          plant.time = t
          plant.slip = ball.clone().sub(plant.origin)
        }
        const key = combat ? 'combatBallDrift' : rush ? 'chargeLocalDrift' : 'gaitBallDrift'
        summary[key] = Math.max(summary[key], plant.drift)
        if (rush) {
          plant.carried = Math.max(plant.carried, plant.origin.distanceTo(ball.addScaledVector(velocity, t - plant.start)))
          summary.chargeUniformTravelDrift = Math.max(summary.chargeUniformTravelDrift, plant.carried)
        }
        const previous = points.get(plant)
        let furthest = 0
        for (const p of previous) furthest = Math.max(furthest, p.distanceToSquared(ball))
        previous.push(ball)
        plant.pairwise = Math.max(plant.pairwise ?? 0, Math.sqrt(furthest))
        summary.pairwise[category] = Math.max(summary.pairwise[category], plant.pairwise)
      }
      if (contacts.some(marker => Math.min(marker, clip.duration) === t) || (!combat && t === 0)) {
        const hands = Object.fromEntries(sides.map(side => [side, {
          grip: point(sockets['hand_' + side]).toArray(), tip: point(tips[side]).toArray(),
          sole: sole(side),
        }]))
        take.markers.push({ t, hands })
      }
    }
    mixer.stopAllAction()
    mixer.uncacheClip(clip)
  }
  summary.jumpLandRad = 0
  summary.jumpLandMetres = 0
  for (const [name, a] of Object.entries(joins.jump)) {
    const b = joins.land[name]
    summary.jumpLandRad = Math.max(summary.jumpLandRad, rotationError(new T.Quaternion().fromArray(a.rotation), b.rotation))
    summary.jumpLandMetres = Math.max(summary.jumpLandMetres, new T.Vector3().fromArray(a.translation).distanceTo(new T.Vector3().fromArray(b.translation)))
  }
  assert(summary.maxSocketError < 1e-5, 'Incorrect socket attachment')
  assert(summary.maxGuardRad < 1e-4 && summary.maxGuardMetres < 1e-5, 'Guard seam ' + JSON.stringify(summary))
  assert(summary.jumpLandRad < 1e-4 && summary.jumpLandMetres < 1e-5, 'Jump to land seam ' + JSON.stringify(summary))
  const faults = Object.entries(takes).flatMap(([name, take]) => take.plants
    .filter(plant => !['charge','intercept'].includes(name) && plant.drift > .005).map(plant => ({ name, ...plant })))
  if (faults.length) console.error(JSON.stringify({ faults, summary }, null, 2))
  assert(summary.combatBallDrift < .005, 'Combat plant drift ' + summary.combatBallDrift)
  assert(summary.gaitBallDrift < .005, 'Gait plant drift ' + summary.gaitBallDrift)
  assert(summary.chargeUniformTravelDrift < .005, 'Charge plant drift ' + summary.chargeUniformTravelDrift)
  assert(Object.values(summary.pairwise).every(value => value < .005), 'Max pairwise plant drift ' + JSON.stringify(summary.pairwise))
  return { summary, takes }
}
