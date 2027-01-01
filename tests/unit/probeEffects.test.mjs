import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildChildProbeBeamPrimitives,
  buildSpaceMiningBeamPrimitives,
  buildSpaceMotionDustVerts,
  buildThrusterPlumeOverlay
} from '../../src/render/probeEffects.js';

test('buildThrusterPlumeOverlay returns null when idle and opposes thrustDir with nuclear scaling', () => {
  assert.equal(buildThrusterPlumeOverlay({ thrustDir: [1, 0, 0], throttle: 0.02 }), null);
  assert.equal(buildThrusterPlumeOverlay({ thrustDir: [0, 0, 0], throttle: 0.8 }), null);

  const elec = buildThrusterPlumeOverlay({
    probePosChart: [0, 0, 0],
    thrustDir: [0, 0, 1],
    throttle: 0.8,
    nuclearPowerW: 0,
    meterToChart: 2.0,
    timeS: 0
  });
  assert.ok(elec);
  assert.equal(elec.isNuclear, false);
  assert.ok(elec.nozzleChart[2] < 0 && elec.tipChart[2] < elec.nozzleChart[2], 'Exhaust must extend opposite thrustDir');
  assert.ok(elec.lineVerts.length === 42 && elec.lineVerts.every((v) => Number.isFinite(v)));

  const nuc = buildThrusterPlumeOverlay({
    probePosChart: [0, 0, 0],
    thrustDir: [0, 0, 1],
    throttle: 0.8,
    nuclearPowerW: 120_000,
    meterToChart: 2.0,
    timeS: 0
  });
  assert.equal(nuc.isNuclear, true);
  assert.ok(Math.abs(nuc.tipChart[2] - nuc.nozzleChart[2]) > Math.abs(elec.tipChart[2] - elec.nozzleChart[2]));
  assert.notDeepEqual([...nuc.colorRgb], [...elec.colorRgb]);
});

test('buildSpaceMiningBeamPrimitives builds 5 helical strands and 8 chemistry-tinted ore spheres', () => {
  const beamRgb = [1.0, 0.62, 0.26];
  const res = buildSpaceMiningBeamPrimitives({
    startPt: [0, 0, 0],
    surfacePt: [10, 0, 0],
    beamRgb,
    timeS: 0.25
  });
  assert.equal(res.lineVerts.length, 5 * 12 * 14);
  assert.equal(res.spheres.length, 8);
  assert.deepEqual(res.spheres[0].color0, beamRgb);
  assert.deepEqual(res.spheres[0].color1, beamRgb);
  assert.equal(res.lineVerts[3], beamRgb[0]);
  assert.equal(res.lineVerts[4], beamRgb[1]);
  assert.equal(res.lineVerts[5], beamRgb[2]);
});

test('buildChildProbeBeamPrimitives terminates on target front surface and blends gold tint', () => {
  const res = buildChildProbeBeamPrimitives({
    cpPosChart: [0, 0, 0],
    targetPosChart: [100, 0, 0],
    targetRadiusChart: 10,
    beamRgb: [1.0, 0.62, 0.26]
  });
  assert.ok(Math.abs(res.endPt[0] - (100 - 10 * 1.03)) < 1e-6);
  assert.equal(res.lineVerts.length, 14);
  assert.ok(Math.abs(res.lineVerts[3] - 1.0) < 1e-6);
  assert.ok(Math.abs(res.lineVerts[4] - 0.74) < 1e-6);
  assert.ok(Math.abs(res.lineVerts[5] - 0.31) < 1e-6);
});

test('buildThrusterPlumeOverlay locks nozzle rim and exhaust axis to headingYaw with FOV parity', () => {
  const fovParity = 1.1865;
  const nozzleOffsetM = 1.68;
  const headingYaw = Math.PI / 2; // bow +X, aft nozzle -X
  // Simulate mid-flip where thrustDir is +Z while craft heading is still +X
  const plume = buildThrusterPlumeOverlay({
    probePosChart: [1, 2, 3],
    thrustDir: [0, 0, 1],
    throttle: 1.0,
    nuclearPowerW: 11_400_000,
    meterToChart: 2.0,
    nozzleOffsetM,
    fovParity,
    headingYaw,
    timeS: 0
  });
  assert.ok(plume);
  const expectedOffset = nozzleOffsetM * fovParity * 2.0;
  assert.ok(Math.abs(plume.nozzleChart[0] - (1 - expectedOffset)) < 1e-6, 'Nozzle X must follow -sin(headingYaw)');
  assert.ok(Math.abs(plume.nozzleChart[1] - 2) < 1e-6, 'Nozzle Y must stay on craft centerline');
  assert.ok(Math.abs(plume.nozzleChart[2] - 3) < 1e-6, 'Nozzle Z must follow -cos(headingYaw), not raw -thrustDir');
  assert.ok(plume.tipChart[0] < plume.nozzleChart[0], 'Exhaust tip must extend straight aft along -sin(headingYaw)');
  assert.ok(Math.abs(plume.tipChart[2] - plume.nozzleChart[2]) < 1e-6, 'Plume must not pierce sideways through hull mid-slew');
});

test('buildSpaceMotionDustVerts stays empty below 2 m/s and emits finite velocity-aligned streaks above', () => {
  assert.deepEqual(buildSpaceMotionDustVerts({ relVelMS: [0, 0, 0] }), []);
  assert.deepEqual(buildSpaceMotionDustVerts({ relVelMS: [1.5, 0, 0] }), []);
  const slow = buildSpaceMotionDustVerts({ relVelMS: [0, 0, 20], probePosChart: [0, 0, 0], timeS: 1.2, count: 16 });
  const fast = buildSpaceMotionDustVerts({ relVelMS: [0, 0, 2000], probePosChart: [0, 0, 0], timeS: 1.2, count: 16 });
  assert.equal(slow.length, 16 * 14);
  assert.equal(fast.length, 16 * 14);
  assert.ok(fast.every(Number.isFinite));
  const slowLen = Math.abs(slow[9] - slow[2]);
  const fastLen = Math.abs(fast[9] - fast[2]);
  assert.ok(fastLen > slowLen, `Expected faster speed streaks (${fastLen}) > slow (${slowLen})`);
});
