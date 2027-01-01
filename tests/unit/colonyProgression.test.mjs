import test from 'node:test';
import assert from 'node:assert/strict';
import { computeColonyProgression, formatPowerW } from '../../src/core/colonyProgression.js';
import {
  buildColonySnapshot,
  buildDebugStateSnapshot,
  buildProbeStandOffPosM,
  buildTrueScaleOrbitRingVerts
} from '../../src/core/sessionHelpers.js';
import { computeInteriorSummary } from '../../src/sim/planetInspectionSim.js';
import { formatColonyMetricsLines, formatSphStatusLine, formatTectonicsSummaryLine } from '../../src/ui/hudFormatters.js';

test('formatPowerW renders SI prefixes cleanly from W to PW', () => {
  assert.equal(formatPowerW(420), '420 W');
  assert.equal(formatPowerW(12_500), '12.5 kW');
  assert.equal(formatPowerW(2_500_000), '2.50 MW');
  assert.equal(formatPowerW(3.4e9), '3.40 GW');
  assert.equal(formatPowerW(1.2e12), '1.20 TW');
  assert.equal(formatPowerW(5e15), '5.00 PW');
  assert.equal(formatPowerW(-100), '0 W');
  assert.equal(formatPowerW(Number.NaN), '0 W');
  assert.equal(formatPowerW(Infinity), '0 W');
});

test('computeColonyProgression matches Sagan-Kardashev formula and scales monotonically', () => {
  const k0 = computeColonyProgression({ probePowerW: 1e6 });
  assert.equal(k0.kardashevIndex, 0.0);
  const k1 = computeColonyProgression({ probePowerW: 1e16 });
  assert.equal(k1.kardashevIndex, 1.0);

  const low = computeColonyProgression({ probePowerW: 50_000 });
  const high = computeColonyProgression({
    probePowerW: 150_000,
    childProbeCount: 3,
    structureCount: 2,
    claimedSystemCount: 2
  });
  assert.ok(high.totalPowerW > low.totalPowerW);
  assert.ok(high.kardashevIndex >= low.kardashevIndex);
});

test('computeColonyProgression advances through all 5 Von Neumann tiers', () => {
  assert.equal(computeColonyProgression({ probePowerW: 50_000 }).tierLabel, 'Seed Probe');
  assert.equal(computeColonyProgression({ harvestedKg: 6000 }).tierLabel, 'Orbital Harvester');
  assert.equal(computeColonyProgression({ structureCount: 2 }).tierLabel, 'Planetary Outpost Network');
  assert.equal(computeColonyProgression({ childProbeCount: 2 }).tierLabel, 'Self-Replicating Swarm');
  assert.equal(computeColonyProgression({ claimedSystemCount: 3 }).tierLabel, 'Interstellar Wavefront');
  const survey = computeColonyProgression({ exploredCount: 7, landedCount: 3 });
  assert.equal(survey.exploredCount, 7);
  assert.equal(survey.landedCount, 3);
});

test('buildColonySnapshot aggregates Set/Array survey counts and Math.max harvest/assay totals', () => {
  const snap = buildColonySnapshot({
    probePowerW: 80_000,
    childProbes: [{ id: 'c1' }, { id: 'c2' }],
    netSnap: { structures: { s1: {} }, claims: { sys1: {}, sys2: {} }, activePeerCount: 3, assays: { a1: {}, a2: {}, a3: {} } },
    peakHarvestedKg: 5_000,
    inventoryMassKg: 12_500,
    discoveredAssays: [{ id: 'a1' }],
    exploredBodyKeys: new Set(['s:1', 's:2', 's:3']),
    landedBodyKeys: ['s:1']
  });
  assert.equal(snap.childProbeCount, 2);
  assert.equal(snap.structureCount, 1);
  assert.equal(snap.claimedSystemCount, 2);
  assert.equal(snap.assayCount, 3);
  assert.equal(snap.exploredCount, 3);
  assert.equal(snap.landedCount, 1);
  assert.equal(snap.tierLabel, 'Self-Replicating Swarm');
});

test('buildDebugStateSnapshot preserves schema, clamps transferProgress, exposes surfaceLaunchBudget, and avoids mutating inputs', () => {
  const posM = [1, 2, 3];
  const velMS = [4, 5, 6];
  const assays = [{ id: 'a1' }];
  const launchBudget = { vOrbMS: 7800, gravityLossMS: 900, atmoLossMS: 330, totalDeltaVMS: 9030, twrOk: true, canReachOrbit: true };
  const snap = buildDebugStateSnapshot({
    smState: { phase: 'PLANET_SURFACE', selectedBodyId: 'b1' },
    cosmologyState: { ageGyr: 16 },
    systemSummary: { systemId: 'sys-1' },
    activeGalaxyId: 'gal-0',
    coolingProgress: 1,
    probeState: { posM, velMS, autopilotApproach: true, transferPlan: { elapsedS: 25, durationS: 10 } },
    telemetry: {
      capabilities: { powerW: 50_000 },
      localSolarFluxWM2: 1200,
      surfaceLaunchBudget: launchBudget
    },
    bodies: [{ id: 'b1', name: 'Terra', planetClass: 'terrestrial', isStar: false, radiusM: 6_371_000, surfacePressurePa: 101_325.4, tempK: 288.6 }],
    netSnap: { structures: {}, claims: {}, assays: {}, activePeerCount: 1 },
    childProbes: [{ id: 'c1' }],
    peakHarvestedKg: 2000,
    inventoryMassKg: 1000,
    discoveredAssays: assays,
    exploredBodyKeys: new Set(['sys-1:b1']),
    landedBodyKeys: new Set(['sys-1:b1'])
  });
  assert.equal(snap.probe.transferProgress, 1);
  assert.equal(snap.surfaceLaunchBudget, launchBudget);
  assert.deepEqual(snap.bodiesSummary, [{ id: 'b1', name: 'Terra', planetClass: 'terrestrial', isStar: false, radiusKm: 6371, surfacePressurePa: 101325, tempK: 289 }]);
  assert.equal(snap.colony.childProbeCount, 1);
  assert.equal(snap.colony.landedCount, 1);
  snap.probe.posM[0] = 999;
  snap.probe.velMS[0] = 999;
  snap.discoveredAssays.push({ id: 'a2' });
  assert.equal(posM[0], 1);
  assert.equal(velMS[0], 4);
  assert.equal(assays.length, 1);
});

test('formatSphStatusLine stays single-line with full tooltip across ready, computing, and Super-Earth values', () => {
  const ready = formatSphStatusLine({ status: 'ready', interior: { surfaceGravityMS2: 21.4, escapeVelKmS: 19.8 } });
  assert.equal(ready.text, 'SPH Ready · g 21.4 m/s² · v_e 19.8 km/s');
  assert.ok(ready.text.length <= 39, `Expected <=39 chars, got ${ready.text.length}`);
  assert.match(ready.title, /3D SPH Geology Ready/);

  const sim = formatSphStatusLine({ status: 'computing', interior: { surfaceGravityMS2: 2.2, escapeVelKmS: 3.2 } });
  assert.equal(sim.text, 'SPH Sim... · g 2.2 m/s² · v_e 3.2 km/s');
  assert.ok(sim.text.length <= 39);

  const analytic = formatSphStatusLine({ status: 'analytic-only', interior: { surfaceGravityMS2: 9.8, escapeVelKmS: 11.2 } });
  assert.equal(analytic.text, 'Interior · g 9.8 m/s² · v_e 11.2 km/s');
  assert.ok(analytic.text.length <= 39);

  const microG = formatSphStatusLine({
    status: 'ready',
    interior: { surfaceGravityMS2: 0.08, escapeVelKmS: 0.085, meanDensityKgM3: 6290, momentOfInertiaFactor: 0.342, coreTempK: 300 }
  });
  assert.equal(microG.text, 'SPH Ready · g 0.08 m/s² · v_e 85 m/s');
  assert.ok(microG.text.length <= 39);
  assert.match(microG.title, /ρ=6\.29 g\/cm³/);
  assert.match(microG.title, /I\/MR²=0\.342/);
  assert.match(microG.title, /T_c=300 K/);
});

test('computeInteriorSummary yields physically bounded hydrostatic I/MR² moment-of-inertia factor', () => {
  const earth = computeInteriorSummary({
    radiusM: 6.371e6,
    massKg: 5.972e24,
    coalescedComposition: { feFrac: 0.32, silicateFrac: 0.65, h2oIceFrac: 0.03 }
  });
  const homAst = computeInteriorSummary({
    radiusM: 45_000,
    massKg: 2.4e18,
    planetClass: 'rocky-asteroid',
    coalescedComposition: { feFrac: 0.05, silicateFrac: 0.85, h2oIceFrac: 0.10 }
  });
  const jupiter = computeInteriorSummary({
    radiusM: 7.149e7,
    massKg: 1.898e27,
    planetClass: 'gas-giant',
    coalescedComposition: { feFrac: 0.05, silicateFrac: 0.05, gasEnvelopeFrac: 0.90 }
  });
  assert.ok(earth.momentOfInertiaFactor >= 0.18 && earth.momentOfInertiaFactor <= 0.40);
  assert.ok(earth.momentOfInertiaFactor < 0.37, `Expected differentiated Earth two-layer I/MR² < 0.37, got ${earth.momentOfInertiaFactor}`);
  assert.ok(homAst.momentOfInertiaFactor > earth.momentOfInertiaFactor, `Expected homogeneous asteroid (${homAst.momentOfInertiaFactor}) > Earth (${earth.momentOfInertiaFactor})`);
  assert.ok(jupiter.momentOfInertiaFactor < 0.33, `Expected gas giant I/MR² < 0.33, got ${jupiter.momentOfInertiaFactor}`);
});

test('formatTectonicsSummaryLine strips redundant Tectonics suffix and handles singular counts', () => {
  const tidal = formatTectonicsSummaryLine({ tectonicRegime: 'Tidal Magmatic Tectonics', plateCountEst: 20, activeVolcanoCount: 1 });
  assert.equal(tidal.text, 'Tidal Magmatic · 20 plates · 🔥 1');
  assert.ok(tidal.text.length <= 39);
  assert.equal(tidal.title, 'Tidal Magmatic Tectonics · 20 plates · 1 active volcano');

  const single = formatTectonicsSummaryLine({ tectonicRegime: 'Mobile-Lid Plate Tectonics', plateCountEst: 1, activeVolcanoCount: 3 });
  assert.equal(single.text, 'Mobile-Lid Plate · 1 plate · 🔥 3');
  assert.equal(single.title, 'Mobile-Lid Plate Tectonics · 1 plate · 3 active volcanoes');

  const rubble = formatTectonicsSummaryLine({ tectonicRegime: 'Fractured Rubble-Pile Crust', plateCountEst: 1, activeVolcanoCount: 0 });
  assert.equal(rubble.text, 'Rubble-Pile Crust · 1 plate · 🔥 0');
  assert.ok(rubble.text.length <= 39);
  assert.equal(rubble.title, 'Fractured Rubble-Pile Crust · 1 plate · 0 active volcanoes');
});

test('formatColonyMetricsLines fits high counts cleanly into two compact lines', () => {
  const lines = formatColonyMetricsLines({
    claimedSystemCount: 12,
    structureCount: 95,
    childProbeCount: 14,
    exploredCount: 42,
    landedCount: 11,
    assayCount: 49
  });
  assert.equal(lines.assetsLine, 'Claims 12 · Beacons 95 · Fleet 14');
  assert.equal(lines.worldsLine, 'Surveyed 42 · Landed 11 · Assays 49');
  assert.ok(lines.assetsLine.length <= 39);
  assert.ok(lines.worldsLine.length <= 39);
});

test('buildTrueScaleOrbitRingVerts rejects non-positive/non-finite radii and handles centers cleanly', () => {
  assert.deepEqual(buildTrueScaleOrbitRingVerts(0), []);
  assert.deepEqual(buildTrueScaleOrbitRingVerts(-5), []);
  assert.deepEqual(buildTrueScaleOrbitRingVerts(Number.NaN), []);
  assert.deepEqual(buildTrueScaleOrbitRingVerts(Infinity), []);

  const verts = buildTrueScaleOrbitRingVerts(2.5, [1, 0.5, 0, 1], 16, [1, Number.NaN, -2]);
  assert.equal(verts.length, 16 * 14);
  assert.ok(verts.every((v) => Number.isFinite(v)));
});

test('buildProbeStandOffPosM produces finite stand-off >= 20 Mm when radiusM is missing or NaN', () => {
  const pMissing = buildProbeStandOffPosM({ posM: [1e11, 0, 0] });
  const pNaN = buildProbeStandOffPosM({ posM: [0, 0, 0], radiusM: Number.NaN });
  assert.ok(pMissing.every((v) => Number.isFinite(v)));
  assert.ok(pNaN.every((v) => Number.isFinite(v)));
  assert.ok(Math.hypot(pMissing[0] - 1e11, pMissing[1], pMissing[2]) >= 2.0e7);
  assert.ok(Math.hypot(pNaN[0], pNaN[1], pNaN[2]) >= 2.0e7);
});
