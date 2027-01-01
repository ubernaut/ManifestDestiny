import test from 'node:test';
import assert from 'node:assert/strict';
import { applySiteMineralEnrichment, latLonDegToUnitNormal } from '../../src/sim/planetaryGeologyEngine.js';
import { generateSurfaceOutcrops } from '../../src/sim/planetSurfaceSim.js';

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
