import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createInMemoryUniverseBus,
  createPeerComputeUniverse,
  resolveRelayTransportMode,
  sanitizeCallsign,
  sanitizeRoomId
} from '../../src/net/peerComputeUniverse.js';
import { selectMostPopulatedSpiralGalaxy } from '../../src/net/universePresence.js';
import { formatPeerSyncTooltip } from '../../src/ui/hudController.js';

test('new player automatically selects the most populated spiral galaxy', async () => {
  const galaxies = [
    { id: 'elliptical-giant', morphology: 'elliptical', isSpiral: false, haloMassSolar: 9e12 },
    { id: 'spiral-alpha', morphology: 'spiral', isSpiral: true, haloMassSolar: 1.8e12 },
    { id: 'spiral-beta', morphology: 'spiral', isSpiral: true, haloMassSolar: 1.1e12 }
  ];

  const bus = createInMemoryUniverseBus();
  let clockMs = 1_000_000;
  const nowFn = () => clockMs;

  const peerA = createPeerComputeUniverse({ peerId: 'peer-A', callsign: 'Alpha', testBus: bus, enableNodeKernel: false, enableBroadcastChannel: false, nowFn });
  const peerB = createPeerComputeUniverse({ peerId: 'peer-B', callsign: 'Beta', testBus: bus, enableNodeKernel: false, enableBroadcastChannel: false, nowFn });
  const peerC = createPeerComputeUniverse({ peerId: 'peer-C', callsign: 'Gamma', testBus: bus, enableNodeKernel: false, enableBroadcastChannel: false, nowFn });
  const peerD = createPeerComputeUniverse({ peerId: 'peer-D', callsign: 'Delta', testBus: bus, enableNodeKernel: false, enableBroadcastChannel: false, nowFn });

  await Promise.all([peerA.start(), peerB.start(), peerC.start(), peerD.start()]);

  // Even though elliptical-giant has 3x more players, the prompt requires picking the
  // most populated **spiral** galaxy -> spiral-beta (2 players > spiral-alpha 0 players)
  peerD.publishPresence({ galaxyId: 'elliptical-giant', systemId: 'ell-0' });
  peerA.publishPresence({ galaxyId: 'spiral-beta', systemId: 'sys-b1', probePosM: [1e11, 0, 0] });
  peerB.publishPresence({ galaxyId: 'spiral-beta', systemId: 'sys-b2', probePosM: [2e11, 0, 0] });

  const pick = peerC.chooseMostPopulatedSpiralGalaxy(galaxies);
  assert.equal(pick.galaxy.id, 'spiral-beta');
  assert.equal(pick.playerCount, 2);

  // Stale beacons expire after TTL and fall back to highest-mass spiral galaxy
  clockMs += 60_000;
  const afterExpiry = selectMostPopulatedSpiralGalaxy(galaxies, peerC.getSnapshot().presence, { nowMs: clockMs });
  assert.equal(afterExpiry.galaxy.id, 'spiral-alpha');
  assert.equal(afterExpiry.playerCount, 0);

  await Promise.all([peerA.stop(), peerB.stop(), peerC.stop(), peerD.stop()]);
});

test('CRDT claims, monotone depletions, and shared Workshop structures sync across peers', async () => {
  const bus = createInMemoryUniverseBus();
  let clockMs = 2_000_000;
  const peer1 = createPeerComputeUniverse({ peerId: 'p1', testBus: bus, enableNodeKernel: false, enableBroadcastChannel: false, nowFn: () => clockMs });
  const peer2 = createPeerComputeUniverse({ peerId: 'p2', testBus: bus, enableNodeKernel: false, enableBroadcastChannel: false, nowFn: () => clockMs });
  await Promise.all([peer1.start(), peer2.start()]);

  peer1.claimSystem('sys-1', 'spiral-beta');
  clockMs += 100;
  peer2.claimSystem('sys-1', 'spiral-beta');
  assert.equal(peer1.getSnapshot().claims['sys-1'].ownerPeerId, 'p1');
  assert.equal(peer2.getSnapshot().claims['sys-1'].ownerPeerId, 'p1');

  // Monotone depletion prevents ore duplication
  peer1.publishDepletion('planet-1', 5000);
  peer2.publishDepletion('planet-1', 2000);
  assert.equal(peer1.getDepletionsMap()['planet-1'], 5000);
  assert.equal(peer2.getDepletionsMap()['planet-1'], 5000);

  // Workshop structure sync
  peer1.publishStructure('beacon-1', { systemId: 'sys-1', name: 'Orbital Beacon Relay', assemblyId: 'b1' });
  assert.equal(peer2.getSnapshot().structures['beacon-1'].ownerPeerId, 'p1');
  assert.equal(peer2.getSnapshot().structures['beacon-1'].name, 'Orbital Beacon Relay');

  await Promise.all([peer1.stop(), peer2.stop()]);
});

test('publishAssay syncs shared mineral discoveries across peers and replays to late joiners', async () => {
  const bus = createInMemoryUniverseBus();
  const peerA = createPeerComputeUniverse({ peerId: 'a1', callsign: 'SurveyorA', testBus: bus, enableNodeKernel: false, enableBroadcastChannel: false });
  const peerB = createPeerComputeUniverse({ peerId: 'b1', callsign: 'SurveyorB', testBus: bus, enableNodeKernel: false, enableBroadcastChannel: false });
  await Promise.all([peerA.start(), peerB.start()]);

  peerA.publishAssay('assay-1', {
    galaxyId: 'gal-spiral-1',
    systemId: 'sys-9',
    bodyId: 'moon-1',
    mineralName: 'Moissanite SiC Vein',
    formula: 'SiC',
    workshopMaterials: ['SiC', 'Si', 'C'],
    biome: 'Carbon Ridge',
    coordsLabel: 'Draco b-I (12m, -4m)',
    tempK: 420
  });
  assert.equal(peerB.getSnapshot().assays['assay-1'].mineralName, 'Moissanite SiC Vein');
  assert.equal(peerB.getSnapshot().assays['assay-1'].ownerCallsign, 'SurveyorA');

  const peerLate = createPeerComputeUniverse({ peerId: 'c1', testBus: bus, enableNodeKernel: false, enableBroadcastChannel: false });
  await peerLate.start();
  assert.equal(peerLate.getSnapshot().assays['assay-1'].formula, 'SiC');
  await Promise.all([peerA.stop(), peerB.stop(), peerLate.stop()]);
});

test('requestSync replays presence and CRDT namespaces while preserving monotone and earliest-claim invariants', async () => {
  const bus = createInMemoryUniverseBus();
  let clockMs = 3_000_000;
  const nowFn = () => clockMs;
  const peerA = createPeerComputeUniverse({ peerId: 'ra', callsign: 'Alpha', testBus: bus, enableNodeKernel: false, enableBroadcastChannel: false, nowFn });
  const peerB = createPeerComputeUniverse({ peerId: 'rb', callsign: 'Beta', testBus: bus, enableNodeKernel: false, enableBroadcastChannel: false, nowFn });
  await Promise.all([peerA.start(), peerB.start()]);

  peerA.publishPresence({ galaxyId: 'gal-0', systemId: 'sys-r' });
  peerA.claimSystem('sys-r', 'gal-0');
  peerA.publishStructure('beacon-r', { systemId: 'sys-r', name: 'Relay R' });
  peerA.publishDepletion('body-r', 8_500);
  peerA.publishBlueprint('bp-r', { name: 'Scout R', assembly: { id: 'bp-r', name: 'Scout R', parts: [] } });
  peerA.publishAssay('assay-r', { mineralName: 'Ilmenite', formula: 'FeTiO3', biome: 'Basalt' });

  // Competing later claim and lower depletion on peerB must NOT overwrite peerA's invariants
  clockMs += 500;
  peerB.claimSystem('sys-r', 'gal-0');
  peerB.publishDepletion('body-r', 1_200);
  peerB.requestSync();

  const snapB = peerB.getSnapshot();
  assert.equal(snapB.presence.ra.systemId, 'sys-r');
  assert.equal(snapB.claims['sys-r'].ownerPeerId, 'ra');
  assert.equal(snapB.structures['beacon-r'].name, 'Relay R');
  assert.equal(snapB.depletions['body-r'], 8_500);
  assert.equal(snapB.blueprints['bp-r'].name, 'Scout R');
  assert.equal(snapB.assays['assay-r'].formula, 'FeTiO3');

  // Verify syncCount & lastSyncAtMs advance on start() and requestSync()
  assert.ok(snapB.syncCount >= 1);
  assert.ok(snapB.lastSyncAtMs > 0);
  const prevSyncCount = snapB.syncCount;
  clockMs += 4_000;
  peerB.requestSync();
  const snapB2 = peerB.getSnapshot();
  assert.ok(snapB2.syncCount > prevSyncCount);
  assert.equal(snapB2.lastSyncAtMs, clockMs);

  await Promise.all([peerA.stop(), peerB.stop()]);
});

test('formatPeerSyncTooltip renders pending, just now, seconds, and minutes cleanly', () => {
  const base = { transportMode: 'relay-online', roomId: 'md-univ', callsign: 'Alpha', activePeerCount: 3, syncCount: 7 };
  assert.match(formatPeerSyncTooltip({ ...base, lastSyncAtMs: 0 }, 100_000), /PeerCompute relay-online .* Room md-univ .* Peer Alpha .* 3 online .* Sync #7 \(pending\)/);
  assert.match(formatPeerSyncTooltip({ ...base, lastSyncAtMs: 99_500 }, 100_000), /Sync #7 \(just now\)/);
  assert.match(formatPeerSyncTooltip({ ...base, lastSyncAtMs: 86_000 }, 100_000), /Sync #7 \(14s ago\)/);
  assert.match(formatPeerSyncTooltip({ ...base, lastSyncAtMs: 120_000 }, 300_000), /Sync #7 \(3m ago\)/);
});

test('sanitizeCallsign, sanitizeRoomId, and setCallsign update presence and comms across peers', async () => {
  assert.equal(sanitizeCallsign('  Voyager\t\x00  7  '), 'Voyager 7');
  assert.equal(sanitizeCallsign('   '), '');
  assert.equal(sanitizeCallsign('A'.repeat(40)).length, 24);

  assert.equal(sanitizeRoomId('  My Room / #1!!  '), 'My-Room-1');
  assert.equal(sanitizeRoomId('---'), '');
  assert.equal(sanitizeRoomId('r'.repeat(64)).length, 48);

  const bus = createInMemoryUniverseBus();
  const peerA = createPeerComputeUniverse({ peerId: 'p-cs-a', callsign: 'Alpha', testBus: bus, enableNodeKernel: false, enableBroadcastChannel: false });
  const peerB = createPeerComputeUniverse({ peerId: 'p-cs-b', callsign: 'Beta', testBus: bus, enableNodeKernel: false, enableBroadcastChannel: false });
  await Promise.all([peerA.start(), peerB.start()]);

  const updated = peerA.setCallsign('  Voyager-7  ');
  assert.equal(updated, 'Voyager-7');
  assert.equal(peerA.callsign, 'Voyager-7');
  assert.equal(peerA.getCallsign(), 'Voyager-7');
  assert.equal(peerA.getSnapshot().callsign, 'Voyager-7');
  assert.equal(peerB.getSnapshot().presence['p-cs-a'].callsign, 'Voyager-7');

  // Empty callsign leaves existing value intact
  assert.equal(peerA.setCallsign('   '), 'Voyager-7');

  peerA.publishComms({ text: 'Callsign check', kind: 'chat' });
  const msg = peerB.getSnapshot().comms.find((m) => m.text === 'Callsign check');
  assert.ok(msg);
  assert.equal(msg.callsign, 'Voyager-7');

  await Promise.all([peerA.stop(), peerB.stop()]);
});

test('resolveRelayTransportMode distinguishes relay vs mesh and stop resets peer transport state', async () => {
  assert.equal(resolveRelayTransportMode(0), 'relay-online');
  assert.equal(resolveRelayTransportMode(-1), 'relay-online');
  assert.equal(resolveRelayTransportMode(Number.NaN), 'relay-online');
  assert.equal(resolveRelayTransportMode(1), 'p2p-mesh');
  assert.equal(resolveRelayTransportMode(4), 'p2p-mesh');

  const bus = createInMemoryUniverseBus();
  const peer = createPeerComputeUniverse({ peerId: 'p-stop', callsign: 'StopTest', testBus: bus, enableNodeKernel: false, enableBroadcastChannel: false });
  await peer.start();
  assert.equal(peer.getSnapshot().transportMode, 'test-bus');
  await peer.stop();
  const stopped = peer.getSnapshot();
  assert.equal(stopped.transportMode, 'solo');
  assert.equal(stopped.connectedPeers, 0);
});

test('selectMostPopulatedSpiralGalaxy safely filters null entries and handles non-object lists', () => {
  assert.equal(selectMostPopulatedSpiralGalaxy([null, undefined, 'bad']), null);
  const picked = selectMostPopulatedSpiralGalaxy([
    null,
    { id: 'ell-1', morphology: 'elliptical', haloMassSolar: 2e12 },
    undefined,
    { id: 'ell-2', morphology: 'elliptical', haloMassSolar: 5e12 }
  ]);
  assert.ok(picked);
  assert.equal(picked.galaxy.id, 'ell-2');
});
