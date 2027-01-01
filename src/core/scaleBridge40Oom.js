// 40-OOM double-precision floating-origin camera & scale chart bridge aligned with
// ULG2 Workshop's dyadic Schroeder scale ladder (`workshopUrlState.js`).
import {
  WORKSHOP_SCALE_MAX_M,
  WORKSHOP_SCALE_MIN_M,
  clampWorkshopScaleM,
  dyadicLevelToScaleM,
  getWorkshopSimDtBoundsForScale,
  scaleMToDyadicLevel,
  workshopScaleRegimeLabel
} from '@ulg/src/runtime/unified/workshopUrlState.js';
import { clamp } from './deterministicRng.js';

export function createScaleBridge40Oom({
  initialScaleM = 1e25,
  initialFocusM = [0, 0, 0],
  initialYaw = 0.65,
  initialPitch = 0.42
} = {}) {
  let workingScaleM = clampWorkshopScaleM(initialScaleM);
  let targetScaleM = workingScaleM;
  let focusWorldM = [
    Number(initialFocusM[0]) || 0,
    Number(initialFocusM[1]) || 0,
    Number(initialFocusM[2]) || 0
  ];
  let cameraYaw = Number(initialYaw) || 0;
  let cameraPitch = clamp(Number(initialPitch) || 0, -1.48, 1.48);
  let cameraDistUnits = 2.65;

  function setTargetScaleM(nextScaleM, { immediate = false } = {}) {
    targetScaleM = clampWorkshopScaleM(nextScaleM);
    if (immediate) {
      workingScaleM = targetScaleM;
    }
    return workingScaleM;
  }

  function zoomByLog10Delta(deltaLog10, { immediate = false } = {}) {
    const nextLog = Math.log10(targetScaleM) + (Number(deltaLog10) || 0);
    const clampedLog = clamp(
      nextLog,
      Math.log10(WORKSHOP_SCALE_MIN_M),
      Math.log10(WORKSHOP_SCALE_MAX_M)
    );
    return setTargetScaleM(Math.pow(10, clampedLog), { immediate });
  }

  function setFocusWorldM(posM) {
    focusWorldM = [
      Number(posM?.[0]) || 0,
      Number(posM?.[1]) || 0,
      Number(posM?.[2]) || 0
    ];
  }

  function orbit(dYawRad, dPitchRad) {
    cameraYaw += Number(dYawRad) || 0;
    cameraPitch = clamp(cameraPitch + (Number(dPitchRad) || 0), -1.48, 1.48);
  }

  function step(dtS = 1 / 60, smoothRate = 6.0) {
    const dt = Math.max(0, Math.min(0.25, Number(dtS) || 0));
    const curLog = Math.log10(workingScaleM);
    const tgtLog = Math.log10(targetScaleM);
    const alpha = 1.0 - Math.exp(-smoothRate * dt);
    const nextLog = curLog + (tgtLog - curLog) * alpha;
    workingScaleM = clampWorkshopScaleM(Math.pow(10, nextLog));
    return getChart();
  }

  /**
   * Computes a camera-relative dyadic floating-origin chart in f64 so positions
   * spanning 10^-15 m .. 10^25 m map cleanly into ~O(1) f32 GPU coordinates
   * with zero catastrophic cancellation.
   */
  function getChart() {
    const dyadicLevel = scaleMToDyadicLevel(workingScaleM);
    const chartScaleM = dyadicLevelToScaleM(dyadicLevel);
    const dtBounds = getWorkshopSimDtBoundsForScale(workingScaleM);
    return Object.freeze({
      workingScaleM,
      targetScaleM,
      log10ScaleM: Math.log10(workingScaleM),
      dyadicLevel,
      chartScaleM,
      originWorldM: Object.freeze([...focusWorldM]),
      regimeLabel: workshopScaleRegimeLabel(workingScaleM),
      cameraYaw,
      cameraPitch,
      cameraDistUnits,
      dtBounds
    });
  }

  /**
   * Converts an absolute f64 world position (m) into jitter-free f32 chart space.
   */
  function worldToChartLocal(worldPosM) {
    const chart = getChart();
    const inv = 1.0 / chart.chartScaleM;
    return [
      ((Number(worldPosM[0]) || 0) - focusWorldM[0]) * inv,
      ((Number(worldPosM[1]) || 0) - focusWorldM[1]) * inv,
      ((Number(worldPosM[2]) || 0) - focusWorldM[2]) * inv
    ];
  }

  /**
   * Inverse mapping from chart-local coordinates back to f64 world meters.
   */
  function chartLocalToWorld(localPos) {
    const chart = getChart();
    const s = chart.chartScaleM;
    return [
      focusWorldM[0] + (Number(localPos[0]) || 0) * s,
      focusWorldM[1] + (Number(localPos[1]) || 0) * s,
      focusWorldM[2] + (Number(localPos[2]) || 0) * s
    ];
  }

  function getCameraBasisAndEye() {
    const cosP = Math.cos(cameraPitch);
    const sinP = Math.sin(cameraPitch);
    const cosY = Math.cos(cameraYaw);
    const sinY = Math.sin(cameraYaw);
    const dir = [cosP * sinY, sinP, cosP * cosY];
    const distLocal = (workingScaleM / dyadicLevelToScaleM(scaleMToDyadicLevel(workingScaleM))) * cameraDistUnits;
    const eyeLocal = [dir[0] * distLocal, dir[1] * distLocal, dir[2] * distLocal];
    return {
      eyeLocal,
      targetLocal: [0, 0, 0],
      distLocal,
      direction: dir
    };
  }

  return Object.freeze({
    setTargetScaleM,
    zoomByLog10Delta,
    setFocusWorldM,
    orbit,
    step,
    getChart,
    worldToChartLocal,
    chartLocalToWorld,
    getCameraBasisAndEye
  });
}
