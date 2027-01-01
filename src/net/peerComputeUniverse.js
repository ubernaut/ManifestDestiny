// PeerCompute multiplayer layer for Manifest Destiny's shared 16 Gyr universe.
// Stacks:
//   1. `peercompute/core` NodeKernel (libp2p WSS relay + WebRTC + GossipSub + Yjs CRDT)
//   2. Same-origin BroadcastChannel fallback for zero-latency local multi-tab testing
//   3. Injectable in-memory `testBus` for deterministic Node unit tests
// Uses `additionalPubsubTopics` for global galaxy population discovery across all systems.
import { NodeKernel } from 'peercompute/core';
import {
  DEFAULT_PRESENCE_TTL_MS,
  countPopulationByGalaxy,
  pruneStalePresence,
  selectMostPopulatedSpiralGalaxy
} from './universePresence.js';
import { UNIVERSE_ID } from '../core/universeConstants.js';

export const MANIFEST_DESTINY_GAME_ID = 'manifest-destiny';
export const MANIFEST_DESTINY_UNIVERSE_ROOM = UNIVERSE_ID;
export const UNIVERSE_PRESENCE_TOPIC = 'pc.manifest-destiny.__universe__.presence';
export const UNIVERSE_EVENTS_TOPIC = 'pc.manifest-destiny.__universe__.events';

const DEFAULT_RELAY_CONFIG = Object.freeze({
  bootstrapPeers: [
    '/dns4/secretworkshop.net/tcp/443/wss/p2p/12D3KooWN8PoXAkYjbzTD3SKJGP97peWDE9jFeqqS3ipJsgwDozs'
  ],
  pubsubType: 'gossipsub',
  webrtc: Object.freeze({
    iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
    preferDirect: true,
    dropRelayOnDirect: true,
    dropRelayBootstrapOnDirect: true,
    countRelayWebrtcAsDirectCapable: true,
    relayRetention: { mode: 'logn', min: 1, max: 10 }
  }),
  gossipsub: Object.freeze({
    D: 8,
    Dhi: 32,
    Dout: 1,
    scoreParams: {
      IPColocationFactorWeight: 0,
      behaviourPenaltyWeight: 0,
      topics: {
        __default: {
          meshMessageDeliveriesWeight: 0,
          meshMessageDeliveriesThreshold: 0,
          meshFailurePenaltyWeight: 0
        }
      }
    }
  })
});

function normalizeRelayAddrsForHttps(addrs = []) {
  const isHttps = typeof window !== 'undefined' && window.location?.protocol === 'https:';
  return (addrs || [])
    .filter((a) => typeof a === 'string' && a.trim().length > 0)
    .map((a) => (isHttps ? a.replace('/ws/', '/wss/') : a));
}

async function fetchJsonSafe(url) {
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function loadUniverseRelayConfig() {
  if (typeof window === 'undefined' || typeof fetch !== 'function') {
    return DEFAULT_RELAY_CONFIG;
  }
  const params = new URLSearchParams(window.location.search || '');
  const overrideUrl = params.get('relayConfigUrl') || params.get('relayConfig');
  if (overrideUrl) {
    const custom = await fetchJsonSafe(overrideUrl);
    if (custom && Array.isArray(custom.bootstrapPeers)) {
      return {
        ...DEFAULT_RELAY_CONFIG,
        ...custom,
        bootstrapPeers: normalizeRelayAddrsForHttps(custom.bootstrapPeers)
      };
    }
  }
  const sourceCfg = await fetchJsonSafe('./relay-config-source.json');
  if (sourceCfg?.relayConfigUrl) {
    const remote = await fetchJsonSafe(sourceCfg.relayConfigUrl);
    if (remote && Array.isArray(remote.bootstrapPeers)) {
      return {
        ...DEFAULT_RELAY_CONFIG,
        ...remote,
        bootstrapPeers: normalizeRelayAddrsForHttps(remote.bootstrapPeers)
      };
    }
  }
  const local = await fetchJsonSafe('./relay-config.json');
  if (local && Array.isArray(local.bootstrapPeers)) {
    return {
      ...DEFAULT_RELAY_CONFIG,
      ...local,
      bootstrapPeers: normalizeRelayAddrsForHttps(local.bootstrapPeers)
    };
  }
  return {
    ...DEFAULT_RELAY_CONFIG,
    bootstrapPeers: normalizeRelayAddrsForHttps(DEFAULT_RELAY_CONFIG.bootstrapPeers)
  };
}

/**
 * Deterministic in-memory pubsub + CRDT-style bus for Node unit testing and
 * offline single-process multi-peer verification.
 */
export function createInMemoryUniverseBus() {
  const subscribers = new Set();
  const crdt = {
    presence: new Map(),
    claims: new Map(),
    structures: new Map(),
    depletions: new Map(),
    blueprints: new Map(),
    assays: new Map()
  };

  return Object.freeze({
    subscribe(fn) {
      subscribers.add(fn);
      // Immediately replay CRDT state to newly joined peer
      for (const [ns, map] of Object.entries(crdt)) {
        for (const [key, val] of map.entries()) {
          fn({ type: 'crdt-write', ns, key, val, fromPeerId: '__bus__' });
        }
      }
      return () => subscribers.delete(fn);
    },
    publish(msg) {
      if (msg?.type === 'crdt-write' && crdt[msg.ns]) {
        const cur = crdt[msg.ns].get(msg.key);
        if (shouldAcceptCrdtWrite(msg.ns, cur, msg.val)) {
          crdt[msg.ns].set(msg.key, msg.val);
        } else {
          return;
        }
      }
      for (const fn of subscribers) {
        if (fn !== msg.__skip) fn(msg);
      }
    },
      snapshot() {
      return {
        presence: Object.fromEntries(crdt.presence.entries()),
        claims: Object.fromEntries(crdt.claims.entries()),
        structures: Object.fromEntries(crdt.structures.entries()),
        depletions: Object.fromEntries(crdt.depletions.entries()),
        blueprints: Object.fromEntries(crdt.blueprints.entries()),
        assays: Object.fromEntries(crdt.assays.entries())
      };
    }
  });
}

/**
 * Deterministic conflict resolution for shared universe CRDT keys:
 * - `claims`: immutable earliest claim wins (tie-break by lexicographic `ownerPeerId`)
 * - `depletions`: monotone max (`max(prev, next)`) so gathered ore is never duplicated
 * - `presence` / `structures`: last-write-wins by `(ts || updatedAtMs, peerId)`
 */
export function shouldAcceptCrdtWrite(ns, prevVal, nextVal) {
  if (!nextVal || typeof nextVal !== 'object') return false;
  if (!prevVal || typeof prevVal !== 'object') return true;
  if (ns === 'claims') {
    const pt = Number(prevVal.claimedAtMs) || 0;
    const nt = Number(nextVal.claimedAtMs) || 0;
    if (nt !== pt) return nt < pt;
    return String(nextVal.ownerPeerId || '') < String(prevVal.ownerPeerId || '');
  }
  if (ns === 'depletions') {
    return (Number(nextVal.depletedKg) || 0) >= (Number(prevVal.depletedKg) || 0);
  }
  const pt = Number(prevVal.ts ?? prevVal.updatedAtMs) || 0;
  const nt = Number(nextVal.ts ?? nextVal.updatedAtMs) || 0;
  if (nt !== pt) return nt > pt;
  return String(nextVal.peerId ?? nextVal.ownerPeerId ?? '') >= String(prevVal.peerId ?? prevVal.ownerPeerId ?? '');
}

export function sanitizeCallsign(raw) {
  return String(raw ?? '')
    .replace(/[\x00-\x1f\x7f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24);
}

export function sanitizeRoomId(raw) {
  return String(raw ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
}

export function resolveRelayTransportMode(connectedPeerCount) {
  return (Number(connectedPeerCount) || 0) > 0 ? 'p2p-mesh' : 'relay-online';
}

function generatePeerId() {
  const rand = Math.random().toString(36).slice(2, 10);
  return `vn-${Date.now().toString(36)}-${rand}`;
}

export function createPeerComputeUniverse({
  peerId = generatePeerId(),
  callsign = null,
  roomId = MANIFEST_DESTINY_UNIVERSE_ROOM,
  enableNodeKernel = true,
  enableBroadcastChannel = true,
  testBus = null,
  presenceTtlMs = DEFAULT_PRESENCE_TTL_MS,
  nowFn = () => Date.now(),
  onChange = null
} = {}) {
  let displayCallsign = sanitizeCallsign(callsign) || `Probe-${peerId.slice(-4).toUpperCase()}`;
  const state = {
    presence: {},
    claims: {},
    structures: {},
    depletions: {},
    blueprints: {},
    assays: {}
  };
  const comms = [];
  const seenCommsIds = new Set();

  let kernel = null;
  let stateManager = null;
  let networkManager = null;
  let broadcastChannel = null;
  let unsubTestBus = null;
  let heartbeatTimer = null;
  let onlineListenerBound = false;
  let transportMode = testBus ? 'test-bus' : 'solo';
  let connectedPeers = 0;
  let lastSyncAtMs = 0;
  let syncCount = 0;
  function markSyncActivity() {
    lastSyncAtMs = nowFn();
    syncCount += 1;
  }
  let localPresence = {
    peerId,
    callsign: displayCallsign,
    probeName: 'VNProbe Mk-I',
    galaxyId: null,
    systemId: null,
    bodyId: null,
    miningBodyId: null,
    probePosM: [0, 0, 0],
    probeVelMS: [0, 0, 0],
    probeMassKg: 0,
    phase: 'BIG_BANG',
    ts: nowFn()
  };

  const listeners = new Set();
  if (typeof onChange === 'function') listeners.add(onChange);

  function notify() {
    const snap = getSnapshot();
    for (const fn of listeners) fn(snap);
  }

  function applyIncomingCrdt(ns, key, val) {
    if (!state[ns] || !key) return;
    if (!shouldAcceptCrdtWrite(ns, state[ns][key], val)) return;
    state[ns][key] = val;
    markSyncActivity();
    notify();
  }

  function applyIncomingPresence(entry) {
    if (!entry || !entry.peerId) return;
    const prev = state.presence[entry.peerId];
    if (prev && (Number(prev.ts) || 0) > (Number(entry.ts) || 0)) return;
    state.presence[entry.peerId] = entry;
    markSyncActivity();
    notify();
  }

  function applyIncomingComms(entry) {
    if (!entry || !entry.id || seenCommsIds.has(entry.id)) return false;
    seenCommsIds.add(entry.id);
    comms.push(entry);
    if (comms.length > 24) {
      const removed = comms.shift();
      if (removed?.id) seenCommsIds.delete(removed.id);
    }
    notify();
    return true;
  }

  function handleBusMessage(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.fromPeerId === peerId) return;
    if (msg.type === 'presence-beacon') {
      applyIncomingPresence(msg.entry);
    } else if (msg.type === 'crdt-write') {
      applyIncomingCrdt(msg.ns, msg.key, msg.val);
    } else if (msg.type === 'comms-event') {
      applyIncomingComms(msg.entry);
    } else if (msg.type === 'sync-request') {
      // Reply with current presence & CRDT state so late-joining tabs/peers catch up immediately
      fanoutMessage({ type: 'presence-beacon', entry: localPresence });
      for (const ns of ['claims', 'structures', 'depletions', 'blueprints', 'assays']) {
        for (const [key, val] of Object.entries(state[ns])) {
          fanoutMessage({ type: 'crdt-write', ns, key, val });
        }
      }
    }
  }

  function fanoutMessage(msg) {
    const envelope = { ...msg, fromPeerId: peerId };
    if (testBus) testBus.publish(envelope);
    if (broadcastChannel) {
      try { broadcastChannel.postMessage(envelope); } catch { /* ignore closed channel */ }
    }
  }

  function writeCrdt(ns, key, val) {
    if (!shouldAcceptCrdtWrite(ns, state[ns][key], val)) {
      return state[ns][key];
    }
    state[ns][key] = val;
    if (stateManager) {
      try { stateManager.writeScoped(ns, key, val); } catch { /* non-fatal */ }
    }
    fanoutMessage({ type: 'crdt-write', ns, key, val });
    notify();
    return val;
  }

  function publishPresence(patch = {}) {
    localPresence = {
      ...localPresence,
      ...patch,
      peerId,
      callsign: displayCallsign,
      ts: nowFn()
    };
    state.presence[peerId] = localPresence;

    if (networkManager?.publishTopic) {
      try {
        networkManager.publishTopic(UNIVERSE_PRESENCE_TOPIC, {
          type: 'presence-beacon',
          entry: localPresence
        });
      } catch { /* non-fatal when zero relay peers */ }
    }
    if (stateManager) {
      try { stateManager.writeScoped('presence', peerId, localPresence); } catch { /* non-fatal */ }
    }
    fanoutMessage({ type: 'presence-beacon', entry: localPresence });
    notify();
    return localPresence;
  }

  function claimSystem(systemId, galaxyId, metadata = {}) {
    if (!systemId) return null;
    const existing = state.claims[systemId];
    if (existing) return existing;
    const record = {
      systemId,
      galaxyId: galaxyId || localPresence.galaxyId,
      ownerPeerId: peerId,
      ownerCallsign: displayCallsign,
      claimedAtMs: nowFn(),
      ...metadata
    };
    return writeCrdt('claims', systemId, record);
  }

  function publishStructure(structureId, payload) {
    if (!structureId) return null;
    const record = {
      structureId,
      ownerPeerId: peerId,
      ownerCallsign: displayCallsign,
      systemId: payload?.systemId || localPresence.systemId,
      galaxyId: payload?.galaxyId || localPresence.galaxyId,
      updatedAtMs: nowFn(),
      ...payload
    };
    return writeCrdt('structures', structureId, record);
  }

  function publishDepletion(bodyId, depletedKg) {
    if (!bodyId) return null;
    const record = {
      bodyId,
      depletedKg: Math.max(0, Number(depletedKg) || 0),
      peerId,
      updatedAtMs: nowFn()
    };
    return writeCrdt('depletions', bodyId, record);
  }

  function publishBlueprint(blueprintId, payload = {}) {
    if (!blueprintId || !payload?.assembly) return null;
    const record = {
      blueprintId: String(blueprintId),
      name: String(payload.name || payload.assembly?.name || 'Shared VNProbe').slice(0, 48),
      ownerPeerId: peerId,
      ownerCallsign: displayCallsign,
      massKg: Number(payload.massKg) || 0,
      partCount: Number(payload.partCount) || (payload.assembly?.parts?.length || 0),
      assembly: payload.assembly,
      updatedAtMs: nowFn()
    };
    return writeCrdt('blueprints', String(blueprintId), record);
  }

  function publishAssay(assayId, payload = {}) {
    if (!assayId) return null;
    const record = {
      assayId: String(assayId),
      ownerPeerId: peerId,
      ownerCallsign: displayCallsign,
      galaxyId: payload.galaxyId || localPresence.galaxyId || null,
      systemId: payload.systemId || localPresence.systemId || null,
      bodyId: payload.bodyId || localPresence.bodyId || null,
      mineralName: String(payload.mineralName || 'Silicate Regolith').slice(0, 48),
      formula: String(payload.formula || 'SiO2').slice(0, 32),
      workshopMaterials: Array.isArray(payload.workshopMaterials) ? payload.workshopMaterials.slice(0, 6).map(String) : [],
      biome: String(payload.biome || 'Regolith').slice(0, 32),
      coordsLabel: String(payload.coordsLabel || '').slice(0, 48),
      tempK: Math.round(Number(payload.tempK) || 288),
      updatedAtMs: nowFn()
    };
    return writeCrdt('assays', String(assayId), record);
  }

  function publishComms({
    text = '',
    kind = 'chat',
    galaxyId = localPresence.galaxyId,
    systemId = localPresence.systemId,
    posM = localPresence.probePosM
  } = {}) {
    const cleanText = String(text || '').trim().slice(0, 140);
    if (!cleanText && kind === 'chat') return null;
    const entry = {
      id: `${peerId}-${nowFn()}-${Math.random().toString(36).slice(2, 6)}`,
      peerId,
      callsign: displayCallsign,
      kind: kind === 'ping' ? 'ping' : 'chat',
      text: cleanText || 'Radar ping flare!',
      galaxyId: galaxyId || null,
      systemId: systemId || null,
      posM: Array.isArray(posM) ? [Number(posM[0]) || 0, Number(posM[1]) || 0, Number(posM[2]) || 0] : [0, 0, 0],
      ts: nowFn()
    };
    applyIncomingComms(entry);
    if (networkManager?.publishTopic) {
      try {
        networkManager.publishTopic(UNIVERSE_EVENTS_TOPIC, { type: 'comms-event', entry });
      } catch { /* non-fatal */ }
    }
    fanoutMessage({ type: 'comms-event', entry });
    return entry;
  }

  function getDepletionsMap() {
    const out = {};
    for (const [bodyId, rec] of Object.entries(state.depletions)) {
      out[bodyId] = Number(rec?.depletedKg) || 0;
    }
    return out;
  }

  function getLivePresenceMap() {
    return pruneStalePresence(state.presence, nowFn(), presenceTtlMs);
  }

  function chooseMostPopulatedSpiralGalaxy(galaxies, { excludeSelf = false } = {}) {
    const live = getLivePresenceMap();
    let filtered = live;
    if (excludeSelf && peerId in live) {
      filtered = { ...live };
      delete filtered[peerId];
    }
    return selectMostPopulatedSpiralGalaxy(galaxies, filtered, {
      nowMs: nowFn(),
      ttlMs: presenceTtlMs
    });
  }

  function getSnapshot() {
    const livePresence = getLivePresenceMap();
    const pop = countPopulationByGalaxy(livePresence, nowFn(), presenceTtlMs);
    const peerIds = Object.keys(livePresence);
    return Object.freeze({
      peerId,
      callsign: displayCallsign,
      roomId,
      transportMode,
      connectedPeers: Math.max(connectedPeers, Math.max(0, peerIds.length - 1)),
      activePeerCount: pop.activePeerCount,
      lastSyncAtMs,
      syncCount,
      countsByGalaxy: Object.freeze(pop.byGalaxy),
      countsBySystem: Object.freeze(pop.bySystem),
      presence: Object.freeze(livePresence),
      claims: Object.freeze({ ...state.claims }),
      structures: Object.freeze({ ...state.structures }),
      depletions: Object.freeze(getDepletionsMap()),
      blueprints: Object.freeze({ ...state.blueprints }),
      assays: Object.freeze({ ...state.assays }),
      comms: Object.freeze([...comms])
    });
  }

  function requestSync() {
    markSyncActivity();
    publishPresence();
    fanoutMessage({ type: 'sync-request' });
    stateManager?.requestProviderSync?.().catch(() => {});
  }

  function handleOnline() {
    requestSync();
  }

  async function start() {
    if (testBus) {
      unsubTestBus = testBus.subscribe(handleBusMessage);
      transportMode = 'test-bus';
    }

    if (enableBroadcastChannel && typeof BroadcastChannel !== 'undefined') {
      try {
        broadcastChannel = new BroadcastChannel(`manifest-destiny:${roomId}`);
        broadcastChannel.onmessage = (ev) => handleBusMessage(ev.data);
        if (transportMode === 'solo') transportMode = 'local-broadcast';
      } catch {
        broadcastChannel = null;
      }
    }

    if (enableNodeKernel && typeof window !== 'undefined' && !testBus) {
      try {
        const relayCfg = await loadUniverseRelayConfig();
        kernel = new NodeKernel({
          gameId: MANIFEST_DESTINY_GAME_ID,
          roomId,
          topologyId: MANIFEST_DESTINY_GAME_ID,
          bootstrapPeers: relayCfg.bootstrapPeers,
          pubsubType: relayCfg.pubsubType || 'gossipsub',
          gossipsub: relayCfg.gossipsub,
          webrtc: relayCfg.webrtc,
          enablePersistence: true,
          docName: `manifest-destiny-${roomId}`,
          additionalPubsubTopics: [UNIVERSE_PRESENCE_TOPIC, UNIVERSE_EVENTS_TOPIC],
          maxConnections: 16,
          transportManager: { faultTolerance: 1 }
        });
        await kernel.initialize();
        stateManager = kernel.getStateManager?.() || null;
        networkManager = kernel.getNetworkManager?.() || null;

        if (stateManager) {
          for (const ns of ['presence', 'claims', 'structures', 'depletions', 'blueprints', 'assays']) {
            try {
              stateManager.observeNamespace?.(ns, (val, key) => {
                if (ns === 'presence') applyIncomingPresence(val);
                else applyIncomingCrdt(ns, key, val);
              });
              const keys = stateManager.listNamespaceKeys?.(ns) || [];
              for (const k of keys) {
                const v = stateManager.readScoped?.(ns, k);
                if (v) {
                  if (ns === 'presence') applyIncomingPresence(v);
                  else applyIncomingCrdt(ns, k, v);
                }
              }
            } catch { /* ignore unsupported observer */ }
          }
        }

        if (networkManager) {
          networkManager.configureScheduler?.({
            snapshotHz: 5,
            keepaliveMs: 2500,
            snapshotsRequireAuthority: false
          });
          networkManager.subscribeTopic?.(UNIVERSE_PRESENCE_TOPIC, (_topic, msg) => {
            if (msg?.type === 'presence-beacon') applyIncomingPresence(msg.entry);
          });
          networkManager.subscribeTopic?.(UNIVERSE_EVENTS_TOPIC, (_topic, msg) => {
            if (msg?.type === 'comms-event') applyIncomingComms(msg.entry);
          });
          networkManager.registerStateProvider?.(() => localPresence, { id: 'vnprobe' });
          networkManager.addSnapshotHandler?.((remotePeerId, msg) => {
            if (remotePeerId && msg?.data?.vnprobe) {
              applyIncomingPresence(msg.data.vnprobe);
            }
          });
        }

        kernel.onPeerConnectionChange?.(() => {
          const prevPeers = connectedPeers;
          const peers = networkManager?.getConnectedPeers?.() || [];
          connectedPeers = Array.isArray(peers) ? peers.length : 0;
          transportMode = resolveRelayTransportMode(connectedPeers);
          if (connectedPeers > prevPeers) {
            requestSync();
          }
          notify();
        });

        await kernel.start();
        await stateManager?.requestProviderSync?.();
        const initialPeers = networkManager?.getConnectedPeers?.() || [];
        connectedPeers = Array.isArray(initialPeers) ? initialPeers.length : connectedPeers;
        transportMode = resolveRelayTransportMode(connectedPeers);
      } catch (err) {
        console.warn('[ManifestDestiny] PeerCompute relay unavailable, using local fallback:', err?.message || err);
        if (transportMode === 'solo') transportMode = 'offline';
      }
    }

    requestSync();
    if (!testBus && typeof window !== 'undefined' && typeof window.addEventListener === 'function' && !onlineListenerBound) {
      window.addEventListener('online', handleOnline);
      onlineListenerBound = true;
    }
    if (!testBus && typeof setInterval === 'function') {
      heartbeatTimer = setInterval(() => publishPresence(), 5_000);
    }
    markSyncActivity();
    notify();
    return getSnapshot();
  }

  async function stop() {
    if (onlineListenerBound && typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
      window.removeEventListener('online', handleOnline);
      onlineListenerBound = false;
    }
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    if (unsubTestBus) {
      unsubTestBus();
      unsubTestBus = null;
    }
    if (broadcastChannel) {
      broadcastChannel.close();
      broadcastChannel = null;
    }
    if (kernel) {
      try { await kernel.stop(); } catch { /* ignore shutdown errors */ }
      kernel = null;
    }
    stateManager = null;
    networkManager = null;
    connectedPeers = 0;
    transportMode = 'solo';
  }

  function setCallsign(nextRaw) {
    const clean = sanitizeCallsign(nextRaw);
    if (!clean) return displayCallsign;
    displayCallsign = clean;
    localPresence = { ...localPresence, callsign: displayCallsign };
    publishPresence({ callsign: displayCallsign });
    return displayCallsign;
  }

  return Object.freeze({
    peerId,
    get callsign() { return displayCallsign; },
    getCallsign: () => displayCallsign,
    setCallsign,
    start,
    stop,
    publishPresence,
    claimSystem,
    publishStructure,
    publishDepletion,
    publishBlueprint,
    publishAssay,
    publishComms,
    requestSync,
    getDepletionsMap,
    getLivePresenceMap,
    chooseMostPopulatedSpiralGalaxy,
    getSnapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }
  });
}
