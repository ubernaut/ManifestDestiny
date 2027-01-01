// Pure builder for L0 Cosmic Web, L1 Spiral Galaxy, and live galaxy skybox
// overlays. Extracted from src/main.js so particle cloud scaling, periodic
// halo wrapping, mote markers, and colony wavefront arcs can be unit tested.
import { GAME_PHASES } from '../core/gameStateMachine.js';
import { GAL_UNIT_M, MPC_M, wrapPeriodicMpc } from '../core/continuousCamera.js';
import { buildGalaxyColonyArcPoints } from '../core/orbitalTrajectories.js';
import { clamp } from '../core/deterministicRng.js';

export function buildCosmicAndGalaxySceneOverlays({
  currentWeights,
  phase,
  cam,
  cState,
  cosmologySim,
  cosmoFocusMpc,
  activeGalaxy,
  galaxySim,
  galaxyFocusPos,
  lastPickedMote,
  hoverMote,
  netSnap,
  cmbNorm
}) {
  const particleClouds = [];
  const projectedHalos = [];
  let selectedMoteMarker = null;
  let hoverMoteMarker = null;
  const peerMoteMarkers = [];
  const colonyArcVerts = [];

  // 1. L0 Cosmic Web (true Mpc scale!)
  if (currentWeights.cosmo > 0.01) {
    const cosmoWs = MPC_M / cam.chartScaleM;
    const boxL = cosmologySim.getBoxLengthMpc();
    const bbExpand = phase === GAME_PHASES.BIG_BANG
      ? (0.45 + 0.55 * Math.pow(clamp(cState.progress, 0, 1), 0.6))
      : 1.0;
    particleClouds.push({
      buffer: cosmologySim.getResidentBuffer(),
      count: cosmologySim.getParticleCount(),
      mode: 0,
      worldScale: cosmoWs * bbExpand,
      pointSize: clamp(0.105 * Math.pow(10, clamp(24.6 - cam.log10SpanM, -0.5, 0.5)), 0.04, 0.20),
      alphaGain: 0.56 * currentWeights.cosmo,
      offsetHi: cosmoFocusMpc,
      aux0: phase === GAME_PHASES.BIG_BANG ? 1.0 : 0.0,
      boxScale: boxL,
      cmbNorm
    });
    if (currentWeights.cosmo > 0.08 && cosmologySim.getState().reached16Gyr) {
      const popCounts = netSnap?.countsByGalaxy || {};
      for (const g of cosmologySim.getGalaxies()) {
        if (!g.isSpiral && activeGalaxy?.id !== g.id) continue;
        const dx = wrapPeriodicMpc((g.posMpc?.[0] || 0) - cosmoFocusMpc[0], boxL);
        const dy = wrapPeriodicMpc((g.posMpc?.[1] || 0) - cosmoFocusMpc[1], boxL);
        const dz = wrapPeriodicMpc((g.posMpc?.[2] || 0) - cosmoFocusMpc[2], boxL);
        if (activeGalaxy?.id !== g.id && Math.hypot(dx, dy, dz) > boxL * 0.5) continue;
        projectedHalos.push({
          id: g.id,
          name: g.name,
          isSpiral: g.isSpiral,
          playerCount: popCounts[g.id] || 0,
          isActive: activeGalaxy?.id === g.id,
          posChart: [dx * cosmoWs, dy * cosmoWs, dz * cosmoWs]
        });
      }
    }
  }

  // 2. L1 Spiral Galaxy (live 8,192-star GPU buffer — NO fake yellow spheres!)
  const galWs = GAL_UNIT_M / cam.chartScaleM;
  if (galaxySim && currentWeights.galaxy > 0.01) {
    particleClouds.push({
      buffer: galaxySim.getResidentBuffer(),
      count: galaxySim.getBodyCount(),
      mode: 1,
      worldScale: galWs,
      pointSize: clamp(0.095 * Math.pow(10, clamp(20.9 - cam.log10SpanM, -0.8, 0.6)), 0.035, 0.34),
      alphaGain: 0.85 * currentWeights.galaxy,
      offsetHi: galaxyFocusPos
    });

    if (lastPickedMote) {
      const s = galaxySim.getStarById(lastPickedMote.id);
      const gp = s ? s.posGal : lastPickedMote.posGal;
      selectedMoteMarker = {
        index: lastPickedMote.index,
        label: lastPickedMote.systemName,
        spectral: lastPickedMote.spectral,
        posChart: [
          (gp[0] - galaxyFocusPos[0]) * galWs,
          (gp[1] - galaxyFocusPos[1]) * galWs,
          (gp[2] - galaxyFocusPos[2]) * galWs
        ]
      };
    }
    if (hoverMote) {
      hoverMoteMarker = {
        index: hoverMote.index,
        spectral: hoverMote.spectral,
        posChart: [
          (hoverMote.posGal[0] - galaxyFocusPos[0]) * galWs,
          (hoverMote.posGal[1] - galaxyFocusPos[1]) * galWs,
          (hoverMote.posGal[2] - galaxyFocusPos[2]) * galWs
        ]
      };
    }
    const countsBySys = netSnap?.countsBySystem || {};
    for (const [sid, cnt] of Object.entries(countsBySys)) {
      if (!cnt || !activeGalaxy || !sid.startsWith(`${activeGalaxy.id}:`)) continue;
      const ps = galaxySim.getStarById(sid);
      if (!ps) continue;
      peerMoteMarkers.push({
        count: cnt,
        posChart: [
          (ps.posGal[0] - galaxyFocusPos[0]) * galWs,
          (ps.posGal[1] - galaxyFocusPos[1]) * galWs,
          (ps.posGal[2] - galaxyFocusPos[2]) * galWs
        ]
      });
    }

    // Von Neumann interstellar colony wavefront arcs across claimed star systems
    if (activeGalaxy && currentWeights.galaxy > 0.1) {
      const claimedInGal = Object.values(netSnap?.claims || {})
        .filter((c) => c && c.galaxyId === activeGalaxy.id && c.systemId)
        .sort((a, b) => (Number(a.claimedAtMs) || 0) - (Number(b.claimedAtMs) || 0));
      const arcColor = [0.24, 0.96, 0.62, 0.72 * currentWeights.galaxy];
      for (let i = 1; i < claimedInGal.length; i += 1) {
        const sA = galaxySim.getStarById(claimedInGal[i - 1].systemId);
        const sB = galaxySim.getStarById(claimedInGal[i].systemId);
        if (!sA || !sB || sA.id === sB.id) continue;
        const arcPts = buildGalaxyColonyArcPoints(sA.posGal, sB.posGal, { segments: 18, liftScale: 0.24 });
        for (let k = 0; k < arcPts.length - 1; k += 1) {
          const p0 = arcPts[k];
          const p1 = arcPts[k + 1];
          colonyArcVerts.push(
            (p0[0] - galaxyFocusPos[0]) * galWs, (p0[1] - galaxyFocusPos[1]) * galWs, (p0[2] - galaxyFocusPos[2]) * galWs, ...arcColor,
            (p1[0] - galaxyFocusPos[0]) * galWs, (p1[1] - galaxyFocusPos[1]) * galWs, (p1[2] - galaxyFocusPos[2]) * galWs, ...arcColor
          );
        }
      }
    }
  }

  // 2b. Live celestial spiral-galaxy skybox from clicked star mote's exact 3D position!
  if (galaxySim && currentWeights.galaxySkyBackdrop > 0.02) {
    particleClouds.push({
      buffer: galaxySim.getResidentBuffer(),
      count: galaxySim.getBodyCount(),
      mode: 1,
      isBackdrop: true,
      worldScale: 1.0,
      pointSize: 0.10,
      alphaGain: 0.42 * currentWeights.galaxySkyBackdrop,
      offsetHi: galaxyFocusPos
    });
  }

  return {
    particleClouds,
    projectedHalos,
    selectedMoteMarker,
    hoverMoteMarker,
    peerMoteMarkers,
    colonyArcVerts
  };
}
