import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGalaxyColonyArcPoints,
  buildTransferArcPoints,
  formatTargetRangeM
} from '../../src/core/orbitalTrajectories.js';
import { computeInteriorSummary } from '../../src/sim/planetInspectionSim.js';
import { createInMemoryUniverseBus, createPeerComputeUniverse } from '../../src/net/peerComputeUniverse.js';
import { AU_M } from '../../src/core/universeConstants.js';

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
