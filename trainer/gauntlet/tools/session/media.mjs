import { spawnSync } from 'node:child_process';

const standard = [
  ['chargeStart', 'chargeMiddle', 'chargeApproach', 'contact'],
  ['forwardEnd', 'jumpPeak', 'jumpEnd', 'strafeLeft'],
  ['orbitStart', 'orbitDrag', 'steerStart', 'steerDrag'],
  ['turnLeft', 'zoomOut', 'backEnd', 'backReturn'],
];

export function measure(dir, images) {
  const tiles = images.bothNear ? [...standard,
    ['bothNear', 'bothPast', 'bothEnd', 'frontSteer'],
    ['returnNear', 'returnPast', 'returnEnd', 'rearSteer'],
  ] : standard;
  const rows = tiles.flatMap(row => ['(', ...row.map(k => dir + '/' + images[k].file), '+append', ')']);
  const width = 432;
  const height = 270;
  const args = ['gauntlet/tools/queue.py', 'media', '--', 'magick', '-limit', 'thread', '2', ...rows, '-append', '-resize', '50%',
    '-quality', '92', '-write', dir + '/frames.jpg', '-depth', '8', 'gray:-'];
  const job = spawnSync('python3', args, { maxBuffer: 4 * 1024 * 1024 });
  if (job.status !== 0 || job.stdout.length !== width * height * tiles.length * 4) throw Error('Could not measure frame strip: ' + (job.error ?? job.stderr));
  const levels = job.stdout;
  const compare = (a, b) => {
    const start = index => Math.floor(index / 4) * height * width * 4 + (index % 4) * width;
    const first = start(tiles.flat().indexOf(a));
    const second = start(tiles.flat().indexOf(b));
    let yard = 0, yardChanged = 0, center = 0, centerChanged = 0, lower = 0, lowerChanged = 0;
    for (let y = 88; y < 222; y++) for (let x = 12; x < width - 12; x++) {
      const i = y * width * 4 + x;
      const changed = Math.abs(levels[first + i] - levels[second + i]) > 12;
      if (x < 122 || x >= width - 122) {
        yard++;
        yardChanged += Number(changed);
      } else {
        center++;
        centerChanged += Number(changed);
        if (y >= 126) {
          lower++;
          lowerChanged += Number(changed);
        }
      }
    }
    return { a, b, yardChanged, yard, centerChanged, center, lowerChanged, lower };
  };
  return {
    tiles, unit: 'Pixels changing by >12/255 grayscale at half resolution. y 88..221, yard x 12..121 and 310..419, center x 122..309, lower center y 126..221.',
    threshold: 'Motion checks require over 0.1% of sampled yard and lower center pixels to change. The upper center is excluded to avoid floating text.',
    charge: compare('chargeStart', 'chargeApproach'), jump: compare('forwardEnd', 'jumpPeak'),
    strafe: compare('jumpEnd', 'strafeLeft'), turn: compare('jumpEnd', 'turnLeft'), drags: compare('orbitDrag', 'steerDrag'),
    orbit: compare('orbitStart', 'orbitDrag'), steer: compare('steerStart', 'steerDrag'), range: compare('backEnd', 'backReturn'),
    ...(images.bothNear && { bothCross: compare('bothNear', 'bothPast'), wCross: compare('returnNear', 'returnPast') }),
  };
}
