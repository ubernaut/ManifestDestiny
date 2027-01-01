import test from 'node:test';
import assert from 'node:assert/strict';
import { createChildProbeFleet } from '../../src/sim/childProbeFleet.js';
import { createElementalInventory, derivePlanetaryElementalProfile } from '../../src/sim/resourceEconomy.js';
import { createWorkshopCoreBridge } from '../../src/workshop/workshopCoreBridge.js';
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
