import test from 'node:test';
import assert from 'node:assert/strict';
import { computeGalaxySettleFactor } from '../../src/sim/galaxySim.js';
import {
  analyzeSphGeologySnapshot,
  applySiteMineralEnrichment,
  isCryoWorldEffective
} from '../../src/sim/planetaryGeologyEngine.js';
import { GAME_PHASES, createGameStateMachine } from '../../src/core/gameStateMachine.js';
import { createElementalInventory, derivePlanetaryElementalProfile } from '../../src/sim/resourceEconomy.js';
import { createProbeState, stepResourceHarvesting } from '../../src/sim/probePhysics.js';

function makeSyntheticSphGrid(w, h, { ocean = true, volcano = true } = {}) {
  const data = new Float32Array(w * h * 4);
  for (let iy = 0; iy < h; iy += 1) {
    for (let ix = 0; ix < w; ix += 1) {
      const o = (iy * w + ix) * 4;
      const u = ix / w;
      const v = iy / h;
      const elev = ocean ? Math.sin(u * Math.PI * 4) * 0.45 + 0.15 : 0.45 + Math.cos(u * Math.PI * 6) * 0.25;
      const comp = v;
      const isHot = volcano && ((Math.abs(ix - 4) <= 1 && Math.abs(iy - 4) <= 1) || (Math.abs(ix - 20) <= 1 && Math.abs(iy - 10) <= 1));
      const therm = isHot ? 0.92 : 0.12;
      const moist = ocean ? 0.72 : 0.05;
      data[o + 0] = elev;
      data[o + 1] = comp;
      data[o + 2] = therm;
      data[o + 3] = moist;
    }
  }
  return data;
}

test('computeGalaxySettleFactor runs burst, slows monotonically, and settles at 0.0002x', () => {
  assert.equal(computeGalaxySettleFactor(0), 1.0);
  assert.equal(computeGalaxySettleFactor(1.6), 1.0);
  let prev = 1.0;
  for (let t = 1.8; t <= 3.4; t += 0.2) {
    const f = computeGalaxySettleFactor(t);
    assert.ok(f <= prev + 1e-9, `expected monotonic slowdown at t=${t}: ${f} <= ${prev}`);
    prev = f;
  }
  assert.ok(Math.abs(computeGalaxySettleFactor(3.4) - 0.0002) < 1e-6);
  assert.equal(computeGalaxySettleFactor(30.0), 0.0002);
});

test('analyzeSphGeologySnapshot derives tectonics, volcanoes, minerals, and landing sites from SPH grid', () => {
  const w = 32;
  const h = 16;
  const grid = makeSyntheticSphGrid(w, h, { ocean: true, volcano: true });

  const earth = analyzeSphGeologySnapshot({
    geoF32: grid,
    width: w,
    height: h,
    genesisParams: {
      hasOcean: true,
      seaLevelNorm: 0.1,
      tectonicMobility: 0.78,
      radiogenicHeat: 0.85,
      feCoreFrac: 0.30,
      felsicCrustFrac: 0.26,
      tempK: 288
    },
    sphTelemetry: { differentiationIndex: 0.82 },
    bodySpec: { planetClass: 'earth-like', tempK: 288 },
    nebulaEnv: { metallicitySolar: 1.4, cToO: 0.54 }
  });
  assert.equal(earth.fromSphGrid, true);
  assert.equal(earth.tectonicRegime, 'Mobile-Lid Plate Tectonics');
  assert.ok(earth.activeVolcanoCount >= 2);
  assert.ok(earth.minerals.some((m) => m.id === 'olivine'));
  assert.ok(earth.minerals.some((m) => m.id === 'ilmenite'));
  assert.ok(earth.landingSites.length >= 3);
  const minSum = earth.minerals.reduce((s, m) => s + m.fraction, 0);
  assert.ok(Math.abs(minSum - 1.0) < 1e-6);

  const carbon = analyzeSphGeologySnapshot({
    genesisParams: { isCarbonRich: true, cToO: 0.9, feCoreFrac: 0.25, tempK: 420 },
    bodySpec: { planetClass: 'carbon-planet', tempK: 420, cToO: 0.9 },
    nebulaEnv: { cToO: 0.9, metallicitySolar: 1.2 }
  });
  assert.ok(carbon.minerals.some((m) => m.id === 'moissanite'));
  assert.ok(carbon.workshopMaterials.includes('SiC'));

  const cryo = analyzeSphGeologySnapshot({
    genesisParams: { isCryoWorld: true, tempK: 110, tectonicMobility: 0.45 },
    bodySpec: { planetClass: 'icy-moon', tempK: 110 },
    nebulaEnv: { cToO: 0.5, metallicitySolar: 0.8 }
  });
  assert.ok(cryo.minerals.some((m) => m.id === 'water-ice'));
  assert.ok(cryo.volcanoes.every((v) => v.kind === 'Cryovolcanic Plume'));

  assert.equal(isCryoWorldEffective({}, { planetClass: 'carbon-asteroid', tempK: 155 }), false);
  const carbAst = analyzeSphGeologySnapshot({
    genesisParams: { tempK: 155, cToO: 0.55 },
    bodySpec: { planetClass: 'carbon-asteroid', isMinorBody: true, tempK: 155, cToO: 0.55 },
    nebulaEnv: { cToO: 0.55, metallicitySolar: 1.0 }
  });
  assert.ok(carbAst.minerals.some((m) => m.id === 'graphite'));
  assert.ok(carbAst.minerals.some((m) => m.id === 'moissanite'));
  assert.ok(!carbAst.minerals.some((m) => m.id === 'water-ice'));
});

test('applySiteMineralEnrichment boosts target elements while conserving unit sum', () => {
  const base = {
    elements: { Fe: 0.4, Si: 0.3, Ti: 0.1, O: 0.2 }
  };
  const enriched = applySiteMineralEnrichment(base, {
    enrichmentMultipliers: { Ti: 2.0 }
  });
  assert.ok(enriched.elements.Ti > base.elements.Ti);
  const sum = Object.values(enriched.elements).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(sum - 1.0) < 1e-6);

  // Verify real derivePlanetaryElementalProfile (.fractions) gets enriched and boosts live surface Ti yields!
  const realProf = derivePlanetaryElementalProfile({ planetClass: 'volcanic-moon', tempK: 200 });
  const enrichedReal = applySiteMineralEnrichment(realProf, { enrichmentMultipliers: { Ti: 2.4, Fe: 2.0 } });
  assert.ok(enrichedReal.fractions.Ti > realProf.fractions.Ti * 1.4);
  const realSum = Object.values(enrichedReal.fractions).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(realSum - 1.0) < 1e-6);
  assert.ok(Array.isArray(enrichedReal.ranked));
  assert.equal(enrichedReal.ranked.length, Object.keys(enrichedReal.fractions).length);
  assert.ok(enrichedReal.ranked[0].fraction >= enrichedReal.ranked[1].fraction);
  assert.equal(enrichedReal.ranked.find((r) => r.symbol === 'Ti').fraction, enrichedReal.fractions.Ti);

  const body = { id: 'm1', posM: [0, 0, 0], radiusM: 0, massKg: 1e22 };
  const invBase = createElementalInventory({}, { maxCapacityKg: 50_000 });
  const invEnr = createElementalInventory({}, { maxCapacityKg: 50_000 });
  const rBase = stepResourceHarvesting(createProbeState({ posM: [0, 0, 0] }), body, realProf, invBase, { miningRateKgS: 400 }, 1.0, { rateMultiplier: 1.0 });
  const rEnr = stepResourceHarvesting(createProbeState({ posM: [0, 0, 0] }), body, enrichedReal, invEnr, { miningRateKgS: 400 }, 1.0, { rateMultiplier: 3.5 });
  assert.ok(Math.abs(rEnr.extractedKg - rBase.extractedKg * 3.5) < 1e-5);
  assert.ok((rEnr.yieldsKg.Ti || 0) > (rBase.yieldsKg.Ti || 0) * 4.0);
});

test('gameStateMachine supports PLANET_SURFACE landing and Field Workshop round-trip', () => {
  const sm = createGameStateMachine({ phase: GAME_PHASES.PROBE_PLAY, selectedSystemId: 'sys-1', selectedBodyId: 'b-1' });
  sm.transition(GAME_PHASES.PLANET_SURFACE, { selectedBodyId: 'b-1' });
  assert.equal(sm.getState().phase, GAME_PHASES.PLANET_SURFACE);
  sm.transition(GAME_PHASES.WORKSHOP_BUILD);
  sm.transition(GAME_PHASES.PLANET_SURFACE);
  assert.equal(sm.getState().phase, GAME_PHASES.PLANET_SURFACE);
  sm.transition(GAME_PHASES.PROBE_PLAY);
  assert.equal(sm.getState().phase, GAME_PHASES.PROBE_PLAY);
});
