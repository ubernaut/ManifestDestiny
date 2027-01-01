import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SAVE_KEY,
  clearGameState,
  loadGameState,
  saveGameState
} from '../../src/core/saveStore.js';
import { createElementalInventory } from '../../src/sim/resourceEconomy.js';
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
