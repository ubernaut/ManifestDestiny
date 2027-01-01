// Pure builder for L2 Nebular Coalescence disk cloud, protostellar corona glow,
// resistive 3D MHD bipolar jets, proto-planetary spheres, and frost/snow line ring.
import { AU_M } from '../core/universeConstants.js';
import { clamp } from '../core/deterministicRng.js';

export function buildNebularSceneOverlays({
  activeNeb,
  residualNebulaSim,
  nebularSim,
  currentWeights,
  cam,
  starVisualColorFn,
  buildOrbitRingVertsFn
}) {
  const particleClouds = [];
  const spheres = [];
  const snowLineVerts = [];
  let nebulaCoreGlow = null;

  const auToChart = AU_M / cam.chartScaleM;
  if (!activeNeb || currentWeights.nebula <= 0.01) {
    return { particleClouds, spheres, snowLineVerts, nebulaCoreGlow };
  }

  const nState = activeNeb.getState();
  const linBlend = residualNebulaSim ? 1.0 : activeNeb.getLinearAuBlend();
  const nebDiskScale = clamp((nState.rMaxStableAu * 0.42 * auToChart) / 9.6, 0.001, 40.0);
  const focusChartOff = [
    cam.focusWorldM[0] / cam.chartScaleM,
    cam.focusWorldM[1] / cam.chartScaleM,
    cam.focusWorldM[2] / cam.chartScaleM
  ];
  particleClouds.push({
    buffer: activeNeb.getResidentParcelsBuffer(),
    count: activeNeb.getParcelCount(),
    mode: 2,
    worldScale: nebDiskScale,
    pointSize: clamp(0.11 * Math.pow(10, clamp(12.6 - cam.log10SpanM, -1.0, 0.6)), 0.03, 0.25),
    alphaGain: 0.72 * currentWeights.nebula,
    offsetHi: focusChartOff,
    aux0: linBlend,
    aux1: auToChart
  });

  if (nebularSim) {
    nebulaCoreGlow = currentWeights.nebula > 0.05
      ? {
        posChart: [-focusChartOff[0], -focusChartOff[1], -focusChartOff[2]],
        alpha: currentWeights.nebula * 0.85,
        color: starVisualColorFn(nebularSim.getStarSystem()?.stars?.[0]?.effectiveTempK)
      }
      : null;
    const mhdAlpha = nebularSim.getMhdJetAlpha();
    const mhdBuf = nebularSim.getMhdJetsBuffer();
    if (mhdAlpha > 0.02 && mhdBuf) {
      particleClouds.push({
        buffer: mhdBuf,
        count: nebularSim.getMhdTracerCount(),
        mode: 4,
        worldScale: nebDiskScale * 1.65,
        pointSize: clamp(0.16 * Math.pow(10, clamp(12.6 - cam.log10SpanM, -0.8, 0.5)), 0.045, 0.34),
        alphaGain: 0.92 * mhdAlpha * currentWeights.nebula,
        offsetHi: focusChartOff
      });
    }
    const primaryStar = nebularSim.getStarSystem()?.stars?.[0] || {};
    const radiusSolar = (Number(primaryStar.radiusSolar) > 0 && Number.isFinite(Number(primaryStar.radiusSolar)))
      ? Number(primaryStar.radiusSolar)
      : Math.pow(Math.max(0.1, Number(primaryStar.massSolar) || 1.0), 0.8);
    const starRadWorld = Math.max(0.015, (radiusSolar * 6.9634e8) / cam.chartScaleM);
    const rSpheres = nebularSim.getRenderSpheres({
      scale: nebDiskScale,
      linearAuBlend: linBlend,
      scaleAuToWorld: auToChart,
      starRadiusWorld: starRadWorld
    });
    for (let i = 0; i < rSpheres.length; i += 1) {
      const ns = rSpheres[i];
      spheres.push({
        pos: [ns.pos[0] - focusChartOff[0], ns.pos[1] - focusChartOff[1], ns.pos[2] - focusChartOff[2]],
        radius: Math.max(0.004, ns.radius),
        color0: ns.color0,
        color1: ns.color1,
        kind: ns.kind,
        atm: ns.atm,
        cooling: clamp((nState.progress - 0.35) / 0.65, 0, 1),
        emissive: i === 0 ? 1.45 : 0,
        seed: ns.seed || i * 1.9
      });
    }
    const nebCenter = [-focusChartOff[0], -focusChartOff[1], -focusChartOff[2]];
    const fronts = [
      { au: nState.snowLineAu * 0.16, color: [1.0, 0.58, 0.24, 0.32 * currentWeights.nebula], segs: 72 },
      { au: nState.snowLineAu, color: [0.35, 0.92, 1.0, 0.48 * currentWeights.nebula], segs: 96 },
      { au: nState.snowLineAu * 5.14, color: [0.64, 0.52, 1.0, 0.28 * currentWeights.nebula], segs: 96 }
    ];
    for (const f of fronts) {
      const rChart = f.au * auToChart;
      if (rChart > 0.08 && rChart < 220.0) {
        snowLineVerts.push(...buildOrbitRingVertsFn(rChart, f.color, f.segs, nebCenter));
      }
    }
  }

  return { particleClouds, spheres, snowLineVerts, nebulaCoreGlow };
}
