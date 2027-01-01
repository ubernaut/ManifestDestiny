import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HARVEST_TARGET_KG,
  MISSION_STEPS,
  evaluateMissionProgress
} from '../../src/core/missionTracker.js';

test('missionTracker: empty context starts at 0/9 with genesis_16gyr active', () => {
  const res = evaluateMissionProgress({});
  assert.equal(MISSION_STEPS.length, 9);
  assert.equal(res.completedCount, 0);
  assert.equal(res.totalCount, 9);
  assert.equal(res.allComplete, false);
  assert.equal(res.currentStep?.id, 'genesis_16gyr');
  assert.equal(res.steps.filter((s) => s.active).length, 1);
  assert.equal(res.steps[0].active, true);
  assert.equal(res.steps[0].done, false);
});

test('missionTracker: progresses monotonically through landing and each stage', () => {
  const s1 = evaluateMissionProgress({ reached16Gyr: true });
  assert.equal(s1.completedCount, 1);
  assert.equal(s1.currentStep?.id, 'pick_mote');

  const s2 = evaluateMissionProgress({ reached16Gyr: true, hasPickedStar: true, hasSystem: true });
  assert.equal(s2.completedCount, 3);
  assert.equal(s2.currentStep?.id, 'inspect_world');

  const s3 = evaluateMissionProgress({
    reached16Gyr: true,
    hasPickedStar: true,
    hasSystem: true,
    hasInspectedBody: true,
    hasDeployedProbe: true
  });
  assert.equal(s3.completedCount, 5);
  assert.equal(s3.currentStep?.id, 'land_planet');

  const s4 = evaluateMissionProgress({
    reached16Gyr: true,
    hasPickedStar: true,
    hasSystem: true,
    hasInspectedBody: true,
    hasDeployedProbe: true,
    hasLandedOnPlanet: true
  });
  assert.equal(s4.completedCount, 6);
  assert.equal(s4.currentStep?.id, 'harvest_ore');
});

test('missionTracker: enforces exact 10,000 kg harvest threshold', () => {
  const base = {
    reached16Gyr: true,
    hasPickedStar: true,
    hasSystem: true,
    hasInspectedBody: true,
    hasDeployedProbe: true,
    hasLandedOnPlanet: true
  };
  const justBelow = evaluateMissionProgress({ ...base, peakHarvestedKg: HARVEST_TARGET_KG - 1 });
  assert.equal(justBelow.steps.find((s) => s.id === 'harvest_ore')?.done, false);
  assert.equal(justBelow.currentStep?.id, 'harvest_ore');

  const exact = evaluateMissionProgress({ ...base, peakHarvestedKg: HARVEST_TARGET_KG });
  assert.equal(exact.steps.find((s) => s.id === 'harvest_ore')?.done, true);
  assert.equal(exact.currentStep?.id, 'fabricate_upgrade');
});

test('missionTracker: marks allComplete when all 9 objectives finish', () => {
  const res = evaluateMissionProgress({
    reached16Gyr: true,
    hasPickedStar: true,
    hasSystem: true,
    hasInspectedBody: true,
    hasDeployedProbe: true,
    hasLandedOnPlanet: true,
    peakHarvestedKg: 25_000,
    fabricatedCount: 2,
    childProbeCount: 1
  });
  assert.equal(res.completedCount, 9);
  assert.equal(res.totalCount, 9);
  assert.equal(res.allComplete, true);
  assert.equal(res.currentStep, null);
  assert.equal(res.steps.filter((s) => s.active).length, 0);
  assert.equal(res.steps.every((s) => s.done), true);
});
