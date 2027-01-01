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

/**
 * Combines keyboard keys, touch pad thrust vector, and optional gamepad state
 * into a unified space-flight control snapshot for PROBE_PLAY.
 */
export function computeSpaceFlightInput({
  keys = null,
  touchThrustVec = [0, 0, 0],
  touchBoost = false,
  gamepad = null
} = {}) {
  let tx = Number(touchThrustVec?.[0]) || 0;
  let ty = Number(touchThrustVec?.[1]) || 0;
  let tz = Number(touchThrustVec?.[2]) || 0;
  if (hasKey(keys, 'KeyW') || hasKey(keys, 'ArrowUp')) tz -= 1;
  if (hasKey(keys, 'KeyS') || hasKey(keys, 'ArrowDown')) tz += 1;
  if (hasKey(keys, 'KeyA') || hasKey(keys, 'ArrowLeft')) tx -= 1;
  if (hasKey(keys, 'KeyD') || hasKey(keys, 'ArrowRight')) tx += 1;
  if (hasKey(keys, 'Space')) ty += 1;
  if (hasKey(keys, 'KeyC')) ty -= 1;
  if (gamepad?.connected) {
    tx += Number(gamepad.strafe) || 0;
    tz -= Number(gamepad.thrust) || 0;
    ty += Number(gamepad.ascend) || 0;
  }
  const braking = Boolean(hasKey(keys, 'ControlLeft') || (gamepad?.brake > 0.3));
  const boost = Boolean(
    touchBoost
    || hasKey(keys, 'ShiftLeft')
    || hasKey(keys, 'ShiftRight')
    || (gamepad?.warpBoost > 0.3)
  );
  const tractorActive = Boolean(gamepad?.connected && gamepad?.tractor);
  return {
    thrustVec: [tx, ty, tz],
    hasManualThrust: tx !== 0 || ty !== 0 || tz !== 0,
    braking,
    boost,
    tractorActive
  };
}

/**
 * Combines keyboard keys and touch pad vector into PLANET_SURFACE drive controls.
 */
export function computeSurfaceDriveInput({
  keys = null,
  touchThrustVec = [0, 0, 0],
  touchBoost = false
} = {}) {
  let strafe = Number(touchThrustVec?.[0]) || 0;
  let throttle = -(Number(touchThrustVec?.[2]) || 0);
  let ascend = Number(touchThrustVec?.[1]) || 0;
  if (hasKey(keys, 'KeyA') || hasKey(keys, 'ArrowLeft')) strafe -= 1;
  if (hasKey(keys, 'KeyD') || hasKey(keys, 'ArrowRight')) strafe += 1;
  if (hasKey(keys, 'KeyW') || hasKey(keys, 'ArrowUp')) throttle += 1;
  if (hasKey(keys, 'KeyS') || hasKey(keys, 'ArrowDown')) throttle -= 1;
  if (hasKey(keys, 'Space')) ascend += 1;
  if (hasKey(keys, 'KeyC')) ascend -= 1;
  const boost = Boolean(touchBoost || hasKey(keys, 'ShiftLeft') || hasKey(keys, 'ShiftRight'));
  return { strafe, throttle, ascend, boost };
}

/**
 * Returns logarithmic camera wheel-zoom bounds [log10 m] for the active game phase.
 */
export function getWheelZoomBoundsForPhase(phase) {
  if (phase === GAME_PHASES.GALAXY_SELECT) {
    return { minLog10: 17.5, maxLog10: 25.4 };
  }
  if (phase === GAME_PHASES.WORKSHOP_BUILD) {
    return { minLog10: 0.45, maxLog10: 2.2 };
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
export function computeWorkshopCameraMatrices(camNow, aspect, target = [0, 0, 0]) {
  const dist = clamp(Number(camNow?.workshopCamDistM) || 8.0, 2.5, 450.0);
  const cy = Math.cos(Number(camNow?.yaw) || 0);
  const sy = Math.sin(Number(camNow?.yaw) || 0);
  const cp = Math.cos(Number(camNow?.pitch) || 0);
  const sp = Math.sin(Number(camNow?.pitch) || 0);
  const tx = Number(target?.[0]) || 0;
  const ty = Number(target?.[1]) || 0;
  const tz = Number(target?.[2]) || 0;
  const safeTarget = [tx, ty, tz];
  const eye = [tx + dist * cp * sy, ty + dist * sp, tz + dist * cp * cy];
  const proj = mat4Perspective(Number(camNow?.fovYRad) || 0.84, aspect, 0.05, 500.0);
  const view = mat4LookAt(eye, safeTarget, [0, 1, 0]);
  const vp = mat4Mul(proj, view);
  return { eye, target: safeTarget, vp };
}
