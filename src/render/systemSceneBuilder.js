// Pure, zero-DOM builder for 1:1 true-scale solar system body projection,
// non-overlapping distant shells, orbital ellipse rings, binary secondary star lighting,
// planetary rings, SPH globe indexing, and front-hemisphere volcano/landing-site pins.
import { GAME_PHASES } from '../core/gameStateMachine.js';
import {
  assignNonOverlappingDistantShells,
  estimateProjectedRadiusPx,
  projectTrueScaleBodyToChart
} from '../core/continuousCamera.js';
import { computeHabitableZoneAu } from '../core/orbitalTelemetry.js';
import { computeSecondaryStarLight } from '../core/multiStarLighting.js';
import { bodyPositionM } from '../sim/probePhysics.js';
import { isCryoWorldEffective, latLonDegToUnitNormal } from '../sim/planetaryGeologyEngine.js';

function buildTrueScaleOrbitRingVerts(radiusChart, color = [0.35, 0.58, 0.92, 0.34], segs = 128, center = [0, 0, 0]) {
  const out = [];
  const cx = center[0] || 0;
  const cy = center[1] || 0;
  const cz = center[2] || 0;
  for (let i = 0; i < segs; i += 1) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    out.push(
      cx + Math.cos(a0) * radiusChart, cy, cz + Math.sin(a0) * radiusChart, ...color,
      cx + Math.cos(a1) * radiusChart, cy, cz + Math.sin(a1) * radiusChart, ...color
    );
  }
  return out;
}

function buildDashedOrbitRingVerts(radiusChart, color = [0.16, 0.92, 0.56, 0.50], segs = 96, center = [0, 0, 0]) {
  const out = [];
  const cx = center[0] || 0;
  const cy = center[1] || 0;
  const cz = center[2] || 0;
  for (let i = 0; i < segs; i += 1) {
    if (i % 2 !== 0) continue;
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    out.push(
      cx + Math.cos(a0) * radiusChart, cy, cz + Math.sin(a0) * radiusChart, ...color,
      cx + Math.cos(a1) * radiusChart, cy, cz + Math.sin(a1) * radiusChart, ...color
    );
  }
  return out;
}

export function buildSystemBodyScenePrimitives({
  bodies = [],
  cam,
  viewportHeight = 720,
  starPosM = [0, 0, 0],
  auToChart = 1,
  cool = 1,
  selId = null,
  phase = '',
  planetFocusMode = false,
  activeSphMap = null,
  inspectionState = null,
  sphXrayMode = false,
  selectedLandingSiteId = null,
  starVisualColorFn = () => [1.0, 0.92, 0.78],
  formatBodyOrbitLabelFn = (b) => b?.isStar ? 'Star' : `${(Number(b?.aAu) || 0).toFixed(2)} AU`
} = {}) {
  const starBodies = bodies.filter((b) => b.isStar);
  const primaryStarId = starBodies[0]?.id || null;
  const projectedBodies = [];
  const projectedById = new Map();
  const orbitLineVerts = [];
  const spheres = [];
  const rings = [];
  const surfacePins = [];
  let sphBodyInstanceIdx = -1;
  let sphXrayBodyRecord = null;

  const posMToChart = (posM) => [
    ((posM?.[0] || 0) - cam.focusWorldM[0]) / cam.chartScaleM,
    ((posM?.[1] || 0) - cam.focusWorldM[1]) / cam.chartScaleM,
    ((posM?.[2] || 0) - cam.focusWorldM[2]) / cam.chartScaleM
  ];

  const starCenterChart = posMToChart(starPosM);

  const habitableZone = computeHabitableZoneAu(bodies);
  if (habitableZone && phase === GAME_PHASES.SYSTEM_PREVIEW && !planetFocusMode) {
    const hzRings = [
      { rAu: habitableZone.innerAu, color: [0.16, 0.92, 0.56, 0.56] },
      { rAu: habitableZone.outerAu, color: [0.16, 0.92, 0.56, 0.42] }
    ];
    for (const hr of hzRings) {
      const rChart = hr.rAu * auToChart;
      if (rChart > 0.08 && rChart < 260.0) {
        const verts = buildDashedOrbitRingVerts(rChart, hr.color, 96, starCenterChart);
        for (let k = 0; k < verts.length; k += 1) orbitLineVerts.push(verts[k]);
      }
    }
  }

  const bodyRecords = [];
  for (let i = 0; i < bodies.length; i += 1) {
    const b = bodies[i];
    const bPosM = bodyPositionM(b);
    const proj = projectTrueScaleBodyToChart(
      bPosM,
      b.radiusM,
      cam.focusWorldM,
      cam.eyeChart,
      cam.chartScaleM,
      { starPosM, shellStart: 120.0 }
    );
    const distFromEye = Math.hypot(
      proj.posChart[0] - cam.eyeChart[0],
      proj.posChart[1] - cam.eyeChart[1],
      proj.posChart[2] - cam.eyeChart[2]
    );
    const projectedRadiusPx = estimateProjectedRadiusPx(proj.radiusChart, distFromEye, viewportHeight, cam.fovYRad);
    bodyRecords.push({
      b,
      i,
      bPosM,
      proj,
      projectedRadiusPx,
      isStar: Boolean(b.isStar),
      extentRatio: b.ringed ? 2.6 : ((b.isMinorBody || b.isCluster) ? 1.38 : 1.15)
    });
  }

  assignNonOverlappingDistantShells(bodyRecords, cam.eyeChart, { shellStart: 120.0, maxShellDist: 780.0 });

  for (let idx = 0; idx < bodyRecords.length; idx += 1) {
    const { b, i, bPosM, proj, projectedRadiusPx } = bodyRecords[idx];
    projectedBodies.push({
      id: b.id,
      name: b.name || b.id,
      label: `${b.name || b.id} · ${formatBodyOrbitLabelFn(b)}`,
      isStar: Boolean(b.isStar),
      isMinorBody: Boolean(b.isMinorBody),
      color: b.isStar ? starVisualColorFn(b.effectiveTempK) : (b.color0 || [0.76, 0.72, 0.68]),
      posChart: proj.posChart,
      radiusChart: proj.radiusChart,
      projectedRadiusPx
    });
    projectedById.set(b.id, proj);

    // True-scale hierarchical orbital ellipse rings (companion star -> parent star,
    // moon -> parent planet only when un-shelled, planet -> host star).
    const parentIdx = Number.isInteger(b.parent) && b.parent >= 0 && b.parent < bodies.length ? b.parent : -1;
    const parentBody = parentIdx >= 0 ? bodies[parentIdx] : null;
    const isMoonBody = Boolean(!b.isStar && parentBody && !parentBody.isStar);
    const isSel = b.id === selId;
    if (b.isStar && b.id !== primaryStarId && b.aAu > 0) {
      const orbitR = b.aAu * auToChart;
      if (orbitR > 0.15 && orbitR < 260.0) {
        const center = parentBody ? posMToChart(bodyPositionM(parentBody)) : starCenterChart;
        const ringVerts = buildTrueScaleOrbitRingVerts(
          orbitR,
          isSel ? [1.0, 0.90, 0.56, 0.78] : [1.0, 0.74, 0.34, 0.48],
          128,
          center
        );
        for (let k = 0; k < ringVerts.length; k += 1) orbitLineVerts.push(ringVerts[k]);
      }
    } else if (isMoonBody && !b.isMinorBody && b.aAu > 0) {
      const parentRec = bodyRecords[parentIdx];
      const orbitR = b.aAu * auToChart;
      if (parentRec && (parentRec.proj.shellScale ?? 1) >= 0.99 && orbitR > 0.25 && orbitR < 260.0) {
        const ringVerts = buildTrueScaleOrbitRingVerts(
          orbitR,
          isSel ? [0.46, 0.92, 1.0, 0.74] : [0.54, 0.66, 0.96, 0.36],
          96,
          parentRec.proj.posChart
        );
        for (let k = 0; k < ringVerts.length; k += 1) orbitLineVerts.push(ringVerts[k]);
      }
    } else if (!b.isStar && !isMoonBody && !b.isMinorBody && b.aAu > 0) {
      const orbitR = b.aAu * auToChart;
      if (orbitR > 0.15 && orbitR < 260.0) {
        const center = parentBody?.isStar ? posMToChart(bodyPositionM(parentBody)) : starCenterChart;
        const ringVerts = buildTrueScaleOrbitRingVerts(
          orbitR,
          isSel ? [0.38, 0.90, 1.0, 0.62] : [0.32, 0.48, 0.78, 0.28],
          128,
          center
        );
        for (let k = 0; k < ringVerts.length; k += 1) orbitLineVerts.push(ringVerts[k]);
      }
    }

    const clsLower = String(b.planetClass || '').toLowerCase();
    const hasOcean = clsLower.includes('earth') || clsLower.includes('ocean') || Boolean(activeSphMap && activeSphMap.bodyId === b.id && activeSphMap.hasOcean);
    const isSphBody = Boolean(activeSphMap && activeSphMap.bodyId === b.id);
    const isXrayBody = Boolean(sphXrayMode && phase === GAME_PHASES.SYSTEM_PREVIEW && inspectionState?.bodyId === b.id);
    if (isXrayBody) {
      sphXrayBodyRecord = { body: b, posChart: proj.posChart, radiusChart: proj.radiusChart };
    }

    if ((projectedRadiusPx >= 0.35 || b.isStar) && !isXrayBody) {
      if (isSphBody) {
        sphBodyInstanceIdx = spheres.length;
      }
      const secLight = b.isStar
        ? { lightDir2: [0, 0, 0], intensity: 0, color: [0, 0, 0] }
        : computeSecondaryStarLight(bPosM, starBodies, starVisualColorFn);
      spheres.push({
        pos: proj.posChart,
        radius: Math.max(0.002, proj.radiusChart),
        color0: b.color0 || [0.7, 0.65, 0.6],
        color1: b.color1 || [0.25, 0.24, 0.28],
        kind: b.isStar
          ? 0
          : ((b.isMinorBody || b.isCluster)
            ? 3
            : ((clsLower.includes('gas') || clsLower.includes('giant') || clsLower.includes('jupiter') || clsLower.includes('neptune') || clsLower.includes('hycean') || (Number(b.radiusM) || 0) >= 1.6e7) ? 2 : 1)),
        atm: b.atm ?? 0.22,
        cooling: b.isStar ? 1.0 : cool,
        emissive: b.isStar ? 1.4 : 0,
        hasOcean,
        isCryo: isCryoWorldEffective(isSphBody ? activeSphMap : {}, b),
        lightDir: proj.lightDir,
        lightDir2: secLight.lightDir2,
        light2Intensity: secLight.intensity,
        light2Color: secLight.color,
        seed: (i + 1) * 3.17
      });
    }

    if (b.ringed && projectedRadiusPx >= 0.3) {
      const outerM = Math.max(b.radiusM * 2.2, (Number(b.ringOuterKm) || 0) * 1000 || b.radiusM * 2.45);
      const outerChart = (outerM / cam.chartScaleM) * proj.shellScale;
      rings.push({
        pos: proj.posChart,
        outerRadius: outerChart,
        innerRatio: 0.56,
        color: b.ringColor || [0.80, 0.72, 0.58],
        lightDir: proj.lightDir,
        planetRadiusRatio: proj.radiusChart / Math.max(1e-6, outerChart)
      });
    }

    // Orbital globe front-hemisphere Volcano & Landing-Site Pins when focused
    if (phase === GAME_PHASES.SYSTEM_PREVIEW && planetFocusMode && b.id === selId && projectedRadiusPx > 32) {
      const geoNow = inspectionState?.geology;
      if (geoNow && inspectionState?.bodyId === b.id) {
        const tx = cam.eyeChart[0] - proj.posChart[0];
        const ty = cam.eyeChart[1] - proj.posChart[1];
        const tz = cam.eyeChart[2] - proj.posChart[2];
        const tLen = Math.hypot(tx, ty, tz) || 1;
        const toEye = [tx / tLen, ty / tLen, tz / tLen];
        for (const v of (geoNow.volcanoes || []).slice(0, 4)) {
          const n = latLonDegToUnitNormal(v.latDeg, v.lonDeg);
          if (n[0] * toEye[0] + n[1] * toEye[1] + n[2] * toEye[2] > 0.12) {
            surfacePins.push({
              kind: 'volcano',
              label: v.name,
              posChart: [
                proj.posChart[0] + n[0] * proj.radiusChart * 1.02,
                proj.posChart[1] + n[1] * proj.radiusChart * 1.02,
                proj.posChart[2] + n[2] * proj.radiusChart * 1.02
              ]
            });
          }
        }
        const siteNow = (geoNow.landingSites || []).find((s) => s.id === selectedLandingSiteId) || geoNow.landingSites?.[0];
        if (siteNow) {
          const n = latLonDegToUnitNormal(siteNow.latDeg, siteNow.lonDeg);
          if (n[0] * toEye[0] + n[1] * toEye[1] + n[2] * toEye[2] > 0.08) {
            surfacePins.push({
              kind: 'landing',
              label: siteNow.name,
              posChart: [
                proj.posChart[0] + n[0] * proj.radiusChart * 1.025,
                proj.posChart[1] + n[1] * proj.radiusChart * 1.025,
                proj.posChart[2] + n[2] * proj.radiusChart * 1.025
              ]
            });
          }
        }
      }
    }
  }

  return {
    projectedBodies,
    projectedById,
    orbitLineVerts,
    spheres,
    rings,
    surfacePins,
    sphBodyInstanceIdx,
    sphXrayBodyRecord,
    habitableZone
  };
}
