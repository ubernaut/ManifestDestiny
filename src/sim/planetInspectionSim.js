// Deep planetary inspection combining exact hydrostatic interior metrics with
// ULG2's real 3D 5-species SPH planetary differentiation & spherical geology map
// (`planetaryGenesisSphGpu.js`). Zero fake maps; VRAM disposed cleanly on switch.
import { createPlanetaryGenesisSphSessionWebGpu } from '@ulg/src/runtime/astrophysics/planetaryGenesisSphGpu.js';
import { G_SI, M_EARTH_KG, M_SUN_KG } from '../core/universeConstants.js';
import { clamp, hashStringToSeed } from '../core/deterministicRng.js';
import { analyzeSphGeologySnapshot } from './planetaryGeologyEngine.js';

export const SPH_SURFACE_PATCH_N = 256;

/**
 * Pure deterministic planetary interior structure & gravity summary derived from
 * nebular condensate fractions and SI mass/radius (safe to unit-test in Node).
 */
export function computeInteriorSummary(bodySpec = {}) {
  const radiusM = Math.max(1000, Number(bodySpec.radiusM) || (Number(bodySpec.radiusKm) || 1000) * 1000);
  const massKg = Math.max(
    1e12,
    Number(bodySpec.massKg)
      || (Number(bodySpec.massSolar) ? Number(bodySpec.massSolar) * M_SUN_KG : 0)
      || (Number(bodySpec.massEarth) ? Number(bodySpec.massEarth) * M_EARTH_KG : 0)
      || (4 / 3) * Math.PI * Math.pow(radiusM, 3) * 3500
  );
  const volM3 = (4 / 3) * Math.PI * radiusM * radiusM * radiusM;
  const meanDensityKgM3 = massKg / Math.max(1, volM3);
  const surfaceGravityMS2 = (G_SI * massKg) / (radiusM * radiusM);
  const escapeVelKmS = Math.sqrt((2 * G_SI * massKg) / radiusM) / 1000;

  const comp = bodySpec.coalescedComposition || {};
  const prof = bodySpec.elementalProfile?.condensates || {};
  const rawVals = [
    comp.feFrac ?? prof.feFrac,
    comp.silicateFrac ?? comp.silFrac ?? prof.silFrac,
    comp.carbonFrac ?? prof.carbonFrac,
    comp.h2oIceFrac ?? comp.h2oFrac ?? prof.h2oFrac,
    comp.superVolFrac ?? prof.superVolFrac,
    comp.gasEnvelopeFrac ?? comp.gasEnvFrac ?? prof.gasEnvFrac
  ];
  const hasExplicitComp = rawVals.some((v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v)));
  const pickFrac = (v, fb) => {
    if (v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v))) {
      return Math.max(0, Number(v));
    }
    return hasExplicitComp ? 0 : fb;
  };
  const fe = pickFrac(rawVals[0], 0.25);
  const sil = pickFrac(rawVals[1], 0.45);
  const carb = pickFrac(rawVals[2], 0.06);
  const h2o = pickFrac(rawVals[3], 0.14);
  const vol = pickFrac(rawVals[4], 0.05);
  const gas = pickFrac(rawVals[5], 0.05);
  const sum = fe + sil + carb + h2o + vol + gas || 1;

  const coreFrac = fe / sum;
  const mantleFrac = (sil + carb * 0.55) / sum;
  const crustOceanFrac = (h2o + carb * 0.45 + vol) / sum;
  const envelopeFrac = gas / sum;
  const centralPressureGpa = Math.max(
    0.001,
    (3 / (8 * Math.PI)) * G_SI * massKg * massKg / Math.pow(radiusM, 4) / 1e9
  );
  const dynamoActive = coreFrac > 0.12 && centralPressureGpa > 12 && !String(bodySpec.planetClass || '').includes('asteroid');
  // Core radius ratio scales roughly as (core mass fraction)^(1/3) adjusted for Fe compression
  const coreRadiusRatio = clamp(Math.pow(coreFrac, 0.34) * 0.88, 0.05, 0.82);
  // Two-layer hydrostatic Moment-of-Inertia factor I / (M R²)
  const xc = coreRadiusRatio;
  const shellTerm = (1 - Math.pow(xc, 5)) / Math.max(1e-6, 1 - Math.pow(xc, 3));
  const rawMoi = 0.4 * (coreFrac * xc * xc + (1 - coreFrac) * shellTerm);
  const momentOfInertiaFactor = clamp(rawMoi * (1 - 0.32 * envelopeFrac), 0.18, 0.40);

  // Deterministic hydrostatic radial pressure & temperature curve (16 samples: r=0 core -> r=R surface)
  const surfTempK = Math.max(30, Number(bodySpec.tempK) || 250);
  const coreTempK = clamp(surfTempK + Math.pow(centralPressureGpa, 0.55) * (240 + coreFrac * 180), Math.max(300, surfTempK), 35_000);
  const radialProfile = [];
  for (let i = 0; i < 16; i += 1) {
    const rNorm = i / 15;
    const x = Math.max(0, 1 - rNorm * rNorm);
    const pNorm = Math.pow(x, 1.35);
    const tK = surfTempK + (coreTempK - surfTempK) * Math.pow(x, 0.72);
    radialProfile.push(Object.freeze({ rNorm, pNorm, tK }));
  }

  return Object.freeze({
    radiusKm: radiusM / 1000,
    massKg,
    meanDensityKgM3,
    surfaceGravityMS2,
    escapeVelKmS,
    centralPressureGpa,
    coreTempK,
    coreRadiusRatio,
    momentOfInertiaFactor,
    dynamoActive,
    radialProfile: Object.freeze(radialProfile),
    layers: Object.freeze({
      coreFrac,
      mantleFrac,
      crustOceanFrac,
      envelopeFrac
    })
  });
}

export function isEligibleForSphGeology(bodySpec) {
  if (!bodySpec || bodySpec.isStar) return false;
  const cls = String(bodySpec.planetClass || '').toLowerCase();
  if (cls.includes('gas-giant') || cls.includes('jupiter') || cls.includes('ice-giant') || cls.includes('neptune')) {
    return false;
  }
  return true;
}

export function createPlanetInspectionManager(device) {
  let activeBodyKey = null;
  let activeBodyId = null;
  let activeSession = null;
  let activeInterior = null;
  let activeGeology = null;
  let activeBodySpec = null;
  let activeNebulaEnv = null;
  let activeStatus = 'idle'; // 'idle' | 'computing' | 'ready' | 'analytic-only' | 'error'
  let replaying = false;
  let replayInFlight = false;
  let requestSeq = 0;
  let disposed = false;

  function clearSession() {
    if (activeSession) {
      try { activeSession.dispose(); } catch { /* ignore */ }
      activeSession = null;
    }
  }

  function clear() {
    requestSeq += 1;
    activeBodyKey = null;
    activeBodyId = null;
    activeInterior = null;
    activeGeology = null;
    activeBodySpec = null;
    activeNebulaEnv = null;
    replaying = false;
    activeStatus = 'idle';
    clearSession();
  }

  async function inspectBody(bodySpec, { systemId = '', nebulaEnv = null, systemAgeGyr = 4.5, onReady = null } = {}) {
    if (disposed || !bodySpec) return null;
    const key = `${systemId || 'sys'}:${bodySpec.id}`;
    if (key === activeBodyKey && (activeStatus === 'ready' || activeStatus === 'computing' || activeStatus === 'analytic-only')) {
      return getState();
    }
    const seq = ++requestSeq;
    activeBodyKey = key;
    activeBodyId = bodySpec.id;
    activeBodySpec = bodySpec;
    activeNebulaEnv = nebulaEnv;
    activeInterior = computeInteriorSummary(bodySpec);
    activeGeology = null;
    replaying = false;
    clearSession();

    if (!device || !isEligibleForSphGeology(bodySpec)) {
      activeGeology = analyzeSphGeologySnapshot({
        genesisParams: {
          feCoreFrac: activeInterior.layers.coreFrac,
          felsicCrustFrac: activeInterior.layers.crustOceanFrac,
          tempK: bodySpec.tempK,
          hasOcean: false,
          isCryoWorld: (Number(bodySpec.tempK) || 288) < 205,
          tectonicMobility: 0.1
        },
        bodySpec,
        nebulaEnv
      });
      activeStatus = 'analytic-only';
      onReady?.(getState());
      return getState();
    }

    activeStatus = 'computing';
    try {
      const seed = hashStringToSeed(key);
      const session = createPlanetaryGenesisSphSessionWebGpu(device, bodySpec, {
        parcelCount: 3072,
        gridN: 24,
        mapWidth: 256,
        mapHeight: 128,
        targetSteps: 40,
        nebulaEnv,
        systemAgeGyr,
        seed,
        label: `md-sph-${bodySpec.id || 'world'}`
      });
      if (disposed || seq !== requestSeq) {
        session.dispose();
        return null;
      }
      activeSession = session;
      const sphTel = await session.stepBurst({
        totalSubsteps: 40,
        chunkSize: 20,
        dt: 0.032,
        erosionPasses: 12,
        readTelemetry: true
      });
      if (disposed || seq !== requestSeq) {
        if (activeSession === session) clearSession();
        else session.dispose();
        return null;
      }
      const geoF32 = await session.exportGeologyMapSnapshot();
      if (disposed || seq !== requestSeq) {
        if (activeSession === session) clearSession();
        else session.dispose();
        return null;
      }
      activeGeology = analyzeSphGeologySnapshot({
        geoF32,
        width: session.mapWidth,
        height: session.mapHeight,
        genesisParams: session.genesisParams,
        sphTelemetry: sphTel,
        bodySpec,
        nebulaEnv
      });
      activeStatus = 'ready';
      onReady?.(getState());
      return getState();
    } catch (err) {
      if (disposed || seq !== requestSeq) return null;
      console.warn('[planetInspectionSim] SPH geology unavailable:', err?.message || err);
      clearSession();
      activeGeology = analyzeSphGeologySnapshot({ bodySpec, nebulaEnv });
      activeStatus = 'error';
      onReady?.(getState());
      return getState();
    }
  }

  async function extractLandingPatch(landingSite = null) {
    if (disposed || !activeSession || activeStatus !== 'ready') return null;
    try {
      return await activeSession.extractLocalSurfacePatch({
        latDeg: Number(landingSite?.latDeg) || 24.0,
        lonDeg: Number(landingSite?.lonDeg) || 0.0,
        patchN: SPH_SURFACE_PATCH_N,
        angularSpanRad: 0.36,
        erosionPasses: 20
      });
    } catch (err) {
      console.warn('[planetInspectionSim] extractLocalSurfacePatch failed:', err?.message || err);
      return null;
    }
  }

  function getActiveSphMap() {
    if (!activeSession || activeStatus !== 'ready') return null;
    const gp = activeSession.genesisParams || {};
    return {
      bodyId: activeBodyId,
      buffer: activeSession.getResidentSphGeologyBuffer(),
      width: activeSession.mapWidth,
      height: activeSession.mapHeight,
      seaLevelNorm: Number.isFinite(Number(gp.seaLevelNorm)) ? Number(gp.seaLevelNorm) : 0.45,
      hasOcean: Boolean(gp.hasOcean),
      isMagmaOcean: Boolean(gp.isMagmaOcean),
      isCryoWorld: Boolean(gp.isCryoWorld),
      ready: true
    };
  }

  function getActiveSphParcels() {
    if (!activeSession) return null;
    return {
      bodyId: activeBodyId,
      buffer: activeSession.getResidentParcelsBuffer(),
      count: activeSession.parcelCount,
      geoTimeMyr: activeSession.geoTimeMyr,
      stepIndex: activeSession.stepIndex,
      replaying
    };
  }

  function startGenesisReplay() {
    if (disposed || !activeSession || typeof activeSession.resetToProtoplanet !== 'function') return false;
    activeSession.resetToProtoplanet();
    replaying = true;
    return true;
  }

  function stepGenesisReplay({ onFinished = null } = {}) {
    if (disposed || !activeSession || !replaying || replayInFlight) return false;
    if (activeSession.stepIndex >= 40) {
      replaying = false;
      return false;
    }
    replayInFlight = true;
    const seq = requestSeq;
    activeSession.step({ substeps: 2, dt: 0.032, updateSurfaceMap: true, erosionPasses: 4, readTelemetry: false })
      .then(async () => {
        if (disposed || seq !== requestSeq || !activeSession) return;
        if (activeSession.stepIndex >= 40) {
          replaying = false;
          const geoF32 = await activeSession.exportGeologyMapSnapshot();
          if (!disposed && seq === requestSeq && activeSession) {
            activeGeology = analyzeSphGeologySnapshot({
              geoF32,
              width: activeSession.mapWidth,
              height: activeSession.mapHeight,
              genesisParams: activeSession.genesisParams,
              bodySpec: activeBodySpec || {},
              nebulaEnv: activeNebulaEnv
            });
            onFinished?.(getState());
          }
        }
      })
      .catch(() => { replaying = false; })
      .finally(() => { replayInFlight = false; });
    return true;
  }

  function getState() {
    return {
      bodyId: activeBodyId,
      status: activeStatus,
      interior: activeInterior,
      geology: activeGeology,
      replaying,
      sphReady: activeStatus === 'ready' && Boolean(activeSession)
    };
  }

  function dispose() {
    disposed = true;
    requestSeq += 1;
    clearSession();
  }

  return Object.freeze({
    inspectBody,
    extractLandingPatch,
    getActiveSphMap,
    getActiveSphParcels,
    startGenesisReplay,
    stepGenesisReplay,
    getState,
    clear,
    dispose
  });
}
