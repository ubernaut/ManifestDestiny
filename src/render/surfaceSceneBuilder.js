// Pure, zero-DOM builder for PLANET_SURFACE 3D boxes, tactical markers, radar beacons,
// probe ground shadow, and solar corona overlays.
import { clamp } from '../core/deterministicRng.js';

/** Matches hardcoded fovRad in ULG2 ulgWorkshopRenderer.js so terrain and Workshop PBR align pixel-for-pixel. */
export const WORKSHOP_OVERLAY_FOV_Y_RAD = 0.72;

/**
 * Derives Workshop overlay camera parameters matching the exact surface terrain eyeSurf/tgtSurf
 * view vector around probe origin `pPos`, preventing vertical float from target offset or ground clamp.
 */
export function computeSurfaceWorkshopCamera(pPos, eyeSurf, tgtSurf, fovYRad = WORKSHOP_OVERLAY_FOV_Y_RAD, headingYaw = 0) {
  const px = Number(pPos?.[0]) || 0;
  const py = Number(pPos?.[1]) || 0;
  const pz = Number(pPos?.[2]) || 0;
  const ex = Number(eyeSurf?.[0]) || 0;
  const ey = Number(eyeSurf?.[1]) || 0;
  const ez = Number(eyeSurf?.[2]) || 0;
  const tx = Number(tgtSurf?.[0]) || 0;
  const ty = Number(tgtSurf?.[1]) || 0;
  const tz = Number(tgtSurf?.[2]) || 0;
  const dx = ex - tx;
  const dy = ey - ty;
  const dz = ez - tz;
  const distance = Math.max(0.5, Math.hypot(dx, dy, dz));
  const yawOffset = Number.isFinite(Number(headingYaw)) ? Number(headingYaw) : 0;
  return {
    yaw: Math.atan2(dx, dz) - yawOffset,
    pitch: Math.asin(clamp(dy / distance, -0.99, 0.99)),
    distance,
    target: [tx - px, ty - py, tz - pz],
    fovYRad
  };
}

/**
 * Builds all surface-mode visual overlays from the current surface sim state,
 * PeerCompute structures, and sky ephemeris.
 */
export function buildSurfaceSceneOverlays({
  sState,
  eyeSurf = [0, 0, 0],
  distSurf = 10,
  timeS = 0,
  netStructures = {},
  systemId = null,
  bodyId = null,
  evalHeightAt = () => 0,
  skyEphemeris = null,
  formatRangeFn = (m) => `${Math.round(m)} m`
} = {}) {
  const pPos = Array.isArray(sState?.probeWorldPos) ? sState.probeWorldPos : [0, 0, 0];
  const groundHeightM = Number(sState?.groundHeightM) || 0;
  const altM = Number(sState?.altitudeAglM) || 0;

  const surfBoxes = [];
  const surfaceMarkers = [];
  const radarBeacons = [];
  const shadowScale = clamp(1.0 - altM * 0.025, 0.35, 1.0);
  const groundShadow = {
    posChart: [pPos[0], groundHeightM + 0.03, pPos[2]],
    altitudeM: altM,
    radiusPx: clamp((320 / Math.max(4, Number(distSurf) || 4)) * shadowScale, 14, 72)
  };

  for (const oc of (sState?.outcrops || [])) {
    const rgb = Array.isArray(oc.color) ? oc.color : [0.35, 0.9, 1.0];
    surfBoxes.push(
      { pos: [oc.x, oc.y + 0.9, oc.z], scale: [0.55, 1.15, 0.55], color: rgb, emissive: 0.55 },
      { pos: [oc.x + 0.7, oc.y + 0.55, oc.z - 0.3], scale: [0.35, 0.7, 0.35], color: rgb, emissive: 0.42 },
      { pos: [oc.x - 0.65, oc.y + 0.45, oc.z + 0.4], scale: [0.3, 0.55, 0.3], color: rgb, emissive: 0.36 }
    );
    surfaceMarkers.push({
      kind: 'outcrop',
      label: `${oc.shortLabel} · ${Math.round(oc.distM)} m`,
      color: `rgb(${Math.round(rgb[0] * 255)},${Math.round(rgb[1] * 255)},${Math.round(rgb[2] * 255)})`,
      posChart: [oc.x, oc.y + 2.4, oc.z],
      isNavTarget: Boolean(sState?.autopilotOutcropId && sState.autopilotOutcropId === oc.id)
    });
  }

  const localBeaconIds = new Set();
  for (const bc of (sState?.deployedBeacons || [])) {
    localBeaconIds.add(bc.id);
    const [bx, by, bz] = bc.worldPos;
    surfBoxes.push(
      { pos: [bx, by + 0.5, bz], scale: [0.55, 0.55, 0.55], color: [0.95, 0.76, 0.24], emissive: 0.45 },
      { pos: [bx, by + 1.8, bz], scale: [0.16, 1.15, 0.16], color: [0.98, 0.88, 0.45], emissive: 0.65 },
      { pos: [bx, by + 3.05, bz], scale: [0.28, 0.28, 0.28], color: [0.28, 0.94, 1.0], emissive: 0.95 }
    );
    const bDist = Math.round(Math.hypot(bx - pPos[0], bz - pPos[2]));
    surfaceMarkers.push({
      kind: 'beacon',
      label: `${bc.name} · ${bDist} m`,
      color: '#fbbf24',
      posChart: [bx, by + 3.6, bz]
    });
    radarBeacons.push({ posXZ: [bx, bz], remote: false });
  }

  // Remote PeerCompute surface beacons on the same body
  for (const st of Object.values(netStructures || {})) {
    const stId = st?.structureId || st?.id;
    if (!st || (stId && localBeaconIds.has(stId))) continue;
    if (st.systemId !== systemId || st.bodyId !== bodyId || !Array.isArray(st.surfacePosXZ)) continue;
    const bx = Number(st.surfacePosXZ[0]) || 0;
    const bz = Number(st.surfacePosXZ[1]) || 0;
    const by = Number(evalHeightAt(bx, bz)) || 0;
    surfBoxes.push(
      { pos: [bx, by + 0.5, bz], scale: [0.55, 0.55, 0.55], color: [0.25, 0.96, 0.58], emissive: 0.5 },
      { pos: [bx, by + 1.8, bz], scale: [0.16, 1.15, 0.16], color: [0.42, 1.0, 0.72], emissive: 0.7 },
      { pos: [bx, by + 3.05, bz], scale: [0.28, 0.28, 0.28], color: [0.85, 1.0, 0.92], emissive: 0.95 }
    );
    const bDist = Math.round(Math.hypot(bx - pPos[0], bz - pPos[2]));
    surfaceMarkers.push({
      kind: 'beacon',
      label: `${st.name || 'Peer Outpost'} · ${bDist} m`,
      color: '#4ade80',
      posChart: [bx, by + 3.6, bz]
    });
    radarBeacons.push({ posXZ: [bx, bz], remote: true });
  }

  if (sState?.customWaypoint) {
    const wp = sState.customWaypoint;
    surfBoxes.push(
      { pos: [wp.x, wp.y + 1.2, wp.z], scale: [0.12, 1.2, 0.12], color: [0.24, 0.90, 1.0], emissive: 0.75 },
      { pos: [wp.x, wp.y + 2.6, wp.z], scale: [0.28, 0.28, 0.28], color: [0.68, 0.96, 1.0], emissive: 0.95 }
    );
    const wDist = Math.round(Math.hypot(wp.x - pPos[0], wp.z - pPos[2]));
    surfaceMarkers.push({
      kind: 'outcrop',
      label: `${wp.label} · ${wDist} m`,
      color: '#38e0ff',
      posChart: [wp.x, wp.y + 3.1, wp.z],
      isNavTarget: true
    });
  }

  if (sState?.drillActive || (sState?.autoLanding && altM < 10.0)) {
    const t = Number(timeS) || 0;
    const isDrill = Boolean(sState?.drillActive);
    const ocRgb = Array.isArray(sState?.activeOutcrop?.color) ? sState.activeOutcrop.color : [0.35, 0.92, 1.0];
    const brightOc = [
      Math.min(1, ocRgb[0] * 0.45 + 0.55),
      Math.min(1, ocRgb[1] * 0.45 + 0.55),
      Math.min(1, ocRgb[2] * 0.45 + 0.55)
    ];
    for (let k = 0; k < 6; k += 1) {
      const ang = t * 3.8 + (k / 6) * Math.PI * 2;
      const rad = 0.6 + ((t * 2.2 + k * 0.37) % 1.8);
      surfBoxes.push({
        pos: [
          pPos[0] + Math.cos(ang) * rad,
          groundHeightM + (isDrill ? 0.18 + (k % 3) * 0.18 : 0.10 + (k % 3) * 0.12),
          pPos[2] + Math.sin(ang) * rad
        ],
        scale: [0.055, 0.055, 0.055],
        color: isDrill
          ? (k % 2 === 0 ? ocRgb : brightOc)
          : (k % 2 === 0 ? [0.72, 0.68, 0.60] : [0.56, 0.54, 0.50]),
        emissive: isDrill ? 0.78 : 0.22
      });
    }
  }

  for (const s of (skyEphemeris?.skySpheres || [])) {
    if (s.kind !== 0 && s.kind !== 2 && s.id !== skyEphemeris?.sunSkyBody?.id) continue;
    const isStarSky = s.kind === 0 || s.id === skyEphemeris?.sunSkyBody?.id;
    surfaceMarkers.push({
      kind: 'sky',
      label: `${s.name} · ${formatRangeFn(s.distM)}`,
      color: isStarSky ? '#ffefc8' : '#cfe5ff',
      borderColor: isStarSky ? 'rgba(255,212,130,0.4)' : 'rgba(130,178,255,0.35)',
      posChart: [
        eyeSurf[0] + s.posOffset[0],
        eyeSurf[1] + s.posOffset[1] + s.radius * 0.08,
        eyeSurf[2] + s.posOffset[2]
      ]
    });
  }

  const sunCorona = skyEphemeris?.sunSkyBody
    ? {
      posChart: [
        eyeSurf[0] + skyEphemeris.sunSkyBody.posOffset[0],
        eyeSurf[1] + skyEphemeris.sunSkyBody.posOffset[1],
        eyeSurf[2] + skyEphemeris.sunSkyBody.posOffset[2]
      ],
      alpha: 0.55,
      color: skyEphemeris.sunSkyBody.color0
    }
    : null;

  return { surfBoxes, surfaceMarkers, radarBeacons, groundShadow, sunCorona };
}
