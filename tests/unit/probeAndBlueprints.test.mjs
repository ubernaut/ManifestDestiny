import test from 'node:test';
import assert from 'node:assert/strict';
import { compileWorkshopAssembly } from '@ulg/src/runtime/unified/workshopAssemblyCompiler.js';
import {
  VNPROBE_MODULE_BLUEPRINTS,
  appendBlueprintToAssembly,
  computeBlueprintBom,
  createStarterVnProbeAssembly,
  deriveProbeCapabilitiesFromAssembly
} from '../../src/workshop/vnProbeBlueprints.js';
import {
  createElementalInventory,
  derivePlanetaryElementalProfile
} from '../../src/sim/resourceEconomy.js';
import {
  createProbeState,
  stepProbePhysics,
  stepResourceHarvesting
} from '../../src/sim/probePhysics.js';
import { AU_M, M_EARTH_KG, M_SUN_KG, R_EARTH_M } from '../../src/core/universeConstants.js';

test('starter VNProbe and all blueprints compile cleanly under ULG2 Workshop compiler', () => {
  const starter = createStarterVnProbeAssembly();
  const compiled = compileWorkshopAssembly(starter);
  assert.ok(compiled.bodyCount >= 1);
  assert.ok(compiled.subCount === starter.parts.length);

  for (const bp of VNPROBE_MODULE_BLUEPRINTS) {
    const bom = computeBlueprintBom(bp.id);
    assert.ok(bom && bom.totalMassKg > 0, `Blueprint ${bp.id} must have positive BOM mass`);
    const extended = appendBlueprintToAssembly(starter, bp.id);
    const compExt = compileWorkshopAssembly(extended);
    assert.ok(compExt.subCount > compiled.subCount, `Appending ${bp.id} must increase sub-prim count`);
  }
});

test('probe capabilities respond physically to added modules (cargo, thruster, fission core)', () => {
  const starter = createStarterVnProbeAssembly();
  const baseCaps = deriveProbeCapabilitiesFromAssembly(starter);

  const withCargo = appendBlueprintToAssembly(starter, 'cargo-hopper-tank');
  const cargoCaps = deriveProbeCapabilitiesFromAssembly(withCargo);
  assert.ok(cargoCaps.cargoCapacityKg > baseCaps.cargoCapacityKg);
  assert.ok(cargoCaps.totalMassKg > baseCaps.totalMassKg);

  const withThruster = appendBlueprintToAssembly(starter, 'ion-thruster-pod');
  const thrustCaps = deriveProbeCapabilitiesFromAssembly(withThruster);
  assert.ok(thrustCaps.thrustN > baseCaps.thrustN);

  const withFission = appendBlueprintToAssembly(starter, 'fission-power-core');
  const fissionCaps = deriveProbeCapabilitiesFromAssembly(withFission, { localSolarFluxWM2: 5 });
  const baseFarCaps = deriveProbeCapabilitiesFromAssembly(starter, { localSolarFluxWM2: 5 });
  assert.ok(fissionCaps.nuclearPowerW > baseFarCaps.nuclearPowerW);
  assert.ok(fissionCaps.powerW > baseFarCaps.powerW * 5);
});

test('probePhysics applies gravity, thrust, and mass-conserving elemental harvesting', () => {
  const bodies = [
    { id: 'star', massKg: M_SUN_KG, radiusM: 6.96e8, posM: [0, 0, 0], velMS: [0, 0, 0] },
    { id: 'earthlike', massKg: M_EARTH_KG, radiusM: R_EARTH_M, posM: [AU_M, 0, 0], velMS: [0, 0, 29780] }
  ];
  const caps = deriveProbeCapabilitiesFromAssembly(createStarterVnProbeAssembly());
  const probe = createProbeState({
    posM: [AU_M + 1.5e7, 0, 0],
    velMS: [0, 0, 29780],
    targetBodyId: 'earthlike'
  });

  const startPosX = probe.posM[0];
  stepProbePhysics(probe, bodies, caps, { thrustVec: [1, 0, 0], driveScale: 50 }, 1.0);
  assert.ok(probe.posM[0] > startPosX, 'Thrust along +X must accelerate probe outward');

  const inv = createElementalInventory({}, { maxCapacityKg: 50_000 });
  const profile = derivePlanetaryElementalProfile({ planetClass: 'silicate-terrestrial', tempK: 288 });
  const depletions = {};
  const harvest = stepResourceHarvesting(probe, bodies[1], profile, inv, caps, 1.0, {
    harvestRangeM: 1e8,
    depletionsKg: depletions
  });

  assert.equal(harvest.ok, true);
  assert.ok(harvest.extractedKg > 0);
  const invSum = inv.totalMassKg();
  assert.ok(Math.abs(invSum - harvest.extractedKg) < 1e-6, 'Inventory total mass must equal extracted mass');
  assert.ok(Math.abs(depletions.earthlike - harvest.extractedKg) < 1e-6, 'Node depletion must match extracted mass');
});
