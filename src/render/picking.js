// Pure 3D camera matrix math, screen projection, and ray-sphere picking shared by
// galaxy star selection, solar system planet inspection, peer probes, and Workshop.

export function v3Normalize(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

export function v3Sub(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

export function v3Cross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0]
  ];
}

export function v3Dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function mat4Perspective(fovYRad, aspect, near, far) {
  const f = 1.0 / Math.tan(fovYRad * 0.5);
  const nf = 1.0 / (near - far);
  const out = new Float32Array(16);
  out[0] = f / Math.max(1e-4, aspect);
  out[5] = f;
  out[10] = far * nf; // WebGPU NDC z in [0, 1]
  out[11] = -1;
  out[14] = far * near * nf;
  return out;
}

export function mat4LookAt(eye, target, up = [0, 1, 0]) {
  const z = v3Normalize(v3Sub(eye, target));
  let x = v3Cross(up, z);
  if (Math.hypot(x[0], x[1], x[2]) < 1e-5) {
    x = v3Cross([0, 0, 1], z);
  }
  x = v3Normalize(x);
  const y = v3Cross(z, x);
  const out = new Float32Array(16);
  out[0] = x[0]; out[1] = y[0]; out[2] = z[0]; out[3] = 0;
  out[4] = x[1]; out[5] = y[1]; out[6] = z[1]; out[7] = 0;
  out[8] = x[2]; out[9] = y[2]; out[10] = z[2]; out[11] = 0;
  out[12] = -v3Dot(x, eye);
  out[13] = -v3Dot(y, eye);
  out[14] = -v3Dot(z, eye);
  out[15] = 1;
  return out;
}

export function mat4Mul(a, b) {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c += 1) {
    for (let r = 0; r < 4; r += 1) {
      out[c * 4 + r] =
        a[0 * 4 + r] * b[c * 4 + 0] +
        a[1 * 4 + r] * b[c * 4 + 1] +
        a[2 * 4 + r] * b[c * 4 + 2] +
        a[3 * 4 + r] * b[c * 4 + 3];
    }
  }
  return out;
}

export function projectWorldToNdc(vp, pos) {
  const x = pos[0], y = pos[1], z = pos[2];
  const cx = vp[0] * x + vp[4] * y + vp[8] * z + vp[12];
  const cy = vp[1] * x + vp[5] * y + vp[9] * z + vp[13];
  const cz = vp[2] * x + vp[6] * y + vp[10] * z + vp[14];
  const cw = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
  if (cw <= 1e-6) return null;
  return [cx / cw, cy / cw, cz / cw, cw];
}

export function rayFromCameraScreen(eye, target, up, fovYRad, aspect, ndcX, ndcY) {
  const fwd = v3Normalize(v3Sub(target, eye));
  let right = v3Cross(fwd, up);
  if (Math.hypot(right[0], right[1], right[2]) < 1e-5) {
    right = v3Cross(fwd, [0, 0, 1]);
  }
  right = v3Normalize(right);
  const trueUp = v3Cross(right, fwd);
  const tanHalf = Math.tan(fovYRad * 0.5);
  const dir = v3Normalize([
    fwd[0] + right[0] * ndcX * aspect * tanHalf + trueUp[0] * ndcY * tanHalf,
    fwd[1] + right[1] * ndcX * aspect * tanHalf + trueUp[1] * ndcY * tanHalf,
    fwd[2] + right[2] * ndcX * aspect * tanHalf + trueUp[2] * ndcY * tanHalf
  ]);
  return { origin: [...eye], dir };
}

/**
 * Converts DOM client coordinates into DPR-scaled canvas pixel coordinates,
 * WebGPU NDC coordinates, aspect ratio, and a world-space camera pick ray.
 */
export function computeCanvasRayFromClientPoint(clientX, clientY, rect, canvasW, canvasH, {
  eye,
  target,
  up = [0, 1, 0],
  fovYRad = 0.84
} = {}) {
  const w = Math.max(1, Number(canvasW) || 1);
  const h = Math.max(1, Number(canvasH) || 1);
  const rectW = Math.max(1, Number(rect?.width) || w);
  const rectLeft = Number(rect?.left) || 0;
  const rectTop = Number(rect?.top) || 0;
  const dpr = w / rectW;
  const sx = ((Number(clientX) || 0) - rectLeft) * dpr;
  const sy = ((Number(clientY) || 0) - rectTop) * dpr;
  const ndcX = (sx / w) * 2 - 1;
  const ndcY = 1 - (sy / h) * 2;
  const aspect = w / h;
  const ray = rayFromCameraScreen(eye, target, up, fovYRad, aspect, ndcX, ndcY);
  return { sx, sy, dpr, ndcX, ndcY, aspect, ray };
}

/**
 * Picks the nearest candidate sphere intersected by `ray` (or closest screen-projected
 * center within `screenPickRadiusPx` when small stars/asteroids are clicked).
 */
export function pickNearestCandidate(candidates, ray, vp, viewportW, viewportH, screenX, screenY, {
  screenPickRadiusPx = 22
} = {}) {
  let bestHit = null;
  let bestT = Infinity;

  for (let i = 0; i < candidates.length; i += 1) {
    const c = candidates[i];
    const p = c.pos;
    const r = Math.max(0.05, Number(c.radius) || 0.2);
    const oc = v3Sub(ray.origin, p);
    const b = v3Dot(oc, ray.dir);
    const cc = v3Dot(oc, oc) - r * r;
    const disc = b * b - cc;
    if (disc >= 0) {
      const t = -b - Math.sqrt(disc);
      if (t > 0.01 && t < bestT) {
        bestT = t;
        bestHit = c;
      }
    }
  }
  if (bestHit) return bestHit;

  let bestPx = screenPickRadiusPx;
  for (let i = 0; i < candidates.length; i += 1) {
    const c = candidates[i];
    const ndc = projectWorldToNdc(vp, c.pos);
    if (!ndc || ndc[2] < 0 || ndc[2] > 1) continue;
    const px = (ndc[0] * 0.5 + 0.5) * viewportW;
    const py = (-ndc[1] * 0.5 + 0.5) * viewportH;
    const d = Math.hypot(px - screenX, py - screenY);
    if (d < bestPx) {
      bestPx = d;
      bestHit = c;
    }
  }
  return bestHit;
}

/**
 * Standard slab ray-AABB intersection in local meters. Returns nearest positive hit distance `t`
 * or `null` when the ray misses the box.
 */
export function rayIntersectAabb(origin, dir, minB, maxB) {
  let tMin = -Infinity;
  let tMax = Infinity;
  for (let k = 0; k < 3; k += 1) {
    const o = Number(origin[k]) || 0;
    const d = Number(dir[k]) || 0;
    const lo = Number(minB[k]) || 0;
    const hi = Number(maxB[k]) || 0;
    if (Math.abs(d) < 1e-8) {
      if (o < lo || o > hi) return null;
      continue;
    }
    const inv = 1.0 / d;
    let t1 = (lo - o) * inv;
    let t2 = (hi - o) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return null;
  }
  if (tMax < 0.01) return null;
  return tMin > 0.01 ? tMin : tMax;
}

/**
 * Picks the nearest Workshop assembly part directly in 3D local meter space via ray-AABB
 * intersection, with a small projected screen-center fallback for slender antennae/struts.
 */
export function pickWorkshopPartRay(parts, ray, vp, viewportW, viewportH, screenX, screenY, {
  screenPickRadiusPx = 28
} = {}) {
  if (!Array.isArray(parts) || parts.length === 0 || !ray) return null;
  let bestHit = null;
  let bestT = Infinity;

  for (let i = 0; i < parts.length; i += 1) {
    const p = parts[i];
    if (!p) continue;
    const pos = p.pos || [0, 0, 0];
    const scl = p.scale || [0.2, 0.2, 0.2];
    const hx = Math.max(0.06, Math.abs(Number(scl[0]) || 0.2)) * 1.15;
    const hy = Math.max(0.06, Math.abs(Number(scl[1]) || 0.2)) * 1.15;
    const hz = Math.max(0.06, Math.abs(Number(scl[2]) || 0.2)) * 1.15;
    const minB = [pos[0] - hx, pos[1] - hy, pos[2] - hz];
    const maxB = [pos[0] + hx, pos[1] + hy, pos[2] + hz];
    const t = rayIntersectAabb(ray.origin, ray.dir, minB, maxB);
    if (t !== null && t > 0.01 && t < bestT) {
      bestT = t;
      bestHit = { index: i, part: p };
    }
  }
  if (bestHit) return bestHit;

  if (!vp) return null;
  let bestPx = screenPickRadiusPx;
  for (let i = 0; i < parts.length; i += 1) {
    const p = parts[i];
    if (!p) continue;
    const ndc = projectWorldToNdc(vp, p.pos || [0, 0, 0]);
    if (!ndc || ndc[2] < 0 || ndc[2] > 1) continue;
    const px = (ndc[0] * 0.5 + 0.5) * viewportW;
    const py = (-ndc[1] * 0.5 + 0.5) * viewportH;
    const d = Math.hypot(px - screenX, py - screenY);
    if (d < bestPx) {
      bestPx = d;
      bestHit = { index: i, part: p };
    }
  }
  return bestHit;
}
