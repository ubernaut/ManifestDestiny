# Detailed development log: `master`

- **Branch:** `master`
- **Purpose:** Initial rewrite of Manifest Destiny on ULG2 Workshop 40-OOM + Astrophysics + PeerCompute, built with Vite into `docs/` for GitHub Pages.

## 2026-12-31 — Milestone 1 & Milestone 2 (First Playable End-to-End WebGPU Build & Deploy #1)

### Prompt

Build Manifest Destiny as a top-to-bottom rewrite using the `ulg2` Workshop 40-OOM environment as the core and ULG astrophysics demo as a guide: multiplayer shared universe via PeerCompute starting at 16 Gyr (simulating Big Bang expansion and cooling on load), auto-selecting the most populated spiral galaxy, realtime nebular-theory star system formation, cooled-off planet inspection with back-out to try other stars, Von Neumann probe (`VNProbe`) flight and resource harvesting, strictly resource-gated Workshop manufacturing, Vite build in `docs/` for GitHub Pages, periodic deploys, and continuous iterative refinement for 12+ hours.

### Strategy & Architecture

- Dedicated detached read-only `ulg2` worktree at `/home/cos/.cache/ulg-worktrees/ulg2-manifest-destiny` (`e83d597e`).
- Pure, zero-DOM core/sim/net layer (`src/core/`, `src/sim/`, `src/workshop/`, `src/net/`): exact flat ΛCDM 16.0 Gyr solver, game phase state machine, 40-OOM f64 floating-origin scale bridge, exact stoichiometric elemental BOM ignoring `densityKgM3` spoofing, starter VNProbe + 7 buildable blueprints, Newtonian probe flight & mass-conserving harvesting, and PeerCompute `NodeKernel` + `BroadcastChannel` + `testBus` multiplayer with most-populated-spiral-galaxy selection.
- Four real WebGPU astrophysics simulations sharing one `GPUDevice` with ULG2 Workshop (`cosmologySim.js`, `galaxySim.js`, `nebularGenesisSim.js`, `solarSystemSim.js`).
- Unified single-canvas WebGPU renderer (`unified40OomRenderer.js`) layering custom zero-copy cosmology/galaxy/nebula/asteroid/planet shaders alongside ULG2's `createWorkshopRendererWebGpu` for `WORKSHOP_BUILD`.

### Failures & Fixes

1. `evaluateCosmicEpochState` in `ulg2` expects `{ redshiftZ }` (not `{ scaleFactorA }`) and returns `cosmicAgeGyr` / `cmbTempK` — fixed in `src/core/universeConstants.js`.
2. `Number(null) === 0` caused `nodeTotalKg = null` in `stepResourceHarvesting` to clamp remaining ore to `0` — fixed with explicit null/undefined check.
3. `synthesizeNebularPlanetarySystem` uses `silicateFrac` / `h2oIceFrac` / `gasEnvelopeFrac` in `coalescedComposition` — added dual-alias handling in `src/sim/resourceEconomy.js`.
4. Initial E2E hit port `5179` which was already serving `ulg-games` — moved ManifestDestiny dev/preview/Playwright ports to `5189`/`4189` with `strictPort: true`.
5. `cosmologySim.js` used log-`a` pacing so `t=1.6s` remained at `0.00053 Gyr` — switched to a monotonic `computeCosmicAgeGyr` LUT paced smoothly through Recombination → Cosmic Dawn → Quasar Peak → 16.0 Gyr.
6. `session.extractLiveCosmicHalos()` in `supergalacticTreePmGpu.js` is `async` — updated `cosmologySim.js` to `await` it cleanly with `halosLoading` / `halosReady` flags.
7. Screenshot audit of `01`..`08` revealed `#panel-right` left-aligned when `#panel-left` was hidden in `WORKSHOP_BUILD`, slightly square procedural stars, overly broad inner-system glow haze, and unformatted white-dwarf luminosity (`0.000 L☉`) / galaxy mass (`8470.00e12 M☉`) — fixed all four and re-verified screenshots.

### Verification

- `npm test`: **15/15 passing** (`tests/unit/*.test.mjs`).
- `npm run build:pages`: **OK** (`[verify-pages-build] OK — docs/ verified`, total JS `6960.6 KiB`, zero `/home/` or `/@fs/` leaks).
- `npm run test:e2e`: **1/1 passing** (17.1 s on Vulkan WebGPU Chromium, 0 console/page errors, all 8 screenshots audited visually).

### Next (Milestone 3 — Completed)

- Multi-part 3D metallic VNProbe + remote peer probes + gold satellites + volumetric multi-strand mining laser & ore sparks in `PROBE_PLAY`.
- Live ULG2 3D SPH planetary differentiation manager (`src/sim/planetInspectionSim.js`) + `SPHERE_WGSL` equirectangular geology sampling + `src/ui/spectrographCanvas.js` 380–1200 nm orbital spectrograph.
- Exact ULG2 `spectralCode`, `feH`, `generationLabel`, `'Moon'` orbit labels, smooth critically-damped `stepSmoothOrbitTrackingTarget` camera tracking (planet focus & probe follow), auto-fit Workshop camera distance, isotope/Wings3D/size custom part builder with live BOM preview, and live ULG2 multiphysics DAG testing (`09-workshop-multiphysics.png`).
- PeerCompute `sync-request` handshake for late-joining tabs/peers + two-tab live multiplayer Playwright E2E (`10-multiplayer-two-tabs.png` proving Tab B auto-selected Tab A's `IC-8321` spiral galaxy with `2 plyr` and received `PeerA Orbital Relay`).

### Verification (Milestone 3)

- `npm test`: **18/18 passing** (0.75 s).
- `npm run build:pages`: **OK** (`[verify-pages-build] OK`, total JS `7047.4 KiB`, zero leaked paths).
- `npm run test:e2e`: **2/2 passing** (full single-player loop 25.6 s + two-tab live PeerCompute sync 6.7 s, 0 console/page errors, all screenshots audited).

### Next (Milestone 4 candidates spotted during screenshot audit)

- Fix `planetInspectionSim` cache key collision across star systems (`${systemId}:${bodyId}` + reset on `enterGalaxySelect`) so SPH & interior stats always refresh when switching stars!
- Stagger spectrograph feature labels to prevent `CH₄` / `Edge 1135nm` overlap.
- Center `WORKSHOP_BUILD` camera target in open canvas area left of the dock; wire `readTelemetry: true` so `LIVE DAG` updates live step/time/peak T cleanly.
- Clear stale error toast on phase switch; fix `1 other players` pluralization.
- Upgrade `PROBE_PLAY` to allow true **landing / orbital cutaway & Wings3D mesh sculpting**, add keyboard `1..6` / system bookmark share URLs (`?galaxy=...&system=...`), add 2-tab live mining depletion sync verification, and push Live GitHub Pages Deploy #3.

