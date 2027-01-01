import test from 'node:test';
import assert from 'node:assert/strict';
import { createInMemoryUniverseBus, createPeerComputeUniverse } from '../../src/net/peerComputeUniverse.js';
import { createElementalInventory } from '../../src/sim/resourceEconomy.js';
import { createWorkshopCoreBridge } from '../../src/workshop/workshopCoreBridge.js';

test('PeerCompute publishComms syncs chat and ping flares across peers and caps rolling log at 24', async () => {
  const bus = createInMemoryUniverseBus();
  const a = createPeerComputeUniverse({ peerId: 'peer-a', enableNodeKernel: false, enableBroadcastChannel: false, testBus: bus });
  const b = createPeerComputeUniverse({ peerId: 'peer-b', enableNodeKernel: false, enableBroadcastChannel: false, testBus: bus });
  await a.start();
  await b.start();

  a.publishComms({ text: 'Hello from Peer A', kind: 'chat', systemId: 'sys-1' });
  a.publishComms({ text: 'Beacon deployed!', kind: 'ping', systemId: 'sys-1', posM: [1e8, 0, 0] });

  const bComms = b.getSnapshot().comms;
  assert.equal(bComms.length, 2);
  assert.equal(bComms[0].text, 'Hello from Peer A');
  assert.equal(bComms[1].kind, 'ping');

  for (let i = 0; i < 30; i += 1) {
    a.publishComms({ text: `msg-${i}`, kind: 'chat' });
  }
  assert.equal(b.getSnapshot().comms.length, 24);
  assert.equal(b.getSnapshot().comms[23].text, 'msg-29');

  await a.stop();
  await b.stop();
});

test('fabricating orbital-beacon-relay triggers onBeaconBuilt strictly after resource deduction', () => {
  const inv = createElementalInventory({}, { maxCapacityKg: 200_000 });
  let builtCount = 0;
  const bridge = createWorkshopCoreBridge({
    inventory: inv,
    onBeaconBuilt: () => { builtCount += 1; }
  });

  const blocked = bridge.tryFabricateBlueprint('orbital-beacon-relay');
  assert.equal(blocked.ok, false);
  assert.equal(builtCount, 0);

  inv.addResources({ Ti: 20_000, Au: 20_000 });
  const ok = bridge.tryFabricateBlueprint('orbital-beacon-relay');
  assert.equal(ok.ok, true);
  assert.equal(builtCount, 1);
});
