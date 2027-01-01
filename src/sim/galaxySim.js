// Real WebGPU 16 Gyr Spiral Galaxy simulation built on ULG2's
// `galacticParticleMeshGpu.js` (SchroederScaleAtlas multipole + NFW DM halo + SMBH)
// and `causalNebularSystemGenerator.js` (`deriveStarSystemFromGalacticLocation`).
import { createGalacticParticleMeshEngineWebGpu } from '@ulg/src/runtime/astrophysics/galacticParticleMeshGpu.js';
import { createRealisticSpiralGalaxyBodies } from '@ulg/src/demos/ulgUniversesPhysics.js';
import { deriveStarSystemFromGalacticLocation } from '@ulg/src/runtime/astrophysics/causalNebularSystemGenerator.js';
import { COSMIC_STATE_AT_16_GYR } from '../core/universeConstants.js';
import { hashCoords, mulberry32 } from '../core/deterministicRng.js';

const STAR_ROSTER_COUNT = 48;

export function createGalaxySim(device, galaxy, {
  bodyCount = 4096,
  gridN = 32,
  boxSize = 36.0
} = {}) {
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
    label: `md-galaxy-${galaxy?.id || 'spiral'}`
  });

  // Select 48 deterministic prominent luminous stars spread across bulge, spiral arms & outer disk
  const candidateIndices = [];
  const total = Math.floor(initBodies.length / 8);
  for (let i = 1; i < total; i += 1) {
    const o = i * 8;
    const popTag = initBodies[o + 7];
    if (popTag < 0.02) continue; // skip dark matter particles
    const r = Math.hypot(initBodies[o + 0], initBodies[o + 2]);
    if (r < 0.9 || r > 12.0) continue;
    candidateIndices.push(i);
  }

  const rand = mulberry32(hashCoords(galSeed, 0x57a4));
  const pickedIndices = [];
  const stepPick = Math.max(1, Math.floor(candidateIndices.length / STAR_ROSTER_COUNT));
  for (let k = 0; k < candidateIndices.length && pickedIndices.length < STAR_ROSTER_COUNT; k += stepPick) {
    const jitter = Math.min(candidateIndices.length - 1, k + Math.floor(rand() * Math.max(1, stepPick - 1)));
    pickedIndices.push(candidateIndices[jitter]);
  }

  const starSystems = pickedIndices.map((bodyIdx, rosterIdx) => {
    const o = bodyIdx * 8;
    const pos = [initBodies[o + 0], initBodies[o + 1], initBodies[o + 2]];
    const popTag = initBodies[o + 7];
    const derived = deriveStarSystemFromGalacticLocation({
      cosmicEpoch: COSMIC_STATE_AT_16_GYR,
      galaxyEnv: galaxy?.env || null,
      starPosGal: pos,
      popTag,
      starIndex: bodyIdx,
      seed: galSeed
    });
    return {
      ...derived,
      id: `${galaxy?.id || 'gal'}:star-${rosterIdx}`,
      rosterIndex: rosterIdx,
      bodyIndex: bodyIdx,
      posGal: [...pos],
      popTag,
      radiusGal: Math.hypot(pos[0], pos[2])
    };
  });

  let frameCounter = 0;
  let stepInFlight = false;
  let readbackInFlight = false;
  let disposed = false;

  function syncStarPositionsFromHost() {
    const host = engine.getBodies();
    if (!host) return;
    for (let i = 0; i < starSystems.length; i += 1) {
      const s = starSystems[i];
      const o = s.bodyIndex * 8;
      if (o + 2 < host.length) {
        s.posGal[0] = host[o + 0];
        s.posGal[1] = host[o + 1];
        s.posGal[2] = host[o + 2];
        s.radiusGal = Math.hypot(s.posGal[0], s.posGal[2]);
      }
    }
  }

  function step(dtS) {
    if (disposed) return;
    const dt = Math.max(0.0008, Math.min(0.012, (Number(dtS) || 0.016) * 0.25));
    frameCounter += 1;

    if (!stepInFlight) {
      stepInFlight = true;
      const doRead = (frameCounter % 18 === 0) && !readbackInFlight;
      if (doRead) readbackInFlight = true;
      engine.step({ dt, substeps: 2, readback: doRead })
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

  function getStarById(id) {
    return starSystems.find((s) => s.id === id) || null;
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
    getStarSystems: () => starSystems,
    getStarById,
    getGalaxy: () => galaxy,
    dispose
  });
}
