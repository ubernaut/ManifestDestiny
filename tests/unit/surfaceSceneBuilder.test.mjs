import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSurfaceSceneOverlays } from '../../src/render/surfaceSceneBuilder.js';
import { formatProbePowerLine, formatProbeTargetLine } from '../../src/ui/hudController.js';

test('formatProbePowerLine switches to Warp Cruise during active transfer without superluminal speed', () => {
  const caps = { powerW: 15_070, solarPowerW: 70, nuclearPowerW: 0 };
  const idle = formatProbePowerLine(caps, { velMS: [30_800, 0, 0], autopilotApproach: false, transferPlan: null });
  assert.equal(idle, 'Power: 15.07 kW (Solar 0.07 kW) · 30.8 km/s');

  const cruising = formatProbePowerLine(caps, {
    velMS: [1.686e9, 0, 0],
    autopilotApproach: true,
    transferPlan: { elapsedS: 0.5, durationS: 3.5 }
  });
  assert.equal(cruising, 'Power: 15.07 kW (Solar 0.07 kW) · Warp Cruise');
  assert.ok(!cruising.includes('km/s'));
});

test('formatProbeTargetLine emits crisp single-line transfer progress and idle Hohmann delta-v', () => {
  const body = { id: 'b-1', name: 'Belt Ore Cluster 1 (Metallic)' };
  const transfer = formatProbeTargetLine(body, '0.12 AU', { dvTotalMS: 8000, transferTimeDays: 77 }, {
    autopilotApproach: true,
    transferPlan: { elapsedS: 1.5, durationS: 3.0 }
  });
  assert.equal(transfer, 'Transfer 50% → Belt Ore Cluster 1 · 0.12 AU');

  const idle = formatProbeTargetLine({ id: 'p-1', name: 'Mars' }, '0.52 AU', { dvTotalMS: 5593, transferTimeDays: 258.9 }, {
    autopilotApproach: false,
    transferPlan: null
  });
  assert.equal(idle, 'Target: Mars · 0.52 AU · Δv_H 5.6 km/s (259 d)');
});

test('buildSurfaceSceneOverlays assembles outcrops, deduped beacons, waypoint, sparks, sky markers, and shadow', () => {
  const res = buildSurfaceSceneOverlays({
    sState: {
      probeWorldPos: [0, 5, 0],
      groundHeightM: 0,
      altitudeAglM: 5,
      drillActive: true,
      outcrops: [{ id: 'oc-1', shortLabel: 'SiC Vein', x: 10, y: 1, z: 0, distM: 10, color: [0.35, 0.96, 0.82] }],
      deployedBeacons: [{ id: 'b-local', name: 'Alpha', worldPos: [4, 0, 3] }],
      customWaypoint: { x: -5, y: 0, z: 5, label: 'WP-1' }
    },
    eyeSurf: [0, 6, 12],
    distSurf: 12,
    timeS: 1.2,
    systemId: 'sys-1',
    bodyId: 'ast-2',
    evalHeightAt: () => 2,
    netStructures: {
      'b-local': { id: 'b-local', systemId: 'sys-1', bodyId: 'ast-2', name: 'Dup', surfacePosXZ: [4, 3] },
      'b-remote': { id: 'b-remote', systemId: 'sys-1', bodyId: 'ast-2', name: 'Peer Alpha', surfacePosXZ: [20, 0] },
      'b-other': { id: 'b-other', systemId: 'sys-1', bodyId: 'other-body', name: 'Wrong Body', surfacePosXZ: [1, 1] }
    },
    skyEphemeris: {
      sunSkyBody: { id: 'sun', name: 'Sol', kind: 0, posOffset: [100, 50, -100], radius: 40, distM: 1.5e11, color0: [1, 0.9, 0.7] },
      skySpheres: [
        { id: 'sun', name: 'Sol', kind: 0, posOffset: [100, 50, -100], radius: 40, distM: 1.5e11 },
        { id: 'giant', name: 'Jove', kind: 2, posOffset: [-100, 40, -120], radius: 80, distM: 4e8 },
        { id: 'rock', name: 'Minor', kind: 1, posOffset: [0, 20, -200], radius: 10, distM: 1e8 }
      ]
    },
    formatRangeFn: (m) => `${Math.round(m / 1e6)} Mm`
  });

  // 3 outcrop + 3 local beacon + 3 remote beacon + 2 waypoint + 6 drill sparks = 17 boxes
  assert.equal(res.surfBoxes.length, 17);
  assert.equal(res.radarBeacons.length, 2);
  assert.equal(res.radarBeacons[0].remote, false);
  assert.equal(res.radarBeacons[1].remote, true);
  assert.equal(res.surfaceMarkers.filter((m) => m.kind === 'sky').length, 2);
  assert.ok(res.sunCorona && res.sunCorona.posChart[0] === 100);
  assert.ok(res.groundShadow.radiusPx >= 14 && res.groundShadow.radiusPx <= 72);
});
