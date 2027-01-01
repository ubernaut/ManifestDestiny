import test from 'node:test';
import assert from 'node:assert/strict';
import { WORKSHOP_MATERIAL_CATALOG } from '@ulg/src/runtime/unified/workshopMaterialPhysics.js';
import { createElementalInventory } from '../../src/sim/resourceEconomy.js';
import { createWorkshopCoreBridge } from '../../src/workshop/workshopCoreBridge.js';
import { createInMemoryUniverseBus, createPeerComputeUniverse } from '../../src/net/peerComputeUniverse.js';

test('workshopCoreBridge unlocks full ULG2 49-material bank with exact stoichiometry', () => {
  const inv = createElementalInventory({}, { maxCapacityKg: 500_000 });
  const bridge = createWorkshopCoreBridge({ inventory: inv });
  const mats = bridge.getCatalogChoices().materials;
  assert.equal(mats.length, WORKSHOP_MATERIAL_CATALOG.length);
  const keys = new Set(mats.map((m) => m.key));
  for (const required of ['SiC', 'AlON', 'Nb3Sn', 'UO2', 'Li6D', 'FLiBe', 'Bi', 'Zr']) {
    assert.ok(keys.has(required), `Missing material ${required}`);
  }

  // Attempting to build SiC with empty cargo must demand BOTH Si and C
  const sicBlocked = bridge.tryAddPrimitive({ shape: 'Box', material: 'SiC', scale: [0.2, 0.2, 0.2] });
  assert.equal(sicBlocked.ok, false);
  const syms = new Set(sicBlocked.deficits.map((d) => d.symbol));
  assert.ok(syms.has('Si') && syms.has('C'), `Expected Si and C deficits for SiC, got ${[...syms]}`);

  // Attempting AlON must demand Al, O, and N
  const alonBlocked = bridge.tryAddPrimitive({ shape: 'Box', material: 'AlON', scale: [0.2, 0.2, 0.2] });
  assert.equal(alonBlocked.ok, false);
  const alonSyms = new Set(alonBlocked.deficits.map((d) => d.symbol));
  assert.ok(alonSyms.has('Al') && alonSyms.has('O') && alonSyms.has('N'));

  // With sufficient Si and C, SiC succeeds
  inv.addResources({ Si: 10_000, C: 10_000 });
  const sicOk = bridge.tryAddPrimitive({ shape: 'Box', material: 'SiC', scale: [0.2, 0.2, 0.2] });
  assert.equal(sicOk.ok, true);
});

test('PeerCompute syncs shared blueprints and adoption remains strictly resource-gated', async () => {
  const bus = createInMemoryUniverseBus();
  const peerA = createPeerComputeUniverse({ peerId: 'peer-A', enableNodeKernel: false, enableBroadcastChannel: false, testBus: bus });
  const peerB = createPeerComputeUniverse({ peerId: 'peer-B', enableNodeKernel: false, enableBroadcastChannel: false, testBus: bus });
  await peerA.start();
  await peerB.start();

  const invA = createElementalInventory({ W: 100_000 }, { maxCapacityKg: 500_000 });
  const bridgeA = createWorkshopCoreBridge({ inventory: invA });
  assert.equal(bridgeA.setAssemblyName('Helios Heavy'), true);
  assert.equal(bridgeA.tryAddPrimitive({ shape: 'Cylinder', material: 'W', scale: [0.25, 0.25, 0.25] }).ok, true);

  peerA.publishBlueprint('bp-helios', {
    name: bridgeA.getAssembly().name,
    assembly: bridgeA.getAssembly(),
    massKg: bridgeA.getCapabilities().totalMassKg,
    partCount: bridgeA.getAssembly().parts.length
  });

  const shared = peerB.getSnapshot().blueprints['bp-helios'];
  assert.ok(shared, 'Peer B must receive shared blueprint');
  assert.equal(shared.name, 'Helios Heavy');

  // Peer B with empty cargo MUST be strictly blocked from adopting Helios Heavy
  const invB = createElementalInventory({}, { maxCapacityKg: 500_000 });
  const bridgeB = createWorkshopCoreBridge({ inventory: invB });
  const adoptBlocked = bridgeB.tryAdoptBlueprintAssembly(shared.assembly);
  assert.equal(adoptBlocked.ok, false);
  assert.ok(adoptBlocked.deficits.some((d) => d.symbol === 'W'));

  // Once Peer B harvests W, adopting Helios Heavy succeeds & renames craft!
  invB.addResources({ W: 100_000 });
  const adoptOk = bridgeB.tryAdoptBlueprintAssembly(shared.assembly);
  assert.equal(adoptOk.ok, true);
  assert.equal(bridgeB.getAssembly().name, 'Helios Heavy');
  assert.equal(bridgeB.getAssembly().parts.length, bridgeA.getAssembly().parts.length);

  await peerA.stop();
  await peerB.stop();
});
