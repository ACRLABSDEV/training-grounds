import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { relative, resolve } from 'node:path';

export const digest = data => createHash('sha256').update(data).digest('hex');

export function fingerprint(dist) {
  const hash = createHash('sha256');
  for (const file of readdirSync(dist, { recursive: true, withFileTypes: true }).filter(f => f.isFile())
      .map(f => relative(dist, resolve(f.parentPath, f.name))).sort()) hash.update(file + '\0').update(readFileSync(resolve(dist, file)));
  return hash.digest('hex');
}

export function verifierHashes() {
  const files = ['plan', 'protocol', 'controls', 'checks', 'media', 'evidence', 'run', 'recheck'];
  return Object.fromEntries(files.map(name => [name + '.mjs', digest(readFileSync(new URL(name + '.mjs', import.meta.url)))]));
}
