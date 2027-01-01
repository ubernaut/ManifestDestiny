import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGalaxyColonyArcPoints,
  buildKeplerianOrbitPointsM,
  buildPlanetaryUmbraConeSegmentsM,
  buildTransferArcPoints,
  computeTransferDurationS,
  formatTargetRangeM,
  sampleTransferArcPose
} from '../../src/core/orbitalTrajectories.js';
import { computeSecondaryStarLight } from '../../src/core/multiStarLighting.js';
import { computeInteriorSummary } from '../../src/sim/planetInspectionSim.js';
import { createInMemoryUniverseBus, createPeerComputeUniverse } from '../../src/net/peerComputeUniverse.js';
import { AU_M, G_SI } from '../../src/core/universeConstants.js';

test('buildTransferArcPoints matches exact endpoints and bends around opposite star geometry', () => {
  const start = [AU_M, 0, 0];
  const target = [-AU_M * 1.5, 2e9, 0];
  const pts = buildTransferArcPoints(start, target, [0, 0, 0], { segments: 24 });
  assert.equal(pts.length, 25);
  assert.deepEqual(pts[0], start);
  assert.deepEqual(pts[24], target);
  // Every point must be finite and stay well clear of the origin star
  let minStarDist = Infinity;
  for (const p of pts) {
    assert.ok(p.every((v) => Number.isFinite(v)));
    minStarDist = Math.min(minStarDist, Math.hypot(p[0], p[2]));
  }
  assert.ok(minStarDist > AU_M * 0.85, `Expected arc to clear star, got minStarDist=${minStarDist}`);
});

test('buildGalaxyColonyArcPoints matches endpoints and peaks +Y at midpoint', () => {
  const a = [1, 0, 0];
  const b = [5, 0, 3];
  const pts = buildGalaxyColonyArcPoints(a, b, { segments: 20, liftScale: 0.25 });
  assert.equal(pts.length, 21);
  assert.deepEqual(pts[0], a);
  assert.deepEqual(pts[20], b);
  const mid = pts[10];
  assert.ok(mid[1] > 1.1, `Expected midpoint lift > 1.1, got ${mid[1]}`);
  assert.ok(mid[1] >= pts[5][1] && mid[1] >= pts[15][1]);
  assert.equal(formatTargetRangeM(AU_M * 1.25), '1.25 AU');
  assert.equal(formatTargetRangeM(4.2e7), '42.0 Mm');
  assert.equal(formatTargetRangeM(54_000), '54 km');
});

test('computeInteriorSummary provides monotonic 16-sample hydrostatic P(r) and T(r) profile', () => {
  const intr = computeInteriorSummary({
    radiusKm: 6371,
    massEarth: 1.0,
    tempK: 288,
    coalescedComposition: { feFrac: 0.32, silicateFrac: 0.66, h2oIceFrac: 0.02 }
  });
  assert.equal(intr.radialProfile.length, 16);
  assert.equal(intr.radialProfile[0].pNorm, 1);
  assert.equal(intr.radialProfile[15].pNorm, 0);
  assert.ok(intr.coreTempK >= 288);
  for (let i = 1; i < intr.radialProfile.length; i += 1) {
    assert.ok(intr.radialProfile[i].pNorm <= intr.radialProfile[i - 1].pNorm);
    assert.ok(intr.radialProfile[i].tK <= intr.radialProfile[i - 1].tK);
  }
});

test('chooseMostPopulatedSpiralGalaxy excludeSelf ignores local peer presence', async () => {
  const bus = createInMemoryUniverseBus();
  const galaxies = [
    { id: 'gal-a', name: 'A', isSpiral: true, haloMassSolar: 1.0e12 },
    { id: 'gal-b', name: 'B', isSpiral: true, haloMassSolar: 2.0e12 }
  ];
  const peerA = createPeerComputeUniverse({ peerId: 'peer-a', testBus: bus, enableNodeKernel: false, enableBroadcastChannel: false });
  await peerA.start();
  peerA.publishPresence({ galaxyId: 'gal-a', phase: 'GALAXY_SELECT' });

  const withSelf = peerA.chooseMostPopulatedSpiralGalaxy(galaxies, { excludeSelf: false });
  assert.equal(withSelf.galaxy.id, 'gal-a');
  assert.equal(withSelf.playerCount, 1);

  const withoutSelf = peerA.chooseMostPopulatedSpiralGalaxy(galaxies, { excludeSelf: true });
  assert.equal(withoutSelf.galaxy.id, 'gal-b');
  assert.equal(withoutSelf.playerCount, 0);

  await peerA.stop();
});

test('buildKeplerianOrbitPointsM traces exact closed circular and elliptical orbits and rejects escape', () => {
  const auM = 1.495978707e11;
  const earth = { id: 'earth', massKg: 5.972e24, radiusM: 6_371_000, posM: [auM, 0, 0], velMS: [0, 0, 29_780] };
  const rCirc = earth.radiusM * 1.5;
  const vCirc = Math.sqrt((G_SI * earth.massKg) / rCirc);
  const circProbe = { posM: [auM + rCirc, 0, 0], velMS: [0, vCirc, 29_780] };
  const circ = buildKeplerianOrbitPointsM(circProbe, earth, { segments: 64 });
  assert.ok(circ);
  assert.equal(circ.pointsM.length, 65);
  assert.deepEqual(circ.pointsM[0], circ.pointsM[64]);
  assert.ok(circ.eccentricity < 1e-10, `expected e=0, got ${circ.eccentricity}`);
  assert.ok(Math.hypot(circ.pointsM[0][0] - circProbe.posM[0], circ.pointsM[0][1] - circProbe.posM[1], circ.pointsM[0][2] - circProbe.posM[2]) < 1.0);
  for (const pt of circ.pointsM) {
    const d = Math.hypot(pt[0] - earth.posM[0], pt[1] - earth.posM[1], pt[2] - earth.posM[2]);
    assert.ok(Math.abs(d - rCirc) < 1.0, `expected constant circular radius ${rCirc}, got ${d}`);
  }

  const rPe = 6_771_000;
  const ellProbe = { posM: [auM + rPe, 0, 0], velMS: [0, 9_000, 29_780] };
  const ell = buildKeplerianOrbitPointsM(ellProbe, earth, { segments: 64 });
  assert.ok(ell);
  assert.ok(ell.eccentricity > 0.2);
  const dPe = Math.hypot(ell.periapsisPosM[0] - earth.posM[0], ell.periapsisPosM[1] - earth.posM[1], ell.periapsisPosM[2] - earth.posM[2]);
  const dAp = Math.hypot(ell.apoapsisPosM[0] - earth.posM[0], ell.apoapsisPosM[1] - earth.posM[1], ell.apoapsisPosM[2] - earth.posM[2]);
  assert.ok(Math.abs(dPe - rPe) < 1.0);
  assert.ok(dAp > 10_000_000);

  assert.equal(buildKeplerianOrbitPointsM({ posM: [auM + rPe, 0, 0], velMS: [0, 12_000, 29_780] }, earth), null);
  assert.equal(buildKeplerianOrbitPointsM({ posM: [auM + rPe, 0, 0], velMS: [0, 0, 29_780] }, earth), null);
});

test('sampleTransferArcPose and computeTransferDurationS behave smoothly and avoid central star', () => {
  const start = [AU_M, 0, 0];
  const dest = [-AU_M * 1.4, 0, 0];
  const p0 = sampleTransferArcPose(start, dest, [0, 0, 0], 0);
  const pMid = sampleTransferArcPose(start, dest, [0, 0, 0], 0.5);
  const p1 = sampleTransferArcPose(start, dest, [0, 0, 0], 1);

  assert.deepEqual([...p0.posM], start);
  assert.deepEqual([...p1.posM], dest);
  assert.equal(p0.speedWeight, 0);
  assert.equal(p1.speedWeight, 0);
  assert.ok(pMid.speedWeight > 1.8);
  assert.ok(Math.abs(Math.hypot(...pMid.tangent) - 1.0) < 1e-6);
  assert.ok(Math.hypot(pMid.posM[0], pMid.posM[2]) > AU_M * 0.85, 'Midpoint must clear host star');

  const dNear = computeTransferDurationS(1e7, 40);
  const dFar = computeTransferDurationS(3e11, 40);
  const dFast = computeTransferDurationS(3e11, 160);
  assert.ok(dNear >= 1.8 && dNear <= 5.2);
  assert.ok(dFar >= 1.8 && dFar <= 5.2);
  assert.ok(dFar > dNear, 'Farther transfers must take longer');
  assert.ok(dFast < dFar, 'Higher probe acceleration must shorten transfer duration');
});

test('orbitalTrajectories and multiStarLighting guard non-finite distances, state vectors, and maxLengthM', () => {
  assert.equal(formatTargetRangeM(Infinity), '0 m');
  assert.equal(formatTargetRangeM(NaN), '0 m');
  assert.equal(formatTargetRangeM(-500), '0 m');

  const body = { isStar: false, massKg: 5.97e24, radiusM: 6.37e6, posM: [AU_M, 0, 0], velMS: [0, 0, 0] };
  assert.equal(buildKeplerianOrbitPointsM({ posM: [AU_M + NaN, 0, 0], velMS: [0, 0, 7500] }, body), null);
  assert.equal(buildKeplerianOrbitPointsM({ posM: [AU_M + 7e6, 0, 0], velMS: [0, 0, Infinity] }, body), null);

  const star = { isStar: true, radiusM: 6.96e8, posM: [0, 0, 0] };
  assert.equal(buildPlanetaryUmbraConeSegmentsM(body, star, { maxLengthM: 0 }), null);
  const cone = buildPlanetaryUmbraConeSegmentsM(body, star, { maxLengthM: NaN });
  assert.ok(cone);
  assert.ok(Math.abs(cone.visLengthM - body.radiusM * 10) < 1e-3);
  assert.ok(cone.segmentsM.every(([a, b]) => a.every(Number.isFinite) && b.every(Number.isFinite)));
});

test('multiStarLighting ignores non-finite coordinates and null primary stars', () => {
  const light = computeSecondaryStarLight(
    [Infinity, NaN, 0],
    [null, { posM: [AU_M, 0, 0], luminositySolar: NaN, effectiveTempK: -50 }]
  );
  assert.ok(light.lightDir2.every(Number.isFinite));
  assert.ok(Number.isFinite(light.intensity));
  assert.ok(light.color.every(Number.isFinite));
});
