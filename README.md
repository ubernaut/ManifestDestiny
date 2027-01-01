# Manifest Destiny

A continuous **40-order-of-magnitude** (`10^0 m` to `10^25 m`), true-scale WebGPU multiplayer space game built from first principles on top of the **ULG2 Workshop 40-OOM** engine and **PeerCompute**.

**Live Demo (GitHub Pages):** https://ubernaut.github.io/ManifestDestiny/

## Core Gameplay Loop

1. **Big Bang → 16.0 Gyr Centered Spherical Cosmic Web:** Loads straight into a flat ΛCDM Friedmann expansion and cooling simulation using ULG2's FLRW 3D-FFT TreePM structure engine (`supergalacticTreePmGpu`). The observer starts at the origin `[0, 0, 0]` inside a spherical observable Hubble/CMB horizon (`centerBlend` smooth 360° look-around blending into orbital view, zero cube edges).
2. **Shared 16.0 Gyr Auto-Freezing Spiral Galaxies:** At 16.0 Gyr, PeerCompute locates the most populated spiral galaxy on the mesh. Spiral arms burst briefly then decelerate to a rock-still freeze (`0.0002×`, stopping GPU drift with an optional **Freeze / Resume** toggle) so star motes stay effortless to click. Sort the star roster interactively by **`Catalog | Mass | [Fe/H] | Multi`**, zoom out to the Cosmic Web to pick another spiral galaxy halo directly, or zoom in across 8,192 live GPU stars.
3. **Direct Live Star Mote Picking:** Click **any** luminous star mote directly (via ULG2 `gpuEntityPickerWebGpu`, zero fake beacon spheres) to inspect it, or double-click to dive seamlessly across 8 orders of magnitude into that star.
4. **Realtime Nebular Theory & MHD Jets:** Watch the protoplanetary disk collapse with live ULG2 3D resistive MHD bipolar protostellar jets (`nebularMhdCollapseGpu`), luminous protostellar accretion corona, and viscous settling into cooled planets (`nebularSystemCoalescenceGpu` → `solarSystemNBodyGpu`).
5. **1:1 True-Scale System Inspection, Kopparapu Habitable Zone & 3D SPH Geology:** Planets, moons, belts, and stars render at true SI ratios with outward-facing CCW spheres, hierarchical parent-centered **golden companion-star & blue-indigo moon orbit rings** (zero phantom moon rings around host stars), a 3D world-space cube-projected starfield & Milky Way band, sunlit gibbous framing, ACES filmic tone mapping, turbulent Jovian storm bands, drifting clouds, ocean sun-glint, planet-cast ring shadows, and soft sunlit Rayleigh scattering. **Kopparapu (2013) Liquid-Water Habitable Zone** boundaries render as dashed emerald Goldilocks rings in overview with clickable **`HZ:`** zoom-to-frame, `HZ` / `HZ*` badges and insolation (`S⊕`), **Mean-Motion Orbital Resonance (`2:1`, `3:2`, `4:3`, `5:4`)** pills, **radiative energy balance (`T_eq` / `ΔT_GH` / Bond albedo `A_B`)**, **Jeans thermal escape atmospheric retention**, **orbital speed, Hill Sphere (`R_H`), fluid Roche Limit (`R_R`), and Peale/Gladman tidal locking (`· Locked`)**, alongside persistent **Exploration Survey counters**. Click any cooled world for **3D 5-species SPH planetary differentiation**, **bilinear bump-mapped topography**, **plate tectonics, active volcanoes, complex minerals (including Carbon `SiC`/Graphite asteroids), and enriched landing sites**, live **SPH 3D X-Ray & Replay**, orbital volcano/site pins, a **380–1200 nm orbital spectrograph**, and a **hydrostatic interior cutaway**. Back out continuously to the galaxy anytime to simulate another star.
6. **Planetary Landing, Micro-G Physics, Atmosphere & Core Drilling:** Land your 4-meter VNProbe directly onto any solid planet, moon, or differentiated minor body (`PLANET_SURFACE` phase on ULG2's curved `65×65` 2-ring GPU terrain clipmap fed by a stride-matched **`256×256` SPH geology patch** for flush boulder grounding). Bit-exact surface/Workshop camera parity (`WORKSHOP_OVERLAY_FOV_Y_RAD = 0.72`, `computeSurfaceWorkshopCamera` with traverse `headingYaw`) and assembly-aware Euler bottom clearance (`computeAssemblyBottomClearanceM`) seat every craft — including the 13-part 4-strut **`Planetary Geology Lander`** — flush onto the ground shadow and terrain with exact `G·M/R²` surface gravity (down to authentic `0.06 m/s²` micro-gravity on rubble-pile asteroids), central-difference **SPH terrain slope**, **Surface Sky Ephemeris** (banded parent giants, rings, sibling moons, host stars behind terrain with ACES `skyAces` Mie/Rayleigh scattering), **Sutton-Graves atmospheric entry heat-flux veils**, density-scaled wind wisps, WebAudio wind ambience, atmospheric hover drag/buoyancy, click-to-navigate 3D raycast waypoints with live **active waypoint distance readout & inline `×` clear**, circular `120m` Surface Radar, hull-clear outcrop labels, **inline custom-named PeerCompute outpost beacons** (numbered defaults when blank), persistent **Core Sample Assays**, and mineral-enriched `2.5×`–`3.5×` core drilling.
7. **4 m Von Neumann Probe (`VNProbe`), Hohmann Transfers, Eclipses & Object-Dependent Harvesting:**
   - **Curved Heliocentric & Planetocentric Hohmann Transfers:** Fly smoothly between worlds, inside moon systems around parent giants, and into the **host star's corona (`2.4 R_star`)** along curved star-clearing transfer arcs with **synodic period (`T_syn`), optimal phase angle (`φ_opt`), & emerald launch-window highlight**, **zero-recompilation Expanse flip-and-burn heading alignment**, **additive Lorentz / nuclear-electric thruster exhaust plumes and Mach shock diamonds** locked with exact aft-nozzle FOV parity, safe cancel, and automatic circular-orbit capture (`Orbit Locked`, `e ≈ 0.00`).
   - **Geometric Planetary Umbra / Penumbra Eclipses & Predictor:** Exact two-circle occultation (`computeStellarEclipseState`) drives real **total umbra (`0 W/m²`, `0 W` solar array output)** and partial penumbra dimming across irradiance, solar power, radiative hull temperature, and solar radiation pressure, rendered with a cool-blue **`(Umbra)` / `(Eclipse %)`** status readout, **3D converging shadow-indigo umbra cone** (`L_umbra = d * R_p / (R_s - R_p)`), and **72-sample orbital eclipse predictor** tinting eclipsed Keplerian orbit arcs shadow-indigo with live duration/countdown tooltips.
   - **Object-Dependent Accessible Harvesting across 10 Body Classes:** Extract from physically accessible layers only with reconciled giant/dwarf physical taxonomy (`reconcileBodyPhysicalTaxonomy`), shared `isSolidLandableBody` solid-crust gating, Goldschmidt geochemistry covering **35/35 ULG2 material elements**, chemistry-tinted bow-anchored 5-strand helical beams, dynamic verbs, and smart bulk-first **`Jettison Excess`** cargo trimming (`trimExcessCargo`, preserving rare elements & isotopes) — **Star Corona Scoop** (`H`/`He`/`He-3`, zero `Fe/Si/Ti`), **Gas-Giant Atmo Ram-Scoop** (`1.45×`, `H`/`He`/`He-3`), **Sub-Neptune Envelope Skim** (`1.25×`), zero-G **Metallic/Carbide Asteroids** (`2.4×`/`2.1×`), **Cryo Sublimation**, **Ocean Skim**, **Magma Ablation**, **Greenhouse Skim**, and gravity-well-scaled **Silicate Crust** — plus autonomous **Child VNProbe Fleets** (`Assign Fleet`, live mining, PeerCompute depletion sync).
   - **Real-Time 60 fps Physics Telemetry:** Color-coded single-line thermal alerts (`#ff7b88` `Thermal Alert`, `#fbbf24` `Warm`, `#93c5fd` `Umbra`/`Eclipse`), vis-viva/LRL **Keplerian elements** (`v_c`, `v_e`, `e`, `Pe`/`Ap`, `T`) + live **3D Keplerian conic orbit rings & `Pe`/`Ap` diamonds**, **Hohmann `Δv_H`**, **inverse-square multi-star irradiance**, **solar radiation pressure (`SRP`)**, and **Tsiolkovsky `Δv` / `I_sp` / `TWR`**.
8. **Resource-Gated ULG2 Workshop Fabricator & Mining-Source Advisor:** Open the transparent straight-alpha **ULG2 Workshop PBR overlay** over live 3D space or planetary terrain. Every build, material swap (49 real ULG2 materials including `SiC`, `AlON`, `Nb3Sn`, `UO2`, `Li6D`, `FLiBe`), 9 buildable blueprints (including exact Port/Starboard mirror-mounted **`SiC/C Thermal Radiator`** louver fins separating `sunlitAreaM2` from corrugated IR `radiatorAreaM2` to cool the `11.4 MW` `Superconducting Fusion Tug` below `700 K`), **4-bucket craft subsystem mass breakdown bar** (`Struct / Prop / Pwr / Pay`), Wings3D Smooth/Hollow edit, 3D click-to-select part nudge, **`Mirror ±X` / `Clone` / `Rot Y 45°` CAD tools**, **4 Ship Class Refits**, blueprint import, and **Child VNProbe Seed** is strictly gated on harvested elemental mass stoichiometry (zero `densityKgM3` spoofing). When a build is blocked, the **Mining-Source Advisor** recommends the best system body for each missing element with one-click targeting.
9. **PeerCompute Multiplayer Mesh, Mobile Tabbed HUD & Kardashev Progression:** Shared presence with `requestSync()` reconnection resilience, live sync-health tooltip diagnostics (`Sync #`, age, room, peer ID), same-system peer range telemetry, and an interactive topbar **`Invite` Callsign & Room Switcher popover** (persisted across reloads, `?callsign=&room=`), galaxy/system claims, mining depletion sync, orbital & surface outpost beacons, **Shared Discovery Atlas (`assays` CRDT)**, blueprint CRDT sharing, Von Neumann Sagan-Kardashev Colony power card (including surveyed/landed world counts), responsive **portrait mobile (`<= 900px`) Tabbed HUD Drawer** with sticky `SYSTEM_PREVIEW` CTA and **native 2-finger pinch-to-zoom**, and live system chat & expanding radar pings (`secretworkshop.net` relay + `BroadcastChannel` + `?galaxy=&system=&room=` invite links). Modularized pure scene builders (`cosmicSceneBuilder`, `nebularSceneBuilder`, `systemSceneBuilder`, `probeSceneBuilder`, `surfaceSceneBuilder`, `probeEffects`), HUD formatters (`src/ui/hudFormatters.js`), session helpers (`src/core/sessionHelpers.js`), and input helpers (`src/input/flightInput.js`) bundled with Vite 8 Rolldown vendor splitting (`~374 kB` app entry chunk + cached `vendor-ulg2` & `vendor-peercompute` chunks).

## Controls

| Action | Input |
| --- | --- |
| Orbit / Select | Drag mouse / Click star mote, planet, galaxy halo, terrain point, or Workshop part |
| Dive into Star | Double-click live GPU star mote |
| Continuous 40-OOM Zoom | Scroll wheel, 2-finger touch pinch, or bottom Scale Ladder pills |
| VNProbe Flight / Surface Traverse | `WASD` / Arrows thrust · `Space` / `C` ascend/descend · `Shift` boost · `Ctrl` brake |
| Touchdown / Hover (Surface) | `L` |
| Harvest / Surface Core Drill | `H` (or target-aware **Scoop Atmosphere** / **Scoop Solar Plasma** / **Mine Metallic Ore** / **Core Drill**) |
| Open / Close Workshop | `B` |
| Follow / Planet Focus | `F` |
| Back to Spiral Galaxy | `G` |
| Manual / Close Modal | `?` / `Escape` |
| Mobile & Controller | Mobile Tabbed HUD Drawer (`<= 900px`), pinch-to-zoom & touch flight pad · Xbox Gamepad auto-detected |

## Development, Build & Verification

Requires Node.js `>= 22` and a WebGPU-capable browser (Chromium with Vulkan/WebGPU for headless E2E).

```bash
# Start Vite dev server (http://127.0.0.1:5189)
npm run dev

# Run pure unit tests (150 tests across physics, HZ, Hill/Roche, Jeans escape, MMR, synodic Hohmann, eclipses, SPH, economy, HUD, input & scene builders)
npm test

# Build GitHub Pages bundle into docs/ and verify no leaked local paths
npm run build:pages

# Run headless Vulkan WebGPU Playwright E2E suites (6 specs, incl. all 4 ship presets, Sub-Neptune skim & umbra eclipse)
npm run test:e2e

# Verify live GitHub Pages assets + run live WebGPU smoke test
npm run smoke:live
```
