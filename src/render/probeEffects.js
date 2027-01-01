// Pure, zero-DOM builders for VNProbe harvesting beams, child-probe beams,
// and Lorentz / nuclear-electric thruster exhaust plumes in 40-OOM chart space.

/**
 * Builds the 5-strand oscillating helical plasma beam (`14`-float line segments)
 * and 8 returning ore droplets tinted by the target body's accessible chemistry.
 */
export function buildSpaceMiningBeamPrimitives({
  startPt = [0, 0, 0],
  surfacePt = [0, 0, 1],
  beamRgb = [0.25, 0.96, 1.0],
  timeS = 0
} = {}) {
  const r = Number.isFinite(Number(beamRgb?.[0])) ? Number(beamRgb[0]) : 0.25;
  const g = Number.isFinite(Number(beamRgb?.[1])) ? Number(beamRgb[1]) : 0.96;
  const b = Number.isFinite(Number(beamRgb?.[2])) ? Number(beamRgb[2]) : 1.0;
  const altR = Math.min(1.0, r * 0.45 + 0.55);
  const altG = Math.min(1.0, g * 0.45 + 0.55);
  const altB = Math.min(1.0, b * 0.45 + 0.55);

  const lineVerts = [];
  const segs = 12;
  const dx = surfacePt[0] - startPt[0];
  const dy = surfacePt[1] - startPt[1];
  const dz = surfacePt[2] - startPt[2];

  for (let sIdx = 0; sIdx < 5; sIdx += 1) {
    const phaseOff = (sIdx / 5) * Math.PI * 2 + timeS * 5.0;
    const amp = sIdx === 0 ? 0 : 0.14;
    const colR = sIdx % 2 === 0 ? r : altR;
    const colG = sIdx % 2 === 0 ? g : altG;
    const colB = sIdx % 2 === 0 ? b : altB;
    for (let k = 0; k < segs; k += 1) {
      const u0 = k / segs;
      const u1 = (k + 1) / segs;
      const o0 = Math.sin(u0 * 10 + phaseOff) * amp;
      const o1 = Math.sin(u1 * 10 + phaseOff) * amp;
      lineVerts.push(
        startPt[0] + dx * u0 + o0,
        startPt[1] + dy * u0 + o0 * 0.6,
        startPt[2] + dz * u0,
        colR, colG, colB, 0.95,
        startPt[0] + dx * u1 + o1,
        startPt[1] + dy * u1 + o1 * 0.6,
        startPt[2] + dz * u1,
        colR, colG, colB, 0.90
      );
    }
  }

  const spheres = [];
  const primaryRgb = [r, g, b];
  const secondaryRgb = [Math.min(1.0, r * 0.4 + 0.6), Math.min(1.0, g * 0.4 + 0.6), Math.min(1.0, b * 0.4 + 0.6)];
  for (let k = 0; k < 8; k += 1) {
    const frac = ((timeS * 1.4) + k / 8) % 1.0;
    spheres.push({
      pos: [
        surfacePt[0] - dx * frac,
        surfacePt[1] - dy * frac,
        surfacePt[2] - dz * frac
      ],
      radius: 0.09 + (k % 2) * 0.04,
      color0: k % 2 === 0 ? primaryRgb : secondaryRgb,
      color1: primaryRgb,
      kind: 0,
      emissive: 1.5,
      seed: k
    });
  }

  return { lineVerts, spheres };
}

/**
 * Builds a single front-surface-terminated mining beam for an autonomous Child VNProbe,
 * blending target chemistry 50/50 with gold so fleet beams read distinctly from the player's.
 */
export function buildChildProbeBeamPrimitives({
  cpPosChart = [0, 0, 0],
  targetPosChart = [0, 0, 1],
  targetRadiusChart = 0,
  beamRgb = [0.35, 0.92, 1.0]
} = {}) {
  const bx = targetPosChart[0] - cpPosChart[0];
  const by = targetPosChart[1] - cpPosChart[1];
  const bz = targetPosChart[2] - cpPosChart[2];
  const bDist = Math.hypot(bx, by, bz) || 1;
  const surfDist = Math.max(0.5, bDist - (Number(targetRadiusChart) || 0) * 1.03);
  const invD = 1.0 / bDist;
  const endPt = [
    cpPosChart[0] + bx * invD * surfDist,
    cpPosChart[1] + by * invD * surfDist,
    cpPosChart[2] + bz * invD * surfDist
  ];
  const r = Number.isFinite(Number(beamRgb?.[0])) ? Number(beamRgb[0]) : 0.35;
  const g = Number.isFinite(Number(beamRgb?.[1])) ? Number(beamRgb[1]) : 0.92;
  const b = Number.isFinite(Number(beamRgb?.[2])) ? Number(beamRgb[2]) : 1.0;
  const cR = 0.5 * (r + 1.0);
  const cG = 0.5 * (g + 0.86);
  const cB = 0.5 * (b + 0.36);

  return {
    endPt,
    lineVerts: [
      cpPosChart[0], cpPosChart[1], cpPosChart[2], cR, cG, cB, 0.92,
      endPt[0], endPt[1], endPt[2], r, g, b, 0.78
    ]
  };
}

/**
 * Builds a live Lorentz / nuclear-electric thruster exhaust plume opposing `thrustDir`.
 * Returns `null` when the probe is coasting/idle.
 */
export function buildThrusterPlumeOverlay({
  probePosChart = [0, 0, 0],
  thrustDir = [0, 0, 0],
  throttle = 0,
  nuclearPowerW = 0,
  meterToChart = 1,
  nozzleOffsetM = 1.12,
  fovParity = 1.0,
  headingYaw = null,
  timeS = 0
} = {}) {
  const clampedThrottle = Math.max(0, Math.min(1, Number(throttle) || 0));
  if (!(clampedThrottle > 0.05)) return null;
  const tx = Number(thrustDir?.[0]) || 0;
  const ty = Number(thrustDir?.[1]) || 0;
  const tz = Number(thrustDir?.[2]) || 0;
  const len = Math.hypot(tx, ty, tz);
  if (len < 0.01) return null;

  const ex = -tx / len;
  const ey = -ty / len;
  const ez = -tz / len;
  const isNuclear = Number(nuclearPowerW) > 1000;
  const m2c = Math.max(1e-6, Number(meterToChart) || 1);
  const safeFovParity = Math.max(0.5, Number(fovParity) || 1.0);
  const nozzleOffset = Math.max(0.4, Number(nozzleOffsetM) || 1.12) * safeFovParity * m2c;
  const shimmer = 0.94 + 0.06 * Math.sin((Number(timeS) || 0) * 28.0);
  const plumeLen = (isNuclear ? 2.6 : 1.85) * (0.55 + clampedThrottle * 0.95) * m2c * safeFovParity * shimmer;

  const hasHeading = headingYaw !== null && headingYaw !== undefined && Number.isFinite(Number(headingYaw));
  let nozzleChart;
  let pxDir;
  let pyDir;
  let pzDir;
  if (hasHeading) {
    const h = Number(headingYaw);
    const aftX = -Math.sin(h);
    const aftZ = -Math.cos(h);
    nozzleChart = [
      probePosChart[0] + aftX * nozzleOffset,
      probePosChart[1],
      probePosChart[2] + aftZ * nozzleOffset
    ];
    const horizMag = Math.sqrt(Math.max(0.0, 1.0 - ey * ey));
    pxDir = aftX * horizMag;
    pyDir = ey;
    pzDir = aftZ * horizMag;
  } else {
    pxDir = ex;
    pyDir = ey;
    pzDir = ez;
    nozzleChart = [
      probePosChart[0] + ex * nozzleOffset,
      probePosChart[1] + ey * nozzleOffset,
      probePosChart[2] + ez * nozzleOffset
    ];
  }
  const tipChart = [
    nozzleChart[0] + pxDir * plumeLen,
    nozzleChart[1] + pyDir * plumeLen,
    nozzleChart[2] + pzDir * plumeLen
  ];
  const colorRgb = isNuclear ? [0.68, 0.92, 1.0] : [0.36, 0.74, 1.0];

  // Perpendicular basis for faint 3D exhaust cone rays
  const upRef = Math.abs(pyDir) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  let px = pyDir * upRef[2] - pzDir * upRef[1];
  let py = pzDir * upRef[0] - pxDir * upRef[2];
  let pz = pxDir * upRef[1] - pyDir * upRef[0];
  const pLen = Math.hypot(px, py, pz) || 1;
  px /= pLen;
  py /= pLen;
  pz /= pLen;
  const spread = 0.24 * plumeLen;
  const lineVerts = [
    nozzleChart[0], nozzleChart[1], nozzleChart[2], 0.95, 0.98, 1.0, 0.90,
    tipChart[0], tipChart[1], tipChart[2], colorRgb[0], colorRgb[1], colorRgb[2], 0.05,
    nozzleChart[0], nozzleChart[1], nozzleChart[2], colorRgb[0], colorRgb[1], colorRgb[2], 0.65,
    tipChart[0] + px * spread, tipChart[1] + py * spread, tipChart[2] + pz * spread, colorRgb[0], colorRgb[1], colorRgb[2], 0.02,
    nozzleChart[0], nozzleChart[1], nozzleChart[2], colorRgb[0], colorRgb[1], colorRgb[2], 0.65,
    tipChart[0] - px * spread, tipChart[1] - py * spread, tipChart[2] - pz * spread, colorRgb[0], colorRgb[1], colorRgb[2], 0.02
  ];

  return Object.freeze({
    nozzleChart: Object.freeze(nozzleChart),
    tipChart: Object.freeze(tipChart),
    colorRgb: Object.freeze(colorRgb),
    intensity: clampedThrottle,
    isNuclear,
    timeS,
    lineVerts
  });
}

/**
 * Generates subtle 3D star-dust parallax streaks drifting past the 4 m probe
 * opposite `relVelMS` (`probe.velMS - targetBody.velMS`) so orbital thrusts give
 * immediate visceral speed feedback whenever `speed > 2 m/s`.
 */
export function buildSpaceMotionDustVerts({
  relVelMS = [0, 0, 0],
  probePosChart = [0, 0, 0],
  timeS = 0,
  count = 28,
  boxRadius = 11.0
} = {}) {
  const vx = Number(relVelMS?.[0]) || 0;
  const vy = Number(relVelMS?.[1]) || 0;
  const vz = Number(relVelMS?.[2]) || 0;
  const speed = Math.hypot(vx, vy, vz);
  if (!Number.isFinite(speed) || speed <= 2.0) return [];

  const dirX = vx / speed;
  const dirY = vy / speed;
  const dirZ = vz / speed;
  const r = Math.max(4.0, Number(boxRadius) || 11.0);
  const span = r * 2.0;
  const t = Number(timeS) || 0;
  const logSpd = Math.log10(speed);
  const driftRate = Math.min(24.0, 2.2 + logSpd * 3.8);
  const streakLen = Math.min(2.6, 0.22 + logSpd * 0.42);
  const alpha = Math.min(0.68, 0.16 + logSpd * 0.11);

  const px0 = Number(probePosChart?.[0]) || 0;
  const py0 = Number(probePosChart?.[1]) || 0;
  const pz0 = Number(probePosChart?.[2]) || 0;
  const wrap = (v) => ((((v + r) % span) + span) % span) - r;

  const verts = [];
  const n = Math.max(4, Math.min(64, Math.floor(Number(count) || 28)));
  for (let i = 0; i < n; i += 1) {
    // Deterministic low-discrepancy distribution around probe
    const h1 = Math.sin(i * 12.9898 + 1.23) * 43758.5453;
    const h2 = Math.sin(i * 78.233 + 3.45) * 43758.5453;
    const h3 = Math.sin(i * 39.425 + 7.89) * 43758.5453;
    const fx = (h1 - Math.floor(h1)) * span - r;
    const fy = (h2 - Math.floor(h2)) * span - r;
    const fz = (h3 - Math.floor(h3)) * span - r;
    const sx = px0 + wrap(fx - dirX * driftRate * t);
    const sy = py0 + wrap(fy - dirY * driftRate * t);
    const sz = pz0 + wrap(fz - dirZ * driftRate * t);
    verts.push(
      sx, sy, sz, 0.72, 0.90, 1.0, alpha,
      sx - dirX * streakLen, sy - dirY * streakLen, sz - dirZ * streakLen, 0.36, 0.68, 1.0, 0.04
    );
  }
  return verts;
}
