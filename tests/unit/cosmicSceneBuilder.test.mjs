import test from 'node:test';
import assert from 'node:assert/strict';
import { formatFleetReadout, formatProbeThermalDisplay } from '../../src/ui/hudController.js';
import { buildCosmicAndGalaxySceneOverlays } from '../../src/render/cosmicSceneBuilder.js';
import { GAME_PHASES } from '../../src/core/gameStateMachine.js';

test('formatProbeThermalDisplay formats MW/kW/W cleanly with status colors and <= 40 chars', () => {
  const alert = formatProbeThermalDisplay(
    1_041_800,
    { equilibriumTempK: 1405, status: 'Thermal Alert', absorbedSolarW: 4120, wasteHeatW: 1200 },
    { forceN: 1.2e-5, accelMagMS2: 1.4e-8 }
  );
  assert.equal(alert.text, '1.04 MW/m² · 1405 K (Thermal Alert)');
  assert.equal(alert.color, '#ff7b88');
  assert.ok(alert.text.length <= 40, `Expected <= 40 chars, got ${alert.text.length}: ${alert.text}`);
  assert.match(alert.title, /T_hull 1405 K/);

  const warm = formatProbeThermalDisplay(
    4_820,
    { equilibriumTempK: 420, status: 'Warm' },
    null
  );
  assert.equal(warm.text, '4.8 kW/m² · 420 K (Warm)');
  assert.equal(warm.color, '#fbbf24');
  assert.ok(warm.text.length <= 40);

  const nominal = formatProbeThermalDisplay(
    25,
    { equilibriumTempK: 155, status: 'Nominal' },
    null
  );
  assert.equal(nominal.text, '25 W/m² · 155 K (Nominal)');
  assert.equal(nominal.color, '');
  assert.ok(nominal.text.length <= 40);
});

test('formatFleetReadout keeps active mining telemetry single-line and preserves idle format', () => {
  const active = formatFleetReadout({
    count: 1,
    activeMiners: 1,
    totalFleetHarvestedKg: 1370,
    totalHarvestRateKgS: 239
  });
  assert.equal(active, 'Child Probes: 1 · 1.37 t (+239/s)');
  assert.ok(active.includes('Child Probes: 1'));
  assert.ok(active.length <= 40, `Expected <= 40 chars, got ${active.length}: ${active}`);

  const idle = formatFleetReadout({
    count: 0,
    activeMiners: 0,
    totalFleetHarvestedKg: 0,
    totalHarvestRateKgS: 0
  });
  assert.equal(idle, 'Child Probes: 0 (0 mining)');
});

test('buildCosmicAndGalaxySceneOverlays emits Cosmic Web halos, Galaxy markers, arcs, and skybox backdrop', () => {
  const cosmoGalaxies = [
    { id: 'gal-spiral-0', name: 'Helios Arm', isSpiral: true, posMpc: [99, 0, 0] }, // wraps to -1 Mpc (inside sphere)
    { id: 'gal-spiral-far', name: 'Corner Halo', isSpiral: true, posMpc: [48, 48, 48] }, // > boxL * 0.5 corner cull
    { id: 'gal-ellip-0', name: 'Elliptical', isSpiral: false, posMpc: [5, 0, 0] } // skipped unless active
  ];
  const cosmologySim = {
    getBoxLengthMpc: () => 100,
    getResidentBuffer: () => ({ tag: 'cosmo' }),
    getParticleCount: () => 5000,
    getState: () => ({ reached16Gyr: true }),
    getGalaxies: () => cosmoGalaxies
  };
  const stars = {
    'gal-spiral-0:star-0': { id: 'gal-spiral-0:star-0', posGal: [1, 0, 0] },
    'gal-spiral-0:star-1': { id: 'gal-spiral-0:star-1', posGal: [4, 2, -1] }
  };
  const galaxySim = {
    getResidentBuffer: () => ({ tag: 'galaxy' }),
    getBodyCount: () => 8192,
    getStarById: (id) => stars[id] || null
  };

  const out = buildCosmicAndGalaxySceneOverlays({
    currentWeights: { cosmo: 0.8, galaxy: 0.9, galaxySkyBackdrop: 0.5 },
    phase: GAME_PHASES.GALAXY_SELECT,
    cam: { chartScaleM: 1e20, log10SpanM: 21.0 },
    cState: { progress: 1.0 },
    cosmologySim,
    cosmoFocusMpc: [0, 0, 0],
    activeGalaxy: { id: 'gal-spiral-0' },
    galaxySim,
    galaxyFocusPos: [0, 0, 0],
    lastPickedMote: { id: 'gal-spiral-0:star-0', index: 0, systemName: 'Norma-367', spectral: 'M3V', posGal: [1, 0, 0] },
    hoverMote: { index: 1, spectral: 'G2V', posGal: [4, 2, -1] },
    netSnap: {
      countsByGalaxy: { 'gal-spiral-0': 3 },
      countsBySystem: { 'gal-spiral-0:star-0': 2, 'other-gal:star-0': 1 },
      claims: {
        c1: { galaxyId: 'gal-spiral-0', systemId: 'gal-spiral-0:star-0', claimedAtMs: 100 },
        c2: { galaxyId: 'gal-spiral-0', systemId: 'gal-spiral-0:star-1', claimedAtMs: 200 }
      }
    },
    cmbNorm: 0.1
  });

  // Cosmic Web cloud + Galaxy cloud + Skybox backdrop cloud
  assert.equal(out.particleClouds.length, 3);
  assert.equal(out.particleClouds[0].mode, 0);
  assert.equal(out.particleClouds[1].mode, 1);
  assert.equal(out.particleClouds[2].isBackdrop, true);

  // Spherical wrap & culling on Cosmic Web halos
  assert.equal(out.projectedHalos.length, 1);
  assert.equal(out.projectedHalos[0].id, 'gal-spiral-0');
  assert.equal(out.projectedHalos[0].playerCount, 3);
  assert.ok(out.projectedHalos[0].posChart[0] < 0, 'Expected periodic wrap of 99 Mpc -> -1 Mpc');

  // Galaxy markers & colony wavefront arcs
  assert.equal(out.selectedMoteMarker.label, 'Norma-367');
  assert.equal(out.hoverMoteMarker.spectral, 'G2V');
  assert.equal(out.peerMoteMarkers.length, 1);
  assert.equal(out.peerMoteMarkers[0].count, 2);
  assert.equal(out.colonyArcVerts.length, 18 * 14);
});
