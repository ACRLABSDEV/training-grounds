export const movement = {
  version: 2,
  confirmed: { turnLeft: 'Q', turnRight: 'E', strafeLeft: 'A', strafeRight: 'D' },
  defaults: { forward: 'W', backward: 'S', jump: 'Space', orbit: 'left button', steer: 'right button', run: 'both buttons' },
};

export function recordedMovement(meta, inputs, samples = {}) {
  const order = inputs.filter(e => e[1] === 'keydown' && /^Key[ADQE]$/.test(e[2])).map(e => e[2].slice(-1)).join('');
  if (!meta.movement && order === 'QEAD') {
    return { version: 1, order, defaults: { strafe: 'Q/E', turn: 'A/D' }, historical: true };
  }
  const axes = ['strafeStart', 'strafeLeft', 'strafeEnd', 'turnStart', 'turnLeft', 'turnEnd'].map(k => samples[k]?.controls)
    .flatMap(c => [c?.strafe, c?.turn]);
  const expected = [-1, 0, 1, 0, 0, 0, 0, -1, 0, 1, 0, 0];
  const aligned = axes.every(Number.isFinite) ? axes.every((v, i) => v === expected[i]) : null;
  return { version: meta.movement?.version, order, confirmed: meta.movement?.confirmed, historical: false, axes, aligned };
}

export function openingKeys(bar) {
  const casts = bar.trim().split('\n').map(line => JSON.parse(line)).filter(row => row.event === 'SPELL_CAST_SUCCESS');
  const charge = casts.find(c => c.spell === 'Charge').t;
  const binds = {
    'Sunder Armor': 'Digit8', 'Berserker Stance': 'Meta+Digit3', Whirlwind: 'Digit4',
    Bloodrage: 'KeyX', Bloodthirst: 'Digit5', 'Reckless Swings': 'Digit1',
  };
  return casts.filter(row => row.t > charge && row.t - charge < 22).map(({ t, spell }) => {
    if (!binds[spell]) throw Error('Unmapped local opener cast ' + spell);
    return [Math.round((t - charge) * 60), binds[spell], spell + '-' + t];
  });
}

export function record(mode, output, hz) {
  const samples = {};
  const times = [];
  const images = {};
  const traces = {};
  const clock = { verified: 0, maxErrorSeconds: 0, drift: [] };
  let frame = 0;
  const tick = t => {
    frame++;
    const error = Number.isFinite(t) ? Math.abs(t - frame / hz) : Infinity;
    if (error > 1e-6 && clock.drift.length < 3) clock.drift.push([frame, t]);
    clock.maxErrorSeconds = Math.max(clock.maxErrorSeconds, error);
    if (error <= 1e-6) clock.verified++;
  };
  for (const row of output.split('\n').filter(Boolean)) {
    const { step, value, fightTimes, elapsedTimes, sceneTimes, samples: positions, clock: driverClock } = JSON.parse(row);
    if (fightTimes) {
      if (step.count !== fightTimes.length) throw Error('Unexpected driver frame count');
      if (step.trace) {
        const series = traces[step.trace] ??= [];
        if (positions?.length !== step.count) throw Error('Missing frame samples for ' + step.trace);
        positions.forEach((position, i) => series.push({ ...position, frame: frame + i + 1, t: fightTimes[i],
          elapsed: elapsedTimes?.[i], sceneTime: sceneTimes?.[i], clock: driverClock }));
      }
      fightTimes.forEach(tick);
      if (step.prefix) images[step.prefix] = { frame, t: fightTimes[0], file: step.prefix + '_0001.jpg' };
      times.push([frame, fightTimes.at(-1)]);
    } else if (step.name === 'tick-1') {
      tick(value);
      times.push([frame, value]);
    } else if (step.name) samples[step.name] = value;
  }
  return { mode, clock, times, images, samples, ...(Object.keys(traces).length && { traces }) };
}
