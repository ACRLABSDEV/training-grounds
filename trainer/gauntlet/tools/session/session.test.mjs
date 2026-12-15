import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { plan } from './plan.mjs';
import { movement, openingKeys, record, recordedMovement } from './protocol.mjs';
import { evaluateControls, evaluatePassage, evaluateScale, evaluateSteps } from './controls.mjs';
import { display, evaluateFeedback } from './checks.mjs';

const bar = readFileSync(new URL('../../bar/combat/pull_1.jsonl', import.meta.url), 'utf8');
const opener = openingKeys(bar);
const schedule = (mode, seconds, route) => plan({ seconds, seed: 7, dir: 'proof', mode, opener, route });

test('owner confirmed A/D strafe and Q/E turn. Older input order is read-only', () => {
  const steps = schedule('manual', 30);
  const keyBefore = name => steps[steps.findIndex(s => s.name === name) - 1].k;
  assert.deepEqual(['strafeStart', 'strafeLeft', 'turnStart', 'turnLeft'].map(keyBefore), ['KeyA', 'KeyD', 'KeyQ', 'KeyE']);
  const keys = order => [...order].map(k => [0, 'keydown', 'Key' + k]);
  assert.equal(recordedMovement({}, keys('QEAD')).historical, true);
  assert.equal(recordedMovement({ movement }, keys('QEAD')).historical, false);
  assert.equal(recordedMovement({ movement }, keys('ADQE')).version, 2);
  const phases = ['strafeStart', 'strafeLeft', 'strafeEnd', 'turnStart', 'turnLeft', 'turnEnd'];
  const samples = Object.fromEntries(phases.map((phase, i) => [phase, { controls: {
    strafe: [-1, 1, 0, 0, 0, 0][i], turn: [0, 0, 0, -1, 1, 0][i],
  } }]));
  assert.equal(recordedMovement({ movement }, keys('ADQE'), samples).aligned, true);
  samples.strafeStart.controls = { strafe: 0, turn: -1 };
  assert.equal(recordedMovement({ movement }, keys('ADQE'), samples).aligned, false);
});

test('displayed script mean skips the iteration count', () => {
  assert.equal(display('Expected mean\n1,041.1\nDifference', '(?:Expected|Script) mean'), 1041.1);
  assert.equal(display('Script mean\n5,000 fights\n975.4\n95% margin', '(?:Expected|Script) mean'), 975.4);
});

test('manual starts with real stance and charge keys, no command or event injection', () => {
  const steps = schedule('manual', 30);
  const beforeFrames = steps.slice(0, steps.findIndex(s => s.do === 'frames'));
  assert.deepEqual(beforeFrames.filter(s => s.do === 'realkey').map(s => s.k), ['Meta+Digit1', 'Digit2']);
  assert.equal(beforeFrames.find(s => s.do === 'start').mode, 'manual');
  assert.ok(beforeFrames.find(s => s.name === 'checkPull'));
  assert.ok(!steps.some(s => ['ff', 'key', 'wait'].includes(s.do) || s.skipPrepull));
  assert.doesNotMatch(JSON.stringify(steps), /pressKey|\.fire\(|dispatchEvent/);
  assert.deepEqual(opener.slice(0, 3).map(([t, key]) => [t, key]), [[62, 'Digit8'], [171, 'Meta+Digit3'], [220, 'Digit4']]);
});

test('both schedules cover the requested duration once and release held keys and buttons', () => {
  for (const seconds of [30, 31, 45, 90, 120, 180]) for (const [mode, route] of
    [['manual', 'baseline'], ['manual', 'pass-through'], ['autopilot', 'pass-through']]) {
    const steps = schedule(mode, seconds, route);
    const frames = steps.filter(s => s.do === 'frames');
    assert.equal(steps.filter(s => s.do === 'start').length, 1);
    assert.ok(frames.every(s => s.dt === 1 / 60));
    const count = frames.reduce((n, s) => n + s.count, 0) + steps.filter(s => s.name === 'tick-1').length;
    assert.equal(count, seconds * 60);
    assert.equal(steps.filter(s => s.name === 'results').length, 1);
    assert.deepEqual(steps.filter(s => s.do === 'keydown').map(s => s.k), steps.filter(s => s.do === 'keyup').map(s => s.k));
    assert.deepEqual(steps.filter(s => s.action === 'down').map(s => s.button), steps.filter(s => s.action === 'up').map(s => s.button));
    if (mode === 'autopilot') assert.ok(!steps.some(s => ['realkey', 'keydown', 'keyup', 'mouse'].includes(s.do)));
  }
});

test('the pass-through route is opt-in and changes only the exercise between two opener casts', () => {
  const timed = route => {
    let tick = 0;
    return schedule('manual', 180, route).flatMap(s => {
      if (s.do === 'frames') tick += s.count;
      return ['keydown', 'keyup', 'mouse', 'realkey'].includes(s.do) ? [[tick, s.do, s.k || s.action, s.button]] : [];
    });
  };
  const baseline = timed();
  const crossing = timed('pass-through');
  const core = rows => rows.filter(([tick]) => tick < 954 || tick > 1102);
  assert.deepEqual(core(crossing), core(baseline));
  assert.deepEqual(baseline.filter(([tick]) => tick === 954).map(row => row.slice(2)), [['up', 'left'], ['up', 'right']]);
  assert.deepEqual(crossing.filter(r => r[2] === 'KeyW').map(r => r.slice(0, 2)), [
    [70, 'keydown'], [88, 'keyup'], [611, 'keydown'], [641, 'keyup'], [1030, 'keydown'], [1082, 'keyup'],
  ]);
  assert.ok(crossing.some(([tick, action, key]) => tick === 1005 && action === 'realkey' && key === 'Digit8'));
});

test('true-yard sampling leaves the complete input, screenshot and frame schedule unchanged', () => {
  for (const seconds of [30, 180]) {
    const baseline = schedule('manual', seconds, 'pass-through');
    const steps = plan({ seconds, seed: 7, dir: 'proof', mode: 'manual', opener, route: 'pass-through', passageFrames: true });
    assert.deepEqual(steps.map(({ trace, exact, sample, ...step }) => step), baseline);
    let frame = 0;
    const output = steps.filter(step => step.do === 'frames').map(step => {
      const fightTimes = Array.from({ length: step.count }, () => ++frame / 60);
      const sample = step.trace && new Function('state', 'scene', 'return ' + step.sample);
      return JSON.stringify({ step, fightTimes, elapsedTimes: fightTimes, sceneTimes: fightTimes, clock: 'step',
        samples: sample && fightTimes.map(t => sample({ phase: 'fight', actors: [{ id: 'player', position: { z: t } }] }, {})) });
    });
    const { traces, clock } = record('manual', output.join('\n'), 60);
    assert.equal(clock.verified, seconds * 60);
    for (const [name, first, last] of [['charge', 1, 37], ['both', 943, 994], ['return', 1031, 1082]]) {
      assert.equal(traces[name].length, last - first + 1);
      assert.equal(traces[name][0].player.z, first / 60);
      assert.equal(traces[name].at(-1).frame, last);
    }
  }
});

test('true-yard observations reject historical descaling and misaligned default Charge', () => {
  const samples = {};
  const screen = [0.5, 0.42, 0.99];
  for (const [i, name] of ['chargeStart', 'chargeMiddle', 'chargeApproach', 'contact', 'forwardEnd', 'jumpPeak', 'strafeLeft'].entries()) {
    const player = { x: i === 6 ? -2 : 0, y: i === 5 ? 1 : 0, z: 15 - i * 2 };
    const target = { x: 0, y: 0, z: 0 };
    samples[name] = {
      actors: [{ id: 'player', position: player, facing: 0 }, { id: 'target', position: target }],
      travel: i < 3 ? { kind: 'charge' } : null, inMelee: i >= 3, facingTarget: true,
      draw: { player: { screen, position: { x: player.x * 0.9144, y: player.y * 0.9144, z: player.z * 0.9144 } },
        target: { screen, position: target }, camera: { heading: 0 } },
    };
  }
  const verdict = {};
  const verify = () => evaluateScale(samples, { charge: { yard: 100, lower: 100, yardChanged: 20, lowerChanged: 1 } },
    (id, pass) => { verdict[id] = pass; }, 'true-yard');
  verify();
  assert.equal(verdict['scene.trueYard'], true);
  assert.equal(verdict['charge.straightAhead'], true);
  samples.strafeLeft.draw.player.position.x = -2 * 2.32 / 4.5;
  samples.chargeMiddle.draw.camera.heading = 0.2;
  verify();
  assert.equal(verdict['scene.trueYard'], false);
  assert.equal(verdict['charge.straightAhead'], false);
});

test('an exact crossing rejects a single stalled frame, shifted dummy or hidden turn', () => {
  const point = z => ({ x: 0, y: 0, z });
  const start = (z, facing) => ({ actors: [{ id: 'player', position: point(z), facing }, { id: 'target', position: point(0) }] });
  const samples = { pull: { ...start(15, 0), travel: { from: 15, to: 4.5, duration: 0.5 }, elapsed: 2 },
    bothStart: start(3, 0), returnStart: start(-3, Math.PI) };
  const traces = {};
  for (const [name, first, count] of [['charge', 1, 37], ['both', 943, 52], ['return', 1031, 52]]) {
    traces[name] = Array.from({ length: count }, (_, i) => {
      const frame = first + i;
      const t = frame / 60;
      const sign = name === 'return' ? -1 : 1;
      const z = name === 'charge' ? Math.max(4.5, 15 - 21 * t) : sign * (3 - 7 * (i + 1) / 60);
      const facing = sign > 0 ? 0 : Math.PI;
      return { frame, t, elapsed: t + 2, sceneTime: t + 2, phase: 'fight', clock: 'step', frozen: true,
        player: point(z), target: point(0), drawn: point(z * 0.9144), dummy: point(0), facing, heading: facing,
        playerScreen: [0.5, 0.4, 0.99], targetScreen: [0.5, 0.54, 0.99], speed: 7, facingTarget: z > 0, inMelee: true,
        controls: { forward: 1, left: name === 'both', right: name === 'both' } };
    });
  }
  const verdict = {};
  const verify = () => evaluateSteps({ samples, traces }, (id, pass) => { verdict[id] = pass; }, 'true-yard');
  verify();
  assert.deepEqual(Object.values(verdict), [true, true, true]);
  traces.both[20].player = traces.both[19].player;
  traces.both[20].drawn = traces.both[19].drawn;
  traces.return[33].target = point(0.1);
  traces.charge[4].heading = 0.1;
  verify();
  assert.deepEqual(Object.values(verdict), [false, false, false]);
});

test('clock checks every frame including drift which cancels before the next saved image', () => {
  const input = [
    { step: { count: 3, stride: 0 }, fightTimes: [1 / 60, 1 / 60, 3 / 60] },
    { step: { count: 1, prefix: 'image' }, fightTimes: [4 / 60] },
  ];
  const run = record('test', input.map(r => JSON.stringify(r)).join('\n'), 60);
  assert.equal(run.clock.verified, 3);
  assert.deepEqual(run.clock.drift, [[2, 1 / 60]]);
  assert.equal(run.images.image.frame, 4);
  assert.throws(() => record('test', '{"step":{"count":2},"fightTimes":[]}', 60), /frame count/);
});

function motionChecks({ moved, actor, camera, distance, health, peak }) {
  const frame = (heading = 0, facing = 0) => ({
    phase: 'fight', draw: { camera: { heading } },
    actors: [{ id: 'player', facing, health, maxHealth: 100 }],
    audio: { running: true, volume: 75, voices: 2, lastHit: { gain: 1 }, meter: { blocks: 2, maxPeak: peak } },
  });
  const samples = Object.fromEntries(schedule('manual', 30).filter(s => s.js === '__sessionProbe.sample()').map(s => [s.name, frame()]));
  samples.steerDrag = frame(camera, actor);
  samples.orbitDrag = frame(camera);
  samples.backEnd.inMelee = distance;
  samples.backReturn.inMelee = true;
  const pixels = Object.fromEntries(['charge', 'range', 'jump', 'strafe', 'turn', 'drags', 'orbit', 'steer']
    .map(k => [k, { yard: 5000, lower: 5000, yardChanged: moved ? 3000 : 0, lowerChanged: moved ? 100 : 0 }]));
  const answers = {};
  evaluateControls({ samples }, pixels, (id, status) => { answers[id] = status; });
  return answers;
}

test('camera facing, health, range and meter distinguish evidence from unsupported observations', () => {
  const ok = motionChecks({ moved: true, actor: 0.4, camera: 0.4, distance: false, health: 80, peak: 0.2 });
  assert.equal(ok['camera.orbit'], true);
  assert.equal(ok['camera.steer'], true);
  assert.equal(ok['combat.output'], true);
  assert.equal(ok['combat.playerHealth'], true);
  assert.equal(ok['move.meleeGate'], false);
  const broken = motionChecks({ moved: true, actor: 0, camera: 0.4, distance: true, peak: 0 });
  assert.equal(broken['camera.steer'], false);
  assert.equal(broken['combat.output'], false);
  assert.equal(broken['combat.playerHealth'], null);
  assert.equal(broken['move.meleeGate'], null);
  assert.equal(broken['move.jump'], null);
  const still = motionChecks({ moved: false });
  assert.equal(still['move.jump'], false);
  assert.equal(still['charge.draw'], false);
});

test('crossing evidence rejects a blocked path, automatic turn, missed release or stale facing history', () => {
  const sample = (t, z, facing = 0, held = '') => ({
    t, actors: [{ id: 'player', facing, position: { x: 0, z } }, { id: 'target', position: { x: 0, z: 0 } }],
    controls: { forward: Number(held === 'both' || held === 'W'), left: held === 'both', right: held === 'both' || held === 'RMB' },
    draw: { camera: { heading: facing }, player: { position: { z: z * 2.32 / 4.5 } }, target: { position: { z: 0 } } },
    inMelee: true, inFront: z < 0, facingTarget: facing ? z < 0 : z > 0,
  });
  const frame = { yard: 100, lower: 100, yardChanged: 10, lowerChanged: 20 };
  const s = {
    start: sample(0, 15), contact: sample(0.6, 4.5),
    bothStart: sample(15.7, 3, 0, 'both'), bothNear: sample(15.9, 1, 0, 'both'), bothPast: sample(16.3, -1, 0, 'both'),
    bothEnd: sample(16.57, -3), facingTest: sample(16.75, -3), frontSteer: sample(17, -3, Math.PI, 'RMB'),
    returnStart: sample(17.17, -3, Math.PI, 'W'), returnNear: sample(17.37, -1, Math.PI, 'W'),
    returnPast: sample(17.8, 1, Math.PI, 'W'), returnEnd: sample(18.03, 3, Math.PI), returnStopped: sample(18.15, 3, Math.PI),
    rearSteer: sample(18.33, 3, 0, 'RMB'), rearReleased: sample(18.5, 3),
    results: { inputs: [[15.7, 'mousedown', 1], [15.7, 'mousedown', 3], [994 / 60, 'mouseup', 2], [994 / 60, 'mouseup', 0]],
      report: { presses: [{ t: 16.75, command: 'sunder_armor', outcome: 'denied', reason: 'wrong_facing' }],
        wrongFacing: [{ start: 16.1, end: 16.9 }, { start: 17.5, end: 18.2 }], inFront: [{ start: 16.1, end: 17.5 }] } },
  };
  const checks = {};
  const check = () => evaluatePassage(s, { bothCross: frame, wCross: frame }, (k, value) => { checks[k] = value; });
  check();
  assert.ok(Object.values(checks).every(Boolean));
  s.bothPast = sample(16.3, 1, 0, 'both');
  s.returnPast = sample(17.8, 1, 0, 'W');
  s.rearReleased.controls.forward = 1;
  s.results.report.wrongFacing = [];
  s.frontSteer.draw.camera.heading = 0;
  s.start.draw.camera.heading = -0.415;
  check();
  for (const key of ['heading', 'both', 'return', 'rear', 'facingGate', 'bothSteer']) assert.equal(checks['passage.' + key], false);
});

test('settled drill matches a positive measured finding, its reported baseline and the tested window', () => {
  const finding = { id: 'cast.death_wish', ability: 'Death Wish', method: 'recorded', gap: 5, effect: 5,
    reproducedDps: 890, testedDps: 895, testedAt: 5.6, spans: [[5.3, 7.5]] };
  const results = {
    actions: ['Practice moment', 'Save JSON', 'Practice same seed'].map(title => ({ title, enabled: true })),
    ui: 'Practice next', pricing: 'complete', settled: true, hints: ['Turn with Q/E. Strafe with A/D.'],
    report: { tally: { dps: 890 }, findings: [finding] },
    drill: { title: 'Next available · Death Wish', text: 'Practice from 5.30 s to 6.00 s · Tested press at 5.60 s' },
  };
  const checks = {};
  const check = () => evaluateFeedback(results, (k, value) => { checks[k] = value; }, 'baseline');
  check();
  assert.ok(Object.values(checks).every(Boolean));
  for (const change of [{ testedAt: 6.1 }, { reproducedDps: 891 }, { testedDps: 885, gap: null, effect: -5 }]) {
    results.report.findings = [{ ...finding, ...change }];
    check();
    assert.equal(checks.drill, false);
  }
  results.pricing = 'pending';
  results.hints = ['Turn with A/D. Strafe with Q/E.'];
  results.drill.text = 'Practice from 5.30 s to 6.00 s';
  results.report.findings.push({ id: 'no_input.1', firstMove: 'Death Wish', spans: [[5, 7]] });
  check();
  assert.equal(checks.settled, false);
  assert.equal(checks.movementHints, false);
  assert.equal(checks.drill, false);
});
