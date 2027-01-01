// Pure multi-star binary/trinary secondary illumination solver in SI meters.
// Selects the strongest companion star relative to the primary star's local flux
// so worlds in binary/trinary systems receive physically weighted dual starlight.
import { clamp } from './deterministicRng.js';

function finiteOrZero(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function getBodyPosM(body) {
  if (Array.isArray(body?.posM) && body.posM.length >= 3) {
    return [finiteOrZero(body.posM[0]), finiteOrZero(body.posM[1]), finiteOrZero(body.posM[2])];
  }
  return [0, 0, 0];
}

export function computeSecondaryStarLight(bodyPosM, starBodies, starColorFn = () => [1, 0.9, 0.7]) {
  if (!Array.isArray(starBodies) || starBodies.length < 2) {
    return { lightDir2: [0, 0, 0], intensity: 0, color: [0, 0, 0] };
  }
  const bx = finiteOrZero(bodyPosM?.[0]);
  const by = finiteOrZero(bodyPosM?.[1]);
  const bz = finiteOrZero(bodyPosM?.[2]);

  const s0 = starBodies[0];
  const p0 = getBodyPosM(s0);
  const d0Sq = (p0[0] - bx) ** 2 + (p0[1] - by) ** 2 + (p0[2] - bz) ** 2;
  const l0 = finiteOrZero(s0?.luminositySolar);
  const f0 = Math.max(1e-4, l0 > 0 ? l0 : 1.0) / Math.max(1e14, d0Sq);

  let bestFlux = 0;
  let bestDir = [0, 0, 0];
  let bestTempK = 5778;

  for (let i = 1; i < starBodies.length; i += 1) {
    const s = starBodies[i];
    if (!s) continue;
    const p = getBodyPosM(s);
    const dx = p[0] - bx;
    const dy = p[1] - by;
    const dz = p[2] - bz;
    const dSq = dx * dx + dy * dy + dz * dz;
    if (!Number.isFinite(dSq) || dSq < 1e12) continue;
    const ls = finiteOrZero(s.luminositySolar);
    const flux = Math.max(1e-4, ls > 0 ? ls : 0.2) / Math.max(1e14, dSq);
    if (flux > bestFlux) {
      bestFlux = flux;
      const d = Math.sqrt(dSq);
      bestDir = [dx / d, dy / d, dz / d];
      const tk = finiteOrZero(s.effectiveTempK);
      bestTempK = tk > 0 ? tk : 5778;
    }
  }

  if (bestFlux <= 0) {
    return { lightDir2: [0, 0, 0], intensity: 0, color: [0, 0, 0] };
  }

  const intensity = clamp(bestFlux / f0, 0.0, 1.35);
  const col = starColorFn(bestTempK);
  return {
    lightDir2: bestDir,
    intensity,
    color: Array.isArray(col) ? [col[0], col[1], col[2]] : [1, 0.9, 0.7]
  };
}
