# Manifest Destiny

A continuous **40-order-of-magnitude** (`10^0 m` to `10^25 m`), true-scale WebGPU multiplayer space game built from first principles on top of the **ULG2 Workshop 40-OOM** engine and **PeerCompute**.

**Live Demo (GitHub Pages):** https://ubernaut.github.io/ManifestDestiny/

## Core Gameplay Loop

1. **Big Bang → 16.0 Gyr Genesis:** Loads straight into a flat ΛCDM Friedmann expansion and cooling simulation using ULG2's FLRW 3D-FFT TreePM structure engine (`supergalacticTreePmGpu`).
2. **Shared 16.0 Gyr Spiral Galaxies:** At 16.0 Gyr, PeerCompute locates the most populated spiral galaxy on the mesh. Spiral arms burst briefly then settle smoothly to `0.01×` drift (with a **Freeze / Resume** toggle) so star motes stay effortless to click. Zoom out to the Cosmic Web to pick another spiral galaxy halo directly, or zoom in across 8,192 live GPU stars.
3. **Direct Live Star Mote Picking:** Click **any** luminous star mote directly (via ULG2 `gpuEntityPickerWebGpu`, zero fake beacon spheres) to inspect it, or double-click to dive seamlessly across 8 orders of magnitude into that star.
4. **Realtime Nebular Theory & MHD Jets:** Watch the protoplanetary disk collapse with live ULG2 3D resistive MHD bipolar protostellar jets (`nebularMhdCollapseGpu`) and viscous accretion settling into cooled planets (`nebularSystemCoalescenceGpu` → `solarSystemNBodyGpu`).
5. **1:1 True-Scale System Inspection & 3D SPH Geology:** No nonlinear orbit compression — planets, moons, belts, and stars render at true SI ratios with outward-facing CCW spheres, a 3D world-space cube-projected starfield & Milky Way band (stars stay fixed as the observer orbits), sunlit gibbous framing, ACES filmic tone mapping, turbulent Jovian storm bands, drifting clouds, ocean sun-glint, planet-cast ring shadows, and soft sunlit Rayleigh scattering. Click any cooled world for **3D 5-species SPH planetary differentiation**, **bilinear bump-mapped topography**, **plate tectonics, active volcanoes, complex minerals, and landing sites**, live **SPH 3D X-Ray & Replay**, orbital volcano/site pins, a **380–1200 nm orbital spectrograph**, and a **hydrostatic interior cutaway**. Back out continuously to the galaxy anytime to simulate another star.
6. **Planetary Landing, Waypoints, Assays & Core Drilling:** Land your 4-meter VNProbe directly onto any solid planet, moon, or differentiated minor body (`PLANET_SURFACE` phase on ULG2's curved `65×65` 2-ring GPU terrain clipmap fed by the local SPH geology patch) with true-scale **Surface Sky Ephemeris** (looming banded parent gas giants, rings, sibling moons, and host stars behind terrain with world-space Mie/Rayleigh horizon scattering and twilight terminator wrap) plus continuous atmospheric entry plasma / vacuum retro-burn descent and ascent veils. Click nearby mineral outcrops OR any curved terrain point to autopilot via 3D raycast, navigate via the circular `120m` Surface Radar, deploy PeerCompute-synced outpost beacons, log persistent **Core Sample Assays** (shared across the mesh!), watch live GPU plumes, drill enriched minerals at `2.5×` rate, and open the Field Workshop directly over live terrain.
7. **4 m Von Neumann Probe (`VNProbe`) Harvesting & Physics Telemetry:** Fly in orbit around a world with Newtonian thrust and a 5-strand helical bow mining laser. Real-time in-place 60 fps telemetry computes **Keplerian orbital kinematics** (`v_circ`, `v_esc`, bound vs hyperbolic escape), **inverse-square multi-star bolometric irradiance** (`W/m²`), **radiative greybody equilibrium hull temperature** (`T_hull` via Cauchy's projected area theorem), and **Tsiolkovsky propulsion budgets** (`Δv`, `I_sp`, `TWR`).
8. **Resource-Gated ULG2 Workshop Fabricator:** Open the transparent straight-alpha **ULG2 Workshop PBR overlay** right over live 3D space or planetary terrain. Every build, material swap (49 real ULG2 materials including `SiC`, `AlON`, `Nb3Sn`, `UO2`, `Li6D`, `FLiBe`), Rotary Core Drill Rig (`SiC`/`Ti`/`Cu`), Wings3D Smooth/Hollow edit, 3D click-to-select part nudge, **4 Ship Class Refits** (`Deep-Core Harvester`, `Superconducting Fusion Tug`, `AlON Optical Recon Scout`, `Planetary Geology Lander`), blueprint import, and **Child VNProbe Seed** is strictly gated on harvested elemental mass stoichiometry (zero `densityKgM3` spoofing), with transparent `Bus + Solar + Nuclear` power breakdowns and `Δv` / `I_sp` previews.
9. **PeerCompute Multiplayer Mesh & Kardashev Progression:** Shared presence with `requestSync()` reconnection resilience (and clickable top-bar sync pill), galaxy/system claims, mining depletion sync, orbital & surface outpost beacons, **Shared Discovery Atlas (`assays` CRDT)**, blueprint CRDT sharing, Von Neumann Sagan-Kardashev Colony power card, and live system chat & expanding radar pings (`secretworkshop.net` relay + `BroadcastChannel` + `?galaxy=&system=&room=` invite links). Bundled with Vite 8 Rolldown vendor splitting (`~287 kB` app entry chunk + cached `vendor-ulg2` & `vendor-peercompute` chunks).

## Controls

| Action | Input |
| --- | --- |
| Orbit / Select | Drag mouse / Click star mote, planet, galaxy halo, or Workshop part |
| Dive into Star | Double-click live GPU star mote |
| Continuous 40-OOM Zoom | Scroll wheel (or bottom Scale Ladder pills) |
| VNProbe Flight / Surface Traverse | `WASD` / Arrows thrust · `Space` / `C` ascend/descend · `Shift` boost · `Ctrl` brake |
| Touchdown / Hover (Surface) | `L` |
| Harvest / Surface Core Drill | `H` (or **Harvest Resources** / **Core Drill Minerals** button) |
| Open / Close Workshop | `B` |
| Follow / Planet Focus | `F` |
| Back to Spiral Galaxy | `G` |
| Manual / Close Modal | `?` / `Escape` |
| Mobile & Controller | Built-in narrow-screen touch flight pad (`<= 900px`) · Xbox Gamepad auto-detected |

## Development, Build & Verification

Requires Node.js `>= 22` and a WebGPU-capable browser (Chromium with Vulkan/WebGPU for headless E2E).

```bash
# Start Vite dev server (http://127.0.0.1:5189)
npm run dev

# Run pure unit tests
npm test

# Build GitHub Pages bundle into docs/ and verify no leaked local paths
npm run build:pages

# Run headless Vulkan WebGPU Playwright E2E suites (3 specs)
npm run test:e2e

# Verify live GitHub Pages assets + run live WebGPU smoke test
npm run smoke:live
```
