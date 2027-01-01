// Real WebGPU 16 Gyr Spiral Galaxy simulation built on ULG2's
// `galacticParticleMeshGpu.js` (SchroederScaleAtlas multipole + NFW DM halo + SMBH)
// and `causalNebularSystemGenerator.js` (`deriveStarSystemFromGalacticLocation`).
// Supports clicking ANY live GPU star mote out of 8,192+ stars!
import { createGalacticParticleMeshEngineWebGpu } from '@ulg/src/runtime/astrophysics/galacticParticleMeshGpu.js';
import { createRealisticSpiralGalaxyBodies } from '@ulg/src/demos/ulgUniversesPhysics.js';
import { deriveStarSystemFromGalacticLocation } from '@ulg/src/runtime/astrophysics/causalNebularSystemGenerator.js';
import { COSMIC_STATE_AT_16_GYR } from '../core/universeConstants.js';
import { clamp, hashCoords, mulberry32 } from '../core/deterministicRng.js';

const FEATURED_STAR_COUNT = 12;

/**
 * Computes the spiral-galaxy simulation speed multiplier over wall-clock time.
 * Runs a brief lively burst so spiral arms form organically, then quintically
 * eases down (~5,000x slower) so star motes effectively freeze in place for effortless clicking!
 */
export function computeGalaxySettleFactor(elapsedS, {
  burstDurationS = 1.6,
  settleDurationS = 1.8,
  minSpeedFactor = 0.0002
} = {}) {
  const t = Math.max(0, Number(elapsedS) || 0);
  if (t <= burstDurationS) return 1.0;
  const endT = burstDurationS + Math.max(0.01, settleDurationS);
  if (t >= endT) return minSpeedFactor;
  const u = clamp((t - burstDurationS) / (endT - burstDurationS), 0, 1);
  const ease = u * u * u * (u * (u * 6.0 - 15.0) + 10.0);
  return 1.0 + (minSpeedFactor - 1.0) * ease;
}

export function createGalaxySim(device, galaxy, {
  bodyCount = 8192,
  gridN = 32,
  boxSize = 36.0
} = {}) {
  const galId = galaxy?.id || 'gal';
  const galSeed = galaxy?.seed || 20270101;
  const preset = galaxy?.rawMorphology || 'barred';
  const initBodies = createRealisticSpiralGalaxyBodies({
    count: bodyCount,
    preset: preset === 'disk' || preset === 'barred' ? preset : 'disk',
    seed: galSeed,
    galaxyEnv: galaxy?.env || null
  });

  const engine = createGalacticParticleMeshEngineWebGpu({
    device,
    initialBodies: initBodies,
    gridN,
    boxSize,
    label: `md-galaxy-${galId}`
  });

  const moteCache = new Map();
  const featuredIds = [];

  function resolveStarSystemForMote(bodyIndex, posGalOverride = null, popTagOverride = null) {
    const idx = Math.max(0, Math.min(Math.floor(initBodies.length / 8) - 1, Math.trunc(Number(bodyIndex) || 0)));
    const existing = moteCache.get(idx);
    if (existing) {
      if (Array.isArray(posGalOverride) && posGalOverride.length >= 3) {
        existing.posGal[0] = Number(posGalOverride[0]) || 0;
        existing.posGal[1] = Number(posGalOverride[1]) || 0;
        existing.posGal[2] = Number(posGalOverride[2]) || 0;
        existing.radiusGal = Math.hypot(existing.posGal[0], existing.posGal[2]);
      }
      return existing;
    }

    const host = engine.getBodies() || initBodies;
    const o = idx * 8;
    const pos = Array.isArray(posGalOverride) && posGalOverride.length >= 3
      ? [Number(posGalOverride[0]) || 0, Number(posGalOverride[1]) || 0, Number(posGalOverride[2]) || 0]
      : [host[o + 0] || 0, host[o + 1] || 0, host[o + 2] || 0];
    const popTag = Number.isFinite(Number(popTagOverride)) && popTagOverride !== null
      ? Number(popTagOverride)
      : Math.max(0.05, Number(host[o + 7]) || 0.35);

    const derived = deriveStarSystemFromGalacticLocation({
      cosmicEpoch: COSMIC_STATE_AT_16_GYR,
      galaxyEnv: galaxy?.env || null,
      starPosGal: pos,
      popTag,
      starIndex: idx,
      seed: galSeed
    });
    const entry = {
      ...derived,
      id: `${galId}:mote-${idx}`,
      bodyIndex: idx,
      rosterIndex: featuredIds.length,
      posGal: [...pos],
      popTag,
      radiusGal: Math.hypot(pos[0], pos[2])
    };
    moteCache.set(idx, entry);
    return entry;
  }

  // Pick a compact roster of 12 featured spiral-arm stars (all using canonical `:mote-<idx>` IDs)
  const candidateIndices = [];
  const total = Math.floor(initBodies.length / 8);
  for (let i = 1; i < total; i += 1) {
    const o = i * 8;
    const popTag = initBodies[o + 7];
    if (popTag < 0.04) continue;
    const r = Math.hypot(initBodies[o + 0], initBodies[o + 2]);
    if (r < 1.2 || r > 12.0) continue;
    candidateIndices.push(i);
  }

  const rand = mulberry32(hashCoords(galSeed, 0x57a4));
  const stepPick = Math.max(1, Math.floor(candidateIndices.length / FEATURED_STAR_COUNT));
  for (let k = 0; k < candidateIndices.length && featuredIds.length < FEATURED_STAR_COUNT; k += stepPick) {
    const jitter = Math.min(candidateIndices.length - 1, k + Math.floor(rand() * Math.max(1, stepPick - 1)));
    const bodyIdx = candidateIndices[jitter];
    const sys = resolveStarSystemForMote(bodyIdx);
    sys.rosterIndex = featuredIds.length;
    featuredIds.push(sys.bodyIndex);
  }

  let frameCounter = 0;
  let elapsedS = 0;
  let lastSpeedFactor = 1.0;
  let frozen = false;
  let manualResume = false;
  let stepInFlight = false;
  let readbackInFlight = false;
  let disposed = false;

  function syncStarPositionsFromHost() {
    const host = engine.getBodies();
    if (!host) return;
    for (const s of moteCache.values()) {
      const o = s.bodyIndex * 8;
      if (o + 2 < host.length) {
        s.posGal[0] = host[o + 0];
        s.posGal[1] = host[o + 1];
        s.posGal[2] = host[o + 2];
        s.radiusGal = Math.hypot(s.posGal[0], s.posGal[2]);
      }
    }
  }

  function updateTrackedMotePosition(bodyIndex, posGal) {
    const s = moteCache.get(Math.trunc(Number(bodyIndex) || 0));
    if (!s || !Array.isArray(posGal) || posGal.length < 3) return;
    s.posGal[0] = Number(posGal[0]) || 0;
    s.posGal[1] = Number(posGal[1]) || 0;
    s.posGal[2] = Number(posGal[2]) || 0;
    s.radiusGal = Math.hypot(s.posGal[0], s.posGal[2]);
  }

  function step(dtS) {
    if (disposed || frozen) return;
    const rawDt = Math.max(0, Math.min(0.1, Number(dtS) || 0.016));
    elapsedS += rawDt;
    const rawFactor = computeGalaxySettleFactor(elapsedS);
    if (!manualResume && rawFactor <= 0.0005) {
      lastSpeedFactor = 0;
      return;
    }
    const speedFactor = manualResume ? 0.06 : rawFactor;
    lastSpeedFactor = speedFactor;
    const settled = speedFactor <= 0.02;
    const dt = clamp(rawDt * 0.25 * speedFactor, 0.00001, 0.012);
    frameCounter += 1;

    if (settled && (frameCounter % 4 !== 0)) return;

    if (!stepInFlight) {
      stepInFlight = true;
      const doRead = (frameCounter % (settled ? 48 : 24) === 0) && !readbackInFlight;
      if (doRead) readbackInFlight = true;
      engine.step({ dt, substeps: settled ? 1 : 2, readback: doRead })
        .then(() => {
          if (doRead && !disposed) syncStarPositionsFromHost();
        })
        .catch((err) => {
          if (!disposed) console.warn('[galaxySim] GPU step error:', err);
        })
        .finally(() => {
          stepInFlight = false;
          if (doRead) readbackInFlight = false;
        });
    }
  }

  function setFrozen(val) {
    const next = Boolean(val);
    if (next) {
      frozen = true;
      manualResume = false;
    } else {
      frozen = false;
      if (computeGalaxySettleFactor(elapsedS) <= 0.0005) manualResume = true;
    }
    return frozen;
  }

  function getSettleState() {
    const autoLocked = !manualResume && computeGalaxySettleFactor(elapsedS) <= 0.0005;
    return Object.freeze({
      elapsedS,
      speedFactor: (frozen || autoLocked) ? 0 : lastSpeedFactor,
      settled: frozen || autoLocked || lastSpeedFactor <= 0.02,
      frozen: frozen || autoLocked,
      manualFrozen: frozen,
      progress: clamp(elapsedS / 3.4, 0, 1)
    });
  }

  function getStarById(id) {
    if (!id) return null;
    const str = String(id);
    for (const s of moteCache.values()) {
      if (s.id === str) return s;
    }
    const moteMatch = str.match(/:mote-(\d+)$/);
    if (moteMatch) {
      return resolveStarSystemForMote(Number(moteMatch[1]));
    }
    // Legacy `:star-<rosterIdx>` deep-link fallback
    const starMatch = str.match(/:star-(\d+)$/);
    if (starMatch) {
      const rIdx = Number(starMatch[1]);
      const bIdx = featuredIds[rIdx];
      if (Number.isInteger(bIdx)) return moteCache.get(bIdx) || resolveStarSystemForMote(bIdx);
    }
    return null;
  }

  function getStarSystems(extraIds = []) {
    const out = [];
    const seen = new Set();
    for (const bIdx of featuredIds) {
      const s = moteCache.get(bIdx);
      if (s && !seen.has(s.id)) {
        seen.add(s.id);
        out.push(s);
      }
    }
    for (const s of moteCache.values()) {
      if (!seen.has(s.id)) {
        seen.add(s.id);
        out.push(s);
      }
    }
    for (const eid of extraIds) {
      const s = getStarById(eid);
      if (s && !seen.has(s.id)) {
        seen.add(s.id);
        out.push(s);
      }
    }
    return out;
  }

  function getSampleVisibleMote(rosterIdx = 2) {
    const bIdx = featuredIds[Math.min(featuredIds.length - 1, Math.max(0, rosterIdx))] ?? candidateIndices[0] ?? 1;
    return moteCache.get(bIdx) || resolveStarSystemForMote(bIdx);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    try { engine.dispose(); } catch { /* ignore */ }
  }

  return Object.freeze({
    step,
    getResidentBuffer: () => engine.getResidentBuffer(),
    getBodyCount: () => engine.count,
    getStarSystems,
    getStarById,
    resolveStarSystemForMote,
    updateTrackedMotePosition,
    getSampleVisibleMote,
    getSettleState,
    setFrozen,
    isFrozen: () => frozen || (!manualResume && computeGalaxySettleFactor(elapsedS) <= 0.0005),
    getGalaxy: () => galaxy,
    dispose
  });
}
