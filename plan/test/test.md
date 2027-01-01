# Test strategy

## Completion standard

A change is complete only when:

1. Relevant unit tests pass via `npm test` (Node 22+ `node --test` with `tests/node-alias-loader.mjs`).
2. `npm run build:pages` succeeds and `scripts/verify-pages-build.mjs` verifies `docs/` (relative paths, no local leaks, `favicon.svg`, `relay-config.json`).
3. `npm run test:e2e` passes all Playwright headless Vulkan WebGPU specs with zero console or page errors, and affected screenshots are visually audited.
4. ICC gates pass on the refreshed index: `freshness`, `architecture-verify --emit-trace`, `completion-oracle` (backed by real `test-execution-oracle` receipts), `guard-diff`, and `production-audit`.
5. For deployed commits, `npm run smoke:live` verifies live GitHub Pages assets and runtime startup after CDN propagation.

## Test levels

- **Unit tests (`tests/unit/*.test.mjs`)**: Pure DOM-free tests covering cosmology, nebular genesis, orbital telemetry/trajectories, SPH geology, economy, fleet, saveStore, Workshop stoichiometry, picking, input translators, pointer gestures, scene builders, and HUD formatters.
- **Playwright WebGPU E2E (`tests/e2e/*.e2e.mjs`, `workers: 1`, port `5189`)**: Full browser flows including Big Bang -> Galaxy -> Nebula -> System -> Probe -> Surface Landing -> Workshop -> Multi-tab PeerCompute -> Ship Classes -> Cycle Stability. The HUD suite covers small screens, multi-touch holds, overlays, Workshop exit, graphics startup failure and save isolation.
- **Build & live asset checks (`scripts/verify-pages-build.mjs`, `scripts/verify-live-pages.mjs`, `scripts/smoke-live-pages.mjs`)**: Static bundle integrity and live production smoke test against `https://ubernaut.github.io/ManifestDestiny/`.
- **ICC executable gates**: Source-bound `test-execution-oracle` receipts written to `.icc/runtime-traces-oracle-view/` and checked by `.icc/completion-oracles.yaml`.

## Special environments or fixtures

- Read-only ULG2 detached worktree at `/home/cos/.cache/ulg-worktrees/ulg2-manifest-destiny` (mapped via `tests/node-alias-loader.mjs` and `vite.config.js`).
- PeerCompute deterministic in-memory `testBus` (`createInMemoryUniverseBus`) for unit tests and local `BroadcastChannel` / `secretworkshop.net` relay in browser tests.
- Vulkan headless Chromium flags (`--enable-unsafe-webgpu`, `--use-angle=vulkan`) configured in `tests/playwright.config.mjs`.

## Game architecture evidence

Run the original static wiring checks and the behavioral probe separately.
Use ICC test execution receipts named `md-dependencies` for
`icc architecture-verify --repo manifest-destiny --model .icc/dependency-model.yaml`
and `md-gameplay-calls` for `npm run test:architecture`. The probe starts an
isolated Vite server and collects V8 function counts through flight and a landing.
Every listed function must execute. Re-run both on the clean release revision,
then run `architecture-verify --model .icc/architecture-model.yaml --emit-trace`
with the same repo. The release oracle also requires exact source matches on the
two receipts alongside the regular unit, browser and build results.
