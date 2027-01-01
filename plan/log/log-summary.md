# Development summary

Record concise, durable progress, decisions, and pivots that will help someone
resume the project. Do not duplicate task files, commit history, or routine chat.

Add dated entries in reverse chronological order when there is something worth
preserving.

## 2026-12-31

- **Milestone 12 (Live GH Pages Deploy #11):** Added multi-star binary/trinary dual illumination (`src/core/multiStarLighting.js`, `SPHERE_WGSL` expanded to 28 floats/instance), direct 3D Workshop ray-AABB part picking & 6-axis `±0.15 m` position nudge (`src/render/picking.js`, `src/workshop/workshopUiController.js`), non-overlapping depth-ordered distant shells (`assignNonOverlappingDistantShells` fixing moon/gas-giant clipping at 4 m scale), and same-frame asteroid focus lock (`orbitTimeScale = 0.0` in `planetFocusMode`). Verified 45/45 unit tests, `build:pages` OK (`7186.3 KiB`), 3/3 Vulkan WebGPU E2E suites, and audited `14-asteroid-jagged-closeup.png` & `09-workshop-built.png`.
- **Milestone 11 (Live GH Pages Deploy #10):** Fixed crossfade label overlap between active Cosmic Web galaxy halo and selected star mote (`reticleOverlay.js`), fixed double-counted local peer toast & `skipBigBang` re-entry race (`peerComputeUniverse.js` `{ excludeSelf }`, `src/main.js`), added procedural nonspherical triaxial jagged asteroid geometry with impact craters & finite-difference normals (`kind == 3u` in `SPHERE_WGSL`), added pure orbital transfer intercept & interstellar colony wavefront arcs (`src/core/orbitalTrajectories.js`) + target SI range readout, and added monotonic 16-sample hydrostatic `P(r)`/`T(r)` radial curves inside `interior-cutaway` (`src/ui/interiorCanvas.js`, `256×118`). Verified 41/41 unit tests, `build:pages` OK (`7180.3 KiB`), 3/3 Vulkan WebGPU E2E suites, and visually audited screenshots.
- **Milestone 10 (Live GH Pages Deploy #9):** Fixed `PROBE_PLAY` left-panel vertical flex compression (`flex-shrink: 0` on `.side-panel > *` + compact `145px` target list), added procedural drifting clouds + tight ocean sun-glint (`SPHERE_WGSL`) and resolved stellar corona glow (`reticleOverlay.js`), added pure unit-tested 8-step Explorer Mission Tracker (`src/core/missionTracker.js`) with compact bottom HUD pill & popover, authored `README.md`, and added live production Playwright WebGPU smoke test (`npm run smoke:live` / `scripts/smoke-live-pages.mjs`). Verified 37/37 unit tests, `build:pages` OK (`7174.1 KiB`), 3/3 Vulkan WebGPU E2E suites, and visually audited screenshots.
- **Milestone 9 (Live GH Pages Deploy #8):** Added ACES filmic tone mapping + domain-warped turbulent Jovian jet bands & anticyclonic storm ovals + finer multi-octave stellar granulation (`SPHERE_WGSL`), planet-cast ring shadows (`RING_WGSL` expanded to 12 floats/instance), live PeerCompute `comms` pubsub chat + radar ping flares (`reticleOverlay.js`), auto-published `orbital-beacon-relay` structures (`onBeaconBuilt`), direct Cosmic Web halo click E2E, and live two-tab PeerCompute chat verification. Verified 33/33 unit tests, `build:pages` OK, and 3/3 Vulkan WebGPU E2E suites.
- **Milestone 8 (Live GH Pages Deploy #7):** Added Cosmic Web 16 Gyr spiral galaxy halo reticles & direct canvas halo click picking (`scale-stop-web`), solar-system orbital speed controls (`Pause / 1× / 4× / 16×` symplectic substepping), 3 complete resource-gated ULG2 VNProbe Ship Class Refits (`Deep-Core Harvester`, `Superconducting Fusion Tug`, `AlON Optical Recon Scout`), `?` Flight & Physics Manual modal, mobile touch flight pad (`<= 900px`), and live production GH Pages asset verifier (`scripts/verify-live-pages.mjs`). Verified 31/31 unit tests, `build:pages` OK, 3/3 Vulkan WebGPU E2E suites, and live GH Pages HTTP 200 assets.
- **Milestone 7 (Live GH Pages Deploy #6):** Unlocked the full 49-material ULG2 bank (`SiC`, `AlON`, `Nb3Sn`, `UO2`, `Li6D`, `FLiBe`, `Bi`, `Zr`, etc.) with exact stoichiometry, added custom VNProbe naming, PeerCompute `blueprints` CRDT sharing + JSON Export/Import (strictly resource-gated `Adopt Design`), true-scale 3D multi-part rendering of nearby child/peer probes & structures + emerald remote mining beams, Nebular Genesis `Pause / 1× / 2× / 4×` speed controls, expanded WebAudio cues (`playMoteSelectPing`, `playWarpWhoosh`, `setThrustRumble`), and a 4-cycle WebGPU stability stress E2E test (`cycleStability.e2e.mjs`). Verified 29/29 unit tests, `build:pages` OK, and 3/3 Vulkan WebGPU E2E suites.
- **Milestone 6 (Live GH Pages Deploy #5):** Added surface-terminated volumetric bow mining laser + glowing ore stream & impact flare, live ULG2 resistive 3D MHD collapse/bipolar jets (`nebularMhdCollapseGpu`, `16³ / 1024` tracers, `mode == 4u`) during early nebular collapse, hydrostatic planetary interior cross-section cutaway canvas (`src/ui/interiorCanvas.js`), persistent local save/resume (`src/core/saveStore.js`, `?fresh=1` + Reset button), resource-gated Workshop material swap, 40-OOM Scale Ladder jump pills, and responsive `390×844` mobile layout. Verified 27/27 unit tests, `build:pages` OK, and 2/2 Vulkan WebGPU E2E suites (including rocky 3D SPH geology, reload persistence, and zero-overflow mobile screenshot audit).
- **Milestone 5 (Live GH Pages Deploy #4):** Implemented all three user directives top-to-bottom: (1) direct live GPU star mote clicking via ULG2 `gpuEntityPickerWebGpu` across 8,192 spiral galaxy stars (removed all 48 fake yellow beacon spheres; hover + live DMA orbit tracking + double-click dive), (2) seamless continuous zero-hard-cut 40-OOM camera flights & simultaneous multi-layer crossfades (`src/core/continuousCamera.js`, multi-cloud dynamic uniform pipeline, live spiral-galaxy skybox backdrop, `linearAuBlend` nebular settling, transparent ULG2 Workshop PBR overlay over live 3D space), and (3) accurate 1:1 physical scale everywhere (`auToSceneRadius`/`auPosToScene` deleted, C1 angular-preserving distant shells with exact f64 sunlight directions, sunlit Rayleigh scattering removing the cyan grazing halo, crisp Canvas2D reticle & optical pinpoint glint overlay in `src/ui/reticleOverlay.js`). Fixed hover-vs-click GPU picker lock race, exact IEEE-754 focus tracking across 10 OOMs, and co-orbiting orbital time rate beside 4 m probes. Verified 25/25 unit tests, `build:pages` OK, and 2/2 Vulkan WebGPU E2E suites.
- **Milestone 4 (Live GH Pages Deploy #3):** Fixed cross-system SPH/interior cache key bug, staggered spectrograph labels, live streaming `LIVE DAG` multiphysics telemetry, centered Workshop camera, added autonomous self-replicating Child VNProbe fleet, Wings3D Smooth/Hollow + ULG2 Law Graph inspector badge, WebAudio synth, `?galaxy=&system=&room=` invite links, Warp-to-Peer roster, gamepad input, and verified live two-tab PeerCompute structure + depletion sync (discovered live remote peers on `secretworkshop.net`!). Verified 20/20 unit tests and 2/2 Vulkan WebGPU E2E suites.
- **Milestone 3 (Live GH Pages Deploy #2):** Added ULG2 3D SPH planetary differentiation & equirectangular globe shading, 380–1200 nm orbital spectrograph canvas, multi-part 3D VNProbe/remote peer/beacon meshes, volumetric mining beams + sparks, exact `spectralCode`/`feH`/`Moon` metadata, smooth orbit tracking, isotope/Wings3D/size custom Workshop builder with live BOM preview, live ULG2 multiphysics DAG test mode, PeerCompute late-join `sync-request` handshake, and a two-tab live multiplayer Playwright E2E test. Verified 18/18 unit tests and 2/2 Vulkan WebGPU E2E suites.
- Completed Milestone 1 & 2 rewrite of Manifest Destiny inside ULG2 Workshop 40-OOM (`e83d597e` detached worktree) with Vite 8 outputting directly to `docs/` for GitHub Pages (`npm run build:pages` verified, zero leaked paths).
- Integrated live WebGPU engines (`supergalacticTreePmGpu`, `galacticParticleMeshGpu`, `nebularSystemCoalescenceGpu`, `solarSystemNBodyGpu`, `workshopMultiphysicsGpu`, `ulgWorkshopRenderer`) and PeerCompute multiplayer (`secretworkshop.net` relay + `BroadcastChannel` + `testBus`).
- Implemented strict atomic elemental resource gating on all Workshop builds (ignoring `densityKgM3` spoofing, exact compound stoichiometry via `workshopMaterialPhysics`).
- Verified 15/15 unit tests and 1/1 full Vulkan WebGPU Playwright E2E with 8 audited screenshots, deployed to GitHub Pages (`origin/master`).

## 2026-08-19

- Replaced the monolithic detailed development log with one log per branch
  under `plan/log/detail/` to reduce merge conflicts.

## 2026-08-18

- Added lightweight development-loop and trunk-based version-control guidance
  under `plan/workflow/`.
- Added a pre-merge gate that deploys the pull-request revision to test
  infrastructure and runs integrated tests before merging to `main`.
- Defined the full branch loop: local development, upstream rebase and smoke
  test, PR deployment and integration tests, then merge and production deploy;
  failures return to branch development.
- Added a minimal reference example so Git preserves `plan/refs/`.
- Added a root README explaining the planning framework.
- Made routine context loading progressive instead of requiring every plan file.
- Added minimal plan and task templates plus a threshold for task-file creation.
- Defined lightweight current-versus-target and pruning conventions.
- Kept detailed development logging continuous while making scans selective and
  LLM-directed rather than part of baseline context loading.
- Added `arch/diagrams/` for standalone architecture diagram sources while
  keeping simple diagrams inline and diagram creation optional.
