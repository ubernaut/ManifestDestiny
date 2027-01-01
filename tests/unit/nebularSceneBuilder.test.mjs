import test from 'node:test';
import assert from 'node:assert/strict';
import { buildNebularSceneOverlays } from '../../src/render/nebularSceneBuilder.js';
import { computeNebularDiskAgeMyr } from '../../src/sim/nebularGenesisSim.js';
import { createAudioSynth } from '../../src/ui/audioSynth.js';
import {
  formatGalaxyMorphologyLabel,
  formatGalaxySettleLabel,
  formatNebularStageLine,
  formatNebularStatsLine,
  formatNebularStatsTooltip,
  formatProbeThermalDisplay
} from '../../src/ui/hudController.js';

test('buildNebularSceneOverlays builds disk cloud, MHD jets, corona glow, proto-planets, and snow line', () => {
  const nebularSim = {
    getStarSystem: () => ({ stars: [{ effectiveTempK: 4200 }] }),
    getMhdJetAlpha: () => 0.85,
    getMhdJetsBuffer: () => ({ tag: 'mhd' }),
    getMhdTracerCount: () => 1024,
    getRenderSpheres: () => [
      { pos: [0, 0, 0], radius: 0.4, color0: [1, 0.8, 0.5], color1: [1, 0.5, 0.2], kind: 0, atm: 0 },
      { pos: [2, 0, 0], radius: 0.1, color0: [0.6, 0.5, 0.4], color1: [0.3, 0.2, 0.2], kind: 1, atm: 0 }
    ]
  };
  const activeNeb = {
    getState: () => ({ rMaxStableAu: 12, progress: 0.7, snowLineAu: 2.5 }),
    getLinearAuBlend: () => 0.35,
    getResidentParcelsBuffer: () => ({ tag: 'neb' }),
    getParcelCount: () => 4096
  };
  const res = buildNebularSceneOverlays({
    activeNeb,
    residualNebulaSim: null,
    nebularSim,
    currentWeights: { nebula: 0.9 },
    cam: { chartScaleM: 1e11, log10SpanM: 12.2, focusWorldM: [0, 0, 0] },
    starVisualColorFn: () => [1, 0.7, 0.4],
    buildOrbitRingVertsFn: (r) => new Array(14).fill(r)
  });

  assert.equal(res.particleClouds.length, 2);
  assert.equal(res.particleClouds[0].mode, 2);
  assert.equal(res.particleClouds[0].aux0, 0.35);
  assert.equal(res.particleClouds[1].mode, 4);
  assert.equal(res.spheres.length, 2);
  assert.equal(res.spheres[0].emissive, 1.45);
  assert.ok(res.nebulaCoreGlow && res.nebulaCoreGlow.alpha > 0.7);
  assert.equal(res.snowLineVerts.length, 42);
});

test('buildNebularSceneOverlays sets linearAuBlend=1 for residual nebula without active nebularSim', () => {
  const activeNeb = {
    getState: () => ({ rMaxStableAu: 10, progress: 1.0, snowLineAu: 2.5 }),
    getLinearAuBlend: () => 0.5,
    getResidentParcelsBuffer: () => ({ tag: 'res' }),
    getParcelCount: () => 2048
  };
  const res = buildNebularSceneOverlays({
    activeNeb,
    residualNebulaSim: activeNeb,
    nebularSim: null,
    currentWeights: { nebula: 0.4 },
    cam: { chartScaleM: 1e11, log10SpanM: 12.5, focusWorldM: [0, 0, 0] },
    starVisualColorFn: () => [1, 1, 1],
    buildOrbitRingVertsFn: () => []
  });
  assert.equal(res.particleClouds.length, 1);
  assert.equal(res.particleClouds[0].aux0, 1.0);
  assert.equal(res.spheres.length, 0);
  assert.equal(res.nebulaCoreGlow, null);
  assert.equal(res.snowLineVerts.length, 0);
});

test('formatProbeThermalDisplay renders cool-blue Umbra and Penumbra eclipse states cleanly', () => {
  const umbra = formatProbeThermalDisplay(
    0,
    { equilibriumTempK: 118, status: 'Nominal' },
    { forceN: 0, accelMagMS2: 0 },
    { inUmbra: true, inPenumbra: false, eclipsedFrac: 1, occluderName: 'Aurelia-395 b' }
  );
  assert.equal(umbra.text, '0 W/m² · 118 K (Umbra)');
  assert.equal(umbra.color, '#93c5fd');
  assert.ok(umbra.text.length <= 40);
  assert.match(umbra.title, /Eclipsed by Aurelia-395 b/);

  const pen = formatProbeThermalDisplay(
    520,
    { equilibriumTempK: 225, status: 'Nominal' },
    { forceN: 1e-6, accelMagMS2: 1e-9 },
    { inUmbra: false, inPenumbra: true, eclipsedFrac: 0.62, occluderName: 'Jove' }
  );
  assert.equal(pen.text, '520 W/m² · 225 K (Eclipse 62%)');
  assert.equal(pen.color, '#93c5fd');
  assert.ok(pen.text.length <= 40);
  assert.match(pen.title, /Partial eclipse by Jove \(62%\)/);
});

test('computeNebularDiskAgeMyr scales XUV photoevaporation lifetime with stellar mass', () => {
  const sol0 = computeNebularDiskAgeMyr(0, 1.0);
  const solMid = computeNebularDiskAgeMyr(0.5, 1.0);
  const solEnd = computeNebularDiskAgeMyr(1.0, 1.0);
  assert.ok(Math.abs(sol0.diskLifetimeMyr - 5.0) < 1e-6);
  assert.ok(Math.abs(sol0.diskAgeMyr - 0.05) < 1e-6);
  assert.ok(solMid.diskAgeMyr > sol0.diskAgeMyr && solMid.diskAgeMyr < solEnd.diskAgeMyr);
  assert.ok(Math.abs(solEnd.diskAgeMyr - solEnd.diskLifetimeMyr) < 1e-6);

  const mDwarf = computeNebularDiskAgeMyr(1.0, 0.25);
  const aStar = computeNebularDiskAgeMyr(1.0, 2.5);
  assert.ok(mDwarf.diskLifetimeMyr > solEnd.diskLifetimeMyr);
  assert.ok(aStar.diskLifetimeMyr < solEnd.diskLifetimeMyr);
});

test('formatNebularStageLine, formatNebularStatsTooltip, and formatGalaxySettleLabel stay compact and accurate', () => {
  const stLine = formatNebularStageLine({ diskAgeMyr: 1.42, stageLabel: 'Condensation & 170 K Frost Line' });
  assert.equal(stLine, 't = 1.42 Myr · Condensation & 170 K Frost Line');
  assert.equal(formatNebularStageLine({ stageLabel: 'Fallback Stage' }), 'Fallback Stage');

  const tip = formatNebularStatsTooltip({ snowLineAu: 2.5, rMinStableAu: 0.14, rMaxStableAu: 24.0, diskLifetimeMyr: 5.0 });
  assert.match(tip, /Tar \(425 K\): 0\.40 AU/);
  assert.match(tip, /H₂O Snow \(170 K\): 2\.50 AU/);
  assert.match(tip, /CO₂ Ice \(75 K\): 12\.85 AU/);
  assert.match(tip, /Stable Disk 0\.14–24\.0 AU/);
  assert.match(tip, /XUV Disk Lifetime ~5\.0 Myr/);

  const frozen = formatGalaxySettleLabel({ frozen: true, settled: true, progress: 1 });
  assert.equal(frozen, 'Galaxy frozen · pick any mote');
  assert.match(frozen, /frozen/);
  assert.ok(frozen.length <= 30);

  const settled = formatGalaxySettleLabel({ frozen: false, settled: true, progress: 1 });
  assert.equal(settled, 'Galaxy slow drift (0.06×)');
  assert.ok(settled.length <= 30);

  const settling = formatGalaxySettleLabel({ frozen: false, settled: false, progress: 0.42 });
  assert.equal(settling, 'Spiral arms settling (42%)…');
  assert.ok(settling.length <= 30);

  assert.equal(
    formatNebularStatsLine({ snowLineAu: 2.64, parcelCount: 4096, planetCandidateCount: 3, timeScale: 1 }),
    'Snow 2.64 AU · 4096 parcels · 3 cores · 1×'
  );
  assert.equal(
    formatNebularStatsLine({ snowLineAu: 1.5, parcelCount: 2048, planetCandidateCount: 4, timeScale: 0 }),
    'Snow 1.50 AU · 2048 parcels · 4 cores · PAUSED'
  );
});

test('buildNebularSceneOverlays scales starRadiusWorld from active primary star radiusSolar / massSolar', () => {
  const captureRadius = (star) => {
    let got = null;
    const nebularSim = {
      getStarSystem: () => ({ stars: [star] }),
      getMhdJetAlpha: () => 0,
      getMhdJetsBuffer: () => null,
      getMhdTracerCount: () => 0,
      getRenderSpheres: (opts) => {
        got = opts.starRadiusWorld;
        return [];
      }
    };
    const activeNeb = {
      getState: () => ({ rMaxStableAu: 12, progress: 0.5, snowLineAu: 2.5 }),
      getLinearAuBlend: () => 0,
      getResidentParcelsBuffer: () => ({ tag: 'neb' }),
      getParcelCount: () => 1024
    };
    buildNebularSceneOverlays({
      activeNeb,
      residualNebulaSim: null,
      nebularSim,
      currentWeights: { nebula: 1.0 },
      cam: { chartScaleM: 1e10, log10SpanM: 11.2, focusWorldM: [0, 0, 0] },
      starVisualColorFn: () => [1, 1, 1],
      buildOrbitRingVertsFn: () => []
    });
    return got;
  };
  const brightR = captureRadius({ radiusSolar: 2.0, massSolar: 2.2 });
  const dwarfR = captureRadius({ massSolar: 0.4 });
  assert.ok(brightR > dwarfR, `Expected bright star radius (${brightR}) > dwarf (${dwarfR})`);
  assert.ok(Math.abs(brightR - (2.0 * 6.9634e8) / 1e10) < 1e-6);
});

test('formatGalaxyMorphologyLabel maps ULG2 morphology codes cleanly to display labels', () => {
  assert.equal(formatGalaxyMorphologyLabel({ isSpiral: true, rawMorphology: 'sphere' }), 'Spiral');
  assert.equal(formatGalaxyMorphologyLabel({ isSpiral: false, rawMorphology: 'sphere' }), 'Elliptical');
  assert.equal(formatGalaxyMorphologyLabel({ isSpiral: false, rawMorphology: 'elliptical' }), 'Elliptical');
  assert.equal(formatGalaxyMorphologyLabel({ isSpiral: false, rawMorphology: 'lenticular' }), 'Lenticular');
  assert.equal(formatGalaxyMorphologyLabel({ isSpiral: false, rawMorphology: 'irregular' }), 'Irregular');
  assert.equal(formatGalaxyMorphologyLabel({ isSpiral: false, rawMorphology: 'dwarf' }), 'Dwarf');
  assert.equal(formatGalaxyMorphologyLabel(null), 'Halo');
  assert.equal(formatGalaxyMorphologyLabel({}), 'Halo');
});

test('createAudioSynth degrades gracefully in headless Node and cleans up via dispose()', () => {
  const synth = createAudioSynth();
  assert.equal(synth.isMuted(), false);
  synth.playMoteSelectPing();
  synth.setMiningHum(true);
  synth.setThrustRumble(0.5, { nuclear: true });
  synth.setWindAmbience(12, 1.2);
  synth.setMuted(true);
  assert.equal(synth.isMuted(), true);
  synth.dispose();
  assert.equal(synth.isMuted(), true);
});
