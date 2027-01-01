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

### Milestone 5 (Live GH Pages Deploy #4)

- **Direct GPU Star Mote Clicking:** Removed all 48 fake yellow beacon spheres from `GALAXY_SELECT`, upgraded `src/sim/galaxySim.js` to 8,192 live GPU stars with canonical `:mote-<idx>` IDs and arbitrary mote caching, and wired ULG2 `createGpuEntityPickerWebGpu` directly onto the live resident galaxy buffer (hover dashed reticle, live zero-compute DMA orbit tracking via `readSingleEntity`, single-click select, double-click dive into nebular genesis).
- **Continuous Zero-Hard-Cut 40-OOM Engine:** Created `src/core/continuousCamera.js` with quintic ease-in-out exponential flights and simultaneous multi-layer crossfades across Cosmic Web (`10^25 m`) ↔ Spiral Galaxy (`10^21 m`) ↔ Nebular Genesis (`linearAuBlend 0 -> 1` + residual dust crossfade) ↔ True-Scale Solar System (`10^12 m`) ↔ Planetary Globe (`idealBodyFramingLog10Span`) ↔ 4 m VNProbe & Workshop Fabricator (`~8–11 m`). Upgraded `src/render/unified40OomRenderer.js` to a `MAX_CLOUDS = 6` dynamic-offset multi-cloud pipeline (including live spiral-galaxy celestial skybox from the clicked mote's coordinates) and transparent straight-alpha ULG2 Workshop PBR compositing (`xrEyeView.transparentBg: true`, `preserve: false`) right over live 3D space.
- **Accurate 1:1 Physical Scale:** Deleted `auToSceneRadius` and `auPosToScene` completely. Projected every cosmic Mpc, galactic kpc (`1.65 kpc`), AU planet/moon/belt, and 4 m VNProbe in exact f64 meters using C1 angular-preserving distant shells (`dShell = s + s * (1 - s / dChart)`) with exact f64 unit sunlight directions computed pre-shell. Replaced hard cyan selection rim with soft sunlit Rayleigh atmospheric scatter and created `src/ui/reticleOverlay.js` (`#md-reticle-canvas`) for diffraction starlight glints, non-overlapping orbital tags, and fading tactical markers.
- **Bugs caught & fixed during Milestone 5 verification:**
  1. `activePickPromise` race where Playwright/human `pointermove` hover pick locked `gpuPicker.pickInFlight` and silently dropped the immediate click — fixed by awaiting any in-flight pick on explicit click/double-click while throttling hover picks.
  2. `exp(-k * t)` tracking lag across 10 OOMs left planets/probes displaced from focus — fixed with direct `targetFocusWorldM` lock at `u = 1.0`.
  3. `solarSystemSim` orbital timelapse (`0.0003 yr/frame`) moved planets ~300,000 km/frame away from a parked 4 m VNProbe — added scale-aware `timeScale` (`0.0` co-orbiting lock in `PROBE_PLAY`/`WORKSHOP_BUILD`, `0.08` in planet focus, `1.0` in system overview).
  4. Clamped reticle labels away from side panels (`304px` / `366px` for wide Workshop dock), hid stray corner brackets when a planet exceeds `28%` viewport radius, and moved `sphBodyInstanceIdx` assignment inside the resolvable-sphere guard.

### Verification (Milestone 5)

- `npm test`: **25/25 passing** (including `tests/unit/continuousScaleAndMotePick.test.mjs`).
- `npm run build:pages`: **OK** (`[verify-pages-build] OK — docs/ verified`, total JS `7111.8 KiB`, zero leaked paths).
- `npm run test:e2e`: **2/2 passing** (`fullGameFlow.e2e.mjs` picked live GPU mote `#4755` `Centauri-417 M2V` via real `page.mouse.click` + continuous zoom + true 1:1 scale + transparent Workshop PBR overlay; `multiplayerTwoTabs.e2e.mjs` verified isolated live PeerCompute galaxy auto-select + structure + depletion sync; 0 console/page errors; all screenshots `01`..`10` audited visually).

### Next (Milestone 6 candidates)

- Render prominent 3D bow-emitter mining beam cone/sparks inside the transparent probe view (`08-probe-mining.png` currently shows a thin distant dash near the right limb because `lineList` starts at `[0,0,0]` behind the Workshop PBR hull).
- Persistent local save/resume (`localStorage` / `IndexedDB` for cargo inventory, VNProbe Workshop assembly, and child probe fleet across browser refreshes) + Reset button.
- Deep `planetaryStructureGpu` hydrostatic interior cutaway view and `nebularMhdCollapseGpu` bipolar protostellar jets during early nebular collapse.
- Mobile/touch layout audit (`390×844`), 40-OOM direct scale ladder jump pills, Workshop part material-swap dropdown, and live `https://ubernaut.github.io/ManifestDestiny/` smoke verification.


