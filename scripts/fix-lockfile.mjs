import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PUBLIC = 'https://registry.npmjs.org/';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const file = join(root, 'package-lock.json');

const text = readFileSync(file, 'utf8');
const mirror = /"resolved": "(https?:\/\/(?!registry\.npmjs\.org)[^"]*?\/api\/npm\/[^/"]+\/)/g;
let count = 0;
const fixed = text.replace(mirror, () => {
  count++;
  return `"resolved": "${PUBLIC}`;
});
const leftovers = [...fixed.matchAll(/"resolved": "(https?:\/\/[^"]+)"/g)]
  .map((m) => m[1])
  .filter((u) => !u.startsWith(PUBLIC));
if (leftovers.length > 0) {
  console.error(`fix-lockfile: ${leftovers.length} URL(s) still not on ${PUBLIC}, e.g. ${leftovers[0]}`);
  process.exit(1);
}
if (count > 0) writeFileSync(file, fixed);
console.log(`fix-lockfile: ${count} URL(s) rewritten; every resolved URL is on ${PUBLIC}`);
