import test from 'node:test';
import assert from 'node:assert/strict';
import { C_LIGHT_SI, G0_SI, G_SI, L_SUN_W, buildProbeTelemetryBundle, classifyBodyHabitableZone, computeAtmosphericEntryProfile, computeBodyDynamicalMetrics, computeBodyEnergyBalance, computeCircleEclipseFraction, computeCircularizeVelocityMS, computeHabitableZoneAu, computeHohmannTransferTelemetry, computeJeansAtmosphericRetention, computeLocalStellarFluxWM2, computeOrbitEclipsePrediction, computeProbeOrbitalTelemetry, computeProbePropulsionBudget, computeProbeThermalEquilibriumK, computeSolarRadiationPressureAccel, computeStellarEclipseState, computeStellarPreviewMetrics, computeSurfaceLaunchDeltaVMS, detectOrbitalResonances, formatDurationS, inferAtmosphericMolarMassKgMol } from '../../src/core/orbitalTelemetry.js';
import { filterSystemBodies, formatAtmosphereEntryBrief, formatBodyDynamicsLine, formatPreLandingEntryTooltip, formatProbeTargetTooltip, formatStarArchAndSnowLine, formatStarEvolutionTooltip, formatStarGalacticAndHzLine, formatStarMassLumLine, formatStarSpectralSummary, formatSurfaceLaunchTooltip, sortStarCatalog } from '../../src/ui/hudController.js';
import { createAudioSynth } from '../../src/ui/audioSynth.js';
import { formatWorkshopSurfaceAscentSummary } from '../../src/workshop/workshopUiController.js';
import { buildProbeStandOffPosM, computeHabitableZoneFramingLog10Span, starVisualColor } from '../../src/core/sessionHelpers.js';
import { createProbeState, stepProbePhysics } from '../../src/sim/probePhysics.js';

test('computeProbeOrbitalTelemetry matches Earth 400 km LEO bound orbit kinematics', () => {
  const earth = {
    id: 'earth',
    massKg: 5.972e24,
    radiusM: 6_371_000,
    posM: [0, 0, 0],
    velMS: [0, 0, 0]
  };
  const probe = {
    posM: [6_771_000, 0, 0],
    velMS: [0, 7_670, 0]
  };
  const tel = computeProbeOrbitalTelemetry(probe, earth);
  assert.ok(tel);
  assert.equal(tel.targetId, 'earth');
  assert.equal(tel.distM, 6_771_000);
  assert.equal(tel.altitudeM, 400_000);
  assert.ok(Math.abs(tel.vCircMS - 7_672.5) < 5, `expected ~7.67 km/s, got ${tel.vCircMS}`);
  assert.ok(Math.abs(tel.vEscMS - 10_850.6) < 8, `expected ~10.85 km/s, got ${tel.vEscMS}`);
  assert.ok(Math.abs(tel.localG - 8.694) < 0.02, `expected ~8.69 m/s^2, got ${tel.localG}`);
  assert.equal(tel.vRelMS, 7_670);
  assert.equal(tel.regime, 'Bound Orbit');
  assert.ok(tel.eccentricity < 0.005, `expected near-circular orbit, got e=${tel.eccentricity}`);
  // At 7670 m/s (2.5 m/s below exact v_circ 7672.5 m/s), 400 km is apoapsis and periapsis dips ~8.8 km!
  assert.ok(Math.abs(tel.apoapsisAltM - 400_000) < 100);
  assert.ok(tel.periapsisAltM < 400_000 && tel.periapsisAltM > 390_000);
  const circ = computeProbeOrbitalTelemetry({
    posM: [6_771_000, 0, 0],
    velMS: [0, Math.sqrt((G_SI * earth.massKg) / 6_771_000), 0]
  }, earth);
  assert.ok(circ.eccentricity < 1e-10, `expected exact circular e=0, got ${circ.eccentricity}`);
  assert.ok(Math.abs(circ.periapsisAltM - 400_000) < 1.0);
  assert.ok(Math.abs(circ.apoapsisAltM - 400_000) < 1.0);
  assert.ok(Math.abs(circ.orbitalPeriodS - 5_545) < 35, `expected ISS-like period ~5545 s, got ${circ.orbitalPeriodS}`);
});

test('computeProbeOrbitalTelemetry computes elliptical and hyperbolic orbital elements accurately', () => {
  const earth = { id: 'earth', massKg: 5.972e24, radiusM: 6_371_000, posM: [0, 0, 0], velMS: [0, 0, 0] };
  const ell = computeProbeOrbitalTelemetry({ posM: [6_771_000, 0, 0], velMS: [0, 9_000, 0] }, earth);
  assert.equal(ell.regime, 'Bound Orbit');
  assert.ok(ell.eccentricity > 0.2 && ell.eccentricity < 0.6, `expected elliptical e, got ${ell.eccentricity}`);
  assert.ok(Math.abs(ell.periapsisAltM - 400_000) < 5_000);
  assert.ok(ell.apoapsisAltM > 4_000_000);
  assert.ok(ell.orbitalPeriodS > 6_000);

  const hyp = computeProbeOrbitalTelemetry({ posM: [6_771_000, 0, 0], velMS: [0, 12_000, 0] }, earth);
  assert.equal(hyp.regime, 'Hyperbolic Escape');
  assert.ok(hyp.eccentricity >= 1.0);
  assert.equal(hyp.apoapsisAltM, Infinity);
  assert.equal(hyp.orbitalPeriodS, Infinity);
});

test('computeProbeOrbitalTelemetry detects hyperbolic escape above v_esc and uses relative velocity', () => {
  const earth = {
    id: 'earth',
    massKg: 5.972e24,
    radiusM: 6_371_000,
    posM: [1e9, 0, 0],
    velMS: [30_000, 0, 0]
  };
  const escaping = {
    posM: [1e9 + 6_771_000, 0, 0],
    velMS: [30_000, 12_000, 0]
  };
  const coMoving = {
    posM: [1e9 + 6_771_000, 0, 0],
    velMS: [30_000, 2_000, 0]
  };
  assert.equal(computeProbeOrbitalTelemetry(escaping, earth).regime, 'Hyperbolic Escape');
  assert.equal(computeProbeOrbitalTelemetry(coMoving, earth).regime, 'Bound Orbit');
  assert.equal(computeProbeOrbitalTelemetry(coMoving, earth).vRelMS, 2_000);
});

test('computeProbeOrbitalTelemetry returns null safely for missing or zero-mass bodies and clamps inside radius', () => {
  assert.equal(computeProbeOrbitalTelemetry(null, { massKg: 1e24 }), null);
  assert.equal(computeProbeOrbitalTelemetry({ posM: [0, 0, 0] }, null), null);
  assert.equal(computeProbeOrbitalTelemetry({ posM: [0, 0, 0] }, { massKg: 0, radiusM: 1000 }), null);

  const body = { id: 'rock', massKg: 1e22, radiusM: 1e6, posM: [0, 0, 0], velMS: [0, 0, 0] };
  const inside = computeProbeOrbitalTelemetry({ posM: [100, 0, 0], velMS: [0, 0, 0] }, body);
  assert.equal(inside.altitudeM, 0);
  assert.equal(inside.localG, (G_SI * 1e22) / (1e6 * 1e6));
});

test('computeLocalStellarFluxWM2 matches Sun at 1 AU and scales as inverse square', () => {
  const auM = 1.495978707e11;
  const sun = { id: 'sun', isStar: true, luminositySolar: 1.0, radiusM: 6.96e8, posM: [0, 0, 0] };
  const f1 = computeLocalStellarFluxWM2([auM, 0, 0], [sun]);
  const f2 = computeLocalStellarFluxWM2([2 * auM, 0, 0], [sun]);
  const fHalf = computeLocalStellarFluxWM2([0.5 * auM, 0, 0], [sun]);
  assert.ok(Math.abs(f1 - 1361.2) < 2.0, `expected ~1361 W/m^2 at 1 AU, got ${f1}`);
  assert.ok(Math.abs(f2 - f1 / 4) < 1.0, `expected inverse-square 1/4 flux at 2 AU, got ${f2}`);
  assert.ok(Math.abs(fHalf - f1 * 4) < 4.0, `expected inverse-square 4x flux at 0.5 AU, got ${fHalf}`);
  assert.equal(computeLocalStellarFluxWM2([0, 0, 0], []).toFixed(0), '1361');
});

test('computeLocalStellarFluxWM2 sums binary star irradiance and supports Stefan-Boltzmann fallback', () => {
  const auM = 1.495978707e11;
  const sA = { id: 'a', isStar: true, luminositySolar: 1.0, radiusM: 6.96e8, posM: [0, 0, 0] };
  const sB = { id: 'b', isStar: true, luminositySolar: 0.5, radiusM: 5e8, posM: [0, 0, 0] };
  const fBin = computeLocalStellarFluxWM2([auM, 0, 0], [sA, sB]);
  const fSingle = computeLocalStellarFluxWM2([auM, 0, 0], [sA]);
  assert.ok(Math.abs(fBin - fSingle * 1.5) < 2.0);
  const sSb = { id: 'sb', isStar: true, radiusM: 6.957e8, effectiveTempK: 5772, posM: [0, 0, 0] };
  const fSb = computeLocalStellarFluxWM2([auM, 0, 0], [sSb]);
  assert.ok(Math.abs(fSb - L_SUN_W / (4 * Math.PI * auM * auM)) < 15.0);
});

test('computeProbeThermalEquilibriumK matches greybody physics at deep space and 1 AU', () => {
  const cold = computeProbeThermalEquilibriumK({ fluxWM2: 0, wastePowerW: 0, ambientTempK: 2.725 });
  assert.ok(Math.abs(cold.equilibriumTempK - 2.725) < 1e-4);
  assert.equal(cold.status, 'Nominal');

  const earth = computeProbeThermalEquilibriumK({ fluxWM2: 1361, wastePowerW: 0, surfaceAreaM2: 18, absorptivity: 0.62, emissivity: 0.85 });
  assert.ok(Math.abs(earth.equilibriumTempK - 257.2) < 1.0, `expected ~257.2 K, got ${earth.equilibriumTempK}`);
  assert.equal(earth.status, 'Nominal');

  const warm = computeProbeThermalEquilibriumK({ fluxWM2: 1361, wastePowerW: 12_000, surfaceAreaM2: 18 });
  assert.ok(warm.equilibriumTempK > earth.equilibriumTempK);
  const biggerRad = computeProbeThermalEquilibriumK({ fluxWM2: 1361, wastePowerW: 12_000, surfaceAreaM2: 36 });
  assert.ok(biggerRad.equilibriumTempK < warm.equilibriumTempK);
});

test('computeProbeThermalEquilibriumK flags Warm and Thermal Alert regimes accurately', () => {
  const hotStar = computeProbeThermalEquilibriumK({ fluxWM2: 50_000, wastePowerW: 0, surfaceAreaM2: 18 });
  assert.equal(hotStar.status, 'Warm');
  const reactorOverload = computeProbeThermalEquilibriumK({ fluxWM2: 1361, wastePowerW: 500_000, surfaceAreaM2: 18 });
  assert.equal(reactorOverload.status, 'Thermal Alert');

  // Edge-on louvered radiators (sunlitAreaM2 << surfaceAreaM2) dramatically cool under high flux & waste heat
  const isotropic = computeProbeThermalEquilibriumK({ fluxWM2: 1_000_000, wastePowerW: 4_000_000, surfaceAreaM2: 400 });
  const louvered = computeProbeThermalEquilibriumK({ fluxWM2: 1_000_000, wastePowerW: 4_000_000, surfaceAreaM2: 400, sunlitAreaM2: 32 });
  assert.ok(louvered.equilibriumTempK < isotropic.equilibriumTempK - 80, `Expected louvered ${louvered.equilibriumTempK} << isotropic ${isotropic.equilibriumTempK}`);
});

test('computeProbePropulsionBudget matches exact Tsiolkovsky formula and Earth TWR', () => {
  const empty = computeProbePropulsionBudget({ dryMassKg: 10_000, cargoMassKg: 0, thrustN: 120_000, powerW: 15_000 });
  assert.equal(empty.propellantKg, 0);
  assert.equal(empty.deltaVMS, 0);
  assert.ok(Math.abs(empty.ispS - empty.vExhaustMS / G0_SI) < 1e-6);

  const ratio2 = computeProbePropulsionBudget({
    dryMassKg: 10_000,
    cargoMassKg: 40_000,
    thrustN: 200_000,
    powerW: 50_000,
    localG: 9.81,
    reactionMassFrac: 0.25
  });
  assert.equal(ratio2.propellantKg, 10_000);
  assert.ok(Math.abs(ratio2.deltaVMS - ratio2.vExhaustMS * Math.LN2) < 1e-6);
  assert.ok(Math.abs(ratio2.twr - 200_000 / (50_000 * 9.81)) < 1e-6);

  const moreCargo = computeProbePropulsionBudget({
    dryMassKg: 10_000,
    cargoMassKg: 80_000,
    thrustN: 200_000,
    powerW: 50_000,
    reactionMassFrac: 0.25
  });
  assert.ok(moreCargo.deltaVMS > ratio2.deltaVMS);
});

test('computeProbePropulsionBudget TWR scales inversely with local gravity and total mass', () => {
  const superEarth = computeProbePropulsionBudget({ dryMassKg: 10_000, cargoMassKg: 0, thrustN: 800_000, powerW: 20_000, localG: 17.6 });
  const moon = computeProbePropulsionBudget({ dryMassKg: 10_000, cargoMassKg: 0, thrustN: 800_000, powerW: 20_000, localG: 2.22 });
  const heavyMoon = computeProbePropulsionBudget({ dryMassKg: 10_000, cargoMassKg: 10_000, thrustN: 800_000, powerW: 20_000, localG: 2.22 });
  assert.ok(moon.twr > superEarth.twr * 7.5);
  assert.ok(Math.abs(heavyMoon.twr - moon.twr * 0.5) < 1e-6);
});

test('computeHohmannTransferTelemetry matches Earth-Mars transfer and symmetry', () => {
  const auM = 1.495978707e11;
  const sun = { id: 'sun', isStar: true, massKg: 1.98847e30, posM: [0, 0, 0] };
  const mars = { id: 'mars', isStar: false, posM: [1.524 * auM, 0, 0] };
  const earth = { id: 'earth', isStar: false, posM: [auM, 0, 0] };
  const out = computeHohmannTransferTelemetry(earth.posM, mars, sun);
  const back = computeHohmannTransferTelemetry(mars.posM, earth, sun);
  assert.ok(out && back);
  assert.ok(Math.abs(out.dvTotalMS - 5593) < 25, `expected ~5593 m/s, got ${out.dvTotalMS}`);
  assert.ok(Math.abs(out.transferTimeDays - 258.9) < 2.0, `expected ~258.9 d, got ${out.transferTimeDays}`);
  assert.ok(Math.abs(out.dvTotalMS - back.dvTotalMS) < 1e-6);
  assert.ok(Math.abs(out.transferTimeDays - back.transferTimeDays) < 1e-6);
  assert.equal(computeHohmannTransferTelemetry([1.01 * auM, 0, 0], earth, sun), null);
  assert.equal(computeHohmannTransferTelemetry(earth.posM, sun, sun), null);
});

test('computeAtmosphericEntryProfile matches Earth sea level, greenhouse, and vacuum regimes', () => {
  const earth = computeAtmosphericEntryProfile({ pressurePa: 101_325, gravityMS2: 9.81, tempK: 288, radiusM: 6.371e6, molarMassKgMol: 0.02897 });
  assert.ok(Math.abs(earth.rhoSurfaceKgM3 - 1.225) < 0.01, `expected ~1.225 kg/m^3, got ${earth.rhoSurfaceKgM3}`);
  assert.ok(Math.abs(earth.scaleHeightM - 8425) < 80, `expected ~8425 m, got ${earth.scaleHeightM}`);
  assert.equal(earth.regime, 'Dense Aerocapture');
  assert.ok(earth.peakHeatFluxWM2 > 0);

  const venus = computeAtmosphericEntryProfile({ pressurePa: 6.19e6, gravityMS2: 19.2, tempK: 800, radiusM: 8.5e6, molarMassKgMol: 0.044 });
  assert.equal(venus.regime, 'Super-Greenhouse Shield');
  assert.ok(venus.rhoSurfaceKgM3 > 35);

  const vac = computeAtmosphericEntryProfile({ pressurePa: 0, gravityMS2: 1.62, tempK: 150 });
  assert.equal(vac.regime, 'Vacuum Retro-Burn');
  assert.equal(vac.peakHeatFluxWM2, 0);
  assert.equal(vac.windSpeedMS, 0);

  const subNep = computeAtmosphericEntryProfile({
    pressurePa: 2_580_000,
    gravityMS2: 16.16,
    tempK: 157,
    radiusM: 1.4e7,
    molarMassKgMol: inferAtmosphericMolarMassKgMol({ planetClass: 'sub-neptune' })
  });
  assert.equal(subNep.regime, 'High-Pressure Cryo Entry');
  assert.ok(Math.abs(subNep.scaleHeightM / 1000 - 35.1) < 1.0, `expected ~35.1 km, got ${subNep.scaleHeightM / 1000}`);
  assert.ok(Math.abs(subNep.rhoSurfaceKgM3 - 4.55) < 0.2, `expected ~4.55 kg/m^3, got ${subNep.rhoSurfaceKgM3}`);
  assert.ok(subNep.windSpeedMS > 5);
});

test('inferAtmosphericMolarMassKgMol maps planet classes to realistic gas envelopes', () => {
  assert.equal(inferAtmosphericMolarMassKgMol({ planetClass: 'sub-neptune' }), 0.0023);
  assert.equal(inferAtmosphericMolarMassKgMol({ planetClass: 'greenhouse' }), 0.04401);
  assert.equal(inferAtmosphericMolarMassKgMol({ planetClass: 'icy-moon' }), 0.026);
  assert.equal(inferAtmosphericMolarMassKgMol({ planetClass: 'earth-like' }), 0.02897);
});

test('formatDurationS formats orbital and interplanetary durations across SI ranges', () => {
  assert.equal(formatDurationS(0), '0 s');
  assert.equal(formatDurationS(42.4), '42 s');
  assert.equal(formatDurationS(5545), '1.5 h');
  assert.equal(formatDurationS(3600), '60.0 min');
  assert.equal(formatDurationS(86400 * 14.2), '14.2 d');
  assert.equal(formatDurationS(31_557_600 * 1.8), '1.80 yr');
  assert.equal(formatDurationS(Infinity), '∞');
  assert.equal(formatDurationS(-10), '∞');
});

test('computeCircularizeVelocityMS yields exact e=0 orbit and holds under co-moving tidal physics', () => {
  const auM = 1.495978707e11;
  const sun = { id: 'sun', isStar: true, massKg: 1.98847e30, radiusM: 6.96e8, posM: [0, 0, 0], velMS: [0, 0, 0] };
  const earth = { id: 'earth', massKg: 5.972e24, radiusM: 6_371_000, posM: [auM, 0, 0], velMS: [0, 0, 29_780] };
  assert.equal(computeCircularizeVelocityMS(null, earth), null);
  assert.equal(computeCircularizeVelocityMS({ posM: [0, 0, 0] }, { massKg: 0 }), null);

  // Co-moving stationary probe (h=0 fallback)
  const stationary = createProbeState({ posM: [auM + 6_771_000, 0, 0], velMS: [0, 0, 29_780], targetBodyId: 'earth' });
  const burnStat = computeCircularizeVelocityMS(stationary, earth);
  assert.ok(burnStat);
  stationary.velMS = [...burnStat.targetVelMS];
  const telStat = computeProbeOrbitalTelemetry(stationary, earth);
  assert.ok(telStat.eccentricity < 1e-10, `expected e=0 from stationary, got ${telStat.eccentricity}`);
  assert.ok(Math.abs(telStat.periapsisAltM - 400_000) < 1.0);
  assert.ok(Math.abs(telStat.apoapsisAltM - 400_000) < 1.0);
  assert.ok(Math.abs(telStat.orbitalPeriodS - burnStat.orbitalPeriodS) < 1e-6);

  // Elliptical probe preserving orbital plane
  const ellip = createProbeState({ posM: [auM + 6_771_000, 0, 0], velMS: [0, 9_000, 29_780], targetBodyId: 'earth' });
  const burnEll = computeCircularizeVelocityMS(ellip, earth);
  ellip.velMS = [...burnEll.targetVelMS];
  const telEll = computeProbeOrbitalTelemetry(ellip, earth);
  assert.ok(telEll.eccentricity < 1e-10, `expected e=0 from elliptical, got ${telEll.eccentricity}`);
  assert.ok(burnEll.burnDeltaVMS > 1_200);

  // Step 10 frames of tidal co-moving free-orbit physics outside the 1.18*R collision shell
  const orbitR = earth.radiusM * 1.5;
  const freeOrb = createProbeState({ posM: [auM + orbitR, 0, 0], velMS: [0, 9_000, 29_780], targetBodyId: 'earth' });
  const burnFree = computeCircularizeVelocityMS(freeOrb, earth);
  freeOrb.velMS = [...burnFree.targetVelMS];
  for (let i = 0; i < 10; i += 1) {
    stepProbePhysics(freeOrb, [sun, earth], { totalMassKg: 10_000, maxAccelMS2: 10 }, {
      inertialDamper: false,
      coOrbitWithTarget: true
    }, 0.1);
  }
  const telAfter = computeProbeOrbitalTelemetry(freeOrb, earth);
  assert.ok(telAfter.eccentricity < 0.002, `expected bound circular orbit after 1s, got e=${telAfter.eccentricity}`);
});

test('buildProbeTelemetryBundle unifies orbital and surface telemetry calculations', () => {
  const auM = 1.495978707e11;
  const sun = { id: 'sun', isStar: true, luminositySolar: 1.0, massKg: 1.98847e30, radiusM: 6.96e8, posM: [0, 0, 0] };
  const earth = { id: 'earth', isStar: false, planetClass: 'earth-like', massKg: 5.972e24, radiusM: 6_371_000, posM: [auM, 0, 0], velMS: [0, 0, 29_780] };
  const mars = { id: 'mars', isStar: false, planetClass: 'desert', massKg: 6.417e23, radiusM: 3_389_500, posM: [1.524 * auM, 0, 0], velMS: [0, 0, 24_070] };
  const capFn = (flux) => ({ totalMassKg: 10_000, powerW: 15_000 + flux * 2, solarPowerW: flux * 2, nuclearPowerW: 0, thrustN: 200_000, radiatorAreaM2: 18 });

  const orbBundle = buildProbeTelemetryBundle({
    probeState: { posM: [auM, 6_771_000, 0], velMS: [0, 0, 29_780 + 7_672.5], miningActive: false },
    bodies: [sun, earth, mars],
    targetBody: mars,
    capabilitiesForFluxFn: capFn,
    inventoryMassKg: 5_000,
    isSurfacePhase: false
  });
  assert.ok(Math.abs(orbBundle.localSolarFluxWM2 - 1361.2) < 5);
  assert.equal(orbBundle.eclipse.visibility, 1);
  // Directly behind Earth at local midnight sits in total umbra!
  const midnightBundle = buildProbeTelemetryBundle({
    probeState: { posM: [auM + 6_771_000, 0, 0], velMS: [0, 7_672.5, 29_780], miningActive: false },
    bodies: [sun, earth, mars],
    targetBody: mars,
    capabilitiesForFluxFn: capFn,
    inventoryMassKg: 5_000,
    isSurfacePhase: false
  });
  assert.equal(midnightBundle.eclipse.inUmbra, true);
  assert.equal(midnightBundle.localSolarFluxWM2, 0);
  assert.ok(orbBundle.orbitalTelemetry);
  assert.ok(orbBundle.hohmannTransfer && Math.abs(orbBundle.hohmannTransfer.dvTotalMS - 5593) < 40);
  assert.ok(orbBundle.probeThermal && orbBundle.propulsionBudget);
  assert.equal(orbBundle.surfaceAtmoProfile, null);

  const surfBundle = buildProbeTelemetryBundle({
    probeState: { posM: [2 * auM, 0, 0], velMS: [0, 0, 0], miningActive: true },
    bodies: [sun, earth, mars],
    targetBody: earth,
    capabilitiesForFluxFn: capFn,
    inventoryMassKg: 5_000,
    isSurfacePhase: true,
    landedBody: earth,
    surfaceState: { pressurePa: 101_325, gravityMS2: 9.81, tempK: 288, bodySpec: earth }
  });
  assert.ok(Math.abs(surfBundle.localSolarFluxWM2 - 1361.2) < 5, 'surface phase should use landedBody posM for flux');
  assert.ok(surfBundle.surfaceAtmoProfile && surfBundle.surfaceAtmoProfile.regime === 'Dense Aerocapture');
  assert.ok(Math.abs(surfBundle.propulsionBudget.twr - 200_000 / (15_000 * 9.81)) < 1e-6);
  assert.ok(orbBundle.solarRadiationAccel && orbBundle.solarRadiationAccel.radPressurePa > 0);
});

test('computeSolarRadiationPressureAccel matches exact Poynting photon pressure at 1 AU and 2 AU', () => {
  const auM = 1.495978707e11;
  const sun = { id: 'sun', isStar: true, luminositySolar: 1.0, radiusM: 6.96e8, posM: [0, 0, 0] };
  const abs1 = computeSolarRadiationPressureAccel([auM, 0, 0], [sun], { areaM2: 10, massKg: 1_000, reflectivity: 0 });
  const ref1 = computeSolarRadiationPressureAccel([auM, 0, 0], [sun], { areaM2: 10, massKg: 1_000, reflectivity: 1 });
  const abs2 = computeSolarRadiationPressureAccel([2 * auM, 0, 0], [sun], { areaM2: 10, massKg: 1_000, reflectivity: 0 });
  const expectedP0 = L_SUN_W / (4 * Math.PI * auM * auM * C_LIGHT_SI);
  assert.ok(Math.abs(abs1.radPressurePa - expectedP0) < 0.05e-6, `expected ~4.54 uPa, got ${abs1.radPressurePa}`);
  assert.ok(Math.abs(ref1.radPressurePa - abs1.radPressurePa * 2) < 1e-10, 'specular reflection must double momentum transfer');
  assert.ok(abs1.accelMS2[0] > 0 && Math.abs(abs1.accelMS2[1]) < 1e-18 && Math.abs(abs1.accelMS2[2]) < 1e-18);
  assert.ok(Math.abs(abs2.radPressurePa - abs1.radPressurePa * 0.25) < 1e-9, 'radiation pressure must follow inverse square');

  const nanRefl = computeSolarRadiationPressureAccel([auM, 0, 0], [sun], { areaM2: 10, massKg: 1_000, reflectivity: Number.NaN });
  assert.ok(Number.isFinite(nanRefl.radPressurePa) && nanRefl.radPressurePa > 0);
  const nanFrac = computeProbePropulsionBudget({ cargoMassKg: 5_000, reactionMassFrac: Number.NaN });
  assert.ok(Number.isFinite(nanFrac.deltaVMS) && nanFrac.deltaVMS > 0);
});

test('computeCircleEclipseFraction handles clear, total umbra, annular transit, and monotonic penumbra', () => {
  assert.equal(computeCircleEclipseFraction(0.005, 0.01, 0.02), 0);
  assert.equal(computeCircleEclipseFraction(0.005, 0.01, 0.004), 1);
  assert.ok(Math.abs(computeCircleEclipseFraction(0.01, 0.005, 0.0) - 0.25) < 1e-12);
  const f1 = computeCircleEclipseFraction(0.01, 0.01, 0.005);
  const f2 = computeCircleEclipseFraction(0.01, 0.01, 0.012);
  assert.ok(f1 > 0 && f1 < 1 && f2 > 0 && f2 < 1 && f1 > f2, `expected monotonic penumbra, got ${f1} vs ${f2}`);
});

test('computeStellarEclipseState occludes irradiance and SRP in umbra/penumbra without self-eclipsing', () => {
  const auM = 1.495978707e11;
  const sun = { id: 'sun', isStar: true, luminositySolar: 1.0, radiusM: 6.96e8, posM: [0, 0, 0] };
  const giant = { id: 'jove', name: 'Jove', isStar: false, radiusM: 7.0e7, posM: [auM, 0, 0] };

  // Directly behind giant in total umbra cone
  const umbraPos = [auM + 2.0e8, 0, 0];
  const ecUmbra = computeStellarEclipseState(umbraPos, [sun, giant]);
  assert.equal(ecUmbra.inUmbra, true);
  assert.equal(ecUmbra.visibility, 0);
  assert.equal(ecUmbra.occluderName, 'Jove');
  assert.equal(computeLocalStellarFluxWM2(umbraPos, [sun, giant]), 0);
  assert.ok(computeLocalStellarFluxWM2(umbraPos, [sun, giant], { includeEclipse: false }) > 1300);
  assert.equal(computeSolarRadiationPressureAccel(umbraPos, [sun, giant], { areaM2: 10, massKg: 1000 }).forceN, 0);

  // Offset laterally into partial penumbra (star ang radius ~4.65 mrad at 1 AU; giant ~0.35 rad at 2e8 m)
  const penPos = [auM + 2.0e8, 7.0e7 * 1.008, 0];
  const ecPen = computeStellarEclipseState(penPos, [sun, giant]);
  assert.equal(ecPen.inPenumbra, true);
  assert.ok(ecPen.visibility > 0.02 && ecPen.visibility < 0.95);
  const penFlux = computeLocalStellarFluxWM2(penPos, [sun, giant]);
  const fullFlux = computeLocalStellarFluxWM2(penPos, [sun, giant], { includeEclipse: false });
  assert.ok(penFlux > 0 && penFlux < fullFlux);
  assert.ok(Math.abs(penFlux / fullFlux - ecPen.visibility) < 1e-6);

  // Sunlit side & exact planet center (landed surface) never self-eclipse
  const sunlitPos = [auM - 2.0e8, 0, 0];
  assert.equal(computeStellarEclipseState(sunlitPos, [sun, giant]).visibility, 1);
  assert.equal(computeStellarEclipseState([auM, 0, 0], [sun, giant]).visibility, 1);
});

test('computeOrbitEclipsePrediction predicts equatorial LEO eclipses and zero shadow for polar orbit', () => {
  const auM = 1.495978707e11;
  const sun = { id: 'sun', isStar: true, luminositySolar: 1.0, radiusM: 6.96e8, posM: [0, 0, 0] };
  const earth = { id: 'earth', isStar: false, massKg: 5.972e24, radiusM: 6_371_000, posM: [auM, 0, 0], velMS: [0, 0, 29_780] };
  const rLeo = 6_771_000;
  const vLeo = Math.sqrt((G_SI * earth.massKg) / rLeo);

  // Dayside start in equatorial XZ plane
  const dayPred = computeOrbitEclipsePrediction(
    { posM: [auM - rLeo, 0, 0], velMS: [0, 0, 29_780 + vLeo] },
    earth,
    [sun, earth]
  );
  assert.ok(dayPred);
  assert.equal(dayPred.hasEclipseOnOrbit, true);
  assert.equal(dayPred.currentlyEclipsed, false);
  assert.ok(dayPred.eclipseFractionOfOrbit > 0.25 && dayPred.eclipseFractionOfOrbit < 0.45, `Unexpected frac ${dayPred.eclipseFractionOfOrbit}`);
  assert.ok(dayPred.eclipseDurationS > 1500 && dayPred.eclipseDurationS < 2600, `Unexpected dur ${dayPred.eclipseDurationS}`);
  assert.ok(dayPred.timeToNextEclipseS > 0 && dayPred.timeToExitEclipseS === 0);

  // Midnight start inside Earth's umbra
  const nightPred = computeOrbitEclipsePrediction(
    { posM: [auM + rLeo, 0, 0], velMS: [0, 0, 29_780 + vLeo] },
    earth,
    [sun, earth]
  );
  assert.ok(nightPred);
  assert.equal(nightPred.currentlyEclipsed, true);
  assert.ok(nightPred.timeToExitEclipseS > 0 && nightPred.timeToNextEclipseS === 0);

  // Terminator polar orbit in YZ plane never crosses Earth's shadow cone
  const polarPred = computeOrbitEclipsePrediction(
    { posM: [auM, rLeo, 0], velMS: [0, 0, 29_780 + vLeo] },
    earth,
    [sun, earth]
  );
  assert.ok(polarPred);
  assert.equal(polarPred.hasEclipseOnOrbit, false);
  assert.equal(polarPred.eclipseFractionOfOrbit, 0);
  assert.equal(polarPred.timeToNextEclipseS, null);
});

test('computeHabitableZoneAu matches Kopparapu limits for Sun, M4V dwarf, binary stars, and SB fallback', () => {
  assert.equal(computeHabitableZoneAu([]), null);
  assert.equal(computeHabitableZoneAu([{ id: 'p', isStar: false }]), null);

  const sunHz = computeHabitableZoneAu([{ id: 'sun', isStar: true, luminositySolar: 1.0, effectiveTempK: 5778 }]);
  assert.ok(sunHz);
  assert.ok(sunHz.innerAu >= 0.93 && sunHz.innerAu <= 0.97, `Expected ~0.95 AU inner, got ${sunHz.innerAu}`);
  assert.ok(sunHz.outerAu >= 1.65 && sunHz.outerAu <= 1.70, `Expected ~1.68 AU outer, got ${sunHz.outerAu}`);
  assert.ok(sunHz.optimisticInnerAu < sunHz.innerAu && sunHz.outerAu < sunHz.optimisticOuterAu);

  const m4Hz = computeHabitableZoneAu([{ id: 'm4', isStar: true, luminositySolar: 0.008, effectiveTempK: 3022 }]);
  assert.ok(m4Hz);
  assert.ok(m4Hz.innerAu > 0.08 && m4Hz.innerAu < 0.12, `Expected M4V inner ~0.10 AU, got ${m4Hz.innerAu}`);
  assert.ok(m4Hz.outerAu > 0.16 && m4Hz.outerAu < 0.22, `Expected M4V outer ~0.19 AU, got ${m4Hz.outerAu}`);
  assert.ok(m4Hz.sMaxGh < sunHz.sMaxGh, 'Cooler M4V spectrum should yield lower max-greenhouse flux threshold');

  const binHz = computeHabitableZoneAu([
    { id: 'a', isStar: true, luminositySolar: 1.0, effectiveTempK: 5778 },
    { id: 'b', isStar: true, luminositySolar: 3.0, effectiveTempK: 5778 }
  ]);
  assert.ok(binHz);
  assert.ok(Math.abs(binHz.totalLumSolar - 4.0) < 1e-6);
  assert.ok(Math.abs(binHz.innerAu - sunHz.innerAu * 2.0) < 1e-3);

  const sbHz = computeHabitableZoneAu([{ id: 'sb', isStar: true, radiusM: 6.957e8, effectiveTempK: 5772 }]);
  assert.ok(sbHz);
  assert.ok(Math.abs(sbHz.totalLumSolar - 1.0) < 0.02);
  assert.ok(Math.abs(sbHz.innerAu - sunHz.innerAu) < 0.02);
});

test('classifyBodyHabitableZone classifies Earth, Mercury, Jupiter, moons, and stars accurately', () => {
  const star = { id: 'sun', isStar: true, index: 0, luminositySolar: 1.0, effectiveTempK: 5778 };
  const mercury = { id: 'merc', isStar: false, index: 1, parent: 0, aAu: 0.39 };
  const earth = { id: 'earth', isStar: false, index: 2, parent: 0, aAu: 1.0 };
  const jupiter = { id: 'jup', isStar: false, index: 3, parent: 0, aAu: 5.2 };
  const moon = { id: 'luna', isStar: false, index: 4, parent: 2, aAu: 0.00257 };
  const bodies = [star, mercury, earth, jupiter, moon];
  const hz = computeHabitableZoneAu(bodies);

  assert.equal(classifyBodyHabitableZone(star, hz, bodies), null);

  const mercC = classifyBodyHabitableZone(mercury, hz, bodies);
  assert.equal(mercC.zoneLabel, 'Hot Interior');
  assert.equal(mercC.inConservativeHz, false);

  const earthC = classifyBodyHabitableZone(earth, hz, bodies);
  assert.equal(earthC.zoneLabel, 'Conservative HZ');
  assert.equal(earthC.inConservativeHz, true);
  assert.ok(Math.abs(earthC.insolationEarth - 1.0) < 1e-6);

  const jupC = classifyBodyHabitableZone(jupiter, hz, bodies);
  assert.equal(jupC.zoneLabel, 'Cold Outer');
  assert.equal(jupC.inOptimisticHz, false);

  const moonC = classifyBodyHabitableZone(moon, hz, bodies);
  assert.equal(moonC.inConservativeHz, true);
  assert.equal(moonC.rAu, 1.0);
  assert.ok(Math.abs(moonC.insolationEarth - 1.0) < 1e-6);
});

test('computeBodyDynamicalMetrics matches Earth-Sun v_orb, period, Hill sphere, Roche limit, and moon parent mass', () => {
  const sun = { id: 'sun', isStar: true, index: 0, massKg: 1.98847e30, radiusM: 6.957e8, posM: [0, 0, 0] };
  const earth = { id: 'earth', isStar: false, index: 1, parent: 0, aAu: 1.0, massKg: 5.9722e24, radiusM: 6.371e6, posM: [1.495978707e11, 0, 0] };
  const moon = { id: 'luna', isStar: false, index: 2, parent: 1, aAu: 0.00257, massKg: 7.342e22, radiusM: 1.737e6, posM: [1.495978707e11 + 3.844e8, 0, 0] };
  const bodies = [sun, earth, moon];

  assert.equal(computeBodyDynamicalMetrics(sun, bodies), null);
  const eDyn = computeBodyDynamicalMetrics(earth, bodies);
  assert.ok(eDyn);
  assert.equal(eDyn.isMoon, false);
  assert.ok(Math.abs(eDyn.vOrbMS - 29_785) < 50, `Expected ~29.78 km/s, got ${eDyn.vOrbMS}`);
  assert.ok(Math.abs(eDyn.periodS / 86400 - 365.25) < 0.5);
  assert.ok(eDyn.hillRadiusM > 1.45e9 && eDyn.hillRadiusM < 1.54e9, `Expected Hill ~1.496e9 m, got ${eDyn.hillRadiusM}`);
  assert.ok(eDyn.hillInRadii > 228 && eDyn.hillInRadii < 242);
  assert.ok(eDyn.rocheLimitM > 18_000_000 && eDyn.rocheLimitM < 20_000_000, `Expected Roche ~19,000 km, got ${eDyn.rocheLimitM}`);

  const mDyn = computeBodyDynamicalMetrics(moon, bodies);
  assert.ok(mDyn);
  assert.equal(mDyn.isMoon, true);
  assert.ok(Math.abs(mDyn.vOrbMS - 1_018) < 25, `Expected Moon v_orb ~1.02 km/s, got ${mDyn.vOrbMS}`);
  assert.equal(eDyn.tidallyLocked, false, 'Earth at 1 AU should not be tidally locked');
  assert.ok(eDyn.tidalLockTimeGyr > 10);
  assert.equal(mDyn.tidallyLocked, true, 'Moon at 384,400 km should be tidally locked');
  assert.ok(mDyn.tidalLockTimeGyr < 0.1);

  const m4Star = { id: 'm4', isStar: true, index: 0, massKg: 0.25 * 1.98847e30, radiusM: 2e8, posM: [0, 0, 0] };
  const hzSuper = { id: 'se', isStar: false, index: 1, parent: 0, aAu: 0.15, massKg: 2 * 5.9722e24, radiusM: 8e6, planetClass: 'super-earth' };
  assert.equal(computeBodyDynamicalMetrics(hzSuper, [m4Star, hzSuper]).tidallyLocked, true);

  const jup = { id: 'jup', isStar: false, index: 1, parent: 0, aAu: 5.2, massKg: 317.8 * 5.9722e24, radiusM: 7.15e7, planetClass: 'gas-giant' };
  assert.equal(computeBodyDynamicalMetrics(jup, [sun, jup]).tidallyLocked, false);

  const line = formatBodyDynamicsLine(eDyn);
  assert.ok(line);
  assert.ok(line.text.length <= 38, `Expected single-line dynamics <= 38 chars, got "${line.text}" (${line.text.length})`);
  assert.match(line.text, /^29\.8 km\/s · Hill 1\.5 Gm · R_R \d+\.\dR$/);
  assert.match(line.title, /Orbital Period .* Hill Sphere 1\.5 Gm .* Fluid Roche Limit .* Free Rotator/);
  assert.match(formatBodyDynamicsLine(mDyn).title, /Tidally Locked \(1:1\)/);
  assert.equal(formatBodyDynamicsLine(null), null);
});

test('sessionHelpers compute star visual colors, probe stand-off vectors, and HZ framing span', () => {
  assert.ok(starVisualColor(3000)[0] > starVisualColor(3000)[2]);
  assert.ok(starVisualColor(12000)[2] >= starVisualColor(12000)[0]);
  const pos = buildProbeStandOffPosM({ posM: [1e11, 0, 0], radiusM: 6e6 });
  assert.ok(Math.abs(pos[2] - 2.0e7) < 1);
  const hzSpan = computeHabitableZoneFramingLog10Span({ outerAu: 1.68 });
  assert.ok(hzSpan > 11.5 && hzSpan < 12.2, `Unexpected HZ framing span ${hzSpan}`);
  const mSpan = computeHabitableZoneFramingLog10Span({ outerAu: 0.20 });
  assert.ok(mSpan < hzSpan && mSpan >= 9.8);
});

test('computeBodyEnergyBalance matches Earth & Venus greenhouse deltas and excludes stars', () => {
  const sun = { id: 'sun', isStar: true, index: 0, luminositySolar: 1.0, effectiveTempK: 5778 };
  const hz = computeHabitableZoneAu([sun]);
  assert.equal(computeBodyEnergyBalance(sun, hz, [sun]), null);

  const earth = { id: 'earth', isStar: false, index: 1, parent: 0, aAu: 1.0, planetClass: 'earth-like', tempK: 288 };
  const eBal = computeBodyEnergyBalance(earth, hz, [sun, earth]);
  assert.equal(eBal.bondAlbedo, 0.30);
  assert.ok(eBal.tEqK >= 252 && eBal.tEqK <= 258, `Unexpected Earth T_eq ${eBal.tEqK}`);
  assert.ok(eBal.greenhouseDeltaK >= 30 && eBal.greenhouseDeltaK <= 36);

  const venus = { id: 'venus', isStar: false, index: 1, parent: 0, aAu: 0.72, planetClass: 'greenhouse', tempK: 737 };
  const vBal = computeBodyEnergyBalance(venus, hz, [sun, venus]);
  assert.equal(vBal.bondAlbedo, 0.72);
  assert.ok(vBal.tEqK >= 230 && vBal.tEqK <= 246, `Unexpected Venus T_eq ${vBal.tEqK}`);
  assert.ok(vBal.greenhouseDeltaK > 450);
});

test('detectOrbitalResonances detects 2:1 / 3:2 Laplace chains and groups moons independently', () => {
  const a1 = 1.0;
  const a2 = a1 * Math.pow(2.0, 2 / 3);
  const a3 = a2 * Math.pow(1.5, 2 / 3);
  const bodies = [
    { id: 's', isStar: true, index: 0, aAu: 0 },
    { id: 'p1', isStar: false, index: 1, parent: 0, aAu: a1, name: 'P1' },
    { id: 'p2', isStar: false, index: 2, parent: 0, aAu: a2, name: 'P2' },
    { id: 'p3', isStar: false, index: 3, parent: 0, aAu: a3, name: 'P3' },
    { id: 'm1', isStar: false, index: 4, parent: 1, aAu: 0.002, name: 'M1' },
    { id: 'm2', isStar: false, index: 5, parent: 1, aAu: 0.002 * 1.45, name: 'M2' }
  ];
  const mmr = detectOrbitalResonances(bodies);
  assert.equal(mmr.p1[0].ratioLabel, '2:1');
  assert.ok(mmr.p1[0].detunePct < 0.2);
  assert.ok(mmr.p2.some((x) => x.ratioLabel === '2:1' && x.partnerId === 'p1'));
  assert.ok(mmr.p2.some((x) => x.ratioLabel === '3:2' && x.partnerId === 'p3'));
  assert.equal(mmr.p3[0].ratioLabel, '3:2');
  assert.equal(mmr.m1, undefined, 'Non-resonant moons (1.45^1.5 = 1.75) should not match');
  assert.equal(mmr.m2, undefined);
});

test('sortStarCatalog sorts without mutating input across default, mass, metal, and multi modes', () => {
  const input = [
    { id: 'a', rosterIndex: 0, architecture: 'single', stars: [{ massSolar: 0.3, feH: -0.4 }] },
    { id: 'b', rosterIndex: 1, architecture: 'binary-s-type', stars: [{ massSolar: 0.8, feH: 0.1 }] },
    { id: 'c', rosterIndex: 2, architecture: 'single', stars: [{ massSolar: 1.4, feH: 0.5 }] }
  ];
  assert.deepEqual(sortStarCatalog(input, 'default').map((x) => x.id), ['a', 'b', 'c']);
  assert.deepEqual(sortStarCatalog(input, 'mass').map((x) => x.id), ['c', 'b', 'a']);
  assert.deepEqual(sortStarCatalog(input, 'metal').map((x) => x.id), ['c', 'b', 'a']);
  assert.deepEqual(sortStarCatalog(input, 'multi').map((x) => x.id), ['b', 'c', 'a']);
  assert.deepEqual(input.map((x) => x.id), ['a', 'b', 'c'], 'input must not mutate');
});

test('computeJeansAtmosphericRetention matches Earth, Moon, Titan, Jupiter, and excludes stars', () => {
  assert.equal(computeJeansAtmosphericRetention({ isStar: true, massKg: 1.989e30, radiusM: 6.96e8 }), null);

  const earth = computeJeansAtmosphericRetention({ isStar: false, massKg: 5.9722e24, radiusM: 6.371e6, tempK: 288 });
  assert.equal(earth.regimeLabel, 'Secondary N₂/H₂O/CO₂');
  assert.equal(earth.retainedSpecies.includes('H2'), false);
  assert.equal(earth.retainedSpecies.includes('N2'), true);
  assert.equal(earth.retainedSpecies.includes('H2O'), true);
  assert.equal(earth.retainedSpecies.includes('CO2'), true);

  const moon = computeJeansAtmosphericRetention({ isStar: false, massKg: 7.342e22, radiusM: 1.737e6, tempK: 250 });
  assert.equal(moon.regimeLabel, 'Airless (Jeans Escape)');
  assert.equal(moon.retainedSpecies.length, 0);

  const titan = computeJeansAtmosphericRetention({ isStar: false, massKg: 1.345e23, radiusM: 2.575e6, tempK: 94 });
  assert.equal(titan.retainedSpecies.includes('N2'), true);
  assert.equal(titan.retainedSpecies.includes('CO2'), true);

  const jup = computeJeansAtmosphericRetention({ isStar: false, massKg: 1.898e27, radiusM: 6.9911e7, tempK: 165 });
  assert.equal(jup.regimeLabel, 'Primordial H₂/He');
  assert.equal(jup.retainedSpecies.includes('H2'), true);
  assert.equal(jup.retainedSpecies.includes('He'), true);

  const ast = computeJeansAtmosphericRetention({ isStar: false, massKg: 3.0e18, radiusM: 57_000, tempK: 160 });
  assert.equal(ast.regimeLabel, 'Airless (Jeans Escape)');
  assert.match(ast.summary, /v_esc 8[345] m\/s/);
});

test('computeHohmannTransferTelemetry switches to planetocentric frame inside a moon system', () => {
  const star = { id: 's', isStar: true, index: 0, massKg: 0.4 * 1.98847e30, posM: [0, 0, 0], radiusM: 3e8 };
  const giant = { id: 'b', isStar: false, index: 1, parent: 0, name: 'Aurelia-395 b', massKg: 1.2e27, posM: [5.5e10, 0, 0], radiusM: 5.5e7 };
  const moon = { id: 'b-I', isStar: false, index: 2, parent: 1, name: 'Aurelia-395 b-I', massKg: 7e22, posM: [5.5e10 + 4.0e8, 0, 0], radiusM: 2.0e6 };
  const bodies = [star, giant, moon];

  const moonH = computeHohmannTransferTelemetry([5.5e10 + 1.2e8, 0, 0], moon, star, bodies);
  assert.ok(moonH);
  assert.equal(moonH.frame, 'planetocentric');
  assert.equal(moonH.centerBodyName, 'Aurelia-395 b');
  assert.ok(moonH.dvTotalMS > 0 && moonH.transferTimeDays > 0 && moonH.transferTimeDays < 2);

  // Far heliocentric probe falls back cleanly to heliocentric frame
  const farH = computeHohmannTransferTelemetry([1.5e11, 0, 0], moon, star, bodies);
  assert.ok(farH);
  assert.equal(farH.frame, 'heliocentric');
});

test('computeHohmannTransferTelemetry computes Earth-Mars/Venus synodic periods and optimal phase angles', () => {
  const auM = 1.495978707e11;
  const sun = { id: 'sun', isStar: true, massKg: 1.98847e30, posM: [0, 0, 0], radiusM: 6.957e8 };
  const marsOptRad = (44.3 * Math.PI) / 180;
  const marsOpt = computeHohmannTransferTelemetry(
    [auM, 0, 0],
    { id: 'mars', isStar: false, posM: [1.524 * auM * Math.cos(marsOptRad), 0, 1.524 * auM * Math.sin(marsOptRad)] },
    sun
  );
  assert.ok(Math.abs(marsOpt.synodicPeriodDays - 780) < 5, `Expected Mars T_syn ~780 d, got ${marsOpt.synodicPeriodDays}`);
  assert.ok(Math.abs(marsOpt.optimalPhaseDeg - 44.3) < 1.0, `Expected Mars optimal phase +44.3°, got ${marsOpt.optimalPhaseDeg}`);
  assert.equal(marsOpt.launchWindowOpen, true);

  const marsOpp = computeHohmannTransferTelemetry(
    [auM, 0, 0],
    { id: 'mars', isStar: false, posM: [-1.524 * auM, 0, 0] },
    sun
  );
  assert.equal(marsOpp.launchWindowOpen, false);

  const venusH = computeHohmannTransferTelemetry(
    [auM, 0, 0],
    { id: 'venus', isStar: false, posM: [0.723 * auM, 0, 0] },
    sun
  );
  assert.ok(Math.abs(venusH.optimalPhaseDeg - (-54.1)) < 1.5, `Expected Venus optimal phase -54.1°, got ${venusH.optimalPhaseDeg}`);
});

test('computeStellarPreviewMetrics and GALAXY_SELECT star formatters stay exact and single-line', () => {
  const sun = { architecture: 'single', radiusGal: 5.0, stars: [{ massSolar: 1.0, luminositySolar: 1.0, spectralCode: 'G2V' }] };
  const sm = computeStellarPreviewMetrics(sun);
  assert.ok(Math.abs(sm.hzCenterAu - 1.0) < 1e-6);
  assert.ok(Math.abs(sm.snowLineAu - 2.7) < 1e-6);
  assert.ok(Math.abs(sm.mainSeqLifetimeGyr - 10.0) < 1e-6);
  assert.equal(sm.isRemnant, false);

  const mDwarf = { architecture: 'single', radiusGal: 2.0, stars: [{ massSolar: 0.25, luminositySolar: 0.01, spectralCode: 'M4V' }] };
  const mm = computeStellarPreviewMetrics(mDwarf);
  assert.ok(Math.abs(mm.snowLineAu - 0.27) < 1e-6);
  assert.ok(Math.abs(mm.mainSeqLifetimeGyr - 250.0) < 1e-6);

  const binary = { architecture: 'binary-p-type', radiusGal: 3.0, stars: [{ massSolar: 1.0, luminositySolar: 1.0, spectralCode: 'G2V' }, { massSolar: 0.8, luminositySolar: 0.44, spectralCode: 'K1V' }] };
  const bm = computeStellarPreviewMetrics(binary);
  assert.ok(Math.abs(bm.hzCenterAu - 1.2) < 1e-6);
  assert.ok(Math.abs(bm.snowLineAu - 3.24) < 1e-6);

  const bm2 = computeStellarPreviewMetrics({
    architecture: 'binary-p-type',
    stars: [{ massSolar: 2.0, luminositySolar: 16.0, spectralCode: 'A4V' }, { massSolar: 0.5, spectralCode: 'M1V' }]
  });
  assert.ok(Math.abs(bm2.totalLumSolar - (16.0 + Math.pow(0.5, 3.5))) < 1e-6);

  const wd = { architecture: 'binary-p-type', radiusGal: 4.0, stars: [{ massSolar: 0.76, luminositySolar: 3e-4, spectralCode: 'DA-WD' }] };
  const wm = computeStellarPreviewMetrics(wd);
  assert.equal(wm.isRemnant, true);
  assert.equal(wm.mainSeqLifetimeGyr, null);

  const archSnow = formatStarArchAndSnowLine(binary, bm);
  const galHz = formatStarGalacticAndHzLine(binary, bm);
  assert.ok(archSnow.length <= 34, `archSnow too long (${archSnow.length}): ${archSnow}`);
  assert.ok(galHz.length <= 34, `galHz too long (${galHz.length}): ${galHz}`);
  assert.equal(archSnow, 'Arch: binary-p · Snow 3.24 AU');
  assert.equal(galHz, 'r_gal 4.9 kpc · HZ ~1.20 AU');
  assert.match(formatStarEvolutionTooltip(sm), /Main-Sequence Lifetime ~10\.0 Gyr/);
  assert.match(formatStarEvolutionTooltip(wm), /Stellar Remnant \(cooling\)/);

  const wdBin = {
    architecture: 'binary-s-type',
    stars: [
      { massSolar: 0.641, luminositySolar: 1.42e-4, spectralCode: 'DA-WD' },
      { massSolar: 1.009, luminositySolar: 1.11, spectralCode: 'G3V' }
    ]
  };
  const trinary = {
    architecture: 'hierarchical-trinary',
    stars: [
      { massSolar: 1.1, luminositySolar: 1.5, spectralCode: 'G4V' },
      { massSolar: 0.78, luminositySolar: 0.35, spectralCode: 'K2V' },
      { massSolar: 0.32, luminositySolar: 0.014, spectralCode: 'M4V' }
    ]
  };
  assert.equal(formatStarSpectralSummary(mDwarf), 'M4V');
  assert.equal(formatStarSpectralSummary(wdBin), 'DA-WD + G3V');
  assert.equal(formatStarSpectralSummary(trinary), 'G4V + K2V + M4V');

  const singleMl = formatStarMassLumLine(mDwarf, mm);
  const binMl = formatStarMassLumLine(wdBin, computeStellarPreviewMetrics(wdBin));
  const triMl = formatStarMassLumLine(trinary, computeStellarPreviewMetrics(trinary));
  assert.equal(singleMl, 'Mass: 0.250 M☉ · Lum: 0.01 L☉');
  assert.ok(binMl.includes('(A+B)') && binMl.length <= 38, `binMl unexpected: ${binMl}`);
  assert.ok(triMl.includes('(A+B+C)') && triMl.length <= 38, `triMl unexpected: ${triMl}`);
  assert.match(formatStarEvolutionTooltip(computeStellarPreviewMetrics(wdBin), wdBin), /A:DA-WD .* B:G3V 1\.11L☉/);
});

test('computeSurfaceLaunchDeltaVMS models Earth, Moon, dense Venus, and low-TWR regimes accurately', () => {
  const earthGo = computeSurfaceLaunchDeltaVMS({
    massKg: 5.972e24,
    radiusM: 6_371_000,
    gravityMS2: 9.81,
    pressurePa: 101_325,
    twr: 2.0,
    probeDeltaVMS: 20_000
  });
  assert.ok(earthGo);
  assert.ok(earthGo.vOrbMS > 7_700 && earthGo.vOrbMS < 7_900, `Expected Earth vOrb ~7.8 km/s, got ${earthGo.vOrbMS}`);
  assert.ok(earthGo.gravityLossMS > 700 && earthGo.gravityLossMS < 1_000, `Expected Earth grav loss ~845 m/s, got ${earthGo.gravityLossMS}`);
  assert.ok(earthGo.atmoLossMS > 300 && earthGo.atmoLossMS < 380, `Expected Earth aero loss ~335 m/s, got ${earthGo.atmoLossMS}`);
  assert.equal(earthGo.twrOk, true);
  assert.equal(earthGo.canReachOrbit, true);

  const earthNoDv = computeSurfaceLaunchDeltaVMS({
    massKg: 5.972e24,
    radiusM: 6_371_000,
    gravityMS2: 9.81,
    pressurePa: 101_325,
    twr: 2.0,
    probeDeltaVMS: 4_000
  });
  assert.equal(earthNoDv.twrOk, true);
  assert.equal(earthNoDv.canReachOrbit, false);

  const moon = computeSurfaceLaunchDeltaVMS({
    massKg: 7.342e22,
    radiusM: 1_737_400,
    gravityMS2: 1.62,
    pressurePa: 0,
    twr: 5.0,
    probeDeltaVMS: 5_000
  });
  assert.equal(moon.atmoLossMS, 0);
  assert.ok(Math.abs(moon.vOrbMS - 1_659) < 25, `Expected Moon vOrb ~1659 m/s, got ${moon.vOrbMS}`);
  assert.equal(moon.canReachOrbit, true);

  const venus = computeSurfaceLaunchDeltaVMS({
    massKg: 4.867e24,
    radiusM: 6_051_800,
    gravityMS2: 8.87,
    pressurePa: 9_200_000_000,
    twr: 2.0,
    probeDeltaVMS: 20_000
  });
  assert.equal(venus.atmoLossMS, 1800);

  const lowTwr = computeSurfaceLaunchDeltaVMS({
    massKg: 5.972e24,
    radiusM: 6_371_000,
    gravityMS2: 9.81,
    pressurePa: 101_325,
    twr: 0.85,
    probeDeltaVMS: 25_000
  });
  assert.equal(lowTwr.twrOk, false);
  assert.equal(lowTwr.canReachOrbit, false);

  assert.equal(computeSurfaceLaunchDeltaVMS({}), null);
});

test('buildProbeTelemetryBundle populates surfaceLaunchBudget only on surface and formats tooltips', () => {
  const earth = {
    id: 'earth',
    isStar: false,
    massKg: 5.972e24,
    radiusM: 6_371_000,
    posM: [1.496e11, 0, 0],
    velMS: [0, 0, 0]
  };
  const sun = { id: 'sol', isStar: true, massKg: 1.989e30, radiusM: 6.96e8, tempK: 5778, posM: [0, 0, 0] };
  const capFn = () => ({ totalMassKg: 10_000, thrustN: 800_000, powerW: 50_000, solarAreaM2: 12, radiatorAreaM2: 18 });

  const spaceBundle = buildProbeTelemetryBundle({
    probeState: { posM: [1.496e11 + 7e6, 0, 0], velMS: [0, 7500, 0], miningActive: false },
    bodies: [sun, earth],
    targetBody: earth,
    capabilitiesForFluxFn: capFn,
    inventoryMassKg: 30_000,
    isSurfacePhase: false
  });
  assert.equal(spaceBundle.surfaceLaunchBudget, null);

  const surfBundle = buildProbeTelemetryBundle({
    probeState: { posM: [...earth.posM], velMS: [0, 0, 0], miningActive: false },
    bodies: [sun, earth],
    targetBody: earth,
    capabilitiesForFluxFn: capFn,
    inventoryMassKg: 30_000,
    isSurfacePhase: true,
    surfaceState: { gravityMS2: 9.81, pressurePa: 101_325, tempK: 288, bodySpec: earth },
    landedBody: earth
  });
  assert.ok(surfBundle.surfaceLaunchBudget);
  assert.ok(surfBundle.surfaceLaunchBudget.totalDeltaVMS > 8_500);

  const goTip = formatSurfaceLaunchTooltip(surfBundle.surfaceLaunchBudget, surfBundle.propulsionBudget);
  assert.match(goTip, /^Ascent Δv: .*v_orb .*grav .*aero .*Go for Orbit\)$/);

  const lowTwrTip = formatSurfaceLaunchTooltip(
    { vOrbMS: 7800, gravityLossMS: 1200, atmoLossMS: 330, totalDeltaVMS: 9330, twrOk: false, canReachOrbit: false },
    { deltaVMS: 20000, twr: 0.8 }
  );
  assert.match(lowTwrTip, /Low TWR \(<1\.05×\)/);

  const lowDvTip = formatSurfaceLaunchTooltip(
    { vOrbMS: 7800, gravityLossMS: 1200, atmoLossMS: 0, totalDeltaVMS: 9000, twrOk: true, canReachOrbit: false },
    { deltaVMS: 4500, twr: 2.5 }
  );
  assert.match(lowDvTip, /Insufficient Δv/);
  assert.doesNotMatch(lowDvTip, /aero /);
  assert.equal(formatSurfaceLaunchTooltip(null), '');
});

test('computeHohmannTransferTelemetry reports exact next launch-window countdown and tooltip text', () => {
  const auM = 1.495978707e11;
  const sun = { id: 'sol', isStar: true, massKg: 1.9885e30, radiusM: 6.96e8, posM: [0, 0, 0] };
  const bodyAtDeg = (id, rAu, deg) => {
    const rad = deg * (Math.PI / 180);
    return { id, isStar: false, posM: [rAu * auM * Math.cos(rad), 0, rAu * auM * Math.sin(rad)] };
  };

  const marsOpen = computeHohmannTransferTelemetry([auM, 0, 0], bodyAtDeg('mars', 1.524, 44), sun);
  assert.equal(marsOpen.launchWindowOpen, true);
  assert.equal(marsOpen.timeToLaunchWindowS, 0);
  assert.match(formatProbeTargetTooltip(marsOpen), /WINDOW OPEN/);

  // Mars at +60° is 16° ahead of +44°; since Earth overtakes Mars (omegaRel < 0), phase shrinks toward +44°.
  const marsSoon = computeHohmannTransferTelemetry([auM, 0, 0], bodyAtDeg('mars', 1.524, 60), sun);
  assert.equal(marsSoon.launchWindowOpen, false);
  assert.ok(marsSoon.timeToLaunchWindowDays > 25 && marsSoon.timeToLaunchWindowDays < 45, `Expected ~35 d wait, got ${marsSoon.timeToLaunchWindowDays}`);
  assert.match(formatProbeTargetTooltip(marsSoon), /Next window \d/);
  assert.doesNotMatch(formatProbeTargetTooltip(marsSoon), /WINDOW OPEN/);

  // Mars at +24° just passed +44° — nearly a full synodic cycle away (~735 d).
  const marsMissed = computeHohmannTransferTelemetry([auM, 0, 0], bodyAtDeg('mars', 1.524, 24), sun);
  assert.equal(marsMissed.launchWindowOpen, false);
  assert.ok(marsMissed.timeToLaunchWindowDays > 650, `Expected >650 d wait, got ${marsMissed.timeToLaunchWindowDays}`);

  // Venus at -70° is 16° behind -54°; since inner Venus orbits faster (omegaRel > 0), phase grows toward -54°.
  const venusSoon = computeHohmannTransferTelemetry([auM, 0, 0], bodyAtDeg('venus', 0.723, -70), sun);
  assert.equal(venusSoon.launchWindowOpen, false);
  assert.ok(venusSoon.timeToLaunchWindowDays > 18 && venusSoon.timeToLaunchWindowDays < 36, `Expected ~26 d wait, got ${venusSoon.timeToLaunchWindowDays}`);
});

test('filterSystemBodies filters all, hz, solid, and sorts rich descending by rate multiplier', () => {
  const bodies = [
    { id: 'star', isStar: true, elementalProfile: { orbitalRateMultiplier: 2.0 } },
    { id: 'hz-solid', isStar: false, solid: true, hz: 'cons', elementalProfile: { orbitalRateMultiplier: 0.8 } },
    { id: 'hz-opt', isStar: false, solid: false, hz: 'opt', elementalProfile: { orbitalRateMultiplier: 1.3 } },
    { id: 'gas', isStar: false, solid: false, hz: null, elementalProfile: { orbitalRateMultiplier: 1.45 } },
    { id: 'metal', isStar: false, solid: true, hz: null, elementalProfile: { orbitalRateMultiplier: 2.4 } }
  ];
  const opts = {
    hz: { totalLumSolar: 1 },
    isSolidFn: (b) => Boolean(b.solid),
    classifyHzFn: (b) => ({ inConservativeHz: b.hz === 'cons', inOptimisticHz: b.hz === 'opt' })
  };

  assert.deepEqual(filterSystemBodies(bodies, 'all', opts).map((b) => b.id), ['star', 'hz-solid', 'hz-opt', 'gas', 'metal']);
  assert.deepEqual(filterSystemBodies(bodies, 'hz', opts).map((b) => b.id), ['hz-solid', 'hz-opt']);
  assert.deepEqual(filterSystemBodies(bodies, 'solid', opts).map((b) => b.id), ['hz-solid', 'metal']);
  assert.deepEqual(filterSystemBodies(bodies, 'rich', opts).map((b) => b.id), ['metal', 'gas', 'hz-opt']);
  // Fallback when no non-star reaches 1.15x returns sorted top non-stars
  const lowRich = [
    { id: 's', isStar: true, elementalProfile: { orbitalRateMultiplier: 3.0 } },
    { id: 'a', isStar: false, elementalProfile: { orbitalRateMultiplier: 0.6 } },
    { id: 'b', isStar: false, elementalProfile: { orbitalRateMultiplier: 1.0 } }
  ];
  assert.deepEqual(filterSystemBodies(lowRich, 'rich', opts).map((b) => b.id), ['b', 'a']);
});

test('computeBodyDynamicalMetrics computes Peale-Cassen-Reynolds tidal heating and tooltip suffix', () => {
  const jupiter = { id: 'jup', index: 1, isStar: false, massKg: 1.898e27, radiusM: 7.1492e7, posM: [0, 0, 0] };
  const io = { id: 'io', index: 2, parent: 1, isStar: false, massKg: 8.9319e22, radiusM: 1.8216e6, posM: [4.217e8, 0, 0], eccentricity: 0.0041 };
  const ioDyn = computeBodyDynamicalMetrics(io, [{ id: 'sol', index: 0, isStar: true, massKg: 1.9885e30 }, jupiter, io]);
  assert.ok(ioDyn.tidalHeatingW > 1e12, `Expected Io-like tidal power >1 TW, got ${ioDyn.tidalHeatingW}`);
  assert.ok(ioDyn.tidalFluxWM2 > 0.15, `Expected Io-like tidal flux >0.15 W/m², got ${ioDyn.tidalFluxWM2}`);
  assert.match(formatBodyDynamicsLine(ioDyn).title, /Tidal .*TW.*W\/m²/);

  const sun = { id: 'sol', index: 0, isStar: true, massKg: 1.9885e30, radiusM: 6.96e8, posM: [0, 0, 0] };
  const earth = { id: 'earth', index: 1, isStar: false, massKg: 5.972e24, radiusM: 6.371e6, aAu: 1.0, eccentricity: 0.0167, posM: [1.496e11, 0, 0] };
  const earthDyn = computeBodyDynamicalMetrics(earth, [sun, earth]);
  assert.ok(earthDyn.loveNumberK2 > 0.25, `Expected Earth elastic k2 > 0.25, got ${earthDyn.loveNumberK2}`);
  assert.ok(earthDyn.tidalFluxWM2 < 0.001, `Expected negligible Earth solar tidal flux, got ${earthDyn.tidalFluxWM2}`);
  assert.doesNotMatch(formatBodyDynamicsLine(earthDyn).title, /Tidal /);

  const mDwarf = { id: 'md', index: 0, isStar: true, massKg: 0.27 * 1.9885e30, radiusM: 2e8, posM: [0, 0, 0] };
  const asteroid = { id: 'ast', index: 1, parent: 0, isStar: false, massKg: 2.4e18, radiusM: 45_000, aAu: 0.25, planetClass: 'iron-asteroid' };
  const astDyn = computeBodyDynamicalMetrics(asteroid, [mDwarf, asteroid]);
  assert.ok(astDyn.loveNumberK2 < 0.001, `Expected strength-dominated asteroid k2 < 0.001, got ${astDyn.loveNumberK2}`);
  assert.equal(astDyn.tidallyLocked, false, '45 km asteroid at 0.25 AU should stay a free rotator');
  assert.ok(astDyn.tidalFluxWM2 < 0.001);
});

test('createAudioSynth handles proportional numeric and boolean setThrustRumble safely in Node', () => {
  const synth = createAudioSynth();
  assert.doesNotThrow(() => {
    synth.setThrustRumble(0.8, { nuclear: true });
    synth.setThrustRumble(0.25, { nuclear: false });
    synth.setThrustRumble(true);
    synth.setThrustRumble(false);
    synth.setMuted(true);
    synth.setThrustRumble(1.0, { nuclear: true });
  });
});

test('formatWorkshopSurfaceAscentSummary reports Go, Δv shortfall, Low TWR, and null cleanly', () => {
  assert.equal(formatWorkshopSurfaceAscentSummary(null), null);

  const go = formatWorkshopSurfaceAscentSummary(
    { vOrbMS: 1650, gravityLossMS: 200, atmoLossMS: 0, totalDeltaVMS: 1850, twrOk: true, canReachOrbit: true },
    { deltaVMS: 5400, twr: 14.5 },
    'Titania'
  );
  assert.equal(go.color, '#4ade80');
  assert.match(go.text, /^Ascent: Δv 1\.85 km\/s · TWR 14\.5× \(Go\)$/);
  assert.match(go.title, /^Titania: Ascent Δv:/);

  const needDv = formatWorkshopSurfaceAscentSummary(
    { vOrbMS: 7800, gravityLossMS: 1200, atmoLossMS: 330, totalDeltaVMS: 9330, twrOk: true, canReachOrbit: false },
    { deltaVMS: 4330, twr: 2.1 },
    'Terra'
  );
  assert.equal(needDv.color, '#fbbf24');
  assert.match(needDv.text, /^Ascent: Need \+5\.00 km\/s Δv · TWR 2\.1×$/);

  const lowTwr = formatWorkshopSurfaceAscentSummary(
    { vOrbMS: 7800, gravityLossMS: 1800, atmoLossMS: 330, totalDeltaVMS: 9930, twrOk: false, canReachOrbit: false },
    { deltaVMS: 15000, twr: 0.8 },
    'Super-Earth'
  );
  assert.equal(lowTwr.color, '#ff7b88');
  assert.match(lowTwr.text, /^Ascent: Low TWR · TWR 0\.8× \(<1\.05×\)$/);
});

test('formatAtmosphereEntryBrief and formatPreLandingEntryTooltip cover vacuum, dense atmosphere, and Δv status', () => {
  const star = { id: 'sol', isStar: true, surfacePressurePa: 1e6 };
  assert.equal(formatAtmosphereEntryBrief(star), '');
  assert.equal(formatPreLandingEntryTooltip(star), '');

  const asteroid = { id: 'ast', isStar: false, planetClass: 'metallic-asteroid', massKg: 2.4e18, radiusM: 45_000, surfacePressurePa: 0, tempK: 175 };
  assert.equal(formatAtmosphereEntryBrief(asteroid), '');
  const astTip = formatPreLandingEntryTooltip(asteroid, { probePropulsionBudget: { deltaVMS: 2_500, twr: 40 } });
  assert.match(astTip, /Entry: Vacuum Retro-Burn/);
  assert.match(astTip, /g 0\.08 m\/s²/);
  assert.match(astTip, /Return Δv/);
  assert.match(astTip, /\(Go\)$/);

  const terra = { id: 'terra', isStar: false, planetClass: 'earth-like', massKg: 5.972e24, radiusKm: 6371, surfacePressurePa: 101_325, tempK: 288 };
  const brief = formatAtmosphereEntryBrief(terra);
  assert.match(brief, /^H 8\.4 km · ρ 1\.2 kg\/m³ · Dense Aerocapture$/);

  const terraLowDv = formatPreLandingEntryTooltip(terra, { probePropulsionBudget: { deltaVMS: 4_000, twr: 2.1 } });
  assert.match(terraLowDv, /Entry: Dense Aerocapture/);
  assert.match(terraLowDv, /q_peak /);
  assert.match(terraLowDv, /Wind /);
  assert.match(terraLowDv, /\(Insufficient Δv\)$/);

  const terraLowTwr = formatPreLandingEntryTooltip(terra, { probePropulsionBudget: { deltaVMS: 18_000, twr: 0.7 } });
  assert.match(terraLowTwr, /\(Low TWR\)$/);
});
