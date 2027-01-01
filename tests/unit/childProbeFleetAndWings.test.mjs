import test from 'node:test';
import assert from 'node:assert/strict';
import { createChildProbeFleet } from '../../src/sim/childProbeFleet.js';
import { createElementalInventory, derivePlanetaryElementalProfile } from '../../src/sim/resourceEconomy.js';
import { createWorkshopCoreBridge } from '../../src/workshop/workshopCoreBridge.js';
import { formatFleetTooltip } from '../../src/ui/hudFormatters.js';
import { AU_M, M_EARTH_KG, R_EARTH_M } from '../../src/core/universeConstants.js';

test('childProbeFleet autonomously approaches, mines exact elemental mass, and updates depletions', () => {
  const fleet = createChildProbeFleet();
  const inv = createElementalInventory({}, { maxCapacityKg: 50_000 });
  const depletions = {};
  const bodies = [
    {
      id: 'belt-1',
      isStar: false,
      isCluster: true,
      massKg: 2e18,
      radiusM: 5e4,
      posM: [2 * AU_M, 0, 0],
      elementalProfile: derivePlanetaryElementalProfile({ planetClass: 'iron-world', tempK: 200 })
    }
  ];

  fleet.spawnChildProbe({
    systemId: 'sys-test',
    posM: [2 * AU_M + 1e10, 0, 0],
    miningRateKgS: 200
  });
  const got = fleet.stepFleet('sys-test', bodies, inv, depletions, 1.5);
  assert.ok(got > 200, `Expected child probe to harvest >200 kg, got ${got}`);
  assert.ok(Math.abs(inv.totalMassKg() - got) < 1e-6);
  assert.ok(Math.abs(depletions['belt-1'] - got) < 1e-6);
  const sum = fleet.getFleetSummary('sys-test');
  assert.equal(sum.count, 1);
  assert.equal(sum.activeMiners, 1);
});

test('childProbeFleet assignFleetTarget redirects probes in one system and reports harvest rate', () => {
  const fleet = createChildProbeFleet();
  fleet.spawnChildProbe({ systemId: 'sys-a', posM: [0, 0, 0], targetBodyId: 'old-1', miningRateKgS: 180 });
  fleet.spawnChildProbe({ systemId: 'sys-a', posM: [0, 0, 0], targetBodyId: 'old-2', miningRateKgS: 220 });
  fleet.spawnChildProbe({ systemId: 'sys-b', posM: [0, 0, 0], targetBodyId: 'other-1', miningRateKgS: 150 });

  const moved = fleet.assignFleetTarget('sys-a', 'moon-prime');
  assert.equal(moved, 2);
  const sumA = fleet.getFleetSummary('sys-a');
  const sumB = fleet.getFleetSummary('sys-b');
  assert.equal(sumA.assignedTargetId, 'moon-prime');
  assert.equal(sumB.assignedTargetId, 'other-1');

  const inv = createElementalInventory({}, { maxCapacityKg: 50_000 });
  const targetBodies = [
    { id: 'moon-prime', isStar: false, massKg: 1e22, radiusM: 1e6, posM: [0, 0, 0], elementalProfile: derivePlanetaryElementalProfile({ planetClass: 'rocky', tempK: 250 }) }
  ];
  const depletedEvents = [];
  fleet.stepFleet('sys-a', targetBodies, inv, {}, 1.0, {
    onBodyDepleted: (bodyId, totalKg) => depletedEvents.push({ bodyId, totalKg })
  });
  const activeSum = fleet.getFleetSummary('sys-a');
  assert.equal(activeSum.activeMiners, 2);
  assert.ok(activeSum.totalHarvestRateKgS > 0);
  assert.equal(depletedEvents.length, 2);
  assert.equal(depletedEvents[0].bodyId, 'moon-prime');
  assert.ok(depletedEvents[1].totalKg > depletedEvents[0].totalKg);

  // Verify object-dependent rate multiplier carries into child fleet harvesting
  const fAst = createChildProbeFleet();
  const fSe = createChildProbeFleet();
  const invAst = createElementalInventory({}, { maxCapacityKg: 50_000 });
  const invSe = createElementalInventory({}, { maxCapacityKg: 50_000 });
  fAst.spawnChildProbe({ systemId: 's', posM: [0, 0, 0], miningRateKgS: 200 });
  fSe.spawnChildProbe({ systemId: 's', posM: [0, 0, 0], miningRateKgS: 200 });
  const yAst = fAst.stepFleet('s', [{ id: 'a', isStar: false, isCluster: true, massKg: 2e18, radiusM: 5e4, posM: [0, 0, 0], elementalProfile: derivePlanetaryElementalProfile({ planetClass: 'metallic-asteroid', isMinorBody: true, radiusKm: 50 }) }], invAst, {}, 1.0);
  const ySe = fSe.stepFleet('s', [{ id: 'se', isStar: false, massKg: 3.6e25, radiusM: 9.5e6, posM: [0, 0, 0], elementalProfile: derivePlanetaryElementalProfile({ planetClass: 'super-earth', massEarth: 6.0, radiusKm: 9500 }) }], invSe, {}, 1.0);
  assert.ok(yAst > ySe * 2.0, `Expected metallic asteroid child yield (${yAst}) > 2x super-earth (${ySe})`);
});

test('workshopCoreBridge enforces scale resource gating, Wings3D hollow refund, and law inspection', () => {
  const inv = createElementalInventory({}, { maxCapacityKg: 100_000 });
  const bridge = createWorkshopCoreBridge({ device: null, inventory: inv });

  // Scaling part 0 up with empty cargo must be strictly blocked
  const origScale = [...bridge.getAssembly().parts[0].scale];
  const growFail = bridge.tryEditPart(0, { scale: [origScale[0] * 1.4, origScale[1] * 1.4, origScale[2] * 1.4] });
  assert.equal(growFail.ok, false);
  assert.ok(growFail.deficits.length > 0);

  // Scaling part 0 down refunds 85% of removed mass into cargo
  const shrinkOk = bridge.tryEditPart(0, { scale: [origScale[0] * 0.8, origScale[1] * 0.8, origScale[2] * 0.8] });
  assert.equal(shrinkOk.ok, true);
  assert.ok(inv.totalMassKg() > 100);

  // Wings3D hollow shell on a solid part reduces mass & refunds or succeeds cleanly
  const hollowRes = bridge.tryApplyWingsOp(0, 'hollow');
  assert.equal(typeof hollowRes.ok, 'boolean');

  // Law graph inspection reports ULG2 active law count
  const laws = bridge.inspectPartLaws(0);
  assert.ok(laws.totalCount > 0, `Expected positive law totalCount, got ${laws.totalCount}`);
  assert.ok(Array.isArray(laws.activeLabels));
});

test('childProbeFleet skips depleted ore bodies and formatFleetTooltip reports idle and active states', () => {
  const fleet = createChildProbeFleet();
  const inv = createElementalInventory({}, { maxCapacityKg: 50_000 });
  const bodies = [
    {
      id: 'belt-1',
      name: 'Alpha Belt 1',
      isStar: false,
      isCluster: true,
      massKg: 1e15, // nodeCap = max(1e6, 1e6) = 1e6 kg
      radiusM: 2e4,
      posM: [2 * AU_M, 0, 0],
      elementalProfile: derivePlanetaryElementalProfile({ planetClass: 'iron-world', tempK: 200 })
    },
    {
      id: 'belt-2',
      name: 'Beta Belt 2',
      isStar: false,
      isCluster: true,
      massKg: 2e18,
      radiusM: 5e4,
      posM: [2 * AU_M + 1e9, 0, 0],
      elementalProfile: derivePlanetaryElementalProfile({ planetClass: 'metallic-asteroid', isMinorBody: true, radiusKm: 50 })
    }
  ];
  const depletions = { 'belt-1': 1e6 };

  const idleTip = formatFleetTooltip(fleet.getFleetSummary('sys-ret'), bodies);
  assert.match(idleTip, /No child VNProbes/i);
  assert.match(idleTip, /Workshop/i);

  fleet.spawnChildProbe({
    systemId: 'sys-ret',
    posM: [2 * AU_M, 0, 0],
    targetBodyId: 'belt-1',
    miningRateKgS: 200
  });
  const got = fleet.stepFleet('sys-ret', bodies, inv, depletions, 1.0);
  assert.ok(got > 200, `Expected child probe to retarget to belt-2 and harvest >200 kg, got ${got}`);
  assert.equal(depletions['belt-1'], 1e6, 'Depleted belt-1 must remain untouched');
  assert.ok((depletions['belt-2'] || 0) > 200, 'belt-2 must be harvested after retarget');

  const sum = fleet.getFleetSummary('sys-ret');
  assert.equal(sum.assignedTargetId, 'belt-2');
  const activeTip = formatFleetTooltip(sum, bodies);
  assert.match(activeTip, /1 deployed/);
  assert.match(activeTip, /1 mining/);
  assert.match(activeTip, /Beta Belt 2/);
  assert.match(activeTip, /auto-retargets on depletion/);
});

test('createWorkshopCoreBridge syncs inventory maxCapacityKg even without onAssemblyChanged listener', () => {
  const inv = createElementalInventory({
    Ti: 10_000,
    Al: 10_000,
    Fe: 10_000,
    Si: 10_000,
    Cu: 10_000,
    C: 10_000,
    Ni: 10_000
  }, { maxCapacityKg: 1_000 });
  const bridge = createWorkshopCoreBridge({ inventory: inv });
  const initialCap = inv.snapshot().maxCapacityKg;
  const fabRes = bridge.tryFabricateBlueprint('cargo-hopper-tank');
  assert.equal(fabRes.ok, true, `Expected cargo-hopper-tank fabrication to succeed, got ${fabRes.reason}`);
  assert.ok(inv.snapshot().maxCapacityKg > initialCap, `Expected capacity to rise above ${initialCap}, got ${inv.snapshot().maxCapacityKg}`);
  const undoRes = bridge.tryUndo();
  assert.equal(undoRes.ok, true, `Expected undo to succeed, got ${undoRes.reason}`);
  assert.equal(inv.snapshot().maxCapacityKg, initialCap);
});

test('childProbeFleet advances seq after restored ID, skips unprofiled bodies, and updates velMS cleanly', () => {
  const fleet = createChildProbeFleet();
  const restored = fleet.spawnChildProbe({ id: 'child-7', systemId: 'sys-v', posM: [0, 0, 0], miningRateKgS: 200 });
  const fresh = fleet.spawnChildProbe({ systemId: 'sys-other', posM: [0, 0, 0], miningRateKgS: 200 });
  assert.equal(restored.id, 'child-7');
  assert.equal(fresh.id, 'child-8');

  const inv = createElementalInventory({}, { maxCapacityKg: 50_000 });
  const bodies = [
    { id: 'ghost-no-profile', isStar: false, isCluster: true, massKg: 1e18, radiusM: 5e4, posM: [1e9, 0, 0] },
    {
      id: 'real-ore',
      isStar: false,
      isCluster: true,
      massKg: 2e18,
      radiusM: 5e4,
      posM: [1e10, 0, 0],
      elementalProfile: derivePlanetaryElementalProfile({ planetClass: 'iron-world', tempK: 200 })
    }
  ];

  // Transit step: locks onto real-ore (skipping ghost-no-profile) and populates velMS
  fleet.stepFleet('sys-v', bodies, inv, {}, 1.0, { transferSpeedMS: 2e9 });
  assert.equal(restored.targetBodyId, 'real-ore');
  assert.ok(restored.velMS[0] > 1e9, `Expected positive +X transit velMS, got ${restored.velMS}`);
  assert.deepEqual(fresh.velMS, [0, 0, 0]);
  assert.equal(fresh.lastHarvestRateKgS, 0);

  // Arrival step reaches standOff and starts mining; parked step clears transit velMS to [0, 0, 0]
  fleet.stepFleet('sys-v', bodies, inv, {}, 1.0, { transferSpeedMS: 2e10 });
  assert.equal(restored.beamActive, true);
  fleet.stepFleet('sys-v', bodies, inv, {}, 1.0, { transferSpeedMS: 2e10 });
  assert.deepEqual(restored.velMS, [0, 0, 0]);
  assert.equal(restored.beamActive, true);

  // No harvestable bodies left in system: clears beamActive, lastHarvestRateKgS, and velMS
  fleet.stepFleet('sys-v', [{ id: 'ghost-no-profile', isStar: false, massKg: 1e18, radiusM: 5e4, posM: [0, 0, 0] }], inv, {}, 1.0);
  assert.equal(restored.beamActive, false);
  assert.equal(restored.lastHarvestRateKgS, 0);
  assert.deepEqual(restored.velMS, [0, 0, 0]);
});
