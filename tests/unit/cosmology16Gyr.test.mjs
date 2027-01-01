import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BIG_BANG_START_SCALE_FACTOR,
  COSMIC_STATE_AT_16_GYR,
  REDSHIFT_AT_16_GYR,
  SCALE_FACTOR_AT_16_GYR,
  TARGET_UNIVERSE_AGE_GYR,
  T_CMB_TODAY_K,
  cmbTemperatureAtScaleFactorK,
  computeCosmicAgeGyr,
  computeFriedmannDynamicsAtScaleFactor,
  evaluateCosmicEpochState,
  solveScaleFactorForAgeGyr
} from '../../src/core/universeConstants.js';

test('solves flat ΛCDM scale factor matching exactly 16.0 Gyr', () => {
  const a16 = solveScaleFactorForAgeGyr(TARGET_UNIVERSE_AGE_GYR);
  const age = computeCosmicAgeGyr(a16);
  assert.ok(Math.abs(age - 16.0) < 1e-4, `Expected age ~16.0 Gyr, got ${age}`);
  assert.equal(a16, SCALE_FACTOR_AT_16_GYR);
  assert.ok(a16 > 1.0, `Expected a(16 Gyr) > 1.0 since universe is 13.8 Gyr at a=1, got ${a16}`);
  assert.ok(REDSHIFT_AT_16_GYR < 0, `Expected negative redshift z at 16 Gyr, got ${REDSHIFT_AT_16_GYR}`);
});

test('CMB temperature cools monotonically from recombination (>2500 K) to 16 Gyr (~2.3 K)', () => {
  const tStart = cmbTemperatureAtScaleFactorK(BIG_BANG_START_SCALE_FACTOR);
  const tToday = cmbTemperatureAtScaleFactorK(1.0);
  const t16 = cmbTemperatureAtScaleFactorK(SCALE_FACTOR_AT_16_GYR);

  assert.ok(tStart > 2500, `Expected hot recombination CMB > 2500 K, got ${tStart}`);
  assert.ok(Math.abs(tToday - T_CMB_TODAY_K) < 1e-6);
  assert.ok(t16 < tToday && t16 > 1.5 && t16 < 2.6, `Expected T_CMB(16 Gyr) ~2.3 K, got ${t16}`);

  let prevT = Infinity;
  for (const a of [0.000909, 0.01, 0.05, 0.2, 0.5, 1.0, SCALE_FACTOR_AT_16_GYR]) {
    const t = cmbTemperatureAtScaleFactorK(a);
    assert.ok(t < prevT, `Temperature must strictly decrease as scale factor grows (${t} vs ${prevT})`);
    prevT = t;
  }
});

test('evaluateCosmicEpochState returns finite physical state at 16 Gyr', () => {
  const state = evaluateCosmicEpochState({ redshiftZ: REDSHIFT_AT_16_GYR });
  assert.ok(Number.isFinite(state.cosmicAgeGyr) && Math.abs(state.cosmicAgeGyr - 16.0) < 0.01);
  assert.ok(Number.isFinite(COSMIC_STATE_AT_16_GYR.cmbTempK) && COSMIC_STATE_AT_16_GYR.cmbTempK > 1.5 && COSMIC_STATE_AT_16_GYR.cmbTempK < 2.6);
  assert.ok(Number.isFinite(COSMIC_STATE_AT_16_GYR.redshiftZ) && COSMIC_STATE_AT_16_GYR.redshiftZ < 0);
  assert.equal(COSMIC_STATE_AT_16_GYR.eraId, 'far-future');
});

test('computeFriedmannDynamicsAtScaleFactor returns accurate H(z), q(z), and expansion regime', () => {
  const today = computeFriedmannDynamicsAtScaleFactor(1.0);
  assert.ok(Math.abs(today.redshiftZ) < 1e-9);
  assert.ok(Math.abs(today.hubbleKmSMpc - 67.36) < 0.05, `Expected H0 ~67.36, got ${today.hubbleKmSMpc}`);
  assert.ok(today.decelerationQ < -0.45 && today.decelerationQ > -0.60, `Expected q0 ~ -0.527, got ${today.decelerationQ}`);
  assert.equal(today.expansionRegime, 'Λ-Accelerating');

  const early = computeFriedmannDynamicsAtScaleFactor(0.2);
  assert.ok(Math.abs(early.redshiftZ - 4.0) < 1e-6);
  assert.ok(early.hubbleKmSMpc > 400 && early.hubbleKmSMpc < 460, `Expected H(z=4) ~427, got ${early.hubbleKmSMpc}`);
  assert.ok(early.decelerationQ > 0.4 && early.decelerationQ < 0.55, `Expected matter-dominated q ~ +0.475, got ${early.decelerationQ}`);
  assert.equal(early.expansionRegime, 'Gravity-Decelerating');

  const future = computeFriedmannDynamicsAtScaleFactor(SCALE_FACTOR_AT_16_GYR);
  assert.ok(future.redshiftZ < 0);
  assert.ok(future.hubbleKmSMpc < today.hubbleKmSMpc && future.hubbleKmSMpc > 55);
  assert.ok(future.decelerationQ < today.decelerationQ);
  assert.equal(future.expansionRegime, 'Λ-Accelerating');
});
