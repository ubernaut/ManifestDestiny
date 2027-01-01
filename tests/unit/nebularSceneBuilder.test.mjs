import test from 'node:test';
import assert from 'node:assert/strict';
import { buildNebularSceneOverlays } from '../../src/render/nebularSceneBuilder.js';
import { formatProbeThermalDisplay } from '../../src/ui/hudController.js';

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
