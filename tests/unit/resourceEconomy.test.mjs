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
  computeAssemblyElementalBom,
  computePrimitiveElementalBom,
  createElementalInventory,
  derivePlanetaryElementalProfile,
  formatMassKg,
  recommendMiningTargetsForDeficits
} from '../../src/sim/resourceEconomy.js';
import { createProbeState, stepResourceHarvesting } from '../../src/sim/probePhysics.js';
import { createWorkshopCoreBridge } from '../../src/workshop/workshopCoreBridge.js';
import {
  VNPROBE_SHIP_PRESETS,
  createPresetShipAssembly,
  createStarterVnProbeAssembly
} from '../../src/workshop/vnProbeBlueprints.js';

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

test('derivePlanetaryElementalProfile & harvesting strongly depend on physical body type and gravity well', () => {
  const star = derivePlanetaryElementalProfile({ isStar: true, radiusKm: 696_340, effectiveTempK: 5778 }, {});
  assert.equal(star.extractionMethod, 'solar-plasma');
  assert.ok((star.fractions.H + star.fractions.He) > 0.95);
  assert.equal(star.fractions.Fe || 0, 0);
  assert.equal(star.fractions.Ti || 0, 0);

  const giant = derivePlanetaryElementalProfile({ planetClass: 'gas-giant', radiusKm: 69_911, coalescedComposition: { feFrac: 0.2, gasEnvelopeFrac: 0.8 } }, {});
  assert.equal(giant.extractionMethod, 'gas-scoop');
  assert.ok((giant.fractions.H + giant.fractions.He) > 0.90);
  assert.equal(giant.fractions.Fe || 0, 0);
  assert.equal(giant.fractions.Si || 0, 0);

  const subNep = derivePlanetaryElementalProfile({ planetClass: 'sub-neptune', radiusKm: 18_500, coalescedComposition: { feFrac: 0.35, h2oIceFrac: 0.4, gasEnvelopeFrac: 0.25 } }, {});
  assert.equal(subNep.extractionMethod, 'envelope-skim');
  assert.equal(subNep.fractions.Fe || 0, 0);
  assert.ok(subNep.fractions.H > 0.2 && subNep.fractions.O > 0.2);

  const metalAst = derivePlanetaryElementalProfile({ planetClass: 'metallic-asteroid', isMinorBody: true, radiusKm: 60 }, {});
  const superEarth = derivePlanetaryElementalProfile({ planetClass: 'super-earth', massEarth: 6.0, radiusKm: 9_500 }, {});
  assert.equal(metalAst.extractionMethod, 'metallic-mining');
  assert.ok(metalAst.fractions.Fe > 0.50 && metalAst.fractions.Ti > 0.04);
  assert.ok(metalAst.orbitalRateMultiplier >= 2.0);
  assert.ok(superEarth.orbitalRateMultiplier < 0.65);

  const carbonAst = derivePlanetaryElementalProfile({ planetClass: 'carbon-asteroid', isMinorBody: true, radiusKm: 55 }, {});
  assert.equal(carbonAst.extractionMethod, 'carbide-mining');
  assert.ok(carbonAst.fractions.C > 0.45 && carbonAst.fractions.Si > 0.18);

  const ocean = derivePlanetaryElementalProfile({ planetClass: 'ocean-world', radiusKm: 8_500, coalescedComposition: { feFrac: 0.45, h2oIceFrac: 0.55 } }, {});
  assert.equal(ocean.extractionMethod, 'ocean-skim');
  assert.ok((ocean.fractions.O + ocean.fractions.H) > 0.60);
  assert.ok((ocean.fractions.Fe || 0) < 0.05);

  // Verify live rate multiplier and He-3 fusion isotope extraction in stepResourceHarvesting
  const invAst = createElementalInventory({}, { maxCapacityKg: 50_000 });
  const invSe = createElementalInventory({}, { maxCapacityKg: 50_000 });
  const invGas = createElementalInventory({}, { maxCapacityKg: 50_000 });
  const probe = createProbeState({ posM: [0, 0, 0] });
  const caps = { miningRateKgS: 500 };

  const hAst = stepResourceHarvesting(probe, { id: 'a1', posM: [0, 0, 0], radiusM: 60_000, massKg: 2e18 }, metalAst, invAst, caps, 1.0);
  const hSe = stepResourceHarvesting(probe, { id: 'se1', posM: [0, 0, 0], radiusM: 9.5e6, massKg: 3.6e25 }, superEarth, invSe, caps, 1.0);
  const hGas = stepResourceHarvesting(probe, { id: 'g1', posM: [0, 0, 0], radiusM: 7e7, massKg: 1.9e27 }, giant, invGas, caps, 1.0);
  const invSubNep = createElementalInventory({}, { maxCapacityKg: 50_000 });
  const hSubNep = stepResourceHarvesting(probe, { id: 'sn1', posM: [0, 0, 0], radiusM: 1.85e7, massKg: 1.0e26 }, subNep, invSubNep, caps, 1.0);

  assert.ok(hAst.extractedKg > hSe.extractedKg * 2.0, `Expected metallic asteroid (${hAst.extractedKg}) to harvest >2x faster than Super-Earth (${hSe.extractedKg})`);
  assert.ok((invGas.snapshot().isotopesKg['He-3'] || 0) > 0, 'Gas giant ram-scoop must harvest He-3');
  assert.equal(hGas.extractionMethod, 'gas-scoop');
  assert.ok((invSubNep.snapshot().isotopesKg['He-3'] || 0) > 0, 'Sub-Neptune envelope skim must harvest He-3');
  assert.equal(hSubNep.extractionMethod, 'envelope-skim');

  for (const prof of [star, giant, subNep, metalAst, superEarth, carbonAst, ocean, derivePlanetaryElementalProfile({ planetClass: 'volcanic-moon', tempK: 220 }), derivePlanetaryElementalProfile({ planetClass: 'greenhouse', tempK: 700 }), derivePlanetaryElementalProfile({ planetClass: 'icy-moon', tempK: 110 })]) {
    assert.ok(prof.extractionLabel.length <= 18, `extractionLabel too long for single-line HUD: "${prof.extractionLabel}"`);
  }
});

test('formatMassKg renders trace masses in milligrams without losing 0 g or larger units', () => {
  assert.equal(formatMassKg(0.000076), '76 mg');
  assert.equal(formatMassKg(0.0000001), '1 mg');
  assert.equal(formatMassKg(0), '0 g');
  assert.equal(formatMassKg(-5), '0 g');
  assert.equal(formatMassKg(Number.NaN), '0 g');
  assert.equal(formatMassKg(Infinity), '0 g');
  assert.equal(formatMassKg(0.05), '50 g');
  assert.equal(formatMassKg(12.34), '12.3 kg');
  assert.equal(formatMassKg(2500), '2.50 t');
});

test('recommendMiningTargetsForDeficits ranks non-star sources by fraction * rate multiplier', () => {
  const star = { id: 'star-0', name: 'Sol', isStar: true, elementalProfile: derivePlanetaryElementalProfile({ isStar: true, radiusKm: 696_340, effectiveTempK: 5778 }, {}) };
  const rocky = { id: 'p-1', name: 'Terra', elementalProfile: derivePlanetaryElementalProfile({ planetClass: 'super-earth', massEarth: 4.5, radiusKm: 9_000 }, {}) };
  const carbAst = { id: 'ast-c', name: 'Carbide Belt', elementalProfile: derivePlanetaryElementalProfile({ planetClass: 'carbon-asteroid', isMinorBody: true, radiusKm: 55 }, {}) };
  const metAst = { id: 'ast-m', name: 'Iron Belt', elementalProfile: derivePlanetaryElementalProfile({ planetClass: 'metallic-asteroid', isMinorBody: true, radiusKm: 60 }, {}) };
  const giant = { id: 'p-g', name: 'Jove', elementalProfile: derivePlanetaryElementalProfile({ planetClass: 'gas-giant', radiusKm: 69_911 }, {}) };

  const recs = recommendMiningTargetsForDeficits(
    [
      { symbol: 'C', missingKg: 120 },
      { symbol: 'Ti', missingKg: 80 },
      { symbol: 'He', missingKg: 40 },
      { symbol: 'C', missingKg: 20 } // duplicate symbol ignored
    ],
    [star, rocky, carbAst, metAst, giant]
  );

  assert.equal(recs.length, 3);
  assert.equal(recs[0].symbol, 'C');
  assert.equal(recs[0].bodyId, 'ast-c');
  assert.equal(recs[0].orbitalRateMultiplier, 2.1);
  assert.equal(recs[1].symbol, 'Ti');
  assert.equal(recs[1].bodyId, 'ast-m');
  assert.equal(recs[1].orbitalRateMultiplier, 2.4);
  assert.equal(recs[2].symbol, 'He');
  assert.equal(recs[2].bodyId, 'p-g');
  assert.equal(recs[2].orbitalRateMultiplier, 1.45);
  assert.ok(recs[0].score > 1.0 && recs[1].score > 0.1 && recs[2].score > 0.2);

  // Star fallback only for H/He when no non-star body offers it
  const starOnly = recommendMiningTargetsForDeficits(
    [{ symbol: 'He', missingKg: 5 }, { symbol: 'Fe', missingKg: 5 }],
    [star]
  );
  assert.equal(starOnly.length, 1);
  assert.equal(starOnly[0].symbol, 'He');
  assert.equal(starOnly[0].bodyId, 'star-0');
});

test('all 49 ULG2 materials, 9 blueprints, and 4 ship presets are 100% stoichiometrically harvestable across body classes', () => {
  const bodies = [
    { isStar: true, radiusKm: 696_340, effectiveTempK: 5778 },
    { planetClass: 'gas-giant', radiusKm: 69_911 },
    { planetClass: 'sub-neptune', radiusKm: 18_500 },
    { planetClass: 'metallic-asteroid', isMinorBody: true, radiusKm: 60 },
    { planetClass: 'carbon-asteroid', isMinorBody: true, radiusKm: 55 },
    { planetClass: 'rocky-arid', radiusKm: 6_371, tempK: 288 },
    { planetClass: 'lava-world', radiusKm: 4_800, tempK: 1050 },
    { planetClass: 'ocean-world', radiusKm: 7_800, tempK: 295 },
    { planetClass: 'icy-dwarf', radiusKm: 1_800, tempK: 70 }
  ];
  const harvestable = new Set();
  const metalProf = derivePlanetaryElementalProfile(bodies[3], { feH: 0.2, cToO: 0.55 });
  const rockyProf = derivePlanetaryElementalProfile(bodies[5], { feH: 0.2, cToO: 0.55 });
  for (const b of bodies) {
    const prof = derivePlanetaryElementalProfile(b, { feH: 0.2, cToO: 0.55 });
    for (const sym of Object.keys(prof.fractions)) harvestable.add(sym);
  }

  for (const sym of ['Nb', 'Sn', 'U', 'Pu', 'Be', 'F', 'Zr', 'Th', 'Bi', 'Cd', 'Ag', 'Co', 'Zn', 'Pb', 'Na', 'Cl', 'K']) {
    assert.ok(harvestable.has(sym), `Missing Goldschmidt trace element in harvestable union: ${sym}`);
  }

  const bridge = createWorkshopCoreBridge({ inventory: createElementalInventory() });
  const cat = bridge.getCatalogChoices();
  for (const m of cat.materials) {
    const bom = computePrimitiveElementalBom({ shape: 'Box', material: m.key, scale: [0.2, 0.2, 0.2] });
    for (const sym of Object.keys(bom.elementsKg)) {
      assert.ok(harvestable.has(sym), `Material ${m.key} requires unharvestable element ${sym}`);
    }
  }
  for (const bp of cat.blueprints) {
    for (const p of (bp.parts || [])) {
      const bom = computePrimitiveElementalBom(p);
      for (const sym of Object.keys(bom.elementsKg)) {
        assert.ok(harvestable.has(sym), `Blueprint ${bp.id} requires unharvestable element ${sym}`);
      }
    }
  }
  for (const pr of VNPROBE_SHIP_PRESETS) {
    const bom = computeAssemblyElementalBom(createPresetShipAssembly(pr.id));
    for (const sym of Object.keys(bom.elementsKg)) {
      assert.ok(harvestable.has(sym), `Ship preset ${pr.id} requires unharvestable element ${sym}`);
    }
  }

  // Verify Superconducting Fusion Tug builds cleanly from real metallic asteroid + rocky harvesting
  const inv = createElementalInventory({}, { maxCapacityKg: 350_000 });
  const probe = createProbeState({ posM: [0, 0, 0] });
  const caps = { miningRateKgS: 1000 };
  for (let i = 0; i < 60; i += 1) {
    stepResourceHarvesting(probe, { id: 'm1', posM: [0, 0, 0], radiusM: 60_000, massKg: 2e18 }, metalProf, inv, caps, 1.0);
  }
  for (let i = 0; i < 20; i += 1) {
    stepResourceHarvesting(probe, { id: 'r1', posM: [0, 0, 0], radiusM: 6.371e6, massKg: 6e24 }, rockyProf, inv, caps, 1.0);
  }
  const res = commitResourceGatedAssemblyMutation(
    inv,
    createStarterVnProbeAssembly(),
    createPresetShipAssembly('fusion-tug'),
    { recycleEfficiency: 0.85 }
  );
  assert.equal(res.ok, true, `Expected Fusion Tug refit to succeed, deficits: ${JSON.stringify(res.deficits || [])}`);
});

test('trimExcessCargo sheds bulk elements via water-filling while preserving rare elements and isotopes', () => {
  const inv = createElementalInventory(
    { Fe: 60_000, O: 50_000, Si: 20_000, Au: 50, Nb: 25 },
    { initialIsotopesKg: { 'U-235': 2 }, maxCapacityKg: 100_000 }
  );
  const res = inv.trimExcessCargo(1.0);
  assert.ok(Math.abs(res.jettisonedKg - 30_075) < 1e-3, `Expected 30075 kg shed, got ${res.jettisonedKg}`);
  assert.ok(Math.abs(inv.totalMassKg() - 100_000) < 1e-3);
  const snap = inv.snapshot();
  assert.equal(snap.elementsKg.Si, 20_000);
  assert.equal(snap.elementsKg.Au, 50);
  assert.equal(snap.elementsKg.Nb, 25);
  assert.equal(snap.isotopesKg['U-235'], 2);
  // Water-fill lowers Fe and O equally (from 60k+50k=110k down by 30,075 -> 39,962.5 each)
  assert.ok(Math.abs(snap.elementsKg.Fe - snap.elementsKg.O) < 1e-3);

  const noop = inv.trimExcessCargo(1.0);
  assert.equal(noop.jettisonedKg, 0);
});

test('trimExcessCargo handles NaN targetFraction safely and scales isotopes proportionally when parent element is jettisoned', () => {
  const inv = createElementalInventory(
    { H: 100_000, Fe: 20_000 },
    { initialIsotopesKg: { 'H-2': 16, 'U-235': 2 }, maxCapacityKg: 80_000 }
  );
  const res = inv.trimExcessCargo(Number.NaN);
  assert.ok(Math.abs(res.jettisonedKg - 40_000) < 1e-3);
  const snap = inv.snapshot();
  assert.ok(Math.abs(snap.elementsKg.H - 60_000) < 1e-3);
  assert.equal(snap.elementsKg.Fe, 20_000);
  assert.ok(Math.abs(snap.isotopesKg['H-2'] - 9.6) < 1e-6);
  assert.equal(snap.isotopesKg['U-235'], 2);

  inv.trimExcessCargo(0);
  const cleared = inv.snapshot();
  assert.equal(cleared.totalMassKg, 0);
  assert.equal(cleared.isotopesKg['H-2'], undefined);
  assert.equal(cleared.isotopesKg['U-235'], 2);
});

test('all 10 body classes produce concise single-line harvestActionLabel (<= 14 chars)', () => {
  const cases = [
    { isStar: true, planetClass: 'star', tempK: 5778 },
    { planetClass: 'gas-giant', radiusKm: 70_000, tempK: 165 },
    { planetClass: 'ice-giant', radiusKm: 25_000, tempK: 76 },
    { planetClass: 'metallic-asteroid', radiusKm: 12, tempK: 280 },
    { planetClass: 'carbon-asteroid', radiusKm: 10, tempK: 240 },
    { planetClass: 'icy-dwarf', radiusKm: 1200, tempK: 60 },
    { planetClass: 'ocean-world', radiusKm: 6500, tempK: 290 },
    { planetClass: 'volcanic-world', radiusKm: 4200, tempK: 1200 },
    { planetClass: 'greenhouse-world', radiusKm: 6050, tempK: 735 },
    { planetClass: 'rocky-terrestrial', radiusKm: 6371, tempK: 288 }
  ];
  const seen = new Set();
  for (const spec of cases) {
    const prof = derivePlanetaryElementalProfile(spec, { metallicityFeH: 0.0, cToO: 0.55 });
    assert.ok(prof.harvestActionLabel && prof.harvestActionLabel.length > 0, `Missing label for ${spec.planetClass}`);
    assert.ok(prof.harvestActionLabel.length <= 14, `Label "${prof.harvestActionLabel}" exceeds 14 chars for ${spec.planetClass}`);
    seen.add(prof.harvestActionLabel);
  }
  assert.equal(seen.size, cases.length, 'Expected distinct harvestActionLabel for each of the 10 body classes');
});
