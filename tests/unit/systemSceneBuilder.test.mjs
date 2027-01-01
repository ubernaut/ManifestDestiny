import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSystemBodyScenePrimitives } from '../../src/render/systemSceneBuilder.js';
import { advanceCircularOrbitBodyState, isSolidLandableBody, reconcileBodyPhysicalTaxonomy } from '../../src/sim/solarSystemSim.js';
import { formatBodyClassLabel, formatHabitableZoneRange } from '../../src/ui/hudController.js';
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

test('reconcileBodyPhysicalTaxonomy upgrades mislabeled oversized giants while preserving genuine dwarfs', () => {
  const giantFix = reconcileBodyPhysicalTaxonomy({
    name: 'Centauri-392 c (Cryo Dwarf)',
    planetClass: 'icy-dwarf',
    radiusKm: 55_000,
    massSolar: (110 * M_EARTH_KG) / M_SUN_KG,
    tempK: 165,
    kind: 3,
    atm: 0.05,
    coalescedComposition: { gasEnvelopeFrac: 0.42 }
  });
  assert.equal(giantFix.name, 'Centauri-392 c (Gas Giant)');
  assert.equal(giantFix.planetClass, 'gas-giant');
  assert.equal(giantFix.kind, 2);
  assert.ok(giantFix.atm >= 0.45);
  assert.ok(giantFix.color0[0] > 0.7 && giantFix.color0[2] < 0.7);

  const iceFix = reconcileBodyPhysicalTaxonomy({
    name: 'Outer-1 (Cryo Dwarf)',
    planetClass: 'icy-dwarf',
    radiusKm: 22_000,
    massSolar: (14 * M_EARTH_KG) / M_SUN_KG,
    tempK: 95,
    kind: 3,
    atm: 0.05
  });
  assert.equal(iceFix.name, 'Outer-1 (Ice Giant)');
  assert.equal(iceFix.planetClass, 'ice-giant');
  assert.equal(iceFix.kind, 2);

  const subFix = reconcileBodyPhysicalTaxonomy({
    name: 'Outer-2 (Cryo Dwarf)',
    planetClass: 'icy-dwarf',
    radiusKm: 17_500,
    massSolar: (7 * M_EARTH_KG) / M_SUN_KG,
    tempK: 140,
    kind: 3,
    atm: 0.05
  });
  assert.equal(subFix.name, 'Outer-2 (Sub-Neptune)');
  assert.equal(subFix.planetClass, 'sub-neptune');
  assert.equal(subFix.kind, 2);

  const realDwarf = { name: 'Pluto-1 (Cryo Dwarf)', planetClass: 'icy-dwarf', radiusKm: 2_400, massSolar: 0.002 * (M_EARTH_KG / M_SUN_KG), tempK: 48, kind: 3 };
  assert.equal(reconcileBodyPhysicalTaxonomy(realDwarf), realDwarf);

  const star = { name: 'Sol', isStar: true, radiusKm: 696_340, planetClass: 'star' };
  const minor = { name: 'Belt 1', isMinorBody: true, radiusKm: 50, planetClass: 'iron-asteroid' };
  assert.equal(reconcileBodyPhysicalTaxonomy(star), star);
  assert.equal(reconcileBodyPhysicalTaxonomy(minor), minor);

  // Also verify systemSceneBuilder emits kind === 2 for sub-neptune / ice-giant / oversized worlds
  const giantParity = buildSystemBodyScenePrimitives({
    bodies: [
      { id: 's', isStar: true, radiusM: 6.96e8, posM: [0, 0, 0] },
      { id: 'sn', isStar: false, planetClass: 'sub-neptune', radiusM: 1.75e7, posM: [AU_M, 0, 0] },
      { id: 'ig', isStar: false, planetClass: 'ice-giant', radiusM: 2.2e7, posM: [AU_M + 8e7, 0, 0] },
      { id: 'ov', isStar: false, planetClass: 'icy-dwarf', radiusM: 1.8e7, posM: [AU_M - 8e7, 0, 0] }
    ],
    cam: { focusWorldM: [AU_M, 0, 0], eyeChart: [0, 0, 300], chartScaleM: 1e6, fovYRad: 0.9 },
    viewportHeight: 720,
    starPosM: [0, 0, 0],
    auToChart: AU_M / 1e6
  });
  assert.equal(giantParity.spheres.filter((s) => s.kind === 2).length, 3);
});

test('isSolidLandableBody excludes stars, giants >= 16,000 km, and sub-16,000 km envelope worlds', () => {
  assert.equal(isSolidLandableBody(null), false);
  assert.equal(isSolidLandableBody({ isStar: true, radiusM: 6.96e8 }), false);
  assert.equal(isSolidLandableBody({ planetClass: 'gas-giant', radiusKm: 55_000 }), false);
  assert.equal(isSolidLandableBody({ planetClass: 'rocky-arid', radiusKm: 16_500 }), false);
  assert.equal(isSolidLandableBody({ planetClass: 'sub-neptune', radiusKm: 13_500 }), false);
  assert.equal(isSolidLandableBody({ planetClass: 'hycean', radiusKm: 12_800 }), false);
  assert.equal(isSolidLandableBody({ planetClass: 'ice-giant', radiusKm: 15_000 }), false);

  for (const cls of ['terrestrial', 'super-earth', 'ocean-world', 'greenhouse', 'volcanic-moon', 'icy-dwarf', 'carbon-asteroid', 'metallic-asteroid']) {
    assert.equal(isSolidLandableBody({ planetClass: cls, radiusKm: 6_371 }), true, `Expected ${cls} to be landable`);
  }
});

test('buildSystemBodyScenePrimitives emits dashed emerald HZ rings in overview only and HUD label helpers avoid star=world', () => {
  const bodies = [
    { id: 'star-a', name: 'Norma-347', isStar: true, radiusM: 6.96e8, luminositySolar: 1.0, effectiveTempK: 5778, posM: [0, 0, 0], aAu: 0 },
    { id: 'planet-b', name: 'Norma-347 b', isStar: false, planetClass: 'earth-like', radiusM: 6.37e6, posM: [AU_M, 0, 0], aAu: 1.0 }
  ];
  const hasEmeraldHzVert = (verts) => {
    for (let i = 0; i < verts.length; i += 7) {
      const r = verts[i + 3];
      const g = verts[i + 4];
      if (g > 0.85 && r < 0.25) return true;
    }
    return false;
  };

  const overview = buildSystemBodyScenePrimitives({
    bodies,
    cam: { focusWorldM: [0, 0, 0], eyeChart: [0, 30, 45], chartScaleM: 1e10, fovYRad: 0.9 },
    viewportHeight: 720,
    starPosM: [0, 0, 0],
    auToChart: AU_M / 1e10,
    phase: 'SYSTEM_PREVIEW',
    planetFocusMode: false
  });
  assert.ok(overview.habitableZone);
  assert.equal(hasEmeraldHzVert(overview.orbitLineVerts), true, 'Expected dashed emerald HZ rings in SYSTEM_PREVIEW overview');

  const focused = buildSystemBodyScenePrimitives({
    bodies,
    cam: { focusWorldM: [AU_M, 0, 0], eyeChart: [0, 30, 45], chartScaleM: 1e10, fovYRad: 0.9 },
    viewportHeight: 720,
    starPosM: [0, 0, 0],
    auToChart: AU_M / 1e10,
    phase: 'SYSTEM_PREVIEW',
    planetFocusMode: true
  });
  assert.equal(hasEmeraldHzVert(focused.orbitLineVerts), false, 'Expected HZ rings omitted when planetFocusMode === true');

  assert.equal(formatBodyClassLabel({ isStar: true, kind: 0, effectiveTempK: 3022 }), 'host star');
  assert.equal(formatBodyClassLabel({ isStar: true, spectralClass: 'M4V' }), 'M4V star');
  assert.equal(formatBodyClassLabel({ isStar: false, planetClass: 'super-earth' }), 'super-earth');
  assert.equal(formatBodyClassLabel({ isStar: false }), 'world');
  assert.equal(formatHabitableZoneRange(null), '—');
  assert.equal(formatHabitableZoneRange({ innerAu: 0.0724, outerAu: 0.1412 }), '0.072–0.14 AU');
  assert.equal(formatHabitableZoneRange({ innerAu: 0.952, outerAu: 1.676 }), '0.95–1.68 AU');
});

test('buildSystemBodyScenePrimitives draws golden companion-star ring and parent-centered moon ring without phantom host-star rings', () => {
  const starPos = [0, 0, 0];
  const compPos = [0.3 * AU_M, 0, 0];
  const giantPos = [4.0 * AU_M, 0, 0];
  const moonPos = [4.002 * AU_M, 0, 0];
  const bodies = [
    { id: 'star-a', name: 'Alpha', isStar: true, parent: -1, radiusM: 6.96e8, posM: starPos, aAu: 0 },
    { id: 'star-b', name: 'Beta', isStar: true, parent: 0, radiusM: 4.0e8, posM: compPos, aAu: 0.3 },
    { id: 'giant-c', name: 'Jupiteria', isStar: false, parent: -2, planetClass: 'gas-giant', radiusM: 5.8e7, posM: giantPos, aAu: 4.0 },
    { id: 'moon-c1', name: 'Europa-1', isStar: false, parent: 2, planetClass: 'icy-moon', radiusM: 2.0e6, posM: moonPos, aAu: 0.002 }
  ];

  // System overview (chartScaleM = 1e10): golden companion ring present; moon ring NOT drawn around star center
  const overview = buildSystemBodyScenePrimitives({
    bodies,
    cam: { focusWorldM: [0, 0, 0], eyeChart: [0, 50, 90], chartScaleM: 1e10, fovYRad: 0.9 },
    viewportHeight: 720,
    starPosM: starPos,
    auToChart: AU_M / 1e10,
    phase: 'SYSTEM_PREVIEW'
  });
  let goldenVerts = 0;
  let moonVertsOverview = 0;
  for (let i = 0; i < overview.orbitLineVerts.length; i += 7) {
    const r = overview.orbitLineVerts[i + 3];
    const g = overview.orbitLineVerts[i + 4];
    const b = overview.orbitLineVerts[i + 5];
    if (r > 0.95 && g > 0.70 && b < 0.60) goldenVerts += 1;
    if (r > 0.50 && r < 0.60 && g > 0.60 && g < 0.72 && b > 0.90) moonVertsOverview += 1;
  }
  assert.ok(goldenVerts > 0, 'Expected golden-amber companion star orbit ring in system overview');
  assert.equal(moonVertsOverview, 0, 'Expected no phantom moon orbit ring around host star in system overview');

  // Planet-moon close-up (chartScaleM = 1e7, focused on giant-c): moon ring centered on giant-c ([0,0,0]) at r = 0.002 AU * auToChart ≈ 29.92 chart units
  const auToChartClose = AU_M / 1e7;
  const close = buildSystemBodyScenePrimitives({
    bodies,
    cam: { focusWorldM: giantPos, eyeChart: [0, 30, 55], chartScaleM: 1e7, fovYRad: 0.9 },
    viewportHeight: 720,
    starPosM: starPos,
    auToChart: auToChartClose,
    phase: 'SYSTEM_PREVIEW',
    planetFocusMode: true
  });
  const expectedMoonR = 0.002 * auToChartClose;
  let moonVertsClose = 0;
  for (let i = 0; i < close.orbitLineVerts.length; i += 7) {
    const x = close.orbitLineVerts[i];
    const z = close.orbitLineVerts[i + 2];
    const r = close.orbitLineVerts[i + 3];
    const g = close.orbitLineVerts[i + 4];
    const b = close.orbitLineVerts[i + 5];
    if (r > 0.50 && r < 0.60 && g > 0.60 && g < 0.72 && b > 0.90) {
      moonVertsClose += 1;
      assert.ok(Math.abs(Math.hypot(x, z) - expectedMoonR) < 0.1, `Expected moon ring radius ~${expectedMoonR}, got ${Math.hypot(x, z)}`);
    }
  }
  assert.equal(moonVertsClose, 96 * 2, 'Expected 96-segment moon orbit ring centered on parent giant');
});

test('advanceCircularOrbitBodyState rotates position and velocity together conserving r, speed, and orthogonality', () => {
  const auYrToMS = AU_M / (365.25 * 86400);
  const v0 = 2 * Math.PI;
  const body = {
    posAu: [1.0, 0.04, 0.0],
    velAuPerYr: [0.0, 0.0, v0],
    posM: [AU_M, 0.04 * AU_M, 0.0],
    velMS: [0.0, 0.0, v0 * auYrToMS]
  };
  assert.equal(advanceCircularOrbitBodyState(body, 1.0, 0.25), true);
  assert.ok(Math.abs(body.posAu[0]) < 1e-12 && Math.abs(body.posAu[2] - 1.0) < 1e-12);
  assert.ok(Math.abs(body.velAuPerYr[0] + v0) < 1e-12 && Math.abs(body.velAuPerYr[2]) < 1e-12);
  assert.ok(Math.abs(body.posAu[0] * body.velAuPerYr[0] + body.posAu[2] * body.velAuPerYr[2]) < 1e-12);
  assert.ok(Math.abs(body.velMS[0] - body.velAuPerYr[0] * auYrToMS) < 1e-6);

  assert.equal(advanceCircularOrbitBodyState(body, 1.0, 0.5), true);
  assert.ok(Math.abs(body.posAu[0]) < 1e-12 && Math.abs(body.posAu[2] + 1.0) < 1e-12);
  assert.ok(Math.abs(body.velAuPerYr[0] - v0) < 1e-12 && Math.abs(body.velAuPerYr[2]) < 1e-12);
  assert.ok(Math.abs(Math.hypot(body.posAu[0], body.posAu[2]) - 1.0) < 1e-12);
  assert.ok(Math.abs(Math.hypot(body.velAuPerYr[0], body.velAuPerYr[2]) - v0) < 1e-12);
  assert.equal(advanceCircularOrbitBodyState(body, 1.0, 0), false);
});
