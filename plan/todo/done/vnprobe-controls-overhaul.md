# VNProbe ground and space controls, curvature grounding, and co-orbit physics overhaul

## Outcome

VNProbe flight feels responsive, predictable, and grounded both on planetary surfaces (curved terrain contact with zero floating, no accidental left-click waypoints, `A/D` turn + `Q/E` strafe in keyboard mode, right-drag and `V` pointer-lock mouselook with full 4-way strafe, `1:1` wheel zoom, thruster exhaust plumes, soft survey perimeter) and in orbit (zero `30 km/s` catapult on stationary planets, manual burns inside `freeOrbit`, responsive `driveScale`, 3D motion dust parallax).

## Context

Following Milestone 104 (`236140e`), deeper inspection uncovered:
- Space `PROBE_PLAY` held planets stationary (`orbitTimeScale = 0.0`) while leaving `coOrbitWithTarget: false` when `!freeOrbit`, catapulting the probe at ~`30 km/s` orbital velocity.
- Surface `PLANET_SURFACE` evaluated flat terrain height without ULG2's shader curvature drop `-(x^2 + z^2) / (2 * tinyPlanetCurvatureRadiusM)`, making distant outcrops/beacons and roving probes float `7–20 m` above asteroids and planets.
- Single left-click on empty ground still hijacked the probe with `"Nav Waypoint"`, right-click triggered the browser context menu, wheel zoom on `PLANET_SURFACE` had a `10^17 m` deadzone, and ground flight lacked chase-steer / pointer-lock mouselook / exhaust plumes.

## Acceptance checks

- [x] `evaluateCurvedSurfaceHeight` applies exact `-(x^2 + z^2) / (2 * tinyPlanetCurvatureRadiusM)` drop matching ULG2 terrain shader, and distant outcrops (`15e-carbon-asteroid-surface.png` `Fe-Ni Seam · 82 m`) sit grounded on the curved crust.
- [x] `PROBE_PLAY` always passes `coOrbitWithTarget: true` while planets are stationary, preserves `freeOrbit` across manual thrust burns (cleared by `X`/Brake), and renders 3D star-dust parallax streaks above `2 m/s`.
- [x] `PLANET_SURFACE` wheel zoom bounds match `distSurf` (`minLog10: 0.69, maxLog10: 1.58`), single left-click on empty ground does NOT set a waypoint (`Shift+Click` / `dblclick` do), right-drag orbits without context menu, `V` toggles pointer-lock mouselook, `A/D` turns in keyboard mode while `Q/E` strafes (`A/D` strafe during right-drag / pointer-lock), and hover/flight emits live thruster plumes.
- [x] Survey perimeter softly clamps exploration inside `275 m` of clipmap origin, avoiding the `1.4 m` collar seam.
- [x] `npm test` (218/218), `npm run build:pages`, `npm run test:e2e` (6/6), and fresh ICC gates verified.
- [ ] Deployed commit verified live with `npm run smoke:live` (pending push + 45s CDN check).
