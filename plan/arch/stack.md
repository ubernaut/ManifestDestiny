# Application stack

Record chosen technologies and the reason for choices that are not obvious.
Do not fill this file speculatively.

## Core runtime & rendering

- **WebGPU (single canvas & shared `GPUDevice`)** — native compute + render across 40 orders of magnitude (`10^-15 m .. 10^25 m`), delegating PBR build/multiphysics rendering directly to ULG2's `createWorkshopRendererWebGpu`.
- **ULG2 (`e83d597e` via detached read-only worktree `/home/cos/.cache/ulg-worktrees/ulg2-manifest-destiny`)** — supplies first-principles cosmology (`cosmicEpochState.js`, `supergalacticTreePmGpu.js`), galactic PM + NFW halo (`galacticParticleMeshGpu.js`), causal nebular system cascade (`causalNebularSystemGenerator.js`, `nebularSystemCoalescenceGpu.js`), Dekker `f32x2` symplectic N-body (`solarSystemNBodyGpu.js`), remote sensing (`orbitalRemoteSensing.js`), Workshop compiler/material bank/Wings3D/multiphysics DAG (`workshopAssemblyCompiler.js`, `workshopMaterialPhysics.js`, `workshopWingsMeshEngine.js`, `workshopMultiphysicsGpu.js`).
- **PeerCompute (`peercompute/core`)** — libp2p WSS relay (`secretworkshop.net`), WebRTC DataChannels, GossipSub global presence topic (`pc.manifest-destiny.__universe__.presence`), Yjs CRDT scoped maps (`presence`, `claims`, `structures`, `depletions`), plus `BroadcastChannel` local multi-tab fallback and deterministic in-memory `testBus`.
- **Vite 8 (`base: './'`, `outDir: 'docs'`, `modulePreload: false`, `worker.format: 'es'`)** — builds directly into `docs/` with `docs/.nojekyll` for GitHub Pages hosting; excludes unused ML/ONNX PeerCompute inference bundles via pre-resolution virtual stubbing.
- **Testing**: Node 22+ `node --test` with `tests/node-alias-loader.mjs` (`registerHooks`), and Playwright headless Chromium with Vulkan WebGPU (`tests/playwright.config.mjs`).
