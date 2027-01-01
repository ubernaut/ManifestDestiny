import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPlanetaryUmbraConeSegmentsM } from '../../src/core/orbitalTrajectories.js';
import { buildProbeFlightSceneOverlays } from '../../src/render/probeSceneBuilder.js';
import { formatIsotopeLine, formatSurfaceActivityLine, formatSurfacePressureLine, formatSurfaceStatusLine } from '../../src/ui/hudController.js';
import { GAME_PHASES } from '../../src/core/gameStateMachine.js';

test('buildPlanetaryUmbraConeSegmentsM computes exact converging apex and tapering rings', () => {
  const star = { id: 'sun', isStar: true, radiusM: 6.96e8, posM: [0, 0, 0] };
  const earth = { id: 'earth', isStar: false, radiusM: 6.371e6, posM: [1.496e11, 0, 0] };
  assert.equal(buildPlanetaryUmbraConeSegmentsM(star, star), null);

  const cone = buildPlanetaryUmbraConeSegmentsM(earth, star, { ringSegments: 24 });
  assert.ok(cone);
  const expectedApex = (1.496e11 * 6.371e6) / (6.96e8 - 6.371e6);
  assert.ok(Math.abs(cone.umbraLengthM - expectedApex) < 1e3);
  assert.deepEqual(cone.axisDir, [1, 0, 0]);
  assert.equal(cone.segmentsM.length, 4 + 24 * 2);

  // Longitudinal ray tapers toward the anti-solar apex
  const [p0, p1] = cone.segmentsM[0];
  assert.ok(p1[0] > p0[0]);
  assert.ok(Math.hypot(p1[1], p1[2]) < Math.hypot(p0[1], p0[2]));
});

test('buildProbeFlightSceneOverlays builds arc, Keplerian ring, umbra cone, fleet/peer beams, and structure guards', () => {
  const star = { id: 'sun', isStar: true, radiusM: 6.96e8, posM: [0, 0, 0] };
  const planet = {
    id: 'p1',
    name: 'Jove',
    isStar: false,
    radiusM: 7.0e7,
    massKg: 1.9e27,
    posM: [1.5e11, 0, 0],
    velMS: [0, 0, 13_000],
    elementalProfile: { beamColorRgb: [1, 0.6, 0.2] }
  };
  const projectedById = new Map([
    ['p1', { posChart: [10, 0, 0], radiusChart: 1.0 }]
  ]);
  const res = buildProbeFlightSceneOverlays({
    phase: GAME_PHASES.PROBE_PLAY,
    probeState: {
      posM: [1.5e11 + 1.5e8, 0, 0],
      velMS: [0, 0, 13_000 + 29_000],
      freeOrbit: true
    },
    targetBody: planet,
    primaryStar: star,
    starPosM: [0, 0, 0],
    projectedById,
    cam: { focusWorldM: [1.5e11 + 1.5e8, 0, 0], eyeChart: [0, 0, 12], chartScaleM: 1e7, log10SpanM: 8.0 },
    followProbeCamera: true,
    childProbes: [{ id: 'c1', posM: [1.5e11 + 1.5e8 + 50, 0, 0], beamActive: true, targetBodyId: 'p1' }],
    netSnap: {
      presence: {
        self: { peerId: 'self', systemId: 's1', probePosM: [1.5e11 + 1.5e8, 0, 0] },
        other: { peerId: 'p2', systemId: 's1', callsign: 'Wingman', probePosM: [1.5e11 + 1.5e8 + 80, 0, 0], miningBodyId: 'p1' }
      },
      structures: {
        'replica-1': { id: 'replica-1', kind: 'child-probe', systemId: 's1', posM: [1.5e11 + 1.5e8 + 100, 0, 0] },
        tooClose: { id: 'b-near', systemId: 's1', posM: [1.5e11 + 1.5e8 + 2, 0, 0] },
        beaconOk: { id: 'b-far', systemId: 's1', posM: [1.5e11 + 1.5e8 + 60, 0, 0] }
      }
    },
    selfPeerId: 'self',
    sysIdNow: 's1',
    eclipse: { inUmbra: true, inPenumbra: false },
    getBodyByIdFn: (id) => (id === 'p1' ? planet : null)
  });

  assert.deepEqual(res.probeRenderPosChart, [0, 0, 0]);
  assert.equal(res.probeMarker.label, 'VNProbe · 4 m');
  assert.equal(res.childMarkers.length, 1);
  assert.equal(res.peerMarkers.length, 1);
  // 3 boxes child + 3 boxes peer + 2 boxes beaconOk (tooClose and replica-1 skipped) = 8 boxes
  assert.equal(res.partBoxes.length, 8);
  // Orbit ring + apsides + umbra shadow cone + child beam + peer beam all populated
  assert.ok(res.orbitApsides.length === 2);
  assert.ok(res.lineVerts.length > 52 * 14);

  // Shadow segments along Keplerian orbit ring tint shadow-indigo [0.42, 0.60, 1.0]
  const flags = Array.from({ length: 72 }, (_, i) => i < 36);
  const shadowRes = buildProbeFlightSceneOverlays({
    phase: GAME_PHASES.PROBE_PLAY,
    probeState: { posM: [1.5e11 + 1.5e8, 0, 0], velMS: [0, 0, 13_000 + 29_000], freeOrbit: true },
    targetBody: planet,
    primaryStar: star,
    starPosM: [0, 0, 0],
    projectedById,
    cam: { focusWorldM: [1.5e11 + 1.5e8, 0, 0], eyeChart: [0, 0, 12], chartScaleM: 1e7, log10SpanM: 8.0 },
    followProbeCamera: true,
    orbitEclipse: { hasEclipseOnOrbit: true, eclipsedFlags: flags },
    getBodyByIdFn: (id) => (id === 'p1' ? planet : null)
  });
  let shadowVerts = 0;
  let sunlitVerts = 0;
  for (let i = 0; i < shadowRes.lineVerts.length; i += 14) {
    const r = shadowRes.lineVerts[i + 3];
    const g = shadowRes.lineVerts[i + 4];
    const b = shadowRes.lineVerts[i + 5];
    if (Math.abs(r - 0.42) < 1e-4 && Math.abs(g - 0.60) < 1e-4 && Math.abs(b - 1.0) < 1e-4) shadowVerts += 1;
    if (Math.abs(r - 0.22) < 1e-4 && Math.abs(g - 0.96) < 1e-4 && Math.abs(b - 0.72) < 1e-4) sunlitVerts += 1;
  }
  assert.equal(shadowVerts, 36);
  assert.equal(sunlitVerts, 36);
});

test('formatSurfaceStatusLine and formatSurfacePressureLine stay single-line (<= 40 chars)', () => {
  const landed = formatSurfaceStatusLine({ landed: true, altitudeAglM: 0, probeWorldPos: [0, 0, 0] });
  assert.equal(landed, 'LANDED · Alt: 0.0 m · (0, 0) m');
  assert.ok(landed.length <= 40);

  const desc = formatSurfaceStatusLine({ autoLanding: true, altitudeAglM: 12.4, probeWorldPos: [34, 0, 27] });
  assert.equal(desc, 'DESCENDING · Alt: 12.4 m · (34, 27) m');
  assert.ok(desc.length <= 40);

  const dense = formatSurfacePressureLine(
    { pressurePa: 25.76 * 101325 },
    { pressurePa: 25.76 * 101325, rhoSurfaceKgM3: 15.02, scaleHeightM: 14_900 }
  );
  assert.equal(dense, 'P 25.8 atm · ρ 15.0 kg/m³ · H 14.9 km');
  assert.ok(dense.length <= 40, `Expected <= 40 chars, got ${dense.length}: ${dense}`);

  const earth = formatSurfacePressureLine(
    { pressurePa: 101325 },
    { pressurePa: 101325, rhoSurfaceKgM3: 1.225, scaleHeightM: 8_425 }
  );
  assert.equal(earth, 'P 1.00 atm · ρ 1.2 kg/m³ · H 8.4 km');
  assert.ok(earth.length <= 40);

  const wpStatus = formatSurfaceStatusLine({
    customWaypoint: { x: 40, z: 30, label: 'Nav Waypoint' },
    altitudeAglM: 18.2,
    probeWorldPos: [10, 0, -10]
  });
  assert.equal(wpStatus, 'WAYPOINT · Alt: 18.2 m · (10, -10) m');
  assert.ok(wpStatus.length <= 40);

  const wpAct = formatSurfaceActivityLine({
    customWaypoint: { x: 40, z: 30, label: 'Survey Ridge North Alpha' },
    probeWorldPos: [10, 0, -10]
  });
  assert.equal(wpAct.hasWaypoint, true);
  assert.equal(wpAct.color, '#7dd3fc');
  assert.equal(wpAct.text, 'Waypoint: Survey Ridge… · 50 m (~3s)');

  const wpEta = formatSurfaceActivityLine({
    customWaypoint: { x: 72, z: 0, label: 'Crater' },
    probeWorldPos: [0, 0, 0]
  });
  assert.equal(wpEta.text, 'Waypoint: Crater · 72 m (~4s)');
  assert.ok(wpEta.text.length <= 38);

  const wpNear = formatSurfaceActivityLine({
    customWaypoint: { x: 1, z: 0, label: 'Pin' },
    probeWorldPos: [0, 0, 0]
  });
  assert.equal(wpNear.text, 'Waypoint: Pin · 1 m');

  const ocAct = formatSurfaceActivityLine({
    activeOutcrop: { shortLabel: 'Vein Fe-9' }
  });
  assert.equal(ocAct.hasWaypoint, false);
  assert.equal(ocAct.color, '#4ade80');
  assert.equal(ocAct.text, 'Outcrop Bonus: Vein Fe-9 (ACTIVE!)');

  const idleAct = formatSurfaceActivityLine({
    outcrops: [{}, {}, {}],
    deployedBeacons: [{}]
  });
  assert.equal(idleAct.hasWaypoint, false);
  assert.equal(idleAct.color, '');
  assert.equal(idleAct.text, 'Outcrops: 3 nearby · Beacons: 1');

  assert.equal(formatSurfacePressureLine({ pressurePa: 0 }, null), 'P = 0.000 atm · Vacuum');
});

test('formatIsotopeLine returns null when empty and formats top 3 compactly with full title', () => {
  assert.equal(formatIsotopeLine(null), null);
  assert.equal(formatIsotopeLine({ isotopesKg: { 'H-2': 0 } }), null);

  const iso = formatIsotopeLine({
    isotopesKg: { 'U-235': 12.7, 'H-2': 0.458, 'He-3': 0.170, 'Li-6': 0.025 }
  });
  assert.ok(iso);
  assert.equal(iso.text, 'Iso: U-235 12.7 kg · H-2 458 g · He-3 170 g');
  assert.ok(iso.text.length <= 45, `Expected <= 45 chars, got ${iso.text.length}: ${iso.text}`);
  assert.match(iso.title, /^Isotopes: U-235 12\.7 kg .* Li-6 25 g$/);
});
