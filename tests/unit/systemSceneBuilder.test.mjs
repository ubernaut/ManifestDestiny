import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSystemBodyScenePrimitives } from '../../src/render/systemSceneBuilder.js';
import { AU_M, M_EARTH_KG, M_SUN_KG } from '../../src/core/universeConstants.js';

test('buildSystemBodyScenePrimitives builds binary lighting, rings, SPH index, asteroid kind=3, and focus pins', () => {
  const bodies = [
    { id: 'star-a', name: 'Alpha', isStar: true, radiusM: 6.96e8, massKg: M_SUN_KG, effectiveTempK: 5778, posM: [0, 0, 0], aAu: 0 },
    { id: 'star-b', name: 'Beta', isStar: true, radiusM: 4.5e8, massKg: 0.6 * M_SUN_KG, effectiveTempK: 4200, posM: [0.3 * AU_M, 0, 0], aAu: 0.3 },
    { id: 'rocky-1', name: 'Terra', isStar: false, planetClass: 'earth-like', radiusM: 6.37e6, massKg: M_EARTH_KG, posM: [AU_M, 0, 0], aAu: 1.0, atm: 0.3 },
    { id: 'giant-1', name: 'Saturnia', isStar: false, planetClass: 'gas-giant', ringed: true, ringOuterKm: 140_000, radiusM: 5.8e7, massKg: 95 * M_EARTH_KG, posM: [2.2 * AU_M, 0, 0], aAu: 2.2 },
    { id: 'ast-1', name: 'Belt 1', isStar: false, isMinorBody: true, isCluster: true, planetClass: 'iron-asteroid', radiusM: 50_000, massKg: 2e18, posM: [1.5 * AU_M, 0, 0], aAu: 1.5 }
  ];

  // Camera close to rocky-1 along +X so front hemisphere faces +X (lat=0, lon=0 -> normal=[1,0,0])
  const cam = {
    focusWorldM: [AU_M, 0, 0],
    eyeChart: [20.0, 0, 0],
    chartScaleM: 1e6,
    fovYRad: 0.9
  };

  const res = buildSystemBodyScenePrimitives({
    bodies,
    cam,
    viewportHeight: 720,
    starPosM: [0, 0, 0],
    auToChart: AU_M / 1e6,
    cool: 1.0,
    selId: 'rocky-1',
    phase: 'SYSTEM_PREVIEW',
    planetFocusMode: true,
    activeSphMap: { bodyId: 'rocky-1', hasOcean: true },
    inspectionState: {
      bodyId: 'rocky-1',
      geology: {
        volcanoes: [{ name: 'Mons E-1', latDeg: 0, lonDeg: 0 }],
        landingSites: [{ id: 'site-a', name: 'Plain E-1', latDeg: 5, lonDeg: 10 }]
      }
    },
    selectedLandingSiteId: 'site-a',
    sphXrayMode: false
  });

  assert.equal(res.projectedBodies.length, 5);
  assert.ok(res.projectedById.get('rocky-1'));
  assert.ok(res.sphBodyInstanceIdx >= 0 && res.sphBodyInstanceIdx < res.spheres.length);
  assert.equal(res.spheres[res.sphBodyInstanceIdx].kind, 1);
  assert.equal(res.spheres[res.sphBodyInstanceIdx].hasOcean, true);
  assert.ok(res.spheres[res.sphBodyInstanceIdx].light2Intensity > 0, 'Binary companion must contribute secondary star light');

  // Verify heliocentric orbit ellipse rings appear at system overview scale (orbitR inside [0.15, 260])
  const sysRes = buildSystemBodyScenePrimitives({
    bodies,
    cam: { focusWorldM: [0, 0, 0], eyeChart: [0, 30, 45], chartScaleM: 1e10, fovYRad: 0.9 },
    viewportHeight: 720,
    starPosM: [0, 0, 0],
    auToChart: AU_M / 1e10,
    selId: 'rocky-1',
    phase: 'SYSTEM_PREVIEW'
  });
  assert.ok(sysRes.orbitLineVerts.length > 0);

  const starSph = res.spheres.find((s) => s.kind === 0);
  assert.ok(starSph);

  const pinKinds = res.surfacePins.map((p) => p.kind).sort();
  assert.deepEqual(pinKinds, ['landing', 'volcano']);
  assert.equal(res.sphXrayBodyRecord, null);

  // Verify ringed gas giant (kind === 2) and planetRadiusRatio when framed close enough (>0.35 px)
  const giantRes = buildSystemBodyScenePrimitives({
    bodies: [bodies[0], bodies[3]],
    cam: { focusWorldM: [2.2 * AU_M, 0, 0], eyeChart: [0, 0, 300], chartScaleM: 1e6, fovYRad: 0.9 },
    viewportHeight: 720,
    starPosM: [0, 0, 0],
    auToChart: AU_M / 1e6
  });
  const giantSph = giantRes.spheres.find((s) => s.kind === 2);
  assert.ok(giantSph);
  assert.equal(giantRes.rings.length, 1);
  assert.ok(giantRes.rings[0].planetRadiusRatio > 0.2 && giantRes.rings[0].planetRadiusRatio < 0.8);

  // Verify X-ray mode suppresses solid sphere for the active SPH body and exposes sphXrayBodyRecord
  const xrayRes = buildSystemBodyScenePrimitives({
    bodies,
    cam,
    viewportHeight: 720,
    starPosM: [0, 0, 0],
    auToChart: AU_M / 1e6,
    selId: 'rocky-1',
    phase: 'SYSTEM_PREVIEW',
    planetFocusMode: true,
    activeSphMap: { bodyId: 'rocky-1', hasOcean: true },
    inspectionState: { bodyId: 'rocky-1' },
    sphXrayMode: true
  });
  assert.ok(xrayRes.sphXrayBodyRecord && xrayRes.sphXrayBodyRecord.body.id === 'rocky-1');
  assert.equal(xrayRes.sphBodyInstanceIdx, -1);

  // Verify asteroid kind === 3 when zoomed close to asteroid cluster
  const astRes = buildSystemBodyScenePrimitives({
    bodies: [bodies[0], bodies[4]],
    cam: { focusWorldM: [1.5 * AU_M, 0, 0], eyeChart: [0.3, 0, 0], chartScaleM: 1e6, fovYRad: 0.9 },
    viewportHeight: 720,
    starPosM: [0, 0, 0],
    auToChart: AU_M / 1e6
  });
  assert.ok(astRes.spheres.some((s) => s.kind === 3));
});
