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

### Milestone 4 (Live GH Pages Deploy #3)

- Fixed cross-system SPH/interior cache collision (`${systemId}:${bodyId}` + `clear()` on galaxy/system switch) — verified distinct interior values (`g=8.2` vs `19.4 m/s²`, `P_c=118.8` vs `672.1 GPa`).
- Fixed spectrograph label overlaps with staggered 2-row rendering (`CH₄` / `NH₃` crisp & separated).
- Fixed Workshop `LIVE DAG` multiphysics telemetry streaming (`step 4 · t=0.064s`) and centered Workshop camera target at `[0.55, 0.1, 0]` left of the dock.
- Added autonomous self-replicating Child VNProbe fleet (`src/sim/childProbeFleet.js`) mining directly into shared cargo with golden 3D craft & beams.
- Added resource-gated Workshop part inspector: ULG2 Law Graph active law badge (`inspectWorkshopEntityLawGraph`), Scale ±15%, and Wings3D Catmull-Clark Smooth / Hollow Shell ops (`wingsBodySmoothCatmullClark`, `wingsBodyHollow`).
- Added procedural WebAudio synth (`src/ui/audioSynth.js`), Mute & Invite Link buttons (`?galaxy=&system=&room=`), Remote Peer Roster with Warp-to-Peer, Xbox gamepad input (`readXboxGamepadInput`), keyboard shortcuts (`B`/`F`/`G`/`H`), stale toast clearing on phase switch, and pluralization fix.
- Isolated two-tab PeerCompute E2E into a fresh `?room=` namespace after discovering live remote peers on `secretworkshop.net` (`Probe-8G3X`, `Probe-DAYP`, `Probe-JSHN`) were actually connecting and sharing state! Added mining depletion sync verification.

### Verification (Milestone 4)

- `npm test`: **20/20 passing** (1.34 s).
- `npm run build:pages`: **OK** (`[verify-pages-build] OK`, total JS `7083.0 KiB`, zero leaked paths).
- `npm run test:e2e`: **2/2 passing** (full loop 24.4 s + two-tab PeerCompute structure + depletion sync 6.6 s, 0 errors).

### Next (Milestone 5 candidates spotted during screenshot audit)

- Soften planet selection rim shader (replace hard grazing `pow(1-ndv, 4.6)` ring with a crisp orbital selection reticle line + subtle atmospheric Fresnel) and force-test `planetaryGenesisSphGpu` on a guaranteed terrestrial/rocky planet in E2E (`11-planet-closeup-sph.png`).
- Notice in `11-planet-closeup-sph.png` a faint sharp shading edge on the terminator from `pow(ndv, ...)` or sphere normal interpolation — verify sphere vertex winding/smooth normals and polish lighting into true ACES filmic tone-mapping + atmospheric scattering glow.
- Add **Persistent Local Save/Resume** (`localStorage`/`IndexedDB` for cargo inventory, VNProbe Workshop assembly, and child probe fleet across browser refreshes!) + **Reset/New Probe** option.
- Add **Workshop Part Material Swap** dropdown inside Selected Part Inspector and **40-OOM Direct Scale Ladder** jump pills (`Lab 1m` / `Planet 10Mm` / `System 1AU` / `Galaxy 10kpc` / `Web 100Mpc`) so the player can seamlessly inspect/scale across ULG2's 40 OOMs!
- Add **Touch / Mobile Virtual Controls** check at `390×844` mobile viewport screenshot (`12-mobile-layout.png`)!


