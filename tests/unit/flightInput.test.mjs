import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_PHASES } from '../../src/core/gameStateMachine.js';
import { computeScaleBlendWeights, createContinuousCameraController } from '../../src/core/continuousCamera.js';
import {
  computePinchZoomDelta,
  computeSpaceFlightInput,
  computeSurfaceDriveInput,
  computeWorkshopCameraMatrices,
  computeWorkshopCameraTarget,
  getWheelZoomBoundsForPhase
} from '../../src/input/flightInput.js';

test('computeSpaceFlightInput merges keyboard, touch pad, and gamepad inputs cleanly', () => {
  const idle = computeSpaceFlightInput({ keys: new Set() });
  assert.deepEqual(idle.thrustVec, [0, 0, 0]);
  assert.equal(idle.hasManualThrust, false);
  assert.equal(idle.braking, false);
  assert.equal(idle.boost, false);
  assert.equal(idle.tractorActive, false);

  const kb = computeSpaceFlightInput({
    keys: new Set(['KeyW', 'KeyD', 'Space', 'ShiftLeft', 'ControlLeft']),
    touchThrustVec: [0.25, 0, -0.5]
  });
  assert.deepEqual(kb.thrustVec, [1.25, 1, -1.5]);
  assert.equal(kb.hasManualThrust, true);
  assert.equal(kb.braking, true);
  assert.equal(kb.boost, true);

  const gp = computeSpaceFlightInput({
    keys: new Set(['KeyS']),
    gamepad: { connected: true, strafe: -0.5, thrust: 0.8, ascend: 0.3, brake: 0.6, warpBoost: 0.9, tractor: true }
  });
  assert.ok(Math.abs(gp.thrustVec[0] - -0.5) < 1e-9);
  assert.ok(Math.abs(gp.thrustVec[1] - 0.3) < 1e-9);
  assert.ok(Math.abs(gp.thrustVec[2] - 0.2) < 1e-9);
  assert.equal(gp.braking, true);
  assert.equal(gp.boost, true);
  assert.equal(gp.tractorActive, true);
});

test('computeSurfaceDriveInput preserves forward throttle sign parity and boost flags', () => {
  const drive = computeSurfaceDriveInput({
    keys: new Set(['KeyW', 'KeyA', 'Space']),
    touchThrustVec: [0.2, 0.1, -0.4],
    touchBoost: true
  });
  assert.ok(Math.abs(drive.strafe - -0.8) < 1e-9);
  assert.ok(Math.abs(drive.throttle - 1.4) < 1e-9);
  assert.ok(Math.abs(drive.ascend - 1.1) < 1e-9);
  assert.equal(drive.boost, true);
});

test('getWheelZoomBoundsForPhase returns expected logarithmic ranges per phase', () => {
  assert.deepEqual(getWheelZoomBoundsForPhase(GAME_PHASES.GALAXY_SELECT), { minLog10: 17.5, maxLog10: 25.4 });
  assert.deepEqual(getWheelZoomBoundsForPhase(GAME_PHASES.WORKSHOP_BUILD), { minLog10: 0.45, maxLog10: 2.2 });
  assert.deepEqual(getWheelZoomBoundsForPhase(GAME_PHASES.PLANET_SURFACE), { minLog10: 0.69, maxLog10: 1.58 });
  assert.deepEqual(getWheelZoomBoundsForPhase(GAME_PHASES.PROBE_PLAY), { minLog10: 0.65, maxLog10: 17.2 });
});

test('computeWorkshopCameraMatrices clamps eye distance and emits finite 16-float VP', () => {
  const near = computeWorkshopCameraMatrices({ workshopCamDistM: 0.2, yaw: 0, pitch: 0, fovYRad: 0.84 }, 16 / 9);
  assert.ok(Math.abs(Math.hypot(...near.eye) - 2.5) < 1e-6);
  assert.equal(near.vp.length, 16);
  assert.ok(near.vp.every((v) => Number.isFinite(v)));

  const far = computeWorkshopCameraMatrices({ workshopCamDistM: 9000, yaw: Math.PI / 2, pitch: 0, fovYRad: 0.84 }, 1.5);
  assert.ok(Math.abs(Math.hypot(...far.eye) - 450.0) < 1e-6);
  assert.deepEqual(far.target, [0, 0, 0]);

  const shifted = computeWorkshopCameraMatrices({ workshopCamDistM: 10, yaw: 0, pitch: 0, fovYRad: 0.84 }, 0.5, [0, -0.85, 0]);
  assert.deepEqual(shifted.target, [0, -0.85, 0]);
  assert.ok(Math.abs(shifted.eye[1] - -0.85) < 1e-6);
  assert.ok(Math.abs(Math.hypot(shifted.eye[0] - shifted.target[0], shifted.eye[1] - shifted.target[1], shifted.eye[2] - shifted.target[2]) - 10) < 1e-6);
});

test('computePinchZoomDelta and computeWorkshopCameraTarget behave accurately for mobile touch', () => {
  assert.equal(computePinchZoomDelta(0, 100), 0);
  assert.equal(computePinchZoomDelta(2, 100), 0);
  assert.equal(computePinchZoomDelta(100, NaN), 0);
  assert.ok(computePinchZoomDelta(100, 150) < 0, 'Spreading fingers must zoom IN (negative deltaY)');
  assert.ok(computePinchZoomDelta(150, 100) > 0, 'Pinching fingers must zoom OUT (positive deltaY)');
  assert.equal(computePinchZoomDelta(100, 500), -220);
  assert.equal(computePinchZoomDelta(500, 100), 220);

  assert.deepEqual(computeWorkshopCameraTarget(390, true), [0, -0.85, 0]);
  assert.deepEqual(computeWorkshopCameraTarget(1280, true), [0, 0, 0]);
  assert.deepEqual(computeWorkshopCameraTarget(390, false), [0, 0, 0]);
});

test('flightInput ignores non-finite touch/gamepad values and guards Workshop camera aspect/angles', () => {
  const space = computeSpaceFlightInput({
    keys: new Set(['KeyD']),
    touchThrustVec: [Infinity, NaN, -Infinity],
    gamepad: { connected: true, strafe: Infinity, thrust: NaN, ascend: -Infinity }
  });
  assert.deepEqual(space.thrustVec, [1, 0, 0]);
  assert.ok(space.thrustVec.every((v) => Number.isFinite(v)));

  const surf = computeSurfaceDriveInput({
    keys: new Set(['KeyW']),
    touchThrustVec: [NaN, Infinity, -Infinity]
  });
  assert.deepEqual([surf.strafe, surf.throttle, surf.ascend], [0, 1, 0]);

  for (const badAspect of [0, -1, NaN, Infinity]) {
    const cam = computeWorkshopCameraMatrices(
      { workshopCamDistM: 10, yaw: NaN, pitch: Infinity, fovYRad: 0.84 },
      badAspect,
      [NaN, -Infinity, 2]
    );
    assert.ok(cam.eye.every((v) => Number.isFinite(v)), `Non-finite eye for aspect=${badAspect}`);
    assert.ok(cam.target.every((v) => Number.isFinite(v)), `Non-finite target for aspect=${badAspect}`);
    assert.ok(cam.vp.every((v) => Number.isFinite(v)), `Non-finite vp for aspect=${badAspect}`);
  }
});

test('computeSurfaceDriveInput maps WASD camera-relatively, normalizes diagonals, and supports Q/E/X/gamepad', () => {
  const eps = 1e-9;
  // yaw=0: camera at +Z looking -Z -> W goes (0, -1), D goes (+1, 0)
  const w0 = computeSurfaceDriveInput({ keys: new Set(['KeyW']), cameraYawRad: 0 });
  assert.ok(Math.abs(w0.worldX - 0) < eps && Math.abs(w0.worldZ - -1) < eps);
  const d0 = computeSurfaceDriveInput({ keys: new Set(['KeyD']), cameraYawRad: 0 });
  assert.ok(Math.abs(d0.worldX - 1) < eps && Math.abs(d0.worldZ - 0) < eps);

  // yaw=pi/2: camera at +X looking -X -> W goes (-1, 0), D goes (0, -1)
  const w90 = computeSurfaceDriveInput({ keys: new Set(['KeyW']), cameraYawRad: Math.PI / 2 });
  assert.ok(Math.abs(w90.worldX - -1) < eps && Math.abs(w90.worldZ - 0) < eps);
  const d90 = computeSurfaceDriveInput({ keys: new Set(['KeyD']), cameraYawRad: Math.PI / 2 });
  assert.ok(Math.abs(d90.worldX - 0) < eps && Math.abs(d90.worldZ - -1) < eps);

  // yaw=pi: camera at -Z looking +Z -> W goes (0, +1)
  const w180 = computeSurfaceDriveInput({ keys: new Set(['KeyW']), cameraYawRad: Math.PI });
  assert.ok(Math.abs(w180.worldX - 0) < eps && Math.abs(w180.worldZ - 1) < eps);

  // Diagonal normalization & Q/E/X
  const diag = computeSurfaceDriveInput({ keys: new Set(['KeyW', 'KeyD', 'KeyQ', 'KeyX']), cameraYawRad: 0 });
  assert.ok(Math.abs(Math.hypot(diag.worldX, diag.worldZ) - 1.0) < eps);
  assert.equal(diag.turnYaw, 1);
  assert.equal(diag.brake, true);
  assert.equal(diag.hasHorizontalInput, true);

  // Surface gamepad
  const gp = computeSurfaceDriveInput({
    gamepad: { connected: true, strafe: -0.6, thrust: 0.8, ascend: 0.5, brake: 0.5, warpBoost: 0.9 },
    cameraYawRad: 0
  });
  assert.ok(Math.abs(gp.worldX - -0.6) < eps && Math.abs(gp.worldZ - -0.8) < eps);
  assert.equal(gp.ascend, 0.5);
  assert.equal(gp.brake, true);
  assert.equal(gp.boost, true);
});

test('computeSpaceFlightInput maps WASD camera-relatively with pitch, KeyX brake, and Q/E look', () => {
  const eps = 1e-9;
  const f90 = computeSpaceFlightInput({
    keys: new Set(['KeyW']),
    cameraYawRad: Math.PI / 2,
    cameraPitchRad: 0
  });
  assert.ok(Math.abs(f90.thrustVec[0] - -1) < eps);
  assert.ok(Math.abs(f90.thrustVec[1] - 0) < eps);
  assert.ok(Math.abs(f90.thrustVec[2] - 0) < eps);

  const d90 = computeSpaceFlightInput({
    keys: new Set(['KeyD']),
    cameraYawRad: Math.PI / 2,
    cameraPitchRad: 0
  });
  assert.ok(Math.abs(d90.thrustVec[0] - 0) < eps);
  assert.ok(Math.abs(d90.thrustVec[2] - -1) < eps);

  const up90 = computeSpaceFlightInput({
    keys: new Set(['Space']),
    cameraYawRad: Math.PI / 2,
    cameraPitchRad: 0
  });
  assert.ok(Math.abs(up90.thrustVec[1] - 1) < eps);

  const pitchDown = computeSpaceFlightInput({
    keys: new Set(['KeyW', 'KeyE', 'KeyX']),
    cameraYawRad: 0,
    cameraPitchRad: Math.PI / 4
  });
  assert.ok(pitchDown.thrustVec[1] < -0.7 && pitchDown.thrustVec[2] < -0.7);
  assert.equal(pitchDown.turnYaw, -1);
  assert.equal(pitchDown.braking, true);
});

test('computeSurfaceDriveInput supports steerWithAD keyboard chase-turn mode vs right-drag strafe mode', () => {
  const steerLeft = computeSurfaceDriveInput({ keys: new Set(['KeyA', 'KeyQ']), cameraYawRad: 0, steerWithAD: true });
  assert.equal(steerLeft.turnYaw, 1);
  assert.equal(steerLeft.steeringActive, true);
  assert.equal(steerLeft.strafe, -1);
  assert.equal(steerLeft.worldX, -1);

  const steerRight = computeSurfaceDriveInput({ keys: new Set(['KeyD', 'KeyE']), cameraYawRad: 0, steerWithAD: true });
  assert.equal(steerRight.turnYaw, -1);
  assert.equal(steerRight.strafe, 1);
  assert.equal(steerRight.worldX, 1);

  const mouselook = computeSurfaceDriveInput({ keys: new Set(['KeyA', 'KeyQ']), cameraYawRad: 0, steerWithAD: false });
  assert.equal(mouselook.turnYaw, 1);
  assert.equal(mouselook.strafe, -1);
});

test('touch altitude can be combined with boost and braking in space and on the surface', () => {
  for (const direction of [1, -1]) {
    const input = { touchThrustVec: [0, direction, -1], touchBoost: true, touchBrake: true };
    const space = computeSpaceFlightInput(input);
    assert.deepEqual(space.thrustVec, [0, direction, -1]);
    assert.equal(space.braking, true);
    assert.equal(space.boost, true);
    const surface = computeSurfaceDriveInput(input);
    assert.equal(surface.ascend, direction);
    assert.equal(surface.brake, true);
    assert.equal(surface.boost, true);
  }
  assert.equal(computeSurfaceDriveInput().brake, false);
});

test('wheel and pinch zoom preserve the visible layer in Big Bang and Nebular Genesis', () => {
  for (const [phase, initialLog10SpanM, layer] of [
    [GAME_PHASES.BIG_BANG, 24.35, 'cosmo'],
    [GAME_PHASES.NEBULAR_GENESIS, 12.6, 'nebula']
  ]) {
    const bounds = getWheelZoomBoundsForPhase(phase);
    const cam = createContinuousCameraController({ initialLog10SpanM });
    cam.applyWheelDelta(1, bounds);
    assert.ok(Math.abs(cam.getSnapshot().targetLog10SpanM - initialLog10SpanM) < 0.01);
    for (const direction of [1, -1]) {
      cam.applyWheelDelta(direction * 1e5, bounds);
      const span = cam.getSnapshot().targetLog10SpanM;
      assert.ok((span - initialLog10SpanM) * direction > 0);
      assert.equal(computeScaleBlendWeights(span, { nebulaActive: true })[layer], 1);
    }
  }
});

test('Workshop picking matches the renderer for a shifted field camera and an orbital camera', async () => {
  const { buildCameraViewProj } = await import('@ulg/src/demos/ulgWorkshopRenderer.js');
  const { projectWorldToNdc } = await import('../../src/render/picking.js');
  for (const aspect of [390 / 536, 1280 / 720]) {
    for (const target of [[0, 0.65, 0], [0, 0, 0]]) {
      const camera = { yaw: 0.31, pitch: 0.25, distance: 11, target, fovYRad: 0.72 };
      const rendered = buildCameraViewProj(camera, aspect);
      const picking = computeWorkshopCameraMatrices(camera, aspect);
      assert.deepEqual(picking.eye, rendered.eyeSi);
      const wing = [1.5, 0.1, 0.4];
      const point = projectWorldToNdc(picking.vp, wing);
      const expected = projectWorldToNdc(rendered.vp, wing);
      assert.ok(Math.hypot(point[0] - expected[0], point[1] - expected[1]) < 1e-5);
    }
  }
});
