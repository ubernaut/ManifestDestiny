import test from 'node:test';
import assert from 'node:assert/strict';
import {
  VNPROBE_SHIP_PRESETS,
  appendBlueprintToAssembly,
  computeAssemblyBottomClearanceM,
  createPresetShipAssembly,
  createStarterVnProbeAssembly,
  deriveProbeCapabilitiesFromAssembly
} from '../../src/workshop/vnProbeBlueprints.js';
import { compileWorkshopAssembly } from '@ulg/src/runtime/unified/workshopAssemblyCompiler.js';
import { createElementalInventory } from '../../src/sim/resourceEconomy.js';
import { createWorkshopCoreBridge } from '../../src/workshop/workshopCoreBridge.js';
import {
  formatLiveDagTelemetry,
  sortBlueprintsByAffordability
} from '../../src/workshop/workshopUiController.js';

test('all 4 VNProbe ship class refits compile cleanly on ULG2 with distinct physical capabilities', () => {
  assert.equal(VNPROBE_SHIP_PRESETS.length, 4);
  const capsById = {};
  for (const pr of VNPROBE_SHIP_PRESETS) {
    const asm = createPresetShipAssembly(pr.id);
    const compiled = compileWorkshopAssembly(asm);
    assert.ok(compiled.subCount >= 7, `${pr.id} expected >=7 subPrims`);
    const caps = deriveProbeCapabilitiesFromAssembly(asm);
    assert.ok(Number.isFinite(caps.totalMassKg) && caps.totalMassKg > 100);
    assert.ok(Number.isFinite(caps.cargoCapacityKg) && caps.cargoCapacityKg > 0);
    assert.ok(Number.isFinite(caps.powerW) && caps.powerW > 0);
    assert.ok(Number.isFinite(caps.thrustN) && caps.thrustN > 0);
    capsById[pr.id] = caps;
  }
  assert.ok(capsById['deep-core-harvester'].cargoCapacityKg > capsById['alon-recon-scout'].cargoCapacityKg);
  assert.ok(capsById['fusion-tug'].powerW > capsById['alon-recon-scout'].powerW);
  assert.ok(capsById['fusion-tug'].thrustN > capsById['deep-core-harvester'].thrustN);
  assert.ok(capsById['surface-geology-lander'].miningRateKgS > capsById['alon-recon-scout'].miningRateKgS);
});

test('planetary-core-drill blueprint compiles cleanly and boosts miningRateKgS', () => {
  const baseAsm = createStarterVnProbeAssembly();
  const baseCaps = deriveProbeCapabilitiesFromAssembly(baseAsm);
  const drillAsm = appendBlueprintToAssembly(baseAsm, 'planetary-core-drill');
  const compiled = compileWorkshopAssembly(drillAsm);
  assert.ok(compiled.subCount >= drillAsm.parts.length);
  const drillCaps = deriveProbeCapabilitiesFromAssembly(drillAsm);
  assert.ok(drillCaps.miningRateKgS > baseCaps.miningRateKgS);
});

test('ship class refits are strictly resource-gated when cargo is insufficient', () => {
  const emptyInv = createElementalInventory({}, { maxCapacityKg: 500_000 });
  const bridge = createWorkshopCoreBridge({ inventory: emptyInv });
  for (const pr of VNPROBE_SHIP_PRESETS) {
    const res = bridge.tryAdoptBlueprintAssembly(createPresetShipAssembly(pr.id));
    assert.equal(res.ok, false, `${pr.id} must be blocked with empty cargo`);
    assert.ok(res.deficits.length > 0);
  }

  // Supply generous elemental stock and verify AlON Optical Recon Scout refit succeeds
  emptyInv.addResources({ Ti: 50_000, Al: 50_000, O: 50_000, N: 50_000, Si: 50_000, C: 50_000, Au: 50_000, Cu: 50_000 });
  const ok = bridge.tryAdoptBlueprintAssembly(createPresetShipAssembly('alon-recon-scout'));
  assert.equal(ok.ok, true);
  assert.equal(bridge.getAssembly().name, 'AlON Optical Recon Scout');
});

test('sortBlueprintsByAffordability puts ready modules first while preserving order', () => {
  const list = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }];
  const sorted = sortBlueprintsByAffordability(list, (id) => ({ affordable: id === 'b' || id === 'd' }));
  assert.deepEqual(sorted.map((x) => x.bp.id), ['b', 'd', 'a', 'c']);
});

test('formatLiveDagTelemetry avoids reporting ambient 20K deep-space temp over warm parts', () => {
  const asm = { parts: [{ tempK: 280 }, { tempK: 420 }] };
  const coldAmbient = formatLiveDagTelemetry({ stepCount: 4, simTimeS: 0.064, fvmPeakTempK: 20, bodyCount: 1 }, asm, 1);
  assert.match(coldAmbient, /Peak 420 K/);
  assert.match(coldAmbient, /step 4/);

  const hotSim = formatLiveDagTelemetry({ stepCount: 12, simTimeS: 0.192, maxSolidTempK: 980, bodyCount: 2 }, asm, 1);
  assert.match(hotSim, /Peak 980 K/);
});

test('computeAssemblyBottomClearanceM projects rotated parts and clears lander skids/drill', () => {
  const starterClear = computeAssemblyBottomClearanceM(createStarterVnProbeAssembly());
  const landerClear = computeAssemblyBottomClearanceM(createPresetShipAssembly('surface-geology-lander'));
  assert.ok(starterClear >= 0.45 && starterClear <= 0.55, `Expected starter clearance in [0.45, 0.55], got ${starterClear}`);
  assert.ok(landerClear >= 0.64 && landerClear <= 0.72, `Expected lander clearance in [0.64, 0.72], got ${landerClear}`);
  assert.ok(landerClear > starterClear);

  const rotatedTall = {
    parts: [{ pos: [0, 0, 0], scale: [0.2, 0.2, 1.0], rotDeg: [90, 0, 0] }]
  };
  const rotClear = computeAssemblyBottomClearanceM(rotatedTall);
  assert.ok(rotClear >= 1.04, `Expected rotated tall box clearance >= 1.04, got ${rotClear}`);
});
