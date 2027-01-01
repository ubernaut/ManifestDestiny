import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SAVE_KEY,
  clearGameState,
  loadGameState,
  saveGameState
} from '../../src/core/saveStore.js';
import { createElementalInventory } from '../../src/sim/resourceEconomy.js';
import { createChildProbeFleet } from '../../src/sim/childProbeFleet.js';
import { createStarterVnProbeAssembly } from '../../src/workshop/vnProbeBlueprints.js';
import { createWorkshopCoreBridge } from '../../src/workshop/workshopCoreBridge.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); }
  };
}

test('saveStore persists and restores cargo, isotopes, custom assembly, and child probes', () => {
  const storage = createMemoryStorage();
  const inv = createElementalInventory({ Fe: 1200, Si: 450, Al: 800 }, { maxCapacityKg: 100_000 });
  inv.addResources({ U: 100 }, { 'U-235': 12.5 });
  const asm = createStarterVnProbeAssembly('Saved Probe');
  const res = saveGameState({
    inventorySnap: inv.snapshot(),
    assembly: asm,
    activeGalaxyId: 'gal-spiral-1',
    activeSystemId: 'gal-spiral-1:mote-42',
    selectedBodyId: 'planet-2',
    childProbes: [{ id: 'child-1', systemId: 'sys-1', targetBodyId: 'planet-2', posM: [1e9, 0, 2e9] }],
    coreAssays: [{ id: 'assay-1', mineralName: 'Forsterite Olivine', formula: '(Mg,Fe)2SiO4', workshopMaterials: ['Mg', 'Fe', 'Si'], biome: 'Basalt Ridge', coordsLabel: 'Test (1m, -2m)', tempK: 178 }],
    exploredBodyKeys: ['sys-1:planet-1', 'sys-1:planet-2'],
    landedBodyKeys: ['sys-1:planet-2'],
    callsign: 'Voyager-7'
  }, storage);

  assert.equal(res.ok, true);
  assert.ok(res.bytes > 100);

  const loaded = loadGameState(storage);
  assert.ok(loaded);
  assert.equal(loaded.activeGalaxyId, 'gal-spiral-1');
  assert.equal(loaded.activeSystemId, 'gal-spiral-1:mote-42');
  assert.equal(loaded.inventory.elementsKg.Fe, 1200);
  assert.equal(loaded.inventory.isotopesKg['U-235'], 12.5);
  assert.equal(loaded.assembly.name, 'Saved Probe');
  assert.equal(loaded.assembly.parts.length, asm.parts.length);
  assert.equal(loaded.childProbes.length, 1);
  assert.equal(loaded.coreAssays.length, 1);
  assert.equal(loaded.coreAssays[0].mineralName, 'Forsterite Olivine');
  assert.deepEqual(loaded.coreAssays[0].workshopMaterials, ['Mg', 'Fe', 'Si']);
  assert.deepEqual(loaded.exploredBodyKeys, ['sys-1:planet-1', 'sys-1:planet-2']);
  assert.deepEqual(loaded.landedBodyKeys, ['sys-1:planet-2']);
  assert.equal(loaded.callsign, 'Voyager-7');

  // Backward compat: omitted survey arrays & callsign default cleanly
  const legacyRes = saveGameState({ activeGalaxyId: 'gal-0' }, storage);
  assert.equal(legacyRes.ok, true);
  const legacyLoaded = loadGameState(storage);
  assert.deepEqual(legacyLoaded.exploredBodyKeys, []);
  assert.deepEqual(legacyLoaded.landedBodyKeys, []);
  assert.equal(legacyLoaded.callsign, null);

  // Corrupt or wrong-version payloads safely return null
  storage.setItem(SAVE_KEY, '{"version":999}');
  assert.equal(loadGameState(storage), null);
  storage.setItem(SAVE_KEY, '{broken-json');
  assert.equal(loadGameState(storage), null);

  assert.equal(clearGameState(storage), true);
  assert.equal(loadGameState(storage), null);
});

test('workshopCoreBridge material swap enforces strict stoichiometry and recycles 85%', () => {
  const inv = createElementalInventory({}, { maxCapacityKg: 200_000 });
  const bridge = createWorkshopCoreBridge({ inventory: inv });

  // Swapping hull part 0 (Ti) -> W with empty cargo MUST be strictly blocked
  const blocked = bridge.tryEditPart(0, { material: 'W' });
  assert.equal(blocked.ok, false);
  assert.ok(blocked.deficits.some((d) => d.symbol === 'W'));
  assert.equal(bridge.getAssembly().parts[0].material, 'Ti');

  // Supply generous W, then swap Ti -> W and verify W deducted & Ti recycled!
  inv.addResources({ W: 50_000 });
  const wBefore = inv.snapshot().elementsKg.W || 0;
  const tiBefore = inv.snapshot().elementsKg.Ti || 0;
  const okSwap = bridge.tryEditPart(0, { material: 'W' });
  assert.equal(okSwap.ok, true);
  assert.equal(bridge.getAssembly().parts[0].material, 'W');
  const after = inv.snapshot().elementsKg;
  assert.ok((after.W || 0) < wBefore, 'W must be deducted');
  assert.ok((after.Ti || 0) > tiBefore, 'old Ti must be recycled');

  // Verify restoreAssembly hydrates without debiting
  const savedAsm = bridge.getAssembly();
  const inv2 = createElementalInventory({}, { maxCapacityKg: 200_000 });
  const bridge2 = createWorkshopCoreBridge({ inventory: inv2 });
  assert.equal(bridge2.restoreAssembly(savedAsm), true);
  assert.equal(bridge2.getAssembly().parts[0].material, 'W');
});

test('workshopCoreBridge tryClonePart enforces stoichiometry, mirrors X/rotDeg/Port-Stbd, and deep-copies CustomMesh', () => {
  const inv = createElementalInventory({}, { maxCapacityKg: 200_000 });
  const bridge = createWorkshopCoreBridge({ inventory: inv });

  // Mirroring core Ti hull with empty inventory MUST be strictly blocked
  const blocked = bridge.tryClonePart(0, { mirrorX: true });
  assert.equal(blocked.ok, false);
  assert.ok(blocked.deficits.some((d) => d.symbol === 'Ti'));

  // Mirror Port solar wing (`Si`) with custom rotation -> reflects pos.x, rotDeg Y/Z, renames Port -> Stbd
  inv.addResources({ Si: 50_000 });
  const wingIdx = bridge.getAssembly().parts.findIndex((p) => /\bPort\b/i.test(p.name || '') && p.material === 'Si');
  assert.ok(wingIdx >= 0, 'Expected Port Si wing in starter assembly');
  bridge.tryEditPart(wingIdx, { rotDeg: [10, 20, -15] });
  const origWing = bridge.getAssembly().parts[wingIdx];
  const siBefore = inv.snapshot().elementsKg.Si || 0;
  const mirRes = bridge.tryClonePart(wingIdx, { mirrorX: true });
  assert.equal(mirRes.ok, true);
  const mirWing = bridge.getAssembly().parts[bridge.getAssembly().parts.length - 1];
  assert.equal(mirWing.pos[0], Number((-origWing.pos[0]).toFixed(3)));
  assert.deepEqual(mirWing.rotDeg, [10, -20, 15]);
  assert.ok(/\bStbd\b/i.test(mirWing.name), `Expected Port -> Stbd rename, got ${mirWing.name}`);
  assert.ok((inv.snapshot().elementsKg.Si || 0) < siBefore, 'Mirror must deduct real Si mass');

  // Centerline part (`|x| < 0.05`) shifts to +0.55 on mirrorX
  inv.addResources({ Ti: 50_000 });
  const centerMir = bridge.tryClonePart(0, { mirrorX: true });
  assert.equal(centerMir.ok, true);
  assert.equal(bridge.getAssembly().parts[bridge.getAssembly().parts.length - 1].pos[0], 0.55);

  // Non-mirror Clone offsets +0.32 in Y and appends (Copy)
  const cloneRes = bridge.tryClonePart(0, { mirrorX: false });
  assert.equal(cloneRes.ok, true);
  const origHull = bridge.getAssembly().parts[0];
  const copiedHull = bridge.getAssembly().parts[bridge.getAssembly().parts.length - 1];
  assert.equal(copiedHull.pos[1], Number(((origHull.pos[1] || 0) + 0.32).toFixed(3)));
  assert.ok(copiedHull.name.endsWith('(Copy)'));

  // Wings3D CustomMesh deep-copy isolation
  const wRes = bridge.tryAddWingsPrimitive({ kind: 'Octahedron', material: 'Ti', scale: [0.16, 0.16, 0.16] });
  assert.equal(wRes.ok, true);
  const wIdx = bridge.getAssembly().parts.length - 1;
  const origVertX = bridge.getAssembly().parts[wIdx].customMesh.verts[0][0];
  const wcRes = bridge.tryClonePart(wIdx, { mirrorX: false });
  assert.equal(wcRes.ok, true);
  const wcIdx = bridge.getAssembly().parts.length - 1;
  bridge.getAssembly().parts[wcIdx].customMesh.verts[0][0] = origVertX + 9.99;
  assert.equal(bridge.getAssembly().parts[wIdx].customMesh.verts[0][0], origVertX, 'CustomMesh verts must be deep-copied');
});

test('workshopCoreBridge tryUndo/tryRedo preserves stoichiometry and blocks unaffordable redo', () => {
  const inv = createElementalInventory({}, { maxCapacityKg: 200_000 });
  const bridge = createWorkshopCoreBridge({ inventory: inv });

  assert.equal(bridge.getHistoryState().canUndo, false);
  assert.equal(bridge.getHistoryState().canRedo, false);
  assert.equal(bridge.tryUndo().ok, false);

  // Zero-mass nudge undoes/redoes at 0 kg cost
  const origPos = [...(bridge.getAssembly().parts[0].pos || [0, 0, 0])];
  assert.equal(bridge.tryEditPart(0, { pos: [0.3, 0, 0] }).ok, true);
  assert.equal(bridge.getHistoryState().canUndo, true);
  assert.equal(bridge.tryUndo().ok, true);
  assert.deepEqual(bridge.getAssembly().parts[0].pos, origPos);
  assert.equal(bridge.getHistoryState().canRedo, true);
  assert.equal(bridge.tryRedo().ok, true);
  assert.deepEqual(bridge.getAssembly().parts[0].pos, [0.3, 0, 0]);

  // Mass-adding primitive: undo refunds strictly 85% (zero duplication exploit)
  inv.addResources({ Ti: 50_000 });
  const tiStart = inv.snapshot().elementsKg.Ti || 0;
  const addRes = bridge.tryAddPrimitive({ shape: 'Box', material: 'Ti', scale: [0.2, 0.2, 0.2] });
  assert.equal(addRes.ok, true);
  const tiAfterAdd = inv.snapshot().elementsKg.Ti || 0;
  const spentTi = tiStart - tiAfterAdd;
  assert.ok(spentTi > 100);

  const countBeforeUndo = bridge.getAssembly().parts.length;
  const undoRes = bridge.tryUndo();
  assert.equal(undoRes.ok, true);
  assert.equal(bridge.getAssembly().parts.length, countBeforeUndo - 1);
  const tiAfterUndo = inv.snapshot().elementsKg.Ti || 0;
  assert.ok(Math.abs((tiAfterUndo - tiAfterAdd) - spentTi * 0.85) < 1e-3, 'Undo must refund strictly 85%');

  // Empty Ti below cost -> Redo MUST be blocked and preserve redoCount
  inv.consumeForBom({ elementsKg: { Ti: tiAfterUndo } });
  const redoCountBefore = bridge.getHistoryState().redoCount;
  const blockedRedo = bridge.tryRedo();
  assert.equal(blockedRedo.ok, false);
  assert.ok(blockedRedo.deficits.some((d) => d.symbol === 'Ti'));
  assert.equal(bridge.getHistoryState().redoCount, redoCountBefore);
  assert.equal(bridge.getAssembly().parts.length, countBeforeUndo - 1);
});

test('saveStore persists child probe mining stats and sanitizes tampered NaN/negative/string mass maps', () => {
  const storage = createMemoryStorage();
  saveGameState({
    childProbes: [{ id: 'child-7', systemId: 'sys-1', targetBodyId: 'belt-1', posM: [10, 0, 20], miningRateKgS: 240, harvestedTotalKg: 4250.5 }]
  }, storage);
  const loaded = loadGameState(storage);
  assert.equal(loaded.childProbes[0].miningRateKgS, 240);
  assert.equal(loaded.childProbes[0].harvestedTotalKg, 4250.5);

  const fleet = createChildProbeFleet();
  fleet.spawnChildProbe(loaded.childProbes[0]);
  assert.equal(fleet.getFleetSummary('sys-1').totalFleetHarvestedKg, 4250.5);

  // Tampered storage JSON with invalid mass entries & tiny maxCapacityKg
  storage.setItem(SAVE_KEY, JSON.stringify({
    version: 1,
    inventory: {
      elementsKg: { Fe: 1200, BadNeg: -50, BadStr: 'oops', BadZero: 0, BadNull: null },
      isotopesKg: { 'U-235': 4.5, BadNegIso: -2, BadZeroIso: 0 },
      maxCapacityKg: 10
    },
    childProbes: [{ id: 'c2', systemId: 'sys-1', miningRateKgS: 5, harvestedTotalKg: -99 }]
  }));
  const clean = loadGameState(storage);
  assert.deepEqual(clean.inventory.elementsKg, { Fe: 1200 });
  assert.deepEqual(clean.inventory.isotopesKg, { 'U-235': 4.5 });
  assert.equal(clean.inventory.maxCapacityKg, 1000);
  assert.equal(clean.childProbes[0].miningRateKgS, 40);
  assert.equal(clean.childProbes[0].harvestedTotalKg, 0);
});

test('workshopCoreBridge material swap clears stale actinide isotope tag so Titanium cannot yield free nuclear power', () => {
  const inv = createElementalInventory({ U: 100_000, O: 100_000, Fe: 100_000, Ti: 100_000 }, { maxCapacityKg: 500_000 });
  const bridge = createWorkshopCoreBridge({ inventory: inv });

  const fab = bridge.tryFabricateBlueprint('fission-power-core');
  assert.equal(fab.ok, true, `Expected fission-power-core fabrication to succeed, got ${fab.reason}`);
  const coreIdx = bridge.getAssembly().parts.findIndex((p) => p.material === 'UO2' && p.isotope === 'U-235');
  assert.ok(coreIdx >= 0, 'Expected UO2 (U-235) part in assembly');
  assert.ok(bridge.getCapabilities().nuclearPowerW >= 50_000);

  const swapTi = bridge.tryEditPart(coreIdx, { material: 'Ti' });
  assert.equal(swapTi.ok, true);
  const tiPart = bridge.getAssembly().parts[coreIdx];
  assert.equal(tiPart.material, 'Ti');
  assert.ok(!tiPart.isotope, `Expected stale isotope to be cleared, got ${tiPart.isotope}`);
  assert.equal(bridge.getCapabilities().nuclearPowerW, 0);

  const restoreU = bridge.tryEditPart(coreIdx, { material: 'UO2', isotope: 'U-235' });
  assert.equal(restoreU.ok, true);
  assert.equal(bridge.getAssembly().parts[coreIdx].isotope, 'U-235');
  assert.ok(bridge.getCapabilities().nuclearPowerW >= 50_000);
});

test('saveStore sanitizes tampered coreAssays and clamps non-positive or NaN part scales', () => {
  const storage = createMemoryStorage();
  storage.setItem(SAVE_KEY, JSON.stringify({
    version: 1,
    coreAssays: [
      null,
      'invalid-string',
      42,
      { id: 'a-1', mineralName: '', formula: '', workshopMaterials: 'not-an-array', biome: '', tempK: 'nan' },
      { id: 'a-2', mineralName: 'Ilmenite', formula: 'FeTiO3', workshopMaterials: ['Fe', 'Ti', 'O', 'Mg', 'Si', 'Al', 'Cr'], biome: 'Mare', coordsLabel: 'Site', tempK: 120.7 }
    ],
    assembly: {
      id: 'tampered',
      parts: [
        { id: 'p1', name: 'Hull', shape: 'Box', material: 'Ti', scale: [-2, 0, NaN] },
        { id: 'p2', name: 'Tiny', shape: 'Box', material: 'Al', scale: [0.001, 0.5, 'bad'] }
      ]
    }
  }));

  const loaded = loadGameState(storage);
  assert.ok(loaded);
  assert.equal(loaded.coreAssays.length, 2);
  assert.deepEqual(loaded.coreAssays[0], {
    id: 'a-1',
    mineralName: 'Regolith',
    formula: 'SiO2',
    workshopMaterials: [],
    biome: 'Regolith',
    coordsLabel: '',
    tempK: 288
  });
  assert.deepEqual(loaded.coreAssays[1], {
    id: 'a-2',
    mineralName: 'Ilmenite',
    formula: 'FeTiO3',
    workshopMaterials: ['Fe', 'Ti', 'O', 'Mg', 'Si', 'Al'],
    biome: 'Mare',
    coordsLabel: 'Site',
    tempK: 121
  });
  assert.deepEqual(loaded.assembly.parts[0].scale, [0.2, 0.2, 0.2]);
  assert.deepEqual(loaded.assembly.parts[1].scale, [0.02, 0.5, 0.2]);
});
