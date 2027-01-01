// Pure, DOM-free flight/surface input translators, wheel zoom bounds, and
// Workshop camera matrix builder extracted from src/main.js.
import { GAME_PHASES } from '../core/gameStateMachine.js';
import { clamp } from '../core/deterministicRng.js';
import { mat4LookAt, mat4Mul, mat4Perspective } from '../render/picking.js';

function hasKey(keys, code) {
  if (!keys) return false;
  if (typeof keys.has === 'function') return keys.has(code);
  return false;
}

function finiteOrZero(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Combines keyboard keys, touch pad thrust vector, and optional gamepad state
 * into a unified space-flight control snapshot for PROBE_PLAY.
 */
export function computeSpaceFlightInput({
  keys = null,
  touchThrustVec = [0, 0, 0],
  touchBoost = false,
  touchBrake = false,
  gamepad = null,
  cameraYawRad = null,
  cameraPitchRad = null
} = {}) {
  let inX = finiteOrZero(touchThrustVec?.[0]);
  let inY = finiteOrZero(touchThrustVec?.[1]);
  let inZ = finiteOrZero(touchThrustVec?.[2]);
  if (hasKey(keys, 'KeyW') || hasKey(keys, 'ArrowUp')) inZ -= 1;
  if (hasKey(keys, 'KeyS') || hasKey(keys, 'ArrowDown')) inZ += 1;
  if (hasKey(keys, 'KeyA') || hasKey(keys, 'ArrowLeft')) inX -= 1;
  if (hasKey(keys, 'KeyD') || hasKey(keys, 'ArrowRight')) inX += 1;
  if (hasKey(keys, 'Space')) inY += 1;
  if (hasKey(keys, 'KeyC')) inY -= 1;
  if (gamepad?.connected) {
    inX += finiteOrZero(gamepad.strafe);
    inZ -= finiteOrZero(gamepad.thrust);
    inY += finiteOrZero(gamepad.ascend);
  }
  const turnYaw = (hasKey(keys, 'KeyQ') ? 1 : 0) - (hasKey(keys, 'KeyE') ? 1 : 0);
  const braking = Boolean(
    touchBrake
    || hasKey(keys, 'KeyX')
    || hasKey(keys, 'ControlLeft')
    || hasKey(keys, 'ControlRight')
    || (gamepad?.brake > 0.3)
  );
  const boost = Boolean(
    touchBoost
    || hasKey(keys, 'ShiftLeft')
    || hasKey(keys, 'ShiftRight')
    || (gamepad?.warpBoost > 0.3)
  );
  const tractorActive = Boolean(gamepad?.connected && gamepad?.tractor);
  let tx = inX;
  let ty = inY;
  let tz = inZ;
  if (cameraYawRad !== null && cameraYawRad !== undefined && Number.isFinite(Number(cameraYawRad))) {
    const yaw = Number(cameraYawRad);
    const pitch = finiteOrZero(cameraPitchRad);
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);
    const inFwd = -inZ;
    // Camera basis: eye sits at (+cp*sy, +sp, +cp*cy), looking along (-cp*sy, -sp, -cp*cy)
    const fwdX = -cp * sy;
    const fwdY = -sp;
    const fwdZ = -cp * cy;
    const rightX = cy;
    const rightZ = -sy;
    const upX = -sp * sy;
    const upY = cp;
    const upZ = -sp * cy;
    tx = rightX * inX + upX * inY + fwdX * inFwd;
    ty = upY * inY + fwdY * inFwd;
    tz = rightZ * inX + upZ * inY + fwdZ * inFwd;
  }
  return {
    thrustVec: [tx, ty, tz],
    hasManualThrust: inX !== 0 || inY !== 0 || inZ !== 0,
    braking,
    boost,
    tractorActive,
    turnYaw
  };
}

/**
 * Combines keyboard keys, touch pad vector, and optional gamepad into camera-relative
 * PLANET_SURFACE drive controls (W always flies forward into the view horizon!).
 * When `steerWithAD` is true (keyboard-only / non-mouselook mode):
 *   - A/D (and Left/Right) smoothly turn probe & chase camera yaw
 *   - Q/E sidestep-strafe left/right
 * When `steerWithAD` is false (right-drag / pointer-lock mouselook):
 *   - A/D (and Left/Right) strafe camera-left/right
 *   - Q/E optionally turn yaw
 */
export function computeSurfaceDriveInput({
  keys = null,
  touchThrustVec = [0, 0, 0],
  touchBoost = false,
  touchBrake = false,
  gamepad = null,
  cameraYawRad = 0,
  steerWithAD = false
} = {}) {
  let strafe = finiteOrZero(touchThrustVec?.[0]);
  let throttle = -finiteOrZero(touchThrustVec?.[2]);
  let ascend = finiteOrZero(touchThrustVec?.[1]);
  let turnYaw = 0;
  if (hasKey(keys, 'KeyW') || hasKey(keys, 'ArrowUp')) throttle += 1;
  if (hasKey(keys, 'KeyS') || hasKey(keys, 'ArrowDown')) throttle -= 1;
  if (steerWithAD) {
    if (hasKey(keys, 'KeyA') || hasKey(keys, 'ArrowLeft')) turnYaw += 1;
    if (hasKey(keys, 'KeyD') || hasKey(keys, 'ArrowRight')) turnYaw -= 1;
    if (hasKey(keys, 'KeyQ')) strafe -= 1;
    if (hasKey(keys, 'KeyE')) strafe += 1;
  } else {
    if (hasKey(keys, 'KeyA') || hasKey(keys, 'ArrowLeft')) strafe -= 1;
    if (hasKey(keys, 'KeyD') || hasKey(keys, 'ArrowRight')) strafe += 1;
    turnYaw = (hasKey(keys, 'KeyQ') ? 1 : 0) - (hasKey(keys, 'KeyE') ? 1 : 0);
  }
  if (hasKey(keys, 'Space')) ascend += 1;
  if (hasKey(keys, 'KeyC')) ascend -= 1;
  if (gamepad?.connected) {
    strafe += finiteOrZero(gamepad.strafe);
    throttle += finiteOrZero(gamepad.thrust);
    ascend += finiteOrZero(gamepad.ascend);
  }
  const boost = Boolean(
    touchBoost
    || hasKey(keys, 'ShiftLeft')
    || hasKey(keys, 'ShiftRight')
    || (gamepad?.warpBoost > 0.3)
  );
  const brake = Boolean(
    touchBrake
    || hasKey(keys, 'KeyX')
    || hasKey(keys, 'ControlLeft')
    || hasKey(keys, 'ControlRight')
    || (gamepad?.brake > 0.3)
  );
  const hLen = Math.hypot(strafe, throttle);
  const normRight = hLen > 1 ? strafe / hLen : strafe;
  const normFwd = hLen > 1 ? throttle / hLen : throttle;
  const yaw = finiteOrZero(cameraYawRad);
  const sy = Math.sin(yaw);
  const cy = Math.cos(yaw);
  // Camera sits at (+sin(yaw), +cos(yaw)) looking toward (-sin(yaw), -cos(yaw))
  const worldX = normRight * cy - normFwd * sy;
  const worldZ = -normRight * sy - normFwd * cy;
  return {
    strafe,
    throttle,
    worldX,
    worldZ,
    ascend,
    boost,
    brake,
    turnYaw,
    hasHorizontalInput: strafe !== 0 || throttle !== 0,
    steeringActive: turnYaw !== 0
  };
}

/**
 * Returns logarithmic camera wheel-zoom bounds [log10 m] for the active game phase.
 */
export function getWheelZoomBoundsForPhase(phase) {
  // Stay inside each layer's fully visible band while its simulation runs.
  if (phase === GAME_PHASES.BIG_BANG) {
    return { minLog10: 23, maxLog10: 25.4 };
  }
  if (phase === GAME_PHASES.NEBULAR_GENESIS) {
    return { minLog10: 10.6, maxLog10: 15.2 };
  }
  if (phase === GAME_PHASES.GALAXY_SELECT) {
    return { minLog10: 17.5, maxLog10: 25.4 };
  }
  if (phase === GAME_PHASES.WORKSHOP_BUILD) {
    return { minLog10: 0.45, maxLog10: 2.2 };
  }
  if (phase === GAME_PHASES.PLANET_SURFACE) {
    // 1:1 match to distSurf [5.5 m .. 42.0 m] (CAM_DIST=18, WORLD_VIEW_SPAN=16) -> zero deadzone!
    return { minLog10: 0.69, maxLog10: 1.58 };
  }
  return { minLog10: 0.65, maxLog10: 17.2 };
}

/**
 * Converts a two-finger touch pinch distance delta [px] into a camera wheel deltaY.
 * Spreading fingers apart (cur > prev) yields negative deltaY (zoom IN).
 */
export function computePinchZoomDelta(prevDistPx, curDistPx, gain = 1.6) {
  const prev = Number(prevDistPx);
  const cur = Number(curDistPx);
  if (!Number.isFinite(prev) || !Number.isFinite(cur) || prev <= 4 || cur <= 4) return 0;
  return clamp((prev - cur) * (Number(gain) || 1.6), -220, 220);
}

/**
 * Returns the Workshop local camera target offset. On portrait mobile screens
 * (<= 900px) shifts the target downward so the 3D craft rises clearly above the drawer.
 */
export function computeWorkshopCameraTarget(viewportWidthPx, workshopMode) {
  if (workshopMode && Number(viewportWidthPx) > 0 && Number(viewportWidthPx) <= 900) {
    return [0, -0.85, 0];
  }
  return [0, 0, 0];
}

/**
 * Computes view-projection matrices for Workshop ray-AABB part picking in local craft space.
 */
export function computeWorkshopCameraMatrices(camNow, aspect, target = camNow?.target ?? [0, 0, 0]) {
  const dist = clamp(Number(camNow?.distance ?? camNow?.workshopCamDistM) || 8.0, 2.5, 450.0);
  const yaw = finiteOrZero(camNow?.yaw);
  const pitch = finiteOrZero(camNow?.pitch);
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const tx = finiteOrZero(target?.[0]);
  const ty = finiteOrZero(target?.[1]);
  const tz = finiteOrZero(target?.[2]);
  const safeTarget = [tx, ty, tz];
  const safeAspect = Number.isFinite(Number(aspect)) && Number(aspect) > 0.05 ? Number(aspect) : 16 / 9;
  const eye = [tx + dist * cp * sy, ty + dist * sp, tz + dist * cp * cy];
  const proj = mat4Perspective(Number(camNow?.fovYRad) || 0.84, safeAspect, 0.05, 500.0);
  const view = mat4LookAt(eye, safeTarget, [0, 1, 0]);
  const vp = mat4Mul(proj, view);
  return { eye, target: safeTarget, vp };
}
