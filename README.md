# Manifest Destiny

A continuous **40-order-of-magnitude** (`10^0 m` to `10^25 m`), true-scale WebGPU multiplayer space game built from first principles on top of the **ULG2 Workshop 40-OOM** engine and **PeerCompute**.

**Live Demo (GitHub Pages):** https://ubernaut.github.io/ManifestDestiny/

## Core Gameplay Loop

1. **Big Bang → 16.0 Gyr Genesis:** Loads straight into a flat ΛCDM Friedmann expansion and cooling simulation using ULG2's FLRW 3D-FFT TreePM structure engine (`supergalacticTreePmGpu`).
2. **Shared 16.0 Gyr Spiral Galaxies:** At 16.0 Gyr, PeerCompute locates the most populated spiral galaxy on the mesh. Zoom out to the Cosmic Web to pick another spiral galaxy halo directly, or zoom in across 8,192 live GPU stars.
3. **Direct Live Star Mote Picking:** Click **any** luminous star mote directly (via ULG2 `gpuEntityPickerWebGpu`, zero fake beacon spheres) to inspect it, or double-click to dive seamlessly across 8 orders of magnitude into that star.
4. **Realtime Nebular Theory & MHD Jets:** Watch the protoplanetary disk collapse with live ULG2 3D resistive MHD bipolar protostellar jets (`nebularMhdCollapseGpu`) and viscous accretion settling into cooled planets (`nebularSystemCoalescenceGpu` → `solarSystemNBodyGpu`).
5. **1:1 True-Scale System Inspection:** No nonlinear orbit compression — planets, moons, belts, and stars render at true SI ratios with ACES filmic tone mapping, turbulent Jovian storm bands, drifting clouds, ocean sun-glint, planet-cast ring shadows, and soft sunlit Rayleigh scattering. Click any cooled world for **3D SPH planetary differentiation**, a **380–1200 nm orbital spectrograph**, and a **hydrostatic interior cutaway**. Back out continuously to the galaxy anytime to simulate another star.
6. **4 m Von Neumann Probe (`VNProbe`) Harvesting:** Deploy a 4-meter self-replicating probe beside a world, fly with Newtonian thrust, and harvest elemental ore with a 5-strand helical bow mining laser.
7. **Resource-Gated ULG2 Workshop Fabricator:** Open the transparent straight-alpha **ULG2 Workshop PBR overlay** right over live 3D space. Every build, material swap (49 real ULG2 materials including `SiC`, `AlON`, `Nb3Sn`, `UO2`, `Li6D`, `FLiBe`), Wings3D Smooth/Hollow edit, Ship Class Refit, blueprint import, and **Child VNProbe Seed** is strictly gated on harvested elemental mass stoichiometry (zero `densityKgM3` spoofing).
8. **PeerCompute Multiplayer Mesh:** Shared presence, galaxy/system claims, mining depletion sync, orbital structures/beacons, blueprint CRDT sharing, and live system chat & expanding radar pings (`secretworkshop.net` relay + `BroadcastChannel` + `?galaxy=&system=&room=` invite links).

## Controls

| Action | Input |
| --- | --- |
| Orbit / Select | Drag mouse / Click star mote, planet, or galaxy halo |
| Dive into Star | Double-click live GPU star mote |
| Continuous 40-OOM Zoom | Scroll wheel (or bottom Scale Ladder pills) |
| VNProbe Flight | `WASD` / Arrows thrust · `Space` / `C` ascend/descend · `Shift` boost · `Ctrl` brake |
| Harvest / Mining Laser | `H` (or **Harvest Resources** button) |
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
