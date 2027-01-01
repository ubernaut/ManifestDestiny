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
  clampProbeSpeedRelativeToBody,
  createProbeState,
  stepProbePhysics,
  stepResourceHarvesting
} from '../../src/sim/probePhysics.js';
import { computeProbeOrbitalTelemetry } from '../../src/core/orbitalTelemetry.js';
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

test('Hohmann transfer autopilot clears star, flips prograde to retrograde, and circularizes on arrival', () => {
  const bodies = [
    { id: 'star', isStar: true, massKg: M_SUN_KG, radiusM: 6.96e8, posM: [0, 0, 0], velMS: [0, 0, 0] },
    { id: 'target', isStar: false, massKg: M_EARTH_KG, radiusM: R_EARTH_M, posM: [-1.4 * AU_M, 0, 0], velMS: [0, 0, -25_160] }
  ];
  const caps = deriveProbeCapabilitiesFromAssembly(createStarterVnProbeAssembly());
  const probe = createProbeState({
    posM: [AU_M, 0, 0],
    velMS: [0, 0, 29_780],
    targetBodyId: 'target'
  });
  probe.autopilotApproach = true;

  let minStarDist = Infinity;
  let earlyAlign = 0;
  let lateAlign = 0;
  let steps = 0;
  while (probe.autopilotApproach && steps < 400) {
    const prevPos = [...probe.posM];
    stepProbePhysics(probe, bodies, caps, { inertialDamper: true }, 0.05);
    minStarDist = Math.min(minStarDist, Math.hypot(probe.posM[0], probe.posM[2]));
    const prog = probe.transferPlan ? probe.transferPlan.elapsedS / probe.transferPlan.durationS : 1;
    const dx = probe.posM[0] - prevPos[0];
    const dy = probe.posM[1] - prevPos[1];
    const dz = probe.posM[2] - prevPos[2];
    const stepLen = Math.hypot(dx, dy, dz);
    if (stepLen > 1e-3) {
      const align = (probe.thrustDir[0] * dx + probe.thrustDir[1] * dy + probe.thrustDir[2] * dz) / stepLen;
      if (prog > 0.1 && prog < 0.2 && earlyAlign === 0) earlyAlign = align;
      if (prog > 0.7 && prog < 0.8 && lateAlign === 0) lateAlign = align;
    }
    steps += 1;
  }

  assert.equal(probe.autopilotApproach, false);
  assert.equal(probe.freeOrbit, true);
  assert.equal(probe.transferPlan, null);
  assert.ok(minStarDist > 0.7 * AU_M, `Expected star clearance > 0.7 AU, got ${minStarDist / AU_M} AU`);
  assert.ok(earlyAlign > 0.9 && lateAlign < -0.9, `Expected thrust flip prograde->retrograde (${earlyAlign} vs ${lateAlign})`);
  const ot = computeProbeOrbitalTelemetry(probe, bodies[1]);
  assert.ok(ot && ot.eccentricity < 0.01, `Expected circular arrival orbit e<0.01, got ${ot?.eccentricity}`);

  // Verify safe cancellation clamp
  probe.velMS = [1e6, 0, -25_160];
  clampProbeSpeedRelativeToBody(probe, bodies[1], 25_000);
  const relSpeed = Math.hypot(probe.velMS[0] - bodies[1].velMS[0], probe.velMS[1] - bodies[1].velMS[1], probe.velMS[2] - bodies[1].velMS[2]);
  assert.ok(relSpeed <= 25_000 + 1e-6);
});
