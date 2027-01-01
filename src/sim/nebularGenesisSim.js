// Realtime WebGPU first-principles nebular-theory star system formation built on
// ULG2's `nebularSystemCoalescenceGpu.js` (5-species condensation, snow line, Lindblad
// gaps, Type I/II migration, XUV dispersal) -> `synthesizeNebularPlanetarySystem`.
// Uses continuous `linearAuBlend` (0 -> 1) so settling into true linear AU orbits has ZERO cut!
import { createNebularSystemCoalescenceSessionWebGpu } from '@ulg/src/runtime/astrophysics/nebularSystemCoalescenceGpu.js';
import { createNebularMhdCollapseSessionWebGpu } from '@ulg/src/runtime/astrophysics/nebularMhdCollapseGpu.js';
import { synthesizeNebularPlanetarySystem } from '@ulg/src/runtime/astrophysics/causalNebularSystemGenerator.js';
import { clamp, hashStringToSeed } from '../core/deterministicRng.js';
import { smoothstep } from '../core/continuousCamera.js';

const GENESIS_STAGES = Object.freeze([
  { id: 'collapse', label: 'Disk Collapse & Viscous Heating', endFrac: 0.25 },
  { id: 'condense', label: 'Condensation & 170 K Frost Line', endFrac: 0.55 },
  { id: 'accrete', label: 'Planetesimal Accretion & Gaps', endFrac: 0.85 },
  { id: 'disperse', label: 'XUV Photoevaporation & AU Settling', endFrac: 1.0 }
]);

const DEFAULT_DURATION_S = 8.5;

/**
 * First-principles protoplanetary disk age & XUV photoevaporation lifetime
 * following ALMA/Spitzer observational scaling: `t_disk ∝ M_*^-0.65`.
 */
export function computeNebularDiskAgeMyr(progress, starMassSolar = 1.0) {
  const m = Math.max(0.08, Number(starMassSolar) || 1.0);
  const diskLifetimeMyr = clamp(5.0 * Math.pow(m, -0.65), 1.5, 14.0);
  const p = clamp(Number(progress) || 0, 0, 1);
  const diskAgeMyr = 0.05 + (diskLifetimeMyr - 0.05) * Math.pow(p, 1.35);
  return Object.freeze({ diskAgeMyr, diskLifetimeMyr });
}

export function createNebularGenesisSim(device, starSystem, {
  parcelCount = 4096,
  durationS = DEFAULT_DURATION_S,
  seedBump = 0
} = {}) {
  const stars = starSystem?.stars || [{ massSolar: 1.0, luminositySolar: 1.0, effectiveTempK: 5778 }];
  const primary = stars[0];
  const isCircumbinary = starSystem?.architecture === 'binary-p-type' || starSystem?.architecture === 'hierarchical-trinary';
  const starMassSolar = isCircumbinary ? (primary.massSolar + (stars[1]?.massSolar || 0)) : primary.massSolar;
  const starLuminositySolar = isCircumbinary ? (primary.luminositySolar + (stars[1]?.luminositySolar || 0)) : primary.luminositySolar;
  const seed = ((starSystem?.seed || hashStringToSeed(starSystem?.id || 'star')) + seedBump * 7919) >>> 0;

  const session = createNebularSystemCoalescenceSessionWebGpu(device, {
    parcelCount,
    starMassSolar: Math.max(0.1, Number(starMassSolar) || 1.0),
    starLuminositySolar: Math.max(1e-4, Number(starLuminositySolar) || 1.0),
    metallicitySolar: Math.max(0.01, Math.min(3.5, Math.pow(10, Number(starSystem?.metallicityFeH) || 0))),
    cToO: Number(starSystem?.cToO) || 0.55,
    gasFraction: Number(starSystem?.gasFraction ?? starSystem?.galaxyEnv?.gasFraction) || 0.22,
    rMinStableAu: Number(starSystem?.rMinStableAu) || 0.14,
    rMaxStableAu: Number(starSystem?.rMaxStableAu) || 28.0,
    seed,
    label: `md-nebula-${starSystem?.id || 'sys'}`
  });

  let mhdSession = null;
  let mhdStepInFlight = false;
  try {
    mhdSession = createNebularMhdCollapseSessionWebGpu(device, {
      gridN: 16,
      tracerCount: 1024,
      boxSize: 12.0,
      seed: (seed ^ 0x4d4844) >>> 0,
      label: `md-mhd-${starSystem?.id || 'sys'}`
    });
  } catch (err) {
    console.warn('[nebularGenesisSim] MHD bipolar jets unavailable:', err?.message || err);
    mhdSession = null;
  }

  let elapsedS = 0;
  let timeScale = 1.0;
  let stepInFlight = false;
  let complete = false;
  let completing = false;
  let completePromise = null;
  let disposed = false;
  let synthesized = null;
  let frameCount = 0;
  let cachedCount = 0;

  function resolveStage(progress) {
    for (const s of GENESIS_STAGES) {
      if (progress <= s.endFrac) return s;
    }
    return GENESIS_STAGES[GENESIS_STAGES.length - 1];
  }

  function finalizeSystem() {
    if (synthesized) return synthesized;
    const disk = session.getCoalescedDisk?.() || null;
    synthesized = synthesizeNebularPlanetarySystem(starSystem, {
      gpuCoalescedDisk: disk,
      seedOverride: seed
    });
    complete = true;
    return synthesized;
  }

  function getProgress() {
    return clamp(elapsedS / Math.max(1e-3, durationS), 0, 1);
  }

  function getLinearAuBlend() {
    return smoothstep(0.68, 1.0, getProgress());
  }

  function getDustAlpha() {
    return 1.0 - 0.85 * smoothstep(0.76, 1.0, getProgress());
  }

  function getMhdJetAlpha() {
    if (!mhdSession) return 0;
    return 1.0 - smoothstep(0.42, 0.70, getProgress());
  }

  function disposeMhd() {
    if (mhdSession) {
      try { mhdSession.dispose(); } catch { /* ignore */ }
      mhdSession = null;
    }
  }

  function getRenderSpheres({
    scale = 1.0,
    linearAuBlend = getLinearAuBlend(),
    scaleAuToWorld = 0.0,
    starRadiusWorld = 0.0
  } = {}) {
    try {
      const list = session.getCoalescedRenderSpheres(scale, {
        progress: getProgress(),
        linearAuBlend,
        scaleAuToWorld,
        starRadiusWorld
      }) || [];
      cachedCount = Math.max(0, list.length - 1);
      return list;
    } catch {
      return [];
    }
  }

  function step(dtS) {
    if (disposed || complete || completing) return getState();
    const dt = Math.max(0, Math.min(0.1, Number(dtS) || 0));
    elapsedS = Math.min(durationS, elapsedS + dt * timeScale);
    const progress = getProgress();
    frameCount += 1;

    if (mhdSession) {
      if (progress >= 0.72) {
        disposeMhd();
      } else if (timeScale > 0 && !mhdStepInFlight) {
        mhdStepInFlight = true;
        mhdSession.step({ dt: 0.016, substeps: 5, readTelemetry: false })
          .catch(() => {})
          .finally(() => {
            mhdStepInFlight = false;
          });
      }
    }

    if (timeScale > 0 && !stepInFlight) {
      stepInFlight = true;
      const doAnnuli = (frameCount % 8 === 0) || progress >= 0.96;
      session.step({
        dt: 0.024,
        substeps: Math.max(2, Math.min(20, Math.round(6 * timeScale))),
        gravityCadence: 4,
        readTelemetry: doAnnuli,
        readAnnuli: doAnnuli
      })
        .then(() => {
          if (disposed) return;
          if (progress >= 1.0 && !complete) {
            finalizeSystem();
          }
        })
        .catch((err) => {
          if (!disposed) console.warn('[nebularGenesisSim] GPU step error:', err);
        })
        .finally(() => {
          stepInFlight = false;
        });
    } else if (progress >= 1.0 && !complete) {
      finalizeSystem();
    }

    return getState();
  }

  async function completeNow() {
    if (disposed || complete) return getState();
    if (completePromise) return completePromise;
    completing = true;
    disposeMhd();
    completePromise = (async () => {
      try {
        await session.coalesceSystemBurst({ substeps: 160, chunkSize: 80, gravityCadence: 6, dt: 0.024 });
        if (disposed) return getState();
        elapsedS = durationS;
        finalizeSystem();
      } catch (err) {
        if (disposed) return getState();
        console.warn('[nebularGenesisSim] burst fallback:', err?.message || err);
        elapsedS = durationS;
        finalizeSystem();
      } finally {
        completing = false;
        completePromise = null;
      }
      return getState();
    })();
    return completePromise;
  }

  function setTimeScale(mult) {
    const val = Number(mult);
    timeScale = Number.isFinite(val) ? clamp(val, 0.0, 6.0) : 1.0;
  }

  function getState() {
    const progress = getProgress();
    const stage = resolveStage(progress);
    const { diskAgeMyr, diskLifetimeMyr } = computeNebularDiskAgeMyr(progress, starMassSolar);
    return Object.freeze({
      progress,
      diskAgeMyr,
      diskLifetimeMyr,
      linearAuBlend: getLinearAuBlend(),
      dustAlpha: getDustAlpha(),
      timeScale,
      stageId: stage.id,
      stageLabel: stage.label,
      complete,
      snowLineAu: session.snowLineAu,
      rMinStableAu: session.rMinStableAu,
      rMaxStableAu: session.rMaxStableAu,
      stepIndex: session.stepIndex,
      parcelCount: session.parcelCount,
      diskArchitecture: session.diskArchitecture,
      planetCandidateCount: cachedCount
    });
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    disposeMhd();
    try { session.dispose(); } catch { /* ignore */ }
  }

  return Object.freeze({
    step,
    completeNow,
    setTimeScale,
    getState,
    getLinearAuBlend,
    getDustAlpha,
    getMhdJetAlpha,
    getMhdJetsBuffer: () => mhdSession?.getResidentTracersBuffer?.() || null,
    getMhdTracerCount: () => mhdSession?.tracerCount || 0,
    getResidentParcelsBuffer: () => session.getResidentParcelsBuffer(),
    getParcelCount: () => session.parcelCount,
    getRenderSpheres,
    getSynthesizedSystem: () => synthesized,
    getStarSystem: () => starSystem,
    dispose
  });
}
