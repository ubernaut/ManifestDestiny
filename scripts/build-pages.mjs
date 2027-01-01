// Pages may serve cached HTML during rollout. Keep one prior hashed entry
// per type and its imported chunks, even when rebuilding the same release.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'vite';

const html = 'docs/index.html';
const assets = 'docs/assets';
const before = existsSync(html) ? readFileSync(html, 'utf8') : '';
const prior = new Map();
if (before && existsSync(assets)) {
  for (const file of readdirSync(assets, { withFileTypes: true })) {
    if (file.isFile() && /^[\w-]+-[\w-]{8}\.(css|js|mjs|wasm)$/.test(file.name)) {
      prior.set(file.name, readFileSync(join(assets, file.name)));
    }
  }
}

await build({ build: { outDir: 'docs', emptyOutDir: true } });
const after = readFileSync(html, 'utf8');

function retain(name) {
  const path = join(assets, name);
  if (existsSync(path)) return;
  const bytes = prior.get(name);
  writeFileSync(path, bytes);
  if (name.endsWith('.wasm')) return;
  for (const dependency of prior.keys()) {
    if (bytes.includes(dependency)) retain(dependency);
  }
}

for (const ext of ['css', 'js']) {
  const entries = [...prior.keys()].filter(name => name.startsWith('index-') && name.endsWith('.' + ext));
  const previous = entries.find(name => before.includes('./assets/' + name));
  if (!previous) continue;
  const keep = after.includes('./assets/' + previous) ? entries.find(name => name !== previous) : previous;
  if (keep) retain(keep);
}
writeFileSync('docs/.nojekyll', '');
