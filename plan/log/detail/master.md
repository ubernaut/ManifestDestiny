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

### Milestone 6 (Live GH Pages Deploy #5)

- **Volumetric Bow Mining Laser & Ore Stream:** Added 5-strand helical cyan-gold plasma beam, 8 glowing streaming ore packets, and additive Canvas2D core + surface impact flare (`miningBeamOverlay` in `src/ui/reticleOverlay.js`), terminating on the planet's front sunlit surface. Caught and fixed a 1-frame orbital-velocity offset (`43.8 km/s` probe step after camera `focusWorldM` update) by locking `probeRenderPosChart` to `[0, 0, 0]` when following the probe.
- **ULG2 3D Resistive MHD Bipolar Protostellar Jets:** Wired `createNebularMhdCollapseSessionWebGpu` (`16³ / 1024` tracers, cleanly disposed at `progress >= 0.52`) into `src/sim/nebularGenesisSim.js` and added `mode == 4u` MHD dust/plasma/jet rendering in `src/render/unified40OomRenderer.js`.
- **Hydrostatic Interior Cross-Section Cutaway:** Created `src/ui/interiorCanvas.js` showing physically scaled Fe/Ni core, silicate/ice mantle, crust/ocean/envelope, dipolar magnetic field arcs (`dynamoActive`), `P_c`, `g`, and `ρ`. Mounted under `sph-status-card` in `SYSTEM_PREVIEW`.
- **Persistent Local Save/Resume:** Created `src/core/saveStore.js` (`localStorage`, schema-versioned, injectable storage mock for tests) persisting elemental cargo, isotopes, custom VNProbe Workshop assembly (with compact Wings3D mesh preservation), child probes, and last galaxy/system. Added `restoreAssembly(asm, { silent })` so boot hydration never overwrites cargo with empty state, `?fresh=1` bypass, and topbar `Reset` button.
- **Workshop Material Swap & 40-OOM Scale Ladder:** Added resource-gated material swap dropdown + button (`ws-swap-material`) inside Selected Part Inspector (recycles 85% of old element, charges/blocks exact stoichiometry of new material), plus compact 5-stop `scale-ladder` jump bar (`4 m Probe` / `Planet` / `System AU` / `Galaxy kpc` / `Cosmic Web`) and tightened `@media (max-width: 900px)` responsive CSS (`20vh` stacked panels on `390×844` mobile screens).

### Verification (Milestone 6)

- `npm test`: **27/27 passing** (including `tests/unit/saveStoreAndMaterialSwap.test.mjs`).
- `npm run build:pages`: **OK** (`[verify-pages-build] OK — docs/ verified`, total JS `7148.0 KiB`, zero leaked paths).
- `npm run test:e2e`: **2/2 passing** (`fullGameFlow.e2e.mjs` 39.8 s picking live GPU mote `#3981` `Tauri-487 K8V`, MHD jets, rocky 3D SPH moon + interior cutaway, bow mining laser, Workshop build + multiphysics DAG, Scale Ladder smooth flight, full `page.reload()` persistence, and `390×844` zero-overflow mobile screenshot; `multiplayerTwoTabs.e2e.mjs` 6.3 s; 0 console/page errors).

### Milestone 7 (Live GH Pages Deploy #6)

- **Full 49-Material ULG2 Bank & Naming:** Removed `.slice(0, 32)` cap in `src/workshop/workshopCoreBridge.js` exposing all 49 ULG2 materials (`SiC`, `AlON`, `Nb3Sn`, `UO2`, `Li6D`, `FLiBe`, `Bi`, `Zr`, etc.) with exact elemental stoichiometry. Added `setAssemblyName()` + Workshop rename input (`ws-probe-name`).
- **Shared PeerCompute Blueprints & Export/Import:** Added `blueprints` CRDT namespace in `src/net/peerComputeUniverse.js` (`publishBlueprint`, replayed on `sync-request`), live `miningBodyId` / `probeName` presence fields, Share Mesh / Export JSON / Import JSON controls in `src/workshop/workshopUiController.js`, and strictly resource-gated `tryAdoptBlueprintAssembly()`.
- **True-Scale 3D Peer/Child Craft & Remote Lasers:** Rendered nearby child probes, remote peer probes, and shared orbital structures as 1:1 physical meter multi-part `partBoxes` when within `< 40` chart units, plus emerald mining beams (`[0.25, 1.0, 0.58]`) from peers actively harvesting.
- **Nebular Speed Controls & Soundscapes:** Enabled `timeScale = 0` pause in `src/sim/nebularGenesisSim.js`, added `Pause / 1× / 2× / 4×` buttons in `#panel-nebular`, and added `playMoteSelectPing`, `playWarpWhoosh`, and `setThrustRumble` in `src/ui/audioSynth.js`.

### Verification (Milestone 7)

- `npm test`: **29/29 passing** (including `tests/unit/blueprintSharingAndMaterials.test.mjs`).
- `npm run build:pages`: **OK** (`[verify-pages-build] OK — docs/ verified`, total JS `7154.2 KiB`, zero leaked paths).
- `npm run test:e2e`: **3/3 passing** (`cycleStability.e2e.mjs` 8.4 s across 4 distinct stars at `4×` nebular speed; `fullGameFlow.e2e.mjs` 36.1 s picking live GPU mote `#6567` `Kepler-677 M3V`; `multiplayerTwoTabs.e2e.mjs` 6.3 s; 0 console/page errors; `03` and `07` screenshots audited visually).

### Milestone 8 (Live GH Pages Deploy #7)

- **Cosmic Web Halo Reticles & Direct Picking:** Added golden/emerald halo reticles with population tags on 16 Gyr spiral halos in `src/ui/reticleOverlay.js` and canvas halo picking at `log10SpanM >= 22.0` in `src/main.js`, smoothly diving into any clicked spiral galaxy with zero hard cuts.
- **Solar System Orbital Speed Controls:** Scaled `solarSystemSim.step` symplectic substepping up to `16×` and added `Pause / 1× / 4× / 16×` pills in `SYSTEM_PREVIEW`.
- **3 Resource-Gated Ship Class Refit Presets:** Added `VNPROBE_SHIP_PRESETS` (`Deep-Core Harvester`, `Superconducting Fusion Tug`, `AlON Optical Recon Scout`) in `src/workshop/vnProbeBlueprints.js` and mounted `Refit Craft` buttons in `src/workshop/workshopUiController.js` routing strictly through `tryAdoptBlueprintAssembly`.
- **Flight Manual Modal & Mobile Touch Pad:** Added `?` Help Manual modal (`open-help` / `help-modal` / `Escape` & `?` hotkeys) and a narrow-screen translucent touch flight pad (`touch-pad`) wired to `PROBE_PLAY` thrust/boost.
- **Live GH Pages Production Verifier:** Added `scripts/verify-live-pages.mjs` asserting HTTP 200 and non-empty payloads for HTML, JS, CSS, and `relay-config.json`.

### Verification (Milestone 8)

- `npm test`: **31/31 passing** (including `tests/unit/shipPresetsAndCosmicPick.test.mjs`).
- `npm run build:pages`: **OK** (`[verify-pages-build] OK — docs/ verified`, total JS `7164.3 KiB`, zero leaked paths).
- `npm run test:e2e`: **3/3 passing** (`cycleStability.e2e.mjs` 9.0 s, `fullGameFlow.e2e.mjs` 39.9 s picking live GPU mote `#4893` `Hydrae-188 M5V` + Cosmic Web halos + Help modal + `16×` speed, `multiplayerTwoTabs.e2e.mjs` 6.1 s; 0 console/page errors).
- `node scripts/verify-live-pages.mjs`: **ALL LIVE ASSETS OK** (`https://ubernaut.github.io/ManifestDestiny/`).

### Milestone 9 (Live GH Pages Deploy #8)

- **Photorealistic Planetary, Stellar & Ring Shaders:** Added ACES filmic tone mapping (`acesFilmic`) in `SPHERE_WGSL`, domain-warped turbulent Jovian zonal jets + anticyclonic storm ovals, finer multi-octave stellar granulation, and planet-cast ring shadows in `RING_WGSL` (expanded `ringInstBuf` to 12 floats/instance with `lightDir` and `planetRadiusRatio`).
- **Live PeerCompute System Comms & Radar Ping Flares:** Added rolling 24-message `comms` log & `publishComms({ text, kind })` over `UNIVERSE_EVENTS_TOPIC` / `BroadcastChannel` / `testBus`, compact **Mesh Comms & Ping** card inside `PROBE_PLAY`, expanding cyan-emerald radar ripple rings (`pingFlares`) in `src/ui/reticleOverlay.js`, and automatic `onBeaconBuilt` structure publishing when fabricating `orbital-beacon-relay`.
- **Expanded E2E Coverage:** Added direct Cosmic Web halo click verification (`getProjectedHaloScreenPos`) in `fullGameFlow.e2e.mjs` and live two-tab PeerCompute chat verification (`"Hello from Peer A"`) in `multiplayerTwoTabs.e2e.mjs`.

### Verification (Milestone 9)

- `npm test`: **33/33 passing** (including `tests/unit/commsAndRings.test.mjs`).
- `npm run build:pages`: **OK** (`[verify-pages-build] OK — docs/ verified`, total JS `7170.0 KiB`, zero leaked paths).
- `npm run test:e2e`: **3/3 passing** (`cycleStability` 8.5 s, `fullGameFlow` 38.4 s picking live GPU mote `#7267` `Draco-553 K8V` + direct Cosmic Web halo click, `multiplayerTwoTabs` 5.8 s with live comms; 0 console/page errors; `05`, `06`, `08` screenshots audited visually).

### Milestone 10 (Live GH Pages Deploy #9)

- **Left-Panel Flex Compression Fix:** Added `.side-panel > * { flex-shrink: 0; }` in `src/styles/app.css` and set `targetList.style.maxHeight = '145px'` in `src/ui/hudController.js` so `REMOTE PEERS`, `NAVIGATION TARGETS`, action buttons, and `Mesh Comms & Ping` never squash vertically inside `PROBE_PLAY`.
- **Clouds, Ocean Sun-Glint & Stellar Corona Glow:** Added procedural drifting FBM clouds and tight solar ocean specular glint (`specTight`) on cooled habitable/ocean worlds in `SPHERE_WGSL` (`src/render/unified40OomRenderer.js`), plus additive warm stellar corona glow around resolved stars (`pxR >= 5.0`) in `src/ui/reticleOverlay.js`.
- **Explorer Mission Tracker:** Created pure `src/core/missionTracker.js` (8 monotonic stages from `genesis_16gyr` to `replicate_probe`) + `tests/unit/missionTracker.test.mjs`, wired monotonically into `src/main.js` (`window.__manifestDestiny.getState().mission`), and rendered a sleek bottom `[X/8]` pill + toggleable popover inside `src/ui/hudController.js` (responsive on both `1280×720` and `390×844`).
- **README & Live Production Smoke Test:** Authored `README.md` covering live GH Pages link, architecture, controls, and commands. Added `scripts/smoke-live-pages.mjs` and `"smoke:live"` in `package.json` to run headless Vulkan WebGPU Chromium directly against `https://ubernaut.github.io/ManifestDestiny/`.

### Verification (Milestone 10)

- `npm test`: **37/37 passing** (including 4 new `missionTracker.test.mjs` cases).
- `npm run build:pages`: **OK** (`[verify-pages-build] OK — docs/ verified`, total JS `7174.1 KiB`, zero leaked paths).
- `npm run test:e2e`: **3/3 passing** (`cycleStability` 9.1 s, `fullGameFlow` 39.1 s picking live GPU mote `#7267` `Draco-553 K8V`, `multiplayerTwoTabs` 6.8 s; 0 console/page errors; `04`, `06`, `11`, `12` screenshots audited visually — zero panel squashing, clean mission pill on desktop & mobile).

### Milestone 11 (Live GH Pages Deploy #10)

- **Crossfade Label Overlap & Accurate Peer-Count Fixes:** Updated `drawTag` in `src/ui/reticleOverlay.js` to avoid collisions even when `force === true` (vertical offset search + always pushing drawn box into `placedBoxes`) and hid the active galaxy halo reticle once `galaxyAlpha > 0.25`. Added `{ excludeSelf }` option to `chooseMostPopulatedSpiralGalaxy` (`src/net/peerComputeUniverse.js`), guarded `onSkipBigBang` / `skipBigBang` against double-entry while awaiting halos, and computed `otherCnt` strictly from remote peers so `"1 other player"` never appears when solo.
- **Procedural Jagged Asteroid Geometry (`kind == 3u`):** Added `asteroidDisp`, triaxial scaling, impact crater depression, and finite-difference displaced surface normals in `SPHERE_WGSL` (`src/render/unified40OomRenderer.js`) plus cratered regolith/metallic shading for minor bodies & belt ore clusters (`kind == 3` in `src/main.js`).
- **Orbital Transfer & Interstellar Colony Wavefront Arcs:** Created pure `src/core/orbitalTrajectories.js` (`buildTransferArcPoints`, `buildGalaxyColonyArcPoints`, `formatTargetRangeM`) and rendered curved emerald Von Neumann colony arcs across claimed systems in `GALAXY_SELECT`, dashed cyan-emerald Hohmann-style intercept arcs in `PROBE_PLAY`, and `Target: <name> · <range>` inside the VNProbe Flight card.
- **Hydrostatic Radial `P(r)` / `T(r)` Curves:** Extended `computeInteriorSummary` (`src/sim/planetInspectionSim.js`) with monotonic 16-sample `radialProfile` + `coreTempK` and rendered a clean amber `P(r)` / cyan `T(r)` chart strip beneath the cutaway globe (`src/ui/interiorCanvas.js`, `256×118`, header row strictly above curve region).

### Verification (Milestone 11)

- `npm test`: **41/41 passing** (including 4 new `orbitalTrajectories.test.mjs` cases).
- `npm run build:pages`: **OK** (`[verify-pages-build] OK — docs/ verified`, total JS `7180.3 KiB`, zero leaked paths).
- `npm run test:e2e`: **3/3 passing** (`cycleStability` 9.1 s, `fullGameFlow` 39.0 s, `multiplayerTwoTabs` 6.1 s; 0 console/page errors), plus re-run of `fullGameFlow.e2e.mjs` (39.9 s) after header spacing tweak in `interiorCanvas.js`.

### Milestone 12 (Live GH Pages Deploy #11)

- **Multi-Star Binary/Trinary Dual Illumination:** Created `src/core/multiStarLighting.js` (`computeSecondaryStarLight`), expanded `SPHERE_INSTANCE_FLOATS` from `20` to `28` (`aux2`, `light2Col`) in `src/render/unified40OomRenderer.js`, and added physically weighted secondary star diffuse/specular/Rayleigh illumination in `SPHERE_WGSL`.
- **Direct 3D Workshop Part Picking & Position Nudge:** Added `rayIntersectAabb` and `pickWorkshopPartRay` (`src/render/picking.js`), matched `ulgWorkshopRenderer.js` camera matrices in `src/main.js`, exposed `selectPart()` + `Pos:` readout + 6-axis `±0.15 m` nudge buttons inside `src/workshop/workshopUiController.js`, and verified real mouse clicking onto the 3D transparent Workshop canvas with live RGB XYZ gizmo arrows.
- **40-OOM Distant-Shell Ordering & Asteroid Focus Lock:** Caught two real 40-OOM bugs via visual screenshot audit and fixed both before shipping: (1) added `assignNonOverlappingDistantShells` (`src/core/continuousCamera.js`) so moons and background gas giants never interpenetrate in the depth buffer at 4 m scale while preserving bit-exact angular diameter; (2) moved `systemSim.step` above camera focus locking and locked `orbitTimeScale = 0.0` in `planetFocusMode`, centering jagged triaxial `Belt Ore Cluster 1` perfectly in `14-asteroid-jagged-closeup.png`.

### Verification (Milestone 12)

- `npm test`: **45/45 passing** (including `multiStarAndWorkshopPick.test.mjs` and `assignNonOverlappingDistantShells`).
- `npm run build:pages`: **OK** (`[verify-pages-build] OK — docs/ verified`, total JS `7186.3 KiB`, zero leaked paths).
- `npm run test:e2e`: **3/3 passing** (`cycleStability` 9.0 s, `fullGameFlow` 46.9 s, `multiplayerTwoTabs` 5.8 s; 0 console/page errors; `14-asteroid-jagged-closeup.png` and `09-workshop-built.png` visually spotless!).

### Milestone 13 (Live GH Pages Deploy #12)

- **Settling Spiral Galaxy & Effortless Mote Clicking:** Added pure `computeGalaxySettleFactor` (`src/sim/galaxySim.js`) running a short `2.6 s` spiral formation burst then quintically easing down (~83× slower to `0.012×` drift), paused idle camera orbit once settled or hovering a mote, and added `[data-testid="galaxy-settle-status"]` badge in `GALAXY_SELECT`.
- **First-Principles 3D Planetary SPH Mineralogy, Tectonics & Volcanism:** Created `src/sim/planetaryGeologyEngine.js` (`analyzeSphGeologySnapshot`, `applySiteMineralEnrichment`), upgraded `src/sim/planetInspectionSim.js` to `3072` parcels / `40` substeps (including differentiated minor bodies/asteroids), exported `geoF32` + extracted 1-to-1 `128×128` local SPH surface patches (`extractLandingPatch`), and added tectonic slope shading + glowing volcanic hotspots in `SPHERE_WGSL`. Kept rocky/volcanic/iron moons strictly out of the cryo clathrate mineral branch so `Norma-367 b-I` reports `Forsterite 31% / Plagioclase 19% / Basaltic 19% / Ilmenite 16%`.
- **Planetary Landing & Surface Core Drilling:** Added `GAME_PHASES.PLANET_SURFACE`, created `src/sim/planetSurfaceSim.js` wrapping ULG2's `createPlanetarySurfaceSessionWebGpu` (2-ring GPU terrain clipmap fed directly by the planet's SPH geology patch, powered retro-burn touchdown, hover/skim traversal, `drillRequested` arming during descent, `2.5×` mineral-enriched core drill), added zero-copy `SURFACE_TERRAIN_WGSL` + smooth pinpoint vacuum stars + geological strata in `src/render/unified40OomRenderer.js`, wired Field Workshop directly over live planetary terrain, and extended `missionTracker.js` to 9 steps (`land_planet`).
- **Bugs caught & fixed during verification:** Separated `leftPanel` / `rightPanel` HUD rebuild keys in `src/ui/hudController.js` so high-rate core drilling never detaches `↑ Launch to Orbit`; separated `drillRequested` vs `drillFiring` so pressing Core Drill while descending auto-lands and starts drilling immediately at `<= 8.5 m`.

### Verification (Milestone 13)

- `npm test`: **49/49 passing** (including `galaxySettleAndGeology.test.mjs` and 9-step `missionTracker.test.mjs`).
- `npm run build:pages`: **OK** (`[verify-pages-build] OK — docs/ verified`, total JS `7512.6 KiB`, zero leaked paths).
- `npm run test:e2e`: **3/3 passing** (`cycleStability` 8.6 s, `fullGameFlow` 45.7 s including landing + core-drill harvest + launch-to-orbit, `multiplayerTwoTabs` 6.2 s; 0 console/page errors; `02`, `11`, `15` screenshots visually audited!).

### Milestone 14 (Live GH Pages Deploy #13)

- **Galaxy `Freeze / Resume` Toggle & Live Settle Percentage:** Added `setFrozen`/`isFrozen` in `src/sim/galaxySim.js`, added `progress` & `frozen` to `selKey` in `src/ui/hudController.js`, and mounted `[data-testid="toggle-galaxy-freeze"]` beside the settle status readout.
- **Live 3D 5-Species SPH Parcel X-Ray & Orbital Globe Pins:** Exported `latLonDegToUnitNormal` (`src/sim/planetaryGeologyEngine.js`), added `getActiveSphParcels` / `startGenesisReplay` / `stepGenesisReplay` (`src/sim/planetInspectionSim.js`), added `mode == 5u` SPH parcel rendering (`PARTICLE_WGSL`) in `src/render/unified40OomRenderer.js`, added front-hemisphere volcano & landing-site pins (`surfacePins` in `src/ui/reticleOverlay.js`), smooth camera orbit onto selected landing sites, and `SPH 3D X-Ray` / `Replay SPH` controls.
- **Surface Mineral Outcrops, Outpost Beacons & Drill Sparks:** Exported deterministic `generateSurfaceOutcrops` (`src/sim/planetSurfaceSim.js`) producing 3 terrain-anchored crystal veins adapted to silicate/carbon/cryo mineralogy with live `24 m` proximity enrichment stacking, added `deploySurfaceBeacon` publishing directly to PeerCompute, added `partBoxes` rendering inside `renderSurfaceScene`, and added `surfaceMarkers` distance tags (`reticleOverlay.js`).

### Verification (Milestone 14)

- `npm test`: **51/51 passing** (including `sphPinsAndOutcrops.test.mjs`).
- `npm run build:pages`: **OK** (`[verify-pages-build] OK — docs/ verified`, total JS `7523.2 KiB`, zero leaked paths).
- `npm run test:e2e`: **3/3 passing** (`cycleStability` 8.1 s, `fullGameFlow` 46.3 s including Freeze toggle, SPH 3D X-Ray, volcano/landing pins, deployed beacon & core drill, `multiplayerTwoTabs` 5.6 s; 0 console/page errors; `02`, `11`, `11b`, `15` screenshots audited visually!).

### Next (Milestone 15 candidates)

- Apply the `isRockyOrVolcanic` guard inside `analyzeSphGeologySnapshot` so volcanic moons label hotspots `Mons` / `Volcanic Rift Caldera` instead of `Geyser` / `Cryo-Vent Field`.
- Replace hard dark rectangle probe shadow on `PLANET_SURFACE` with a soft radial contact shadow ellipse + richer atmospheric horizon dust plumes.
- **Remote peer surface/outpost visualization** (render other players' deployed surface beacons on shared worlds!).
- **Periodic live production performance & mobile landing-ops check.**

### Milestone 15 — Outward Sphere Winding, World-Space Observer Skybox, Surface Radar, Outcrop Autopilot & GPU Plumes (Deploy #14)

- **User-reported bug fixed (inverted planetary rotation in orbit mode):**
  - `src/render/unified40OomRenderer.js`: Fixed inside-out CCW triangle winding in `buildSphereMesh` (`(a, b, a+1, b, b+1, a+1)` → `(a, a+1, b, b, a+1, b+1)`). Previously WebGPU culled the convex front hemisphere and rendered the concave far back wall, reversing apparent rotation during camera orbit and flipping day/night terminators. Exported `buildSphereMesh` and added an outward-normal winding unit test.
  - Converted both `BACKDROP_WGSL` and `SURFACE_SKY_WGSL` (binding `frameBuf` at `@group(0) @binding(1)`) from frozen screen-space `in.uv` hashing to 3D world-space camera rays (`cubeFaceCell(rd)` + world-space Milky Way band) so stars rotate 1:1 with the orbiting observer.
  - `src/main.js`: Updated `focusBodySmooth` to compute `sunYaw` from the system's primary star so focusing a body frames its sunlit gibbous front hemisphere instead of the night side.
- **Planetary Geology & Surface Polish:**
  - `src/sim/planetaryGeologyEngine.js`: Exported `isCryoWorldEffective` and used it consistently across `classifyTectonicRegime`, `deriveMineralsAndWorkshopMaterials`, and `analyzeSphGeologySnapshot` so cold volcanic/rocky moons never receive `Geyser` / `Cryo-Vent Field` / `Water-Ice Ridge` labels.
  - `src/render/unified40OomRenderer.js`: Added `mode == 6u` in `PARTICLE_WGSL` to render ULG2's 64-byte `PlumeParticle` structs live in `renderSurfaceScene` (`plumeBuf`, `plumeCount`, camera `right`/`up` basis).
  - `src/ui/reticleOverlay.js`: Added soft translucent radial `groundShadow` ellipse (replacing hard dark rectangle box) and sleek circular `120m` `surfaceRadar` compass in the bottom-right open viewport margin showing true north, outcrops, local amber beacons, and remote emerald peer beacons.
  - `src/sim/planetSurfaceSim.js`, `src/main.js`, `src/ui/hudController.js`: Exported `computeOutcropAutopilotStep`, added clickable **Nearby Mineral Outcrops** autopilot list (`data-testid="outcrop-<id>"`), published `bodyId` on local surface beacons, rendered remote PeerCompute surface beacons grounded via `evalHeightAt` in emerald, and updated `?` Help manual & `README.md`.
- **Verification:** `npm test` **54/54 passing**; `npm run build:pages` OK (`docs/` verified, `7531.8 KiB`); `npm run test:e2e` **3/3 passing** (`cycleStability` 8.8s, `fullGameFlow` 47.9s, `multiplayerTwoTabs` 6.8s); visually audited `05-planet-closeup-true-scale.png`, `11-rocky-sph-true-scale.png`, `14-asteroid-jagged-closeup.png`, and `15-planet-surface-landed.png`.
- **Next (Milestone 16 candidates):** Prevent `Ilmenite Vein` tag from overlapping `surfaceRadar` circle in `reticleOverlay.js`; gate high-latitude white frost/snow shading in `SPHERE_WGSL` so airless volcanic moons render dark basaltic maria with fiery sulfur fissures instead of white frosting; mobile `390×844` `PLANET_SURFACE` check.

### Milestone 16 — Dry/Volcanic SPH Surface Shading, Continuous Entry/Ascent Veils & Radar Tag Exclusion (Deploy #15)

- **Rich first-principles SPH surface shading (`src/render/unified40OomRenderer.js`, `src/main.js`):**
  - Passed per-body `isCryo: isCryoWorldEffective(isSphBody ? activeSphMap : {}, b)` via `spData[o + 13]` (`inst.extra.y`).
  - Anchored dry-world topographic normalization to `refElev = select(0.35, seaLvl, inst.extra.w > 0.5)` and gated white polar/highland snow caps strictly to ocean or true cryo worlds. Transformed `Norma-367 b-I` from washed-out frost-white into Io-like golden-sulfur volcanic crust with dark basaltic ridges, and `Belt Ore Cluster 1` into deep gunmetal-bronze iron/silicate rock.
- **Continuous entry & orbital ascent transitions (`src/sim/planetSurfaceSim.js`, `src/main.js`, `src/ui/reticleOverlay.js`):**
  - Exported pure `computeSurfaceTransitionVeil(progress, { pressurePa, mode })` (`sin(u*PI)*0.68` envelope; warm plasma for `P >= 200 Pa`, cool cyan retro-plume for vacuum) and added `triggerAscentBurn()` with `42 m` retro-burn start and smooth `0.65 s` orbital ascent transition before returning to `PROBE_PLAY`.
- **Surface radar collision exclusion (`src/ui/reticleOverlay.js`):**
  - Reserved the circular `120m` `surfaceRadar` bounding box in `placedBoxes` prior to placing `surfaceMarkers` tags and extended fallback vertical offset search (`[0, -18, 18, -36, 36, -54, 54]`).
- **Verification:** `npm test` **55/55 passing**; `npm run build:pages` OK (`docs/` verified, `7534.5 KiB`); `npm run test:e2e` **3/3 passing** (`cycleStability` 9.3s, `fullGameFlow` 48.8s, `multiplayerTwoTabs` 6.7s); visually audited `11-rocky-sph-true-scale.png`, `14-asteroid-jagged-closeup.png`, and `15-planet-surface-landed.png`.
- **Next (Milestone 17 candidates):** Bilinear filtering on `sphGeo` equirectangular map lookup in `SPHERE_WGSL` (eliminates faint texel stepping visible close-up on `Norma-367 b-I`!); mobile `390×844` `PLANET_SURFACE` layout & touch playability verification; multi-planet biome audit (Earth-like ocean world & icy cryo-plume moon).

### Milestone 17 — Bilinear Bump-Mapped SPH Relief, Von Neumann Kardashev Progression & Mobile Surface Touch Actions (Deploy #16)

- **Bilinear `sphGeo` filtering & tangent-space normal relief (`src/render/unified40OomRenderer.js`):**
  - Added `sampleSphGeoBilinear(uRaw, vRaw, mw, mh)` with seamless `u32` longitudinal wrap and clamped latitude in `SPHERE_WGSL`.
  - Replaced nearest-neighbor lookup with bilinear sampling, central-difference slopes (`dU`, `dV`), fine 3D micro-relief grain (`fbm(n * 18.0)`), and tangent-space normal perturbation (`nLit`) on solid land while keeping liquid oceans mirror-smooth and Rayleigh `ndv` geometric. Completely eliminated equirectangular texel stepping on `Norma-367 b-I`.
- **Von Neumann Civilization & Sagan-Kardashev progression (`src/core/colonyProgression.js`, `src/main.js`, `src/ui/hudController.js`):**
  - Created pure `colonyProgression.js` (`formatPowerW`, `computeColonyProgression`, `K = (log10(P_W) - 6) / 10`, 5 Von Neumann tiers).
  - Rendered **Von Neumann Colony** card (`data-testid="colony-kardashev-card"`) below `Simulate Star System` in `GALAXY_SELECT` and added `K-<index> · <tierLabel>` footer inside `missionPopover`.
- **Mobile surface touch quick-actions (`src/ui/hudController.js`, `src/styles/app.css`):**
  - Added `Drill` (`touch-drill`) and `Touchdown` (`touch-touchdown`) buttons to `.touch-pad` visible only in `PLANET_SURFACE` with `flex-wrap: wrap`.
- **Verification:** `npm test` **58/58 passing** (added `colonyProgression.test.mjs`); `npm run build:pages` OK (`docs/` verified, `7538.4 KiB`); `npm run test:e2e` **3/3 passing** (including two-tab `surfacePosXZ` + `bodyId` surface beacon sync); visually audited `11-rocky-sph-true-scale.png`, `02-galaxy-select.png` (showing live `Kardashev K=0.107 · 11.82 MW · Claims: 4 · Beacons: 4`), and `12-mobile-layout.png`.
- **Next (Milestone 18 candidates):** Soften `nLit` bump-slope strength in `SPHERE_WGSL` (`2.8` → `1.1–1.4`, clamped `dU`/`dV`) to eliminate dark self-shadow crevices on volcanic calderas; multi-biome visual verification (ocean world + icy cryo-plume moon); mobile `390×844` `PLANET_SURFACE` screenshot check; PeerCompute colony leaderboard/stats polish.

### Milestone 18 — Softened SPH Bump Relief, Terrain Click-to-Navigate Waypoints, Core Sample Assays & Icy Moon Audit (Deploy #17)

- **Refined `SPHERE_WGSL` bilinear relief shading (`src/render/unified40OomRenderer.js`):**
  - Clamped central-difference slopes (`dU`, `dV` in `[-0.35, 0.35]`), softened tangent-space perturbation (`2.8` → `1.15`), toned micro-relief (`0.90 + micro * 0.20`), and blended diffuse lighting (`mix(dot(n, l), dot(nLit, l), 0.72)`) to eliminate dark self-shadow blotches while keeping sculpted volcanic ridges and icy impact craters crisp.
- **Direct 3D terrain raycast waypoints & Core Sample mineral assays (`src/sim/planetSurfaceSim.js`, `src/main.js`, `src/ui/hudController.js`, `src/ui/reticleOverlay.js`):**
  - Exported pure `raycastTerrainHeight` (ray-march + 6-step bisection) and `buildCoreAssayRecord`.
  - Wired `PLANET_SURFACE` clicks to outcrops (`setTargetOutcrop`) or arbitrary curved terrain (`setTargetWaypoint` with cyan marker & pulsing circle on the `120m` `surfaceRadar`).
  - Added `Core Sample` button (`surface-core-sample`) beside `Deploy Beacon`, `CORE SAMPLE ASSAY` card (`surface-assay-card`), and PeerCompute `comms` discovery broadcast.
- **Verification:** `npm test` **60/60 passing**; `npm run build:pages` OK (`docs/` verified, `7542.7 KiB`); `npm run test:e2e` **3/3 passing**; visually audited **`11-rocky-sph-true-scale.png`** (Io-like golden sulfur volcanic moon), **`11c-icy-moon-sph.png`** (same-temp `160 K` cratered frost moon `Norma-367 b-II`, `Water 46% · Methane 20%`), and **`15-planet-surface-landed.png`** (`p2p-mesh · 2 online`, probe drilled on `Ilmenite Vein · 0 m`, Core Assay recorded, zero radar overlap).
- **Next (Milestone 19 candidates):** Compact `PLANET_SURFACE` left panel (`CORE SAMPLE ASSAY` scrolled cleanly above fold alongside comms); mobile `390×844` `PLANET_SURFACE` E2E screenshot verification; colony discovery log / PeerCompute assay feed across players; Earth-like ocean world screenshot audit.

### Milestone 19 — Persistent Core Assay Log, Right-Panel Surface Layout, Rotary Core Drill & 4th Ship Refit, Mobile Surface Audit (Deploy #18)

- **Persistent Core Sample Assay log (`src/core/saveStore.js`, `src/main.js`, `src/core/colonyProgression.js`):**
  - Persisted up to 24 sanitized `coreAssays` records across page reloads (`saveGameState`/`loadGameState`), hydrated at boot into `discoveredAssays`, and surfaced `assayCount` as `Surveys` inside `colony-kardashev-card`.
- **Clean 720p `PLANET_SURFACE` right-panel layout (`src/ui/hudController.js`):**
  - Moved `CORE SAMPLE ASSAYS` (`surface-assay-card`, up to 3 most recent entries) beneath `Open Field Workshop` in `rightPanel` so both panels sit cleanly above the fold on 720p.
- **New geology Workshop hardware (`src/workshop/vnProbeBlueprints.js`):**
  - Added `'planetary-core-drill'` (**Rotary Core Drill Rig**: `SiC` auger cone + `Ti` stabilizer collar + `Cu` high-torque drive coil, boosting `miningRateKgS` via `+22_000` refractory drill `miningPowerW`).
  - Added `'surface-geology-lander'` (**Planetary Geology Lander**) as the 4th strictly resource-gated ship class refit.
- **Verification:** `npm test` **61/61 passing**; `npm run build:pages` OK (`docs/` verified, `7546.1 KiB`); `npm run test:e2e` **3/3 passing**; visually audited `15-planet-surface-landed.png` (clean full assay card in right panel!) and `15b-mobile-surface-layout.png` (`390×844`, single-row `▲ ◀ ▼ ▶ Boost Drill Touchdown`, zero overflow!).
- **Next (Milestone 20 candidates):** Mobile `<= 900px` polish (`surfaceRadar` moved top-right or hidden behind stacked panels, tighter `16vh` panel cap so more of the VNProbe shows); Earth-like ocean world shader audit; PeerCompute colony shared discovery feed across players.

### Milestone 20 — PeerCompute Shared Discovery Atlas, Mobile Upper-Right Radar, Mining Framing & README Update (Deploy #19)

- **PeerCompute Shared Discovery Atlas (`src/net/peerComputeUniverse.js`, `src/main.js`, `src/ui/hudController.js`):**
  - Added `assays` CRDT namespace to `createInMemoryUniverseBus`, `sync-request` late-join replay, `stateManager.observeNamespace`, and `getSnapshot()`, plus `publishAssay(assayId, payload)`.
  - Wired `onTakeCoreSample` to publish discoveries to the mesh, counted mesh-wide assays in `computeColonyProgression`, and displayed up to 2 recent discoveries (`[callsign] mineralName · coordsLabel`) inside `colony-kardashev-card`.
- **Mobile `<= 900px` polish (`src/ui/reticleOverlay.js`, `src/styles/app.css`):**
  - Positioned `surfaceRadar` in the open upper-right sky (`cx = w - 46, cy = 128, r = 34`) on narrow viewports so it never hides behind stacked panels.
  - Tightened mobile `.side-panel` `max-height` from `20vh` to `17vh`.
- **Mining framing, hint typography & docs (`src/main.js`, `src/ui/hudController.js`, `README.md`):**
  - Framed `approachAndHarvestFast` toward the sunlit moon behind the 4 m probe (`yaw = awayYaw, pitch = 0.14`).
  - Changed `4m↔AU` glyph squeeze to `4m - AU` and updated `README.md` with Milestones 16–20.
  - Caught & removed two duplicate `net.publishAssay` blocks accidentally matched in `onSendComms`/`onSendPing` before final test run.
- **Verification:** `npm test` **62/62 passing**; `npm run build:pages` OK (`docs/` verified, `7547.3 KiB`); `npm run test:e2e` **3/3 passing** (including two-tab `assays` CRDT replication); visually audited **`08-probe-mining.png`** (4 m probe firing helical laser onto sunlit `Norma-367 b-I` with banded `Norma-367 b` behind!), **`15b-mobile-surface-layout.png`** (upper-right radar clear in sky + full probe above `17vh` panels!), and **`02-galaxy-select.png`**.
- **Next (Milestone 21 candidates):** Live workshop preview/build test of the new `planetary-core-drill` and `surface-geology-lander`; Earth-like ocean world & carbon `SiC` world visual checks; continuous code quality & bundle performance audit.

### Milestone 21 — Herbig-Haro Bipolar MHD Jets, Protostellar Corona, Workshop UX Polish & Habitable Super-Earth Audit (Deploy #20)

- **Nebular Genesis visuals (`src/sim/nebularGenesisSim.js`, `src/main.js`, `src/ui/reticleOverlay.js`):**
  - Extended MHD jet persistence (`0.42..0.70`, dispose at `0.72`), bumped early MHD advance (`substeps: 2 → 5`), enlarged jet cloud (`worldScale * 1.65`, `alphaGain: 0.92`), and added a luminous radial `nebulaCoreGlow` protostellar accretion corona with diffraction spikes.
- **Workshop Fabricator UX & live telemetry (`src/workshop/workshopUiController.js`):**
  - Exported pure DOM-free `sortBlueprintsByAffordability` (ready modules sorted first with `X/8 ready` counter) and `formatLiveDagTelemetry` (ignores cold `<= 40 K` deep-space ambient when probe parts are warm).
  - Added live green/red elemental delta preview chips and `(Ready)` / `(Need Elements)` styling on all 4 Ship Class Refits.
- **E2E robustness fix (`tests/e2e/fullGameFlow.e2e.mjs`):**
  - Updated 3D Workshop ray-pick nudge assertion to compare all parts' `origYs` (handles front-occluding sub-part hits after M20's side-angle mining camera framing) and added `04b-habitable-world-sph.png` capture.
- **Verification:** `npm test` **64/64 passing**; `npm run build:pages` OK (`docs/` verified, `7549.1 KiB`); `npm run test:e2e` **3/3 passing**; visually audited **`03-nebular-genesis.png`** (glowing protostellar corona + magenta/cyan MHD jets + frost line!), **`04b-habitable-world-sph.png`** (`Draco-553 b` habitable ocean super-earth with cobalt seas, green continents, clouds, `CH4`/`NH3` spectrograph, `Dynamo: Active`!), **`09-workshop-built.png`**, and **`10-workshop-multiphysics.png`** (`LIVE DAG · step 7 · t=0.112s · Peak 298 K · 2 bodies`, `2/8 READY`!).
- **Next (Milestone 22 candidates):** Surface-sky nebula/planet horizon backdrop (visible giant planet/star overhead when landed on a moon!), orbital-to-Workshop code cleanliness & bundle check, and continuous PeerCompute resilience polish.

### Milestone 22 — True-Scale Surface Sky Ephemeris: Towering Parent Gas Giants, Rings & Stars Overhead (Deploy #21)

- **First-principles surface sky ephemeris (`src/sim/planetSurfaceSim.js`):**
  - Exported pure `computeSurfaceSkyBodies(landedBody, allBodies, { skyDistM = 2800 })`: builds an exact orthonormal horizon basis preserving true 3D relative angular separation and sunlit phase directions (`lightDir`) for host star(s), parent gas/ice giants, and sibling moons (`atan2(R, dist)`).
- **Zero-Z-fight sky sphere & ring pass (`src/render/unified40OomRenderer.js`, `src/main.js`):**
  - Updated `renderSurfaceScene` to draw `spPipe` (`dummySphGeoBuf`, `lf[40] = -1`) and `ringPipe` directly after `surfSkyPipe` and before `terrainVertBuf` so curved GPU mountains and boulders naturally occlude rising giants, rings, and stars along the horizon.
  - Added daytime `skySunDir` alignment and soft `sunCorona` glow on the host star overhead.
  - Fixed one typo (`sCountCheck(spCount)` → `spCount > 0`) caught before running tests.
- **Verification:** `npm test` **65/65 passing**; `npm run build:pages` OK (`docs/` verified, `7553.8 KiB`); `npm run test:e2e` **3/3 passing**; visually audited **`15-planet-surface-landed.png`** & **`15b-mobile-surface-layout.png`** (massive sunlit banded gas giant **`Norma-367 b`** looming majestically above the jagged moon horizon on both desktop AND mobile!).
- **Next (Milestone 23 candidates):** Slight `elevTilt` adjustment (`0.28 → 0.16`) so the full banded gas giant disk clears the topbar cleanly in `15-planet-surface-landed.png`; Workshop live build E2E check for `planetary-core-drill` / `surface-geology-lander`; code-splitting / lazy-chunk warning review.

### Milestone 23 — Surface Sky Labels, Topbar Tag Clamping, Keplerian Orbital Telemetry & Field Workshop E2E (Deploy #22)

- **Surface sky framing & labels (`src/sim/planetSurfaceSim.js`, `src/main.js`, `src/ui/reticleOverlay.js`):**
  - Lowered `elevTilt` (`0.28 → 0.18` with parent giant, `0.44 → 0.36` otherwise) so banded giant disks clear the topbar more cleanly while staying well above the horizon (`sin(0.18) = 0.179 > 0.15`).
  - Added `name` and `distM` to `skySpheres` records and pushed subtle `kind: 'sky'` markers for host stars and gas giants on `PLANET_SURFACE` (`Norma-367 b (Gas Giant) · 374.4 Mm`).
  - Fixed topbar label clipping caught during visual audit by clamping `drawTag` initial `ty` to `[minTop, maxTop]` (`58 px` desktop / `96 px` mobile) and anchoring sky labels near `+0.08 * radius`, cleanly fixing both `15-planet-surface-landed.png` and `06-probe-4m-true-scale.png` (`Belt Asteroid Cluster` label).
- **First-principles Keplerian orbital telemetry (`src/core/orbitalTelemetry.js`, `src/main.js`, `src/ui/hudController.js`):**
  - Added pure DOM-free `computeProbeOrbitalTelemetry(probeState, targetBody)` computing `distM`, `altitudeM`, `localG`, `vCircMS`, `vEscMS`, `vRelMS`, and `regime` (`Bound Orbit` vs `Hyperbolic Escape`).
  - Wired into `buildHudContext`, `window.__manifestDestiny.getState()`, and a crisp 1-line readout inside `VNProbe Flight` (`v_circ 0.79 km/s · v_esc 1.12 km/s · Bound Orbit`).
- **Tests (`tests/unit/orbitalTelemetry.test.mjs`, `tests/e2e/fullGameFlow.e2e.mjs`):**
  - Verified exact Earth 400 km LEO kinematics (`v_circ ≈ 7.67 km/s`, `v_esc ≈ 10.85 km/s`, `localG ≈ 8.69 m/s²`), relative-velocity hyperbolic escape detection, and null/inside-radius clamping.
  - Added on-surface Field Workshop E2E flow asserting `fab-planetary-core-drill` visibility and clean `WORKSHOP_BUILD → PLANET_SURFACE` round-trip (`15c-field-workshop-on-surface.png`).
- **Verification:** `npm test` **68/68 passing**; `npm run build:pages` OK (`docs/` verified, `7555.7 KiB`); `npm run test:e2e` **3/3 passing**; visually audited **`15-planet-surface-landed.png`**, **`15c-field-workshop-on-surface.png`**, and **`06-probe-4m-true-scale.png`**.
- **Next (Milestone 24 candidates):** Live Workshop build/refit verification for `planetary-core-drill` / `surface-geology-lander` + visual audit of lander geometry on terrain; carbon (`SiC`/graphite) world SPH visual audit; surface atmospheric horizon haze & ring-arc polish; WebGPU resource-disposal/memory stress audit & Vite chunk-splitting review.

### Milestone 24 — World-Space Atmospheric Sky Scattering, PeerCompute `requestSync()`, Vite 8 Code-Splitting & Live On-Surface Fabrication (Deploy #23)

- **World-space surface sky scattering & full giant framing (`src/render/unified40OomRenderer.js`, `src/main.js`):**
  - Moved camera ray `rd` computation unconditionally outside the vacuum check in `SURFACE_SKY_WGSL`, adding elevation-based gradient blending, Mie/Rayleigh forward solar scattering, twilight horizon glow scaled by `opticalDepth`, and smooth star visibility fading above the horizon (`smoothstep(0.05, 0.35, opt)` × `smoothstep(-0.02, 0.16, rd.y)`).
  - Lowered landing arrival `pitch` (`0.14 → 0.08`) and raised `tgtSurf` aim (`+0.3 → +0.65 m`) so the entire banded `Norma-367 b` gas giant disk clears the topbar completely on desktop while staying crisp on mobile.
- **PeerCompute reconnection resilience (`src/net/peerComputeUniverse.js`, `tests/unit/peerComputeUniverse.test.mjs`):**
  - Added and exported `requestSync()` (publishes presence, sends `sync-request`, calls `stateManager.requestProviderSync()`), triggered immediately when `connectedPeers > prevPeers` and on `window` `'online'` events (unsubscribed cleanly in `stop()`).
  - Added unit test verifying replay across all CRDT namespaces while preserving monotone depletion and earliest-claim immutability.
- **Vite 8 Rolldown vendor code-splitting (`vite.config.mjs`, `scripts/verify-live-pages.mjs`):**
  - Configured `build.rolldownOptions.output.codeSplitting.groups`, reducing entry `index-*.js` from **7,213.82 kB → 282.35 kB (`91.64 kB` gzip)** alongside `vendor-peercompute` (`2,463.79 kB`) and `vendor-ulg2` (`4,961.71 kB`) with zero TDZ/WebGPU runtime issues.
  - Upgraded `verify-live-pages.mjs` to recursively follow relative static chunk imports (`from"./..."` / `import"./..."`) and assert HTTP 200 on every split chunk.
- **Live on-surface Field Workshop E2E (`tests/e2e/fullGameFlow.e2e.mjs`):**
  - Verified `preset-surface-geology-lander` visibility, strict surface deficit block on `fab-planetary-core-drill`, and live fabrication of `fab-solar-collector-wing` (`workshopParts` +1, cargo mass decreased, `capabilities.solarPowerW` increased while total bus `powerW` remained honestly floored at `25 kW`, visually mounting the new silicon wing onto the hovering probe in `15c-field-workshop-on-surface.png`).
- **Verification:** `npm test` **69/69 passing**; `npm run build:pages` OK (`docs/` verified, `1.03s`, `7556.5 KiB` across split chunks); `npm run test:e2e` **3/3 passing**; visually audited **`15-planet-surface-landed.png`**, **`15b-mobile-surface-layout.png`**, and **`15c-field-workshop-on-surface.png`**.
- **Next (Milestone 25 candidates):** Surface-sky screenshot audit on an **atmospheric** habitable world (showing Mie/Rayleigh twilight glow!); carbon (`SiC`/graphite) world SPH visual audit; `surface-geology-lander` visual preview/terrain clearance audit; further PeerCompute offline/reconnect UX indicator & WebGPU memory/disposal stress check.

### Milestone 25 — Inverse-Square Stellar Irradiance, Honest Power Breakdown, Giant Twilight Wrap & Click-to-Sync (Deploy #24)

- **First-principles bolometric irradiance & transparent power UI (`src/core/orbitalTelemetry.js`, `src/workshop/vnProbeBlueprints.js`, `src/workshop/workshopUiController.js`, `src/ui/hudController.js`, `src/main.js`):**
  - Exported `L_SUN_W`, `SIGMA_SB_SI`, and pure `computeLocalStellarFluxWM2(probePosM, bodies)` summing inverse-square stellar flux across single, binary, and trinary systems with Stefan-Boltzmann fallback.
  - Replaced the artificial `25 kW` power floor in `deriveProbeCapabilitiesFromAssembly` with `busPowerW = 15_000` + `solarPowerW` + `nuclearPowerW` so fabricating a silicon solar wing (or approaching the star) honestly moves `powerW`, `solarPowerW`, `miningRateKgS`, and `thrustN`.
  - Wired `getCurrentLocalSolarFluxWM2()` into the Workshop Fabricator, `VNProbe Flight` HUD, `buildHudContext`, `getState()`, and harvesting/flight loops (`06-probe-4m-true-scale.png` shows real dim-M3V `141 W/m² → Power: 15.09 kW (Solar 0.09 kW)`!).
- **Gas-giant twilight wrap & clickable mesh sync (`src/render/unified40OomRenderer.js`, `src/ui/hudController.js`, `src/main.js`):**
  - Added subtle atmospheric terminator wrap strictly for gas/ice giants (`kind == 2u`, `smoothstep(-0.38, 0.35, dot(n, lDir)) * 0.085`).
  - Made `md-net-status` clickable (`data-testid="net-sync-btn"`) invoking `net.requestSync()` with a toast notification.
- **Tests (`tests/unit/orbitalTelemetry.test.mjs`, `tests/e2e/fullGameFlow.e2e.mjs`):**
  - Added unit tests verifying Sun `1 AU` (`~1361 W/m²`), inverse-square scaling, binary star summation, and Stefan-Boltzmann fallback.
  - Strengthened on-surface `fab-solar-collector-wing` E2E to assert BOTH `solarPowerW` AND `powerW` increase; added optional `15d-atmospheric-surface-landing.png` hook on habitable worlds (not triggered in this random first system seed).
- **Verification:** `npm test` **72/72 passing**; `npm run build:pages` OK (`docs/` verified, `1.36s`, `7558.4 KiB`, `index` `284.28 kB`); `npm run test:e2e` **3/3 passing**; visually audited **`06-probe-4m-true-scale.png`**, **`15-planet-surface-landed.png`**, and **`15c-field-workshop-on-surface.png`**.
- **Next (Milestone 26 candidates):** Tighten `PROBE_PLAY` left-panel `targetList` height (`145px → 108px`) so `Land on Planet Surface` fits completely above the bottom fold at `720p` (spotted in `06-probe-4m-true-scale.png`); capture & visually audit an atmospheric habitable world landing (`15d-atmospheric-surface-landing.png`) deterministically on a known habitable system/body; carbon (`SiC`/graphite) world SPH visual audit; `surface-geology-lander` refit visual clearance audit on terrain.

### Milestone 26 — Radiative Greybody Thermal Equilibrium, In-Place 60 fps Telemetry & 720p Probe HUD Fit (Deploy #25)

- **First-principles thermal equilibrium (`src/core/orbitalTelemetry.js`, `src/workshop/vnProbeBlueprints.js`, `src/main.js`):**
  - Exported pure `computeProbeThermalEquilibriumK` using Cauchy's convex projected cross-section (`A_proj = A_total / 4`) returning `equilibriumTempK`, `absorbedSolarW`, `wasteHeatW`, and regime `status` (`Nominal` / `Warm` / `Thermal Alert`).
  - Real bug caught & fixed by unit test: `Math.max(1e-6, ...)` clamped `emissivity * SIGMA_SB_SI * area` (`8.68e-7` for an `18 m²` probe) up to `1e-6`, artificially cooling equilibrium temp from `257.2 K → 248.2 K`; lowered floor to `1e-12`.
  - Exposed `radiatorAreaM2` on `deriveProbeCapabilitiesFromAssembly` and wired `probeThermal` into `buildHudContext` and `window.__manifestDestiny.getState()`.
- **Clean 720p `PROBE_PLAY` layout & zero-teardown 60 fps telemetry (`src/ui/hudController.js`):**
  - Tightened `peerList` (`76px → 54px`) and `targetList` (`145px → 106px`) so **`Land on Planet Surface`** fits cleanly above the fold (`box.y + box.height <= 680`) at `1280×720` even with remote peers online (`06-probe-4m-true-scale.png`).
  - Combined `Flux: 252 W/m² · T_hull: 248 K (Nominal)` into `#md-probe-live-thermal` (`probe-thermal-readout`) and added in-place 60 fps `textContent` streaming for `#md-probe-live-power`, `#md-probe-live-thermal`, `#md-probe-live-orbit`, and `#md-surf-live-status` (`Alt` + `Pos: (33, 26) m`).
- **Verification:** `npm test` **73/73 passing**; `npm run build:pages` OK (`docs/` verified, `1.12s`, `7560.9 KiB`, `index` `286.84 kB`); `npm run test:e2e` **3/3 passing** (including `probe-thermal-readout` & `land-on-planet` bounding box checks); visually audited **`06-probe-4m-true-scale.png`** and **`15-planet-surface-landed.png`** (`15d` skipped because system 1 seed didn't include a matching atmospheric label).
- **Next (Milestone 27 candidates):** Deterministically find/land on an atmospheric world in E2E (or print first-system planet classes to target `pressurePa > 200 Pa`) to visually audit `15d-atmospheric-surface-landing.png` Mie/Rayleigh twilight glow; carbon (`SiC`/graphite) world SPH visual audit; `surface-geology-lander` refit visual clearance check on terrain; WebGPU memory/disposal audit across repeated landings.

### Milestone 27 — Tsiolkovsky Delta-v Budget, Multi-Landing WebGPU Stress, Atmospheric Landing Audit & README Refresh (Deploy #26)

- **First-principles propulsion budget (`src/core/orbitalTelemetry.js`, `src/main.js`, `src/ui/hudController.js`, `src/workshop/workshopUiController.js`):**
  - Exported `G0_SI` and pure `computeProbePropulsionBudget` computing MPD/Lorentz `vExhaustMS`, `ispS`, `propellantKg`, `wetMassKg`, Tsiolkovsky `deltaVMS`, and local `twr`.
  - Displayed compactly on `#md-probe-live-mass` (`10.49 t · 819 kN · Δv 0.0 km/s`, streamed in-place at 60 fps, keeping `Land on Planet Surface` cleanly above the 720p fold!) and inside the Workshop Fabricator `Cargo` summary (`Δv` & `I_sp`).
- **Multi-landing WebGPU stress & atmospheric surface audit (`tests/e2e/cycleStability.e2e.mjs`, `tests/e2e/fullGameFlow.e2e.mjs`, `src/main.js`):**
  - Exposed compact `bodiesSummary` on `window.__manifestDestiny.getState()`.
  - Extended `cycleStability.e2e.mjs` to perform `>= 2` full `PLANET_SURFACE` GPU terrain/SPH allocations & disposals across 4 star cycles with zero console/page errors (`47.3s`), and deterministically captured **`15d-atmospheric-surface-landing.png`** (**`Draco-553 b (Greenhouse)`**, **`61.093 atm · 781 K`**, amber Mie/Rayleigh sky + horizon haze + `ATMOSPHERIC ENTRY · RETRO-BURN` plasma veil!).
  - Updated `README.md` documenting surface sky ephemeris, Keplerian/irradiance/thermal/Tsiolkovsky telemetry, `requestSync()`, and Vite 8 vendor chunk-splitting.
- **Verification:** `npm test` **74/74 passing**; `npm run build:pages` OK (`docs/` verified, `1.31s`, `7562.7 KiB`, `index` `288.68 kB`); `npm run test:e2e` **3/3 passing** (`2.0m`, `0` errors); visually audited **`15d-atmospheric-surface-landing.png`**, **`06-probe-4m-true-scale.png`**, and **`15c-field-workshop-on-surface.png`**.
- **Next (Milestone 28 candidates):** Investigate floating/horizon boulder height offset spotted on **`15d-atmospheric-surface-landing.png`** (likely ULG2 `boulderVertBuf` Y placement vs curved planet horizon droop at `Alt: 31.6 m`); carbon (`SiC`/graphite) world SPH visual audit; `surface-geology-lander` refit visual clearance check on terrain; tone-mapped `SURFACE_SKY_WGSL` contrast refinement under ultra-high pressure (`60+ atm`) greenhouse skies.

### Milestone 28 — ACES-Matched Atmospheric Horizon Blending & Live Surface `TWR` Telemetry (Deploy #27)

- **Seamless ACES-matched atmospheric horizon (`src/render/unified40OomRenderer.js`):**
  - Added `skyAces` (identical curve to `surfAces`) to `SURFACE_SKY_WGSL`, refined `horizBand` (`0.22 → 0.16`), and deepened distance haze (`0.00055 → 0.00072`, `max 0.96` opacity on thick atmospheres) so high-pressure greenhouse horizons blend seamlessly without clipping to lemon-yellow while preserving bright crisp vacuum stars.
- **Live surface `TWR` telemetry (`src/main.js`, `src/ui/hudController.js`, `tests/unit/orbitalTelemetry.test.mjs`, `tests/e2e/cycleStability.e2e.mjs`):**
  - Used actual surface `gravityMS2` for `propulsionBudget.twr` inside `PLANET_SURFACE` (`buildHudContext` & `getState()`).
  - Streamed live `TWR` in-place onto `#md-surf-live-grav` (`zero` extra rows): **`Draco-553 b (Greenhouse)`** shows **`g = 19.19 m/s² · T = 802 K · TWR 4.1×`** vs **`Norma-367 b-I` (Moon)** **`g = 2.22 m/s² · T = 178 K · TWR 30.2×`**.
  - Added unit test confirming inverse `twr` scaling with gravity and total mass, and bumped `15d-atmospheric-surface-landing.png` wait (`600 → 1400 ms`).
- **Verification:** `npm test` **75/75 passing**; `npm run build:pages` OK (`docs/` verified, `1.26s`, `7563.5 KiB`, `index` `289.50 kB`); `npm run test:e2e` **3/3 passing** (`1.5m`, `0` errors); visually audited **`15d-atmospheric-surface-landing.png`** (seamless Venera-13 golden-ochre horizon!), **`15-planet-surface-landed.png`** (crisp vacuum stars + banded `Norma-367 b` storm spot + `TWR 30.2×`!), and **`09-workshop-built.png`**.
- **Next (Milestone 29 candidates):** Carbon (`SiC`/graphite) world SPH visual audit; `surface-geology-lander` refit visual preview on terrain; ocean-world (`liquid sea`) surface landing screenshot audit (verify specular rolling water horizon with `SURFACE_SKY_WGSL`); minor `Workshop` panel top-scroll summary verification (`Power` + `Δv / I_sp`).

### Milestone 29 — Hohmann Transfer Δv, Sutton-Graves Atmospheric Entry Profile & Ringed-Giant Surface Audit (Deploy #28)

- **First-principles transfer & entry physics (`src/core/orbitalTelemetry.js`, `src/main.js`, `src/ui/hudController.js`):**
  - Exported `R_GAS_SI`, pure `computeHohmannTransferTelemetry(probePosM, targetBody, primaryStar)` (`dv1MS`, `dv2MS`, `dvTotalMS`, `transferTimeDays`), and pure `computeAtmosphericEntryProfile` (ideal-gas `rhoSurfaceKgM3`, hydrostatic `scaleHeightM`, Sutton-Graves `peakHeatFluxWM2`, entry `regime`).
  - Wired both into `buildHudContext`, `window.__manifestDestiny.getState()`, live in-place `#md-probe-live-target` (`Δv_H` + time-of-flight), surface `P = ... atm · ρ ... kg/m³ · H ... km` line, and Low-TWR warning on `↑ Launch to Orbit` when `TWR < 1.25×`.
- **Tests (`tests/unit/orbitalTelemetry.test.mjs`, `tests/e2e/fullGameFlow.e2e.mjs`):**
  - Verified exact Earth→Mars Hohmann transfer (`~5593 m/s`, `~258.9 d`, inward symmetry), Earth sea-level (`1.225 kg/m³`, `8425 m`), super-greenhouse, and vacuum regimes.
  - Scrolled `#panel-right` to `scrollTop = 0` before `15c-field-workshop-on-surface.png`.
- **Verification:** `npm test` **77/77 passing**; `npm run build:pages` OK (`docs/` verified, `1.26s`, `7566.7 KiB`, `index` `292.74 kB`); `npm run test:e2e` **3/3 passing** (`1.5m`, `0` errors); visually audited **`15d-atmospheric-surface-landing.png`** (**`Draco-553 f-I`** Titan-like cryo moon under **ringed `Draco-553 f`** with `P = 1.401 atm · ρ 6.6 kg/m³ · H 9.7 km`!), **`15c-field-workshop-on-surface.png`** (**`Norma-367 (M3V)` corona grazing `Norma-367 b`**, top Workshop card visible!), and **`06-probe-4m-true-scale.png`**.
- **Next (Milestone 30 candidates):** Fix tiny orphan `s)` wrap on `Cargo: 4.80 t / 347.48 t · Δv 1.9 km/s (I_sp 1835 s)` in `workshopUiController.js`; add **Atmospheric Entry Heating & Regime** display badge right inside `surfaceTransitionVeil` (`ATMOSPHERIC ENTRY · ... MW/m²`); investigate subtle distant-boulder Y curvature droop on `15d-atmospheric-surface-landing.png`; ocean-world & carbon-world surface audits.

### Milestone 30 — Sutton-Graves Entry Heating Banner, Child Fleet Target Assignment & Workshop Wrap Polish (Deploy #29)

- **Entry heating & regime veil (`src/sim/planetSurfaceSim.js`, `src/main.js`, `tests/unit/sphPinsAndOutcrops.test.mjs`):**
  - Extended `computeSurfaceTransitionVeil` to format Sutton-Graves `peakHeatFluxWM2` (`MW/m²` / `kW/m²`) and atmospheric `regime`; extended atmospheric entry veil duration (`1.0 → 1.8 s`).
  - Visually verified **`SUPER-GREENHOUSE SHIELD · 288.6 MW/m²`** live on **`15d-atmospheric-surface-landing.png`** (`Draco-701 e (Sub-Neptune)`, **`CH4 Flora`** lavender terrain + amber horizon haze!).
- **Child VNProbe fleet command (`src/sim/childProbeFleet.js`, `src/ui/hudController.js`, `src/main.js`, `tests/unit/childProbeFleetAndWings.test.mjs`):**
  - Added `assignFleetTarget(systemId, targetBodyId)`, `totalHarvestRateKgS`, and `assignedTargetId`; wired conditional `Assign Fleet (N) → Target` button and mined total onto `Child Probes:` line without disturbing `720p` layout above fold.
- **Workshop orphan-wrap fix (`src/workshop/workshopUiController.js`):**
  - Tightened to crisp single-line `Cargo 4.80 t/347.48 t · Δv 1.9 km/s · Isp 1835s` (`15c-field-workshop-on-surface.png`).
- **Verification:** `npm test` **78/78 passing**; `npm run build:pages` OK (`docs/` verified, `1.10s`, `7568.1 KiB`, `index` `294.24 kB`); `npm run test:e2e` **3/3 passing** (`1.5m`, `0` errors); visually audited **`15d-atmospheric-surface-landing.png`** and **`15c-field-workshop-on-surface.png`**.
- **Next (Milestone 31 candidates):** Atmospheric molar-mass & regime accuracy polish spotted on **`15d-atmospheric-surface-landing.png`** (`Sub-Neptune` is H₂/He `~0.0023 kg/mol` instead of Earth `0.02897 kg/mol`, and `SUPER-GREENHOUSE` should require warm `tempK > 420 K` vs `HIGH-PRESSURE CRYOGENIC` at `157 K`!); wire **Hohmann Transfer Autopilot** or **Live Surface Wind/Dust Drift**; carbon (`SiC`/graphite) world SPH visual audit.

### Milestone 31 — Atmospheric Molar-Mass Inference, Cryo Entry Regime, Live Wind Drift & Hohmann E2E (Deploy #30)

- **First-principles gas-envelope physics (`src/core/orbitalTelemetry.js`, `src/main.js`, `tests/unit/orbitalTelemetry.test.mjs`):**
  - Exported pure `inferAtmosphericMolarMassKgMol(bodySpec)` (`0.0023` H₂/He sub-Neptunes/giants, `0.04401` CO₂/SO₂ greenhouse/volcanic, `0.026` N₂/CH₄ cryo/Titan, `0.02897` N₂/O₂ terrestrial) and replaced all 3 inline molar-mass checks in `src/main.js`.
  - Refined `computeAtmosphericEntryProfile` high-pressure cold regime (`p >= 500 kPa && T < 350 K` → `High-Pressure Cryo Entry`) and added logarithmic surface `windSpeedMS` (`0` in vacuum).
- **Live surface wind/dust drift overlay (`src/ui/reticleOverlay.js`, `src/main.js`):**
  - Added 18 lightweight camera-yaw-reactive translucent drift wisps scaled by `windSpeedMS` and `log10(1 + rhoKgM3)` on atmospheric worlds (`pressurePa >= 200`), zero streaks in vacuum.
- **Live Hohmann transfer E2E (`tests/e2e/fullGameFlow.e2e.mjs`):**
  - Clicks a distant non-star planet (`nav-*`) in `PROBE_PLAY`, asserts live `hohmannTransfer` (`dvTotalMS > 100`, `transferTimeDays > 1`) and `#md-probe-live-target` contains `Δv_H`, then restores local target selection.
- **Verification:** `npm test` **79/79 passing**; `npm run build:pages` OK (`docs/` verified, `1.13s`, `7569.5 KiB`, `index` `295.63 kB`); `npm run test:e2e` **3/3 passing** (`1.5m`, `0` errors); visually audited **`15d-atmospheric-surface-landing.png`** (**`Draco-701 b (Super-Earth)`**, **`DENSE AEROCAPTURE · 43.7 MW/m²`**, `P = 1.232 atm · ρ 1.1 kg/m³ · H 5.2 km`!) and **`15-planet-surface-landed.png`** (vacuum, zero streaks!).
- **Next (Milestone 32 candidates):** Carbon (`SiC`/graphite) world SPH visual audit; `surface-geology-lander` refit visual preview on terrain; live **Child VNProbe Fleet** spawn & `Assign Fleet` E2E verification; **Orbital Inclination / Node / Periapsis-Apoapsis** Keplerian orbital elements telemetry or **Surface Audio Wind Ambience** (`audioSynth.js` filtered noise scaled by `windSpeedMS`!).

### Milestone 32 — Vis-Viva & Laplace-Runge-Lenz Orbital Elements, Procedural Wind Audio & Ocean Super-Earth Audit (Deploy #31)

- **Exact Keplerian orbital elements (`src/core/orbitalTelemetry.js`, `src/ui/hudController.js`, `tests/unit/orbitalTelemetry.test.mjs`):**
  - Extended `computeProbeOrbitalTelemetry` with `specificEnergyJPerKg`, `eccentricity`, `semiMajorAxisM`, `periapsisAltM`, `apoapsisAltM`, and `orbitalPeriodS` using vis-viva and Laplace-Runge-Lenz eccentricity vectors.
  - Verified exact `e = 0`, `r_p = r_a = 400 km`, and ISS period `~5545 s` at `sqrt(mu/r)`, sub-circular apoapsis/periapsis dip at `7670 m/s`, elliptical orbits, and hyperbolic escape (`e >= 1`, `apoapsis = Infinity`).
  - Surfaced compact `e=0.XX (Bound)` readout on `#md-probe-live-orbit` (when non-impacting bound) and `· Wind XX m/s` on `Biome:` line during atmospheric landings.
- **Procedural WebAudio wind ambience (`src/ui/audioSynth.js`, `src/main.js`):**
  - Added `setWindAmbience(windSpeedMS, rhoKgM3)` using a looping bandpass-filtered brown noise buffer scaled smoothly by wind speed and atmospheric density, silenced cleanly in vacuum, on ascent, on `disposeSurfaceSim()`, and when muted.
- **Verification:** `npm test` **80/80 passing**; `npm run build:pages` OK (`docs/` verified, `1.52s`, `7571.2 KiB`, `index` `297.38 kB`); `npm run test:e2e` **3/3 passing** (`1.5m`, `0` errors); visually audited **`15d-atmospheric-surface-landing.png`** (ocean super-earth **`Draco-701 b`**: blue liquid sea, golden mist, sun halo, **`Biome: Basalt Ridge · Wind 13 m/s`**!), **`15-planet-surface-landed.png`** (no wind suffix in vacuum!), and **`06-probe-4m-true-scale.png`**.
- **Next (Milestone 33 candidates):** Carbon (`SiC`/graphite) world SPH visual audit; `surface-geology-lander` refit visual preview on terrain; live **Child VNProbe Fleet** `Assign Fleet` E2E; **Orbit Period / Apoapsis-Periapsis** tooltip or compact `a/e/T` readout when bound; optional **Sub-Neptune / Gas-Giant Probe Buoyancy** or **Solar-Sail Radiation Pressure** physics.

### Milestone 33 — Unified Telemetry Pipeline, Exact Circularize Burn & Tidal Co-Moving Free-Orbit Physics (Deploy #32)

- **Unified pure telemetry & circularization math (`src/core/orbitalTelemetry.js`, `src/main.js`):**
  - Exported `formatDurationS(seconds)`, `computeCircularizeVelocityMS(probeState, targetBody)` (exact right-handed prograde tangent `nHat × rHat` yielding `e = 0`), and `buildProbeTelemetryBundle(...)` unifying the previously duplicated ~45-line telemetry calculations in `buildHudContext` and `window.__manifestDestiny.getState()`.
- **Tidal co-moving free-orbit dynamics (`src/sim/probePhysics.js`, `src/main.js`):**
  - Added `freeOrbit: false` on `createProbeState`, replaced softened gravity with exact inverse-square gravity outside `bodyRadiusM`, and implemented optional `coOrbitWithTarget` Hill/tidal subtraction for non-target bodies so a circularized probe genuinely remains in an `e ≈ 0.00` orbit while `orbitTimeScale = 0`.
  - Cleared `freeOrbit` cleanly on manual thrust/brake, `Approach Target`, target body switch, deployment, and post-surface launch.
- **HUD button, tooltip & live E2E (`src/ui/hudController.js`, `tests/unit/orbitalTelemetry.test.mjs`, `tests/e2e/fullGameFlow.e2e.mjs`):**
  - Paired `Follow Probe` + `Circularize Orbit` / `Orbit Locked (e≈0)` (`data-testid="probe-circularize"`) inside a single `.btn-row` (zero added vertical height; `Land on Planet Surface` verified `<= 680 px` at `720p` both before and after circularizing) and added live 60 fps `title` tooltip (`Pe / Ap / T / e`) on `#md-probe-live-orbit`.
  - Added 3 unit tests (`formatDurationS`, `computeCircularizeVelocityMS` + 10-step tidal free-orbit check, `buildProbeTelemetryBundle`) and live `probe-circularize` E2E verification asserting `freeOrbit === true`, `eccentricity < 0.05`, `e=0.0`, and `Pe ... T ...` tooltip.
- **Verification:** `npm test` **83/83 passing**; `npm run build:pages` OK (`docs/` verified, `970ms`, `7573.9 KiB`, `index-C9irDW0t.js` `300.15 kB` / `97.83 kB` gzip); `npm run test:e2e` **3/3 passing** (`1.5m`, `0` errors); visually audited **`06-probe-4m-true-scale.png`** (**`Circularized around Norma-367 b-I · v_c 0.79 km/s · T 44.1 h`**, `e=0.00`, `Land on Planet Surface` cleanly above fold) and **`15d-atmospheric-surface-landing.png`** (**`Draco-553 e-I`** under ringed giant **`Draco-553 e`**, `DENSE AEROCAPTURE · 592 kW/m²`, `TWR 31.3×`, `Wind 11 m/s`).
- **Visual audit notes for Milestone 34:**
  - Investigate angular rocks appearing suspended above the mid-horizon in **`15d-atmospheric-surface-landing.png`** (`Draco-553 e-I`, `29.1 m` descent).
  - Tighten `Orbit Locked` button & `v_c ... · v_e ... · e=0.00` text so neither wraps onto 2 lines in `06-probe-4m-true-scale.png`.
  - Continue with live **3D Keplerian Conic Orbit Ring** around the focused planet, **Carbon (`SiC`/graphite) world** SPH audit, or **Solar Radiation Pressure** / **`surface-geology-lander`** check.

### Milestone 34 — 256×256 SPH Surface Patch Grounding Fix, 3D Keplerian Orbit Ring & Single-Line Flight Controls (Deploy #33)

- **Root-cause fix for floating surface boulders (`src/sim/planetInspectionSim.js`, `tests/unit/planetInspectionAndSpectrograph.test.mjs`):**
  - Diagnosed `15d-atmospheric-surface-landing.png` floating boulders: `extractLandingPatch` passed `patchN: 128` (`16,384` `vec4` elements) while ULG2's `sample_tectonic_field` indexes `tectonic_field[i0.y * 256u + i0.x]` (`65,536` elements), zeroing 75% of the GPU terrain patch while CPU `coarseHeight64` placed boulders on real SPH peaks.
  - Exported `SPH_SURFACE_PATCH_N = 256` and restored `patchN: SPH_SURFACE_PATCH_N` / `erosionPasses: 20` with a regression unit test asserting `SPH_SURFACE_PATCH_N === 256`.
- **Real-time 3D Keplerian conic orbit ring (`src/core/orbitalTrajectories.js`, `src/main.js`, `tests/unit/orbitalTrajectories.test.mjs`):**
  - Added pure `buildKeplerianOrbitPointsM(probeState, targetBody, { segments })` sampling closed perifocal ellipses/circles `(pHat, qHat, p, e)` with `periapsisPosM` and `apoapsisPosM`, returning `null` for invalid, radial, sub-radius, or hyperbolic states.
  - Rendered the emerald-cyan 3D orbit curve in `PROBE_PLAY` (brighter `0.85` alpha when `freeOrbit` is locked) projecting cleanly through `projectTrueScaleBodyToChart`.
- **Single-line flight HUD polish (`src/ui/hudController.js`):**
  - Shortened `#md-probe-live-orbit` to `v_c ... · v_e ... km/s · e=0.00` (keeping `Pe / Ap / T / e` in `title`) and `probe-circularize` to `Orbit Locked` / `Circularize`.
- **Verification:** `npm test` **85/85 passing**; `npm run build:pages` OK (`docs/` verified, `1.06s`, `7575.7 KiB`, `index-CHmrgTd1.js` `302.04 kB` / `98.58 kB` gzip); `npm run test:e2e` **3/3 passing** (`1.5m`, `0` errors); visually audited **`15d-atmospheric-surface-landing.png`** (**`Draco-701 b`**, **EVERY boulder grounded flush** on rolling 256×256 SPH hills, zero floating sky rocks!), **`15-planet-surface-landed.png`** (**`Norma-367 b-I`**, boulders flush along ridge beneath banded giant, drilling **`Ilmenite Vein · 0 m`**!), and **`06-probe-4m-true-scale.png`** (crisp emerald-cyan 3D Keplerian orbit ring, single-line `Follow Probe` + `Orbit Locked`, single-line `v_c 0.79 · v_e 1.12 km/s · e=0.00`, `Land on Planet Surface` above fold!).
- **Next (Milestone 35 candidates):** Note `Orbit Locked` button color (`primary` class) & `Belt Ore Cluster` label overlap in `06`; **Carbon (`SiC`/graphite) world** SPH visual audit; **Solar Radiation Pressure / Photon Sail** acceleration on silicon wing area; **`surface-geology-lander`** refit terrain clearance check; live **Child VNProbe Fleet** spawn & `Assign Fleet` E2E verification.

### Milestone 35 — Solar Radiation Pressure (Photon Sail), Surface Atmospheric Hover Aerodynamics & Flight HUD Polish

- **First-principles Solar Radiation Pressure (`src/workshop/vnProbeBlueprints.js`, `src/core/orbitalTelemetry.js`, `src/sim/probePhysics.js`, `src/main.js`):**
  - Exported `solarAreaM2` on probe capabilities, `C_LIGHT_SI = 299_792_458`, and pure `computeSolarRadiationPressureAccel(...)` summing exact Poynting photon pressure `((1 + R) * F) / c` across all host stars into `buildProbeTelemetryBundle`, `stepProbePhysics`, and `#md-probe-live-thermal`'s `SRP µN (µm/s²)` tooltip.
- **Dense-atmosphere hover aerodynamics (`src/sim/planetSurfaceSim.js`):**
  - Added pure `computeSurfaceAtmoFlightFactors(rhoAtmKgM3)` modulating horizontal hover drag, terminal sink speed, and buoyancy lift fraction from vacuum (`28 m/s`, `0` buoyancy) through Earth to dense `45 kg/m³` greenhouse worlds (`<7 m/s`, `>0.15` buoyancy).
- **Visual HUD & reticle polish (`src/styles/app.css`, `src/ui/hudController.js`, `src/ui/reticleOverlay.js`):**
  - Added `.btn.primary:hover:not(:disabled)` and emerald `.btn.success` styling for `Orbit Locked` matching the emerald-cyan 3D Keplerian orbit ring.
  - Added a `probeMarker` hull exclusion box (`log10SpanM < 2.2`) so background belt-cluster labels shift cleanly clear of the 4 m VNProbe chassis (`06-probe-4m-true-scale.png`).

### Milestone 36 — Centered Spherical Cosmic Web (Observer Inside Center) & Galaxy Auto-Freeze Settle

- **User directive — Cosmic Web centering, sphere geometry & look-around rotation (`src/core/continuousCamera.js`, `src/render/unified40OomRenderer.js`, `src/main.js`):**
  - Fixed the `+120 Mpc` off-center bug (`cosmoFocusMpc` previously defaulted to `[halfBox, halfBox, halfBox]` while ULG2 TreePM data is centered on `[0, 0, 0]`).
  - Added `wrapPeriodicMpc` and `initialCenterBlend` / `centerBlend` on `createContinuousCameraController` so `BIG_BANG` opens with the observer at the exact center `[0, 0, 0]` looking outward in 360° with natural grab-and-look panorama drag, then smoothly blends `1.0 → 0.0` into orbital view on zoom-in with zero camera flip.
  - Carved the periodic FFT cube into a smooth spherical Hubble/CMB horizon in `PARTICLE_WGSL` (`mode == 0u`, `rNorm <= 1.0`, `edgeFade` + `nearFade`).
- **User directive — Galaxy slowdown to near-complete freeze (`src/sim/galaxySim.js`, `src/ui/hudController.js`):**
  - Tuned `computeGalaxySettleFactor` (`burstDurationS: 1.6`, `settleDurationS: 1.8`, `minSpeedFactor: 0.0002` — 5,000× slower) and stopped GPU stepping once auto-locked so star motes sit rock-still in place for effortless clicking (explicit `Resume` enables optional gentle `0.06×` drift).

### Milestone 37 — Object-Dependent Accessible Resource Harvesting & Crisp Cosmic Web Filaments (Deploy #34)

- **User directive — Object-dependent resource harvesting (`src/sim/resourceEconomy.js`, `src/sim/probePhysics.js`, `src/main.js`, `src/ui/hudController.js`):**
  - Replaced bulk-core condensate bleed in `derivePlanetaryElementalProfile` with physically accessible surface/envelope chemistry across 10 body classes: Star (`solar-plasma`, H/He/He-3/D, **zero `Fe/Si/Ti`**), Gas Giant (`gas-scoop`, H/He/He-3/D, **1.45×**), Sub-Neptune/Ice Giant (`envelope-skim`, H/O/He/C/N, **1.25×**), Metallic Asteroid / Iron World (`metallic-mining`, Fe 62%/Ni 14%/Ti 8%, **2.4×** zero-g), Carbon Asteroid / Carbon Planet (`carbide-mining`, C 52%/Si 22%, **2.1×** zero-g), Comet / Icy Moon (`cryo-sublimation`, **1.55–1.85×**), Ocean World (`ocean-skim`, O/H hydrosphere, **<5% Fe**), Volcanic / Magma (`magma-plume`, O/Si/Fe/S/Ti), Greenhouse (`atmo-crust-ablation`, **0.55×** dense-atmo penalty), and Silicate Rocky / Super-Earth (`silicate-regolith`, gravity-well-scaled **0.42–1.9×**).
  - Wired `rateMultiplier`, `He-3` / boosted `H-2` isotope extraction, per-body tinted harvesting beams (`beamColorRgb`), percentage + multiplier chips on `Navigation Targets`, target-specific `#md-probe-live-mine` (`probe-harvest-mode`), and dynamic action button verb (`Scoop Atmosphere`, `Mine Metallic Ore`, `Harvest Magma Plume`, etc.).
- **Cosmic Web filament sharpness (`src/render/unified40OomRenderer.js`, `src/main.js`):**
  - Widened `nearFade` (`0.08..0.24`) and tightened `pointSize` / `alphaGain` (`0.56`) eliminating foreground lens bokeh washout.
- **Verification:** `npm test` **89/89 passing**; `npm run build:pages` OK (`docs/` verified, `1.12s`, `7582.8 KiB`, `index-Caavs3sL.js` `309.26 kB` / `101.21 kB` gzip); `npm run test:e2e` **3/3 passing** (`1.5m`, `0` errors); visually audited **`01-big-bang.png`** (centered 360° spherical Cosmic Web), **`13-cosmic-web-halos.png`** (`NGC-8251` centered, galaxy frozen), **`06-probe-4m-true-scale.png`** (emerald `Orbit Locked`, zero hull label overlap, `H 73% · He 23% · C 2% · 1.4×` vs `O 34% · Si 24% · Fe 14% · 1.3×`, `Harvest Magma Plume`), and **`08-probe-mining.png`** (live molten beam + sulfur/titanium/silica cargo!).
- **Next (Milestone 38 candidates):** Shorten `Volcanic Magma Ablation: 1840 kg/s (1.3×)` to single line; **Carbon (`SiC`/graphite) world** SPH visual audit; **`surface-geology-lander`** refit terrain clearance check; live **Child VNProbe Fleet** spawn & `Assign Fleet` E2E verification; subtle orbital apsides (`Pe`/`Ap`) diamonds along the 3D Keplerian orbit ring.

### Milestone 38 — Surface Outcrop Enrichment Fix, Core Drill Sync/Rate Fix, Isotope Cargo Readout & 3D Orbital Apsides (Deploy #35)

- **Real gameplay bug fixes (`src/sim/planetaryGeologyEngine.js`, `src/main.js`, `tests/unit/galaxySettleAndGeology.test.mjs`):**
  - Fixed `applySiteMineralEnrichment` to read `.fractions || .elements` and emit both `.fractions` and `.elements` — previously it only read `.elements`, silently skipping all landing-site and mineral-outcrop enrichment multipliers (`Ti 2.4×`, `Cu 2.4×`, `W 2.3×`, `U 2.2×`) during live `PLANET_SURFACE` drilling! Verified live on **`15-planet-surface-landed.png`**: **`Ilmenite Vein`** boosted **`Ti` to `84.7 kg` (6.2%)** & **`Fe` to `282.5 kg` (20.6%)** vs `3.9% Ti` unenriched in orbit!
  - Fixed `PLANET_SURFACE` drilling checks from `res.harvestedKg` (always `undefined`) to `res.extractedKg`, restoring WebAudio mining hum and PeerCompute `publishDepletion` sync while drilling.
  - Passed raw `caps` and explicit `rateMultiplier: sState.activeOutcrop ? 3.5 : 2.5` so landed core drilling gets full unpenalized surface extraction rate (`3.5×` on active outcrops!) instead of double-applying orbital gravity-well penalties.
- **3D orbital apsides (`Pe`/`Ap`), isotope cargo readout & single-line harvest labels (`src/sim/resourceEconomy.js`, `src/main.js`, `src/ui/reticleOverlay.js`, `src/ui/hudController.js`, `tests/unit/resourceEconomy.test.mjs`):**
  - Shortened all 10 `extractionLabel` names (`<= 18` chars, unit-tested) and changed `probe-harvest-mode` separator to `·` (`Magma Ablation · 1840 kg/s (1.3×)` cleanly on one line in `06-probe-4m-true-scale.png`).
  - Added `appendIsotopeLine` (`data-testid="cargo-isotopes"`) in both `PROBE_PLAY` and `PLANET_SURFACE` (`Isotopes: H-2 3 g` in `08-probe-mining.png`), and added extraction header to `SYSTEM_PREVIEW` (`HARVESTABLE · CRUST ABLATION (0.5×)` on `13.8 m/s²` super-earth in `04-system-preview-true-scale.png`).
  - Projected and rendered `Pe` (emerald) and `Ap` (cyan) diamond markers along bound Keplerian orbit rings (`orbitApsides` in `reticleOverlay.js`).
- **Verification:** `npm test` **89/89 passing**; `npm run build:pages` OK (`docs/` verified, `915ms`, `7584.1 KiB`, `index-BRZ3ohrM.js` `310.56 kB` / `101.50 kB` gzip); `npm run test:e2e` **3/3 passing** (`1.5m`, `0` errors); visually audited **`06`**, **`08`**, **`15`**, and **`04`** screenshots.
- **Next (Milestone 39 candidates):** Filter `appendIsotopeLine` / format sub-gram isotopes in `mg` so `15` never prints `H-2 0 g`; **Carbon (`SiC`/graphite) world** SPH visual audit; **`surface-geology-lander`** refit terrain preview; live **Child VNProbe Fleet** spawn & `Assign Fleet` E2E verification.

## Milestone 39 — Milligram Mass Formatting & Interactive Workshop Mining-Source Advisor (Deploy #36)
- **Changes:**
  - `src/sim/resourceEconomy.js`: Updated `formatMassKg` to render positive sub-gram masses (`0 < m < 1e-3 kg`) in milligrams (`mg`, clamped to `>= 1 mg`), fixing `H-2 0 g` on `15-planet-surface-landed.png`. Added pure `recommendMiningTargetsForDeficits(deficits, bodies, { maxRecs = 3 })` scoring bodies by `fraction * orbitalRateMultiplier`, preferring non-star bodies over stars (with star fallback only for `H`/`He`).
  - `src/workshop/workshopUiController.js`: Rendered `Best sources in this system:` + compact wrapped `ws-source-rec-${symbol}` action buttons inside `ws-deficit-banner` showing body name, elemental yield %, and harvest rate multiplier.
  - `src/main.js`: Wired `getSystemBodies` and `onTrackMiningTarget` so clicking a recommended source locks `selectedBodyId`/`probeState.targetBodyId` (clears `freeOrbit`, triggers inspection) and returns to `PROBE_PLAY` from orbit — or stays safely inside Field Workshop on `PLANET_SURFACE` with a toast instructing launch to orbit.
  - `tests/unit/resourceEconomy.test.mjs`, `tests/e2e/fullGameFlow.e2e.mjs`: Added unit tests for `formatMassKg` (`mg`/`g`/`kg`/`t`) and `recommendMiningTargetsForDeficits` (non-star preference + star `H`/`He` fallback + dedup); asserted `Best sources` and `[data-testid^="ws-source-rec-"]` inside `ws-deficit-banner` in E2E step 8.
- **Verification:** `npm test` **91/91 passing**; `npm run build:pages` OK (`docs/` verified, `1.15s`, `7586.4 KiB`, `index-SLP5X4GP.js` `312.91 kB` / `102.24 kB` gzip); `npm run test:e2e` **3/3 passing** (`1.5m`, `0` errors); visually audited **`07`**, **`15`** (`Isotopes: H-2 76 mg`), and **`15c`**.
- **Next (Milestone 40 candidates):** Live **Child VNProbe Fleet** spawn + `Assign Fleet` E2E verification; **Carbon (`SiC`/graphite) world** SPH visual audit; **`surface-geology-lander`** refit terrain clearance check; **Hohmann Transfer Autopilot**; **Gas-Giant / Sub-Neptune** live atmospheric ram-scoop / `He-3` harvesting capture.

## Milestone 40 — Interplanetary Hohmann Transfer Autopilot, Self-Replicating Child Fleet Polish & Workshop Clarity (Deploy #37)
- **Changes:**
  - `src/core/orbitalTrajectories.js`: Extracted `evalTransferArcPoint`, added pure `sampleTransferArcPose` (quintic S-curve progression with unit tangent and peak mid-cruise `speedWeight`) and `computeTransferDurationS(distM, maxAccelMS2)`.
  - `src/sim/probePhysics.js`: Added `transferPlan` to `createProbeState`, exported `clampProbeSpeedRelativeToBody`, and upgraded `stepProbePhysics` autopilot into a curved **Hohmann Transfer Cruise** that clears the host star, flips thrust from prograde to retrograde mid-cruise, and automatically circularizes into `freeOrbit` on arrival.
  - `src/sim/childProbeFleet.js`: Added `onBodyDepleted` callback hook to `stepFleet` while keeping numeric `extractedTotal` return intact.
  - `src/main.js`: Wired safe transfer cancellation on target switch / toggle / manual thrust / brake, arrival ping/toast/camera framing, `transferProgress` in `getState().probe`, throttled PeerCompute depletion sync for child probes, live child-fleet stepping during `PLANET_SURFACE`, and surface-terminated tinted child-probe beams blended 50/50 with gold.
  - `src/ui/hudController.js`: Added `Cancel Transfer` toggle state, `Transfer XX%` in-place prefix on `#md-probe-live-target`, and in-place `formatFleetReadout` streaming (`#md-probe-live-fleet` / `probe-fleet-readout`).
  - `src/ui/reticleOverlay.js`: Decluttered `WORKSHOP_BUILD` (`rightPanelWide`) by hiding unselected non-star bodies, dimming background tags (`0.62×`), and registering pinpoint body dot exclusion boxes before label placement.
  - `tests/unit/orbitalTrajectories.test.mjs`, `tests/unit/probeAndBlueprints.test.mjs`, `tests/unit/childProbeFleetAndWings.test.mjs`, `tests/e2e/fullGameFlow.e2e.mjs`: Added unit tests for transfer sampling, duration scaling, full cross-star Hohmann transfer + prograde->retrograde tangent alignment + arrival circularization + clamp, and child-fleet depletion + rate-multiplier checks. Extended E2E to click the Mining-Source Advisor button, fly a live Hohmann transfer to `asteroid-cluster-1`, harvest `125 t`, fabricate `child-vnprobe-replica`, test `Assign Fleet`, capture `08b-child-fleet-mining.png`, and verify reload persistence of `fleetCount >= 1`.
- **Verification:** `npm test` **93/93 passing**; `npm run build:pages` OK (`docs/` verified, `1.48s`, `7591.0 KiB`, `index-C-tsLQbh.js` `317.70 kB` / `103.41 kB` gzip); `npm run test:e2e` **3/3 passing** (`1.6m`, `0` errors); visually audited **`07`**, **`08`**, **`08b`**, and **`09`**.
- **Next (Milestone 41 candidates):** Inspect & fix the yellow vertical box behind the hopper in `09-workshop-built.png` (likely a `partBoxes` child/structure or `solar-collector-wing` render); tighten `Assign Fleet` button single-line wording & `PROBE_PLAY` vertical fit when `Child Probes > 0` (`08b`); **Carbon (`SiC`/graphite) world** SPH audit & **`surface-geology-lander`** refit terrain clearance check; **Gas-Giant / Sub-Neptune** live atmospheric ram-scoop capture.

## Milestone 41 — Fix Hull-Clipping Replica Structure, Assembly-Aware Surface Clearance, Compact Fleet HUD & Live Gas-Giant He-3 Ram-Scoop (Deploy #38)
- **Changes:**
  - `src/main.js`: Published `onReplicaBuilt` structures at the child probe's actual spawn offset (`+1.5e7 m` with `kind: 'child-probe'`) and `onBeaconBuilt` beacons beside the probe (`[+12, +2, 0] m`). Skipped static replica pillars when local moving child probes are active, and guarded `sProj.trueDistChart > 4.0 * meterToChart` so no structure ever clips inside the 4 m VNProbe hull. Passed `{ landingClearanceM: computeAssemblyBottomClearanceM(...) }` into `surfaceSim.getSurfaceRenderState`.
  - `src/workshop/vnProbeBlueprints.js`, `src/sim/planetSurfaceSim.js`: Aligned `surface-geology-lander` `drill-auger` (`pos: [0, -0.32, 0]`, `scale: [0.20, 0.28, 0.20]`) so auger tip meets skids at `-0.60 m`. Exported pure `computeAssemblyBottomClearanceM(assembly)` using exact ZYX Euler Y-row projection and wired it into `getSurfaceRenderState({ landingClearanceM })`.
  - `src/ui/hudController.js`: Tightened `formatFleetReadout` to single-line (`Child Probes: 1 (0 mining · 792.0 kg)`), trimmed `Navigation Targets` `maxHeight` to `82px` when child probes exist, and stripped parenthetical class tags in `Assign Fleet (1) → Norma-367 b`.
  - `tests/unit/shipPresetsAndCosmicPick.test.mjs`, `tests/e2e/fullGameFlow.e2e.mjs`: Unit-tested starter, lander, and 90°-rotated part clearance; extended E2E step 11b to redirect the child probe to the system's Gas Giant / Sub-Neptune, assert `assign-fleet-target` fits above `690px`, fly a live Hohmann transfer, verify **Atmospheric Ram-Scoop (`H` & `He` up, `Fe` strictly unchanged, `He-3 > 0`)**, and capture `08b-gas-giant-ram-scoop.png`.
- **Verification:** `npm test` **94/94 passing**; `npm run build:pages` OK (`docs/` verified, `1.21s`, `7592.0 KiB`, `index-CL-D9m99.js` `318.66 kB` / `103.79 kB` gzip); `npm run test:e2e` **3/3 passing** (`1.7m`, `0` errors); visually audited **`09`** (zero yellow box!), **`08b-gas-giant-ram-scoop.png`** (`Orbit Locked`, `He 523.6 kg`, **`He-3 157 g`**, crisp single-line `Assign Fleet`), and **`15`**.
- **Next (Milestone 42 candidates):** **Carbon (`SiC`/graphite) world** SPH visual audit & live `surface-geology-lander` touchdown clearance screenshot; **Sub-Neptune / Star Corona** harvesting visual audit; modularize `src/main.js` (~3,000 lines) by extracting surface/flight/workshop rendering helpers cleanly.

## Milestone 42 — Chemistry-Tinted Beam Overlay, Lorentz/Nuclear Thruster Plumes, Carbon-Asteroid SPH Mineralogy & `probeEffects.js` Extraction (Deploy #39)
- **Changes:**
  - `src/render/probeEffects.js` (new): Extracted pure `buildSpaceMiningBeamPrimitives` (5-strand helical plasma beam + 8 chemistry-tinted ore droplets), `buildChildProbeBeamPrimitives` (front-surface termination + 50/50 gold tint blend), and `buildThrusterPlumeOverlay` (opposing `thrustDir`, scaling with `throttle`, lengthening & shifting cooler blue-white when `nuclearPowerW > 1000`).
  - `src/ui/reticleOverlay.js`: Replaced hardcoded cyan `miningBeamOverlay` sheath/strand/sparks/flares with target `colorRgb`; added additive section `4b` Lorentz/nuclear exhaust cone with 3 pulsing Mach shock diamonds and nozzle glow flare; widened `probeMarker` exclusion box (`230×156`) clearing distant moon stacks above the hopper.
  - `src/sim/planetaryGeologyEngine.js`: Added `carbon`/`carbide` exclusion in `isCryoWorldEffective` and `carbon|carbide` match in `isCarbon` so cold `155 K` `carbon-asteroid` clusters classify as `graphite` + `moissanite` (`SiC`) instead of Cryo `water-ice`.
  - `src/main.js`: Wired `probeEffects.js` helpers, passed `colorRgb` into space `miningBeamOverlay` and `PLANET_SURFACE` `drillLines`/`surfMiningOverlay` (from `activeOutcrop?.color`), and passed `thrusterPlumeOverlay` to `reticles.render`.
  - `tests/unit/probeEffects.test.mjs` (new), `tests/unit/galaxySettleAndGeology.test.mjs`, `tests/e2e/fullGameFlow.e2e.mjs`: Added unit tests for thruster plumes, beam strands/spheres, child beam surface termination, and `155 K` carbon-asteroid mineralogy; extended E2E step 8c to assert mid-transfer `throttle > 0.2` + `Cancel Transfer` and capture `08a-hohmann-transfer-burn.png`.
- **Verification:** `npm test` **97/97 passing**; `npm run build:pages` OK (`docs/` verified, `914ms`, `7596.3 KiB`, `index-DfFex6P0.js` `323.09 kB` / `105.17 kB` gzip); `npm run test:e2e` **3/3 passing** (`1.7m`, `0` errors); visually audited **`08a-hohmann-transfer-burn.png`** (Lorentz plume + Mach diamonds!), **`08`** (molten-gold beam!), **`08b`** (amber-orange Gas Giant ram-scoop + zero hopper clutter!), and **`15`** (warm gold Ilmenite drill beam!).
- **Next (Milestone 43 candidates):** Format displayed Hohmann transfer speed cleanly in `hudController.js` (avoid raw compressed `Speed: 1686427.7 km/s > c` in `08a`, showing `Cruise (Warp)` / `Δv_H` instead); live **`surface-geology-lander`** touchdown clearance screenshot & **Carbon (`SiC`) asteroid** SPH visual capture; continue modularizing `src/main.js` (~2,980 lines).

## Milestone 43 — Physics-Honest Transfer HUD, `surfaceSceneBuilder.js` Extraction & Carbon (`SiC`) Asteroid SPH Surface Audit (Deploy #40)
- **Changes:**
  - `src/ui/hudController.js`: Exported pure `formatProbePowerLine` (shows `Warp Cruise` instead of compressed superluminal `Speed: 1686427.7 km/s` during Hohmann autopilot) and `formatProbeTargetLine` (`Transfer XX% → <shortName> · <range>`), used across both `renderProbePanels` and the 60 fps in-place updater.
  - `src/render/surfaceSceneBuilder.js` (new), `src/main.js`: Extracted pure `buildSurfaceSceneOverlays` (~125 lines out of `src/main.js`) assembling `surfBoxes`, `surfaceMarkers`, `radarBeacons`, `groundShadow`, and `sunCorona` with local-vs-remote PeerCompute beacon deduplication.
  - `tests/unit/surfaceSceneBuilder.test.mjs` (new), `tests/e2e/cycleStability.e2e.mjs`: Added unit tests for both HUD formatters and `buildSurfaceSceneOverlays` (crossing **100/100 unit tests**!). Extended `cycleStability.e2e.mjs` to inspect and land on a real Carbon (`SiC`/Graphite) asteroid (`Belt Ore Cluster 2`), asserting `Graphite` + `Moissanite` (zero `Water Ice`) and capturing `15e-carbon-asteroid-surface.png`.
- **Verification:** `npm test` **100/100 passing**; `npm run build:pages` OK (`docs/` verified, `1.21s`, `7596.6 KiB`, `index-CGWjVEC2.js` `323.41 kB` / `105.36 kB` gzip); `npm run test:e2e` **3/3 passing** (`1.8m`, `0` errors); visually audited **`08a`** (`Warp Cruise`, zero `> c` speed), **`15e-carbon-asteroid-surface.png`** (`Moissanite 33%`, `Graphite 25%`, `SiC Vein`, `TiC Spire`, `Fe-Ni Seam`!), and **`15d`** (`Eridani-665 b` Ocean World).
- **Next (Milestone 44 candidates):** Fix `15e` `Biome: Silicate Regolith` label on carbon/metallic asteroids (`Carbonaceous Regolith` / `Metallic Regolith`), shrink/soften blocky `autoLanding`/drill dust cubes (`0.08 m` sparks in `surfaceSceneBuilder.js`), trim single-line wrap on `Warp Cruise` & `Transfer 13% → ...` (`08a`), and capture live **`surface-geology-lander`** touchdown clearance screenshot.

## Milestone 44 — True Micro-G Asteroid Gravity, Carbon/Metallic Biome Labels, Fine Dust Motes & Zero-Wrap Transfer HUD (Deploy #41)
- **Changes:**
  - `src/sim/planetSurfaceSim.js`: Exported pure `computeSurfaceGravityMS2` (exact `G·M/R²` clamped `[0.02, 80]` m/s², replacing ULG2's `2.20` asteroid floor with authentic `0.06 m/s²` micro-gravity on `57 km` rubble-pile asteroids) and `resolveSurfaceBiomeLabel` (`Carbonaceous Regolith`, `Fe-Ni Regolith`, `Cryo-Ice Regolith`, preserving `Ocean H₂O`/`Basalt Ridge`). Wired both into `createPlanetSurfaceSim`, `getSurfaceRenderState`, and `buildCoreAssayRecord`.
  - `src/render/surfaceSceneBuilder.js`: Shrunk drill/landing particles (`0.14 m -> 0.055 m`), tinted drill sparks by `activeOutcrop.color`, and softened `autoLanding` dust motes (`emissive: 0.22`, neutral regolith tones).
  - `src/ui/hudController.js`: Compacted `formatProbePowerLine` (`Power: 15.2 kW (Solar 0.2) · Warp`) and `formatProbeTargetLine` (`14% → Belt Ore Cluster 1 · 0.23 AU`), exported transfer-aware `formatOrbitalDisplay` (`Hohmann · Δv_H 2.4 km/s (53 d)` instead of `v_circ 0.00 km/s · Hyperbolic Escape`), and rounded high `TWR >= 100`.
  - `tests/unit/surfaceSceneBuilder.test.mjs`, `tests/unit/sphPinsAndOutcrops.test.mjs`, `tests/e2e/cycleStability.e2e.mjs`: Added unit tests for micro-G gravity, biome labels, single-line transfer HUD (`<= 40` chars), and fine dust/spark boxes; extended `cycleStability.e2e.mjs` to wait for real `LANDED` touchdown on Carbon asteroid `Belt Ore Cluster 2`, asserting `Carbonaceous Regolith` and `g = 0.0x m/s²`.
- **Verification:** `npm test` **101/101 passing**; `npm run build:pages` OK (`docs/` verified, `1.73s`, `7598.1 KiB`, `index-Do30XIht.js` `324.94 kB` / `105.81 kB` gzip); `npm run test:e2e` **3/3 passing** (`1.8m`, `0` errors); visually audited **`08a`** (zero 2-line wraps + curved dashed Hohmann arc + Lorentz plume!), **`15e-carbon-asteroid-surface.png`** (`LANDED · Alt: 0.0 m`, `g = 0.06 m/s² · TWR 1266×`, `Carbonaceous Regolith`, zero neon cubes!), and **`15`**.
- **Next (Milestone 45 candidates):** Live **`surface-geology-lander`** refit touchdown clearance screenshot; **Sub-Neptune (`Envelope Skim`)** / **Star Corona** live harvesting visual capture; extract `SYSTEM_PREVIEW` / `GALAXY_SELECT` render builders out of `src/main.js` (~2,880 lines).

## Milestone 45 — Host Star Corona Scooping, `systemSceneBuilder.js` Extraction & README Refresh (Deploy #42)
- **Changes:**
  - `src/ui/hudController.js`, `src/main.js`: Unlocked selecting host stars in `PROBE_PLAY`'s `Navigation Targets` (listed cleanly after planets/moons/asteroids), fixed the disabled landing label for stars (`Stellar Photosphere (No Landing)`), and enabled live 3D emerald Keplerian coronal orbit rings when `probeState.freeOrbit` is active around a star.
  - `src/render/systemSceneBuilder.js` (new), `src/main.js`: Extracted pure `buildSystemBodyScenePrimitives` (~124 net lines removed from `src/main.js`, now ~2,755 lines) covering body projection, non-overlapping distant shells, true-scale orbit ellipses, binary secondary lighting, SPH globe indexing, planetary rings, X-ray parcel hook, and front-hemisphere volcano/landing-site pins.
  - `README.md`: Refreshed all gameplay loop items, controls, Rolldown chunk size, and test count to reflect Milestones 28–45.
  - `tests/unit/systemSceneBuilder.test.mjs` (new), `tests/e2e/fullGameFlow.e2e.mjs`: Unit-tested binary lighting, rings, `planetRadiusRatio`, SPH index, X-ray suppression, asteroid `kind === 3`, orbit ellipses, and focus pins. Extended E2E step 11c to transfer into the host star's corona (`2.4 R_star`), verify `localSolarFluxWM2 > 50_000`, `freeOrbit === true`, `Stellar Photosphere` disabled button, live **`Corona Scoop`** (`H`/`He` up, `Fe` strictly `0` delta), and capture `08c-star-corona-scoop.png`.
- **Verification:** `npm test` **102/102 passing**; `npm run build:pages` OK (`docs/` verified, `1.11s`, `7599.5 KiB`, `index-63LJ0ouJ.js` `326.40 kB` / `106.47 kB` gzip); `npm run test:e2e` **3/3 passing** (`1.9m`, `0` errors); visually audited **`08c-star-corona-scoop.png`** (`1041.80 kW/m²`, `T_hull: 1405 K (Thermal Alert)`, `Solar 1708 kW`, `H 5.11 t`, `He 1.69 t`, `He-3 508 g`, live child probe mining `1.37 t · +239/s`!), **`05`**, and **`11`**.
- **Next (Milestone 46 candidates):** Live **`surface-geology-lander`** refit touchdown clearance screenshot (confirming wide Ti skids & SiC auger flush on SPH terrain); **Sub-Neptune (`Envelope Skim`)** capture; **Thermal Alert** HUD color tinting + optional high-flux radiator dissipation polish (`T_hull > 900 K`); continue modularizing `src/main.js` (extract `nebularSceneBuilder` / `galaxySceneBuilder`).

## Milestone 46 — Bit-Exact Surface/Workshop Camera Parity, Geology Lander Struts, Thermal Alert HUD, `cosmicSceneBuilder.js` & 4th E2E Spec (Deploy #43)
- **Changes:**
  - `src/render/surfaceSceneBuilder.js`, `src/main.js`: Fixed the root cause of all landed craft floating `+0.65 m` above SPH terrain (`tgtSurf` aimed `+0.65 m` above `pPos` at `fovYRad = 0.84` with `eyeSurf[1]` clamping while `workshopOverlay` hardcoded `target: [0, 0, 0]` and ULG2's `fovRad = 0.72`). Exported `WORKSHOP_OVERLAY_FOV_Y_RAD = 0.72` and pure `computeSurfaceWorkshopCamera(pPos, eyeSurf, tgtSurf)` matching terrain, raycast waypoint clicks, and Workshop PBR overlay pixel-for-pixel.
  - `src/workshop/vnProbeBlueprints.js`: Added 4 angled `Ti` landing-leg struts (`strut-lf`, `strut-la`, `strut-rf`, `strut-ra`, `rotDeg: [0, 0, ±45]`) connecting `Planetary Geology Lander`'s hull corners down into its wide titanium skids (`9 -> 13` parts, keeping `0.65 m` clearance).
  - `src/ui/hudController.js`: Exported pure `formatProbeThermalDisplay` (single-line `1.04 MW/m² · 1405 K (Thermal Alert)` in crimson `#ff7b88`, amber `#fbbf24` for `Warm`, `''` for `Nominal`, wired into both panel render & 60 fps in-place updates) and exported compact single-line `formatFleetReadout` (`Child Probes: 1 · 1.97 t (+239/s)`).
  - `src/ui/reticleOverlay.js`: Added `padX = 4, padY = 3` margin to `overlapsAny` so adjacent star/dwarf tags never brush edges.
  - `src/render/cosmicSceneBuilder.js` (new), `src/main.js`: Extracted pure `buildCosmicAndGalaxySceneOverlays` (~109 net lines removed from `src/main.js`, now `2,643` lines) covering Cosmic Web cloud + periodic wrapped spherical halos, Spiral Galaxy cloud + mote/peer markers + colony wavefront arcs, and live galaxy skybox backdrop; cleaned unused `MPC_M`, `wrapPeriodicMpc`, and `buildGalaxyColonyArcPoints` imports.
  - `tests/unit/cosmicSceneBuilder.test.mjs` (new), `tests/unit/surfaceSceneBuilder.test.mjs`, `tests/e2e/landerRefitAndSurface.e2e.mjs` (new): Added unit tests for `formatProbeThermalDisplay`, `formatFleetReadout`, `buildCosmicAndGalaxySceneOverlays`, and `computeSurfaceWorkshopCamera` reconstruction. Added a 4th Playwright WebGPU E2E spec verifying the full Workshop Mining-Source Advisor -> stoichiometric harvest -> `Planetary Geology Lander` (13 parts) refit -> `LANDED · Alt: 0.0 m` flush skid touchdown -> `Core Drill Minerals` extraction loop.
- **Verification:** `npm test` **106/106 passing**; `npm run build:pages` OK (`docs/` verified, `1.16s`, `7601.2 KiB`, `index-C110lwV7.js` `328.15 kB` / `107.14 kB` gzip); `npm run test:e2e` **4/4 passing** (`2.1m`, `0` errors); visually audited **`15f-geology-lander-touchdown.png`** (4 angled Ti struts + wide skids **dead flush** on terrain & shadow + cyan drill beam + ringed giant crescent **`Aurelia-395 b`**!), **`15`** (golden beam straight into `Ilmenite Vein · 1 m`), and **`08c`** (single-line crimson `Thermal Alert` + single-line `Child Probes`).
- **Next (Milestone 47 candidates):** **Sub-Neptune (`Envelope Skim`)** live atmospheric harvesting & **Fusion Tug** nuclear-electric plume visual verification; add `probeMarker` exclusion on `PLANET_SURFACE` so `Sulfide Vent · 104 m` clears the VNProbe hull edge (`15`); continue modularizing `src/main.js` (extract `nebularSceneBuilder` / `inputController`).

## Milestone 47 — Planetary Umbra/Penumbra Eclipse Physics, Surface Hull Label Exclusion & `nebularSceneBuilder.js` (Deploy #44)
- **Changes:**
  - `src/core/orbitalTelemetry.js`: Added pure `computeCircleEclipseFraction(alphaStarRad, alphaOccRad, sepRad)` (clear, total umbra, annular transit, exact lens-intersection penumbra) and `computeStellarEclipseState(probePosM, bodies)` with `dOcc > rOcc * 0.999` self-eclipse guard. Integrated eclipse occlusion directly into `computeLocalStellarFluxWM2`, `computeSolarRadiationPressureAccel`, and `buildProbeTelemetryBundle`.
  - `src/workshop/vnProbeBlueprints.js`: Real bug caught by live eclipse E2E — removed artificial `Math.max(12.0, localSolarFluxWM2)` solar floor (`5.61 W` phantom power in total umbra!), replacing with `Math.max(0.0, Number(localSolarFluxWM2) || 0)` so solar panels output true `0.0 W` in shadow cones.
  - `src/ui/hudController.js`, `src/main.js`: Extended `formatProbeThermalDisplay` with cool-blue `#93c5fd` `(Umbra)` and `(Eclipse XX%)` statuses + occluder tooltip, passed `eclipse` through `buildHudContext`, `getState()`, and 60 fps updates, and exposed `enterBodyShadowForTest` on `window.__manifestDestiny`.
  - `src/ui/reticleOverlay.js`, `src/main.js`: Added `probeMarker.isSurface` hull exclusion box (`190×136`) on `PLANET_SURFACE` (skipping the space chevron) so distant outcrop tags sit clear of the landed craft hull (`Sulfide Vent · 104 m` in `15-planet-surface-landed.png`).
  - `src/render/nebularSceneBuilder.js` (new), `src/main.js`: Extracted pure `buildNebularSceneOverlays` (~75 lines removed from `src/main.js`, now `2,615` lines) covering nebular disk cloud, protostellar corona glow, MHD bipolar jets, proto-planets, and cyan snow line.
  - `tests/unit/orbitalTelemetry.test.mjs`, `tests/unit/nebularSceneBuilder.test.mjs` (new), `tests/e2e/landerRefitAndSurface.e2e.mjs`: Updated the Earth LEO fixture (previously parked at local midnight inside Earth's total umbra!) to sunlit terminator + explicit midnight-umbra assertion; added eclipse fraction/umbra/penumbra/SRP, `nebularSceneBuilder`, and cool-blue thermal status unit tests; verified live umbra eclipse (`inUmbra === true`, `localSolarFluxWM2 === 0`, `solarPowerW === 0`, `(Umbra)` in `rgb(147, 197, 253)`) in `landerRefitAndSurface.e2e.mjs`.
- **Verification:** `npm test` **111/111 passing**; `npm run build:pages` OK (`docs/` verified, `1.24s`, `7604.9 KiB`, `index-C1ZUrvmh.js` `331.91 kB` / `108.44 kB` gzip); `npm run test:e2e` **4/4 passing** (`0` errors; `landerRefitAndSurface` re-verified `9.9s` after zero-floor fix); visually audited **`15`** (`Sulfide Vent · 104 m` cleanly clear of hull!), **`15f`**, and **`03-nebular-genesis.png`**.
- **Next (Milestone 48 candidates):** **Sub-Neptune (`Envelope Skim`)** live atmospheric harvesting & **`Superconducting Fusion Tug` nuclear-electric Mach-diamond plume** (`isNuclear = true`) visual audit; **Eclipse shadow visualization** / HUD banner when orbiting behind a giant; slope-aligned probe tilt on curved SPH hills (`evalHeightAt` normal!).

## Milestone 48 — 3D Planetary Umbra Shadow Cone, `probeSceneBuilder.js` Extraction & Zero-Wrap Surface Telemetry (Deploy #45)
- **Changes:**
  - `src/core/orbitalTrajectories.js`: Exported pure `buildPlanetaryUmbraConeSegmentsM(body, primaryStar, { maxLengthM, ringSegments })` computing exact converging umbra apex (`L_umbra = d * R_p / (R_s - R_p)`), anti-solar unit axis, 4 longitudinal rays, and 2 tapering cross-section rings.
  - `src/render/probeSceneBuilder.js` (new), `src/main.js`: Extracted pure `buildProbeFlightSceneOverlays` (~86 net lines removed from `src/main.js`, now `2,529` lines) covering Hohmann transfer arc, Keplerian orbit ring + `Pe`/`Ap` apsides, 3D shadow-indigo umbra cone (`0.58` alpha in eclipse / `0.26` ambient), child/peer probe hulls & beams, and PeerCompute beacons. Real bug caught by unit test: added explicit `distFromProbeChart > 4.0 * meterToChart` hull-clipping check alongside `trueDistChart`. Cleaned unused `buildKeplerianOrbitPointsM`, `buildTransferArcPoints`, and `buildChildProbeBeamPrimitives` imports; framed `enterBodyShadowForTest` side-on (`idealBodyFramingLog10Span`).
  - `src/ui/hudController.js`: Exported pure single-line `formatSurfaceStatusLine` (`LANDED · Alt: 0.0 m · (0, 0) m`) and `formatSurfacePressureLine` (`P 25.8 atm · ρ 15.0 kg/m³ · H 14.9 km`), wired into `renderSurfacePanels` and the 60 fps `#md-surf-live-status` updater.
  - `tests/unit/probeSceneBuilder.test.mjs` (new), `tests/e2e/landerRefitAndSurface.e2e.mjs`: Unit-tested umbra cone apex/tapering, `buildProbeFlightSceneOverlays`, structure hull exclusion, and both surface formatters; captured `08d-planetary-umbra-eclipse.png` in live WebGPU.
- **Verification:** `npm test` **114/114 passing**; `npm run build:pages` OK (`docs/` verified, `1.21s`, `7607.5 KiB`, `index-BvNc8Zf5.js` `334.59 kB` / `109.31 kB` gzip); `npm run test:e2e` **4/4 passing** (`2.2m`, `0` errors; `landerRefitAndSurface` re-run `14.1s` after `08d` camera framing); visually audited **`08d-planetary-umbra-eclipse.png`** (`VNProbe` inside the shadow-indigo umbra cone behind **`Centauri-392 c`**, `Power: 15.0 kW (Solar 0.0)`, cool-blue `0 W/m² · 242 K (Umbra)`!), **`15f`**, and **`15`**.
- **Next (Milestone 49 candidates):** Investigate the `(Cryo Dwarf)` + `No Solid Crust (Gas Giant)` classification mismatch spotted on **`Centauri-392 c`** in `08d` (cooling magma cracks + `H 73% / He 23%` gas envelope!); **`Superconducting Fusion Tug` nuclear-electric Mach-diamond plume** (`isNuclear = true`) & **Sub-Neptune (`Envelope Skim`)** live visual verification; README refresh summarizing Milestones 46–48 (eclipse physics, camera parity, 13-part lander, `114/114` tests, `4/4` E2E specs).

## Milestone 49 — Physical Body Taxonomy Reconciliation, Banded Giant Parity, Cryo Cooling Fix & README Refresh (Deploy #46)
- **Changes:**
  - `src/sim/solarSystemSim.js`: Exported pure `reconcileBodyPhysicalTaxonomy(spec)` upgrading oversized GPU-coalesced fallback tags (`>= 28,000 km` / `>= 45 M⊕` → `gas-giant` / `hot-jupiter`; `>= 16,000 km` → `ice-giant` / `sub-neptune`) with matching Jovian/Ice-Giant colors & `kind: 2` before spectroscopy and elemental profiling, without modifying external ULG2 or altering genuine `< 16,000 km` Cryo Dwarfs, stars, or minor bodies.
  - `src/render/systemSceneBuilder.js`: Expanded `kind == 2u` giant shader detection to include `jupiter`, `neptune`, `hycean`, and `(Number(b.radiusM) || 0) >= 1.6e7`.
  - `src/render/unified40OomRenderer.js`: Suppressed hot orange magma cracks on cryo worlds (`inst.extra.y > 0.5`) during the cooling ramp (`select(2.0, 0.12, inst.extra.y > 0.5)`).
  - `src/ui/hudController.js`: Added specific `No Solid Crust (Ice Giant)` / `(Sub-Neptune)` / `(Gas Giant)` disabled landing button labels.
  - `README.md`: Updated through Milestone 49 (camera parity, 13-part lander, eclipse physics + shadow cone, taxonomy reconciliation, 6 modular render helpers, `115+` unit tests, `4` Playwright E2E specs).
  - `tests/unit/systemSceneBuilder.test.mjs`: Added unit tests for `reconcileBodyPhysicalTaxonomy` (Gas Giant, Ice Giant, Sub-Neptune, genuine dwarf, star, minor body) and `kind === 2` parity across all giant classes.
- **Verification:** `npm test` **115/115 passing**; `npm run build:pages` OK (`docs/` verified, `954ms`, `7608.8 KiB`, `index-BU-MZeY5.js` `335.90 kB` / `109.78 kB` gzip); `npm run test:e2e` **4/4 passing** (`2.1m`, `0` errors); visually audited **`08d-planetary-umbra-eclipse.png`** (`Centauri-392 d (Gas Giant)` & `Centauri-392 g (Gas Giant)` rendered smoothly banded with zero magma cracks, `Power: 15.0 kW (Solar 0.0)`, cool-blue `0 W/m² · 242 K (Umbra)`!) and **`15f-geology-lander-touchdown.png`** (`Centauri-392 b (Titan Haze World)`, `P 2.58 atm · ρ 8.7 kg/m³ · H 2.8 km`, flush 4-strut touchdown!).
- **Next (Milestone 50 candidates):** **`Superconducting Fusion Tug` nuclear-electric Mach-diamond plume** (`isNuclear = true`) & **Sub-Neptune (`Envelope Skim`)** live visual verification; check `Centauri-392 b (Titan Haze World)` `10.86 m/s²` `g` vs `Titan` name; modularize `src/main.js` further (`surfaceLoopController` or `inputHandlers`) or add **live solar-system orbital eclipse banner / cooling-dive thermal bonus**!

## Milestone 50 — Complete Goldschmidt Geochemistry (35/35 Elements), Live `Superconducting Fusion Tug` Refit & 5th E2E Spec (Deploy #47)
- **Changes:**
  - `src/sim/resourceEconomy.js`: Populated authentic Goldschmidt geochemistry across body classes (`metallic-mining` siderophiles `Nb`, `Sn`, `Co`, `Ag`, `Zr`, `Pb`, `Pu`; `carbide-mining` `Zr`, `Be`, `Nb`, `Sn`; `ocean-skim` seawater brines `Na`, `Cl`, `K`, `F` keeping `Fe < 5%`; `magma-plume` chalcophiles `Sn`, `Zn`, `F`, `Cl`, `Pb`, `Th`, `Bi`, `Cd`; `greenhouse` `Cl`, `F`; silicate lithophile crust `Na`, `K`, `Zr`, `Nb`, `Sn`, `Be`, `Zn`, `Th`, `U`, `F`) while preserving Stars, Gas Giants, Sub-Neptunes, and Cryo Sublimation unchanged.
  - `tests/unit/resourceEconomy.test.mjs`: Added full reachability regression verifying **35/35** elements of all **49 ULG2 materials**, **8/8 blueprints**, and **4/4 ship presets** are stoichiometrically harvestable, plus real `Superconducting Fusion Tug` assembly build from metallic asteroid + rocky mining.
  - `tests/e2e/fusionTugNuclearBurn.e2e.mjs` (new): Added a **5th Playwright WebGPU E2E spec** verifying live Mining-Source Advisor -> stoichiometric harvest -> `Superconducting Fusion Tug` refit (`nuclearPowerW > 100 kW`, `thrustN > 300 kN`) -> full nuclear power through `0 W/m²` total umbra -> Hohmann burn (`08e-fusion-tug-nuclear-plume.png`).
  - `README.md`: Updated E2E suite count (`4 -> 5`) and test count (`115+ -> 116+`).
- **Verification:** `npm test` **116/116 passing**; `npm run build:pages` OK (`docs/` verified, `1.09s`, `7609.2 KiB`, `index-CARv_ebw.js` `336.26 kB` / `109.94 kB` gzip); `npm run test:e2e` **5/5 passing** (`2.1m`, `0` errors; `fusionTugNuclearBurn` `6.3s`); visually audited **`08e-fusion-tug-nuclear-plume.png`** (`Superconducting Fusion Tug` PBR mesh with `UO2` core, `Nb3Sn` torus, `Cu` stator, `W` bell; `15.61 t · 5379 kN · Δv 24.3 km/s`; `Nb 1.88 t`, `Sn 1.67 t`, `Co 1.65 t`; `11.4 MW` reactor power active inside `0 W/m²` umbra!).
- **Next (Milestone 51 candidates):** Fix 3 polish items spotted in `08e-fusion-tug-nuclear-plume.png`: (1) format `formatProbePowerLine` in `MW` when `powerW >= 1e6` (`Power: 11.4 MW (Nuc 11.4) · Warp`, single line!); (2) investigate why the blue-white nuclear-electric Mach-diamond exhaust plume wasn't visible on `08e` during `17%` burn (check `probe.throttle` / `thrustDir` / `workshopOverlay` z-order); (3) add explicit radiator waste-heat note in `title` when `flux === 0 && nuclearPowerW > 0` (`1512 K (Thermal Alert)` from fission reactor waste heat!). Also inspect **Sub-Neptune (`Envelope Skim`)** live harvest & continue modularizing `src/main.js`.

## Milestone 51 — Fix Stale `centerBlend` Camera Freeze Bug (Full 3D Umbra Cone & Plumes Restored!), MW Power HUD & Reactor Waste-Heat Tooltip (Deploy #48)
- **Changes:**
  - `src/core/continuousCamera.js`: Root-cause fix for interrupting the `1.6 s` Big-Bang→Galaxy flight leaving `centerBlend ≈ 0.97` permanently below Cosmic Web scale (`eyeChart` `0.53` chart units from `[0, 0, 0]`, breaking plume projection, 3D cone framing, and orbit drag). Updated `flyTo`, `cancelFlight`, and `step` to auto-zero `centerBlend -> 0.0` below `log10SpanM < 23.0` (`22.8` steady-state safety) while preserving `centerBlend = 1.0` inside `BIG_BANG` / `scale-stop-web`.
  - `src/ui/hudController.js`: Upgraded `formatProbePowerLine` to format `powerW >= 1e6` in **`MW`** (`Power: 11.4 MW (Nuc 11.4M) · Warp` / `Power: 13.1 MW (1.7M·Nuc 11.4M) · Warp`, single line `<= 40` chars) and added reactor waste-heat explanation to `formatProbeThermalDisplay` `title` when `flux < 50 && wasteHeatW > 10_000`.
  - `tests/unit/continuousScaleAndMotePick.test.mjs`, `tests/unit/surfaceSceneBuilder.test.mjs`, `tests/e2e/fusionTugNuclearBurn.e2e.mjs`: Added `centerBlend` interruption/cancel regression tests, `MW` power & umbra waste-heat tooltip tests, and `centerBlend < 0.05` + `'MW'` HUD assertions in `fusionTugNuclearBurn.e2e.mjs`.
- **Verification:** `npm test` **116/116 passing**; `npm run build:pages` OK (`docs/` verified, `1.02s`, `7609.6 KiB`, `index-Blae3k2R.js` `336.67 kB` / `110.09 kB` gzip); `npm run test:e2e` **5/5 passing** (`2.1m`, `0` errors); visually audited **`08d-planetary-umbra-eclipse.png`** (entire 3D converging shadow-indigo umbra cone + both tapering rings behind ringed `Aurelia-395 b`!), **`08e-fusion-tug-nuclear-plume.png`** (blazing blue-white nuclear-electric plume + Mach shock diamonds + single-line `11.4 MW`!), and **`08a-hohmann-transfer-burn.png`**.
- **Next (Milestone 52 candidates):** Align VNProbe PBR craft heading with `thrustDir` during Hohmann burns (so exhaust bell physically points right into the plasma plume instead of sideways — check `ulgWorkshopRenderer` yaw/rotation support); inspect **Sub-Neptune (`Envelope Skim`)** live atmospheric harvesting & **`AlON Optical Recon Scout`** / **`Deep-Core Harvester`**; check `PLANET_SURFACE` probe tilt/shadow refinements or continue modularizing `src/main.js`.

## Milestone 52 — Live Craft Heading Alignment (Expanse Flip-and-Burn + Bow-Locked Mining) & Exact Nozzle-Bell Plume Parity (Deploy #49)
- **Changes:**
  - `src/workshop/vnProbeBlueprints.js`: Exported pure `computeAssemblyAftNozzleOffsetM` and `computeAssemblyBowOffsetM` using exact ZYX Euler world-Z projection (`R = Rz * Ry * Rx` row 2) so plumes and mining beams anchor to every preset's true rotated bounds (`Starter` `1.44 / 1.23 m`, `Deep-Core Harvester` `1.44 / 1.50 m`, `Superconducting Fusion Tug` `1.68 / 1.15 m`, `AlON Optical Recon Scout` `0.84 / 1.00 m`, `Planetary Geology Lander` `0.88 / 0.88 m`).
  - `src/sim/probePhysics.js`: Added `headingYaw: 0` / `headingInitialized: false` on `createProbeState` and exported pure `stepProbeHeadingYaw` (shortest-arc `±π` wrap + exponential slew). Wired `updateProbeHeading` into **both** the Hohmann transfer early-return branch (prograde→retrograde Expanse flip-and-burn) and manual-thrust / coasting-mining branches (bow-locking `+Z` onto `targetBody`).
  - `src/render/probeEffects.js`: Extended `buildThrusterPlumeOverlay` with backwards-compatible `nozzleOffsetM`, `fovParity`, and `headingYaw`, anchoring the nozzle rim and exhaust axis strictly along `[-sin(h), 0, -cos(h)]` (preserving vertical gimbal `ey`) so plumes never pierce sideways mid-slew.
  - `src/main.js`: Passed `spaceFovParity = tan(cam.fovYRad/2)/tan(WORKSHOP_OVERLAY_FOV_Y_RAD/2)` (bounded to `workshopProbe > 0.01`), `nozzleOffsetM`, and `headingYaw` to `buildThrusterPlumeOverlay`; anchored space mining beam `startPt` to the craft's rotated bow emitter; and passed `yaw: cam.yaw - (probeState.headingYaw || 0)` to `workshopOverlay.camera` strictly when `!workshopMode && phase === PROBE_PLAY` (0 GPU recompilations; `WORKSHOP_BUILD` picking & `PLANET_SURFACE` parity untouched).
  - `tests/unit/probeEffects.test.mjs`, `tests/unit/probeAndBlueprints.test.mjs`, `tests/e2e/fusionTugNuclearBurn.e2e.mjs`, `tests/e2e/fullGameFlow.e2e.mjs`: Added unit tests for exact aft/bow bounds across all 5 presets, mid-flip heading-locked plumes, shortest-arc wrapping, curved prograde→retrograde velocity alignment, radial 180° flip-and-burn, and bow-locked mining. Added live heading alignment assertions in `fusionTugNuclearBurn.e2e.mjs`, and made `fullGameFlow.e2e.mjs` line 374 eclipse-aware when a moon passes behind its parent giant (`solarAreaM2` strictly increases; `solarPowerW === 0` in total umbra).
- **Verification:** `npm test` **119/119 passing**; `npm run build:pages` OK (`docs/` verified, `1.62s`, `7611.6 KiB`, `index-BHD85sRk.js` `338.81 kB` / `110.80 kB` gzip); `npm run test:e2e` **5/5 passing** (`0` errors; `cycleStability` 26.0s, `fusionTugNuclearBurn` 6.8s, `landerRefitAndSurface` 9.9s, `multiplayerTwoTabs` 6.1s, `fullGameFlow` 1.3m after eclipse-aware assertion fix); visually audited **`08e-fusion-tug-nuclear-plume.png`** (`W Exhaust Bell` dead-center into blazing blue-white nuclear Mach-diamond plume!), **`08a-hohmann-transfer-burn.png`** (conical W nozzle dead-center into cyan Lorentz plume!), **`08-probe-mining.png`**, **`08b-gas-giant-ram-scoop.png`** (bow-locked beams straight into targets), and **`15f-geology-lander-touchdown.png`** (zero surface regression).
- **Next (Milestone 53 candidates):** Live **Sub-Neptune (`Envelope Skim`)**, **`Deep-Core Harvester`**, and **`AlON Optical Recon Scout`** fabrication/flight visual audits; radiator cooling depth (extra `Fe`/`SiC` radiators lower `Fusion Tug` reactor waste-heat temp); `PLANET_SURFACE` terrain-slope craft pitch/roll; modularizing `src/input/` out of `src/main.js`.

## Milestone 53 — Emergent `SiC/C` Thermal Radiator Cooling, Workshop Live MW/Thermal Summary & Nuclear Radiator Audit (Deploy #50)
- **Changes:**
  - `src/workshop/vnProbeBlueprints.js`: Added the 9th frozen blueprint `thermal-radiator-fin` (`SiC/C Thermal Radiator` — 3-part carbon-carbon micro-louvered fin + twin `SiC` heat-pipe spine rails; odd part count alternates Port/Starboard wings naturally via `appendBlueprintToAssembly`). Separated geometric `sunlitAreaM2` from effective corrugated IR `radiatorAreaM2` (`38×` thin `C`, `20×` thin `SiC`, `6×` thin `Fe` when `minAxis/maxAxis <= 0.12`, leaving Starter VNProbe untouched).
  - `src/core/orbitalTelemetry.js`, `src/main.js`: Added backwards-compatible `sunlitAreaM2` to `computeProbeThermalEquilibriumK` so edge-on radiator fins reject waste heat without multiplying solar absorption or SRP photon thrust (`buildProbeTelemetryBundle` + `srpNow`).
  - `src/workshop/workshopUiController.js`: Exported `formatWorkshopPowerSummary` (`MW` / `kW`) and color-coded `formatWorkshopThermalSummary` (`Alert` `#ff7b88`, `Warm` `#fbbf24`, `Nominal` `#93c5fd`), fixing `getLocalFluxWM2()` check to `Number.isFinite` so genuine `0 W/m²` total umbra is never coerced to `1361 W/m²`. Mounted `ws-power-summary` and `ws-thermal-summary` in the Workshop summary card.
  - `tests/unit/orbitalTelemetry.test.mjs`, `tests/unit/shipPresetsAndCosmicPick.test.mjs`, `tests/unit/resourceEconomy.test.mjs`, `tests/e2e/fusionTugNuclearBurn.e2e.mjs`: Added louvered `sunlitAreaM2` thermal test, `thermal-radiator-fin` + `Fusion Tug` `< 700 K` cooling & Workshop formatting unit tests, updated `9 blueprints` reachability title, and extended `fusionTugNuclearBurn.e2e.mjs` to weld 2× `SiC/C Thermal Radiator` live and capture `08f-fusion-tug-radiator-cooled.png`.
- **Verification:** `npm test` **120/120 passing** (`1.57s`); `npm run build:pages` OK (`docs/` verified, `968ms`, `7613.6 KiB`, `index-wCIdLN6e.js` `340.80 kB` / `111.41 kB` gzip); `npm run test:e2e` **5/5 passing** (`2.2m`, `0` errors; `fusionTugNuclearBurn` `8.1s`); visually audited **`08f-fusion-tug-radiator-cooled.png`** (`Superconducting Fusion Tug` cooled from **`1176 K (Thermal Alert)`** to **`690 K (Warm) · Rad 405 m²`**, `Power: 11.38 MW (Nuc 11.36 MW)`, twin `SiC/C` radiator fins welded cleanly on Port/Starboard!), **`08e-fusion-tug-nuclear-plume.png`** (heading right, dead-center nozzle plume!), and **`15c-field-workshop-on-surface.png`** (`Thermal: 235 K (Nominal) · Rad 19 m²`, `1/9 READY`).
- **Next (Milestone 54 candidates):** Slightly widen lateral offset on appended radiator wings in `appendBlueprintToAssembly` so `SiC/C` fins clear the `Nb3Sn` torus cleanly; live **Sub-Neptune (`Envelope Skim`)**, **`Deep-Core Harvester`**, and **`AlON Optical Recon Scout`** fabrication/flight visual audits; `PLANET_SURFACE` terrain-slope craft pitch/roll; modularizing `src/input/` out of `src/main.js`.

## Milestone 54 — Mirror-Symmetric Wing Mounting, `flightInput.js`, `isSolidLandableBody` Fix & 6th E2E Spec (Deploy #51)
- **Changes:**
  - `src/workshop/vnProbeBlueprints.js`: Exported pure `computeNextBlueprintAnchorPos(baseAssembly, blueprint)` so wide thin wing/fin blueprints (`thermal-radiator-fin`, `solar-collector-wing`) mount in exact Port/Starboard mirror pairs (`[-1.52, 0.24, -0.58]` / `[+1.52, 0.24, -0.58]`) cleanly clear of the core hull/torus and forward of the `W Exhaust Bell`.
  - `src/input/flightInput.js` (new), `src/main.js`: Extracted pure `computeSpaceFlightInput`, `computeSurfaceDriveInput`, `getWheelZoomBoundsForPhase`, and `computeWorkshopCameraMatrices` (~49 net lines trimmed from `src/main.js`, removing unused `mat4*` imports).
  - `src/sim/solarSystemSim.js`, `src/ui/hudController.js`, `src/main.js`, `tests/e2e/cycleStability.e2e.mjs`: Real bug caught by new 6th E2E spec — smaller `< 16,000 km` Hycean Sub-Neptunes appeared as landable solid crust because all 4 checks only tested `radiusM < 1.6e7`. Exported shared pure `isSolidLandableBody(body)` excluding stars, `>= 16,000 km` worlds, and `/gas|jupiter|neptune|hycean|ice-giant/`.
  - `tests/unit/flightInput.test.mjs` (new), `tests/unit/shipPresetsAndCosmicPick.test.mjs`, `tests/unit/systemSceneBuilder.test.mjs`, `tests/e2e/shipClassesAndSubNeptune.e2e.mjs` (new), `README.md`: Added unit tests for input translation, mirror mounting, and `isSolidLandableBody`; added 6th E2E spec proving live Mining-Source Advisor refits for **`Deep-Core Harvester`** (`801.65 t` cargo) & **`AlON Optical Recon Scout`** (`4.11 t`) and stoichiometric **`Envelope Skim`** (`H`/`O`/`H-2` up, **`Fe === 0` delta**, `No Solid Crust (Sub-Neptune)` disabled); refreshed `README.md`.
- **Verification:** `npm test` **125/125 passing** (`1.97s`); `npm run build:pages` OK (`docs/` verified, `1.07s`, `7614.7 KiB`, `index-CYX6nGU1.js` `341.91 kB` / `111.90 kB` gzip); `npm run test:e2e` **6/6 passing** (`2.4m`, `0` errors; `shipClassesAndSubNeptune` `9.8s`); visually audited **`08f-fusion-tug-radiator-cooled.png`** (symmetric `±1.52 m` `SiC/C` fins clear of `Nb3Sn` torus!), **`08g-deep-core-harvester-subneptune-skim.png`** (twin `Al` hoppers + cyan-teal `Envelope Skim` beam into **`Lyra-577 e (Sub-Neptune)`**, `No Solid Crust (Sub-Neptune)` disabled!), and **`08h-alon-recon-scout-workshop.png`** (translucent **`AlON` dome**, angled `SiC` shields, `Au` relay, `Thermal: 167 K (Nominal) · Rad 56 m²`, `9/9 READY`!).
- **Next (Milestone 55 candidates):** Tighten `formatProbeTargetLine` for long parenthetical names (`Target: Lyra-577 e (Sub-Neptune) · 28.3 Mm` wrapped `Mm` onto line 2 in `08g`); consider cargo-over-capacity indicator on downsizing refits (`Cargo 122.36 t/98.11 t` in `08h`); `PLANET_SURFACE` terrain-slope craft pitch/roll; further `src/main.js` modularization (e.g., `src/core/sessionActions.js`).

## Milestone 55 — Surface Heading Alignment, Real SPH Terrain Slope, Zero-Wrap Telemetry & Over-Capacity Indicators (Deploy #52)
- **Changes:**
  - `src/sim/planetSurfaceSim.js`, `src/render/surfaceSceneBuilder.js`, `src/main.js`: Exported pure `computeTerrainSlopeDeg(evalHeightFn, x, z, stepM = 1.5)` via symmetric central differences and tracked `headingYaw` slewing toward surface hover velocity (`stepProbeHeadingYaw`, `hypot > 0.35 m/s`). Extended `computeSurfaceWorkshopCamera` with `headingYaw` (`yaw: atan2(dx, dz) - headingYaw`, keeping `pitch`, `distance`, `target`, and `fovYRad` bit-locked, and forcing `0` inside Field Workshop for exact ray-AABB picking!).
  - `src/ui/hudController.js`, `src/workshop/workshopUiController.js`: Tightened `formatOrbitalDisplay` (`Bound`/`Escape`) and `formatProbeTargetLine` (strips parenthetical tags when `rawFull.length > 38`); exported `formatSurfaceSiteLine` (compact `Site: ... · Slope X.X°`, `#fbbf24` steep warning at `>= 18°`, streamed in-place at 60 fps on `#md-surf-live-site`), `formatCargoBayRatioLine` (amber `Over Cap` ratio & fill bar in both `PROBE_PLAY` and `PLANET_SURFACE`), and `formatWorkshopCargoSummary` (amber `(OVER)` summary & tooltip on `ws-cargo-summary`).
  - `tests/unit/surfaceSceneBuilder.test.mjs`, `tests/unit/shipPresetsAndCosmicPick.test.mjs`, `tests/e2e/shipClassesAndSubNeptune.e2e.mjs`: Added unit tests for `computeTerrainSlopeDeg`, rotated `computeSurfaceWorkshopCamera`, compact site/target/orbit/cargo formatters, and `ws-cargo-summary` `'OVER'` E2E assertion in `shipClassesAndSubNeptune.e2e.mjs`.
- **Verification:** `npm test` **127/127 passing** (`1.71s`); `npm run build:pages` OK (`docs/` verified, `909ms`, `7616.6 KiB`, `index-LZ8C1mqr.js` `343.89 kB` / `112.71 kB` gzip); `npm run test:e2e` **6/6 passing** (`2.3m`, `0` errors); visually audited **`08g-deep-core-harvester-subneptune-skim.png`** (zero wraps: `Target: Lyra-577 e · 28.3 Mm`, `v_c 8.35 · v_e 11.80 km/s · Bound`!), **`08h-alon-recon-scout-workshop.png`** (amber `Cargo 122.36 t/98.11 t (OVER) · Δv 38.4 km/s`!), **`15-planet-surface-landed.png`** (`Site: Highland NE-1 N. · Slope 0.0°`, probe smoothly rotated along outcrop approach!), and **`15f-geology-lander-touchdown.png`** (`Site: Surveyed Plain · Slope 1.8°`, dead-flush skids!).
- **Next (Milestone 56 candidates):** Further modularize `src/main.js` (extract pure overlay/UI builders or `src/sim/systemCatalogHelpers.js` / `src/core/saveBridge.js` down below `2,200` lines); **Surface `Deploy Beacon` custom name / Jettison Excess Cargo** button when over capacity; **live eclipse countdown / orbital predictor** in `PROBE_PLAY` tooltip; mobile responsive audit across `GALAXY_SELECT`, `SYSTEM_PREVIEW`, `PROBE_PLAY`, `WORKSHOP_BUILD`, and `PLANET_SURFACE`.

## Milestone 56 — Orbital Eclipse Predictor, 3D Shadow-Arc Orbit Coloring & Smart Bulk-First `trimExcessCargo` (Deploy #53)
- **Changes:**
  - `src/core/orbitalTelemetry.js`: Exported pure `computeOrbitEclipsePrediction(probeState, targetBody, bodies, { segments = 72 })` (zero circular deps — `orbitalTrajectories.js` imports only `universeConstants.js`), computing `hasEclipseOnOrbit`, `currentlyEclipsed`, `eclipseFractionOfOrbit`, `eclipseDurationS`, forward `timeToNextEclipseS`/`timeToExitEclipseS`, and per-segment `eclipsedFlags`. Wired `orbitEclipse` into `buildProbeTelemetryBundle`.
  - `src/render/probeSceneBuilder.js`, `src/ui/hudController.js`: Tinted eclipsed segments of the 3D Keplerian orbit ring shadow-indigo (`[0.42, 0.60, 1.0]` vs sunlit emerald `[0.22, 0.96, 0.72]`), and extended `formatOrbitalDisplay` `title` tooltip with live eclipse duration/countdown strings streamed in-place at 60 fps.
  - `src/sim/resourceEconomy.js`, `src/workshop/workshopUiController.js`, `src/ui/hudController.js`, `src/main.js`: Added bulk-first water-filling `trimExcessCargo(targetFraction = 1.0)` preserving rare trace elements and isotopes; wired conditional amber `Jettison Excess (<mass>)` button (`jettison-excess-cargo`) into Workshop Fabricator and both `PROBE_PLAY` / `PLANET_SURFACE` cargo bays via shared `handleJettisonExcessCargo`.
  - `tests/unit/orbitalTelemetry.test.mjs`, `tests/unit/probeSceneBuilder.test.mjs`, `tests/unit/surfaceSceneBuilder.test.mjs`, `tests/unit/resourceEconomy.test.mjs`, `tests/e2e/shipClassesAndSubNeptune.e2e.mjs`: Added equatorial LEO vs polar orbit eclipse tests, 36/36 shadow vs sunlit vertex tint test, eclipse tooltip tests, `trimExcessCargo` water-fill conservation test, and live E2E `Jettison Excess` assertion (`Au`/`U-235` preserved, `OVER` cleared).
- **Verification:** `npm test` **129/129 passing** (`1.58s`); `npm run build:pages` OK (`docs/` verified, `966ms`, `7619.8 KiB`, `index-D1fKS2r_.js` `347.19 kB` / `113.75 kB` gzip); `npm run test:e2e` **6/6 passing** (`2.3m`, `0` errors; `shipClassesAndSubNeptune` `8.7s`); visually audited **`08h-alon-recon-scout-workshop.png`** (clean amber `Jettison Excess (22.03 t)` button + `Lyra-577 (M2V)` star above `AlON` dome!), **`08d-planetary-umbra-eclipse.png`** (full 3D umbra cone + zero-wrap telemetry!), and **`06-probe-4m-true-scale.png`**.
- **Next (Milestone 57 candidates):** Mobile `390×844` responsive audit across ALL 5 phases (`GALAXY_SELECT`, `SYSTEM_PREVIEW`, `PROBE_PLAY`, `WORKSHOP_BUILD`, `PLANET_SURFACE`) fixing any overflow/clipping; **Surface `Deploy Beacon` custom name input**; further `src/main.js` modularization (extract pure `src/core/saveBridge.js` or `src/render/frameContext.js`).

## Milestone 57 — Mobile Tabbed HUD Drawer (`Ops | Cargo | 3D View`) & In-Game Manual Refresh (Deploy #54)
- **Changes:**
  - `src/ui/hudController.js`: Exported pure `getMobilePanelTabSpec(phase)` configuring per-phase tab labels and defaults (`GALAXY_SELECT` / `SYSTEM_PREVIEW` default `'right'`; `PROBE_PLAY` / `PLANET_SURFACE` default `'left'`; `WORKSHOP_BUILD` hides left tab and defaults `'right'`; `BIG_BANG` / `NEBULAR_GENESIS` hide tabs). Mounted `.mobile-panel-tabs` bar with `mobile-tab-left`, `mobile-tab-right`, `mobile-tab-clear` (`3D View`), setting `rootEl.dataset.mobileTab` & `rootEl.dataset.phase`. Refreshed `?` Flight & Physics Manual text to match current 4 Ship Class Refits, 9 blueprints (`SiC/C Thermal Radiators`), Hohmann flip-and-burn, eclipses, and 10-class harvesting.
  - `src/styles/app.css`: Added `.mobile-panel-tabs` / `.mobile-tab-btn` (hidden on desktop `> 900px`, zero desktop impact), single-panel mobile rules at `@media (max-width: 900px)`, raised active mobile drawer height `17vh -> 22vh` (`36vh` in `WORKSHOP_BUILD`).
  - `tests/unit/surfaceSceneBuilder.test.mjs`, `tests/e2e/fullGameFlow.e2e.mjs`, `tests/e2e/shipClassesAndSubNeptune.e2e.mjs`: Added `getMobilePanelTabSpec` unit coverage across all 7 phases, live mobile tab-switching assertions on `PLANET_SURFACE` & `GALAXY_SELECT`, and mobile Workshop `12b-mobile-workshop-layout.png` capture.
- **Verification:** `npm test` **130/130 passing** (`1.32s`); `npm run build:pages` OK (`docs/` verified, `1.32s`, `7621.7 KiB`, `index-B1AjxtnV.js` `349.06 kB` / `114.34 kB` gzip, `index-aMRDZ2OT.css` `10.32 kB`); `npm run test:e2e` **6/6 passing** (`2.4m`, `0` errors); visually audited **`15b-mobile-surface-layout.png`** (4 m VNProbe + drill beam unobstructed above `Surface | Cargo | 3D View`!), **`12-mobile-layout.png`**, **`12b-mobile-workshop-layout.png`** (`Jettisoned 23.35 t`, `Fe 16.48 t / O 16.48 t`!), and desktop **`06-probe-4m-true-scale.png`** (untouched).
- **Next (Milestone 58 candidates):** Mobile polish spotted in `12`/`12b`: bump `GALAXY_SELECT` mobile `#panel-right` to `26vh` (or tighten padding) so `Simulate Star System` CTA sits 100% visible without scrolling, and lower `WORKSHOP_BUILD` mobile drawer to `30vh` / nudge Workshop camera target slightly lower on narrow viewports so full craft clears the drawer; **Surface `Deploy Beacon` custom name input**; further `src/main.js` modularization (e.g., extract pure `src/core/saveBridge.js` or `src/render/frameContext.js`).

## Milestone 58 — Mobile Framing Polish (`12`/`12b`), Native 2-Finger Pinch-to-Zoom & Numbered Surface Outpost Naming (Deploy #55)
- **Changes:**
  - `src/input/flightInput.js`: Exported pure `computePinchZoomDelta(prevDistPx, curDistPx, gain = 1.6)` (clamped `[-220, 220]`, spread zooms in) and `computeWorkshopCameraTarget(viewportWidthPx, workshopMode)` (`[0, -0.85, 0]` on `<= 900px` Workshop, `[0, 0, 0]` on desktop), and extended `computeWorkshopCameraMatrices(camNow, aspect, target = [0, 0, 0])` for bit-exact ray-AABB picking on both desktop and mobile.
  - `src/styles/app.css`: Added `touch-action: none;` on `#md-canvas`, `.hud-root[data-phase="GALAXY_SELECT"] #panel-right { max-height: 29vh; }`, and tuned mobile `WORKSHOP_BUILD` drawer `36vh -> 31vh`.
  - `src/sim/planetSurfaceSim.js`, `src/main.js`: Exported `buildDefaultSurfaceBeaconName(bodySpec, landingSite, seq)` producing clean numbered astronomical names (`Draco-701 b Outpost #1`). Wired `activePointers` two-finger pinch-to-zoom (`pointerdown`/`pointermove`/`pointerup`/`pointercancel`) and `computeWorkshopCameraTarget` into space `workshopOverlay.camera`, `handleCanvasClick`, and `getWorkshopPartScreenPos`.
  - `tests/unit/flightInput.test.mjs`, `tests/unit/surfaceSceneBuilder.test.mjs`, `tests/e2e/fullGameFlow.e2e.mjs`: Added pinch-zoom, mobile target offset, shifted matrix, and outpost naming unit tests; added live `simulate-star` bounding-box visibility check inside mobile `#panel-right` in `fullGameFlow.e2e.mjs`.
- **Verification:** `npm test` **132/132 passing** (`1.49s`); `npm run build:pages` OK (`docs/` verified, `1.02s`, `7622.7 KiB`, `index-Clkle2gt.js` `350.16 kB` / `114.74 kB` gzip, `index-vqmHgxNo.css` `10.40 kB`); `npm run test:e2e` **6/6 passing** (`2.4m`, `0` errors); visually audited **`12-mobile-layout.png`** (full blue `Simulate Star System` CTA + spiral galaxy!), **`12b-mobile-workshop-layout.png`** (full `AlON Optical Recon Scout` framed cleanly above the `31vh` drawer!), and **`15-planet-surface-landed.png`** (`Norma-367 (M3V)` rising above `Norma-367 b`!).
- **Next (Milestone 59 candidates):** Clean pure module extraction out of `src/main.js` (e.g., `src/core/gameActions.js` or `src/render/frameOrchestratorHelpers.js`), **custom `Deploy Beacon` inline name field** on `PLANET_SURFACE`, **mobile `SYSTEM_PREVIEW` & `PROBE_PLAY` layout audit**, or **PeerCompute Relay Health & Latency indicator**.

## Milestone 59 — Kopparapu Liquid-Water Habitable Zone (3D Dashed Goldilocks Rings, `HZ` Badges, Insolation `S⊕`) & Host Star Label Fix (Deploy #56)
- **Changes:**
  - `src/core/orbitalTelemetry.js`: Exported pure `computeHabitableZoneAu(bodies)` (Kopparapu et al. 2013 ApJ 765:131 / Erratum 770:82 4th-order Runaway/Max-Greenhouse conservative & Recent-Venus/Early-Mars optimistic polynomials summed over all `isStar` luminosities with Stefan-Boltzmann fallback and luminosity-weighted `T_eff`) and `classifyBodyHabitableZone(body, hz, bodies)` (moons inherit parent planet `aAu`, returning `insolationEarth`, `inConservativeHz`, `inOptimisticHz`, and `zoneLabel`).
  - `src/render/systemSceneBuilder.js`: Added `buildDashedOrbitRingVerts` rendering emerald dashed inner/outer HZ boundary rings (`[0.16, 0.92, 0.56]`, 96 segs, alternating dashes) strictly during `SYSTEM_PREVIEW` overview (`!planetFocusMode`), and returned `habitableZone`.
  - `src/ui/hudController.js`, `src/styles/app.css`: Exported `formatBodyClassLabel(body)` (fixing `world · 3022 K` host-star subtitle bug -> `host star · 3022 K` / `<spectral> star`) and `formatHabitableZoneRange(hz)`. Added emerald `Habitable Zone: <inner>–<outer> AU` header (`data-testid="system-hz-range"`), `.hz-badge` / `.hz-badge.opt` pills (`HZ` / `HZ*`) in the body list, and `Insolation: <S> S⊕ · <Zone>` (`data-testid="inspector-hz-status"`) inside the right-panel inspector.
  - `tests/unit/orbitalTelemetry.test.mjs`, `tests/unit/systemSceneBuilder.test.mjs`: Added unit tests covering Sun/M4V/binary/SB-fallback HZ math, Earth/Mercury/Jupiter/moon/star classification, dashed emerald HZ ring presence in overview vs omission in `planetFocusMode`, and `formatBodyClassLabel` / `formatHabitableZoneRange`.
- **Verification:** `npm test` **135/135 passing** (`1.64s`); `npm run build:pages` OK (`docs/` verified, `1.31s`, `7626.0 KiB`, `index-DASvABHc.js` `353.48 kB` / `115.93 kB` gzip, `index-EKgBbhHs.css` `10.65 kB`); `npm run test:e2e` **6/6 passing** (`2.3m`, `0` errors); visually audited **`04-system-preview-true-scale.png`** (`Norma-347 (M4V)` -> `host star · 3022 K`, `Habitable Zone: 0.33–0.65 AU`, emerald `HZ` pill on `Norma-347 c (Super-Earth) · 0.54 AU`, `Insolation: 2.63 S⊕ · Hot Interior` on `Norma-347 b`), **`04b-habitable-world-sph.png`**, and **`05-planet-closeup-true-scale.png`** (`Norma-367 (M3V)` -> `host star · 3211 K`, `Habitable Zone: 0.10–0.20 AU`, moon `Norma-367 b-I` inheriting parent `0.45 AU` -> `Insolation: 0.05 S⊕ · Cold Outer`).
- **Next (Milestone 60 candidates):** Extract pure module helpers from `src/main.js` (e.g., `src/core/saveBridge.js` or `src/render/frameContext.js`), add inline **custom `Deploy Beacon` name input** on `PLANET_SURFACE`, **mobile `SYSTEM_PREVIEW` & `PROBE_PLAY` layout audit**, or **PeerCompute Relay Health & sync age tooltip** on `md-net-status`.

## Milestone 60 — PeerCompute Sync Health Tooltip, Inline Custom Surface Outpost Naming, Mobile `SYSTEM_PREVIEW`/`PROBE_PLAY` Audit & Two Real-Bug Fixes (Deploy #57)
- **Changes:**
  - `src/net/peerComputeUniverse.js`, `src/ui/hudController.js`: Tracked `lastSyncAtMs` & `syncCount` across `start()`, `requestSync()`, `applyIncomingCrdt()`, and `applyIncomingPresence()`, exposed on `getSnapshot()`. Exported pure `formatPeerSyncTooltip(netSnap, nowMs)` wired to `#md-net-status` `title` (throttled to sig changes or `1000 ms`).
  - `src/ui/hudController.js`, `src/main.js`: Added inline `surface-beacon-name` (`Outpost name...`) + `Deploy Beacon` row and paired `Core Sample` | `↑ Launch to Orbit` (`↑ Launch (Low TWR)` with tooltip) on `PLANET_SURFACE`, passing optional custom names through `onDeploySurfaceBeacon(customName)` while retaining `buildDefaultSurfaceBeaconName` numbered defaults.
  - `src/styles/app.css`: Added portrait mobile `<= 900px` drawer caps for `SYSTEM_PREVIEW` (`29vh`) and `PROBE_PLAY` (`24vh`).
  - **Two real bugs caught & fixed during visual audit & E2E verification:**
    1. `src/render/surfaceSceneBuilder.js`: Deduplicated `netStructures` against `localBeaconIds` using `st?.structureId || st?.id` instead of only `st.id` (matching `publishStructure`), eliminating duplicate gold+green `Titania Ridge Lab · 5 m` beacon stacking spotted in `15f`.
    2. `src/core/continuousCamera.js`, `src/main.js`: Preserved `flight ? flight.endSpan : startSpan` when yaw/pitch-only `flyTo()` omits `log10SpanM` AND gated `SYSTEM_PREVIEW`/`PROBE_PLAY` auto-return to galaxy behind `hasSettledInsideSystemSpan` (`log10SpanM < 15.5`), fixing premature return to `GALAXY_SELECT` if a yaw flight interrupted descent (`shipClassesAndSubNeptune.e2e.mjs`). Also passed `log10SpanM: 1.15` in `approachAndHarvestFast`.
  - `tests/unit/peerComputeUniverse.test.mjs`, `tests/unit/surfaceSceneBuilder.test.mjs`, `tests/unit/continuousScaleAndMotePick.test.mjs`, `tests/e2e/landerRefitAndSurface.e2e.mjs`, `tests/e2e/fullGameFlow.e2e.mjs`: Added sync counter & tooltip tests, `structureId` beacon deduplication check, yaw-only mid-descent `flyTo` regression test, live `'Titania Ridge Lab'` outpost naming assertion via `net.structures`, `PeerCompute ... Sync #` tooltip assertion, and mobile `390×844` `SYSTEM_PREVIEW` (`12c`) + `PROBE_PLAY` (`12d`) captures.
- **Verification:** `npm test` **137/137 passing** (`1.85s`); `npm run build:pages` OK (`docs/` verified, `1.23s`, `7627.2 KiB`, `index-CL_8QiSN.js` `354.71 kB` / `116.37 kB` gzip, `index-B_H_F2eq.css` `10.85 kB`); `npm run test:e2e` **6/6 passing** (`2.3m`, `0` errors; `landerRefitAndSurface` `10.5s`, `shipClassesAndSubNeptune` `10.8s`); visually audited **`15f-geology-lander-touchdown.png`** (single gold **`Titania Ridge Lab · 5 m`** beacon + single gold radar blip + ringed **`Aurelia-395 b`** overhead + clean `Outpost name...` input!), **`15-planet-surface-landed.png`**, **`12c-mobile-system-preview.png`**, and **`12d-mobile-probe-play.png`** (zero horizontal overflow).
- **Next (Milestone 61 candidates):** Extract pure helper module(s) out of `src/main.js` (`2,595` lines), add system-wide **Exploration Survey Counter (`X/Y bodies inspected · Z/W worlds landed`)** persisted in `saveStore.js` and displayed in the `VON NEUMANN COLONY` card, or polish mobile `SYSTEM_PREVIEW` inspector layout so `Deploy VNProbe` stays immediately reachable without scrolling inside `29vh`.

## Milestone 61 — Hill Sphere & Roche Limit Dynamics, Persistent Exploration Survey Counters, Sticky Mobile `SYSTEM_PREVIEW` CTA & README Refresh (Deploy #58)
- **Changes:**
  - `src/core/orbitalTelemetry.js`, `src/ui/hudController.js`: Exported pure `computeBodyDynamicalMetrics(body, bodies)` (exact Newtonian `vOrbMS`, `periodS`, `hillRadiusM`, `bulkDensityKgM3`, `rocheLimitM`, `hillInRadii`, `rocheInRadii`; moons orbit parent planet mass) and `formatBodyDynamicsLine(dyn)` rendered below `Insolation` in `SYSTEM_PREVIEW` (`data-testid="inspector-dynamics"`, full period/Hill/Roche tooltip).
  - `src/core/saveStore.js`, `src/core/colonyProgression.js`, `src/main.js`, `src/ui/hudController.js`: Added persistent backwards-compatible `exploredBodyKeys` / `landedBodyKeys` arrays in `saveStore.js`, `exploredCount` / `landedCount` in `computeColonyProgression`, live tracking in `triggerBodyInspection` & `landProbeOnBody`, `Worlds: X surveyed · Y landed` inside `colony-kardashev-card`, and `HZ: ... · Surveyed X/Y` in `SYSTEM_PREVIEW`.
  - `src/ui/hudController.js`, `src/styles/app.css`: Wrapped `Deploy VNProbe` (`deploy-probe`) and optional `Deploy & Land` (`deploy-and-land`) in a compact `.btn-row.system-cta-bar` made `position: sticky; bottom: 0` on mobile `<= 900px` `SYSTEM_PREVIEW`.
  - `README.md`: Refreshed to cover Milestones 55–61 (Kopparapu HZ, Hill/Roche, eclipses, `Jettison Excess`, mobile tabs + pinch zoom, custom outpost naming, sync health, exploration surveys, `138` unit tests).
  - `tests/unit/orbitalTelemetry.test.mjs`, `tests/unit/saveStoreAndMaterialSwap.test.mjs`, `tests/unit/colonyProgression.test.mjs`, `tests/e2e/fullGameFlow.e2e.mjs`: Added exact Earth/Sun & Moon dynamical tests, survey-key round-trip & legacy default tests, colony survey count test, and live mobile `deploy-probe` visibility bounding-box + `inspector-dynamics` E2E assertions.
- **Verification:** `npm test` **138/138 passing** (`1.80s`); `npm run build:pages` OK (`docs/` verified, `1.16s`, `7630.4 KiB`, `index-WSo8kLVh.js` `358.04 kB` / `117.41 kB` gzip, `index-z8JeNPk4.css` `11.00 kB`); `npm run test:e2e` **6/6 passing** (`2.4m`, `0` errors); visually audited **`04-system-preview-true-scale.png`** (`HZ: 0.28–0.56 AU · Surveyed 1/12`, `HZ` badges on gas giant + 2 moons, `Insolation: 0.40 S⊕ · Conservative HZ`, `v_orb 29.6 km/s · Hill 2.03 Gm · Roche 1.4 R`), **`12c-mobile-system-preview.png`** (sticky `Deploy VNProbe` CTA pinned inside `29vh` drawer!), and **`02-galaxy-select.png`** (`Worlds: 0 surveyed · 0 landed`).
- **Next (Milestone 62 candidates):** Tighten desktop `formatBodyDynamicsLine` to fit cleanly on 1 line (`29.6 km/s · Hill 2.0 Gm · Roche 1.4R`) and bump mobile `SYSTEM_PREVIEW` drawer slightly (`29vh -> 33vh`) so more of the spectrograph sits clear above the sticky CTA; extract pure helper module(s) from `src/main.js` (`2,621` lines) or add orbital resonance / exoplanet Equilibrium Temperature (`T_eq`) vs Greenhouse ΔT breakdown in `SYSTEM_PREVIEW` inspector.










