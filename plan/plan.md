# Project plan

## Purpose

Manifest Destiny is a multiplayer, first-principles WebGPU astrophysics and Von Neumann probe game built inside the ULG2 Workshop 40-order-of-magnitude environment. All players share a single universe starting at 16.0 Gyr simulation time, beginning with the Big Bang, expansion, and cooling, converging on the most populated spiral galaxy, generating star systems via realtime nebular theory, inspecting SPH-simulated worlds, landing to drill and survey, and manufacturing resource-gated upgrades and child probes.

## Scope

### In scope

- Continuous 40-OOM floating-origin navigation (`10^-15 m .. 10^25 m`) with zero hard cuts and accurate 1:1 SI scale.
- Big Bang expansion inside a centered spherical observable Cosmic Web (`[0, 0, 0]` origin) cooling to 16.0 Gyr.
- PeerCompute multiplayer mesh (`secretworkshop.net` relay + WebRTC + `BroadcastChannel` fallback) for presence, spiral-galaxy auto-selection, claims, mining depletion, outpost beacons, shared Core Sample Assays, blueprints, and comms.
- Settled/frozen spiral galaxy mote picking, realtime nebular genesis, and cooled system inspection with back-out-to-galaxy loop.
- 3D planetary SPH geology driving composition, minerals, tectonics, volcanism, landing sites, and `PLANET_SURFACE` terrain clipmaps.
- Intuitive camera-relative 4 m VNProbe flight in space and curved-terrain VTOL flight on planetary surfaces, plus object-dependent elemental harvesting and self-replicating Child VNProbe fleets.
- Strictly stoichiometrically resource-gated ULG2 Workshop fabrication, refits, CAD edits, and Undo/Redo.
- Vite 8 build deployed to `docs/` for GitHub Pages (`https://ubernaut.github.io/ManifestDestiny/`).

### Out of scope

- Modifying upstream read-only dependency repositories (`ulg`, `ulg-games`, `peercompute`, `.cache/ulg-worktrees/ulg2-manifest-destiny`).
- Bypassing elemental stoichiometry, isotope checks, or resource gating in Workshop manufacturing.
- Using `innerHTML` or storing credentials/runtime artifacts in the repo.

## Success criteria

- Full game loop runs end-to-end in WebGPU Chromium with zero console or page errors.
- VNProbe controls feel natural and physically consistent on both planetary surfaces (curved terrain grounding, zero accidental waypoint hijacks, keyboard steer / right-drag / pointer-lock mouselook, VTOL hover-hold, exhaust plumes) and in space (co-orbit frame stability, camera-relative thrust, star-dust parallax).
- Production `docs/` bundle passes `verify-pages-build.mjs` and live `smoke:live` on GitHub Pages.
- Unit tests, E2E suites, and ICC verification gates (`freshness`, `architecture-verify`, `completion-oracle`, `guard-diff`, `production-audit`) stay green.

## Constraints

- Host builds under `docs/` with strictly relative asset paths and `docs/.nojekyll`.
- Never use `terminal-browser` or alter the user's terminal pane layout.
- Maintain repo-local ICC enforcement (`.icc/agent-enforcement.yaml`) and branch-scoped logs under `plan/log/`.
