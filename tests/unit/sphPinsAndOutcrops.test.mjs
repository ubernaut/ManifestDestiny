import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeSphGeologySnapshot,
  applySiteMineralEnrichment,
  isCryoWorldEffective,
  latLonDegToUnitNormal
} from '../../src/sim/planetaryGeologyEngine.js';
import {
  buildCoreAssayRecord,
  computeOutcropAutopilotStep,
  computeSurfaceAtmoFlightFactors,
  computeSurfaceGravityMS2,
  computeSurfaceSkyBodies,
  computeSurfaceTransitionVeil,
  computeSurfaceVerticalStep,
  evaluateCurvedSurfaceHeight,
  generateSurfaceOutcrops,
  raycastTerrainHeight,
  resolveSurfaceBiomeLabel
} from '../../src/sim/planetSurfaceSim.js';
import { buildSphereMesh } from '../../src/render/unified40OomRenderer.js';

test('latLonDegToUnitNormal matches SPHERE_WGSL equirectangular axes and unit length', () => {
  const eq = latLonDegToUnitNormal(0, 0);
  assert.ok(Math.abs(eq[0] - 1) < 1e-6 && Math.abs(eq[1]) < 1e-6 && Math.abs(eq[2]) < 1e-6);
  const np = latLonDegToUnitNormal(90, 0);
  assert.ok(Math.abs(np[0]) < 1e-6 && Math.abs(np[1] - 1) < 1e-6 && Math.abs(np[2]) < 1e-6);
  const east = latLonDegToUnitNormal(0, 90);
  assert.ok(Math.abs(east[0]) < 1e-6 && Math.abs(east[1]) < 1e-6 && Math.abs(east[2] - 1) < 1e-6);
  const arb = latLonDegToUnitNormal(-34.5, 142.2);
  assert.ok(Math.abs(Math.hypot(arb[0], arb[1], arb[2]) - 1) < 1e-6);
});

test('generateSurfaceOutcrops creates 3 deterministic terrain-anchored mineral veins adapted to mineralogy', () => {
  const evalH = (x, z) => 2.5 + Math.sin(x * 0.05) + Math.cos(z * 0.05);
  const sil = generateSurfaceOutcrops({ id: 's1' }, { minerals: [{ id: 'olivine' }] }, evalH, 42);
  const sil2 = generateSurfaceOutcrops({ id: 's1' }, { minerals: [{ id: 'olivine' }] }, evalH, 42);
  assert.equal(sil.length, 3);
  assert.deepEqual(sil, sil2);
  for (const oc of sil) {
    const d = Math.hypot(oc.x, oc.z);
    assert.ok(d >= 30 && d <= 105, `Expected outcrop range 30..105m, got ${d}`);
    assert.ok(Math.abs(oc.y - evalH(oc.x, oc.z)) < 1e-6);
    assert.ok(Object.keys(oc.enrichmentMultipliers).length >= 2);
  }

  const cryo = generateSurfaceOutcrops({ id: 'c1' }, { minerals: [{ id: 'water-ice' }] }, evalH, 42);
  assert.equal(cryo[0].id, 'outcrop-clathrate');

  const carb = generateSurfaceOutcrops({ id: 'b1' }, { minerals: [{ id: 'moissanite' }] }, evalH, 42);
  assert.equal(carb[0].id, 'outcrop-sic');

  const base = { elements: { Fe: 0.35, Ti: 0.1, Si: 0.35, O: 0.2 } };
  const siteBoost = applySiteMineralEnrichment(base, { enrichmentMultipliers: { Ti: 1.8 } });
  const outcropBoost = applySiteMineralEnrichment(siteBoost, { enrichmentMultipliers: sil[0].enrichmentMultipliers });
  assert.ok(outcropBoost.elements.Ti > siteBoost.elements.Ti);
  const sum = Object.values(outcropBoost.elements).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(sum - 1.0) < 1e-6);
});

test('isCryoWorldEffective prevents cold volcanic/rocky moons from receiving cryo labels', () => {
  assert.equal(isCryoWorldEffective({ tempK: 178 }, { planetClass: 'volcanic-moon', tempK: 178 }), false);
  assert.equal(isCryoWorldEffective({ isCryoWorld: true, tempK: 178 }, { planetClass: 'rocky-moon', tempK: 178 }), false);
  assert.equal(isCryoWorldEffective({ tempK: 110 }, { planetClass: 'icy-moon', tempK: 110 }), true);
  assert.equal(isCryoWorldEffective({ isCryoWorld: true, tempK: 140 }, { planetClass: 'cryo-world', tempK: 140 }), true);

  const volc = analyzeSphGeologySnapshot({
    genesisParams: { tempK: 178, radiogenicHeat: 0.8, tectonicMobility: 0.72 },
    bodySpec: { planetClass: 'volcanic-moon', tempK: 178 }
  });
  assert.ok(volc.volcanoes.every((v) => !v.name.startsWith('Geyser') && v.name.startsWith('Mons')));
  assert.ok(volc.landingSites.every((s) => !s.biome.toLowerCase().includes('cryo') && !s.biome.toLowerCase().includes('water-ice')));
  assert.ok(volc.landingSites.some((s) => s.biome === 'Volcanic Rift Caldera'));
});

test('computeOutcropAutopilotStep steers with unit horizontal cruise and lands within 5.5m', () => {
  const far = computeOutcropAutopilotStep([0, 0], [30, 40], 0);
  assert.equal(far.arrived, false);
  assert.ok(Math.abs(far.strafe - 0.6) < 1e-6);
  assert.ok(Math.abs(far.throttle - 0.8) < 1e-6);
  assert.equal(far.targetAltM, 4.5);

  const near = computeOutcropAutopilotStep([10, 10], [13, 14], 4.5);
  assert.equal(near.arrived, true);
  assert.equal(near.strafe, 0);
  assert.equal(near.throttle, 0);
  assert.equal(near.targetAltM, 0);
});

test('buildSphereMesh uses strictly outward-facing CCW triangle winding', () => {
  const { vertices, indices } = buildSphereMesh(12, 18);
  assert.ok(indices.length > 0 && indices.length % 3 === 0);
  let checked = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const i0 = indices[i] * 3;
    const i1 = indices[i + 1] * 3;
    const i2 = indices[i + 2] * 3;
    const v0 = [vertices[i0], vertices[i0 + 1], vertices[i0 + 2]];
    const v1 = [vertices[i1], vertices[i1 + 1], vertices[i1 + 2]];
    const v2 = [vertices[i2], vertices[i2 + 1], vertices[i2 + 2]];
    const e1 = [v1[0] - v0[0], v1[1] - v0[1], v1[2] - v0[2]];
    const e2 = [v2[0] - v0[0], v2[1] - v0[1], v2[2] - v0[2]];
    const nx = e1[1] * e2[2] - e1[2] * e2[1];
    const ny = e1[2] * e2[0] - e1[0] * e2[2];
    const nz = e1[0] * e2[1] - e1[1] * e2[0];
    const nLen = Math.hypot(nx, ny, nz);
    if (nLen < 1e-8) continue; // skip degenerate pole triangles
    const cx = (v0[0] + v1[0] + v2[0]) / 3;
    const cy = (v0[1] + v1[1] + v2[1]) / 3;
    const cz = (v0[2] + v1[2] + v2[2]) / 3;
    const dot = nx * cx + ny * cy + nz * cz;
    assert.ok(dot > 0, `Triangle ${i / 3} has inward normal (dot=${dot})`);
    checked += 1;
  }
  assert.ok(checked > 100);
});

test('computeSurfaceTransitionVeil fades smoothly from 0 -> peak -> 0 for atmospheric & vacuum modes', () => {
  const e0 = computeSurfaceTransitionVeil(0, { pressurePa: 101325, mode: 'entry' });
  const eMid = computeSurfaceTransitionVeil(0.5, { pressurePa: 101325, mode: 'entry' });
  const e1 = computeSurfaceTransitionVeil(1, { pressurePa: 101325, mode: 'entry' });
  assert.ok(Math.abs(e0.alpha) < 1e-6);
  assert.ok(Math.abs(e1.alpha) < 1e-6);
  assert.ok(Math.abs(eMid.alpha - 0.68) < 1e-6);
  assert.match(eMid.label, /ATMOSPHERIC ENTRY/);
  assert.ok(eMid.colorRgb[0] > eMid.colorRgb[2]); // warm plasma

  const vMid = computeSurfaceTransitionVeil(0.5, { pressurePa: 0, mode: 'launch' });
  assert.match(vMid.label, /POWERED ORBITAL ASCENT/);
  assert.ok(vMid.colorRgb[2] > vMid.colorRgb[0]); // cool cyan retro-burn

  const hotEntry = computeSurfaceTransitionVeil(0.5, {
    pressurePa: 6.19e6,
    mode: 'entry',
    peakHeatFluxWM2: 42.5e6,
    regime: 'Super-Greenhouse Shield'
  });
  assert.equal(hotEntry.label, 'SUPER-GREENHOUSE SHIELD · 42.5 MW/m²');

  const thinEntry = computeSurfaceTransitionVeil(0.5, {
    pressurePa: 6_000,
    mode: 'entry',
    peakHeatFluxWM2: 320_000,
    regime: 'Thin Aerobraking'
  });
  assert.equal(thinEntry.label, 'THIN AEROBRAKING · 320 kW/m²');
});

test('raycastTerrainHeight hits curved heightfields precisely and returns null for upward sky rays', () => {
  const flat = () => 2.0;
  const hitFlat = raycastTerrainHeight([0, 12, 0], [1, -1, 0], flat);
  assert.ok(hitFlat !== null);
  assert.ok(Math.abs(hitFlat.y - 2.0) < 1e-4);
  assert.ok(Math.abs(hitFlat.x - 10.0) < 0.25);

  const hill = (x, z) => 2.0 + Math.sin(x * 0.08) * 1.5 + Math.cos(z * 0.08) * 1.5;
  const hitHill = raycastTerrainHeight([0, 16, 0], [0.6, -0.5, 0.4], hill);
  assert.ok(hitHill !== null);
  assert.ok(Math.abs(hitHill.y - hill(hitHill.x, hitHill.z)) < 1e-4);

  const miss = raycastTerrainHeight([0, 12, 0], [0, 1, 0], flat);
  assert.equal(miss, null);
});

test('buildCoreAssayRecord summarizes active outcrop enrichment and mineral metadata', () => {
  const assay = buildCoreAssayRecord({
    bodySpec: { name: 'Norma-367 b-I' },
    landingSite: { biome: 'Volcanic Rift Caldera' },
    activeOutcrop: { name: 'Ilmenite Oxide Vein', shortLabel: 'Ilmenite Vein' },
    geology: { minerals: [{ name: 'Forsterite Olivine', formula: '(Mg,Fe)2SiO4', workshopMaterials: ['Mg', 'Fe', 'Si'] }] },
    probeXZ: [14.6, -8.2],
    tempK: 178
  });
  assert.equal(assay.mineralName, 'Ilmenite Oxide Vein');
  assert.equal(assay.formula, 'Vein Enrichment 2.5×');
  assert.match(assay.coordsLabel, /Norma-367 b-I \(15m, -8m\)/);
  assert.ok(assay.workshopMaterials.includes('Mg'));

  const strippedAssay = buildCoreAssayRecord({
    bodySpec: { name: 'Aurelia-395 c (Cryo Dwarf)' },
    landingSite: { biome: 'Glacial Basin' },
    geology: { minerals: [{ name: 'Water Ice', formula: 'H2O', workshopMaterials: ['H', 'O'] }] },
    probeXZ: [14.6, -8.2],
    tempK: 120
  });
  assert.equal(strippedAssay.coordsLabel, 'Aurelia-395 c (15m, -8m)');
});

test('computeSurfaceSkyBodies preserves angular scale and frames parent giant + host star overhead', () => {
  const star = { id: 'star-0', isStar: true, posM: [0, 0, 0], radiusM: 6.96e8, effectiveTempK: 4200 };
  const giant = { id: 'giant-b', isStar: false, parent: 0, planetClass: 'gas-giant', ringed: true, posM: [4.5e10, 0, 0], radiusM: 6.5e7, ringOuterKm: 150_000 };
  const moon = { id: 'moon-1', isStar: false, parent: 1, planetClass: 'volcanic-moon', posM: [4.5e10 + 4.2e8, 0, 0], radiusM: 2.3e6 };

  const eph = computeSurfaceSkyBodies(moon, [star, giant, moon], { skyDistM: 2800 });
  assert.ok(Math.abs(Math.hypot(...eph.skySunDir) - 1) < 1e-5);
  assert.equal(eph.skySpheres.length, 2);
  assert.equal(eph.skyRings.length, 1);

  const gSky = eph.skySpheres.find((s) => s.id === 'giant-b');
  assert.ok(gSky, 'parent giant must appear in sky');
  const expectedAng = Math.atan2(giant.radiusM, 4.2e8);
  assert.ok(Math.abs(gSky.angularRadiusRad - expectedAng) < 1e-6);
  assert.ok(gSky.dirLocal[1] > 0.15, 'parent giant should sit clearly above horizon');
  assert.ok(Math.abs(Math.hypot(...gSky.lightDir) - 1) < 1e-5);
  assert.ok(eph.sunSkyBody !== null);
});

test('computeSurfaceAtmoFlightFactors scales drag, sink speed, and buoyancy from vacuum to dense atmospheres', () => {
  const vac = computeSurfaceAtmoFlightFactors(0);
  const earth = computeSurfaceAtmoFlightFactors(1.225);
  const venus = computeSurfaceAtmoFlightFactors(45);
  assert.equal(vac.buoyancyLiftFrac, 0);
  assert.equal(vac.terminalSinkMS, 28);
  assert.ok(earth.horizDragRate > vac.horizDragRate);
  assert.ok(earth.terminalSinkMS < vac.terminalSinkMS);
  assert.ok(venus.horizDragRate > earth.horizDragRate);
  assert.ok(venus.terminalSinkMS < 7);
  assert.ok(venus.buoyancyLiftFrac > 0.15);
});

test('computeSurfaceGravityMS2 and resolveSurfaceBiomeLabel reflect real micro-G bodies and mineralogy', () => {
  const gEarth = computeSurfaceGravityMS2({ radiusKm: 6371, massEarth: 1.0 });
  assert.ok(Math.abs(gEarth - 9.81) < 0.05, `Expected ~9.81 m/s^2 for Earth, got ${gEarth}`);

  const gAst = computeSurfaceGravityMS2({ radiusKm: 57, massKg: 3.0e18 }, 2.2);
  assert.ok(gAst > 0.05 && gAst < 0.08, `Expected ~0.062 m/s^2 for 57 km asteroid, got ${gAst}`);

  assert.equal(computeSurfaceGravityMS2({}, 2.2), 2.2);
  assert.equal(computeSurfaceGravityMS2({ radiusM: 1e4, massKg: 1e14 }), 0.02);

  assert.equal(resolveSurfaceBiomeLabel({ shortLabel: 'Silicate Regolith' }, null, { minerals: [{ id: 'moissanite' }] }, { planetClass: 'carbon-asteroid' }), 'Carbonaceous Regolith');
  assert.equal(resolveSurfaceBiomeLabel({ shortLabel: 'Regolith' }, null, { minerals: [{ id: 'kamacite' }] }, { planetClass: 'iron-asteroid' }), 'Fe-Ni Regolith');
  assert.equal(resolveSurfaceBiomeLabel(null, null, { minerals: [{ id: 'water-ice' }] }, { planetClass: 'icy-moon' }), 'Cryo-Ice Regolith');
  assert.equal(resolveSurfaceBiomeLabel({ shortLabel: 'Ocean H₂O' }, null, { minerals: [{ id: 'moissanite' }] }, {}), 'Ocean H₂O');
  assert.equal(resolveSurfaceBiomeLabel({ shortLabel: 'Basalt Ridge' }, null, null, {}), 'Basalt Ridge');
});

test('computeSurfaceVerticalStep implements VTOL hover-hold, auto-skim liftoff, soft landing, and ceiling cap', () => {
  // Space climbs smoothly and caps cleanly at maxHoverAltM
  let st = { altitudeAglM: 0, velY: 0, landed: true };
  for (let i = 0; i < 60; i += 1) {
    st = computeSurfaceVerticalStep({ ...st, thrustUp: 1, dtS: 0.016, maxHoverAltM: 120 });
  }
  assert.equal(st.landed, false);
  assert.ok(st.altitudeAglM > 5.0 && st.altitudeAglM < 15.0, `Expected gentle climb, got ${st.altitudeAglM}`);

  // Releasing Space damps velY to ~0 and HOLDS altitude (zero Flappy-Bird sinking!)
  const altAtRelease = st.altitudeAglM;
  for (let i = 0; i < 60; i += 1) {
    st = computeSurfaceVerticalStep({ ...st, thrustUp: 0, dtS: 0.016, maxHoverAltM: 120 });
  }
  assert.equal(st.landed, false);
  assert.ok(st.altitudeAglM >= altAtRelease, `Hover-hold must not drop below release altitude (${st.altitudeAglM} < ${altAtRelease})`);
  assert.ok(Math.abs(st.velY) < 0.15, `Expected velY damped near 0, got ${st.velY}`);

  // Ceiling cap prevents micro-G sky-launch
  let high = { altitudeAglM: 118, velY: 20, landed: false };
  for (let i = 0; i < 30; i += 1) {
    high = computeSurfaceVerticalStep({ ...high, thrustUp: 1, boost: true, dtS: 0.016, maxHoverAltM: 120 });
  }
  assert.equal(high.altitudeAglM, 120);
  assert.equal(high.velY, 0);

  // C descends cleanly to touchdown
  let desc = { altitudeAglM: 4.0, velY: 0, landed: false };
  for (let i = 0; i < 60; i += 1) {
    desc = computeSurfaceVerticalStep({ ...desc, thrustUp: -1, dtS: 0.016 });
  }
  assert.equal(desc.landed, true);
  assert.equal(desc.altitudeAglM, 0);
  assert.equal(desc.velY, 0);

  // Pressing WASD while landed auto-lifts smoothly into ~1.6 m ground-effect skim
  let skim = { altitudeAglM: 0, velY: 0, landed: true };
  for (let i = 0; i < 60; i += 1) {
    skim = computeSurfaceVerticalStep({ ...skim, hasHorizontalInput: true, dtS: 0.016 });
  }
  assert.equal(skim.landed, false);
  assert.ok(skim.altitudeAglM > 1.2 && skim.altitudeAglM < 1.9, `Expected auto-skim ~1.6m, got ${skim.altitudeAglM}`);
});

test('evaluateCurvedSurfaceHeight matches ULG2 parabolic curvature drop on asteroids and planets', () => {
  const astEnv = {
    hasSolidCrust: true,
    hasLiquidOcean: false,
    terrainAmpM: 0,
    craterStrength: 0,
    seaLevelM: -999,
    tinyPlanetCurvatureRadiusM: 460.0,
    seed: 1,
    hasSphPatch: false
  };
  const h0 = evaluateCurvedSurfaceHeight(0, 0, astEnv, 9.5);
  const h82 = evaluateCurvedSurfaceHeight(82, 0, astEnv, 9.5);
  const expectedDrop = (82 * 82) / (2 * 460.0); // ~7.3087 m
  assert.ok(Math.abs((h0 - h82) - expectedDrop) < 1e-3, `Expected curvature drop ~${expectedDrop.toFixed(3)} m, got ${(h0 - h82).toFixed(3)} m`);
  assert.equal(evaluateCurvedSurfaceHeight(82, 0, { hasSolidCrust: false }), 0);
});
