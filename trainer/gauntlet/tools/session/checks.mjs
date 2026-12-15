import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual as equal } from 'node:util';
import { evaluateControls, evaluateSteps } from './controls.mjs';
import { measure } from './media.mjs';
import { movement, recordedMovement } from './protocol.mjs';

const close = (a, b, tolerance = 1e-6) => Math.abs(a - b) <= tolerance;
const gear = entries => entries.filter(e => e.id).map(e => [e.slot, e.id, e.enchant]).sort();
export const display = (page, title) => {
  const pattern = new RegExp(title + '\\s+(?:[0-9,]+\\s+fights?\\s+)?([0-9.,]+)', 'i');
  return Number(page.match(pattern)?.[1]?.replaceAll(',', ''));
};
const zeros = () => ({ pass: 0, fail: 0, unobserved: 0 });

export function evaluateFeedback(results, check, route) {
  const { report, ui, actions, drill, pricing, hints } = results;
  const tips = report.findings ?? [];
  const settled = results.settled && !/Replaying your presses|Testing script changes|Refining prices/i.test(ui);
  check('feedback', tips.length > 0 && /Practice next|What to fix/i.test(ui) && pricing !== 'failed',
    { settled, count: tips.length, first: tips[0]?.title, pricing, actions });
  if (!route) return;
  const pending = tips.filter(f => f.pending).map(f => f.id);
  const enabled = title => actions?.some(b => b.enabled && b.title === title);
  check('settled', settled && pricing === 'complete' && !pending.length && enabled('Save JSON') && enabled('Practice same seed'),
    { settled, pricing, pending, actions });
  if (hints?.length) {
    const letters = hints.join(' ').toUpperCase().replace(/[^A-Z]/g, '');
    check('movementHints', letters.includes('TURNWITHQE') && letters.includes('STRAFEWITHAD'), hints);
  }
  if (!drill && !actions?.some(b => b.title === 'Practice moment')) return;
  const title = drill?.title?.replace(/^Next available · /, '').replace(/^Queue /, '').trim();
  const window = drill?.text?.match(/Practice from ([\d.]+) s to ([\d.]+) s/);
  const at = Number(window?.[1]);
  const until = Number(window?.[2]);
  const when = drill?.text?.match(/Tested press at ([\d.]+) s/);
  const tested = Number(when?.[1]);
  const contact = { 'Get back in melee range': 'movement.range', 'Face the target in melee range': 'movement.facing' };
  const matching = tips.filter(f => title && (contact[title] ? f.id === contact[title] : (f.ability ?? f.firstMove) === title));
  const supports = f => {
    if (f.method === 'recorded') return f.effect > 0 && close(f.effect, f.gap) &&
      close(f.reproducedDps, report.tally.dps) && close(f.testedDps - f.reproducedDps, f.effect);
    if (f.effect !== undefined) return f.standardError > 0 && f.effect > 2 * f.standardError;
    return !f.pending;
  };
  const blocked = matching.filter(f => f.id.startsWith('cast.') && !supports(f));
  const viable = matching.filter(f => supports(f) &&
    (f.method === 'recorded' ? close(tested, f.testedAt, 0.0051) && tested >= at && tested <= until : !when) &&
    f.spans?.some(([start, end]) => window ? at >= start - 0.0051 && until <= end + 0.0051 && at < until : true));
  check('drill', enabled('Practice moment') && !blocked.length && viable.length > 0,
    { drill, blocked: blocked.map(f => f.id), matching: matching.map(({ id, method, effect, standardError, testedAt }) =>
      ({ id, method, effect, standardError, testedAt })), viable: viable.map(f => f.id) });
}

export async function analyze({ dist, out, meta, profile, manual, scripted, compare, archivedPixels }) {
  const checks = [];
  const add = (id, outcome, evidence) => checks.push({ id, status: outcome == null ? 'unobserved' : outcome ? 'pass' : 'fail', evidence });
  const wasm = await import(pathToFileURL(resolve(dist, 'engine/forever_trainer_engine.js')));
  await wasm.default({ module_or_path: readFileSync(resolve(dist, 'engine/forever_trainer_engine_bg.wasm')) });
  const verify = run => {
    const s = run.samples;
    const r = s.results?.report;
    const check = (name, ok, proof) => add(run.mode + '.' + name, ok, proof);
    const bad = run.clock?.drift ?? run.times.filter(([f, t]) => !close(t, f / meta.hz));
    const ticks = run.times.at(-1)?.[0];
    check('clock', !bad.length && ticks === meta.seconds * meta.hz && (!run.clock || ticks === run.clock.verified) &&
      close(s.end?.t, meta.seconds), { ticks, verified: run.clock?.verified ?? run.times.length,
      maxErrorSeconds: run.clock?.maxErrorSeconds, drift: bad.slice(0, 3) });
    const draws = Object.values(s).filter(v => v?.phase === 'fight' && Number.isFinite(v?.draw?.time) && Number.isFinite(v?.elapsed));
    const lag = draws.filter(v => !close(v.elapsed, v.draw.time) || v.draw.frozen === false);
    check('sceneClock', draws.length ? !lag.length : null,
      { observed: draws.length, drift: lag.slice(0, 3).map(v => [v.elapsed, v.draw.time, v.draw.frozen]) });
    check('finished', r?.mode === run.mode && r?.seed === meta.seed && close(r?.tally?.seconds, meta.seconds),
      { seconds: r?.tally?.seconds, mode: r?.mode, seed: r?.seed, error: s.results?.error });
    if (!r) return;
    if (!r.config?.gear || !r.config?.encounter || !r.tally || !r.expectation?.dps) {
      check('report', null, 'The finished report lacks gear, encounter, tally or expectation values');
      return;
    }
    const c = r.config;
    const version = wasm.engine_version();
    check('engine', r.version ? r.version === version && !r.standIns?.length : null,
      { version, reported: r.version, standIns: r.standIns });
    const p = [c.race === profile.character.race, c.talents === profile.talents.trainer.string, equal(gear(c.gear), gear(profile.gear.trainer))];
    check('configuration', p.every(Boolean) && c.encounter.duration === meta.seconds && c.encounter.variation === 0,
      { race: p[0], talents: p[1], gear: p[2], duration: c.encounter.duration, variation: c.encounter.variation });
    const expect = r.expectation;
    if (Number.isInteger(expect.iterations) && expect.iterations > 0 && Number.isInteger(expect.seed)) {
      const dps = JSON.parse(wasm.expectation(JSON.stringify(c), expect.iterations, expect.seed)).dps;
      check('expected', Object.keys(dps).every(k => close(dps[k], expect.dps[k])),
        { reported: expect.dps.mean, reproduced: dps.mean, iterations: expect.iterations, seed: expect.seed });
    } else check('expected', null, 'The report omits the expectation seed or iteration count');
    const ui = s.results.ui;
    const got = display(ui, run.mode === 'manual' ? 'Your DPS' : 'Script DPS');
    const mean = display(ui, '(?:Expected|Script) mean');
    check('results', close(got, r.tally.dps, 0.051) && close(mean, expect.dps.mean, 0.051) &&
      close(r.tally.dps, r.tally.damage / r.tally.seconds) && close(s.end.damage, r.tally.damage),
      { got, mean, tally: r.tally.dps, damage: [s.end.damage, r.tally.damage] });
    if (run.mode === 'manual') evaluateFeedback(s.results, check, meta.route);
  };
  verify(manual);
  const controls = recordedMovement(meta, manual.samples.results?.inputs ?? [], manual.samples);
  add('move.ownerKeys', controls.historical ? null : controls.version === 2 && controls.order === 'ADQE' && controls.aligned, controls);
  if (!controls.historical) {
    const binds = Object.entries(movement.confirmed).map(([action, key]) => {
      const entry = profile.binds.find(b => b.key === key);
      return { key, expected: action.toUpperCase(), command: entry?.command, origin: entry?.origin };
    });
    add('move.profile', binds.every(b => b.command) ? binds.every(b => b.command === b.expected) : null, binds);
  }
  const pixels = archivedPixels ?? measure(out + '/manual', manual.images);
  evaluateControls(manual, pixels, add, meta.route, meta.scale);
  if (meta.passageFrames) evaluateSteps(manual, add, meta.scale);
  if (scripted) {
    verify(scripted);
    const m = manual.samples.results.report;
    const a = scripted.samples.results?.report;
    if (m?.config && a?.config && m.tally && a.tally && m.expectation?.dps && a.expectation?.dps) {
      const keys = new Set([...Object.keys(m.config), ...Object.keys(a.config)]);
      const differences = [...keys].filter(k => !equal(m.config[k], a.config[k]));
      add('comparison.configuration', !differences.length && m.seed === a.seed && equal(m.expectation.dps, a.expectation.dps),
        { differences, seed: [m.seed, a.seed], dps: [m.tally.dps, a.tally.dps], expected: [m.expectation.dps.mean, a.expectation.dps.mean] });
      const opening = [manual.samples.chargeStart, scripted.samples.scriptFirst].map(s =>
        ({ t: s?.t, rage: s?.rage, damage: s?.damage, distance: s?.distance, stance: s?.stance }));
      const initial = [manual.samples.start.distance, scripted.samples.start.distance];
      const configured = m.config.session?.startingDistance;
      add('comparison.openingDistance', [...initial, configured].every(Number.isFinite) ?
        initial.every(d => close(d, configured)) : null, { configured, initial, manual: opening[0], scripted: opening[1],
        startingRage: m.config.rotation?.startingRage, prepull: m.config.rotation?.prepull });
    } else add('comparison.configuration', null, 'At least one complete comparison report is missing');
  } else if (compare) add('comparison', false, 'First manual session never produced a report');
  const totals = zeros();
  for (const c of checks) totals[c.status]++;
  return { meta, totals, checks, pixels };
}
