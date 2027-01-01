// Continuous 40-OOM True-Scale Camera & Floating-Origin Projection Core.
// Drives seamless exponential zoom & zero-hard-cut crossfades across:
//   L0 Cosmic Web (10^25 m) <-> L1 Spiral Galaxy (10^21 m)
//     <-> L2 Nebular Genesis / True-Scale Solar System (10^12 m)
//     <-> L4 Planetary Globe (~5.4 * R_planet) <-> 4 m VNProbe & Workshop (~6..12 m)
import { clamp } from './deterministicRng.js';

export const WORLD_VIEW_SPAN = 16.0;
export const CAM_DIST_CHART = 18.0;
export const CAM_FOV_Y_RAD = 0.84;

export const KPC_M = 3.085677581491367e19;
export const MPC_M = 3.085677581491367e22;
export const GAL_UNIT_M = 1.65 * KPC_M; // matches radiusGal * 1.65 kpc in galaxySim / HUD

export const LOG10_SPAN_MIN = -15.0;
export const LOG10_SPAN_MAX = 26.8;

export function smoothstep(edge0, edge1, x) {
  if (edge1 === edge0) return x >= edge1 ? 1.0 : 0.0;
  const t = clamp((x - edge0) / (edge1 - edge0), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}

export function smootherstep(t) {
  const u = clamp(t, 0.0, 1.0);
  return u * u * u * (u * (u * 6.0 - 15.0) + 10.0);
}

export function bandWeight(x, in0, in1, out0, out1) {
  return smoothstep(in0, in1, x) * (1.0 - smoothstep(out0, out1, x));
}

export function wrapPeriodicMpc(deltaMpc, boxLengthMpc) {
  const d = Number(deltaMpc) || 0;
  const L = Number(boxLengthMpc) || 0;
  if (!(L > 0)) return d;
  return d - Math.floor(d / L + 0.5) * L;
}

/**
 * Scale-invariant comfortable whole-body framing across 0.25 km asteroids -> 100 R_sun stars.
 * Matches ULG2 `ulgUniversesDemo.js` (`WORLD_VIEW_SPAN = 16.0`, `CAM_DIST = 18.0`, `fovY = 0.84`).
 */
export function idealBodyFramingLog10Span(bodySpec) {
  const isStar = Boolean(bodySpec?.isStar);
  const rKm = Math.max(0.05, Number(bodySpec?.radiusKm) || (isStar ? 696340 : 6371));
  const rMeters = rKm * 1000;
  if (isStar) {
    return clamp(Math.log10(rMeters * 6.8), LOG10_SPAN_MIN, LOG10_SPAN_MAX);
  }
  if (bodySpec?.ringed) {
    const outerKm = Math.max(rKm * 2.2, Number(bodySpec?.ringOuterKm) || (rKm * 2.45));
    return clamp(Math.log10(outerKm * 1000 * 3.1), LOG10_SPAN_MIN, LOG10_SPAN_MAX);
  }
  return clamp(Math.log10(rMeters * 5.4), LOG10_SPAN_MIN, LOG10_SPAN_MAX);
}

/**
 * Simultaneous multi-layer crossfade weights so ZERO transitions hard-cut between scales.
 */
export function computeScaleBlendWeights(log10SpanM, {
  nebulaActive = false,
  nebulaFade = 1.0,
  systemActive = false,
  workshopActive = false
} = {}) {
  const span = Number(log10SpanM) || 0;
  const cosmo = smoothstep(20.6, 22.3, span);
  const galaxy = bandWeight(span, 15.4, 16.8, 22.0, 23.4);
  const galaxySkyBackdrop = (1.0 - smoothstep(15.4, 16.8, span)) * smoothstep(-4.0, 2.0, span);
  const nebula = nebulaActive ? bandWeight(span, 9.2, 10.6, 15.2, 16.6) * clamp(nebulaFade, 0.0, 1.0) : 0.0;
  const system = systemActive ? bandWeight(span, -1.0, 0.2, 15.2, 16.6) : 0.0;
  const workshopProbe = workshopActive ? smoothstep(2.65, 1.75, span) : 0.0;
  return Object.freeze({
    cosmo,
    galaxy,
    galaxySkyBackdrop,
    nebula,
    system,
    workshopProbe
  });
}

/**
 * Projects any true-scale physical body (`bodyPosM`, `bodyRadiusM` in f64 SI meters) into
 * the camera-centered f32 chart (`chartScaleM = spanM / WORLD_VIEW_SPAN`).
 *
 * Beyond `shellStart` chart units from the eye, applies a C1-continuous angular-preserving
 * radial compression:
 *   dShell = shellStart + shellStart * (1 - shellStart / dChart)
 * so:
 *   - `dShell(shellStart) === shellStart`, `dShell'(shellStart) === 1`
 *   - `radiusChart / dShell === trueRadiusChart / dChart` (exact angular diameter!)
 *   - Distant stars/planets at 1..50 AU never clip past `far = 900` even when viewing a 4 m probe!
 * Also returns the exact f64 unit sunlight vector computed BEFORE shell scaling.
 */
export function projectTrueScaleBodyToChart(
  bodyPosM,
  bodyRadiusM,
  focusWorldM,
  eyeChart,
  chartScaleM,
  {
    starPosM = [0, 0, 0],
    shellStart = 120.0
  } = {}
) {
  const safeScale = Math.max(1e-30, Number(chartScaleM) || 1.0);
  const invScale = 1.0 / safeScale;

  const bx = Number(bodyPosM?.[0]) || 0;
  const by = Number(bodyPosM?.[1]) || 0;
  const bz = Number(bodyPosM?.[2]) || 0;
  const fx = Number(focusWorldM?.[0]) || 0;
  const fy = Number(focusWorldM?.[1]) || 0;
  const fz = Number(focusWorldM?.[2]) || 0;

  const rx = (bx - fx) * invScale;
  const ry = (by - fy) * invScale;
  const rz = (bz - fz) * invScale;

  // Exact f64 unit direction toward host star computed prior to any shell compression
  const lsx = (Number(starPosM?.[0]) || 0) - bx;
  const lsy = (Number(starPosM?.[1]) || 0) - by;
  const lsz = (Number(starPosM?.[2]) || 0) - bz;
  const lLen = Math.hypot(lsx, lsy, lsz);
  const lightDir = lLen > 1e-6
    ? [lsx / lLen, lsy / lLen, lsz / lLen]
    : [0.62, 0.55, 0.55];

  const ex = Number(eyeChart?.[0]) || 0;
  const ey = Number(eyeChart?.[1]) || 0;
  const ez = Number(eyeChart?.[2]) || 0;
  const dx = rx - ex;
  const dy = ry - ey;
  const dz = rz - ez;
  const dChart = Math.hypot(dx, dy, dz);

  const trueRadiusChart = Math.max(0.0, Number(bodyRadiusM) || 0) * invScale;
  const sStart = Math.max(1.0, Number(shellStart) || 120.0);

  let posChart;
  let radiusChart;
  let shellScale = 1.0;

  if (dChart > sStart && dChart > 1e-12) {
    const dShell = sStart + sStart * (1.0 - sStart / dChart);
    shellScale = dShell / dChart;
    posChart = [
      ex + dx * shellScale,
      ey + dy * shellScale,
      ez + dz * shellScale
    ];
    radiusChart = trueRadiusChart * shellScale;
  } else {
    posChart = [rx, ry, rz];
    radiusChart = trueRadiusChart;
  }

  return {
    posChart,
    radiusChart,
    trueDistChart: dChart,
    trueRadiusChart,
    shellScale,
    angularRadiusRad: Math.atan2(trueRadiusChart, Math.max(1e-12, dChart)),
    lightDir
  };
}

/**
 * Guarantees strictly monotonic, non-overlapping depth-buffer ordering for distant
 * angular-preserving shells (`trueDistChart > shellStart`) while keeping every body's
 * angular radius (`radiusChart / dSlot`) mathematically identical.
 */
export function assignNonOverlappingDistantShells(entries, eyeChart, {
  shellStart = 120.0,
  maxShellDist = 780.0
} = {}) {
  if (!Array.isArray(entries) || entries.length === 0) return entries;
  const ex = Number(eyeChart?.[0]) || 0;
  const ey = Number(eyeChart?.[1]) || 0;
  const ez = Number(eyeChart?.[2]) || 0;

  const distant = entries
    .filter((entry) => entry?.proj && entry.proj.trueDistChart > shellStart && (entry.projectedRadiusPx >= 0.3 || entry.isStar))
    .sort((a, b) => a.proj.trueDistChart - b.proj.trueDistChart);

  let cursorBack = Math.max(1.0, Number(shellStart) || 120.0);
  const maxD = Math.max(cursorBack + 10.0, Number(maxShellDist) || 780.0);

  for (let i = 0; i < distant.length; i += 1) {
    const entry = distant[i];
    const p = entry.proj.posChart;
    const dx = p[0] - ex;
    const dy = p[1] - ey;
    const dz = p[2] - ez;
    const dCur = Math.hypot(dx, dy, dz);
    const ang = Math.min(0.65, entry.proj.trueRadiusChart / Math.max(1e-12, entry.proj.trueDistChart));
    const ext = Math.max(1.15, Number(entry.extentRatio) || 1.15);
    const dNeeded = (cursorBack + 2.0) / Math.max(0.12, 1.0 - ang * ext);
    const dSlot = Math.min(maxD, Math.max(dCur, dNeeded));
    if (dSlot > dCur + 1e-6 && dCur > 1e-6) {
      const mul = dSlot / dCur;
      entry.proj.posChart = [
        ex + dx * mul,
        ey + dy * mul,
        ez + dz * mul
      ];
      entry.proj.radiusChart *= mul;
      entry.proj.shellScale *= mul;
    }
    cursorBack = Math.max(cursorBack, dSlot * (1.0 + ang * ext));
  }
  return entries;
}

/**
 * Estimates screen-space radius in pixels for a sphere at `posChart` with `radiusChart`.
 */
export function estimateProjectedRadiusPx(radiusChart, distChart, viewportHeightPx, fovYRad = CAM_FOV_Y_RAD) {
  const d = Math.max(1e-9, Number(distChart) || 1e-9);
  const tanHalf = Math.tan(Math.max(0.05, fovYRad) * 0.5);
  return (Math.max(0, Number(radiusChart) || 0) / (d * tanHalf)) * (viewportHeightPx * 0.5);
}

/**
 * Smooth continuous 40-OOM camera controller with quintic ease-in-out flights,
 * f64 floating-origin focus tracking, and manual drag/wheel interruption without snaps.
 */
export function createContinuousCameraController({
  initialLog10SpanM = 24.6,
  initialYaw = 0.55,
  initialPitch = 0.44,
  initialCenterBlend = 0,
  initialFocusM = [0, 0, 0]
} = {}) {
  const initSpanNum = Number(initialLog10SpanM);
  let log10SpanM = clamp(Number.isFinite(initSpanNum) ? initSpanNum : 24.6, LOG10_SPAN_MIN, LOG10_SPAN_MAX);
  let targetLog10SpanM = log10SpanM;
  let yaw = Number(initialYaw) || 0;
  let targetYaw = yaw;
  const initPitchNum = Number(initialPitch);
  let pitch = clamp(Number.isFinite(initPitchNum) ? initPitchNum : 0.44, -1.42, 1.42);
  let targetPitch = pitch;
  let centerBlend = clamp(Number(initialCenterBlend) || 0, 0, 1);
  let targetCenterBlend = centerBlend;
  let focusWorldM = [
    Number(initialFocusM?.[0]) || 0,
    Number(initialFocusM?.[1]) || 0,
    Number(initialFocusM?.[2]) || 0
  ];
  let targetFocusWorldM = [...focusWorldM];
  let flight = null;

  function cancelFlight({ keepCurrentTargets = true } = {}) {
    if (!flight) return;
    flight = null;
    if (keepCurrentTargets) {
      targetLog10SpanM = log10SpanM;
      targetYaw = yaw;
      targetPitch = pitch;
      targetCenterBlend = log10SpanM < 23.0 ? 0.0 : centerBlend;
      targetFocusWorldM = [...focusWorldM];
    }
  }

  function flyTo({
    log10SpanM: toSpan,
    yaw: toYaw,
    pitch: toPitch,
    centerBlend: toCenterBlend,
    focusWorldM: toFocus,
    durationS = 1.6,
    onArrive = null
  } = {}) {
    const startSpan = log10SpanM;
    const endSpan = toSpan !== undefined
      ? clamp(Number(toSpan), LOG10_SPAN_MIN, LOG10_SPAN_MAX)
      : (flight ? flight.endSpan : startSpan);
    const startYaw = yaw;
    let endYaw = toYaw !== undefined ? Number(toYaw) : startYaw;
    // Take shortest angular arc when yaw target is specified
    if (toYaw !== undefined) {
      let diff = (endYaw - startYaw) % (Math.PI * 2);
      if (diff > Math.PI) diff -= Math.PI * 2;
      if (diff < -Math.PI) diff += Math.PI * 2;
      endYaw = startYaw + diff;
    }
    const startPitch = pitch;
    const endPitch = toPitch !== undefined
      ? clamp(Number(toPitch), -1.42, 1.42)
      : (flight ? flight.endPitch : startPitch);
    const startCenterBlend = centerBlend;
    const endCenterBlend = toCenterBlend !== undefined
      ? clamp(Number(toCenterBlend), 0, 1)
      : (endSpan < 23.0 ? 0.0 : targetCenterBlend);
    const startFocus = [...focusWorldM];
    const endFocus = Array.isArray(toFocus)
      ? [Number(toFocus[0]) || 0, Number(toFocus[1]) || 0, Number(toFocus[2]) || 0]
      : [...startFocus];

    targetLog10SpanM = endSpan;
    targetYaw = endYaw;
    targetPitch = endPitch;
    targetCenterBlend = endCenterBlend;
    targetFocusWorldM = [...endFocus];

    flight = {
      elapsedS: 0,
      durationS: Math.max(0.08, Number(durationS) || 1.6),
      startSpan,
      endSpan,
      startYaw,
      endYaw,
      startPitch,
      endPitch,
      startCenterBlend,
      endCenterBlend,
      startFocus,
      endFocus,
      trackFocusDynamically: !Array.isArray(toFocus),
      onArrive: typeof onArrive === 'function' ? onArrive : null
    };
  }

  function setTrackedFocusWorldM(posM, { immediate = false } = {}) {
    const nx = Number(posM?.[0]) || 0;
    const ny = Number(posM?.[1]) || 0;
    const nz = Number(posM?.[2]) || 0;
    targetFocusWorldM = [nx, ny, nz];
    if (flight) {
      flight.endFocus = [nx, ny, nz];
    }
    if (immediate) {
      focusWorldM = [nx, ny, nz];
    }
  }

  function setLog10SpanImmediate(nextSpan) {
    flight = null;
    const nextNum = Number(nextSpan);
    log10SpanM = clamp(Number.isFinite(nextNum) ? nextNum : log10SpanM, LOG10_SPAN_MIN, LOG10_SPAN_MAX);
    targetLog10SpanM = log10SpanM;
  }

  function orbit(dYawRad, dPitchRad, { minPitch = -1.42, maxPitch = 1.42 } = {}) {
    const lo = clamp(Number.isFinite(Number(minPitch)) ? Number(minPitch) : -1.42, -1.42, 1.42);
    const hi = clamp(Number.isFinite(Number(maxPitch)) ? Number(maxPitch) : 1.42, lo, 1.42);
    if (flight) {
      flight.endYaw += Number(dYawRad) || 0;
      flight.startYaw += Number(dYawRad) || 0;
      flight.endPitch = clamp(flight.endPitch + (Number(dPitchRad) || 0), lo, hi);
      flight.startPitch = clamp(flight.startPitch + (Number(dPitchRad) || 0), lo, hi);
    }
    yaw += Number(dYawRad) || 0;
    targetYaw = yaw;
    pitch = clamp(pitch + (Number(dPitchRad) || 0), lo, hi);
    targetPitch = pitch;
  }

  function applyWheelDelta(deltaY, { minLog10 = 0.45, maxLog10 = 26.6 } = {}) {
    if (flight) cancelFlight({ keepCurrentTargets: true });
    targetLog10SpanM = clamp(targetLog10SpanM + (Number(deltaY) || 0) * 0.0014, minLog10, maxLog10);
  }

  function getSnapshot() {
    const spanM = Math.pow(10, log10SpanM);
    const chartScaleM = spanM / WORLD_VIEW_SPAN;
    const cosP = Math.cos(pitch);
    const sinP = Math.sin(pitch);
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const dir = [cosP * sinY, sinP, cosP * cosY];
    const eyeDist = CAM_DIST_CHART * (1.0 - centerBlend);
    const tgtDist = CAM_DIST_CHART * centerBlend;
    const eyeChart = [dir[0] * eyeDist, dir[1] * eyeDist, dir[2] * eyeDist];
    const targetChart = [-dir[0] * tgtDist, -dir[1] * tgtDist, -dir[2] * tgtDist];
    return {
      log10SpanM,
      targetLog10SpanM,
      spanM,
      chartScaleM,
      eyeChart,
      targetChart,
      camDistChart: CAM_DIST_CHART,
      fovYRad: CAM_FOV_Y_RAD,
      workshopCamDistM: CAM_DIST_CHART * chartScaleM,
      yaw,
      pitch,
      centerBlend,
      focusWorldM: [...focusWorldM],
      isFlying: Boolean(flight)
    };
  }

  function step(dtS = 1 / 60, smoothRate = 7.5) {
    const dt = Math.max(0, Math.min(0.1, Number(dtS) || 0));
    if (flight) {
      flight.elapsedS += dt;
      const u = clamp(flight.elapsedS / flight.durationS, 0.0, 1.0);
      const e = smootherstep(u);
      log10SpanM = flight.startSpan + (flight.endSpan - flight.startSpan) * e;
      yaw = flight.startYaw + (flight.endYaw - flight.startYaw) * e;
      pitch = flight.startPitch + (flight.endPitch - flight.startPitch) * e;
      centerBlend = flight.startCenterBlend + (flight.endCenterBlend - flight.startCenterBlend) * e;
      if (flight.trackFocusDynamically) {
        // Blend smoothly in f64 from flight.startFocus straight onto the LIVE targetFocusWorldM
        // so at u=1.0 focusWorldM equals targetFocusWorldM to exact IEEE-754 precision!
        const fe = Math.min(1.0, Math.pow(u, 0.45));
        focusWorldM = [
          flight.startFocus[0] + (targetFocusWorldM[0] - flight.startFocus[0]) * fe,
          flight.startFocus[1] + (targetFocusWorldM[1] - flight.startFocus[1]) * fe,
          flight.startFocus[2] + (targetFocusWorldM[2] - flight.startFocus[2]) * fe
        ];
      } else {
        focusWorldM = [
          flight.startFocus[0] + (flight.endFocus[0] - flight.startFocus[0]) * e,
          flight.startFocus[1] + (flight.endFocus[1] - flight.startFocus[1]) * e,
          flight.startFocus[2] + (flight.endFocus[2] - flight.startFocus[2]) * e
        ];
      }
      if (u >= 1.0) {
        focusWorldM = [...targetFocusWorldM];
        const cb = flight.onArrive;
        flight = null;
        if (cb) cb();
      }
    } else {
      const k = 1.0 - Math.exp(-smoothRate * dt);
      log10SpanM += (targetLog10SpanM - log10SpanM) * k;
      yaw += (targetYaw - yaw) * k;
      pitch += (targetPitch - pitch) * k;
      if (log10SpanM < 22.8 && targetCenterBlend > 0) {
        targetCenterBlend = 0.0;
      }
      centerBlend += (targetCenterBlend - centerBlend) * k;
      // Lock focusWorldM directly onto live target so moving planets & 4 m probes never lag out of frame!
      focusWorldM = [...targetFocusWorldM];
    }
    return getSnapshot();
  }

  return Object.freeze({
    flyTo,
    cancelFlight,
    setTrackedFocusWorldM,
    setLog10SpanImmediate,
    orbit,
    applyWheelDelta,
    step,
    getSnapshot
  });
}
