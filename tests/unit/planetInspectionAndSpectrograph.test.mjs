import test from 'node:test';
import assert from 'node:assert/strict';
import { SPH_SURFACE_PATCH_N, computeInteriorSummary, isEligibleForSphGeology } from '../../src/sim/planetInspectionSim.js';
import { formatBodyOrbitLabel, formatStarSpectralCode } from '../../src/ui/hudController.js';
import { M_EARTH_KG, R_EARTH_M } from '../../src/core/universeConstants.js';

test('computeInteriorSummary matches Earth surface gravity, escape velocity, and layer sum', () => {
  const earth = computeInteriorSummary({
    planetClass: 'earth-like',
    massKg: M_EARTH_KG,
    radiusM: R_EARTH_M,
    coalescedComposition: {
      feFrac: 0.32,
      silicateFrac: 0.64,
      carbonFrac: 0.01,
      h2oIceFrac: 0.02,
      superVolFrac: 0.005,
      gasEnvelopeFrac: 0.005
    }
  });
  assert.ok(Math.abs(earth.surfaceGravityMS2 - 9.82) < 0.15, `Expected ~9.82 m/s^2, got ${earth.surfaceGravityMS2}`);
  assert.ok(Math.abs(earth.escapeVelKmS - 11.19) < 0.15, `Expected ~11.19 km/s, got ${earth.escapeVelKmS}`);
  const layerSum = earth.layers.coreFrac + earth.layers.mantleFrac + earth.layers.crustOceanFrac + earth.layers.envelopeFrac;
  assert.ok(Math.abs(layerSum - 1.0) < 1e-6);
  assert.equal(earth.dynamoActive, true);
});

test('isEligibleForSphGeology excludes stars, gas giants, and ice giants while allowing solid bodies', () => {
  assert.equal(isEligibleForSphGeology({ isStar: true }), false);
  assert.equal(isEligibleForSphGeology({ isCluster: true, planetClass: 'iron-asteroid' }), true);
  assert.equal(isEligibleForSphGeology({ planetClass: 'gas-giant' }), false);
  assert.equal(isEligibleForSphGeology({ planetClass: 'ice-giant' }), false);
  assert.equal(isEligibleForSphGeology({ planetClass: 'earth-like' }), true);
  assert.equal(isEligibleForSphGeology({ planetClass: 'icy-dwarf' }), true);
});

test('HUD label helpers show Moon instead of 0.00 AU and exact ULG2 spectralCode', () => {
  assert.equal(formatBodyOrbitLabel({ isStar: true, aAu: 0 }), 'Star');
  assert.equal(formatBodyOrbitLabel({ isStar: false, parent: 2, aAu: 0, planetClass: 'rocky-moon' }), 'Moon');
  assert.equal(formatBodyOrbitLabel({ isStar: false, parent: 0, aAu: 1.423, planetClass: 'earth-like' }), '1.42 AU');
  assert.equal(formatStarSpectralCode({ stars: [{ spectralCode: 'DA-WD', spectralType: 'G2V' }] }), 'DA-WD');
});

test('SPH_SURFACE_PATCH_N matches ULG2 sample_tectonic_field 256x256 stride', () => {
  assert.equal(SPH_SURFACE_PATCH_N, 256);
});
