const angle = (start, end) => Math.atan2(Math.sin(end - start), Math.cos(end - start));
const observed = (...values) => values.every(Number.isFinite);
const player = s => s?.actors?.find(a => a.id === 'player');
const ground = p => p?.position;
const gap = (a, b) => Math.hypot(b?.x - a?.x, b?.z - a?.z);
const visible = ({ yardChanged, lowerChanged, yard, lower }) => (yardChanged + lowerChanged) / (yard + lower) > 0.001;
const motion = (image, values, verdict) => {
  if (!visible(image)) return false;
  return observed(...values) ? verdict : null;
};

const stopped = (a, b) => ({
  drift: gap(ground(player(a)), ground(player(b))),
  released: [a, b].every(s => s?.controls?.forward === 0 && !s.controls.left && !s.controls.right && !s.controls.autorun),
});

const coordinates = ['x', 'y', 'z'];
const inside = point => point?.length === 3 && point.every(v => Number.isFinite(v) && v >= 0 && v <= 1);
const straight = (facing, heading) => Math.abs(angle(0, facing)) < 0.001 && Math.abs(angle(0, heading)) < 0.001;
const conversion = scale => {
  if (scale === 'true-yard') return 0.9144;
  if (scale === 'historical' || scale === undefined) return 2.32 / 4.5;
  throw Error('Unknown scene scale ' + scale);
};
const positionError = (yards, metres, factor) =>
  Math.max(...coordinates.map(axis => Math.abs(yards?.[axis] * factor - metres?.[axis])));

export function evaluateScale(s, pixels, add, scale) {
  const factor = conversion(scale);
  const names = ['chargeStart', 'chargeMiddle', 'chargeApproach', 'contact', 'forwardEnd', 'jumpPeak', 'strafeLeft'];
  const error = names.map(name => Math.max(...['player', 'target'].map(id =>
    positionError(s[name]?.actors?.find(a => a.id === id)?.position, s[name]?.draw?.[id]?.position, factor))));
  add('scene.trueYard', observed(...error) ? Math.max(...error) < 0.01 : null,
    { metresPerYard: factor, observations: names, maxMetreErrors: error });
  const approach = names.slice(0, 4).map(name => s[name]);
  const yaw = approach.map(p => [player(p)?.facing, p?.draw?.camera?.heading]);
  const screen = approach.map(p => [p?.draw?.player?.screen, p?.draw?.target?.screen]);
  const aligned = approach.every((p, i) => p?.facingTarget && straight(...yaw[i]) && screen[i].every(inside) &&
    (i === 3 ? p.inMelee && !p.travel : p.travel?.kind === 'charge'));
  add('charge.straightAhead', observed(...yaw.flat(), ...screen.flat(2)) ? aligned && visible(pixels.charge) : null,
    { yaw, screen, strip: 'manual/frames.jpg row 1' });
}

export function evaluateSteps({ samples: s, traces }, add, scale) {
  const factor = conversion(scale);
  const target = s.pull?.actors?.find(a => a.id === 'target')?.position;
  const travel = s.pull?.travel;
  for (const [name, first, end] of [['charge', 1, 37], ['both', 943, 994], ['return', 1031, 1082]]) {
    const rows = traces?.[name] ?? [];
    const start = name === 'charge' ? s.pull : s[name + 'Start'];
    let prior = ground(player(start));
    const yaw = player(start)?.facing;
    const failures = [];
    let crossing;
    for (const [i, row] of rows.entries()) {
      const frame = first + i;
      const t = frame / 60;
      const clock = row.clock === 'step' && row.frozen && row.phase === 'fight' && row.frame === frame &&
        Math.abs(row.t - t) < 1e-6 && Math.abs(row.elapsed - row.sceneTime) < 1e-6 &&
        Math.abs(row.elapsed - s.pull?.elapsed - t) < 1e-6;
      const stationary = positionError(target, row.target, 1) < 1e-6 && positionError(target, row.dummy, factor) < 1e-5;
      const aligned = positionError(row.player, row.drawn, factor) < 0.01 && Math.abs(angle(yaw, row.facing)) < 0.001 &&
        Math.abs(angle(yaw, row.heading)) < 0.001;
      const z = row.player?.z - target?.z;
      let motion;
      if (name === 'charge') {
        const expected = travel?.from + (travel?.to - travel?.from) * Math.min(1, t / travel?.duration);
        motion = row.facingTarget && straight(row.facing, row.heading) && inside(row.playerScreen) && inside(row.targetScreen) &&
          Math.abs(z - expected) < 1e-5 && Math.abs(row.player?.x - target?.x) < 1e-5;
      } else {
        const both = name === 'both';
        const before = prior?.z - target?.z;
        const dx = row.player?.x - prior?.x;
        const dz = z - before;
        if (!crossing && (both ? z < 0 : z > 0)) crossing = { frame, before, after: z };
        const held = row.controls?.forward === 1 && row.controls.left === both && row.controls.right === both;
        motion = held && row.inMelee && (both ? dz < 0 : dz > 0) &&
          Math.abs(dx * Math.cos(yaw) + dz * Math.sin(yaw)) < 1e-5 &&
          Math.abs(Math.hypot(dx, dz) - row.speed / 60) < 1e-5;
      }
      if ((!clock || !stationary || !aligned || !motion) && failures.length < 3) failures.push({ frame, clock, stationary, aligned, motion });
      prior = row.player;
    }
    const expected = end - first + 1;
    add('steps.' + name, rows.length ? rows.length === expected && !failures.length && (name === 'charge' || Boolean(crossing)) : null,
      { first, end, expected, frames: rows.length, crossing, failures });
  }
}

export function evaluatePassage(s, pixels, add, scale) {
  const factor = conversion(scale);
  const report = s.results?.report;
  const zero = [s.start, s.contact, s.bothStart].flatMap(p => [player(p)?.facing, p?.draw?.camera?.heading]);
  add('passage.heading', observed(...zero) ? zero.every(a => Math.abs(angle(0, a)) < 0.001) : null, { radians: zero });
  const masks = s.results?.inputs?.filter(e => e[0] >= 15.69 && e[0] <= 16.57 && /^(mousedown|mouseup)$/.test(e[1]))
    .map(e => [Math.round(e[0] * 60), e[2]]);
  const release = stopped(s.bothEnd, s.facingTest);
  add('passage.buttons', JSON.stringify(masks) === '[[942,1],[942,3],[994,2],[994,0]]' && release.released && release.drift < 1e-5,
    { masks, ...release });
  for (const [prefix, front, steer, image] of [['both', true, s.frontSteer, pixels.bothCross],
    ['return', false, s.rearSteer, pixels.wCross]]) {
    const track = ['Start', 'Near', 'Past', 'End'].map(k => s[prefix + k]);
    const side = track.map(p => p?.inFront);
    const facing = track.map(p => p?.facingTarget);
    const heading = track.map(p => player(p)?.facing);
    const z = track.map(p => ground(player(p))?.z - p?.actors?.find(a => a.id === 'target')?.position.z);
    const drawn = track.map(p => p?.draw?.player?.position?.z - p?.draw?.target?.position?.z);
    const direction = front ? -1 : 1;
    const held = track.slice(0, 3).every(p => p?.controls?.forward === 1 && p.controls.left === front && p.controls.right === front);
    const crossed = z[1] * direction < 0 && z[2] * direction > 0 &&
      z.slice(1).every((v, i) => direction * (v - z[i]) > 0) && track.every((p, i) =>
        p?.inMelee && side[i] === (i < 2 ? !front : front) && facing[i] === (i < 2) &&
        Math.abs(angle(heading[0], heading[i])) < 0.001 && Math.abs(drawn[i] - z[i] * factor) < 0.01);
    const values = [...z, ...drawn, ...heading];
    add('passage.' + prefix, image ? motion(image, values, held && crossed) : null,
      { z, zMetres: drawn, heading, side, facing, held, changingPixels: image });
    const target = front ? Math.PI : 0;
    const yaw = [player(steer)?.facing, steer?.draw?.camera?.heading];
    add('passage.' + prefix + 'Steer', observed(...yaw) ? yaw.every(a => Math.abs(angle(a, target)) < 0.01) &&
      steer.controls?.right === true && steer.inMelee === true && steer.facingTarget === true && steer.inFront === front : null,
      { yaw, controls: steer?.controls, inMelee: steer?.inMelee, inFront: steer?.inFront, facingTarget: steer?.facingTarget });
  }
  if (scale === 'true-yard') {
    const samples = ['bothStart', 'bothNear', 'bothPast', 'bothEnd', 'frontSteer', 'returnStart', 'returnNear', 'returnPast', 'returnEnd', 'rearReleased'];
    const target = s.bothStart?.actors?.find(a => a.id === 'target')?.position;
    const drift = samples.map(k => Math.max(positionError(target, s[k]?.actors?.find(a => a.id === 'target')?.position, 1),
      positionError(target, s[k]?.draw?.target?.position, factor)));
    add('passage.stationary', observed(...drift) ? Math.max(...drift) < 1e-5 && samples.every(k => s[k].phase === 'fight') : null,
      { target, samples, maxDrift: Math.max(...drift) });
  }
  const denied = report?.presses?.find(p => p.command === 'sunder_armor' && Math.abs(p.t - s.facingTest?.t) < 1e-6);
  const inSpan = (spans, t) => spans?.some(span => span.start <= t && t < span.end);
  const wrong = [s.facingTest, s.returnStopped].map(p => inSpan(report?.wrongFacing, p?.t));
  const sides = [s.frontSteer, s.rearReleased].map(p => inSpan(report?.inFront, p?.t));
  add('passage.facingGate', denied?.outcome === 'denied' && denied.reason === 'wrong_facing' &&
    wrong.every(Boolean) && sides[0] === true && sides[1] === false, { denied, wrong, sides });
  const restored = stopped(s.returnEnd, s.rearReleased);
  const offset = gap(ground(player(s.bothStart)), ground(player(s.rearReleased)));
  add('passage.rear', observed(offset, restored.drift) ? restored.released && restored.drift < 1e-5 && offset < 0.1 &&
    s.rearReleased.inFront === false && s.rearReleased.inMelee === true && s.rearReleased.facingTarget === true : null,
    { ...restored, offset, inFront: s.rearReleased?.inFront, facingTarget: s.rearReleased?.facingTarget });
}

export function evaluateControls({ samples: s }, pixels, add, route, scale) {
  const factor = conversion(scale);
  const r = s.results?.report;
  const inputs = s.results?.inputs ?? [];
  const presses = r?.presses ?? [];
  const attacks = presses.filter(p => p.outcome === 'cast' || p.outcome === 'queued').map(p => p.command);
  const trusted = inputs.every(e => e[3]);
  const keys = new Set(inputs.filter(e => e[1] === 'keydown').map(e => e[2]));
  const missing = ['KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyQ', 'KeyE', 'Space', 'Digit1', 'Digit2', 'Digit4', 'Digit5', 'Digit7',
    'Digit8', 'KeyX'].filter(k => !keys.has(k));
  const left = inputs.some(e => e[1] === 'mousemove' && e[2] === 1);
  const right = inputs.some(e => e[1] === 'mousemove' && e[2] === 2);
  const both = inputs.some(e => e[1] === 'mousedown' && e[2] === 3);
  const wheels = inputs.filter(e => e[1] === 'wheel').map(e => [e[2], e[4]]);
  add('browser.keyEvents', trusted && !missing.length && inputs.some(e => e[2] === 'Digit1' && e[5]),
    { trusted, events: inputs.length, missing });
  add('browser.mouseEvents', trusted && left && right && both && wheels.some(([y, shift]) => y < 0 && !shift)
    && wheels.some(([y, shift]) => y < 0 && shift) && wheels.some(([y, shift]) => y > 0 && shift), { left, right, both, wheels });
  add('manual.keyboardPull', s.start.mode === 'manual' && s.start.phase === 'prepull' && s.battle.stance === 'battle'
    && s.pull.travel?.kind === 'charge' && s.pull.t === 0 && attacks.includes('charge'),
    { phase: s.start.phase, battle: s.battle.stance, travel: s.pull.travel, at: s.pull.t });
  const phases = [s.chargeStart, s.chargeMiddle, s.chargeApproach, s.contact];
  const distances = phases.map(p => p.distance);
  const arrival = s.pull.travel?.to;
  const charging = distances.every((d, i) => i === 0 || d <= distances[i - 1]) && distances[0] > distances[1];
  add('charge.distance', observed(...distances, arrival) ? charging && Math.abs(distances.at(-1) - arrival) < 0.01 : null,
    { distances, arrival });
  const positions = phases.map(p => ground(p.draw?.player)?.z);
  const expected = phases.map(p => ground(player(p))?.z);
  const coherent = positions.every((z, i) => Math.abs(z - expected[i] * factor) < 0.01);
  const drawn = coherent && positions[0] > positions[1] && positions[1] > positions[2];
  add('charge.draw', motion(pixels.charge, [...positions, ...expected], drawn),
    { zYards: expected, zMetres: positions, changingPixels: pixels.charge, strip: 'manual/frames.jpg row 1' });
  if (scale === 'true-yard') evaluateScale(s, pixels, add, scale);
  const distancesFor = names => names.map(k => s[k].distance);
  const forward = distancesFor(['forwardStart', 'forwardEnd']);
  const denied = presses.filter(p => p.command === 'walk' && p.reason === 'in_combat');
  add('move.forward', !denied.length && forward[1] < forward[0], { distances: forward, denied });
  if (route) {
    const releases = [stopped(s.forwardEnd, s.jumpStart), stopped(s.backReturn, s.bareWheelStart)];
    const expected = [70, 88, 611, 641];
    if (route === 'pass-through') {
      expected.push(1030, 1082);
      releases.push(stopped(s.returnEnd, s.returnStopped));
      evaluatePassage(s, pixels, add, scale);
    }
    const keys = inputs.filter(e => e[2] === 'KeyW').map(e => [e[1], Math.round(e[0] * 60)]);
    const balanced = keys.length === expected.length &&
      keys.every(([action, tick], i) => tick === expected[i] && action === (i % 2 ? 'keyup' : 'keydown'));
    add('move.releaseW', balanced && releases.every(r => r.released && r.drift < 1e-5), { keys, releases });
  }
  const back = distancesFor(['backStart', 'backEnd', 'backReturn']);
  const range = presses.find(p => p.command === 'sunder_armor' && Math.abs(p.t - s.rangeTest.t) < 0.04);
  add('move.retreatAndReturn', back[1] > back[0] && back[2] < back[1] && visible(pixels.range), back);
  const leftRange = s.backEnd.inMelee === false && s.backReturn.inMelee === true;
  add('move.meleeGate', leftRange ? range?.reason === 'out_of_range' : null,
    { leftRange, returned: s.backReturn.inMelee, press: range });
  const y = [s.jumpStart, s.jumpPeak, s.jumpEnd].map(p => ground(player(p))?.y);
  const air = s.jumpPeak.airborne;
  add('move.jump', motion(pixels.jump, y, air === true && y[1] > y[0] && y[1] > y[2] && !s.jumpEnd.airborne),
    { y, airborne: air, changingPixels: pixels.jump, strip: 'manual/frames.jpg row 2' });
  const strafe = [s.strafeStart, s.strafeLeft, s.strafeEnd].map(p => ground(player(p))?.x);
  add('move.strafe', motion(pixels.strafe, strafe, strafe[1] < strafe[0] && strafe[1] < strafe[2]),
    { x: strafe, changingPixels: pixels.strafe });
  const facing = [s.turnStart, s.turnLeft, s.turnEnd].map(p => player(p)?.facing);
  add('move.turn', motion(pixels.turn, facing, angle(facing[0], facing[1]) < 0 && angle(facing[1], facing[2]) > 0),
    { radians: facing, changingPixels: pixels.turn });
  const bothDelta = gap(ground(player(s.bothStart)), ground(player(s.bothEnd)));
  add('move.bothMouseButtons', observed(bothDelta) ? bothDelta > 0 : null, { yards: bothDelta });
  add('camera.dragFrameDifference', visible(pixels.drags), pixels.drags);
  for (const kind of ['orbit', 'steer']) {
    const start = s[kind + 'Start'];
    const drag = s[kind + 'Drag'];
    const actor = angle(player(start)?.facing, player(drag)?.facing);
    const camera = angle(start.draw?.camera?.heading, drag.draw?.camera?.heading);
    const moved = observed(actor, camera) ? Math.abs(camera) > 0.001 && (kind === 'steer'
      ? Math.abs(actor) > 0.001 && Math.abs(angle(player(drag).facing, drag.draw.camera.heading)) < 0.01
      : Math.abs(actor) < 0.001) : null;
    add('camera.' + kind, pixels[kind].yardChanged ? moved : false, { actor, camera, yardPixels: pixels[kind].yardChanged });
    const end = s[kind + 'End'];
    const released = s[kind + 'Released'];
    const freeTurn = angle(player(end)?.facing, player(released)?.facing);
    add('camera.' + kind + 'Release', observed(freeTurn) && released?.controls ? Math.abs(freeTurn) < 0.001 &&
      released?.controls?.left === false && released?.controls?.right === false : null, { freeTurn, held: released?.controls });
  }
  const zoom = [s.zoomStart, s.zoomOut, s.zoomEnd].map(p => p.draw?.camera?.requested ?? p.draw?.camera?.distance);
  add('camera.zoom', observed(...zoom) ? zoom[1] > zoom[0] && zoom[1] > zoom[2] : null, { distance: zoom });
  const bare = [s.bareWheelStart, s.heroicStrike].map(p => p?.draw?.camera?.requested);
  add('camera.bareWheel', observed(...bare) ? bare[0] === bare[1] : null, { distance: bare });
  const game = Object.values(s).filter(p => p?.phase === 'fight');
  const rage = game.map(p => p.rage);
  const min = Math.min(...rage), max = Math.max(...rage);
  add('combat.rage', min >= 0 && max <= 100 && max > min && rage.some((v, i) => i && v < rage[i - 1]), { min, max, start: s.start.rage });
  const hp = game.map(p => player(p)?.health ?? p.playerHealth?.current).filter(Number.isFinite);
  const cap = player(s.start)?.maxHealth ?? s.start.playerHealth?.max;
  add('combat.playerHealth', hp.length && observed(cap) ? Math.min(...hp) > 0 && Math.min(...hp) < cap && Math.max(...hp) <= cap : null,
    hp.length ? { min: Math.min(...hp), max: Math.max(...hp), cap } : 'The snapshot exposes no player health');
  add('combat.targetHealth', s.start.targetHealthPct === 1 && s.execute.inExecute && s.end.targetHealthPct <= 0.00001,
    { start: s.start.targetHealthPct, execute: s.execute.targetHealthPct, end: s.end.targetHealthPct });
  const needed = ['sunder_armor', 'berserker_stance', 'whirlwind', 'bloodrage', 'bloodthirst', 'reckless_swings', 'execute'];
  const missingAttacks = needed.filter(k => !attacks.includes(k));
  const blows = ['mh_white', 'oh_white', 'bloodthirst', 'whirlwind_mh', 'whirlwind_oh', 'execute'];
  const missingHits = blows.filter(id => !r?.tally?.sources?.some(source => source.source === id && source.count > 0));
  add('combat.attacks', !missingAttacks.length && !missingHits.length && s.end.damage > 0, { missingAttacks, missingHits, damage: s.end.damage });
  const wheel = presses.filter(p => p.command === 'heroic_strike');
  const fired = r?.tally?.sources?.find(source => source.source === 'heroic_strike')?.count;
  add('combat.wheel', wheel.some(p => p.outcome !== 'denied') && fired > 0, { presses: wheel.slice(0, 3), fired });
  const audio = game.map(p => p.audio).filter(Boolean);
  const played = audio.find(a => a.running && !a.blocked && !a.muted && a.volume > 0 && a.voices > 0 && a.lastHit && !a.error);
  add('combat.audio', audio.length ? Boolean(played) : null, played ?? audio.at(-1) ?? 'No audio diagnostic');
  const meter = audio.filter(a => a.lastHit && a.meter).map(a => a.meter).sort((a, b) => b.maxPeak - a.maxPeak)[0];
  add('combat.output', meter ? meter.maxPeak > 0.035 && meter.blocks > 0 : null, meter ?? 'No measured output levels');
}
