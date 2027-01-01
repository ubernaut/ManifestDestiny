// Planetary Surface Landing, Hover/Rover Traversal & Core-Drill Harvesting Simulator.
// Wraps ULG2's real GPU 2-ring terrain clipmap (`createPlanetarySurfaceSessionWebGpu`)
// fed directly by the planet's 1-to-1 SPH local geology patch (`sphSurfacePatch`),
// governed by true local gravity `g`, atmospheric density, and surface mineral enrichment!
import {
  createPlanetarySurfaceSessionWebGpu,
  evaluatePlanetaryTerrainHeight,
  evaluateRenderedTerrainTriangleHeight
} from '@ulg/src/runtime/astrophysics/planetarySurfaceVehiclesGpu.js';
import { clamp, hashStringToSeed, mulberry32 } from '../core/deterministicRng.js';
import { G_SI, M_EARTH_KG } from '../core/universeConstants.js';
import { applySiteMineralEnrichment } from './planetaryGeologyEngine.js';
import { stepProbeHeadingYaw } from './probePhysics.js';
import { starVisualColor } from '../core/sessionHelpers.js';

/**
 * Formats a clean, numbered, parenthetical-free astronomical name for a
 * newly deployed surface outpost beacon.
 */
function stripBodyParenthetical(name) {
  return String(name || 'World').replace(/\s*\([^)]*\)\s*/g, '').trim() || 'World';
}

export function buildDefaultSurfaceBeaconName(bodySpec, landingSite = null, seq = 1) {
  const raw = stripBodyParenthetical(bodySpec?.name);
  const n = Math.max(1, Math.floor(Number(seq) || 1));
  return `${raw} Outpost #${n}`.slice(0, 40);
}

/**
 * Estimates local terrain slope angle [deg] via symmetric central differences
 * across `evalHeightFn(x, z)`.
 */
export function computeTerrainSlopeDeg(evalHeightFn, x, z, stepM = 1.5) {
  if (typeof evalHeightFn !== 'function') return 0;
  const d = Math.max(0.25, Number(stepM) || 1.5);
  const px = Number(x) || 0;
  const pz = Number(z) || 0;
  const hx0 = Number(evalHeightFn(px - d, pz));
  const hx1 = Number(evalHeightFn(px + d, pz));
  const hz0 = Number(evalHeightFn(px, pz - d));
  const hz1 = Number(evalHeightFn(px, pz + d));
  if (!Number.isFinite(hx0) || !Number.isFinite(hx1) || !Number.isFinite(hz0) || !Number.isFinite(hz1)) {
    return 0;
  }
  const dhdx = (hx1 - hx0) / (2 * d);
  const dhdz = (hz1 - hz0) / (2 * d);
  return clamp(Math.atan(Math.hypot(dhdx, dhdz)) * (180 / Math.PI), 0, 89.9);
}

export function computeSurfaceGravityMS2(bodySpec = {}, fallbackG = 9.81) {
  const radiusM = Number(bodySpec?.radiusM) > 0
    ? Number(bodySpec.radiusM)
    : (Number(bodySpec?.radiusKm) > 0 ? Number(bodySpec.radiusKm) * 1000 : 0);
  const massKg = Number(bodySpec?.massKg) > 0
    ? Number(bodySpec.massKg)
    : (Number(bodySpec?.massEarth) > 0 ? Number(bodySpec.massEarth) * M_EARTH_KG : 0);
  if (radiusM > 100 && massKg > 1e10) {
    return clamp((G_SI * massKg) / (radiusM * radiusM), 0.02, 80.0);
  }
  return clamp(Number(fallbackG) || 9.81, 0.02, 80.0);
}

export function resolveSurfaceBiomeLabel(localSample = null, landingSite = null, geology = null, bodySpec = {}) {
  const sampleLabel = String(localSample?.shortLabel || '').trim();
  if (sampleLabel && !/^(silicate\s+)?regolith$/i.test(sampleLabel)) return sampleLabel;
  const leadId = geology?.minerals?.[0]?.id || '';
  const cls = String(bodySpec?.planetClass || '').toLowerCase();
  if (leadId === 'graphite' || leadId === 'moissanite' || /carbon|carbide/.test(cls)) return 'Carbonaceous Regolith';
  if (leadId === 'kamacite' || /metallic|iron/.test(cls)) return 'Fe-Ni Regolith';
  if (leadId === 'water-ice' || /icy|cryo|comet/.test(cls)) return 'Cryo-Ice Regolith';
  return sampleLabel || landingSite?.biome || 'Silicate Regolith';
}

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
    biome: resolveSurfaceBiomeLabel(localSample, landingSite, geology, bodySpec),
    outcropLabel: activeOutcrop?.shortLabel || null,
    coordsLabel: `${stripBodyParenthetical(bodySpec?.name)} (${px}m, ${pz}m)`,
    tempK: Math.round(Number(tempK) || 288)
  });
}

function norm3(v) {
  const l = Math.hypot(v[0] || 0, v[1] || 0, v[2] || 0);
  return l > 1e-12 ? [v[0] / l, v[1] / l, v[2] / l] : [0, 1, 0];
}

function dot3(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross3(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0]
  ];
}

/**
 * First-principles celestial sky ephemeris from a landed planetary surface.
 * Preserves exact 3D relative angular separation and sunlit phase directions
 * while orienting the local horizon basis so the host giant planet (if on a moon)
 * and primary star rise prominently above the terrain horizon.
 */
export function computeSurfaceSkyBodies(landedBody, allBodies = [], { skyDistM = 2800 } = {}) {
  const fallback = Object.freeze({
    skySunDir: Object.freeze([0.58, 0.62, 0.52]),
    skySpheres: Object.freeze([]),
    skyRings: Object.freeze([]),
    sunSkyBody: null
  });
  if (!landedBody || !Array.isArray(allBodies) || allBodies.length === 0) return fallback;

  const getPos = (b) => Array.isArray(b?.posM) ? b.posM : [0, 0, 0];
  const lPos = getPos(landedBody);
  const star0 = allBodies.find((b) => b?.isStar) || null;
  const starPos = star0 ? getPos(star0) : [0, 0, 0];

  // Identify parent giant if landed on a moon (explicit parent index or nearest giant)
  let parentBody = null;
  if ((Number(landedBody.parent) || 0) > 0 && allBodies[landedBody.parent] && allBodies[landedBody.parent] !== landedBody) {
    parentBody = allBodies[landedBody.parent];
  } else {
    let bestD = Infinity;
    for (const b of allBodies) {
      if (!b || b === landedBody || b.id === landedBody.id || b.isStar) continue;
      if ((Number(b.radiusM) || 0) < 1.6e7) continue;
      const bp = getPos(b);
      const d = Math.hypot(bp[0] - lPos[0], bp[1] - lPos[1], bp[2] - lPos[2]);
      if (d > 1e5 && d < 2e10 && d < bestD) {
        bestD = d;
        parentBody = b;
      }
    }
  }

  const vStarWorld = star0
    ? norm3([starPos[0] - lPos[0], starPos[1] - lPos[1], starPos[2] - lPos[2]])
    : [0.58, 0.62, 0.52];
  const vParentWorld = parentBody
    ? norm3([getPos(parentBody)[0] - lPos[0], getPos(parentBody)[1] - lPos[1], getPos(parentBody)[2] - lPos[2]])
    : null;

  // Orthonormal horizon basis (east, up, north) placing anchor body cleanly above horizon ahead (-Z)
  const anchor = vParentWorld || vStarWorld;
  const tiltRef = vParentWorld ? vStarWorld : [0, 1, 0];
  let refUp = [
    tiltRef[0] - anchor[0] * dot3(tiltRef, anchor),
    tiltRef[1] - anchor[1] * dot3(tiltRef, anchor),
    tiltRef[2] - anchor[2] * dot3(tiltRef, anchor)
  ];
  if (Math.hypot(refUp[0], refUp[1], refUp[2]) < 1e-4) {
    const fb = Math.abs(anchor[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    refUp = [
      fb[0] - anchor[0] * dot3(fb, anchor),
      fb[1] - anchor[1] * dot3(fb, anchor),
      fb[2] - anchor[2] * dot3(fb, anchor)
    ];
  }
  refUp = norm3(refUp);
  const elevTilt = vParentWorld ? 0.18 : 0.36;
  const ct = Math.cos(elevTilt);
  const st = Math.sin(elevTilt);
  const fwdHorz = norm3([
    anchor[0] * ct - refUp[0] * st,
    anchor[1] * ct - refUp[1] * st,
    anchor[2] * ct - refUp[2] * st
  ]);
  const up = norm3([
    refUp[0] * ct + anchor[0] * st,
    refUp[1] * ct + anchor[1] * st,
    refUp[2] * ct + anchor[2] * st
  ]);
  const east = norm3(cross3(fwdHorz, up));
  const north = norm3([-fwdHorz[0], -fwdHorz[1], -fwdHorz[2]]);

  const toLocal = (v) => [dot3(v, east), dot3(v, up), dot3(v, north)];
  const rawSunLocal = norm3(toLocal(vStarWorld));
  // Ensure daytime lighting on landed terrain even when parent giant is opposite star
  const skySunDir = rawSunLocal[1] < 0.22
    ? norm3([0.52, 0.64, -0.56])
    : rawSunLocal;

  const skySpheres = [];
  const skyRings = [];
  let sunSkyBody = null;

  for (let i = 0; i < allBodies.length; i += 1) {
    const other = allBodies[i];
    if (!other || other === landedBody || other.id === landedBody.id) continue;
    const op = getPos(other);
    const dx = op[0] - lPos[0];
    const dy = op[1] - lPos[1];
    const dz = op[2] - lPos[2];
    const distM = Math.hypot(dx, dy, dz);
    if (distM < 1e4) continue;
    const rM = Math.max(1000, Number(other.radiusM) || (Number(other.radiusKm) || 1000) * 1000);
    const angRad = Math.atan2(rM, distM);
    if (!other.isStar && other !== parentBody && angRad < 0.002) continue;

    const dirWorld = [dx / distM, dy / distM, dz / distM];
    const dirLocal = norm3(toLocal(dirWorld));
    if (dirLocal[1] < -0.18 && other !== parentBody) continue;

    const radius = clamp(skyDistM * Math.tan(Math.min(0.42, angRad)), other.isStar ? 42 : 26, skyDistM * 0.34);
    const posOffset = [dirLocal[0] * skyDistM, dirLocal[1] * skyDistM, dirLocal[2] * skyDistM];
    const lightWorld = other.isStar
      ? [0, 0, 0]
      : norm3([starPos[0] - op[0], starPos[1] - op[1], starPos[2] - op[2]]);
    const lightDir = other.isStar ? [0, 0, 0] : norm3(toLocal(lightWorld));
    const isGiant = String(other.planetClass || '').includes('gas') || String(other.planetClass || '').includes('giant');
    const col0 = other.isStar ? starVisualColor(other.effectiveTempK) : (other.color0 || [0.76, 0.70, 0.58]);
    const col1 = other.isStar ? [1.0, 0.96, 0.88] : (other.color1 || [0.36, 0.30, 0.24]);
    const rec = {
      id: other.id,
      name: other.name || other.id,
      distM,
      posOffset,
      dirLocal,
      radius,
      angularRadiusRad: angRad,
      color0: col0,
      color1: col1,
      kind: other.isStar ? 0 : (isGiant ? 2 : 1),
      atm: other.atm ?? (isGiant ? 0.18 : 0.12),
      cooling: 1.0,
      emissive: other.isStar ? 1.55 : 0.0,
      hasOcean: String(other.planetClass || '').includes('ocean') || String(other.planetClass || '').includes('earth'),
      isCryo: String(other.planetClass || '').includes('icy') || String(other.planetClass || '').includes('cryo'),
      lightDir,
      seed: (i + 1) * 3.17
    };
    skySpheres.push(rec);
    if (other === star0) sunSkyBody = rec;
    if (other.ringed) {
      const outerM = Math.max(rM * 2.2, (Number(other.ringOuterKm) || 0) * 1000 || rM * 2.45);
      const outerRatio = outerM / rM;
      skyRings.push({
        posOffset,
        outerRadius: radius * outerRatio,
        innerRatio: 0.56,
        color: other.ringColor || [0.80, 0.72, 0.58],
        lightDir,
        planetRadiusRatio: 1.0 / outerRatio
      });
    }
  }

  return Object.freeze({
    skySunDir: Object.freeze(skySunDir),
    skySpheres: Object.freeze(skySpheres),
    skyRings: Object.freeze(skyRings),
    sunSkyBody
  });
}

export function computeSurfaceTransitionVeil(progress, { pressurePa = 0, mode = 'entry', peakHeatFluxWM2 = 0, regime = '' } = {}) {
  const u = clamp(Number(progress) || 0, 0, 1);
  const alpha = Math.sin(u * Math.PI) * 0.68;
  const isAtmo = (Number(pressurePa) || 0) >= 200;
  const colorRgb = isAtmo ? [1.0, 0.52, 0.16] : [0.24, 0.86, 1.0];
  let label;
  if (isAtmo && mode !== 'launch' && (Number(peakHeatFluxWM2) || 0) > 0) {
    const q = Number(peakHeatFluxWM2) || 0;
    const fluxStr = q >= 1e6 ? `${(q / 1e6).toFixed(1)} MW/m²` : `${Math.round(q / 1000)} kW/m²`;
    const regStr = regime ? String(regime).toUpperCase() : 'ATMOSPHERIC ENTRY';
    label = `${regStr} · ${fluxStr}`;
  } else {
    label = isAtmo
      ? (mode === 'launch' ? 'ORBITAL ASCENT BURN' : 'ATMOSPHERIC ENTRY · RETRO-BURN')
      : (mode === 'launch' ? 'POWERED ORBITAL ASCENT' : 'POWERED RETRO-DESCENT');
  }
  return Object.freeze({ alpha, colorRgb: Object.freeze(colorRgb), label });
}

export function computeSurfaceAtmoFlightFactors(rhoAtmKgM3 = 0) {
  const rho = Math.max(0, Number(rhoAtmKgM3) || 0);
  const logRho = Math.log10(1 + rho);
  const horizDragRate = 2.6 + Math.min(4.2, logRho * 2.15);
  const terminalSinkMS = Math.max(3.8, 28.0 / (1 + logRho * 2.8));
  const buoyancyLiftFrac = Math.min(0.28, (rho / (rho + 120)) * 0.80);
  return Object.freeze({ horizDragRate, terminalSinkMS, buoyancyLiftFrac });
}

/**
 * Pure VTOL vertical flight controller for PLANET_SURFACE:
 * - Space climbs smoothly toward a capped hover ceiling (zero micro-G sky-launch!)
 * - C descends smoothly and lands cleanly on touchdown
 * - Releasing Space holds steady hover altitude (zero Flappy-Bird gravity drops!)
 * - Pressing WASD while landed auto-lifts into a 1.6 m ground-effect skim
 */
export function computeSurfaceVerticalStep({
  altitudeAglM = 0,
  velY = 0,
  landed = false,
  thrustUp = 0,
  boost = false,
  hasHorizontalInput = false,
  dtS = 0.016,
  maxHoverAltM = 120.0
} = {}) {
  const dt = clamp(Number(dtS) || 0.016, 0.001, 0.05);
  let alt = Math.max(0, Number(altitudeAglM) || 0);
  let vy = Number(velY) || 0;
  let isLanded = Boolean(landed);
  const up = Number(thrustUp) || 0;
  const ceil = Math.max(10, Number(maxHoverAltM) || 120.0);

  if (up > 0.05) {
    isLanded = false;
    const targetVy = boost ? 22.0 : 11.0;
    vy += (targetVy - vy) * (1 - Math.exp(-6.5 * dt));
    alt = Math.min(ceil, alt + vy * dt);
    if (alt >= ceil && vy > 0) vy = 0;
  } else if (up < -0.05) {
    const targetVy = boost ? -20.0 : -10.0;
    vy += (targetVy - vy) * (1 - Math.exp(-7.5 * dt));
    alt += vy * dt;
    if (alt <= 0.06) {
      alt = 0;
      vy = 0;
      isLanded = true;
    }
  } else if (hasHorizontalInput && (isLanded || alt < 1.55)) {
    isLanded = false;
    const targetVy = clamp((1.6 - alt) * 4.5, 0, 8);
    vy += (targetVy - vy) * (1 - Math.exp(-8.0 * dt));
    alt = Math.max(0.15, alt + vy * dt);
  } else if (!isLanded) {
    vy *= Math.exp(-7.5 * dt);
    if (Math.abs(vy) < 0.02) vy = 0;
    alt = clamp(alt + vy * dt, 0.25, ceil);
  }

  return { altitudeAglM: alt, velY: vy, landed: isLanded };
}

export const MAX_SURVEY_RADIUS_M = 275.0;

/**
 * Evaluates the exact curved GPU terrain surface height at world `(x, z)`,
 * matching ULG2's vertex-shader parabolic drop `-(x^2 + z^2) / (2 * tinyPlanetCurvatureRadiusM)`
 * so roving probes, outcrops, and outpost beacons stay grounded instead of floating!
 */
export function evaluateCurvedSurfaceHeight(x, z, env, cellSizeM = 9.5) {
  if (!env?.hasSolidCrust) return 0;
  const px = Number(x) || 0;
  const pz = Number(z) || 0;
  let hBase;
  try {
    hBase = evaluateRenderedTerrainTriangleHeight(px, pz, cellSizeM, env);
  } catch {
    hBase = NaN;
  }
  if (!Number.isFinite(hBase)) {
    hBase = Number(evaluatePlanetaryTerrainHeight(px, pz, env)) || 0;
  }
  const rCurv = Math.max(100.0, Number(env.tinyPlanetCurvatureRadiusM) || 2800.0);
  const curvDrop = (px * px + pz * pz) / (2.0 * rCurv);
  return hBase - curvDrop;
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
  const physGravityMS2 = computeSurfaceGravityMS2(bodySpec, env.gravityMS2);
  const atmoFlight = computeSurfaceAtmoFlightFactors(env.rhoAtmKgM3);
  let posX = 0;
  let posZ = 0;
  let velX = 0;
  let velY = 0;
  let velZ = 0;
  let thrustDir = [0, 0, 0];
  let throttle = 0;
  let atSurveyBoundary = false;
  let headingYaw = Math.PI + 0.22; // Face forward into the horizon away from the landing camera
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
  const evalH = (x, z) => evaluateCurvedSurfaceHeight(x, z, env, 9.5);
  let lastGroundH = evalH(0, 0);
  const enrichedProfile = applySiteMineralEnrichment(bodySpec?.elementalProfile, landingSite);
  const outcrops = generateSurfaceOutcrops(landingSite, geology, evalH, safeSeed);
  const deployedBeacons = [];
  let beaconSeq = 1;

  function step(dtS, controls = {}) {
    if (disposed) return;
    const dt = clamp(Number(dtS) || 0.016, 0.001, 0.05);
    let moveX = controls.worldX !== undefined ? (Number(controls.worldX) || 0) : (Number(controls.strafe) || 0);
    let moveZ = controls.worldZ !== undefined ? (Number(controls.worldZ) || 0) : -(Number(controls.throttle) || 0);
    let thrustUp = Number(controls.ascend) || 0;
    const hasHoriz = Boolean(controls.hasHorizontalInput || Math.hypot(moveX, moveZ) > 1e-4);
    const brake = Boolean(controls.brake);
    const boost = Boolean(controls.boost);
    const speedMax = boost ? 42.0 : 18.0;
    const g = physGravityMS2;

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
    } else if (hasHoriz || Math.abs(thrustUp) > 0.1 || brake) {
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
      // Soft powered retro-burn from 42 m -> 0 m touchdown
      const targetVy = altitudeAglM > 8.0 ? -Math.min(24.0, altitudeAglM * 0.85) : -Math.max(1.8, altitudeAglM * 1.1);
      velY += (targetVy - velY) * Math.min(1, dt * 6.0);
      altitudeAglM += velY * dt;
      if (altitudeAglM <= 0.08) {
        altitudeAglM = 0;
        velY = 0;
        landed = true;
        autoLanding = false;
      }
    } else {
      const vNext = computeSurfaceVerticalStep({
        altitudeAglM,
        velY,
        landed,
        thrustUp,
        boost,
        hasHorizontalInput: hasHoriz,
        dtS: dt
      });
      altitudeAglM = vNext.altitudeAglM;
      velY = vNext.velY;
      landed = vNext.landed;
    }

    // Crisp horizontal VTOL hover traversal across the SPH terrain clipmap
    if (brake) {
      const stopDrag = Math.exp(-12.0 * dt);
      velX *= stopDrag;
      velZ *= stopDrag;
    } else if (Math.hypot(moveX, moveZ) > 1e-4) {
      const accelRate = Math.max(6.0, atmoFlight.horizDragRate * 2.0);
      const aDrag = Math.exp(-accelRate * dt);
      velX = velX * aDrag + moveX * speedMax * (1 - aDrag);
      velZ = velZ * aDrag + moveZ * speedMax * (1 - aDrag);
    } else {
      const stopRate = Math.max(5.5, atmoFlight.horizDragRate * 1.8);
      const sDrag = Math.exp(-stopRate * dt);
      velX *= sDrag;
      velZ *= sDrag;
      if (Math.hypot(velX, velZ) < 0.04) {
        velX = 0;
        velZ = 0;
      }
    }
    posX += velX * dt;
    posZ += velZ * dt;
    // Softly keep exploration inside the high-res inner GPU clipmap (±304 m) away from the 1.4 m collar seam
    const radDist = Math.hypot(posX, posZ);
    if (radDist > MAX_SURVEY_RADIUS_M) {
      const invR = 1.0 / radDist;
      const nx = posX * invR;
      const nz = posZ * invR;
      posX = nx * MAX_SURVEY_RADIUS_M;
      posZ = nz * MAX_SURVEY_RADIUS_M;
      const vOut = velX * nx + velZ * nz;
      if (vOut > 0) {
        velX -= nx * vOut;
        velZ -= nz * vOut;
      }
      atSurveyBoundary = true;
    } else {
      atSurveyBoundary = false;
    }

    const alignYaw = controls.alignHeadingYaw;
    if (alignYaw !== null && alignYaw !== undefined && Number.isFinite(Number(alignYaw))) {
      headingYaw = stepProbeHeadingYaw(headingYaw, Number(alignYaw), dt, 8.5);
    } else if (Math.hypot(velX, velZ) > 0.35 && !controls.brake) {
      headingYaw = stepProbeHeadingYaw(headingYaw, Math.atan2(velX, velZ), dt, 7.5);
    }

    // Populate thrustDir & throttle so PLANET_SURFACE renders real Lorentz/nuclear exhaust plumes
    if (ascentActive) {
      thrustDir = [0, 1, 0];
      throttle = 1.0;
    } else if (!landed) {
      const hMag = Math.hypot(moveX, moveZ);
      const tX = moveX;
      const tY = thrustUp > 0.05 ? 1.0 : (thrustUp < -0.05 ? -0.35 : 0.42);
      const tZ = moveZ;
      const tLen = Math.hypot(tX, tY, tZ) || 1;
      thrustDir = [tX / tLen, tY / tLen, tZ / tLen];
      throttle = clamp(Math.max(0.28, hMag * 0.72 + (thrustUp > 0.05 ? 0.35 : 0)) * (boost ? 1.0 : 0.85), 0, 1);
    } else {
      thrustDir = [0, 0, 0];
      throttle = 0;
    }

    lastGroundH = evalH(posX, posZ);

    if (!stepInFlight) {
      stepInFlight = true;
      session.step({
        dt,
        controls: {
          forward: false,
          backward: false,
          left: false,
          right: false,
          jump: false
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
    if (ascentActive) return null;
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
    if (ascentActive) return null;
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

  function clearTargetWaypoint() {
    customWaypoint = null;
    autopilotOutcropId = null;
    return true;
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

  function deploySurfaceBeacon(name = null) {
    const seq = beaconSeq++;
    const label = (name && String(name).trim())
      ? String(name).trim().slice(0, 40)
      : buildDefaultSurfaceBeaconName(bodySpec, landingSite, seq);
    const bx = posX + 4.5;
    const bz = posZ + 2.5;
    const by = evalH(bx, bz);
    const rec = Object.freeze({
      id: `surf-beacon-${seq}-${Date.now().toString(36)}`,
      name: label,
      posXZ: [bx, bz],
      worldPos: [bx, by, bz]
    });
    deployedBeacons.push(rec);
    return rec;
  }

  function getSurfaceRenderState({ landingClearanceM = 0.55 } = {}) {
    const clearM = clamp(Number(landingClearanceM) || 0.55, 0.45, 2.5);
    const probeY = lastGroundH + altitudeAglM + clearM;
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
      velXZ: [velX, velZ],
      speedMS: Math.hypot(velX, velY, velZ),
      thrustDir,
      throttle,
      atSurveyBoundary,
      headingYaw,
      terrainSlopeDeg: computeTerrainSlopeDeg(evalH, posX, posZ, 1.5),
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
      biomeLabel: resolveSurfaceBiomeLabel(localSample, landingSite, geology, bodySpec),
      gravityMS2: physGravityMS2,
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
    clearTargetWaypoint,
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
