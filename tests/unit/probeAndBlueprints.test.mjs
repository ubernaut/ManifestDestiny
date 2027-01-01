import test from 'node:test';
import assert from 'node:assert/strict';
import { compileWorkshopAssembly } from '@ulg/src/runtime/unified/workshopAssemblyCompiler.js';
import {
  VNPROBE_MODULE_BLUEPRINTS,
  VNPROBE_SHIP_PRESETS,
  appendBlueprintToAssembly,
  computeAssemblyAftNozzleOffsetM,
  computeAssemblyBowOffsetM,
  computeBlueprintBom,
  createPresetShipAssembly,
  createStarterVnProbeAssembly,
  deriveProbeCapabilitiesFromAssembly
} from '../../src/workshop/vnProbeBlueprints.js';
import { computeAssemblyElementalBom } from '../../src/sim/resourceEconomy.js';
import { formatWorkshopMassBreakdown } from '../../src/workshop/workshopUiController.js';
import {
  createElementalInventory,
  derivePlanetaryElementalProfile
} from '../../src/sim/resourceEconomy.js';
import {
  clampProbeSpeedRelativeToBody,
  createProbeState,
  stepProbeHeadingYaw,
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

test('assembly aft-nozzle and bow offsets match exact rotated part bounds across presets', () => {
  const cases = [
    ['starter', createStarterVnProbeAssembly(), 1.44, 1.23],
    ['deep-core-harvester', createPresetShipAssembly('deep-core-harvester'), 1.44, 1.50],
    ['fusion-tug', createPresetShipAssembly('fusion-tug'), 1.68, 1.15],
    ['alon-recon-scout', createPresetShipAssembly('alon-recon-scout'), 0.84, 1.00],
    ['surface-geology-lander', createPresetShipAssembly('surface-geology-lander'), 0.88, 0.88]
  ];
  for (const [label, asm, expAft, expBow] of cases) {
    assert.ok(Math.abs(computeAssemblyAftNozzleOffsetM(asm) - expAft) < 1e-6, `${label} aft offset`);
    assert.ok(Math.abs(computeAssemblyBowOffsetM(asm) - expBow) < 1e-6, `${label} bow offset`);
  }
  assert.equal(computeAssemblyAftNozzleOffsetM(null), 1.12);
  assert.equal(computeAssemblyBowOffsetM(null), 1.05);
});

test('stepProbeHeadingYaw wraps shortest arc, Hohmann flips 180°, and mining bow-locks target', () => {
  const nearSeam = stepProbeHeadingYaw(Math.PI - 0.1, -Math.PI + 0.1, 0.1, 9.0);
  assert.ok(nearSeam > Math.PI - 0.1, `Expected shortest arc crossing +PI, got ${nearSeam}`);
  const converged = stepProbeHeadingYaw(0, Math.PI / 2, 2.0, 9.0);
  assert.ok(Math.abs(converged - Math.PI / 2) < 1e-4);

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

  let earlyVelAlign = null;
  let lateVelAlign = null;
  let steps = 0;
  while (probe.autopilotApproach && steps < 400) {
    stepProbePhysics(probe, bodies, caps, { inertialDamper: true }, 0.05);
    const prog = probe.transferPlan ? probe.transferPlan.elapsedS / probe.transferPlan.durationS : 1;
    const hSpd = Math.hypot(probe.velMS[0], probe.velMS[2]);
    if (hSpd > 1e-3) {
      const velYaw = Math.atan2(probe.velMS[0], probe.velMS[2]);
      if (prog > 0.15 && prog < 0.25 && earlyVelAlign === null) earlyVelAlign = Math.cos(probe.headingYaw - velYaw);
      if (prog > 0.78 && prog < 0.88 && lateVelAlign === null) lateVelAlign = Math.cos(probe.headingYaw - velYaw);
    }
    steps += 1;
  }
  assert.equal(probe.headingInitialized, true);
  assert.ok(earlyVelAlign !== null && lateVelAlign !== null);
  assert.ok(earlyVelAlign > 0.9, `Expected prograde bow alignment before midpoint, got ${earlyVelAlign}`);
  assert.ok(lateVelAlign < -0.9, `Expected retrograde bow alignment after midpoint, got ${lateVelAlign}`);

  // Radial transfer confirms exact ~180° inertial Expanse flip-and-burn reversal
  const radialTarget = { id: 'rad', isStar: false, massKg: M_EARTH_KG, radiusM: R_EARTH_M, posM: [1.4 * AU_M, 0, 0], velMS: [0, 0, 0] };
  const radialProbe = createProbeState({ posM: [AU_M, 0, 0], velMS: [0, 0, 0], targetBodyId: 'rad' });
  radialProbe.autopilotApproach = true;
  let rEarlyYaw = null;
  let rLateYaw = null;
  for (let i = 0; i < 400 && radialProbe.autopilotApproach; i += 1) {
    stepProbePhysics(radialProbe, [bodies[0], radialTarget], caps, { inertialDamper: true }, 0.05);
    const prog = radialProbe.transferPlan ? radialProbe.transferPlan.elapsedS / radialProbe.transferPlan.durationS : 1;
    if (prog > 0.15 && prog < 0.25 && rEarlyYaw === null) rEarlyYaw = radialProbe.headingYaw;
    if (prog > 0.8 && prog < 0.9 && rLateYaw === null) rLateYaw = radialProbe.headingYaw;
  }
  assert.ok(rEarlyYaw !== null && rLateYaw !== null);
  assert.ok(Math.cos(rEarlyYaw - rLateYaw) < -0.99, `Expected ~180° radial flip-and-burn (${rEarlyYaw} vs ${rLateYaw})`);

  // Coasting mining bow-locks onto targetBody
  probe.posM = [-1.4 * AU_M + 2e7, 0, 0];
  probe.miningActive = true;
  probe.headingInitialized = false;
  stepProbePhysics(probe, bodies, caps, { inertialDamper: true }, 0.05);
  assert.ok(Math.cos(probe.headingYaw - Math.atan2(-2e7, 0)) > 0.99, 'Expected bow to aim straight at mining target');
});

test('deriveProbeCapabilitiesFromAssembly massBreakdown conserves mass across starter and all 4 ship presets', () => {
  const specs = [
    ['starter', createStarterVnProbeAssembly(), false],
    ...VNPROBE_SHIP_PRESETS.map((p) => [p.id, createPresetShipAssembly(p.id), p.id !== 'fusion-tug'])
  ];
  for (const [label, asm, expectPayload] of specs) {
    const bom = computeAssemblyElementalBom(asm);
    const caps = deriveProbeCapabilitiesFromAssembly(asm);
    const mb = caps.massBreakdown;
    assert.ok(mb, `Missing massBreakdown for ${label}`);
    const sumKg = mb.structureKg + mb.propulsionKg + mb.powerThermalKg + mb.payloadKg;
    assert.ok(Math.abs(sumKg - bom.totalMassKg) < 1e-6, `${label} mass sum ${sumKg} != ${bom.totalMassKg}`);
    assert.ok(Math.abs(mb.totalKg - bom.totalMassKg) < 1e-6, `${label} totalKg mismatch`);
    assert.ok(mb.structureKg > 0, `${label} expected structureKg > 0`);
    assert.ok(mb.propulsionKg > 0, `${label} expected propulsionKg > 0`);
    assert.ok(mb.powerThermalKg > 0, `${label} expected powerThermalKg > 0`);
    if (expectPayload) {
      assert.ok(mb.payloadKg > 0, `${label} expected payloadKg > 0`);
    }
    const fmt = formatWorkshopMassBreakdown(mb);
    assert.ok(fmt.legend.length <= 44, `${label} legend too long (${fmt.legend.length}): ${fmt.legend}`);
    assert.equal(fmt.segments.length, 4);
    assert.ok(fmt.title.includes('Structure') && fmt.title.includes('Propulsion') && fmt.title.includes('Power/Rad') && fmt.title.includes('Payload'));
  }
});

test('stepProbePhysics collision bounce is Galilean-invariant against fast-orbiting planets', () => {
  const star = { id: 'star', isStar: true, massKg: M_SUN_KG, radiusM: 6.96e8, posM: [0, 0, 0], velMS: [0, 0, 0] };
  const earth = { id: 'earth', isStar: false, massKg: M_EARTH_KG, radiusM: R_EARTH_M, posM: [AU_M, 0, 0], velMS: [30_000, 0, 0] };
  const caps = deriveProbeCapabilitiesFromAssembly(createStarterVnProbeAssembly());
  const minD = R_EARTH_M * 1.18;

  // Case 1: Co-moving probe just inside 1.18 R shell -> pushed out cleanly without 60 km/s catapult
  const comoving = createProbeState({
    posM: [AU_M + R_EARTH_M * 1.10, 0, 0],
    velMS: [30_000, 0, 0],
    targetBodyId: 'earth'
  });
  stepProbePhysics(comoving, [star, earth], caps, { coOrbitWithTarget: true }, 0.01);
  const dist1 = Math.hypot(comoving.posM[0] - earth.posM[0], comoving.posM[1] - earth.posM[1], comoving.posM[2] - earth.posM[2]);
  assert.ok(dist1 >= minD - 1, `Expected probe pushed to >= 1.18 R (${minD}), got ${dist1}`);
  const rel1 = Math.hypot(comoving.velMS[0] - 30_000, comoving.velMS[1], comoving.velMS[2]);
  assert.ok(rel1 < 50, `Expected gentle co-moving bounce (<50 m/s rel), got ${rel1}`);

  // Case 2: Probe approaching at -400 m/s relative to moving planet -> bounces at +60 m/s (0.15 restitution)
  const impact = createProbeState({
    posM: [AU_M + R_EARTH_M * 1.10, 0, 0],
    velMS: [29_600, 0, 0],
    targetBodyId: 'earth'
  });
  stepProbePhysics(impact, [star, earth], caps, { coOrbitWithTarget: true }, 0.001);
  const relX = impact.velMS[0] - 30_000;
  assert.ok(Math.abs(relX - 60) < 1.0, `Expected +60 m/s relative rebound (0.15 restitution), got ${relX}`);

  // Case 3: Stationary-planet co-orbit frame lock holds deployed probe steady instead of 30 km/s catapult
  const standOff = createProbeState({
    posM: [AU_M + R_EARTH_M * 2.5, 0, 0],
    velMS: [30_000, 0, 0],
    targetBodyId: 'earth'
  });
  for (let i = 0; i < 20; i += 1) {
    stepProbePhysics(standOff, [star, earth], caps, { coOrbitWithTarget: true, inertialDamper: true }, 0.05);
  }
  const driftM = Math.hypot(standOff.posM[0] - (AU_M + R_EARTH_M * 2.5), standOff.posM[1], standOff.posM[2]);
  assert.ok(driftM < 50, `Expected probe held steady in co-orbit frame (<50m drift), got ${driftM.toFixed(1)} m`);
});

test('deriveProbeCapabilitiesFromAssembly credits Thorium nuclear power in Power/Rad mass bucket', () => {
  const base = createStarterVnProbeAssembly();
  const baseCaps = deriveProbeCapabilitiesFromAssembly(base);
  const withTh = {
    ...base,
    parts: [
      ...base.parts,
      {
        id: 'th-cell',
        name: 'Thorium Thermal Cell',
        shape: 'Cylinder',
        material: 'Th',
        pos: [0, -0.5, 0],
        rotDeg: [0, 0, 0],
        scale: [0.16, 0.22, 0.16],
        weldGroupId: 'vnprobe-frame',
        tempK: 520
      }
    ]
  };
  const bom = computeAssemblyElementalBom(withTh);
  const thCaps = deriveProbeCapabilitiesFromAssembly(withTh);
  assert.ok(thCaps.nuclearPowerW >= 40_000, `Expected Thorium nuclearPowerW >= 40kW, got ${thCaps.nuclearPowerW}`);
  assert.ok(thCaps.massBreakdown.powerThermalKg > baseCaps.massBreakdown.powerThermalKg);
  const sumKg = thCaps.massBreakdown.structureKg + thCaps.massBreakdown.propulsionKg + thCaps.massBreakdown.powerThermalKg + thCaps.massBreakdown.payloadKg;
  assert.ok(Math.abs(sumKg - bom.totalMassKg) < 1e-6);
});
