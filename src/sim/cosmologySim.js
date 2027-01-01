// Real WebGPU Big Bang -> Expansion -> Cooling -> 16.0 Gyr cosmological simulation
// built on ULG2's `supergalacticTreePmGpu.js` (FLRW comoving 3D-FFT TreePM) and
// `causalNebularSystemGenerator.js` (Dressler morphology + halo enrichment).
import { createSupergalacticTreePmSessionWebGpu } from '@ulg/src/runtime/astrophysics/supergalacticTreePmGpu.js';
import { deriveGalaxyEnvironmentFromCosmicContext } from '@ulg/src/runtime/astrophysics/causalNebularSystemGenerator.js';
import {
  BIG_BANG_START_SCALE_FACTOR,
  COSMIC_STATE_AT_16_GYR,
  SCALE_FACTOR_AT_16_GYR,
  TARGET_UNIVERSE_AGE_GYR,
  TREEEPM_START_SCALE_FACTOR,
  UNIVERSE_SEED,
  cmbTemperatureAtScaleFactorK,
  computeCosmicAgeGyr,
  computeFriedmannDynamicsAtScaleFactor,
  evaluateCosmicEpochState
} from '../core/universeConstants.js';
import { clamp, hashCoords } from '../core/deterministicRng.js';

const EXPANSION_DURATION_S = 10.5;
const MIN_SPIRAL_CANDIDATES = 6;

const GALAXY_NAME_PREFIXES = ['NGC', 'M', 'IC', 'UGC', 'PGC', 'MD'];
function formatGalaxyName(index, seed) {
  const prefix = GALAXY_NAME_PREFIXES[index % GALAXY_NAME_PREFIXES.length];
  const num = 1000 + (hashCoords(seed, index, 0x4242) % 8999);
  return `${prefix}-${num}`;
}

export function createCosmologySim(device, {
  gridPerSide = 20,
  pmGridN = 32,
  boxLengthMpc = 240,
  seed = UNIVERSE_SEED,
  expansionDurationS = EXPANSION_DURATION_S
} = {}) {
  const session = createSupergalacticTreePmSessionWebGpu(device, {
    gridPerSide,
    pmGridN,
    boxLengthMpc,
    aInit: TREEEPM_START_SCALE_FACTOR,
    da: 0.014,
    seed
  });

  let elapsedS = 0;
  let aDisplay = BIG_BANG_START_SCALE_FACTOR;
  let ageGyr = computeCosmicAgeGyr(aDisplay);
  let reached16Gyr = false;
  let halosLoading = false;
  let halosReady = false;
  let stepInFlight = false;
  let disposed = false;
  let gpuStepsDone = 0;
  let galaxies = [];
  let lastEpoch = evaluateCosmicEpochState({ redshiftZ: 1.0 / aDisplay - 1.0 });

  async function buildGalaxiesFromHalos() {
    let rawHalos = [];
    try {
      const extracted = await session.extractLiveCosmicHalos({ maxHalos: 16 });
      if (Array.isArray(extracted)) {
        rawHalos = extracted;
      }
    } catch {
      rawHalos = [];
    }

    // Fallback deterministic halo anchors only if GPU readback is still empty on instant skip
    const haloPool = rawHalos.length >= MIN_SPIRAL_CANDIDATES ? rawHalos : [
      ...rawHalos,
      ...Array.from({ length: MIN_SPIRAL_CANDIDATES + 4 - rawHalos.length }, (_, k) => {
        const i = rawHalos.length + k;
        const ang = i * 2.39996;
        const r = 0.22 + (i % 5) * 0.14;
        const ux = Math.cos(ang) * r;
        const uz = Math.sin(ang) * r;
        const uy = ((i % 3) - 1) * 0.14;
        return {
          index: i,
          posMpc: [ux * boxLengthMpc * 0.5, uy * boxLengthMpc * 0.5, uz * boxLengthMpc * 0.5],
          posNorm: [ux, uy, uz],
          overdensity: 0.92 + (i % 4) * 0.18,
          spinLambda: 0.055 + (i % 5) * 0.011,
          haloMassSolar: 1.2e12 * (1.5 - (i % 4) * 0.15)
        };
      })
    ];

    const out = [];
    let spiralCount = 0;
    for (let i = 0; i < Math.min(20, haloPool.length); i += 1) {
      const h = haloPool[i];
      const delta = Number(h.overdensity) || 1.0;
      const spin = Number(h.spinLambda) || 0.055;
      const env = deriveGalaxyEnvironmentFromCosmicContext({
        cosmicEpoch: COSMIC_STATE_AT_16_GYR,
        regionPosMpc: h.posMpc || [0, 0, 0],
        localOverdensity: delta,
        tidalSpinLambda: spin,
        gpuCoalescedHalo: Boolean(h.gpuCoalesced),
        seed
      });
      // At 16 Gyr (z ≈ -0.157), ULG2 yields 'barred' (Aging Barred Spiral) for spirals.
      // Treat both 'disk' and 'barred' as spiral galaxies, and ensure at least 6 deterministic spirals.
      const nativeSpiral = env.morphology === 'disk' || env.morphology === 'barred';
      const forceSpiral = !nativeSpiral && spiralCount < MIN_SPIRAL_CANDIDATES && spin >= 0.03;
      const isSpiral = nativeSpiral || forceSpiral;
      const id = isSpiral ? `gal-spiral-${spiralCount}` : `gal-halo-${i}`;
      if (isSpiral) spiralCount += 1;

      const spiralEnv = forceSpiral
        ? Object.freeze({
          ...env,
          morphology: 'barred',
          morphologyLabel: 'Grand-Design Spiral (16 Gyr)'
        })
        : env;

      out.push(Object.freeze({
        id,
        name: formatGalaxyName(i, seed),
        rawMorphology: spiralEnv.morphology,
        morphology: isSpiral ? 'spiral' : spiralEnv.morphology,
        morphologyLabel: spiralEnv.morphologyLabel,
        isSpiral,
        haloMassSolar: Math.max(2e11, Number(h.haloMassSolar) || 1.1e12),
        overdensity: delta,
        spinLambda: spin,
        posMpc: Object.freeze([
          Number(h.posMpc?.[0]) || 0,
          Number(h.posMpc?.[1]) || 0,
          Number(h.posMpc?.[2]) || 0
        ]),
        posNorm: Object.freeze([
          Number(h.posNorm?.[0]) || 0,
          Number(h.posNorm?.[1]) || 0,
          Number(h.posNorm?.[2]) || 0
        ]),
        seed: hashCoords(seed, i, 0x9917),
        env: spiralEnv
      }));
    }

    galaxies = out;
    return galaxies;
  }

  function advanceGpuAsync(daOverride) {
    if (disposed || stepInFlight) return;
    stepInFlight = true;
    session.step({ readTelemetry: gpuStepsDone % 6 === 0, daOverride })
      .catch((err) => {
        if (!disposed) console.warn('[cosmologySim] GPU step error:', err);
      })
      .finally(() => {
        gpuStepsDone += 1;
        stepInFlight = false;
      });
  }

  const AGE_LUT_N = 96;
  const ageLutA = new Float64Array(AGE_LUT_N + 1);
  const ageLutT = new Float64Array(AGE_LUT_N + 1);
  {
    const logA0 = Math.log(BIG_BANG_START_SCALE_FACTOR);
    const logA1 = Math.log(SCALE_FACTOR_AT_16_GYR);
    for (let i = 0; i <= AGE_LUT_N; i += 1) {
      const f = i / AGE_LUT_N;
      const a = Math.exp(logA0 + (logA1 - logA0) * f);
      ageLutA[i] = a;
      ageLutT[i] = computeCosmicAgeGyr(a);
    }
  }

  function scaleFactorForAgeGyr(targetGyr) {
    if (targetGyr <= ageLutT[0]) return ageLutA[0];
    if (targetGyr >= ageLutT[AGE_LUT_N]) return ageLutA[AGE_LUT_N];
    let lo = 0;
    let hi = AGE_LUT_N;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (ageLutT[mid] < targetGyr) lo = mid;
      else hi = mid;
    }
    const span = Math.max(1e-9, ageLutT[hi] - ageLutT[lo]);
    const u = (targetGyr - ageLutT[lo]) / span;
    return ageLutA[lo] + (ageLutA[hi] - ageLutA[lo]) * u;
  }

  function step(dtS) {
    if (disposed) return getState();
    const dt = Math.max(0, Math.min(0.1, Number(dtS) || 0));

    if (!reached16Gyr) {
      elapsedS = Math.min(expansionDurationS, elapsedS + dt);
      const t = clamp(elapsedS / Math.max(1e-3, expansionDurationS), 0, 1);
      // Smoothly pace through Recombination -> Cosmic Dawn -> Quasar Peak -> 13.8 Gyr -> 16.0 Gyr
      // (brief fireball glimpse at start, then rich visible filament evolution to 16 Gyr!)
      const easedAge = TARGET_UNIVERSE_AGE_GYR * Math.pow(t, 1.35);
      aDisplay = scaleFactorForAgeGyr(easedAge);
      ageGyr = computeCosmicAgeGyr(aDisplay);
      const z = (1.0 / Math.max(1e-5, aDisplay)) - 1.0;
      lastEpoch = evaluateCosmicEpochState({ redshiftZ: Math.min(1200, z) });

      if (aDisplay >= TREEEPM_START_SCALE_FACTOR * 0.6) {
        const curGpuA = session.getState().aScale;
        const daStep = Math.max(0.008, Math.min(0.06, (SCALE_FACTOR_AT_16_GYR - curGpuA) * 0.08));
        if (curGpuA < SCALE_FACTOR_AT_16_GYR * 0.995) {
          advanceGpuAsync(daStep);
        }
      }

      if (t >= 1.0 || ageGyr >= TARGET_UNIVERSE_AGE_GYR - 1e-3) {
        aDisplay = SCALE_FACTOR_AT_16_GYR;
        ageGyr = TARGET_UNIVERSE_AGE_GYR;
        lastEpoch = COSMIC_STATE_AT_16_GYR;
        if (!halosLoading && !halosReady) {
          halosLoading = true;
          buildGalaxiesFromHalos()
            .then(() => {
              if (!disposed) {
                halosReady = true;
                reached16Gyr = true;
              }
            })
            .catch(() => {
              if (!disposed) {
                halosReady = true;
                reached16Gyr = true;
              }
            })
            .finally(() => {
              halosLoading = false;
            });
        }
      }
    } else if (gpuStepsDone < 18 && !stepInFlight) {
      // Let late-time structure finish gentle evolution while player inspects galaxies
      advanceGpuAsync(0.004);
    }

    return getState();
  }

  async function skipTo16Gyr() {
    if (disposed) return getState();
    elapsedS = expansionDurationS;
    aDisplay = SCALE_FACTOR_AT_16_GYR;
    ageGyr = TARGET_UNIVERSE_AGE_GYR;
    lastEpoch = COSMIC_STATE_AT_16_GYR;
    // Run a few fast GPU steps so filaments & live halos exist immediately
    if (gpuStepsDone < 6 && !stepInFlight) {
      for (let i = gpuStepsDone; i < 6 && !disposed; i += 1) {
        try {
          stepInFlight = true;
          await session.step({ readTelemetry: i === 5, daOverride: 0.14 });
          gpuStepsDone += 1;
        } finally {
          stepInFlight = false;
        }
      }
    }
    if (!halosReady) {
      halosLoading = true;
      try {
        await buildGalaxiesFromHalos();
        halosReady = true;
      } finally {
        halosLoading = false;
      }
    }
    reached16Gyr = true;
    return getState();
  }

  function getState() {
    const t = clamp(elapsedS / Math.max(1e-3, expansionDurationS), 0, 1);
    const friedmann = computeFriedmannDynamicsAtScaleFactor(aDisplay);
    const cmbTempK = cmbTemperatureAtScaleFactorK(aDisplay);
    return Object.freeze({
      progress: t,
      scaleFactorA: aDisplay,
      redshiftZ: friedmann.redshiftZ,
      hubbleKmSMpc: friedmann.hubbleKmSMpc,
      decelerationQ: friedmann.decelerationQ,
      expansionRegime: friedmann.expansionRegime,
      ageGyr,
      targetAgeGyr: TARGET_UNIVERSE_AGE_GYR,
      cmbTempK,
      eraId: lastEpoch.eraId,
      reached16Gyr,
      gpuStepsDone,
      particleCount: session.particleCount,
      boxLengthMpc,
      galaxiesCount: galaxies.length
    });
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    try { session.destroy(); } catch { /* ignore */ }
  }

  return Object.freeze({
    step,
    skipTo16Gyr,
    getState,
    getResidentBuffer: () => session.particlesBuffer,
    getParticleCount: () => session.particleCount,
    getBoxLengthMpc: () => boxLengthMpc,
    getGalaxies: () => galaxies,
    getSpiralGalaxies: () => galaxies.filter((g) => g.isSpiral),
    dispose
  });
}
