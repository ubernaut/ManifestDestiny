import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveWorkshopMaterial } from '@ulg/src/runtime/unified/workshopMaterialPhysics.js';
import {
  deriveGalaxyEnvironmentFromCosmicContext,
  deriveStarSystemFromGalacticLocation,
  synthesizeNebularPlanetarySystem
} from '@ulg/src/runtime/astrophysics/causalNebularSystemGenerator.js';
import { COSMIC_STATE_AT_16_GYR, UNIVERSE_SEED } from '../../src/core/universeConstants.js';
import {
  commitResourceGatedAssemblyMutation,
  computeAssemblyBomDelta,
  computePrimitiveElementalBom,
  createElementalInventory,
  derivePlanetaryElementalProfile
} from '../../src/sim/resourceEconomy.js';

test('computePrimitiveElementalBom matches rhoSolid * V and ignores densityKgM3 spoofing', () => {
  const feMat = resolveWorkshopMaterial('Fe');
  const normal = computePrimitiveElementalBom({
    id: 'iron-box',
    shape: 'Box',
    material: 'Fe',
    scale: [0.5, 0.5, 0.5] // 1m x 1m x 1m = 1 m^3
  });
  const spoofed = computePrimitiveElementalBom({
    id: 'iron-box',
    shape: 'Box',
    material: 'Fe',
    scale: [0.5, 0.5, 0.5],
    densityKgM3: 1.0 // Attempted cheat
  });

  assert.ok(Math.abs(normal.volumeM3 - 1.0) < 1e-6, `Expected 1 m^3, got ${normal.volumeM3}`);
  assert.ok(Math.abs(normal.structuralMassKg - feMat.rhoSolid) / feMat.rhoSolid < 1e-4);
  assert.equal(spoofed.structuralMassKg, normal.structuralMassKg, 'densityKgM3 override must not bypass crafting cost');
  assert.ok(Math.abs(normal.elementsKg.Fe - normal.structuralMassKg) < 1e-6);
});

test('splits compound stoichiometry (SiO2, Nd2Fe14B, UO2, H2O) accurately and conserves mass', () => {
  const sio2 = computePrimitiveElementalBom({ id: 'q', shape: 'Box', material: 'SiO2', scale: [0.2, 0.2, 0.2] });
  const siSum = (sio2.elementsKg.Si || 0) + (sio2.elementsKg.O || 0);
  assert.ok(Math.abs(siSum - sio2.structuralMassKg) / sio2.structuralMassKg < 1e-6);
  // Si (~28.085) vs O2 (~31.999) => O fraction ~0.5326
  const oFrac = sio2.elementsKg.O / sio2.structuralMassKg;
  assert.ok(oFrac > 0.52 && oFrac < 0.55, `Expected O fraction ~0.533 in SiO2, got ${oFrac}`);

  const mag = computePrimitiveElementalBom({ id: 'm', shape: 'Box', material: 'Nd2Fe14B', scale: [0.1, 0.1, 0.1] });
  assert.ok(mag.elementsKg.Nd > 0 && mag.elementsKg.Fe > mag.elementsKg.Nd && mag.elementsKg.B > 0);
  const magSum = mag.elementsKg.Nd + mag.elementsKg.Fe + mag.elementsKg.B;
  assert.ok(Math.abs(magSum - mag.structuralMassKg) / mag.structuralMassKg < 1e-6);

  const uo2 = computePrimitiveElementalBom({ id: 'u', shape: 'Cylinder', material: 'UO2', isotope: 'U-235', scale: [0.1, 0.15, 0.1] });
  assert.ok(uo2.elementsKg.U > 0 && uo2.elementsKg.O > 0);
  assert.ok(uo2.isotopesKg['U-235'] > 0, 'Expected U-235 isotope tracking');

  const h2oTube = computePrimitiveElementalBom({
    id: 't',
    shape: 'Tube',
    material: 'Al',
    scale: [0.2, 0.5, 0.2],
    innerRadiusRatio: 0.7,
    cavityFill: 'h2o'
  });
  assert.ok(h2oTube.cavityMassKg > 0 && h2oTube.elementsKg.H > 0 && h2oTube.elementsKg.O > 0);
});

test('resource-gated mutation strictly blocks unaffordable builds and refunds on deletion', () => {
  const emptyAsm = { schema: 'ulg.workshop.emergent-assembly.v1', id: 'a', name: 'A', environment: 'deep_space', parts: [] };
  const titaniumBox = {
    id: 'ti-plate',
    shape: 'Box',
    material: 'Ti',
    scale: [0.2, 0.2, 0.2],
    pos: [0, 0, 0]
  };
  const nextAsm = { ...emptyAsm, parts: [titaniumBox] };
  const delta = computeAssemblyBomDelta(emptyAsm, nextAsm);
  const needTi = delta.requiredElementsKg.Ti;
  assert.ok(needTi > 100);

  // Short by 10 kg -> strictly rejected, inventory untouched
  const inv = createElementalInventory({ Ti: needTi - 10 }, { maxCapacityKg: 50_000 });
  const failRes = commitResourceGatedAssemblyMutation(inv, emptyAsm, nextAsm);
  assert.equal(failRes.ok, false);
  assert.equal(failRes.assembly, emptyAsm);
  assert.equal(failRes.deficits.length, 1);
  assert.equal(failRes.deficits[0].symbol, 'Ti');
  assert.ok(Math.abs(failRes.deficits[0].missingKg - 10) < 1e-6);
  assert.ok(Math.abs(inv.snapshot().elementsKg.Ti - (needTi - 10)) < 1e-6);

  // Exact top-up -> succeeds and consumes exact kg
  inv.addResources({ Ti: 10 });
  const okRes = commitResourceGatedAssemblyMutation(inv, emptyAsm, nextAsm);
  assert.equal(okRes.ok, true);
  assert.equal(okRes.assembly.parts.length, 1);
  assert.equal(inv.snapshot().elementsKg.Ti || 0, 0);

  // Remove part -> refunds 85%
  const delRes = commitResourceGatedAssemblyMutation(inv, okRes.assembly, emptyAsm, { recycleEfficiency: 0.85 });
  assert.equal(delRes.ok, true);
  assert.ok(Math.abs(inv.snapshot().elementsKg.Ti - needTi * 0.85) < 1e-5);
});

test('derivePlanetaryElementalProfile sums to 1.0 and reflects frost-line chemistry', () => {
  const innerRocky = derivePlanetaryElementalProfile({
    planetClass: 'iron-world',
    tempK: 1100
  }, { metallicityFeH: 0.1, cToO: 0.55 });
  const outerIcy = derivePlanetaryElementalProfile({
    planetClass: 'icy-dwarf',
    tempK: 60
  }, { metallicityFeH: 0.0, cToO: 0.55 });

  const sumInner = Object.values(innerRocky.fractions).reduce((a, b) => a + b, 0);
  const sumOuter = Object.values(outerIcy.fractions).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(sumInner - 1.0) < 1e-9);
  assert.ok(Math.abs(sumOuter - 1.0) < 1e-9);
  assert.ok(innerRocky.fractions.Fe > outerIcy.fractions.Fe, 'Inner iron world must be richer in Fe than outer icy dwarf');
  assert.ok(outerIcy.fractions.H > innerRocky.fractions.H, 'Outer icy dwarf must be richer in volatile H than inner iron world');
  assert.equal(outerIcy.isVolatileRich, true);
  assert.equal(innerRocky.isVolatileRich, false);
});

test('derivePlanetaryElementalProfile consumes real synthesizeNebularPlanetarySystem coalescedComposition fields', () => {
  const galEnv = deriveGalaxyEnvironmentFromCosmicContext({
    cosmicEpoch: COSMIC_STATE_AT_16_GYR,
    regionPosMpc: [12, 0, 8],
    localOverdensity: 1.0,
    tidalSpinLambda: 0.07,
    seed: UNIVERSE_SEED
  });
  const starSys = deriveStarSystemFromGalacticLocation({
    cosmicEpoch: COSMIC_STATE_AT_16_GYR,
    galaxyEnv: galEnv,
    starPosGal: [5.0, 0.05, 1.8],
    popTag: 0.55,
    starIndex: 7,
    seed: UNIVERSE_SEED
  });
  const synthesized = synthesizeNebularPlanetarySystem(starSys);
  const planet = synthesized.catalog.find((b) => !b.isStar && !b.isMinorBody && b.coalescedComposition);
  assert.ok(planet, 'Expected at least one synthesized planet with coalescedComposition');
  const profile = derivePlanetaryElementalProfile(planet, starSys);
  const sum = Object.values(profile.fractions).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(sum - 1.0) < 1e-9);
  assert.ok(profile.condensates.silFrac >= 0 && profile.condensates.h2oFrac >= 0 && profile.condensates.gasEnvFrac >= 0);
});
