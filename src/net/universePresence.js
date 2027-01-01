// Pure spiral-galaxy population counting & deterministic galaxy selection logic
// shared by PeerCompute universe networking, UI, and unit tests.

export const DEFAULT_PRESENCE_TTL_MS = 45_000;

/**
 * Removes expired peer presence beacons based on wall-clock TTL.
 */
export function pruneStalePresence(presenceMap, nowMs = Date.now(), ttlMs = DEFAULT_PRESENCE_TTL_MS) {
  const out = {};
  if (!presenceMap || typeof presenceMap !== 'object') return out;
  for (const [peerId, entry] of Object.entries(presenceMap)) {
    if (!entry || typeof entry !== 'object') continue;
    const ts = Number(entry.ts) || 0;
    if (nowMs - ts <= ttlMs) {
      out[peerId] = entry;
    }
  }
  return out;
}

/**
 * Counts active players per galaxyId (and optionally per systemId inside a galaxy).
 */
export function countPopulationByGalaxy(presenceMap, nowMs = Date.now(), ttlMs = DEFAULT_PRESENCE_TTL_MS) {
  const live = pruneStalePresence(presenceMap, nowMs, ttlMs);
  const byGalaxy = {};
  const bySystem = {};
  for (const entry of Object.values(live)) {
    if (entry.galaxyId) {
      byGalaxy[entry.galaxyId] = (byGalaxy[entry.galaxyId] || 0) + 1;
    }
    if (entry.systemId) {
      bySystem[entry.systemId] = (bySystem[entry.systemId] || 0) + 1;
    }
  }
  return { byGalaxy, bySystem, activePeerCount: Object.keys(live).length };
}

/**
 * Selects the **most populated with players spiral galaxy** from a catalog of galaxies.
 * Filters strictly to spiral galaxies (falling back to all galaxies only if none are
 * flagged spiral). Ties break deterministically by highest halo mass, then lowest index.
 */
export function selectMostPopulatedSpiralGalaxy(
  galaxies,
  presenceMap = {},
  { nowMs = Date.now(), ttlMs = DEFAULT_PRESENCE_TTL_MS } = {}
) {
  if (!Array.isArray(galaxies) || galaxies.length === 0) return null;
  const validGalaxies = galaxies.filter((g) => g && typeof g === 'object');
  if (validGalaxies.length === 0) return null;
  const spirals = validGalaxies.filter((g) => g.morphology === 'spiral' || g.isSpiral === true);
  const candidates = spirals.length > 0 ? spirals : validGalaxies;
  const { byGalaxy } = countPopulationByGalaxy(presenceMap, nowMs, ttlMs);

  let best = candidates[0];
  let bestCount = byGalaxy[best.id] || 0;
  let bestMass = Number(best.haloMassSolar) || 0;

  for (let i = 1; i < candidates.length; i += 1) {
    const g = candidates[i];
    const count = byGalaxy[g.id] || 0;
    const mass = Number(g.haloMassSolar) || 0;
    if (count > bestCount || (count === bestCount && mass > bestMass)) {
      best = g;
      bestCount = count;
      bestMass = mass;
    }
  }

  return Object.freeze({
    galaxy: best,
    playerCount: bestCount,
    countsByGalaxy: Object.freeze(byGalaxy)
  });
}
