import test from 'node:test';
import assert from 'node:assert/strict';
import {
  VNPROBE_SHIP_PRESETS,
  appendBlueprintToAssembly,
  computeAssemblyAftNozzleOffsetM,
  computeAssemblyBottomClearanceM,
  computeNextBlueprintAnchorPos,
  createPresetShipAssembly,
  createStarterVnProbeAssembly,
  deriveProbeCapabilitiesFromAssembly
} from '../../src/workshop/vnProbeBlueprints.js';
import { compileWorkshopAssembly } from '@ulg/src/runtime/unified/workshopAssemblyCompiler.js';
import { computePrimitiveElementalBom, createElementalInventory } from '../../src/sim/resourceEconomy.js';
import { createWorkshopCoreBridge } from '../../src/workshop/workshopCoreBridge.js';
import {
  filterWorkshopBlueprints,
  formatLiveDagTelemetry,
  formatPresetCapabilityLine,
  formatSelectedPartTransformLine,
  formatWorkshopCargoSummary,
  formatWorkshopPowerSummary,
  formatWorkshopThermalSummary,
  sortBlueprintsByAffordability
} from '../../src/workshop/workshopUiController.js';
import { computeProbeThermalEquilibriumK } from '../../src/core/orbitalTelemetry.js';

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
  assert.match(coldAmbient, /DAG #4/);
  assert.ok(coldAmbient.length <= 42, `Expected single-line DAG <= 42 chars, got ${coldAmbient.length}: ${coldAmbient}`);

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

test('thermal-radiator-fin boosts IR radiator area far above sunlit area and cools Fusion Tug below 700 K', () => {
  const tugAsm = createPresetShipAssembly('fusion-tug');
  const tugCaps = deriveProbeCapabilitiesFromAssembly(tugAsm, { localSolarFluxWM2: 0 });
  const oneFinAsm = appendBlueprintToAssembly(tugAsm, 'thermal-radiator-fin');
  const twoFinAsm = appendBlueprintToAssembly(oneFinAsm, 'thermal-radiator-fin');
  assert.ok(compileWorkshopAssembly(twoFinAsm).subCount >= twoFinAsm.parts.length);

  // Confirm exact Port/Starboard mirror mounting clear of the Nb3Sn torus and forward of the W exhaust bell
  const finPrimaries = twoFinAsm.parts.filter((p) => p.id.startsWith('thermal-radiator-fin-') && p.id.endsWith('-0'));
  assert.equal(finPrimaries.length, 2);
  assert.deepEqual(finPrimaries[0].pos, [-1.52, 0.24, -0.58]);
  assert.deepEqual(finPrimaries[1].pos, [1.52, 0.24, -0.58]);
  assert.deepEqual(computeNextBlueprintAnchorPos(tugAsm, 'thermal-radiator-fin'), [-1.52, 0.24, -0.58]);
  assert.ok(Math.abs(computeAssemblyAftNozzleOffsetM(twoFinAsm) - 1.68) < 1e-6);

  const twoFinCaps = deriveProbeCapabilitiesFromAssembly(twoFinAsm, { localSolarFluxWM2: 0 });
  const radGain = twoFinCaps.radiatorAreaM2 - tugCaps.radiatorAreaM2;
  const sunGain = twoFinCaps.sunlitAreaM2 - tugCaps.sunlitAreaM2;
  assert.ok(radGain > sunGain * 10, `Expected radiator gain (${radGain}) >> sunlit gain (${sunGain})`);

  const hotT = computeProbeThermalEquilibriumK({
    fluxWM2: 0,
    wastePowerW: tugCaps.powerW * 0.14 + tugCaps.nuclearPowerW * 0.25,
    surfaceAreaM2: tugCaps.radiatorAreaM2,
    sunlitAreaM2: tugCaps.sunlitAreaM2
  });
  const coolT = computeProbeThermalEquilibriumK({
    fluxWM2: 0,
    wastePowerW: twoFinCaps.powerW * 0.14 + twoFinCaps.nuclearPowerW * 0.25,
    surfaceAreaM2: twoFinCaps.radiatorAreaM2,
    sunlitAreaM2: twoFinCaps.sunlitAreaM2
  });
  assert.ok(hotT.equilibriumTempK > 1000 && hotT.status === 'Thermal Alert', `Expected Fusion Tug >1000 K Alert, got ${hotT.equilibriumTempK}`);
  assert.ok(coolT.equilibriumTempK < 700 && coolT.status === 'Warm', `Expected 2x radiator fins to cool Tug <700 K Warm, got ${coolT.equilibriumTempK}`);

  const mwStr = formatWorkshopPowerSummary({ powerW: 11_420_000, solarPowerW: 0, nuclearPowerW: 11_400_000 });
  const mixStr = formatWorkshopPowerSummary({ powerW: 12_500_000, solarPowerW: 1_100_000, nuclearPowerW: 11_400_000 });
  const kwStr = formatWorkshopPowerSummary({ powerW: 15_250, solarPowerW: 250, nuclearPowerW: 0 });
  assert.match(mwStr, /11\.42 MW \(Nuc 11\.40 MW\)/);
  assert.match(mixStr, /12\.50 MW \(Sol 1\.10 · Nuc 11\.40 MW\)/);
  assert.match(kwStr, /15\.25 kW \(Solar 0\.25 kW\)/);
  assert.ok(mwStr.length <= 48 && mixStr.length <= 48 && kwStr.length <= 48);

  const alertSum = formatWorkshopThermalSummary(tugCaps, 0);
  const warmSum = formatWorkshopThermalSummary(twoFinCaps, 0);
  const nomSum = formatWorkshopThermalSummary(deriveProbeCapabilitiesFromAssembly(createStarterVnProbeAssembly(), { localSolarFluxWM2: 1361 }), 1361);
  assert.equal(alertSum.color, '#ff7b88');
  assert.match(alertSum.text, /\(Alert\)/);
  assert.equal(warmSum.color, '#fbbf24');
  assert.match(warmSum.text, /\(Warm\)/);
  assert.equal(nomSum.color, '#93c5fd');
  assert.match(nomSum.text, /\(Nominal\)/);
  assert.ok(alertSum.text.length <= 42 && warmSum.text.length <= 42 && nomSum.text.length <= 42);

  const normCargo = formatWorkshopCargoSummary({ totalMassKg: 25_000, maxCapacityKg: 100_000 }, { deltaVMS: 12_400, ispS: 1835 });
  assert.equal(normCargo.overCap, false);
  assert.equal(normCargo.color, '');
  assert.match(normCargo.text, /Isp 1835s/);
  assert.ok(normCargo.text.length <= 54);

  const overCargo = formatWorkshopCargoSummary({ totalMassKg: 122_360, maxCapacityKg: 98_110 }, { deltaVMS: 38_400, ispS: 1835 });
  assert.equal(overCargo.overCap, true);
  assert.equal(overCargo.color, '#fbbf24');
  assert.match(overCargo.text, /\(OVER\)/);
  assert.ok(overCargo.title.includes('Aluminum Cargo Hopper'));
  assert.ok(overCargo.text.length <= 48);
});

test('filterWorkshopBlueprints filters all, ready, eng, and ops categories cleanly', () => {
  const items = [
    { bp: { id: 'p', category: 'Propulsion' }, preview: { affordable: true } },
    { bp: { id: 'th', category: 'Thermal' }, preview: { affordable: false } },
    { bp: { id: 'pw', category: 'Power' }, preview: { affordable: true } },
    { bp: { id: 'hv', category: 'Harvesting' }, preview: { affordable: false } },
    { bp: { id: 'st', category: 'Storage' }, preview: { affordable: true } },
    { bp: { id: 'net', category: 'Network' }, preview: { affordable: false } },
    { bp: { id: 'rep', category: 'Replication' }, preview: { affordable: false } }
  ];
  assert.equal(filterWorkshopBlueprints(items, 'all').length, 7);
  assert.deepEqual(filterWorkshopBlueprints(items, 'ready').map((x) => x.bp.id), ['p', 'pw', 'st']);
  assert.deepEqual(filterWorkshopBlueprints(items, 'eng').map((x) => x.bp.id), ['p', 'th', 'pw']);
  assert.deepEqual(filterWorkshopBlueprints(items, 'ops').map((x) => x.bp.id), ['hv', 'st', 'net', 'rep']);
});

test('formatPresetCapabilityLine formats all 4 ship class refits concisely with MW/kW units', () => {
  assert.equal(formatPresetCapabilityLine(null), '');
  for (const pr of VNPROBE_SHIP_PRESETS) {
    const caps = deriveProbeCapabilitiesFromAssembly(createPresetShipAssembly(pr.id), { localSolarFluxWM2: 1361 });
    const line = formatPresetCapabilityLine(caps);
    assert.ok(line.length <= 44, `${pr.id} spec line too long (${line.length}): ${line}`);
    assert.match(line, /kN · .* · \d+ t bay$/);
    if (pr.id === 'fusion-tug') assert.match(line, /MW/);
    else assert.match(line, /kW/);
  }
});

test('formatSelectedPartTransformLine displays compact pos, BOM mass, normalized yaw, and full tooltip', () => {
  const part = { id: 'wing', material: 'Si', pos: [1.52, 0.39, -0.58], rotDeg: [0, -45, 0], scale: [0.55, 0.04, 0.25] };
  const bom = computePrimitiveElementalBom(part, 0);
  const tf = formatSelectedPartTransformLine(part, bom);
  assert.match(tf.text, /^Pos \[1\.52,0\.39,-0\.58\] · .+ · Y 315°$/);
  assert.ok(tf.text.length <= 42, `Expected <=42 chars, got ${tf.text.length}: ${tf.text}`);
  assert.match(tf.title, /Half-Extents \[0\.55, 0\.04, 0\.25\] m/);
  assert.match(tf.title, /Rot \[0°, 315°, 0°\]/);
  assert.match(tf.title, /\(Si\)$/);

  const wrap = formatSelectedPartTransformLine({ pos: [0, 0, 0], rotDeg: [0, 360, 0], scale: [0.2, 0.2, 0.2] });
  assert.equal(wrap.text, 'Pos [0.00,0.00,0.00] · Y 0°');
});
