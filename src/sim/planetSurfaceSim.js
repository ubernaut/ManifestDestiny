// Planetary Surface Landing, Hover/Rover Traversal & Core-Drill Harvesting Simulator.
// Wraps ULG2's real GPU 2-ring terrain clipmap (`createPlanetarySurfaceSessionWebGpu`)
// fed directly by the planet's 1-to-1 SPH local geology patch (`sphSurfacePatch`),
// governed by true local gravity `g`, atmospheric density, and surface mineral enrichment!
import {
  createPlanetarySurfaceSessionWebGpu,
  evaluatePlanetaryTerrainHeight
} from '@ulg/src/runtime/astrophysics/planetarySurfaceVehiclesGpu.js';
import { clamp, hashStringToSeed, mulberry32 } from '../core/deterministicRng.js';
import { applySiteMineralEnrichment } from './planetaryGeologyEngine.js';

/**
 * Generates 3 deterministic, terrain-anchored mineral outcrop crystal veins around `[0, 0]`
 * adapted to the planet's SPH mineralogy (silicate/volcanic, carbon/SiC, or cryo-ice).
 */
export function generateSurfaceOutcrops(landingSite = null, geology = null, evalHeightFn = () => 0, seed = 20270101) {
  const rand = mulberry32((Number(seed) || 20270101) ^ 0x4b1d7f);
  const leadId = geology?.minerals?.[0]?.id || '';
  const isCryo = leadId === 'water-ice';
  const isCarbon = leadId === 'graphite' || leadId === 'moissanite';

  const defs = isCryo
    ? [
      { id: 'outcrop-clathrate', name: 'Clathrate Geyser Spire', shortLabel: 'Clathrate Vent', color: [0.32, 0.88, 1.0], bonus: { C: 2.3, H: 1.9, O: 1.6 } },
      { id: 'outcrop-ammonia', name: 'Ammonia Hydrate Ridge', shortLabel: 'NH3 Crystal', color: [0.68, 0.78, 1.0], bonus: { N: 2.4, O: 1.7, H: 1.8 } },
      { id: 'outcrop-regolith', name: 'Cryo-Vent Metal Vein', shortLabel: 'Fe-Ni Vent', color: [1.0, 0.82, 0.36], bonus: { Fe: 2.2, Ni: 2.4, Cu: 2.1 } }
    ]
    : (isCarbon
      ? [
        { id: 'outcrop-sic', name: 'Moissanite SiC Vein', shortLabel: 'SiC Vein', color: [0.35, 0.96, 0.82], bonus: { Si: 2.4, C: 2.2 } },
        { id: 'outcrop-tic', name: 'Titanium Carbide Cluster', shortLabel: 'TiC Spire', color: [0.58, 0.82, 1.0], bonus: { Ti: 2.5, C: 2.0, W: 1.9 } },
        { id: 'outcrop-cohenite', name: 'Cohenite Iron Seam', shortLabel: 'Fe-Ni Seam', color: [1.0, 0.76, 0.32], bonus: { Fe: 2.3, Ni: 2.3, U: 1.8 } }
      ]
      : [
        { id: 'outcrop-ilmenite', name: 'Ilmenite Oxide Vein', shortLabel: 'Ilmenite Vein', color: [1.0, 0.74, 0.28], bonus: { Ti: 2.4, Fe: 2.0 } },
        { id: 'outcrop-pegmatite', name: 'Pegmatite Crystal Spire', shortLabel: 'Pegmatite Spire', color: [0.46, 0.86, 1.0], bonus: { Al: 2.3, Li: 2.5, Si: 1.8, U: 2.2 } },
        { id: 'outcrop-sulfide', name: 'Hydrothermal Sulfide Vent', shortLabel: 'Sulfide Vent', color: [0.30, 0.96, 0.64], bonus: { Cu: 2.4, W: 2.3, Ni: 2.1 } }
      ]);

  return defs.map((d, idx) => {
    const angle = (idx / defs.length) * Math.PI * 2 + 0.52 + (rand() - 0.5) * 0.45;
    const dist = 34 + idx * 18 + rand() * 14;
    const x = Math.cos(angle) * dist;
    const z = Math.sin(angle) * dist;
    const y = Number(evalHeightFn(x, z)) || 0;
    return Object.freeze({
      id: d.id,
      name: d.name,
      shortLabel: d.shortLabel,
      x,
      z,
      y,
      color: Object.freeze(d.color),
      enrichmentMultipliers: Object.freeze(d.bonus),
      siteId: landingSite?.id || null
    });
  });
}

export function computeOutcropAutopilotStep(probeXZ = [0, 0], targetXZ = [0, 0], altitudeAglM = 0) {
  const dx = (Number(targetXZ?.[0]) || 0) - (Number(probeXZ?.[0]) || 0);
  const dz = (Number(targetXZ?.[1]) || 0) - (Number(probeXZ?.[1]) || 0);
  const distM = Math.hypot(dx, dz);
  if (distM <= 5.5) {
    return { arrived: true, strafe: 0, throttle: 0, targetAltM: 0, distM };
  }
  const inv = 1 / distM;
  return {
    arrived: false,
    strafe: dx * inv,
    throttle: dz * inv,
    targetAltM: 4.5,
    distM,
    altErrorM: 4.5 - (Number(altitudeAglM) || 0)
  };
}

export function raycastTerrainHeight(origin, dir, evalHeightFn = () => 0, { maxDistM = 240, stepM = 2.0 } = {}) {
  if (!Array.isArray(origin) || !Array.isArray(dir)) return null;
  const dLen = Math.hypot(dir[0] || 0, dir[1] || 0, dir[2] || 0);
  if (dLen < 1e-6) return null;
  const dx = dir[0] / dLen;
  const dy = dir[1] / dLen;
  const dz = dir[2] / dLen;
  const ox = Number(origin[0]) || 0;
  const oy = Number(origin[1]) || 0;
  const oz = Number(origin[2]) || 0;

  let prevT = 0;
  let prevDiff = oy - (Number(evalHeightFn(ox, oz)) || 0);
  const step = Math.max(0.25, Number(stepM) || 2.0);
  const maxD = Math.max(step, Number(maxDistM) || 240);

  for (let t = step; t <= maxD; t += step) {
    const px = ox + dx * t;
    const py = oy + dy * t;
    const pz = oz + dz * t;
    const diff = py - (Number(evalHeightFn(px, pz)) || 0);
    if (diff <= 0) {
      let lo = prevT;
      let hi = t;
      for (let k = 0; k < 6; k += 1) {
        const mid = (lo + hi) * 0.5;
        const mDiff = (oy + dy * mid) - (Number(evalHeightFn(ox + dx * mid, oz + dz * mid)) || 0);
        if (mDiff <= 0) hi = mid;
        else lo = mid;
      }
      const fx = ox + dx * hi;
      const fz = oz + dz * hi;
      const fy = Number(evalHeightFn(fx, fz)) || 0;
      return { x: fx, y: fy, z: fz, distM: hi };
    }
    prevT = t;
    prevDiff = diff;
    if (prevDiff > maxD && dy > 0.15) break;
  }
  return null;
}

export function buildCoreAssayRecord({
  bodySpec = {},
  landingSite = null,
  activeOutcrop = null,
  geology = null,
  probeXZ = [0, 0],
  localSample = null,
  tempK = 288
} = {}) {
  const lead = geology?.minerals?.[0] || { name: 'Silicate Regolith', formula: 'SiO2', workshopMaterials: ['Si'] };
  const px = Math.round(Number(probeXZ?.[0]) || 0);
  const pz = Math.round(Number(probeXZ?.[1]) || 0);
  return Object.freeze({
    id: `assay-${Date.now().toString(36)}-${Math.abs(px * 31 + pz)}`,
    mineralName: activeOutcrop ? activeOutcrop.name : lead.name,
    formula: activeOutcrop ? 'Vein Enrichment 2.5×' : (lead.formula || 'SiO2'),
    workshopMaterials: Object.freeze([...(lead.workshopMaterials || ['Si'])]),
    biome: localSample?.shortLabel || landingSite?.biome || 'Regolith',
    outcropLabel: activeOutcrop?.shortLabel || null,
    coordsLabel: `${bodySpec?.name || 'World'} (${px}m, ${pz}m)`,
    tempK: Math.round(Number(tempK) || 288)
  });
}

export function computeSurfaceTransitionVeil(progress, { pressurePa = 0, mode = 'entry' } = {}) {
  const u = clamp(Number(progress) || 0, 0, 1);
  const alpha = Math.sin(u * Math.PI) * 0.68;
  const isAtmo = (Number(pressurePa) || 0) >= 200;
  const colorRgb = isAtmo ? [1.0, 0.52, 0.16] : [0.24, 0.86, 1.0];
  const label = isAtmo
    ? (mode === 'launch' ? 'ORBITAL ASCENT BURN' : 'ATMOSPHERIC ENTRY · RETRO-BURN')
    : (mode === 'launch' ? 'POWERED ORBITAL ASCENT' : 'POWERED RETRO-DESCENT');
  return Object.freeze({ alpha, colorRgb: Object.freeze(colorRgb), label });
}

export function createPlanetSurfaceSim(device, {
  bodySpec = {},
  sphSurfacePatch = null,
  landingSite = null,
  geology = null,
  seed = null
} = {}) {
  const safeSeed = seed || hashStringToSeed(`${bodySpec?.id || 'world'}:${landingSite?.id || 'site'}`);
  const session = createPlanetarySurfaceSessionWebGpu(device, {
    bodySpec,
    sphSurfacePatch,
    landingSite,
    gridN: 65,
    cellSizeM: 9.5,
    particleCount: 512,
    initialVehicle: 'rover',
    seed: safeSeed,
    label: `md-surface-${bodySpec?.id || 'world'}`
  });

  const env = session.env;
  let posX = 0;
  let posZ = 0;
  let velX = 0;
  let velY = 0;
  let velZ = 0;
  let altitudeAglM = 42.0; // Starts in smooth powered retro-burn descent!
  let autoLanding = true;
  let landed = false;
  let ascentActive = false;
  let drillRequested = false;
  let autopilotOutcropId = null;
  let customWaypoint = null;
  let coreAssays = [];
  let stepInFlight = false;
  let disposed = false;
  let lastGroundH = env.hasSolidCrust ? evaluatePlanetaryTerrainHeight(0, 0, env) : 0;
  const enrichedProfile = applySiteMineralEnrichment(bodySpec?.elementalProfile, landingSite);
  const evalH = (x, z) => (env.hasSolidCrust ? evaluatePlanetaryTerrainHeight(x, z, env) : 0);
  const outcrops = generateSurfaceOutcrops(landingSite, geology, evalH, safeSeed);
  const deployedBeacons = [];
  let beaconSeq = 1;

  function step(dtS, controls = {}) {
    if (disposed) return;
    const dt = clamp(Number(dtS) || 0.016, 0.001, 0.05);
    let moveX = Number(controls.strafe) || 0;
    let moveZ = Number(controls.throttle) || 0;
    let thrustUp = Number(controls.ascend) || 0;
    const boost = Boolean(controls.boost);
    const speedMax = boost ? 42.0 : 18.0;
    const g = Math.max(0.05, Number(env.gravityMS2) || 9.81);

    if (ascentActive) {
      autoLanding = false;
      autopilotOutcropId = null;
      customWaypoint = null;
      landed = false;
      drillRequested = false;
      velY = Math.min(85.0, velY + (g * 2.2 + 42.0) * dt);
      altitudeAglM += velY * dt;
      moveX = 0;
      moveZ = 0;
      thrustUp = 1;
    } else if (moveX !== 0 || moveZ !== 0 || thrustUp > 0.1) {
      autoLanding = false;
      autopilotOutcropId = null;
      customWaypoint = null;
    } else if (autopilotOutcropId || customWaypoint) {
      const targetOc = autopilotOutcropId
        ? outcrops.find((oc) => oc.id === autopilotOutcropId)
        : customWaypoint;
      if (!targetOc) {
        autopilotOutcropId = null;
        customWaypoint = null;
      } else {
        const ap = computeOutcropAutopilotStep([posX, posZ], [targetOc.x, targetOc.z], altitudeAglM);
        if (ap.arrived) {
          autopilotOutcropId = null;
          customWaypoint = null;
          autoLanding = true;
        } else {
          autoLanding = false;
          landed = false;
          moveX = ap.strafe;
          moveZ = ap.throttle;
          const altErr = ap.targetAltM - altitudeAglM;
          const targetVy = clamp(altErr * 2.2, -10, 12);
          velY += (targetVy - velY) * Math.min(1, dt * 6.0);
          altitudeAglM = Math.max(0.4, altitudeAglM + velY * dt);
          thrustUp = 0;
        }
      }
    }

    if (ascentActive || autopilotOutcropId || customWaypoint) {
      // Ascent climb or hover cruise altitude already regulated above
    } else if (autoLanding) {
      // Soft powered retro-burn from 48 m -> 0 m touchdown
      const targetVy = altitudeAglM > 8.0 ? -Math.min(24.0, altitudeAglM * 0.85) : -Math.max(1.8, altitudeAglM * 1.1);
      velY += (targetVy - velY) * Math.min(1, dt * 6.0);
      altitudeAglM += velY * dt;
      if (altitudeAglM <= 0.08) {
        altitudeAglM = 0;
        velY = 0;
        landed = true;
        autoLanding = false;
      }
    } else if (thrustUp > 0.05) {
      landed = false;
      const liftAcc = g * 1.45 + 6.5;
      velY += (liftAcc - g) * dt;
      velY = clamp(velY, -35, 32);
      altitudeAglM = Math.max(0, altitudeAglM + velY * dt);
    } else if (thrustUp < -0.05) {
      velY = Math.max(-28, velY - (g + 8.0) * dt);
      altitudeAglM += velY * dt;
      if (altitudeAglM <= 0) {
        altitudeAglM = 0;
        velY = 0;
        landed = true;
      }
    } else if (!landed) {
      velY -= g * 0.45 * dt;
      altitudeAglM += velY * dt;
      if (altitudeAglM <= 0) {
        altitudeAglM = 0;
        velY = 0;
        landed = true;
      }
    }

    // Horizontal hover/skim traversal across the SPH terrain clipmap
    const drag = Math.exp(-3.4 * dt);
    velX = velX * drag + moveX * speedMax * (1 - drag);
    velZ = velZ * drag + moveZ * speedMax * (1 - drag);
    posX += velX * dt;
    posZ += velZ * dt;

    if (env.hasSolidCrust) {
      lastGroundH = evaluatePlanetaryTerrainHeight(posX, posZ, env);
    }

    if (!stepInFlight) {
      stepInFlight = true;
      session.step({
        dt,
        controls: {
          throttle: moveZ,
          steer: moveX,
          jump: thrustUp > 0.1
        },
        readTelemetry: false
      })
        .catch((err) => {
          if (!disposed) console.warn('[planetSurfaceSim] surface step error:', err?.message || err);
        })
        .finally(() => {
          stepInFlight = false;
        });
    }
  }

  function setTargetOutcrop(outcropId) {
    if (!outcropId) {
      autopilotOutcropId = null;
      return null;
    }
    const found = outcrops.find((oc) => oc.id === outcropId) || null;
    if (!found) return null;
    autopilotOutcropId = found.id;
    customWaypoint = null;
    autoLanding = false;
    landed = false;
    if (altitudeAglM < 2.0) altitudeAglM = 2.0;
    return found;
  }

  function setTargetWaypoint(x, z, label = 'Survey Waypoint') {
    const wx = Number(x) || 0;
    const wz = Number(z) || 0;
    const wy = evalH(wx, wz);
    customWaypoint = Object.freeze({ x: wx, z: wz, y: wy, label: String(label || 'Survey Waypoint').slice(0, 28) });
    autopilotOutcropId = null;
    autoLanding = false;
    landed = false;
    if (altitudeAglM < 2.0) altitudeAglM = 2.0;
    return customWaypoint;
  }

  function recordCoreAssay() {
    let activeOutcrop = null;
    let nearestDist = Infinity;
    for (const oc of outcrops) {
      const distM = Math.hypot(oc.x - posX, oc.z - posZ);
      if (distM <= 24.0 && distM < nearestDist) {
        nearestDist = distM;
        activeOutcrop = oc;
      }
    }
    const rec = buildCoreAssayRecord({
      bodySpec,
      landingSite,
      activeOutcrop,
      geology,
      probeXZ: [posX, posZ],
      localSample: session.getLocalSample?.() || null,
      tempK: Number(env.tempK) || 288
    });
    coreAssays = [rec, ...coreAssays].slice(0, 5);
    return rec;
  }

  function triggerAscentBurn() {
    ascentActive = true;
    autoLanding = false;
    autopilotOutcropId = null;
    customWaypoint = null;
    landed = false;
    drillRequested = false;
    velY = Math.max(velY, 18.0);
    return true;
  }

  function toggleTouchdown() {
    autopilotOutcropId = null;
    if (landed) {
      landed = false;
      autoLanding = false;
      altitudeAglM = Math.max(altitudeAglM, 6.5);
      velY = 5.0;
    } else {
      autoLanding = true;
    }
    return { landed, autoLanding };
  }

  function setDrillActive(active) {
    drillRequested = Boolean(active);
    if (drillRequested && altitudeAglM > 8.5) {
      autoLanding = true;
    }
    return drillRequested;
  }

  function deploySurfaceBeacon(name = 'Survey Outpost Beacon') {
    const bx = posX + 4.5;
    const bz = posZ + 2.5;
    const by = evalH(bx, bz);
    const rec = Object.freeze({
      id: `surf-beacon-${beaconSeq++}-${Date.now().toString(36)}`,
      name: String(name || 'Survey Outpost Beacon').slice(0, 40),
      posXZ: [bx, bz],
      worldPos: [bx, by, bz]
    });
    deployedBeacons.push(rec);
    return rec;
  }

  function getSurfaceRenderState() {
    const probeY = lastGroundH + altitudeAglM + (landed ? 0.55 : 0.9);
    const probeWorldPos = [posX, probeY, posZ];
    const groundPt = [posX, lastGroundH, posZ];
    const localSample = session.getLocalSample?.() || null;
    const skyEnv = session.getActiveSkyEnv?.() || env;
    const drillFiring = drillRequested && altitudeAglM <= 8.5;

    let activeOutcrop = null;
    let nearestDist = Infinity;
    const outcropList = outcrops.map((oc) => {
      const distM = Math.hypot(oc.x - posX, oc.z - posZ);
      if (distM <= 24.0 && distM < nearestDist) {
        nearestDist = distM;
        activeOutcrop = oc;
      }
      return {
        ...oc,
        worldPos: [oc.x, oc.y, oc.z],
        distM
      };
    });
    const effectiveProfile = activeOutcrop
      ? applySiteMineralEnrichment(enrichedProfile, { enrichmentMultipliers: activeOutcrop.enrichmentMultipliers })
      : enrichedProfile;

    return {
      terrainVertBuf: session.getResidentTerrainVertBuffer(),
      terrainIdxBuf: session.getResidentTerrainIndexBuffer(),
      indexCount: session.indexCount,
      boulderVertBuf: session.getResidentBoulderVertBuffer(),
      boulderVertCount: session.boulderVertCount || 0,
      plumeBuf: session.getResidentPlumesBuffer?.() || null,
      plumeCount: 512,
      probeWorldPos,
      groundHeightM: lastGroundH,
      groundPt,
      altitudeAglM,
      landed,
      autoLanding,
      autopilotOutcropId,
      customWaypoint,
      coreAssays: [...coreAssays],
      drillRequested,
      drillActive: drillFiring,
      drillBeamWorld: drillFiring ? { start: probeWorldPos, end: groundPt } : null,
      skyEnv,
      localSample,
      enrichedProfile: effectiveProfile,
      outcrops: outcropList,
      activeOutcrop,
      deployedBeacons: [...deployedBeacons],
      landingSite,
      geology,
      gravityMS2: Number(env.gravityMS2) || 9.81,
      pressurePa: Number(env.pressurePa) || 0,
      tempK: Number(env.tempK) || 288,
      bodySpec
    };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    try { session.dispose(); } catch { /* ignore */ }
    if (sphSurfacePatch?.dispose) {
      try { sphSurfacePatch.dispose(); } catch { /* ignore */ }
    }
  }

  return Object.freeze({
    step,
    triggerAscentBurn,
    toggleTouchdown,
    setTargetOutcrop,
    setTargetWaypoint,
    recordCoreAssay,
    setDrillActive,
    deploySurfaceBeacon,
    evalHeightAt: evalH,
    getSurfaceRenderState,
    getEnrichedProfile: () => enrichedProfile,
    getProbePos: () => [posX, lastGroundH + altitudeAglM, posZ],
    dispose
  });
}
