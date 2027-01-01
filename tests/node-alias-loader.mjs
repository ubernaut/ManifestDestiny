// Node ESM loader hook so `node --test` resolves Vite aliases (`@ulg`, `@ulg-core`,
// `@peercompute`, `peercompute/core`) and bare packages installed in this repo even
// when transitively imported from the detached `ulg2` worktree.
import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));
const ULG2_ROOT = process.env.ULG2_ROOT || '/home/cos/.cache/ulg-worktrees/ulg2-manifest-destiny';
const PEERCOMPUTE_ROOT = process.env.PEERCOMPUTE_ROOT || '/home/cos/projects/peercompute';
const PEERCOMPUTE_PKG = join(PEERCOMPUTE_ROOT, 'peercompute/src/peercompute');

const ALIAS_PREFIXES = [
  ['@ulg-core/', join(ULG2_ROOT, 'ulg-core') + '/'],
  ['@ulg-view/', join(ULG2_ROOT, 'ulg-view') + '/'],
  ['@ulg-gpu-abi/', join(ULG2_ROOT, 'ulg-gpu-abi') + '/'],
  ['@ulg/', ULG2_ROOT + '/'],
  ['@peercompute-root/', PEERCOMPUTE_ROOT + '/'],
  ['@peercompute/', PEERCOMPUTE_PKG + '/']
];

const EXACT_ALIASES = new Map([
  ['peercompute/core', join(PEERCOMPUTE_PKG, 'core.js')],
  ['../../../peercompute/peercompute/src/peercompute/core.js', join(PEERCOMPUTE_PKG, 'core.js')]
]);

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (EXACT_ALIASES.has(specifier)) {
      return nextResolve(pathToFileURL(EXACT_ALIASES.get(specifier)).href, context);
    }
    for (const [prefix, target] of ALIAS_PREFIXES) {
      if (specifier.startsWith(prefix)) {
        const rest = specifier.slice(prefix.length);
        return nextResolve(pathToFileURL(target + rest).href, context);
      }
    }
    try {
      return nextResolve(specifier, context);
    } catch (err) {
      // Fallback: bare packages imported from inside ulg2 worktree (which has no node_modules)
      if (!specifier.startsWith('.') && !specifier.startsWith('/') && !specifier.startsWith('node:') && !specifier.startsWith('file:')) {
        const hostPkgPath = join(REPO_ROOT, 'node_modules', specifier);
        if (existsSync(hostPkgPath)) {
          return nextResolve(specifier, {
            ...context,
            parentURL: pathToFileURL(join(REPO_ROOT, 'package.json')).href
          });
        }
      }
      throw err;
    }
  }
});
