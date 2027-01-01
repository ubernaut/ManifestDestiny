// Deterministic PRNG & spatial coordinate hashing (zero DOM / side effects).

export function clamp(value, lo, hi) {
  const v = Number(value);
  if (!Number.isFinite(v)) return lo;
  return v < lo ? lo : (v > hi ? hi : v);
}

/**
 * FNV-1a 32-bit string hash for deterministic universe/galaxy/system seeding.
 */
export function hashStringToSeed(input) {
  const str = String(input ?? '');
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * Murmur3-avalanche mixing of a base seed and arbitrary integer coordinates.
 */
export function hashCoords(seed, ...ints) {
  let h = (Number(seed) >>> 0) ^ 0x9e3779b9;
  for (let i = 0; i < ints.length; i += 1) {
    let k = (Number(ints[i]) | 0) >>> 0;
    k = Math.imul(k ^ (k >>> 16), 0x85ebca6b);
    k = Math.imul(k ^ (k >>> 13), 0xc2b2ae35);
    k = (k ^ (k >>> 16)) >>> 0;
    h ^= k;
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    h = (h + 0x7f4a7c15) >>> 0;
  }
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * Fast, reproducible Mulberry32 PRNG returning values in [0, 1).
 */
export function mulberry32(seed) {
  let state = (Number(seed) >>> 0) || 1;
  return function nextFloat() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
