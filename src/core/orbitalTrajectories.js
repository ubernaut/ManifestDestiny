// Pure, zero-DOM orbital transfer intercept & galactic Von Neumann colony arc math.
// Operates strictly in SI meters (system) or galactic kpc-equivalent units (galaxy).
import { AU_M } from './universeConstants.js';

function wrapDeltaAngle(da) {
  let d = da;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * Builds a smooth curved Hohmann-style polar transfer arc in 3D SI meters around `starPosM`
 * connecting `startPosM` to `targetPosM`. Endpoints exactly match `startPosM` and `targetPosM`.
 */
export function buildTransferArcPoints(startPosM, targetPosM, starPosM = [0, 0, 0], { segments = 32 } = {}) {
  const segs = Math.max(4, Math.floor(Number(segments) || 32));
  const sx = Number(startPosM?.[0]) || 0;
  const sy = Number(startPosM?.[1]) || 0;
  const sz = Number(startPosM?.[2]) || 0;
  const tx = Number(targetPosM?.[0]) || 0;
  const ty = Number(targetPosM?.[1]) || 0;
  const tz = Number(targetPosM?.[2]) || 0;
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
    const pts = [];
    for (let i = 0; i <= segs; i += 1) {
      if (i === 0) pts.push([sx, sy, sz]);
      else if (i === segs) pts.push([tx, ty, tz]);
      else {
        const u = i / segs;
        pts.push([sx + (tx - sx) * u, sy + (ty - sy) * u, sz + (tz - sz) * u]);
      }
    }
    return pts;
  }

  const a0 = Math.atan2(dz0, dx0);
  const a1 = Math.atan2(dz1, dx1);
  const da = wrapDeltaAngle(a1 - a0);
  // If start & target are nearly opposite across the star, arc outward so the trajectory never cuts the star
  const midLiftR = Math.abs(da) > 2.75 ? Math.max(r0, r1) * 0.24 : 0;

  const pts = [];
  for (let i = 0; i <= segs; i += 1) {
    if (i === 0) {
      pts.push([sx, sy, sz]);
      continue;
    }
    if (i === segs) {
      pts.push([tx, ty, tz]);
      continue;
    }
    const u = i / segs;
    const ease = u * u * (3 - 2 * u);
    const r = r0 + (r1 - r0) * ease + Math.sin(Math.PI * u) * midLiftR;
    const a = a0 + da * u;
    const y = dy0 + (dy1 - dy0) * ease;
    pts.push([ox + Math.cos(a) * r, oy + y, oz + Math.sin(a) * r]);
  }
  return pts;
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
