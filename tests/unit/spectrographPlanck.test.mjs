import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeNormalizedPlanckCurve,
  computeWienPeakNm,
  evaluatePlanckSpectralRadiance
} from '../../src/ui/spectrographCanvas.js';

test('computeWienPeakNm matches Wien displacement law across stellar classes', () => {
  assert.ok(Math.abs(computeWienPeakNm(5772) - 502) < 1.5, `Expected ~502 nm for Sun, got ${computeWienPeakNm(5772)}`);
  assert.ok(Math.abs(computeWienPeakNm(3200) - 906) < 2, `Expected ~906 nm for M-dwarf, got ${computeWienPeakNm(3200)}`);
  assert.ok(Math.abs(computeWienPeakNm(11000) - 263) < 2, `Expected ~263 nm for A/WD star, got ${computeWienPeakNm(11000)}`);
});

test('evaluatePlanckSpectralRadiance returns finite positive radiance and avoids overflow at low T', () => {
  const solVis = evaluatePlanckSpectralRadiance(502, 5772);
  assert.ok(Number.isFinite(solVis) && solVis > 0);
  assert.equal(evaluatePlanckSpectralRadiance(380, 30), 0); // x > 700 guarded cleanly
});

test('computeNormalizedPlanckCurve peaks bluer for hotter stars and rises in NIR for hot magma worlds', () => {
  const hot = computeNormalizedPlanckCurve(9000, 380, 1200, 120);
  const cool = computeNormalizedPlanckCurve(3000, 380, 1200, 120);
  const hotPeakIdx = hot.values.indexOf(1);
  const coolPeakIdx = cool.values.indexOf(1);
  assert.ok(hotPeakIdx < coolPeakIdx, `Hot star peak idx (${hotPeakIdx}) must be bluer than cool star (${coolPeakIdx})`);

  const magma = computeNormalizedPlanckCurve(1200, 380, 1200, 120);
  assert.ok(magma.values[120] > magma.values[60] && magma.values[60] > magma.values[0]);

  const cryoZero = computeNormalizedPlanckCurve(20, 380, 1000, 60);
  assert.ok(cryoZero.values.every((v) => v === 0 && Number.isFinite(v)));

  const cryo30 = computeNormalizedPlanckCurve(30, 380, 1200, 120);
  assert.ok(cryo30.values.every((v) => Number.isFinite(v) && v >= 0 && v <= 1));
  assert.equal(cryo30.values[120], 1);
});
