// First-principles two-body Keplerian orbital telemetry & inverse-square stellar irradiance
// for VNProbe relative to its system stars and target body.
// Pure DOM-free module suitable for HUD telemetry, Workshop physics, and Node unit tests.
import { buildKeplerianOrbitPointsM } from './orbitalTrajectories.js';

export const G_SI = 6.67430e-11;
export const G0_SI = 9.80665;
export const R_GAS_SI = 8.314462618;
export const L_SUN_W = 3.828e26;
export const SIGMA_SB_SI = 5.670374419e-8;
export const C_LIGHT_SI = 299_792_458;

function clampUnit(v) {
  return Math.max(-1, Math.min(1, v));
}

function getStarLuminosityW(s, rStar) {
  if (Number(s.luminositySolar) > 0 && Number.isFinite(Number(s.luminositySolar))) {
    return Number(s.luminositySolar) * L_SUN_W;
  }
  if (Number(s.effectiveTempK) > 0 && Number.isFinite(Number(s.effectiveTempK))) {
    const t = Number(s.effectiveTempK);
    return 4 * Math.PI * rStar * rStar * SIGMA_SB_SI * Math.pow(t, 4);
  }
  return L_SUN_W;
}

/**
 * Exact two-circle eclipse fraction [0..1] of a star disk of angular radius `alphaStarRad`
 * covered by an occluder disk of angular radius `alphaOccRad` separated by `sepRad`.
 */
export function computeCircleEclipseFraction(alphaStarRad, alphaOccRad, sepRad) {
  const r = Number(alphaStarRad) || 0;
  const R = Number(alphaOccRad) || 0;
  const d = Math.max(0, Number(sepRad) || 0);
  if (r <= 1e-12 || R <= 1e-12) return 0;
  if (d >= r + R) return 0;
  if (d <= R - r) return 1;
  if (d <= r - R) return Math.min(1, (R * R) / (r * r));
  const a = r * r * Math.acos(clampUnit((d * d + r * r - R * R) / (2 * d * r)));
  const b = R * R * Math.acos(clampUnit((d * d + R * R - r * r) / (2 * d * R)));
  const c = 0.5 * Math.sqrt(Math.max(0, (-d + r + R) * (d + r - R) * (d - r + R) * (d + r + R)));
  return Math.max(0, Math.min(1, (a + b - c) / (Math.PI * r * r)));
}

function evaluateStarEclipseVisibility(px, py, pz, star, occluders) {
  const rStar = Math.max(1e6, Number(star.radiusM) || 6.96e8);
  const sp = Array.isArray(star.posM) ? star.posM : [0, 0, 0];
  const sx = Number(sp[0]) || 0;
  const sy = Number(sp[1]) || 0;
  const sz = Number(sp[2]) || 0;
  const dsx = sx - px;
  const dsy = sy - py;
  const dsz = sz - pz;
  const dStar = Math.hypot(dsx, dsy, dsz);
  if (dStar <= rStar) {
    return { visibility: 1, occluder: null, occFrac: 0 };
  }
  const ux = dsx / dStar;
  const uy = dsy / dStar;
  const uz = dsz / dStar;
  const alphaStar = Math.asin(Math.min(1, rStar / dStar));
  let vis = 1;
  let domOcc = null;
  let domOccFrac = 0;

  for (const b of occluders) {
    const rOcc = Number(b.radiusM) || 0;
    if (rOcc <= 1e3) continue;
    const bp = Array.isArray(b.posM) ? b.posM : [0, 0, 0];
    const vbx = (Number(bp[0]) || 0) - px;
    const vby = (Number(bp[1]) || 0) - py;
    const vbz = (Number(bp[2]) || 0) - pz;
    const dOcc = Math.hypot(vbx, vby, vbz);
    if (dOcc <= rOcc * 0.999 || dOcc >= dStar) continue;
    const proj = vbx * ux + vby * uy + vbz * uz;
    if (proj <= 0 || proj >= dStar) continue;
    const perpSq = Math.max(0, dOcc * dOcc - proj * proj);
    const sepRad = Math.atan2(Math.sqrt(perpSq), proj);
    const alphaOcc = Math.asin(Math.min(1, rOcc / dOcc));
    const occFrac = computeCircleEclipseFraction(alphaStar, alphaOcc, sepRad);
    if (occFrac > 0) {
      vis *= (1 - occFrac);
      if (occFrac > domOccFrac) {
        domOccFrac = occFrac;
        domOcc = b;
      }
    }
  }
  return { visibility: Math.max(0, Math.min(1, vis)), occluder: domOcc, occFrac: domOccFrac };
}

/**
 * Computes flux-weighted geometric umbra/penumbra/annular stellar eclipse state at `probePosM`.
 */
export function computeStellarEclipseState(probePosM, bodies = []) {
  const list = Array.isArray(bodies) ? bodies : [];
  const stars = list.filter((b) => b && b.isStar);
  const occluders = list.filter((b) => b && !b.isStar && (Number(b.radiusM) || 0) > 1e3);
  if (stars.length === 0 || occluders.length === 0) {
    return Object.freeze({
      visibility: 1,
      eclipsedFrac: 0,
      inUmbra: false,
      inPenumbra: false,
      occluderId: null,
      occluderName: null
    });
  }

  const px = Number(probePosM?.[0]) || 0;
  const py = Number(probePosM?.[1]) || 0;
  const pz = Number(probePosM?.[2]) || 0;
  let totalFlux = 0;
  let visFlux = 0;
  let domOcc = null;
  let domWeight = 0;

  for (const s of stars) {
    const rStar = Math.max(1e6, Number(s.radiusM) || 6.96e8);
    const lumW = getStarLuminosityW(s, rStar);
    const sp = Array.isArray(s.posM) ? s.posM : [0, 0, 0];
    const distM = Math.hypot(px - (Number(sp[0]) || 0), py - (Number(sp[1]) || 0), pz - (Number(sp[2]) || 0));
    const rEff = Math.max(rStar, distM);
    const starFlux = lumW / (4 * Math.PI * rEff * rEff);
    const ev = evaluateStarEclipseVisibility(px, py, pz, s, occluders);
    totalFlux += starFlux;
    visFlux += starFlux * ev.visibility;
    const w = starFlux * ev.occFrac;
    if (ev.occluder && w > domWeight) {
      domWeight = w;
      domOcc = ev.occluder;
    }
  }

  const visibility = totalFlux > 0 ? Math.max(0, Math.min(1, visFlux / totalFlux)) : 1;
  const eclipsedFrac = Math.max(0, Math.min(1, 1 - visibility));
  return Object.freeze({
    visibility,
    eclipsedFrac,
    inUmbra: visibility <= 0.02,
    inPenumbra: visibility > 0.02 && visibility < 0.95,
    occluderId: domOcc?.id || null,
    occluderName: domOcc ? (domOcc.name || domOcc.id) : null
  });
}

/**
 * Computes total bolometric stellar irradiance [W/m^2] at `probePosM` by summing
 * inverse-square flux across all stars (`b.isStar`) in `bodies`, optionally occluded
 * by geometric planetary umbra/penumbra eclipses.
 */
export function computeLocalStellarFluxWM2(probePosM, bodies = [], { includeEclipse = true } = {}) {
  const list = Array.isArray(bodies) ? bodies : [];
  const stars = list.filter((b) => b && b.isStar);
  if (stars.length === 0) return 1361.0;
  const occluders = includeEclipse
    ? list.filter((b) => b && !b.isStar && (Number(b.radiusM) || 0) > 1e3)
    : [];

  const px = Number(probePosM?.[0]) || 0;
  const py = Number(probePosM?.[1]) || 0;
  const pz = Number(probePosM?.[2]) || 0;
  let total = 0;

  for (const s of stars) {
    const rStar = Math.max(1e6, Number(s.radiusM) || 6.96e8);
    const lumW = getStarLuminosityW(s, rStar);
    const sp = Array.isArray(s.posM) ? s.posM : [0, 0, 0];
    const distM = Math.hypot(px - (Number(sp[0]) || 0), py - (Number(sp[1]) || 0), pz - (Number(sp[2]) || 0));
    const rEff = Math.max(rStar, distM);
    const vis = occluders.length > 0 ? evaluateStarEclipseVisibility(px, py, pz, s, occluders).visibility : 1;
    total += (lumW / (4 * Math.PI * rEff * rEff)) * vis;
  }

  return Math.max(0, Math.min(1e8, total));
}

/**
 * Computes Poynting photon momentum radiation pressure [Pa], force [N], and outward
 * acceleration vector [m/s^2] summed across all stars (`b.isStar`) in `bodies`.
 */
export function computeSolarRadiationPressureAccel(probePosM, bodies = [], {
  areaM2 = 4,
  massKg = 10_000,
  reflectivity = 0.65,
  includeEclipse = true
} = {}) {
  const list = Array.isArray(bodies) ? bodies : [];
  const stars = list.filter((b) => b && b.isStar);
  if (stars.length === 0) {
    return Object.freeze({
      accelMS2: Object.freeze([0, 0, 0]),
      accelMagMS2: 0,
      forceN: 0,
      radPressurePa: 0
    });
  }
  const occluders = includeEclipse
    ? list.filter((b) => b && !b.isStar && (Number(b.radiusM) || 0) > 1e3)
    : [];

  const area = Math.max(0, Number(areaM2) || 0);
  const mass = Math.max(1, Number(massKg) || 10_000);
  const rawRefl = Number(reflectivity);
  const refl = Number.isFinite(rawRefl) ? Math.max(0, Math.min(1, rawRefl)) : 0.65;
  const px = Number(probePosM?.[0]) || 0;
  const py = Number(probePosM?.[1]) || 0;
  const pz = Number(probePosM?.[2]) || 0;

  let ax = 0;
  let ay = 0;
  let az = 0;
  let totalPRad = 0;

  for (const s of stars) {
    const rStar = Math.max(1e6, Number(s.radiusM) || 6.96e8);
    const lumW = getStarLuminosityW(s, rStar);
    const sp = Array.isArray(s.posM) ? s.posM : [0, 0, 0];
    const dx = px - (Number(sp[0]) || 0);
    const dy = py - (Number(sp[1]) || 0);
    const dz = pz - (Number(sp[2]) || 0);
    const distM = Math.hypot(dx, dy, dz);
    const rEff = Math.max(rStar, distM);
    const ux = distM > 1e-6 ? dx / distM : 1;
    const uy = distM > 1e-6 ? dy / distM : 0;
    const uz = distM > 1e-6 ? dz / distM : 0;
    const vis = occluders.length > 0 ? evaluateStarEclipseVisibility(px, py, pz, s, occluders).visibility : 1;
    const flux = Math.min(1e8, (lumW / (4 * Math.PI * rEff * rEff)) * vis);
    const pRad = ((1 + refl) * flux) / C_LIGHT_SI;
    const fStar = pRad * area;
    ax += ux * (fStar / mass);
    ay += uy * (fStar / mass);
    az += uz * (fStar / mass);
    totalPRad += pRad;
  }

  const accelMagMS2 = Math.hypot(ax, ay, az);
  const forceN = accelMagMS2 * mass;
  return Object.freeze({
    accelMS2: Object.freeze([ax, ay, az]),
    accelMagMS2,
    forceN,
    radPressurePa: totalPRad
  });
}

/**
 * Computes steady-state greybody radiative equilibrium temperature [K] of a convex
 * spacecraft using Cauchy's projected area theorem (`A_proj = A_total / 4`).
 */
export function computeProbeThermalEquilibriumK({
  fluxWM2 = 1361,
  wastePowerW = 0,
  surfaceAreaM2 = 18,
  sunlitAreaM2 = null,
  absorptivity = 0.62,
  emissivity = 0.85,
  ambientTempK = 2.725
} = {}) {
  const area = Math.max(0.5, Number(surfaceAreaM2) || 18);
  const aSun = (sunlitAreaM2 !== null && sunlitAreaM2 !== undefined && Number.isFinite(Number(sunlitAreaM2)))
    ? Math.max(0.5, Number(sunlitAreaM2))
    : area;
  const aProj = aSun * 0.25;
  const absorbedSolarW = Math.max(0, Number(absorptivity) || 0) * Math.max(0, Number(fluxWM2) || 0) * aProj;
  const wasteHeatW = Math.max(0, Number(wastePowerW) || 0);
  const denom = Math.max(1e-12, Math.max(0.01, Number(emissivity) || 0.85) * SIGMA_SB_SI * area);
  const tAmb = Math.max(0, Number(ambientTempK) || 2.725);
  const equilibriumTempK = Math.pow((absorbedSolarW + wasteHeatW) / denom + Math.pow(tAmb, 4), 0.25);
  const status = equilibriumTempK >= 700 ? 'Thermal Alert' : (equilibriumTempK >= 420 ? 'Warm' : 'Nominal');
  return Object.freeze({
    equilibriumTempK,
    absorbedSolarW,
    wasteHeatW,
    status
  });
}

/**
 * First-principles Tsiolkovsky delta-v & MPD/Lorentz electric propulsion budget.
 * Uses a conservative fraction (`reactionMassFrac`) of harvested cargo as reaction mass.
 */
export function computeProbePropulsionBudget({
  dryMassKg = 10_000,
  cargoMassKg = 0,
  thrustN = 120_000,
  powerW = 15_000,
  localG = 0,
  reactionMassFrac = 0.25
} = {}) {
  const dry = Math.max(50, Number(dryMassKg) || 10_000);
  const cargo = Math.max(0, Number(cargoMassKg) || 0);
  const thrust = Math.max(1, Number(thrustN) || 120_000);
  const power = Math.max(1, Number(powerW) || 15_000);
  const rawFrac = Number(reactionMassFrac);
  const frac = Number.isFinite(rawFrac) ? Math.max(0, Math.min(1, rawFrac)) : 0.25;
  const vExhaustMS = Math.max(18_000, Math.min(120_000, (2 * 0.72 * power) / Math.max(1, thrust * 0.002)));
  const ispS = vExhaustMS / G0_SI;
  const propellantKg = cargo * frac;
  const wetMassKg = dry + propellantKg;
  const deltaVMS = propellantKg > 0 ? vExhaustMS * Math.log(wetMassKg / dry) : 0;
  const twr = (Number(localG) > 0 && Number.isFinite(Number(localG)))
    ? thrust / ((dry + cargo) * Number(localG))
    : null;
  return Object.freeze({
    dryMassKg: dry,
    propellantKg,
    wetMassKg,
    vExhaustMS,
    ispS,
    deltaVMS,
    twr
  });
}

/**
 * Computes ideal coplanar two-burn Hohmann transfer Δv and time-of-flight
 * between `probePosM` and `targetBody` orbiting `primaryStar`.
 */
export function computeHohmannTransferTelemetry(probePosM, targetBody, primaryStar, bodies = []) {
  if (!targetBody || targetBody.isStar) return null;
  const pPos = Array.isArray(probePosM) ? probePosM : [0, 0, 0];
  const tPos = Array.isArray(targetBody.posM) ? targetBody.posM : [0, 0, 0];

  let centerBody = primaryStar;
  let frame = 'heliocentric';
  let rMin = 1e7;

  const parentIdx = Number(targetBody.parent) || 0;
  if (parentIdx > 0 && Array.isArray(bodies)) {
    const parentBody = bodies[parentIdx] || bodies.find((b) => b && b.index === parentIdx) || null;
    if (parentBody && !parentBody.isStar && Number(parentBody.massKg) > 0) {
      const pp = Array.isArray(parentBody.posM) ? parentBody.posM : [0, 0, 0];
      const r1P = Math.hypot((Number(pPos[0]) || 0) - (Number(pp[0]) || 0), (Number(pPos[1]) || 0) - (Number(pp[1]) || 0), (Number(pPos[2]) || 0) - (Number(pp[2]) || 0));
      const r2P = Math.hypot((Number(tPos[0]) || 0) - (Number(pp[0]) || 0), (Number(tPos[1]) || 0) - (Number(pp[1]) || 0), (Number(tPos[2]) || 0) - (Number(pp[2]) || 0));
      const bodyFloor = Math.max(Number(parentBody.radiusM) || 0, 1e5);
      if (r1P > bodyFloor && r2P > bodyFloor && r1P <= Math.max(r2P * 4.5, 4e9)) {
        centerBody = parentBody;
        frame = 'planetocentric';
        rMin = 1e5;
      }
    }
  }

  if (!centerBody) return null;
  const centerMass = Number(centerBody.massKg) || 0;
  if (centerMass <= 0 || !Number.isFinite(centerMass)) return null;

  const cPos = Array.isArray(centerBody.posM) ? centerBody.posM : [0, 0, 0];
  const r1 = Math.hypot(
    (Number(pPos[0]) || 0) - (Number(cPos[0]) || 0),
    (Number(pPos[1]) || 0) - (Number(cPos[1]) || 0),
    (Number(pPos[2]) || 0) - (Number(cPos[2]) || 0)
  );
  const r2 = Math.hypot(
    (Number(tPos[0]) || 0) - (Number(cPos[0]) || 0),
    (Number(tPos[1]) || 0) - (Number(cPos[1]) || 0),
    (Number(tPos[2]) || 0) - (Number(cPos[2]) || 0)
  );
  if (r1 < rMin || r2 < rMin || Math.abs(r2 - r1) / Math.max(r1, r2) < 0.02) return null;

  const mu = G_SI * centerMass;
  const aTransferM = 0.5 * (r1 + r2);
  const dv1MS = Math.abs(Math.sqrt(mu / r1) * (Math.sqrt((2 * r2) / (r1 + r2)) - 1));
  const dv2MS = Math.abs(Math.sqrt(mu / r2) * (1 - Math.sqrt((2 * r1) / (r1 + r2))));
  const dvTotalMS = dv1MS + dv2MS;
  const transferTimeS = Math.PI * Math.sqrt((aTransferM * aTransferM * aTransferM) / mu);
  const transferTimeDays = transferTimeS / 86400;

  // Synodic period & optimal Hohmann launch phase angle (XZ orbital plane)
  const n1 = Math.sqrt(mu / (r1 * r1 * r1));
  const n2 = Math.sqrt(mu / (r2 * r2 * r2));
  const dn = Math.abs(n1 - n2);
  const synodicPeriodS = dn > 1e-15 ? (2 * Math.PI) / dn : Infinity;
  const synodicPeriodDays = synodicPeriodS / 86400;

  const wrapDeg180 = (deg) => {
    let w = (deg + 180) % 360;
    if (w < 0) w += 360;
    return w - 180;
  };
  const optimalPhaseDeg = wrapDeg180((Math.PI - n2 * transferTimeS) * (180 / Math.PI));
  const ang1 = Math.atan2((Number(pPos[2]) || 0) - (Number(cPos[2]) || 0), (Number(pPos[0]) || 0) - (Number(cPos[0]) || 0));
  const ang2 = Math.atan2((Number(tPos[2]) || 0) - (Number(cPos[2]) || 0), (Number(tPos[0]) || 0) - (Number(cPos[0]) || 0));
  const currentPhaseDeg = wrapDeg180((ang2 - ang1) * (180 / Math.PI));
  const phaseErrorDeg = Math.abs(wrapDeg180(currentPhaseDeg - optimalPhaseDeg));
  const launchWindowOpen = phaseErrorDeg <= 15;
  const omegaRel = n2 - n1;
  let timeToLaunchWindowS = Infinity;
  if (launchWindowOpen) {
    timeToLaunchWindowS = 0;
  } else if (Math.abs(omegaRel) > 1e-15) {
    const optRad = optimalPhaseDeg * (Math.PI / 180);
    const curRad = currentPhaseDeg * (Math.PI / 180);
    const signedNeeded = omegaRel > 0 ? (optRad - curRad) : (curRad - optRad);
    const twoPi = 2 * Math.PI;
    const posAngle = ((signedNeeded % twoPi) + twoPi) % twoPi;
    timeToLaunchWindowS = posAngle / Math.abs(omegaRel);
  }
  const timeToLaunchWindowDays = timeToLaunchWindowS / 86400;

  return Object.freeze({
    frame,
    centerBodyName: centerBody.name || centerBody.id || 'Host Body',
    r1M: r1,
    r2M: r2,
    aTransferM,
    dv1MS,
    dv2MS,
    dvTotalMS,
    transferTimeS,
    transferTimeDays,
    synodicPeriodS,
    synodicPeriodDays,
    optimalPhaseDeg,
    currentPhaseDeg,
    phaseErrorDeg,
    launchWindowOpen,
    timeToLaunchWindowS,
    timeToLaunchWindowDays
  });
}

/**
 * Infers mean atmospheric molar mass [kg/mol] from planetary class taxonomy.
 */
export function inferAtmosphericMolarMassKgMol(bodySpec) {
  const cls = String(bodySpec?.planetClass || bodySpec?.kind || '').toLowerCase();
  if (/sub-neptune|mini-neptune|hycean|gas|ice-giant/.test(cls)) return 0.0023;
  if (/greenhouse|venus|lava|magma|volcanic/.test(cls)) return 0.04401;
  if (/cryo|icy|titan|methane/.test(cls)) return 0.0260;
  return 0.02897;
}

/**
 * Ideal-gas surface density, hydrostatic scale height, Sutton-Graves convective
 * stagnation peak heat flux, and surface wind speed for atmospheric entry.
 */
export function computeAtmosphericEntryProfile({
  pressurePa = 0,
  gravityMS2 = 9.81,
  tempK = 288,
  radiusM = 6.371e6,
  molarMassKgMol = 0.02897,
  noseRadiusM = 1.2
} = {}) {
  const p = Math.max(0, Number(pressurePa) || 0);
  const g = Math.max(0.05, Number(gravityMS2) || 9.81);
  const t = Math.max(40, Number(tempK) || 288);
  const molar = Math.max(0.002, Number(molarMassKgMol) || 0.02897);
  const rhoSurfaceKgM3 = (p * molar) / (R_GAS_SI * t);
  const scaleHeightM = (R_GAS_SI * t) / (molar * g);
  const entryVelMS = 0.72 * Math.sqrt(g * Math.max(1e4, Number(radiusM) || 6.371e6));
  const rhoPeak = Math.min(rhoSurfaceKgM3, rhoSurfaceKgM3 * Math.exp(-2.8));
  const peakHeatFluxWM2 = p < 200
    ? 0
    : 1.7415e-4 * Math.sqrt(rhoPeak / Math.max(0.2, Number(noseRadiusM) || 1.2)) * Math.pow(entryVelMS, 3);
  const regime = p < 200
    ? 'Vacuum Retro-Burn'
    : (p < 20_000
      ? 'Thin Aerobraking'
      : (p < 500_000
        ? 'Dense Aerocapture'
        : (t < 350 ? 'High-Pressure Cryo Entry' : 'Super-Greenhouse Shield')));
  const windSpeedMS = p < 200
    ? 0
    : Math.min(26, 2.0 + Math.log10(1 + p / 1000) * 3.8 + Math.min(8, t / 120));

  return Object.freeze({
    pressurePa: p,
    rhoSurfaceKgM3,
    scaleHeightM,
    entryVelMS,
    peakHeatFluxWM2,
    windSpeedMS,
    regime
  });
}

/**
 * Computes instantaneous circular/escape velocities, local gravitational acceleration,
 * altitude, relative speed, and bound-vs-escape orbital regime for `probeState` around `targetBody`.
 */
export function computeProbeOrbitalTelemetry(probeState, targetBody) {
  if (!probeState || !targetBody) return null;
  const massKg = Number(targetBody.massKg) || 0;
  const radiusM = Math.max(0, Number(targetBody.radiusM) || 0);
  if (massKg <= 0 || !Number.isFinite(massKg)) return null;

  const pPos = Array.isArray(probeState.posM) ? probeState.posM : [0, 0, 0];
  const bPos = Array.isArray(targetBody.posM) ? targetBody.posM : [0, 0, 0];
  const pVel = Array.isArray(probeState.velMS) ? probeState.velMS : [0, 0, 0];
  const bVel = Array.isArray(targetBody.velMS) ? targetBody.velMS : [0, 0, 0];

  const rx = (Number(pPos[0]) || 0) - (Number(bPos[0]) || 0);
  const ry = (Number(pPos[1]) || 0) - (Number(bPos[1]) || 0);
  const rz = (Number(pPos[2]) || 0) - (Number(bPos[2]) || 0);
  const vx = (Number(pVel[0]) || 0) - (Number(bVel[0]) || 0);
  const vy = (Number(pVel[1]) || 0) - (Number(bVel[1]) || 0);
  const vz = (Number(pVel[2]) || 0) - (Number(bVel[2]) || 0);

  const distM = Math.hypot(rx, ry, rz);
  const rEff = Math.max(radiusM > 0 ? radiusM : 1.0, distM, 1.0);
  const altitudeM = Math.max(0, distM - radiusM);

  const mu = G_SI * massKg;
  const localG = mu / (rEff * rEff);
  const vCircMS = Math.sqrt(mu / rEff);
  const vEscMS = Math.sqrt((2 * mu) / rEff);
  const vRelMS = Math.hypot(vx, vy, vz);
  const regime = vRelMS >= vEscMS ? 'Hyperbolic Escape' : 'Bound Orbit';

  // Vis-viva specific orbital energy & Laplace-Runge-Lenz eccentricity vector
  const specificEnergyJPerKg = 0.5 * vRelMS * vRelMS - mu / rEff;
  const hx = ry * vz - rz * vy;
  const hy = rz * vx - rx * vz;
  const hz = rx * vy - ry * vx;
  const hMag = Math.hypot(hx, hy, hz);

  const rUx = distM > 1e-6 ? rx / distM : 1;
  const rUy = distM > 1e-6 ? ry / distM : 0;
  const rUz = distM > 1e-6 ? rz / distM : 0;
  const vxhx = vy * hz - vz * hy;
  const vxhy = vz * hx - vx * hz;
  const vxhz = vx * hy - vy * hx;
  const ex = vxhx / mu - rUx;
  const ey = vxhy / mu - rUy;
  const ez = vxhz / mu - rUz;
  const eccentricity = Math.hypot(ex, ey, ez);

  const semiMajorAxisM = Math.abs(specificEnergyJPerKg) > 1e-9 ? -mu / (2 * specificEnergyJPerKg) : Infinity;
  const periapsisM = (hMag * hMag) / (mu * (1 + eccentricity));
  const periapsisAltM = periapsisM - radiusM;
  const apoapsisM = (eccentricity < 0.999999 && semiMajorAxisM > 0)
    ? (hMag * hMag) / (mu * Math.max(1e-6, 1 - eccentricity))
    : Infinity;
  const apoapsisAltM = Number.isFinite(apoapsisM) ? apoapsisM - radiusM : Infinity;
  const orbitalPeriodS = (eccentricity < 0.999999 && semiMajorAxisM > 0)
    ? 2 * Math.PI * Math.sqrt(Math.pow(semiMajorAxisM, 3) / mu)
    : Infinity;

  return Object.freeze({
    targetId: targetBody.id || null,
    distM,
    altitudeM,
    localG,
    vCircMS,
    vEscMS,
    vRelMS,
    regime,
    specificEnergyJPerKg,
    eccentricity,
    semiMajorAxisM,
    periapsisAltM,
    apoapsisAltM,
    orbitalPeriodS
  });
}

/**
 * Formats an orbital or transfer duration in seconds into a compact human-readable label.
 */
export function formatDurationS(seconds) {
  const s = Number(seconds);
  if (!Number.isFinite(s) || s < 0) return '∞';
  if (s === 0) return '0 s';
  if (s < 90) return `${Math.round(s)} s`;
  if (s < 5400) return `${(s / 60).toFixed(1)} min`;
  if (s < 172_800) return `${(s / 3600).toFixed(1)} h`;
  if (s < 31_557_600) return `${(s / 86_400).toFixed(1)} d`;
  return `${(s / 31_557_600).toFixed(2)} yr`;
}

/**
 * Computes the exact prograde circularization velocity [m/s] around `targetBody`
 * at `probeState.posM`, preserving the instantaneous orbital plane when defined.
 */
export function computeCircularizeVelocityMS(probeState, targetBody) {
  if (!probeState || !targetBody) return null;
  const massKg = Number(targetBody.massKg) || 0;
  const radiusM = Math.max(0, Number(targetBody.radiusM) || 0);
  if (massKg <= 0 || !Number.isFinite(massKg)) return null;

  const pPos = Array.isArray(probeState.posM) ? probeState.posM : [0, 0, 0];
  const bPos = Array.isArray(targetBody.posM) ? targetBody.posM : [0, 0, 0];
  const pVel = Array.isArray(probeState.velMS) ? probeState.velMS : [0, 0, 0];
  const bVel = Array.isArray(targetBody.velMS) ? targetBody.velMS : [0, 0, 0];

  const rx = (Number(pPos[0]) || 0) - (Number(bPos[0]) || 0);
  const ry = (Number(pPos[1]) || 0) - (Number(bPos[1]) || 0);
  const rz = (Number(pPos[2]) || 0) - (Number(bPos[2]) || 0);
  const distM = Math.hypot(rx, ry, rz);
  const rEffM = Math.max(radiusM > 0 ? radiusM : 1.0, distM, 1.0);
  const rHat = distM > 1e-6 ? [rx / distM, ry / distM, rz / distM] : [1, 0, 0];

  const vx = (Number(pVel[0]) || 0) - (Number(bVel[0]) || 0);
  const vy = (Number(pVel[1]) || 0) - (Number(bVel[1]) || 0);
  const vz = (Number(pVel[2]) || 0) - (Number(bVel[2]) || 0);
  const hx = ry * vz - rz * vy;
  const hy = rz * vx - rx * vz;
  const hz = rx * vy - ry * vx;
  const hMag = Math.hypot(hx, hy, hz);

  const nHat = hMag > 1e-6
    ? [hx / hMag, hy / hMag, hz / hMag]
    : (Math.abs(rHat[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0]);

  const tx = nHat[1] * rHat[2] - nHat[2] * rHat[1];
  const ty = nHat[2] * rHat[0] - nHat[0] * rHat[2];
  const tz = nHat[0] * rHat[1] - nHat[1] * rHat[0];
  const tMag = Math.hypot(tx, ty, tz) || 1;
  const tHat = [tx / tMag, ty / tMag, tz / tMag];

  const mu = G_SI * massKg;
  const vCircMS = Math.sqrt(mu / rEffM);
  const targetVelMS = [
    (Number(bVel[0]) || 0) + tHat[0] * vCircMS,
    (Number(bVel[1]) || 0) + tHat[1] * vCircMS,
    (Number(bVel[2]) || 0) + tHat[2] * vCircMS
  ];
  const burnDeltaVMS = Math.hypot(
    targetVelMS[0] - (Number(pVel[0]) || 0),
    targetVelMS[1] - (Number(pVel[1]) || 0),
    targetVelMS[2] - (Number(pVel[2]) || 0)
  );
  const orbitalPeriodS = 2 * Math.PI * Math.sqrt(Math.pow(rEffM, 3) / mu);

  return Object.freeze({
    targetId: targetBody.id || null,
    targetVelMS,
    burnDeltaVMS,
    vCircMS,
    orbitalPeriodS,
    rEffM
  });
}

/**
 * Unified pure telemetry bundle shared by HUD rendering and debug/test inspection.
 */
export function buildProbeTelemetryBundle({
  probeState = null,
  bodies = [],
  targetBody = null,
  capabilitiesForFluxFn = null,
  inventoryMassKg = 0,
  isSurfacePhase = false,
  surfaceState = null,
  landedBody = null
} = {}) {
  const refPosM = (isSurfacePhase && Array.isArray(landedBody?.posM))
    ? landedBody.posM
    : (probeState?.posM || [0, 0, 0]);
  const eclipse = computeStellarEclipseState(refPosM, bodies);
  const localSolarFluxWM2 = computeLocalStellarFluxWM2(refPosM, bodies);
  const capabilities = typeof capabilitiesForFluxFn === 'function'
    ? capabilitiesForFluxFn(localSolarFluxWM2)
    : null;
  const primaryStar = Array.isArray(bodies) ? (bodies.find((b) => b && b.isStar) || null) : null;
  const orbitalTelemetry = (probeState && targetBody)
    ? computeProbeOrbitalTelemetry(probeState, targetBody)
    : null;
  const hohmannTransfer = (probeState && targetBody && primaryStar)
    ? computeHohmannTransferTelemetry(probeState.posM, targetBody, primaryStar, bodies)
    : null;
  const surfaceAtmoProfile = surfaceState
    ? computeAtmosphericEntryProfile({
      pressurePa: surfaceState.pressurePa,
      gravityMS2: surfaceState.gravityMS2,
      tempK: surfaceState.tempK,
      radiusM: surfaceState.bodySpec?.radiusM || landedBody?.radiusM,
      molarMassKgMol: inferAtmosphericMolarMassKgMol(surfaceState.bodySpec || landedBody)
    })
    : null;
  const probeThermal = capabilities
    ? computeProbeThermalEquilibriumK({
      fluxWM2: localSolarFluxWM2,
      wastePowerW: capabilities.powerW * (probeState?.miningActive ? 0.35 : 0.14) + (capabilities.nuclearPowerW || 0) * 0.25,
      surfaceAreaM2: capabilities.radiatorAreaM2 || 18,
      sunlitAreaM2: capabilities.sunlitAreaM2 ?? capabilities.radiatorAreaM2 ?? 18
    })
    : null;
  const localGForBudget = (isSurfacePhase && surfaceState)
    ? (Number(surfaceState.gravityMS2) || 0)
    : (orbitalTelemetry?.localG || 0);
  const propulsionBudget = capabilities
    ? computeProbePropulsionBudget({
      dryMassKg: capabilities.totalMassKg,
      cargoMassKg: inventoryMassKg,
      thrustN: capabilities.thrustN,
      powerW: capabilities.powerW,
      localG: localGForBudget
    })
    : null;
  const sailAreaM2 = capabilities
    ? (Number(capabilities.solarAreaM2) || 0) + (capabilities.sunlitAreaM2 || capabilities.radiatorAreaM2 || 18) * 0.25
    : 4;
  const totalMassKg = (Number(capabilities?.totalMassKg) || 10_000) + Math.max(0, Number(inventoryMassKg) || 0);
  const solarRadiationAccel = computeSolarRadiationPressureAccel(refPosM, bodies, {
    areaM2: sailAreaM2,
    massKg: totalMassKg,
    reflectivity: 0.65
  });
  const surfBody = landedBody || surfaceState?.bodySpec || null;
  const surfaceLaunchBudget = surfaceState
    ? computeSurfaceLaunchDeltaVMS({
      massKg: surfBody?.massKg || 0,
      radiusM: surfBody?.radiusM || 0,
      gravityMS2: surfaceState.gravityMS2,
      pressurePa: surfaceState.pressurePa,
      twr: propulsionBudget?.twr,
      probeDeltaVMS: propulsionBudget?.deltaVMS
    })
    : null;
  const orbitEclipse = (!isSurfacePhase && probeState && targetBody && !targetBody.isStar)
    ? computeOrbitEclipsePrediction(probeState, targetBody, bodies)
    : null;

  return Object.freeze({
    localSolarFluxWM2,
    eclipse,
    orbitEclipse,
    capabilities,
    orbitalTelemetry,
    probeThermal,
    propulsionBudget,
    hohmannTransfer,
    surfaceAtmoProfile,
    surfaceLaunchBudget,
    solarRadiationAccel
  });
}

/**
 * Predicts eclipse duration, fraction of orbit, and forward countdown along the
 * probe's bound Keplerian orbit by sampling `computeStellarEclipseState`.
 */
export function computeOrbitEclipsePrediction(probeState, targetBody, bodies = [], { segments = 72 } = {}) {
  if (!probeState || !targetBody || targetBody.isStar || !Array.isArray(bodies) || bodies.length === 0) {
    return null;
  }
  const ot = computeProbeOrbitalTelemetry(probeState, targetBody);
  if (!ot || !Number.isFinite(ot.orbitalPeriodS) || ot.orbitalPeriodS <= 0 || ot.eccentricity >= 0.92 || ot.periapsisAltM <= 0) {
    return null;
  }
  const kep = buildKeplerianOrbitPointsM(probeState, targetBody, { segments });
  if (!kep || !Array.isArray(kep.pointsM) || kep.pointsM.length < 4) return null;

  const n = kep.pointsM.length - 1;
  const px = Number(probeState.posM?.[0]) || 0;
  const py = Number(probeState.posM?.[1]) || 0;
  const pz = Number(probeState.posM?.[2]) || 0;
  const eclipsedFlags = new Array(n);
  let eclipsedCount = 0;
  let startIdx = 0;
  let bestD2 = Infinity;

  for (let k = 0; k < n; k += 1) {
    const pt = kep.pointsM[k];
    const ec = computeStellarEclipseState(pt, bodies);
    const inShadow = Boolean(ec.inUmbra || ec.inPenumbra);
    eclipsedFlags[k] = inShadow;
    if (inShadow) eclipsedCount += 1;
    const dx = pt[0] - px;
    const dy = pt[1] - py;
    const dz = pt[2] - pz;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 < bestD2) {
      bestD2 = d2;
      startIdx = k;
    }
  }

  const hasEclipseOnOrbit = eclipsedCount > 0;
  const eclipseFractionOfOrbit = eclipsedCount / n;
  const eclipseDurationS = eclipseFractionOfOrbit * ot.orbitalPeriodS;
  const currentlyEclipsed = Boolean(eclipsedFlags[startIdx]);
  let timeToNextEclipseS = null;
  let timeToExitEclipseS = null;

  if (currentlyEclipsed) {
    timeToNextEclipseS = 0;
    let exitStep = n;
    for (let step = 1; step <= n; step += 1) {
      if (!eclipsedFlags[(startIdx + step) % n]) {
        exitStep = step;
        break;
      }
    }
    timeToExitEclipseS = (exitStep / n) * ot.orbitalPeriodS;
  } else if (hasEclipseOnOrbit) {
    timeToExitEclipseS = 0;
    let nextStep = n;
    for (let step = 1; step <= n; step += 1) {
      if (eclipsedFlags[(startIdx + step) % n]) {
        nextStep = step;
        break;
      }
    }
    timeToNextEclipseS = (nextStep / n) * ot.orbitalPeriodS;
  }

  return Object.freeze({
    hasEclipseOnOrbit,
    currentlyEclipsed,
    eclipseFractionOfOrbit,
    eclipseDurationS,
    timeToNextEclipseS,
    timeToExitEclipseS,
    orbitalPeriodS: ot.orbitalPeriodS,
    eclipsedFlags: Object.freeze(eclipsedFlags)
  });
}

/**
 * Computes conservative (Runaway / Max Greenhouse) and optimistic (Recent Venus / Early Mars)
 * liquid-water habitable zone boundaries in AU using Kopparapu et al. (2013, ApJ 765:131 / Erratum 770:82).
 * Sums bolometric luminosity across all `isStar` bodies and uses luminosity-weighted T_eff.
 */
export function computeHabitableZoneAu(bodies = []) {
  const stars = (Array.isArray(bodies) ? bodies : []).filter((b) => b && b.isStar);
  if (stars.length === 0) return null;

  let totalLumSolar = 0;
  let weightedTempSum = 0;
  for (const s of stars) {
    const rStar = Math.max(1e6, Number(s.radiusM) || 6.96e8);
    const lumSolar = Math.max(0, getStarLuminosityW(s, rStar) / L_SUN_W);
    const teffK = Number(s.effectiveTempK) || Number(s.tempK) || 5778;
    totalLumSolar += lumSolar;
    weightedTempSum += lumSolar * teffK;
  }
  if (!(totalLumSolar > 0) || !Number.isFinite(totalLumSolar)) return null;

  const weightedTeffK = weightedTempSum / totalLumSolar;
  const clampedTeffK = Math.max(2600, Math.min(7200, weightedTeffK));
  const tStar = clampedTeffK - 5780;
  const t2 = tStar * tStar;
  const t3 = t2 * tStar;
  const t4 = t2 * t2;

  const sRecentVenus = Math.max(0.20, 1.7763 + 1.4335e-4 * tStar + 3.3954e-9 * t2 - 7.6364e-12 * t3 - 1.1950e-15 * t4);
  const sRunaway = Math.max(0.18, 1.107 + 1.332e-4 * tStar + 1.580e-8 * t2 - 8.308e-12 * t3 - 1.931e-15 * t4);
  const sMaxGh = Math.max(0.10, 0.356 + 6.171e-5 * tStar + 1.698e-9 * t2 - 3.198e-12 * t3 - 5.575e-16 * t4);
  const sEarlyMars = Math.max(0.08, 0.320 + 5.547e-5 * tStar + 1.526e-9 * t2 - 2.874e-12 * t3 - 5.011e-16 * t4);

  return Object.freeze({
    totalLumSolar,
    weightedTeffK,
    innerAu: Math.sqrt(totalLumSolar / sRunaway),
    outerAu: Math.sqrt(totalLumSolar / sMaxGh),
    optimisticInnerAu: Math.sqrt(totalLumSolar / sRecentVenus),
    optimisticOuterAu: Math.sqrt(totalLumSolar / sEarlyMars),
    sRunaway,
    sMaxGh
  });
}

/**
 * Classifies a planet or moon relative to a system's Kopparapu habitable zone.
 * Moons inherit their parent planet's heliocentric semi-major axis when available.
 */
export function classifyBodyHabitableZone(body, hz, bodies = []) {
  if (!body || body.isStar || !hz || !(hz.totalLumSolar > 0)) return null;
  let rAu = 0;
  const parentIdx = Number(body.parent) || 0;
  if (parentIdx > 0 && Array.isArray(bodies)) {
    const parent = bodies[parentIdx] || bodies.find((p) => p && p.index === parentIdx);
    rAu = Number(parent?.aAu) > 0
      ? Number(parent.aAu)
      : Math.hypot(Number(body.posAu?.[0]) || 0, Number(body.posAu?.[2]) || 0);
  } else {
    rAu = Number(body.aAu) > 0
      ? Number(body.aAu)
      : Math.hypot(Number(body.posAu?.[0]) || 0, Number(body.posAu?.[2]) || 0);
  }
  if (!(rAu > 0) || !Number.isFinite(rAu)) return null;

  const insolationEarth = hz.totalLumSolar / (rAu * rAu);
  const inConservativeHz = rAu >= hz.innerAu && rAu <= hz.outerAu;
  const inOptimisticHz = rAu >= hz.optimisticInnerAu && rAu <= hz.optimisticOuterAu;
  const zoneLabel = inConservativeHz
    ? 'Conservative HZ'
    : (inOptimisticHz ? 'Optimistic HZ' : (rAu < hz.optimisticInnerAu ? 'Hot Interior' : 'Cold Outer'));

  return Object.freeze({
    rAu,
    insolationEarth,
    inConservativeHz,
    inOptimisticHz,
    zoneLabel
  });
}

const AU_M_LOCAL = 1.495978707e11;

/**
 * Computes first-principles two-body orbital velocity, period, Hill sphere radius,
 * bulk density, and fluid Roche limit (relative to a canonical 3,000 kg/m^3 silicate satellite)
 * for any non-star body. Moons orbit their parent planet's mass.
 */
export function computeBodyDynamicalMetrics(body, bodies = []) {
  if (!body || body.isStar) return null;
  const list = Array.isArray(bodies) ? bodies : [];
  const parentIdx = Number(body.parent) || 0;
  const parent = parentIdx > 0
    ? (list[parentIdx] || list.find((p) => p && p.index === parentIdx) || null)
    : null;
  const isMoon = Boolean(parent);

  let mHostKg = 0;
  let aM = 0;
  if (isMoon) {
    mHostKg = Math.max(0, Number(parent.massKg) || 0);
    if (Number(body.aAu) > 0 && Number(body.aAu) < 0.2) {
      aM = Number(body.aAu) * AU_M_LOCAL;
    } else {
      const bp = Array.isArray(body.posM) ? body.posM : [0, 0, 0];
      const pp = Array.isArray(parent.posM) ? parent.posM : [0, 0, 0];
      const d = Math.hypot((Number(bp[0]) || 0) - (Number(pp[0]) || 0), (Number(bp[1]) || 0) - (Number(pp[1]) || 0), (Number(bp[2]) || 0) - (Number(pp[2]) || 0));
      aM = d > 0 ? d : Math.max(Number(parent.radiusM) || 0, 1e6) * 4;
    }
  } else {
    for (const s of list) {
      if (s && s.isStar) mHostKg += Math.max(0, Number(s.massKg) || 0);
    }
    if (Number(body.aAu) > 0) {
      aM = Number(body.aAu) * AU_M_LOCAL;
    } else {
      const bp = Array.isArray(body.posM) ? body.posM : [0, 0, 0];
      aM = Math.hypot(Number(bp[0]) || 0, Number(bp[1]) || 0, Number(bp[2]) || 0);
    }
  }
  if (!(mHostKg > 0) || !(aM > 0) || !Number.isFinite(aM)) return null;

  const vOrbMS = Math.sqrt((G_SI * mHostKg) / aM);
  const periodS = 2 * Math.PI * Math.sqrt((aM * aM * aM) / (G_SI * mHostKg));
  const mBodyKg = Math.max(0, Number(body.massKg) || 0);
  const rBodyM = Math.max(100, Number(body.radiusM) || (Number(body.radiusKm) || 0) * 1000);
  const hillRadiusM = mBodyKg > 0 ? aM * Math.cbrt(mBodyKg / (3 * mHostKg)) : 0;
  const bulkDensityKgM3 = (mBodyKg > 0 && rBodyM > 0)
    ? mBodyKg / ((4 / 3) * Math.PI * rBodyM * rBodyM * rBodyM)
    : 3000;
  const rocheLimitM = 2.44 * rBodyM * Math.cbrt(Math.max(0.2, bulkDensityKgM3 / 3000));
  const hillInRadii = rBodyM > 0 ? hillRadiusM / rBodyM : 0;
  const rocheInRadii = rBodyM > 0 ? rocheLimitM / rBodyM : 0;

  // Peale (1977) / Gladman et al. (1996) tidal despinning timescale with elastic rigidity Love number k2
  const clsLower = String(body.planetClass || '').toLowerCase();
  const isEnvelopeWorld = rBodyM >= 1.6e7 || /gas|jupiter|neptune|hycean|ice-giant/.test(clsLower);
  const gSurfMS2 = (mBodyKg > 0 && rBodyM > 0) ? (G_SI * mBodyKg) / (rBodyM * rBodyM) : 0;
  const rigidityTerm = (19 * 3e10) / Math.max(1, 2 * bulkDensityKgM3 * gSurfMS2 * rBodyM);
  const k2 = isEnvelopeWorld ? 0.5 : Math.min(0.35, 1.5 / (1 + rigidityTerm));
  const qFactor = isEnvelopeWorld ? 1e4 : 50;
  const inertiaC = isEnvelopeWorld ? 0.26 : 0.35;
  const omega0 = (2 * Math.PI) / (12 * 3600);
  const tidalLockTimeS = (mBodyKg > 0 && rBodyM > 0)
    ? (inertiaC * omega0 * qFactor * mBodyKg * Math.pow(aM, 6)) / (3 * G_SI * k2 * mHostKg * mHostKg * Math.pow(rBodyM, 3))
    : Infinity;
  const tidalLockTimeGyr = tidalLockTimeS / (365.25 * 86400 * 1e9);
  const tidallyLocked = Number.isFinite(tidalLockTimeGyr) && tidalLockTimeGyr < 4.5;

  // Peale-Cassen-Reynolds (1979) eccentricity tidal heating power & surface flux
  const meanMotionN = Math.sqrt((G_SI * mHostKg) / (aM * aM * aM));
  const rawEcc = Number(body.eccentricity ?? body.e);
  const eEff = (Number.isFinite(rawEcc) && rawEcc > 0) ? Math.min(0.85, rawEcc) : (isMoon ? 0.005 : 0.01);
  const tidalHeatingW = (mBodyKg > 0 && rBodyM > 0 && aM > rBodyM)
    ? 10.5 * (k2 / qFactor) * ((G_SI * mHostKg * mHostKg * Math.pow(rBodyM, 5) * meanMotionN * eEff * eEff) / Math.pow(aM, 6))
    : 0;
  const tidalFluxWM2 = rBodyM > 0 ? tidalHeatingW / (4 * Math.PI * rBodyM * rBodyM) : 0;

  return Object.freeze({
    vOrbMS,
    periodS,
    hillRadiusM,
    rocheLimitM,
    hillInRadii,
    rocheInRadii,
    bulkDensityKgM3,
    isMoon,
    loveNumberK2: k2,
    tidalLockTimeS,
    tidalLockTimeGyr,
    tidallyLocked,
    tidalHeatingW,
    tidalFluxWM2
  });
}

function inferBondAlbedo(body) {
  const explicit = Number(body?.albedo);
  if (explicit >= 0.02 && explicit <= 0.95 && Number.isFinite(explicit)) return explicit;
  const cls = String(body?.planetClass || '').toLowerCase();
  if (/greenhouse|venus/.test(cls)) return 0.72;
  if (/icy|cryo|europa|snow|ice-moon/.test(cls)) return 0.62;
  if (/gas|giant|jupiter|neptune|hycean/.test(cls)) return 0.38;
  if (/ocean|earth|super-earth/.test(cls)) return 0.30;
  if (/titan|haze/.test(cls)) return 0.27;
  if (/carbon|asteroid/.test(cls)) return 0.07;
  return 0.14;
}

/**
 * Computes radiative equilibrium temperature (global heat redistribution),
 * class-calibrated Bond albedo, and greenhouse warming delta for non-star worlds.
 */
export function computeBodyEnergyBalance(body, hz, bodies = []) {
  if (!body || body.isStar || !hz) return null;
  const hzClass = classifyBodyHabitableZone(body, hz, bodies);
  if (!hzClass || !(hzClass.insolationEarth > 0)) return null;
  const bondAlbedo = inferBondAlbedo(body);
  const tEqK = 278.5 * Math.pow(Math.max(1e-9, hzClass.insolationEarth * (1 - bondAlbedo)), 0.25);
  const surfaceTempK = Number(body.tempK) > 0 ? Number(body.tempK) : tEqK;
  return Object.freeze({
    bondAlbedo,
    tEqK,
    surfaceTempK,
    greenhouseDeltaK: surfaceTempK - tEqK
  });
}

const MMR_RATIOS = Object.freeze([[2, 1], [3, 2], [4, 3], [5, 4], [5, 3], [3, 1], [5, 2]]);

/**
 * Detects adjacent low-order Keplerian mean-motion resonances (e.g. 2:1, 3:2, 4:3, 5:4)
 * separately among heliocentric planets and sibling moons sharing a parent body.
 */
export function detectOrbitalResonances(bodies = [], { toleranceFrac = 0.035 } = {}) {
  const result = {};
  const list = Array.isArray(bodies) ? bodies : [];
  const groups = new Map();

  for (const b of list) {
    if (!b || b.isStar || b.isMinorBody || b.isCluster) continue;
    const pKey = (Number(b.parent) || 0) > 0 ? Number(b.parent) : 0;
    const parent = pKey > 0 ? (list[pKey] || list.find((x) => x && x.index === pKey) || null) : null;
    let aVal = Number(b.aAu) > 0 ? Number(b.aAu) : 0;
    if (!(aVal > 0)) {
      const bp = Array.isArray(b.posM) ? b.posM : [0, 0, 0];
      const pp = (parent && Array.isArray(parent.posM)) ? parent.posM : [0, 0, 0];
      aVal = Math.hypot((Number(bp[0]) || 0) - (Number(pp[0]) || 0), (Number(bp[1]) || 0) - (Number(pp[1]) || 0), (Number(bp[2]) || 0) - (Number(pp[2]) || 0)) / AU_M_LOCAL;
    }
    if (!(aVal > 0) || !Number.isFinite(aVal)) continue;
    if (!groups.has(pKey)) groups.set(pKey, []);
    groups.get(pKey).push({ body: b, aAu: aVal });
  }

  for (const items of groups.values()) {
    if (items.length < 2) continue;
    items.sort((x, y) => x.aAu - y.aAu);
    for (let i = 0; i < items.length - 1; i += 1) {
      const inner = items[i];
      const outer = items[i + 1];
      if (!(inner.aAu > 0) || !(outer.aAu > inner.aAu)) continue;
      const ratio = Math.pow(outer.aAu / inner.aAu, 1.5);
      let best = null;
      for (const [p, q] of MMR_RATIOS) {
        const target = p / q;
        const fracErr = Math.abs(ratio - target) / target;
        if (fracErr <= toleranceFrac && (!best || fracErr < best.fracErr)) {
          best = { ratioLabel: `${p}:${q}`, detunePct: fracErr * 100, fracErr };
        }
      }
      if (!best) continue;
      if (!result[inner.body.id]) result[inner.body.id] = [];
      if (!result[outer.body.id]) result[outer.body.id] = [];
      result[inner.body.id].push({
        ratioLabel: best.ratioLabel,
        partnerId: outer.body.id,
        partnerName: outer.body.name || outer.body.id,
        detunePct: best.detunePct
      });
      result[outer.body.id].push({
        ratioLabel: best.ratioLabel,
        partnerId: inner.body.id,
        partnerName: inner.body.name || inner.body.id,
        detunePct: best.detunePct
      });
    }
  }

  return result;
}

const JEANS_SPECIES = Object.freeze([
  ['H2', 0.002016],
  ['He', 0.004003],
  ['CH4', 0.01604],
  ['H2O', 0.018015],
  ['N2', 0.028013],
  ['CO2', 0.04401]
]);

/**
 * Evaluates Maxwell-Boltzmann Jeans thermal escape retention across canonical atmospheric
 * volatiles (`v_esc >= 6 * v_rms` at an estimated exobase temperature `1.6 * T_surf`).
 */
export function computeJeansAtmosphericRetention(body) {
  if (!body || body.isStar) return null;
  const mBodyKg = Number(body.massKg) || 0;
  const rBodyM = Math.max(100, Number(body.radiusM) || (Number(body.radiusKm) || 0) * 1000);
  if (!(mBodyKg > 0) || !(rBodyM > 0)) return null;

  const vEscMS = Math.sqrt((2 * G_SI * mBodyKg) / rBodyM);
  const tExoK = Math.max(40, Number(body.tempK) || 250) * 1.6;
  const retainedSpecies = [];
  for (const [label, molarMassKgMol] of JEANS_SPECIES) {
    const vRmsMS = Math.sqrt((3 * R_GAS_SI * tExoK) / molarMassKgMol);
    if (vEscMS >= 6 * vRmsMS) retainedSpecies.push(label);
  }

  let regimeLabel = 'Airless (Jeans Escape)';
  if (retainedSpecies.includes('H2')) regimeLabel = 'Primordial H₂/He';
  else if (retainedSpecies.includes('N2') && retainedSpecies.includes('H2O')) regimeLabel = 'Secondary N₂/H₂O/CO₂';
  else if (retainedSpecies.includes('CO2') || retainedSpecies.includes('N2')) regimeLabel = 'Heavy N₂/CO₂';

  const vEscStr = vEscMS < 1000 ? `${Math.round(vEscMS)} m/s` : `${(vEscMS / 1000).toFixed(1)} km/s`;
  let summary;
  if (retainedSpecies.includes('H2')) {
    summary = `Jeans: ${regimeLabel} (v_esc ${vEscStr})`;
  } else if (retainedSpecies.length > 0) {
    const lost = JEANS_SPECIES.map(([k]) => k).find((k) => !retainedSpecies.includes(k));
    summary = `Jeans: Retains ${retainedSpecies.join('/')}${lost ? ` (loses ${lost})` : ''}`;
  } else {
    summary = `Jeans: Airless (loses CO2+, v_esc ${vEscStr})`;
  }

  return Object.freeze({
    vEscMS,
    tExoK,
    retainedSpecies: Object.freeze(retainedSpecies),
    regimeLabel,
    summary
  });
}

/**
 * First-principles stellar preview metrics for GALAXY_SELECT star cards:
 *   - totalLumSolar: summed bolometric luminosity across single/binary/trinary stars
 *   - hzCenterAu: sqrt(L_tot / L_sun)
 *   - snowLineAu: 2.7 * sqrt(L_tot / L_sun) (Hayashi 1981 H2O frost line)
 *   - mainSeqLifetimeGyr: 10 * (M/M_sun) / (L/L_sun) (null for WD/NS/BH remnants)
 */
export function computeStellarPreviewMetrics(starSystem) {
  const stars = Array.isArray(starSystem?.stars) && starSystem.stars.length > 0
    ? starSystem.stars
    : [starSystem || {}];
  const p = stars[0] || {};
  const massSolar = Math.max(0.05, Number(p.massSolar) || 1.0);
  const primaryLum = Math.max(1e-6, Number(p.luminositySolar) || Math.pow(massSolar, 3.5));
  let totalLumSolar = 0;
  for (let i = 0; i < stars.length; i += 1) {
    const s = stars[i];
    const lum = Number(s?.luminositySolar);
    if (Number.isFinite(lum) && lum > 0) {
      totalLumSolar += lum;
    } else if (i === 0) {
      totalLumSolar += primaryLum;
    } else {
      const mComp = Math.max(0.05, Number(s?.massSolar) || 0.2);
      totalLumSolar += Math.pow(mComp, 3.5);
    }
  }
  totalLumSolar = Math.max(1e-6, totalLumSolar);
  const isRemnant = /WD|NS|BH/i.test(String(p.spectralCode || p.spectralType || ''));
  const hzCenterAu = Math.sqrt(totalLumSolar);
  const snowLineAu = 2.7 * hzCenterAu;
  const mainSeqLifetimeGyr = isRemnant ? null : (10.0 * massSolar) / primaryLum;
  return Object.freeze({
    totalLumSolar,
    hzCenterAu,
    snowLineAu,
    mainSeqLifetimeGyr,
    isRemnant
  });
}

/**
 * First-principles surface-to-orbit ascent delta-v budget accounting for
 * circular low parking orbit velocity, gravity-drag loss (TWR-scaled), and
 * logarithmic atmospheric drag loss.
 */
export function computeSurfaceLaunchDeltaVMS({
  massKg = 0,
  radiusM = 0,
  gravityMS2 = 0,
  pressurePa = 0,
  twr = 2.0,
  probeDeltaVMS = null
} = {}) {
  const rawM = Number(massKg) || 0;
  const rawR = Number(radiusM) || 0;
  const rawG = Number(gravityMS2) || 0;
  if (!(rawM > 0) && !(rawG > 0)) return null;

  const rBodyM = Math.max(1000, rawR);
  const mu = (rawM > 0 && rawR > 0)
    ? (G_SI * rawM)
    : (Math.max(0.01, rawG) * rBodyM * rBodyM);
  const parkingAltM = Math.min(Math.max(10_000, rBodyM * 0.025), 250_000);
  const rOrbM = rBodyM + parkingAltM;
  const vOrbMS = Math.sqrt(mu / rOrbM);

  const twrFinite = twr != null && Number.isFinite(Number(twr));
  const effTwr = Math.max(1.05, twrFinite ? Number(twr) : 2.0);
  const gravityLossMS = vOrbMS * 0.16 * Math.min(2.0, Math.max(0.5, 1.35 / effTwr));

  const pPa = Math.max(0, Number(pressurePa) || 0);
  const atmoLossMS = pPa < 200 ? 0 : Math.min(1800, 320 * Math.log10(1 + pPa / 10_000));
  const totalDeltaVMS = vOrbMS + gravityLossMS + atmoLossMS;

  const twrOk = !twrFinite ? true : Number(twr) >= 1.05;
  const dvFinite = probeDeltaVMS != null && Number.isFinite(Number(probeDeltaVMS));
  const canReachOrbit = twrOk && (!dvFinite || Number(probeDeltaVMS) >= totalDeltaVMS);

  return Object.freeze({
    vOrbMS,
    gravityLossMS,
    atmoLossMS,
    totalDeltaVMS,
    parkingAltM,
    twrOk,
    canReachOrbit
  });
}
