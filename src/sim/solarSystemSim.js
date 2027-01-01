// Settled WebGPU star-system simulation built on ULG2's `solarSystemNBodyGpu.js`
// (f32x2 Dekker symplectic Velocity-Verlet N-body + asteroids), `orbitalRemoteSensing.js`
// spectroscopy, cooling ramp from molten protoplanets -> solid worlds, and exact
// elemental harvesting profiles from `resourceEconomy.js`.
import { createSolarSystemNBodyEngineWebGpu } from '@ulg/src/runtime/astrophysics/solarSystemNBodyGpu.js';
import { analyzeOrbitalBodySpectroscopy } from '@ulg/src/runtime/astrophysics/orbitalRemoteSensing.js';
import { AU_M, M_SUN_KG } from '../core/universeConstants.js';
import { clamp, hashStringToSeed } from '../core/deterministicRng.js';
import { derivePlanetaryElementalProfile } from './resourceEconomy.js';

const SECONDS_PER_YEAR = 365.25 * 86400;
const AU_YR_TO_MS = AU_M / SECONDS_PER_YEAR;
const COOLING_DURATION_S = 3.2;
const M_EARTH_KG = 5.9722e24;

/**
 * Advances a minor circular-orbit body's position AND velocity vectors together
 * by `dYr` years around `starMassSolar`, keeping `pos · vel = 0` and syncing SI fields.
 */
export function advanceCircularOrbitBodyState(body, starMassSolar, dYr) {
  if (!body || !Array.isArray(body.posAu) || !Array.isArray(body.velAuPerYr)) return false;
  if (!Number.isFinite(dYr) || dYr === 0) return false;
  const x = Number(body.posAu[0]) || 0;
  const z = Number(body.posAu[2]) || 0;
  const r = Math.hypot(x, z);
  if (!(r >= 0.05)) return false;
  const omega = Math.sqrt(Math.max(0.05, Number(starMassSolar) || 1.0) / (r * r * r)) * 2 * Math.PI;
  const dAng = omega * dYr;
  const c = Math.cos(dAng);
  const s = Math.sin(dAng);
  body.posAu[0] = x * c - z * s;
  body.posAu[2] = x * s + z * c;
  const vx = Number(body.velAuPerYr[0]) || 0;
  const vz = Number(body.velAuPerYr[2]) || 0;
  body.velAuPerYr[0] = vx * c - vz * s;
  body.velAuPerYr[2] = vx * s + vz * c;
  if (Array.isArray(body.posM)) {
    body.posM[0] = body.posAu[0] * AU_M;
    body.posM[2] = body.posAu[2] * AU_M;
  }
  if (Array.isArray(body.velMS)) {
    body.velMS[0] = body.velAuPerYr[0] * AU_YR_TO_MS;
    body.velMS[2] = body.velAuPerYr[2] * AU_YR_TO_MS;
  }
  return true;
}

function replaceParenLabel(name, tag) {
  const s = String(name || 'Body').trim();
  if (/\s*\([^)]*\)\s*$/.test(s)) {
    return s.replace(/\s*\([^)]*\)\s*$/, ` (${tag})`);
  }
  return `${s} (${tag})`;
}

/**
 * Reconciles physical body taxonomy when GPU-coalesced radius/mass/envelope
 * fractions outgrow a fallback archetype tag (e.g., 55,000 km "Cryo Dwarf").
 */
export function reconcileBodyPhysicalTaxonomy(spec) {
  if (!spec || spec.isStar || spec.isMinorBody || spec.isCluster) return spec;
  const radiusKm = Number(spec.radiusKm) || (Number(spec.radiusM) || 0) / 1000;
  const massEarth = ((Number(spec.massSolar) || 0) * M_SUN_KG) / M_EARTH_KG;
  const gasFrac = Number(spec.coalescedComposition?.gasEnvelopeFrac) || 0;
  const tempK = Number(spec.tempK) || 200;
  const cls = String(spec.planetClass || '').toLowerCase();

  if (radiusKm >= 28_000 || massEarth >= 45 || (gasFrac >= 0.30 && radiusKm >= 16_000)) {
    if (!cls.includes('gas') && !cls.includes('jupiter')) {
      const isHot = tempK >= 750;
      return {
        ...spec,
        planetClass: isHot ? 'hot-jupiter' : 'gas-giant',
        name: replaceParenLabel(spec.name, isHot ? 'Hot Jupiter' : 'Gas Giant'),
        kind: 2,
        atm: Math.max(Number(spec.atm) || 0, 0.45),
        color0: isHot ? [0.84, 0.52, 0.34] : [0.82, 0.72, 0.56],
        color1: isHot ? [0.42, 0.20, 0.14] : [0.46, 0.36, 0.26]
      };
    }
    return spec;
  }

  if (radiusKm >= 16_000 || (gasFrac >= 0.14 && radiusKm >= 12_500)) {
    if (!cls.includes('giant') && !cls.includes('neptune') && !cls.includes('hycean')) {
      const isIceGiant = radiusKm >= 20_000;
      return {
        ...spec,
        planetClass: isIceGiant ? 'ice-giant' : 'sub-neptune',
        name: replaceParenLabel(spec.name, isIceGiant ? 'Ice Giant' : 'Sub-Neptune'),
        kind: 2,
        atm: Math.max(Number(spec.atm) || 0, 0.40),
        color0: [0.52, 0.74, 0.90],
        color1: [0.22, 0.38, 0.62]
      };
    }
    return spec;
  }

  return spec;
}

/**
 * Determines whether a celestial body exposes a solid landable surface (rocky,
 * ocean, volcanic, icy dwarf, or asteroid) rather than a star or gas/ice envelope.
 */
export function isSolidLandableBody(body) {
  if (!body || body.isStar) return false;
  const radiusM = Number(body.radiusM) || (Number(body.radiusKm) || 0) * 1000;
  if (radiusM >= 1.6e7) return false;
  const cls = String(body.planetClass || body.kind || '').toLowerCase();
  if (/gas|jupiter|neptune|hycean|ice-giant/.test(cls)) return false;
  return true;
}

export function createSolarSystemSim(device, synthesizedSystem, {
  asteroidCount = 512,
  coolingDurationS = COOLING_DURATION_S
} = {}) {
  const starSystem = synthesizedSystem.starSystem || {};
  const catalog = synthesizedSystem.catalog || [];
  const seed = starSystem.seed || hashStringToSeed(synthesizedSystem.systemId || 'sys');

  const engine = createSolarSystemNBodyEngineWebGpu(device, {
    catalog,
    beltZoneAu: synthesizedSystem.beltZoneAu || null,
    asteroidCount,
    seed,
    label: `md-system-${synthesizedSystem.systemId || 'sys'}`
  });

  const primaryStar = catalog.find((b) => b.isStar) || catalog[0] || {
    effectiveTempK: 5778,
    luminositySolar: 1.0,
    massSolar: 1.0
  };

  // Enrich every massive catalog body with spectroscopy & mass-conserving resource profile
  const bodies = engine.catalog.slice(0, engine.massiveCount).map((rawSpec, idx) => {
    const spec = reconcileBodyPhysicalTaxonomy(rawSpec);
    const state64 = engine.getMassiveBodyState64(idx);
    const posAu = state64?.posAu || [spec.aAu || 0, 0, 0];
    const velAuPerYr = state64?.velAuPerYr || [0, 0, 0];
    const posM = [posAu[0] * AU_M, posAu[1] * AU_M, posAu[2] * AU_M];
    const velMS = [velAuPerYr[0] * AU_YR_TO_MS, velAuPerYr[1] * AU_YR_TO_MS, velAuPerYr[2] * AU_YR_TO_MS];
    let spectroscopy = null;
    try {
      spectroscopy = analyzeOrbitalBodySpectroscopy(spec, primaryStar, {
        cToO: starSystem.cToO ?? 0.55,
        seed
      });
    } catch {
      spectroscopy = null;
    }
    const elementalProfile = derivePlanetaryElementalProfile(spec, starSystem);
    const massKg = Math.max(1e15, (Number(spec.massSolar) || 1e-12) * M_SUN_KG);
    const radiusM = Math.max(1500, (Number(spec.radiusKm) || 1000) * 1000);
    return {
      ...spec,
      id: spec.id || `body-${idx}`,
      index: idx,
      posAu: [...posAu],
      velAuPerYr: [...velAuPerYr],
      posM,
      velMS,
      massKg,
      radiusM,
      spectroscopy,
      elementalProfile
    };
  });

  // Add 4 harvestable asteroid-belt cluster nodes inside the synthesized belt zone
  const belt = synthesizedSystem.beltZoneAu;
  if (belt && belt.innerAu > 0) {
    const midAu = 0.5 * (belt.innerAu + belt.outerAu);
    for (let k = 0; k < 4; k += 1) {
      const ang = (k / 4) * Math.PI * 2 + 0.35;
      const rAu = midAu * (0.94 + (k % 2) * 0.12);
      const vCirc = Math.sqrt(Math.max(0.05, primaryStar.massSolar || 1.0) / Math.max(0.1, rAu)) * 2 * Math.PI;
      const posAu = [Math.cos(ang) * rAu, (k % 2 === 0 ? 0.04 : -0.04), Math.sin(ang) * rAu];
      const velAuPerYr = [-Math.sin(ang) * vCirc, 0, Math.cos(ang) * vCirc];
      const astSpec = {
        id: `asteroid-cluster-${k + 1}`,
        name: `Belt Ore Cluster ${k + 1}`,
        planetClass: k % 2 === 0 ? 'iron-asteroid' : 'carbon-asteroid',
        subtitle: `${k % 2 === 0 ? 'Metal-Rich' : 'Carbonaceous'} Main-Belt Cluster · ${rAu.toFixed(2)} AU`,
        kind: 3,
        isStar: false,
        isMinorBody: true,
        isCluster: true,
        aAu: rAu,
        radiusKm: 45 + k * 12,
        radiusM: (45 + k * 12) * 1000,
        massKg: 2.4e18 * (1 + k * 0.25),
        tempK: k % 2 === 0 ? 220 : 155,
        color0: k % 2 === 0 ? [0.68, 0.62, 0.56] : [0.44, 0.42, 0.40],
        color1: [0.24, 0.21, 0.19],
        atm: 0,
        ringed: false,
        coalescedComposition: k % 2 === 0
          ? { feFrac: 0.48, silicateFrac: 0.44, carbonFrac: 0.06, h2oIceFrac: 0.02, superVolFrac: 0, gasEnvelopeFrac: 0 }
          : { feFrac: 0.18, silicateFrac: 0.28, carbonFrac: 0.34, h2oIceFrac: 0.18, superVolFrac: 0.02, gasEnvelopeFrac: 0 }
      };
      bodies.push({
        ...astSpec,
        index: bodies.length,
        posAu,
        velAuPerYr,
        posM: [posAu[0] * AU_M, posAu[1] * AU_M, posAu[2] * AU_M],
        velMS: [velAuPerYr[0] * AU_YR_TO_MS, velAuPerYr[1] * AU_YR_TO_MS, velAuPerYr[2] * AU_YR_TO_MS],
        spectroscopy: analyzeOrbitalBodySpectroscopy(astSpec, primaryStar, { cToO: starSystem.cToO ?? 0.55, seed }),
        elementalProfile: derivePlanetaryElementalProfile(astSpec, starSystem)
      });
    }
  }

  let coolingElapsedS = 0;
  let stepInFlight = false;
  let disposed = false;

  function syncMassiveFromGpu() {
    for (let i = 0; i < engine.massiveCount && i < bodies.length; i += 1) {
      const s64 = engine.getMassiveBodyState64(i);
      if (!s64) continue;
      const b = bodies[i];
      b.posAu[0] = s64.posAu[0];
      b.posAu[1] = s64.posAu[1];
      b.posAu[2] = s64.posAu[2];
      b.velAuPerYr[0] = s64.velAuPerYr[0];
      b.velAuPerYr[1] = s64.velAuPerYr[1];
      b.velAuPerYr[2] = s64.velAuPerYr[2];
      b.posM[0] = s64.posAu[0] * AU_M;
      b.posM[1] = s64.posAu[1] * AU_M;
      b.posM[2] = s64.posAu[2] * AU_M;
      b.velMS[0] = s64.velAuPerYr[0] * AU_YR_TO_MS;
      b.velMS[1] = s64.velAuPerYr[1] * AU_YR_TO_MS;
      b.velMS[2] = s64.velAuPerYr[2] * AU_YR_TO_MS;
    }
  }

  function step(dtS, { timeScale = 1.0 } = {}) {
    if (disposed) return;
    const dt = Math.max(0, Math.min(0.1, Number(dtS) || 0));
    coolingElapsedS = Math.min(coolingDurationS, coolingElapsedS + dt);

    // Match orbital sim rate to view scale: pause/co-orbit beside 4 m VNProbe,
    // gentle timelapse in system overview, up to 16x symplectic timelapse on demand!
    const rawTs = Number(timeScale);
    const ts = Number.isFinite(rawTs) ? clamp(rawTs, 0, 16) : 1.0;
    if (ts <= 0.001) return;

    // Advance belt cluster beacons gently in Keplerian orbit matching the GPU belt
    const dYr = dt * 0.0022 * ts;
    for (let i = engine.massiveCount; i < bodies.length; i += 1) {
      advanceCircularOrbitBodyState(bodies[i], primaryStar.massSolar, dYr);
    }

    if (!stepInFlight) {
      stepInFlight = true;
      const substeps = Math.max(4, Math.min(24, Math.round(6 * Math.min(4, Math.max(1, ts)))));
      const dtSubYr = (0.00005 * ts) / (substeps / 6);
      engine.step({ dtSubYr, substeps, readMassive: true })
        .then(() => {
          if (!disposed) syncMassiveFromGpu();
        })
        .catch((err) => {
          if (!disposed) console.warn('[solarSystemSim] GPU step error:', err);
        })
        .finally(() => {
          stepInFlight = false;
        });
    }
  }

  function getBodyById(id) {
    return bodies.find((b) => b.id === id) || null;
  }

  function getCoolingProgress() {
    return clamp(coolingElapsedS / Math.max(1e-3, coolingDurationS), 0, 1);
  }

  function setCoolingProgress(frac) {
    coolingElapsedS = clamp(frac, 0, 1) * coolingDurationS;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    try { engine.dispose(); } catch { /* ignore */ }
  }

  return Object.freeze({
    step,
    getBodies: () => bodies,
    getBodyById,
    getResidentBuffer: () => engine.getResidentBuffer(),
    getTotalCount: () => engine.totalCount,
    getMassiveCount: () => engine.massiveCount,
    getCoolingProgress,
    setCoolingProgress,
    getSystemSummary: () => ({
      systemId: synthesizedSystem.systemId,
      systemName: synthesizedSystem.systemName,
      architecture: synthesizedSystem.architecture,
      starCount: synthesizedSystem.starCount,
      planetCount: synthesizedSystem.planetCount,
      hasEarthLike: synthesizedSystem.hasEarthLike,
      condensationFrontsAu: synthesizedSystem.condensationFrontsAu,
      beltZoneAu: synthesizedSystem.beltZoneAu,
      metallicityFeH: starSystem.metallicityFeH ?? 0,
      cToO: starSystem.cToO ?? 0.55,
      gpuCoalesced: synthesizedSystem.gpuCoalesced,
      primaryStarTeffK: primaryStar.effectiveTempK || 5778,
      primaryStarLumSolar: primaryStar.luminositySolar || 1.0
    }),
    dispose
  });
}
