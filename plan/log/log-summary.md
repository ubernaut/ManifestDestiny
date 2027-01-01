# Development summary

Record concise, durable progress, decisions, and pivots that will help someone
resume the project. Do not duplicate task files, commit history, or routine chat.

Add dated entries in reverse chronological order when there is something worth
preserving.

## 2026-12-31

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
