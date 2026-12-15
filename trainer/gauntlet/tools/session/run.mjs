import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { plan } from './plan.mjs';
import { movement, openingKeys, record } from './protocol.mjs';
import { analyze } from './checks.mjs';
import { fingerprint, verifierHashes } from './evidence.mjs';

const trainer = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const { values, positionals: [build, name, extra] } = parseArgs({
  allowPositionals: true,
  options: { seconds: { type: 'string', default: '30' }, seed: { type: 'string', default: '7' },
    compare: { type: 'boolean' }, 'pass-through': { type: 'boolean' }, 'true-yard': { type: 'boolean' }, help: { type: 'boolean' } },
});
const usage = 'From trainer run node gauntlet/tools/session/run.mjs <frozen-dist> <new-run-name> [--seconds 30..180] [--seed 7] [--compare] [--pass-through] [--true-yard]';
if (values.help) {
  console.log(usage);
  console.log('Q/E turn, A/D strafe. The default preserves the baseline schedule. --pass-through adds both-button and W crossings on the straight-ahead practice setup.');
  console.log('--true-yard requires 0.9144 metres per yard. Pair with --pass-through to inspect both holds at 60 Hz. Default scale is 2.32 metres per 4.5 yards.');
  console.log('The runner queues Chrome and media itself. Find summary.json under gauntlet/rounds/r5/probe/<new-run-name>.');
  console.log('Exit 0 means every check passed. Exit 1 means failed or unobserved checks. Exit 2 means the run was interrupted.');
  process.exit(0);
}
const seconds = Number(values.seconds);
const seed = Number(values.seed);
if (!build || !name || extra || !/^[a-zA-Z0-9][\w.-]*$/.test(name) ||
    !Number.isInteger(seconds) || seconds < 30 || seconds > 180 || !Number.isInteger(seed) || seed < 1 || seed > 4294967295) {
  throw Error(usage);
}
const dist = realpathSync(build);
process.chdir(trainer);
if (!dist.startsWith(trainer + sep) || !existsSync(resolve(dist, 'index.html'))) throw Error('Specify an existing frozen build inside trainer');
const out = 'gauntlet/rounds/r5/probe/' + name;
mkdirSync(dirname(out), { recursive: true });
mkdirSync(out);
const write = (path, value) => writeFileSync(path, JSON.stringify(value) + '\n');
const sha256 = fingerprint(dist);
const profile = JSON.parse(readFileSync(resolve(dist, 'profile/profile.json')));
const bar = readFileSync('gauntlet/bar/combat/pull_1.jsonl', 'utf8');
const opener = openingKeys(bar);
const meta = {
  build: relative(trainer, dist), sha256, seconds, seed, hz: 60, movement,
  route: values['pass-through'] ? 'pass-through' : 'baseline',
  scale: values['true-yard'] ? 'true-yard' : 'historical',
  passageFrames: Boolean(values['true-yard'] && values['pass-through']),
  confirmedPassage: 'Through a stationary dummy during combat',
  startedAt: new Date().toISOString(), verifier: verifierHashes(),
  driver: createHash('sha256').update(readFileSync('gauntlet/tools/drive.mjs')).digest('hex'),
  opener: createHash('sha256').update(bar).digest('hex'),
  input: 'Automated Playwright keyboard and mouse in manual mode, with no command injection. Optional autopilot comparison always follows a completed manual session.',
  schedule: 'pull_1 successful casts through 22 s from Charge, rounded to 60 Hz. Added movement, range test, wheel, cooldowns and Execute attempts in the last 20%. Later inputs use a fixed cadence.',
  limits: 'Headless Chrome. Exact simulation steps. Audio evidence covers game diagnostics only. Subjective quality, speaker output, latency and desktop shortcut capture remain unverified.',
};
write(out + '/run.json', meta);
function drive(mode) {
  const dir = out + '/' + mode;
  mkdirSync(dir);
  const steps = plan({ ...meta, mode, dir, opener });
  write(dir + '/steps.json', steps);
  const result = spawnSync('python3', ['gauntlet/tools/queue.py', 'chrome', '--', 'node', 'gauntlet/tools/drive.mjs', 'app', dir + '/steps.json'],
    { env: { ...process.env, GAUNTLET_DIST: dist }, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  const run = record(mode, result.stdout ?? '', meta.hz);
  write(dir + '/session.json', run);
  if (result.status !== 0) {
    write(dir + '/failure.json', { status: result.status, signal: result.signal, message: result.error?.message ?? result.stderr });
    throw Error('Driver failed for ' + mode + ': ' + (result.error?.message ?? result.stderr));
  }
  if (fingerprint(dist) !== sha256) throw Error('Build changed during the session');
  return run;
}
try {
  const manual = drive('manual');
  const report = manual.samples.results?.report;
  const complete = report?.mode === 'manual' && Math.abs(report?.tally?.seconds - seconds) < 1e-6;
  const scripted = values.compare && complete ? drive('autopilot') : undefined;
  const summary = await analyze({ dist, out, meta, profile, manual, scripted, compare: values.compare });
  write(out + '/summary.json', summary);
  console.log(JSON.stringify({ out, ...summary.totals, issues: summary.checks.filter(c => c.status !== 'pass').map(c => c.id) }));
  if (summary.totals.fail || summary.totals.unobserved) process.exitCode = 1;
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  write(out + '/summary.json', { meta, status: 'interrupted', message });
  console.error(JSON.stringify({ out, message }));
  process.exitCode = 2;
}
