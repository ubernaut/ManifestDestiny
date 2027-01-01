// Pure builder for VNProbe flight trajectories, Keplerian orbit ring & apsides,
// geometric 3D planetary umbra shadow cone, child/peer probe hulls & beams, and
// PeerCompute structure beacons. Extracted from src/main.js for unit testing.
import { GAME_PHASES } from '../core/gameStateMachine.js';
import { projectTrueScaleBodyToChart } from '../core/continuousCamera.js';
import { bodyPositionM } from '../sim/probePhysics.js';
import {
  buildKeplerianOrbitPointsM,
  buildPlanetaryUmbraConeSegmentsM,
  buildTransferArcPoints,
  formatTargetRangeM
} from '../core/orbitalTrajectories.js';
import { buildChildProbeBeamPrimitives } from './probeEffects.js';

export function buildProbeFlightSceneOverlays({
  phase,
  probeState,
  targetBody,
  primaryStar = null,
  starPosM = [0, 0, 0],
  projectedById,
  cam,
  followProbeCamera = true,
  childProbes = [],
  netSnap = {},
  selfPeerId = null,
  sysIdNow = null,
  eclipse = null,
  orbitEclipse = null,
  getBodyByIdFn = () => null
}) {
  const lineVerts = [];
  const orbitApsides = [];
  const childMarkers = [];
  const peerMarkers = [];
  const partBoxes = [];
  const meterToChart = 1.0 / cam.chartScaleM;

  const pProj = projectTrueScaleBodyToChart(probeState.posM, 2.0, cam.focusWorldM, cam.eyeChart, cam.chartScaleM, { starPosM });
  const probeRenderPosChart = followProbeCamera ? [0, 0, 0] : pProj.posChart;
  const probeMarker = { posChart: probeRenderPosChart, label: 'VNProbe · 4 m' };

  if (phase === GAME_PHASES.PROBE_PLAY && targetBody) {
    const tbPosM = bodyPositionM(targetBody);
    const distToTgtM = Math.hypot(tbPosM[0] - probeState.posM[0], tbPosM[1] - probeState.posM[1], tbPosM[2] - probeState.posM[2]);
    if (distToTgtM > targetBody.radiusM * 3.5) {
      const arcPtsM = buildTransferArcPoints(probeState.posM, tbPosM, starPosM, { segments: 28 });
      for (let k = 0; k < arcPtsM.length - 1; k += 1) {
        if (k % 2 === 1) continue; // Crisp dashed transfer intercept curve
        const a0 = k === 0 && followProbeCamera
          ? probeRenderPosChart
          : projectTrueScaleBodyToChart(arcPtsM[k], 1, cam.focusWorldM, cam.eyeChart, cam.chartScaleM, { starPosM, shellStart: 120.0 }).posChart;
        const a1 = projectTrueScaleBodyToChart(arcPtsM[k + 1], 1, cam.focusWorldM, cam.eyeChart, cam.chartScaleM, { starPosM, shellStart: 120.0 }).posChart;
        const fade = k / arcPtsM.length;
        lineVerts.push(
          a0[0], a0[1], a0[2], 0.30, 0.88 - fade * 0.15, 0.98 - fade * 0.35, 0.65,
          a1[0], a1[1], a1[2], 0.30, 0.88 - fade * 0.15, 0.98 - fade * 0.35, 0.65
        );
      }
    }

    if (!targetBody.isStar || probeState.freeOrbit) {
      const kep = buildKeplerianOrbitPointsM(probeState, targetBody, { segments: 72 });
      if (kep && (probeState.freeOrbit || (kep.eccentricity < 0.92 && (kep.semiLatusRectumM / (1 + kep.eccentricity)) > (Number(targetBody.radiusM) || 0) * 1.02))) {
        const alpha = probeState.freeOrbit ? 0.85 : 0.68;
        for (let k = 0; k < kep.pointsM.length - 1; k += 1) {
          const a0 = projectTrueScaleBodyToChart(kep.pointsM[k], 1, cam.focusWorldM, cam.eyeChart, cam.chartScaleM, { starPosM, shellStart: 120.0 }).posChart;
          const a1 = projectTrueScaleBodyToChart(kep.pointsM[k + 1], 1, cam.focusWorldM, cam.eyeChart, cam.chartScaleM, { starPosM, shellStart: 120.0 }).posChart;
          const inShadowSeg = Boolean(orbitEclipse?.eclipsedFlags?.[k]);
          const cr = inShadowSeg ? 0.42 : 0.22;
          const cg = inShadowSeg ? 0.60 : 0.96;
          const cb = inShadowSeg ? 1.0 : 0.72;
          lineVerts.push(
            a0[0], a0[1], a0[2], cr, cg, cb, alpha,
            a1[0], a1[1], a1[2], cr, cg, cb, alpha
          );
        }
        if (cam.log10SpanM >= 3.8 || kep.eccentricity > 0.04) {
          const radM = Number(targetBody.radiusM) || 0;
          const peAltM = Math.max(0, (kep.semiLatusRectumM / (1 + kep.eccentricity)) - radM);
          const apAltM = Math.max(0, (kep.semiLatusRectumM / Math.max(1e-4, 1 - kep.eccentricity)) - radM);
          const peProj = projectTrueScaleBodyToChart(kep.periapsisPosM, 1, cam.focusWorldM, cam.eyeChart, cam.chartScaleM, { starPosM, shellStart: 120.0 }).posChart;
          const apProj = projectTrueScaleBodyToChart(kep.apoapsisPosM, 1, cam.focusWorldM, cam.eyeChart, cam.chartScaleM, { starPosM, shellStart: 120.0 }).posChart;
          orbitApsides.push(
            { kind: 'pe', label: `Pe ${formatTargetRangeM(peAltM)}`, posChart: peProj },
            { kind: 'ap', label: `Ap ${formatTargetRangeM(apAltM)}`, posChart: apProj }
          );
        }
      }
    }

    // 3D geometric converging umbra shadow cone behind non-star target body
    const showShadowCone = !targetBody.isStar
      && primaryStar
      && (eclipse?.inUmbra || eclipse?.inPenumbra || cam.log10SpanM >= 2.2);
    if (showShadowCone) {
      const cone = buildPlanetaryUmbraConeSegmentsM(targetBody, primaryStar, { ringSegments: 24 });
      if (cone) {
        const sAlpha = (eclipse?.inUmbra || eclipse?.inPenumbra) ? 0.58 : 0.26;
        for (const [p0, p1] of cone.segmentsM) {
          const c0 = projectTrueScaleBodyToChart(p0, 1, cam.focusWorldM, cam.eyeChart, cam.chartScaleM, { starPosM, shellStart: 120.0 }).posChart;
          const c1 = projectTrueScaleBodyToChart(p1, 1, cam.focusWorldM, cam.eyeChart, cam.chartScaleM, { starPosM, shellStart: 120.0 }).posChart;
          lineVerts.push(
            c0[0], c0[1], c0[2], 0.34, 0.56, 0.96, sAlpha,
            c1[0], c1[1], c1[2], 0.34, 0.56, 0.96, sAlpha
          );
        }
      }
    }
  }

  for (const cp of childProbes) {
    const cpProj = projectTrueScaleBodyToChart(cp.posM, 1.2, cam.focusWorldM, cam.eyeChart, cam.chartScaleM, { starPosM });
    childMarkers.push({ posChart: cpProj.posChart, label: 'Child Probe' });
    if (cpProj.trueDistChart < 40.0) {
      partBoxes.push(
        { pos: cpProj.posChart, scale: [0.55 * meterToChart, 0.42 * meterToChart, 0.90 * meterToChart], color: [1.0, 0.82, 0.34], emissive: 0.45 },
        { pos: [cpProj.posChart[0] + 1.15 * meterToChart, cpProj.posChart[1], cpProj.posChart[2]], scale: [0.65 * meterToChart, 0.04 * meterToChart, 0.40 * meterToChart], color: [0.95, 0.72, 0.26], emissive: 0.3 },
        { pos: [cpProj.posChart[0] - 1.15 * meterToChart, cpProj.posChart[1], cpProj.posChart[2]], scale: [0.65 * meterToChart, 0.04 * meterToChart, 0.40 * meterToChart], color: [0.95, 0.72, 0.26], emissive: 0.3 }
      );
    }
    if (cp.beamActive && cp.targetBodyId) {
      const tp = projectedById.get(cp.targetBodyId);
      if (tp) {
        const tBody = getBodyByIdFn(cp.targetBodyId);
        const tRgb = tBody?.elementalProfile?.beamColorRgb || [0.35, 0.92, 1.0];
        const cb = buildChildProbeBeamPrimitives({
          cpPosChart: cpProj.posChart,
          targetPosChart: tp.posChart,
          targetRadiusChart: tp.radiusChart,
          beamRgb: tRgb
        });
        for (let i = 0; i < cb.lineVerts.length; i += 1) {
          lineVerts.push(cb.lineVerts[i]);
        }
      }
    }
  }

  for (const peer of Object.values(netSnap?.presence || {})) {
    if (!peer || peer.peerId === selfPeerId || peer.systemId !== sysIdNow) continue;
    const rProj = projectTrueScaleBodyToChart(peer.probePosM, 2.0, cam.focusWorldM, cam.eyeChart, cam.chartScaleM, { starPosM });
    peerMarkers.push({ posChart: rProj.posChart, label: peer.probeName || peer.callsign || 'Peer' });
    if (rProj.trueDistChart < 40.0) {
      partBoxes.push(
        { pos: rProj.posChart, scale: [0.55 * meterToChart, 0.42 * meterToChart, 0.90 * meterToChart], color: [0.35, 1.0, 0.62], emissive: 0.45 },
        { pos: [rProj.posChart[0] + 1.2 * meterToChart, rProj.posChart[1], rProj.posChart[2]], scale: [0.70 * meterToChart, 0.04 * meterToChart, 0.42 * meterToChart], color: [0.22, 0.85, 0.48], emissive: 0.3 },
        { pos: [rProj.posChart[0] - 1.2 * meterToChart, rProj.posChart[1], rProj.posChart[2]], scale: [0.70 * meterToChart, 0.04 * meterToChart, 0.42 * meterToChart], color: [0.22, 0.85, 0.48], emissive: 0.3 }
      );
    }
    if (peer.miningBodyId) {
      const mp = projectedById.get(peer.miningBodyId);
      if (mp) {
        lineVerts.push(
          rProj.posChart[0], rProj.posChart[1], rProj.posChart[2], 0.25, 1.0, 0.58, 0.92,
          mp.posChart[0], mp.posChart[1], mp.posChart[2], 0.25, 1.0, 0.58, 0.62
        );
      }
    }
  }

  const hasLocalChildProbes = childProbes.length > 0;
  for (const st of Object.values(netSnap?.structures || {})) {
    if (!st || st.systemId !== sysIdNow || !Array.isArray(st.posM)) continue;
    if ((st.kind === 'child-probe' || String(st.id || '').startsWith('replica-')) && hasLocalChildProbes) continue;
    const sProj = projectTrueScaleBodyToChart(st.posM, 2.0, cam.focusWorldM, cam.eyeChart, cam.chartScaleM, { starPosM });
    const distFromProbeChart = Math.hypot(
      sProj.posChart[0] - probeRenderPosChart[0],
      sProj.posChart[1] - probeRenderPosChart[1],
      sProj.posChart[2] - probeRenderPosChart[2]
    );
    if (sProj.trueDistChart > 4.0 * meterToChart && distFromProbeChart > 4.0 * meterToChart && sProj.trueDistChart < 40.0) {
      partBoxes.push(
        { pos: sProj.posChart, scale: [0.6 * meterToChart, 0.6 * meterToChart, 0.6 * meterToChart], color: [1.0, 0.82, 0.32], emissive: 0.6 },
        { pos: [sProj.posChart[0], sProj.posChart[1] + 0.9 * meterToChart, sProj.posChart[2]], scale: [0.22 * meterToChart, 0.8 * meterToChart, 0.22 * meterToChart], color: [1.0, 0.90, 0.52], emissive: 0.8 }
      );
    }
  }

  return {
    probeRenderPosChart,
    probeMarker,
    lineVerts,
    orbitApsides,
    childMarkers,
    peerMarkers,
    partBoxes
  };
}
