import test from 'node:test';
import assert from 'node:assert/strict';
import { computeColonyProgression, formatPowerW } from '../../src/core/colonyProgression.js';
import { buildColonySnapshot } from '../../src/core/sessionHelpers.js';

test('formatPowerW renders SI prefixes cleanly from W to PW', () => {
  assert.equal(formatPowerW(420), '420 W');
  assert.equal(formatPowerW(12_500), '12.5 kW');
  assert.equal(formatPowerW(2_500_000), '2.50 MW');
  assert.equal(formatPowerW(3.4e9), '3.40 GW');
  assert.equal(formatPowerW(1.2e12), '1.20 TW');
  assert.equal(formatPowerW(5e15), '5.00 PW');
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
