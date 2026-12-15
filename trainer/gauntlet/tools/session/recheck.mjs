import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { analyze } from './checks.mjs';
import { digest, fingerprint, verifierHashes } from './evidence.mjs';
import { plan } from './plan.mjs';
import { openingKeys } from './protocol.mjs';

const [source, name, extra] = process.argv.slice(2);
if (extra || ![source, name].every(s => s && /^[a-zA-Z0-9][\w.-]*$/.test(s))) {
  throw Error('Run node gauntlet/tools/session/recheck.mjs <saved-run-name> <new-recheck-name>');
}
const trainer = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
process.chdir(trainer);
const root = 'gauntlet/rounds/r5/probe/';
const out = root + source;
const saved = {};
const read = file => {
  const data = readFileSync(out + '/' + file);
  saved[file] = digest(data);
  return JSON.parse(data);
};
const meta = read('run.json');
const original = read('summary.json');
if (!original.pixels || !isDeepStrictEqual(original.meta, meta)) throw Error('No matching archived results with pixel measurements');
const dist = realpathSync(meta.build);
if (!dist.startsWith(trainer + sep) || fingerprint(dist) !== meta.sha256) throw Error('Build differs from original capture');
const profile = JSON.parse(readFileSync(resolve(dist, 'profile/profile.json')));
const opener = openingKeys(readFileSync('gauntlet/bar/combat/pull_1.jsonl', 'utf8'));
const diagnostic = {};
const runs = {};
for (const mode of ['manual', 'autopilot']) {
  if (mode === 'autopilot' && !existsSync(out + '/autopilot/session.json')) continue;
  runs[mode] = read(mode + '/session.json');
  const steps = read(mode + '/steps.json');
  const current = plan({ ...meta, mode, opener, dir: out + '/' + mode });
  const probeHash = rows => digest(rows.find(s => s.name === 'probe').js);
  const actions = rows => rows.filter(s => s.do !== 'eval');
  diagnostic[mode] = {
    recordedProbe: probeHash(steps), currentProbe: probeHash(current),
    identicalSteps: isDeepStrictEqual(steps, current), identicalActions: isDeepStrictEqual(actions(steps), actions(current)),
  };
}
const recheck = {
  at: new Date().toISOString(), source: out, saved, diagnostic, verifier: verifierHashes(),
  previous: original.totals, previousVerifier: meta.verifier ?? 'Not recorded at capture',
  method: 'Offline checks of archived observations and original pixel counts. Engine expectation reproduced from the matching frozen build. No browser, sound or image capture repeated.',
};
const summary = await analyze({ dist, out, meta, profile, manual: runs.manual, scripted: runs.autopilot,
  archivedPixels: original.pixels, compare: original.checks.some(c => c.id.startsWith('comparison')) });
if (fingerprint(dist) !== meta.sha256) throw Error('Build changed during verification');
mkdirSync(root + name);
writeFileSync(root + name + '/summary.json', JSON.stringify({ ...summary, recheck }) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ out: root + name, ...summary.totals, diagnostic, issues: summary.checks.filter(c => c.status !== 'pass').map(c => c.id) }));
if (summary.totals.fail || summary.totals.unobserved) process.exitCode = 1;
