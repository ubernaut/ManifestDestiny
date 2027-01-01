// First-principles two-body Keplerian orbital telemetry & inverse-square stellar irradiance
// for VNProbe relative to its system stars and target body.
// Pure DOM-free module suitable for HUD telemetry, Workshop physics, and Node unit tests.
export const G_SI = 6.67430e-11;
export const G0_SI = 9.80665;
export const R_GAS_SI = 8.314462618;
export const L_SUN_W = 3.828e26;
export const SIGMA_SB_SI = 5.670374419e-8;
export const C_LIGHT_SI = 299_792_458;

/**
 * Computes total bolometric stellar irradiance [W/m^2] at `probePosM` by summing
 * inverse-square flux across all stars (`b.isStar`) in `bodies`.
 */
export function computeLocalStellarFluxWM2(probePosM, bodies = []) {
  const stars = Array.isArray(bodies) ? bodies.filter((b) => b && b.isStar) : [];
  if (stars.length === 0) return 1361.0;

  const px = Number(probePosM?.[0]) || 0;
  const py = Number(probePosM?.[1]) || 0;
  const pz = Number(probePosM?.[2]) || 0;
  let total = 0;

  for (const s of stars) {
    const rStar = Math.max(1e6, Number(s.radiusM) || 6.96e8);
    let lumW = 0;
    if (Number(s.luminositySolar) > 0 && Number.isFinite(Number(s.luminositySolar))) {
      lumW = Number(s.luminositySolar) * L_SUN_W;
    } else if (Number(s.effectiveTempK) > 0 && Number.isFinite(Number(s.effectiveTempK))) {
      const t = Number(s.effectiveTempK);
      lumW = 4 * Math.PI * rStar * rStar * SIGMA_SB_SI * Math.pow(t, 4);
    } else {
      lumW = L_SUN_W;
    }
    const sp = Array.isArray(s.posM) ? s.posM : [0, 0, 0];
    const distM = Math.hypot(px - (Number(sp[0]) || 0), py - (Number(sp[1]) || 0), pz - (Number(sp[2]) || 0));
    const rEff = Math.max(rStar, distM);
    total += lumW / (4 * Math.PI * rEff * rEff);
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
  reflectivity = 0.65
} = {}) {
  const stars = Array.isArray(bodies) ? bodies.filter((b) => b && b.isStar) : [];
  if (stars.length === 0) {
    return Object.freeze({
      accelMS2: Object.freeze([0, 0, 0]),
      accelMagMS2: 0,
      forceN: 0,
      radPressurePa: 0
    });
  }

  const area = Math.max(0, Number(areaM2) || 0);
  const mass = Math.max(1, Number(massKg) || 10_000);
  const refl = Math.max(0, Math.min(1, Number(reflectivity) ?? 0.65));
  const px = Number(probePosM?.[0]) || 0;
  const py = Number(probePosM?.[1]) || 0;
  const pz = Number(probePosM?.[2]) || 0;

  let ax = 0;
  let ay = 0;
  let az = 0;
  let totalPRad = 0;

  for (const s of stars) {
    const rStar = Math.max(1e6, Number(s.radiusM) || 6.96e8);
    let lumW = 0;
    if (Number(s.luminositySolar) > 0 && Number.isFinite(Number(s.luminositySolar))) {
      lumW = Number(s.luminositySolar) * L_SUN_W;
    } else if (Number(s.effectiveTempK) > 0 && Number.isFinite(Number(s.effectiveTempK))) {
      const t = Number(s.effectiveTempK);
      lumW = 4 * Math.PI * rStar * rStar * SIGMA_SB_SI * Math.pow(t, 4);
    } else {
      lumW = L_SUN_W;
    }
    const sp = Array.isArray(s.posM) ? s.posM : [0, 0, 0];
    const dx = px - (Number(sp[0]) || 0);
    const dy = py - (Number(sp[1]) || 0);
    const dz = pz - (Number(sp[2]) || 0);
    const distM = Math.hypot(dx, dy, dz);
    const rEff = Math.max(rStar, distM);
    const ux = distM > 1e-6 ? dx / distM : 1;
    const uy = distM > 1e-6 ? dy / distM : 0;
    const uz = distM > 1e-6 ? dz / distM : 0;
    const flux = Math.min(1e8, lumW / (4 * Math.PI * rEff * rEff));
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
  absorptivity = 0.62,
  emissivity = 0.85,
  ambientTempK = 2.725
} = {}) {
  const area = Math.max(0.5, Number(surfaceAreaM2) || 18);
  const aProj = area * 0.25;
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
  const frac = Math.max(0, Math.min(1, Number(reactionMassFrac) ?? 0.25));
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
export function computeHohmannTransferTelemetry(probePosM, targetBody, primaryStar) {
  if (!primaryStar || !targetBody || targetBody.isStar) return null;
  const starMass = Number(primaryStar.massKg) || 0;
  if (starMass <= 0 || !Number.isFinite(starMass)) return null;

  const sPos = Array.isArray(primaryStar.posM) ? primaryStar.posM : [0, 0, 0];
  const pPos = Array.isArray(probePosM) ? probePosM : [0, 0, 0];
  const tPos = Array.isArray(targetBody.posM) ? targetBody.posM : [0, 0, 0];

  const r1 = Math.hypot(
    (Number(pPos[0]) || 0) - (Number(sPos[0]) || 0),
    (Number(pPos[1]) || 0) - (Number(sPos[1]) || 0),
    (Number(pPos[2]) || 0) - (Number(sPos[2]) || 0)
  );
  const r2 = Math.hypot(
    (Number(tPos[0]) || 0) - (Number(sPos[0]) || 0),
    (Number(tPos[1]) || 0) - (Number(sPos[1]) || 0),
    (Number(tPos[2]) || 0) - (Number(sPos[2]) || 0)
  );
  if (r1 < 1e7 || r2 < 1e7 || Math.abs(r2 - r1) / Math.max(r1, r2) < 0.02) return null;

  const mu = G_SI * starMass;
  const aTransferM = 0.5 * (r1 + r2);
  const dv1MS = Math.abs(Math.sqrt(mu / r1) * (Math.sqrt((2 * r2) / (r1 + r2)) - 1));
  const dv2MS = Math.abs(Math.sqrt(mu / r2) * (1 - Math.sqrt((2 * r1) / (r1 + r2))));
  const dvTotalMS = dv1MS + dv2MS;
  const transferTimeS = Math.PI * Math.sqrt((aTransferM * aTransferM * aTransferM) / mu);
  const transferTimeDays = transferTimeS / 86400;

  return Object.freeze({
    r1M: r1,
    r2M: r2,
    aTransferM,
    dv1MS,
    dv2MS,
    dvTotalMS,
    transferTimeS,
    transferTimeDays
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
  const localSolarFluxWM2 = computeLocalStellarFluxWM2(refPosM, bodies);
  const capabilities = typeof capabilitiesForFluxFn === 'function'
    ? capabilitiesForFluxFn(localSolarFluxWM2)
    : null;
  const primaryStar = Array.isArray(bodies) ? (bodies.find((b) => b && b.isStar) || null) : null;
  const orbitalTelemetry = (probeState && targetBody)
    ? computeProbeOrbitalTelemetry(probeState, targetBody)
    : null;
  const hohmannTransfer = (probeState && targetBody && primaryStar)
    ? computeHohmannTransferTelemetry(probeState.posM, targetBody, primaryStar)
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
      surfaceAreaM2: capabilities.radiatorAreaM2 || 18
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
    ? (Number(capabilities.solarAreaM2) || 0) + (Number(capabilities.radiatorAreaM2) || 18) * 0.25
    : 4;
  const totalMassKg = (Number(capabilities?.totalMassKg) || 10_000) + Math.max(0, Number(inventoryMassKg) || 0);
  const solarRadiationAccel = computeSolarRadiationPressureAccel(refPosM, bodies, {
    areaM2: sailAreaM2,
    massKg: totalMassKg,
    reflectivity: 0.65
  });

  return Object.freeze({
    localSolarFluxWM2,
    capabilities,
    orbitalTelemetry,
    probeThermal,
    propulsionBudget,
    hohmannTransfer,
    surfaceAtmoProfile,
    solarRadiationAccel
  });
}
