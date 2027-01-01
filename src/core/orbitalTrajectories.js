// Pure, zero-DOM orbital transfer intercept & galactic Von Neumann colony arc math.
// Operates strictly in SI meters (system) or galactic kpc-equivalent units (galaxy).
import { AU_M, G_SI } from './universeConstants.js';

function wrapDeltaAngle(da) {
  let d = da;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function evalTransferArcPoint(startPosM, targetPosM, starPosM = [0, 0, 0], uRaw = 0) {
  const u = Math.max(0, Math.min(1, Number(uRaw) || 0));
  const sx = Number(startPosM?.[0]) || 0;
  const sy = Number(startPosM?.[1]) || 0;
  const sz = Number(startPosM?.[2]) || 0;
  const tx = Number(targetPosM?.[0]) || 0;
  const ty = Number(targetPosM?.[1]) || 0;
  const tz = Number(targetPosM?.[2]) || 0;
  if (u <= 0) return [sx, sy, sz];
  if (u >= 1) return [tx, ty, tz];

  const ox = Number(starPosM?.[0]) || 0;
  const oy = Number(starPosM?.[1]) || 0;
  const oz = Number(starPosM?.[2]) || 0;

  const dx0 = sx - ox;
  const dy0 = sy - oy;
  const dz0 = sz - oz;
  const dx1 = tx - ox;
  const dy1 = ty - oy;
  const dz1 = tz - oz;

  const r0 = Math.hypot(dx0, dz0);
  const r1 = Math.hypot(dx1, dz1);
  if (r0 < 1e4 || r1 < 1e4) {
    return [sx + (tx - sx) * u, sy + (ty - sy) * u, sz + (tz - sz) * u];
  }

  const a0 = Math.atan2(dz0, dx0);
  const a1 = Math.atan2(dz1, dx1);
  const da = wrapDeltaAngle(a1 - a0);
  // If start & target are nearly opposite across the star, arc outward so the trajectory never cuts the star
  const midLiftR = Math.abs(da) > 2.75 ? Math.max(r0, r1) * 0.24 : 0;
  const ease = u * u * (3 - 2 * u);
  const r = r0 + (r1 - r0) * ease + Math.sin(Math.PI * u) * midLiftR;
  const a = a0 + da * u;
  const y = dy0 + (dy1 - dy0) * ease;
  return [ox + Math.cos(a) * r, oy + y, oz + Math.sin(a) * r];
}

/**
 * Builds a smooth curved Hohmann-style polar transfer arc in 3D SI meters around `starPosM`
 * connecting `startPosM` to `targetPosM`. Endpoints exactly match `startPosM` and `targetPosM`.
 */
export function buildTransferArcPoints(startPosM, targetPosM, starPosM = [0, 0, 0], { segments = 32 } = {}) {
  const segs = Math.max(4, Math.floor(Number(segments) || 32));
  const pts = [];
  for (let i = 0; i <= segs; i += 1) {
    pts.push(evalTransferArcPoint(startPosM, targetPosM, starPosM, i / segs));
  }
  return pts;
}

/**
 * Samples position and unit tangent along the curved Hohmann transfer arc using a
 * smooth quintic S-curve progression (accelerate prograde -> coast -> brake retrograde).
 */
export function sampleTransferArcPose(startPosM, targetPosM, starPosM = [0, 0, 0], uRaw = 0) {
  const u = Math.max(0, Math.min(1, Number(uRaw) || 0));
  const s = u * u * u * (10 + u * (-15 + 6 * u));
  const speedWeight = 30 * u * u * (1 - u) * (1 - u);
  const posM = evalTransferArcPoint(startPosM, targetPosM, starPosM, s);

  const sPrev = Math.max(0, s - 1e-4);
  const sNext = Math.min(1, s + 1e-4);
  const pPrev = evalTransferArcPoint(startPosM, targetPosM, starPosM, sPrev);
  const pNext = evalTransferArcPoint(startPosM, targetPosM, starPosM, sNext);
  let dx = pNext[0] - pPrev[0];
  let dy = pNext[1] - pPrev[1];
  let dz = pNext[2] - pPrev[2];
  let len = Math.hypot(dx, dy, dz);
  if (len < 1e-6) {
    dx = (Number(targetPosM?.[0]) || 0) - (Number(startPosM?.[0]) || 0);
    dy = (Number(targetPosM?.[1]) || 0) - (Number(startPosM?.[1]) || 0);
    dz = (Number(targetPosM?.[2]) || 0) - (Number(startPosM?.[2]) || 0);
    len = Math.hypot(dx, dy, dz) || 1;
  }
  const tangent = [dx / len, dy / len, dz / len];

  return Object.freeze({
    posM: Object.freeze(posM),
    tangent: Object.freeze(tangent),
    s,
    speedWeight
  });
}

/**
 * Computes comfortable real-time duration [s] for a curved Hohmann transfer cruise
 * scaled logarithmically with SI distance and inversely with sqrt(maxAccelMS2).
 */
export function computeTransferDurationS(distM, maxAccelMS2 = 40) {
  const safeD = Math.max(1e5, Number(distM) || 0);
  const accelFactor = Math.max(0.65, Math.min(1.35, Math.sqrt(40 / Math.max(10, Number(maxAccelMS2) || 40))));
  return Math.max(1.8, Math.min(5.2, (1.6 + Math.log10(Math.max(1, safeD / 1e6)) * 0.85) * accelFactor));
}

/**
 * Builds a smooth parabolic 3D arc in galactic coordinates connecting two claimed
 * star systems, lifting along +Y so expansion arcs read clearly over the spiral disk.
 */
export function buildGalaxyColonyArcPoints(posA, posB, { segments = 20, liftScale = 0.22 } = {}) {
  const segs = Math.max(4, Math.floor(Number(segments) || 20));
  const ax = Number(posA?.[0]) || 0;
  const ay = Number(posA?.[1]) || 0;
  const az = Number(posA?.[2]) || 0;
  const bx = Number(posB?.[0]) || 0;
  const by = Number(posB?.[1]) || 0;
  const bz = Number(posB?.[2]) || 0;
  const dist = Math.hypot(bx - ax, by - ay, bz - az);
  const peakLift = Math.max(0.18, dist * (Number(liftScale) || 0.22));

  const pts = [];
  for (let i = 0; i <= segs; i += 1) {
    if (i === 0) {
      pts.push([ax, ay, az]);
      continue;
    }
    if (i === segs) {
      pts.push([bx, by, bz]);
      continue;
    }
    const u = i / segs;
    const lift = Math.sin(Math.PI * u) * peakLift;
    pts.push([
      ax + (bx - ax) * u,
      ay + (by - ay) * u + lift,
      az + (bz - az) * u
    ]);
  }
  return pts;
}

/**
 * Formats an SI distance in meters concisely for flight HUD readouts.
 */
export function formatTargetRangeM(distM) {
  const d = Math.max(0, Number(distM) || 0);
  if (d >= AU_M * 0.05) return `${(d / AU_M).toFixed(2)} AU`;
  if (d >= 1e7) return `${(d / 1e6).toFixed(1)} Mm`;
  if (d >= 1e3) return `${(d / 1e3).toFixed(0)} km`;
  return `${Math.round(d)} m`;
}

/**
 * Samples a closed bound two-body Keplerian ellipse/circle in 3D SI meters around `targetBody`
 * from the instantaneous state vector `(r, v)` in the perifocal frame `(pHat, qHat)`.
 * Returns `null` for invalid inputs, zero angular momentum, sub-radius orbits, or escape/near-parabolic trajectories.
 */
export function buildKeplerianOrbitPointsM(probeState, targetBody, { segments = 72 } = {}) {
  if (!probeState || !targetBody) return null;
  const massKg = Number(targetBody.massKg) || 0;
  const radiusM = Math.max(0, Number(targetBody.radiusM) || 0);
  if (massKg <= 0 || !Number.isFinite(massKg)) return null;

  const pPos = Array.isArray(probeState.posM) ? probeState.posM : [0, 0, 0];
  const bPos = Array.isArray(targetBody.posM) ? targetBody.posM : [0, 0, 0];
  const pVel = Array.isArray(probeState.velMS) ? probeState.velMS : [0, 0, 0];
  const bVel = Array.isArray(targetBody.velMS) ? targetBody.velMS : [0, 0, 0];

  const rx = (Number(pPos[0]) || 0) - (Number(bPos[0]) || 0);
  const ry = (Number(pPos[1]) || 0) - (Number(bPos[1]) || 0);
  const rz = (Number(pPos[2]) || 0) - (Number(bPos[2]) || 0);
  const rMag = Math.hypot(rx, ry, rz);
  if (rMag < 1e3) return null;

  const vx = (Number(pVel[0]) || 0) - (Number(bVel[0]) || 0);
  const vy = (Number(pVel[1]) || 0) - (Number(bVel[1]) || 0);
  const vz = (Number(pVel[2]) || 0) - (Number(bVel[2]) || 0);

  const mu = G_SI * massKg;
  const hx = ry * vz - rz * vy;
  const hy = rz * vx - rx * vz;
  const hz = rx * vy - ry * vx;
  const hMag = Math.hypot(hx, hy, hz);
  const p = (hMag * hMag) / mu;

  const rHat = [rx / rMag, ry / rMag, rz / rMag];
  const ex = (vy * hz - vz * hy) / mu - rHat[0];
  const ey = (vz * hx - vx * hz) / mu - rHat[1];
  const ez = (vx * hy - vy * hx) / mu - rHat[2];
  const e = Math.hypot(ex, ey, ez);

  if (hMag < 1e-3 || !Number.isFinite(p) || p < radiusM * 0.5 || e >= 0.96) return null;

  const nHat = [hx / hMag, hy / hMag, hz / hMag];
  const pHat = e > 1e-5 ? [ex / e, ey / e, ez / e] : rHat;
  const qx = nHat[1] * pHat[2] - nHat[2] * pHat[1];
  const qy = nHat[2] * pHat[0] - nHat[0] * pHat[2];
  const qz = nHat[0] * pHat[1] - nHat[1] * pHat[0];
  const qMag = Math.hypot(qx, qy, qz) || 1;
  const qHat = [qx / qMag, qy / qMag, qz / qMag];

  const bx = Number(bPos[0]) || 0;
  const by = Number(bPos[1]) || 0;
  const bz = Number(bPos[2]) || 0;
  const segs = Math.max(16, Math.floor(Number(segments) || 72));
  const pointsM = [];
  for (let k = 0; k < segs; k += 1) {
    const nu = (k / segs) * Math.PI * 2;
    const c = Math.cos(nu);
    const s = Math.sin(nu);
    const rNu = p / Math.max(1e-4, 1 + e * c);
    pointsM.push([
      bx + (pHat[0] * c + qHat[0] * s) * rNu,
      by + (pHat[1] * c + qHat[1] * s) * rNu,
      bz + (pHat[2] * c + qHat[2] * s) * rNu
    ]);
  }
  pointsM.push([...pointsM[0]]);

  const rPe = p / (1 + e);
  const rAp = p / (1 - e);
  const periapsisPosM = [bx + pHat[0] * rPe, by + pHat[1] * rPe, bz + pHat[2] * rPe];
  const apoapsisPosM = [bx - pHat[0] * rAp, by - pHat[1] * rAp, bz - pHat[2] * rAp];

  return Object.freeze({
    pointsM,
    periapsisPosM,
    apoapsisPosM,
    eccentricity: e,
    semiLatusRectumM: p
  });
}
