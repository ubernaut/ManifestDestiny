// Verifies that the built GitHub Pages bundle in `docs/` is self-contained,
// uses strictly relative asset paths, and leaks no local filesystem paths.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const docsDir = resolve(repoRoot, 'docs');
const errors = [];

function fail(msg) {
  errors.push(msg);
}

function walkFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      out.push(...walkFiles(full));
    } else if (st.isFile()) {
      out.push(full);
    }
  }
  return out;
}

if (!existsSync(join(docsDir, 'index.html'))) {
  fail('Missing docs/index.html');
}
if (!existsSync(join(docsDir, '.nojekyll'))) {
  fail('Missing docs/.nojekyll');
}
const faviconPath = join(docsDir, 'favicon.svg');
if (!existsSync(faviconPath)) {
  fail('Missing docs/favicon.svg');
} else if (!readFileSync(faviconPath, 'utf8').includes('<svg')) {
  fail('docs/favicon.svg: missing <svg> element');
}
const relayConfigPath = join(docsDir, 'relay-config.json');
if (!existsSync(relayConfigPath)) {
  fail('Missing docs/relay-config.json');
} else {
  try {
    const relayCfg = JSON.parse(readFileSync(relayConfigPath, 'utf8'));
    if (!relayCfg || typeof relayCfg !== 'object' || !Array.isArray(relayCfg.bootstrapPeers) || relayCfg.bootstrapPeers.length === 0) {
      fail('docs/relay-config.json: expected object with non-empty bootstrapPeers array');
    }
  } catch (err) {
    fail(`docs/relay-config.json: invalid JSON (${err?.message || err})`);
  }
}

const forbiddenPatterns = [
  { label: 'local /home/ path leak', regex: /\/home\/[a-zA-Z0-9._-]+\// },
  { label: 'Vite /@fs/ leak', regex: /\/@fs\// }
];

let totalJsBytes = 0;
if (existsSync(docsDir)) {
  const files = walkFiles(docsDir);
  for (const file of files) {
    const rel = file.slice(docsDir.length + 1);
    const isHtml = rel.endsWith('.html');
    const isJs = rel.endsWith('.js') || rel.endsWith('.mjs');
    if (!isHtml && !isJs && !rel.endsWith('.css')) continue;
    const text = readFileSync(file, 'utf8');
    if (isJs) totalJsBytes += Buffer.byteLength(text, 'utf8');

    for (const pat of forbiddenPatterns) {
      if (pat.regex.test(text)) {
        fail(`${rel}: contains ${pat.label}`);
      }
    }

    if (isHtml) {
      // Check for root-absolute src="/..." or href="/..."
      for (const m of text.matchAll(/\b(?:src|href)=["'](\/(?!\/)[^"']*)["']/g)) {
        fail(`${rel}: root-absolute asset reference "${m[1]}"`);
      }
      // Check every relative local src/href exists in docs/
      for (const m of text.matchAll(/\b(?:src|href)=["']([^"']+)["']/g)) {
        const ref = m[1];
        if (/^(?:https?:|data:|blob:|mailto:|#|\?)/.test(ref)) continue;
        const cleanRef = ref.split(/[?#]/)[0];
        if (!cleanRef) continue;
        const target = resolve(dirname(file), cleanRef);
        if (!target.startsWith(docsDir) || !existsSync(target)) {
          fail(`${rel}: unresolved local reference "${ref}"`);
        }
      }
    }
  }
}

if (errors.length > 0) {
  console.error('[verify-pages-build] FAILED:');
  for (const e of errors) console.error('  -', e);
  process.exit(1);
}

console.log(`[verify-pages-build] OK — docs/ verified (total JS: ${(totalJsBytes / 1024).toFixed(1)} KiB)`);
