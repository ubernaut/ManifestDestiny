import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assignNonOverlappingDistantShells,
  computeScaleBlendWeights,
  createContinuousCameraController,
  idealBodyFramingLog10Span,
  projectTrueScaleBodyToChart,
  wrapPeriodicMpc
} from '../../src/core/continuousCamera.js';
import { AU_M, COSMIC_STATE_AT_16_GYR } from '../../src/core/universeConstants.js';
import { deriveStarSystemFromGalacticLocation } from '@ulg/src/runtime/astrophysics/causalNebularSystemGenerator.js';
import { mat4LookAt, mat4Mul, mat4Perspective } from '../../src/render/picking.js';
import { computeEntryVeilBannerBox, computeOffscreenEdgeIndicator } from '../../src/ui/reticleOverlay.js';

test('idealBodyFramingLog10Span frames stars, Earth, ringed giants, and asteroids proportionally', () => {
  const sunSpan = idealBodyFramingLog10Span({ isStar: true, radiusKm: 696340 });
  const earthSpan = idealBodyFramingLog10Span({ isStar: false, radiusKm: 6371 });
  const saturnSpan = idealBodyFramingLog10Span({ isStar: false, radiusKm: 58232, ringed: true, ringOuterKm: 140000 });
  const astSpan = idealBodyFramingLog10Span({ isStar: false, radiusKm: 45 });

  assert.ok(sunSpan > saturnSpan && saturnSpan > earthSpan && earthSpan > astSpan);
  // Earth: log10(6.371e6 * 5.4) = 7.5366
  assert.ok(Math.abs(earthSpan - Math.log10(6371 * 1000 * 5.4)) < 1e-6);
  // Sun: log10(6.9634e8 * 6.8) = 9.6753
  assert.ok(Math.abs(sunSpan - Math.log10(696340 * 1000 * 6.8)) < 1e-6);
  // Ringed Saturn: log10(1.4e8 * 3.1) = 8.6375
  assert.ok(Math.abs(saturnSpan - Math.log10(140000 * 1000 * 3.1)) < 1e-6);
});

test('projectTrueScaleBodyToChart preserves exact angular diameter and C1 continuity across shellStart', () => {
  const eye = [0, 0, 18];
  const focus = [AU_M, 0, 0];
  const chartScaleM = 1.0; // 1 meter probe view looking at Sun 1 AU away!
  const sunPos = [0, 0, 0];
  const sunRad = 696_340_000;

  const pSun = projectTrueScaleBodyToChart(sunPos, sunRad, focus, eye, chartScaleM, {
    starPosM: sunPos,
    shellStart: 120.0
  });
  const dShell = Math.hypot(
    pSun.posChart[0] - eye[0],
    pSun.posChart[1] - eye[1],
    pSun.posChart[2] - eye[2]
  );
  assert.ok(dShell > 120 && dShell < 240.01, `dShell should stay inside far plane, got ${dShell}`);
  const ratioTrue = sunRad / pSun.trueDistChart;
  const ratioShell = pSun.radiusChart / dShell;
  assert.ok(Math.abs(ratioShell - ratioTrue) < 1e-9, 'angular size must match exactly');

  // Verify C1 continuity right across shellStart = 120.0
  const inside = projectTrueScaleBodyToChart([0, 0, 18 - 119.9], 5.0, [0, 0, 0], eye, 1.0, { shellStart: 120.0 });
  const outside = projectTrueScaleBodyToChart([0, 0, 18 - 120.1], 5.0, [0, 0, 0], eye, 1.0, { shellStart: 120.0 });
  assert.equal(inside.shellScale, 1.0);
  const dIn = Math.hypot(inside.posChart[0] - eye[0], inside.posChart[1] - eye[1], inside.posChart[2] - eye[2]);
  const dOut = Math.hypot(outside.posChart[0] - eye[0], outside.posChart[1] - eye[1], outside.posChart[2] - eye[2]);
  assert.ok(Math.abs((dOut - dIn) - 0.2) < 0.002, `C1 slope across shellStart expected ~0.2, got ${dOut - dIn}`);

  // Verify true f64 sunlight direction computed BEFORE shell scaling
  const pEarth = projectTrueScaleBodyToChart([AU_M, 0, 0], 6.371e6, [AU_M, 0, 0], eye, 1e6, {
    starPosM: [0, 0, 0],
    shellStart: 120.0
  });
  assert.ok(Math.abs(pEarth.lightDir[0] + 1.0) < 1e-9);
  assert.ok(Math.abs(pEarth.lightDir[1]) < 1e-9);
  assert.ok(Math.abs(pEarth.lightDir[2]) < 1e-9);
});

test('computeScaleBlendWeights produces smooth non-NaN overlapping transitions across all 5 bands', () => {
  for (let logS = 0.5; logS <= 26.0; logS += 0.5) {
    const w = computeScaleBlendWeights(logS, {
      nebulaActive: true,
      nebulaFade: 1.0,
      systemActive: true,
      workshopActive: true
    });
    for (const [k, v] of Object.entries(w)) {
      assert.ok(Number.isFinite(v) && v >= 0 && v <= 1, `${k} out of bounds at ${logS}: ${v}`);
    }
  }
  const cosmoMid = computeScaleBlendWeights(24.5, {});
  assert.equal(cosmoMid.cosmo, 1);
  const crossCosmoGal = computeScaleBlendWeights(21.6, {});
  assert.ok(crossCosmoGal.cosmo > 0.1 && crossCosmoGal.galaxy > 0.1, 'Cosmic Web and Galaxy must overlap');
  const galSky = computeScaleBlendWeights(12.6, { systemActive: true });
  assert.ok(galSky.galaxySkyBackdrop > 0.9 && galSky.system === 1);
  const probeClose = computeScaleBlendWeights(0.95, { systemActive: true, workshopActive: true });
  assert.ok(probeClose.workshopProbe === 1 && probeClose.system > 0.8);
});

test('createContinuousCameraController flies monotonically without abrupt snaps', () => {
  const cam = createContinuousCameraController({ initialLog10SpanM: 24.6 });
  cam.flyTo({ log10SpanM: 20.9, pitch: 0.56, durationS: 1.0 });
  let prev = cam.getSnapshot().log10SpanM;
  for (let i = 0; i < 20; i += 1) {
    const s = cam.step(0.05);
    assert.ok(s.log10SpanM <= prev + 1e-9, `expected monotonic zoom-in: ${s.log10SpanM} <= ${prev}`);
    assert.ok(Math.abs(s.log10SpanM - prev) < 0.6, 'no single-frame snap allowed');
    prev = s.log10SpanM;
  }
  assert.ok(Math.abs(cam.getSnapshot().log10SpanM - 20.9) < 0.05);

  cam.flyTo({ log10SpanM: 12.6, durationS: 1.0 });
  for (let i = 0; i < 22; i += 1) cam.step(0.05);
  assert.ok(Math.abs(cam.getSnapshot().log10SpanM - 12.6) < 0.05);

  cam.flyTo({ log10SpanM: 7.54, durationS: 1.0 });
  for (let i = 0; i < 22; i += 1) cam.step(0.05);
  assert.ok(Math.abs(cam.getSnapshot().log10SpanM - 7.54) < 0.05);

  cam.flyTo({ log10SpanM: 0.92, durationS: 1.0 });
  for (let i = 0; i < 22; i += 1) cam.step(0.05);
  assert.ok(Math.abs(cam.getSnapshot().log10SpanM - 0.92) < 0.05);
});

test('deriveStarSystemFromGalacticLocation is strictly deterministic per arbitrary GPU mote index', () => {
  const a = deriveStarSystemFromGalacticLocation({
    cosmicEpoch: COSMIC_STATE_AT_16_GYR,
    galaxyEnv: null,
    starPosGal: [4.2, 0.1, -2.8],
    popTag: 0.55,
    starIndex: 4321,
    seed: 20270101
  });
  const b = deriveStarSystemFromGalacticLocation({
    cosmicEpoch: COSMIC_STATE_AT_16_GYR,
    galaxyEnv: null,
    starPosGal: [4.2, 0.1, -2.8],
    popTag: 0.55,
    starIndex: 4321,
    seed: 20270101
  });
  const c = deriveStarSystemFromGalacticLocation({
    cosmicEpoch: COSMIC_STATE_AT_16_GYR,
    galaxyEnv: null,
    starPosGal: [4.2, 0.1, -2.8],
    popTag: 0.55,
    starIndex: 4322,
    seed: 20270101
  });
  assert.equal(a.systemName, b.systemName);
  assert.equal(a.stars[0].spectralCode, b.stars[0].spectralCode);
  assert.notEqual(a.systemName, c.systemName);
});

test('assignNonOverlappingDistantShells prevents moon/giant shell intersection while preserving angular diameter', () => {
  const eye = [0, 0, 18];
  const chartScaleM = 0.8; // 4 m VNProbe Workshop view!
  const moonProj = projectTrueScaleBodyToChart([0, 0, -20e6], 2.4e6, [0, 0, 0], eye, chartScaleM, { shellStart: 120.0 });
  const giantProj = projectTrueScaleBodyToChart([0, 0, -120e6], 60e6, [0, 0, 0], eye, chartScaleM, { shellStart: 120.0 });

  const records = [
    { id: 'giant', proj: giantProj, projectedRadiusPx: 300, isStar: false, extentRatio: 1.15 },
    { id: 'moon', proj: moonProj, projectedRadiusPx: 90, isStar: false, extentRatio: 1.15 }
  ];
  assignNonOverlappingDistantShells(records, eye, { shellStart: 120.0, maxShellDist: 780.0 });

  const nearD = Math.hypot(moonProj.posChart[0] - eye[0], moonProj.posChart[1] - eye[1], moonProj.posChart[2] - eye[2]);
  const farD = Math.hypot(giantProj.posChart[0] - eye[0], giantProj.posChart[1] - eye[1], giantProj.posChart[2] - eye[2]);
  assert.ok(nearD + moonProj.radiusChart < farD - giantProj.radiusChart, `Expected zero shell overlap: nearBack=${nearD + moonProj.radiusChart}, farFront=${farD - giantProj.radiusChart}`);

  const moonAngTrue = moonProj.trueRadiusChart / moonProj.trueDistChart;
  const giantAngTrue = giantProj.trueRadiusChart / giantProj.trueDistChart;
  assert.ok(Math.abs(moonProj.radiusChart / nearD - moonAngTrue) < 1e-9);
  assert.ok(Math.abs(giantProj.radiusChart / farD - giantAngTrue) < 1e-9);
});

test('wrapPeriodicMpc and centerBlend keep observer centered inside spherical Cosmic Web without flip', () => {
  assert.equal(wrapPeriodicMpc(140, 240), -100);
  assert.equal(wrapPeriodicMpc(-150, 240), 90);
  assert.equal(wrapPeriodicMpc(25, 240), 25);

  const cam = createContinuousCameraController({
    initialLog10SpanM: 24.35,
    initialYaw: 0.55,
    initialPitch: 0.08,
    initialCenterBlend: 1.0
  });
  const start = cam.getSnapshot();
  assert.equal(start.centerBlend, 1.0);
  assert.ok(Math.hypot(...start.eyeChart) < 1e-9);
  assert.ok(Math.abs(Math.hypot(...start.targetChart) - 18.0) < 1e-6);

  const startDir = [
    start.targetChart[0] - start.eyeChart[0],
    start.targetChart[1] - start.eyeChart[1],
    start.targetChart[2] - start.eyeChart[2]
  ];
  cam.flyTo({ log10SpanM: 21.15, centerBlend: 0.0, durationS: 1.0 });
  for (let i = 0; i < 10; i += 1) {
    const mid = cam.step(0.05);
    const vx = mid.targetChart[0] - mid.eyeChart[0];
    const vy = mid.targetChart[1] - mid.eyeChart[1];
    const vz = mid.targetChart[2] - mid.eyeChart[2];
    const dot = vx * startDir[0] + vy * startDir[1] + vz * startDir[2];
    assert.ok(dot > 0, 'view direction must never flip during centerBlend transition');
    assert.ok(Math.abs(Math.hypot(vx, vy, vz) - 18.0) < 1e-5);
  }
  for (let i = 0; i < 12; i += 1) cam.step(0.05);
  const end = cam.getSnapshot();
  assert.equal(end.centerBlend, 0.0);
  assert.ok(Math.hypot(...end.targetChart) < 1e-9);
  assert.ok(Math.abs(Math.hypot(...end.eyeChart) - 18.0) < 1e-6);

  // Interrupting a Cosmic Web centerBlend 1->0 flight must still auto-zero below span 23.0
  const camInt = createContinuousCameraController({
    initialLog10SpanM: 24.35,
    initialYaw: 0.3,
    initialPitch: 0.1,
    initialCenterBlend: 1.0
  });
  camInt.flyTo({ log10SpanM: 21.15, centerBlend: 0.0, durationS: 1.6 });
  camInt.step(0.1);
  assert.ok(camInt.getSnapshot().centerBlend > 0.9);
  // Second flyTo omits centerBlend -> must still converge to 0.0!
  camInt.flyTo({ log10SpanM: 1.05, durationS: 0.4 });
  for (let i = 0; i < 12; i += 1) camInt.step(0.05);
  const settled = camInt.getSnapshot();
  assert.equal(settled.centerBlend, 0.0);
  assert.ok(Math.abs(Math.hypot(...settled.eyeChart) - 18.0) < 1e-6);
  assert.ok(Math.hypot(...settled.targetChart) < 1e-9);

  // Wheel cancelFlight below 23.0 must also zero targetCenterBlend
  const camCancel = createContinuousCameraController({
    initialLog10SpanM: 21.5,
    initialCenterBlend: 0.85
  });
  camCancel.flyTo({ log10SpanM: 20.5, durationS: 1.0 });
  camCancel.cancelFlight();
  for (let i = 0; i < 20; i += 1) camCancel.step(0.1);
  assert.ok(camCancel.getSnapshot().centerBlend < 0.01);
});

test('yaw-only flyTo preserves in-progress descent span target instead of clobbering mid-flight', () => {
  const cam = createContinuousCameraController({ initialLog10SpanM: 21.0, initialYaw: 0.0, initialPitch: 0.2 });
  cam.flyTo({ log10SpanM: 1.15, durationS: 1.0 });
  cam.step(0.1);
  const midSpan = cam.getSnapshot().log10SpanM;
  assert.ok(midSpan > 16.5, `Expected mid-descent span > 16.5, got ${midSpan}`);
  // Call yaw/pitch-only flyTo mid-descent (omitting log10SpanM)
  cam.flyTo({ yaw: 0.8, pitch: 0.14, durationS: 0.45 });
  for (let i = 0; i < 12; i += 1) cam.step(0.05);
  const finalSnap = cam.getSnapshot();
  assert.ok(Math.abs(finalSnap.log10SpanM - 1.15) < 0.02, `Expected preserved descent to ~1.15, got ${finalSnap.log10SpanM}`);
});

test('computeOffscreenEdgeIndicator returns null in-frame and clamps off-screen/behind points without w-flip', () => {
  const proj = mat4Perspective(0.9, 1280 / 720, 0.1, 1000);
  const view = mat4LookAt([0, 0, 10], [0, 0, 0], [0, 1, 0]);
  const vp = mat4Mul(proj, view);
  const opts = { widthCss: 1280, heightCss: 720, rightPanelWide: false };

  assert.equal(computeOffscreenEdgeIndicator(vp, [0, 0, 0], opts), null);

  const right = computeOffscreenEdgeIndicator(vp, [30, 0, 0], opts);
  assert.ok(right);
  assert.equal(right.behind, false);
  assert.equal(right.x, 1280 - 314);
  assert.ok(Math.abs(right.angleRad) < 0.05, `Expected ~0 rad pointing right, got ${right.angleRad}`);

  const behindRight = computeOffscreenEdgeIndicator(vp, [10, 0, 25], opts);
  assert.ok(behindRight);
  assert.equal(behindRight.behind, true);
  assert.ok(behindRight.ux > 0, `Expected right-pointing vector without negative-w flip, got ux=${behindRight.ux}`);
  assert.ok(behindRight.x >= 314 && behindRight.x <= 1280 - 314);

  const deadBehind = computeOffscreenEdgeIndicator(vp, [0, 0, 25], opts);
  assert.ok(deadBehind);
  assert.equal(deadBehind.behind, true);
  assert.equal(deadBehind.uy, 1);
  assert.ok(Number.isFinite(deadBehind.angleRad));
  assert.equal(deadBehind.y, 720 - 68);

  const behindLeftPanel = computeOffscreenEdgeIndicator(vp, [-6.4, 0, 0], opts);
  assert.ok(behindLeftPanel);
  assert.equal(behindLeftPanel.behind, false);
  assert.equal(behindLeftPanel.x, 314);
  assert.ok(behindLeftPanel.ux < 0);

  const behindRightPanel = computeOffscreenEdgeIndicator(vp, [6.4, 0, 0], opts);
  assert.ok(behindRightPanel);
  assert.equal(behindRightPanel.behind, false);
  assert.equal(behindRightPanel.x, 1280 - 314);
  assert.ok(behindRightPanel.ux > 0);
});

test('computeEntryVeilBannerBox centers banner, enforces top clamp, and expands reserve bounds', () => {
  assert.equal(computeEntryVeilBannerBox('', 1280, 720, 200), null);

  const hd = computeEntryVeilBannerBox('DENSE AEROCAPTURE · 535 kW/m²', 1280, 720, 210);
  assert.ok(hd);
  assert.equal(hd.w, 234);
  assert.equal(hd.h, 26);
  assert.ok(Math.abs((hd.x + hd.w * 0.5) - 640) < 1e-6);
  assert.ok(Math.abs(hd.y - 720 * 0.14) < 1e-6);
  assert.ok(hd.reserve.x < hd.x && hd.reserve.y < hd.y);
  assert.ok(hd.reserve.x + hd.reserve.w > hd.x + hd.w);
  assert.ok(hd.reserve.y + hd.reserve.h > hd.y + hd.h);

  const shortScreen = computeEntryVeilBannerBox('VACUUM RETRO-BURN', 800, 360, 140);
  assert.equal(shortScreen.y, 66);
});

test('createContinuousCameraController accepts exact 0 log10SpanM/pitch and preserves in-progress pitch on yaw-only flyTo', () => {
  const cam = createContinuousCameraController({ initialLog10SpanM: 0, initialPitch: 0 });
  assert.equal(cam.getSnapshot().log10SpanM, 0);
  assert.equal(cam.getSnapshot().pitch, 0);

  cam.setLog10SpanImmediate(5);
  assert.equal(cam.getSnapshot().log10SpanM, 5);
  cam.setLog10SpanImmediate(0);
  assert.equal(cam.getSnapshot().log10SpanM, 0);

  cam.flyTo({ log10SpanM: 8, pitch: 0.9, durationS: 1.0 });
  cam.step(0.25);
  cam.flyTo({ yaw: 1.2, durationS: 0.6 });
  for (let i = 0; i < 20; i += 1) cam.step(0.05);
  const done = cam.getSnapshot();
  assert.ok(Math.abs(done.log10SpanM - 8) < 0.05, `expected span ~8, got ${done.log10SpanM}`);
  assert.ok(Math.abs(done.pitch - 0.9) < 0.02, `expected pitch ~0.9, got ${done.pitch}`);
});
