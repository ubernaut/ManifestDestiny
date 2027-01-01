// Manifest Destiny — Main Game Orchestrator (Milestone 3)
// Full first-principles WebGPU rewrite inside ULG2's 40-OOM Workshop environment:
//   BIG_BANG (0 -> 16.0 Gyr FLRW TreePM expansion & CMB cooling)
//     -> GALAXY_SELECT (auto-focused on most populated spiral galaxy via PeerCompute)
//     -> NEBULAR_GENESIS (realtime GPU protoplanetary disk coalescence)
//     -> SYSTEM_PREVIEW (cooled planets, 3D SPH geology, spectrograph, focus tracking, back-out!)
//     -> PROBE_PLAY (multi-part 3D VNProbe, mining laser + sparks, PeerCompute live peers/structures)
//     <-> WORKSHOP_BUILD (resource-gated ULG2 Workshop PBR, isotopes, Wings3D, live multiphysics!)

import {
  AU_M,
  COSMIC_STATE_AT_16_GYR,
  SCALE_BANDS_M,
  TARGET_UNIVERSE_AGE_GYR,
  UNIVERSE_SEED
} from './core/universeConstants.js';
import { GAME_PHASES, createGameStateMachine } from './core/gameStateMachine.js';
import { createScaleBridge40Oom } from './core/scaleBridge40Oom.js';
import { createElementalInventory } from './sim/resourceEconomy.js';
import { createStarterVnProbeAssembly } from './workshop/vnProbeBlueprints.js';
import { createWorkshopCoreBridge } from './workshop/workshopCoreBridge.js';
import { createWorkshopUiController } from './workshop/workshopUiController.js';
import { createCosmologySim } from './sim/cosmologySim.js';
import { createGalaxySim } from './sim/galaxySim.js';
import { createNebularGenesisSim } from './sim/nebularGenesisSim.js';
import { createSolarSystemSim } from './sim/solarSystemSim.js';
import { createPlanetInspectionManager } from './sim/planetInspectionSim.js';
import { createChildProbeFleet } from './sim/childProbeFleet.js';
import {
  bodyPositionM,
  createProbeState,
  stepProbePhysics,
  stepResourceHarvesting
} from './sim/probePhysics.js';
import { createPeerComputeUniverse } from './net/peerComputeUniverse.js';
import { createUnified40OomRenderer } from './render/unified40OomRenderer.js';
import { pickNearestCandidate, rayFromCameraScreen } from './render/picking.js';
import { createHudController } from './ui/hudController.js';
import { createAudioSynth } from './ui/audioSynth.js';
import { stepSmoothOrbitTrackingTarget } from '@ulg/src/demos/ulgWorkshopRenderer.js';
import { resolveWorkshopMaterial } from '@ulg/src/runtime/unified/workshopMaterialPhysics.js';
import { readXboxGamepadInput } from '@ulg/src/demos/ufoFlightController.js';
import { clamp } from './core/deterministicRng.js';

function showWebGpuFallback(message) {
  const div = document.createElement('div');
  div.className = 'webgpu-fallback';
  const box = document.createElement('div');
  const h1 = document.createElement('h1');
  h1.textContent = 'WebGPU Required';
  const p = document.createElement('p');
  p.textContent = message;
  box.append(h1, p);
  div.append(box);
  document.body.append(div);
}

function buildOrbitRingVerts(radius, color = [0.35, 0.58, 0.92, 0.34], segs = 96, y = 0) {
  const out = [];
  for (let i = 0; i < segs; i += 1) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    out.push(
      Math.cos(a0) * radius, y, Math.sin(a0) * radius, ...color,
      Math.cos(a1) * radius, y, Math.sin(a1) * radius, ...color
    );
  }
  return out;
}

function auToSceneRadius(aAu) {
  const r = Math.max(0.0, Number(aAu) || 0);
  if (r <= 0.001) return 0;
  return 1.35 + Math.pow(r, 0.58) * 3.1;
}

function auPosToScene(posAu) {
  const rAu = Math.hypot(posAu[0] || 0, posAu[2] || 0);
  if (rAu < 1e-4) return [0, 0, 0];
  const rScene = auToSceneRadius(rAu);
  const s = rScene / rAu;
  return [(posAu[0] || 0) * s, (posAu[1] || 0) * s * 0.4, (posAu[2] || 0) * s];
}

function starVisualColor(tempK) {
  const t = clamp((Number(tempK) || 5778) / 10000, 0.25, 1.5);
  if (t < 0.4) return [1.0, 0.56, 0.30];
  if (t < 0.65) return [1.0, 0.88, 0.64];
  if (t < 0.95) return [0.95, 0.96, 1.0];
  return [0.66, 0.82, 1.0];
}

function appendAssemblyBoxes(partBoxes, origin, parts, visualScale = 0.24, tintOverride = null) {
  for (let i = 0; i < Math.min(24, parts.length); i += 1) {
    const p = parts[i];
    let color = tintOverride;
    if (!color) {
      try {
        const mat = resolveWorkshopMaterial(p.material, p.isotope, p.polytopeId);
        color = Array.isArray(mat.albedoLinear)
          ? [clamp(mat.albedoLinear[0] * 1.4, 0.15, 1.0), clamp(mat.albedoLinear[1] * 1.4, 0.15, 1.0), clamp(mat.albedoLinear[2] * 1.4, 0.15, 1.0)]
          : [0.65, 0.72, 0.82];
      } catch {
        color = [0.65, 0.72, 0.82];
      }
    }
    const sx = Math.max(0.05, Number(p.scale?.[0]) || 0.2) * visualScale;
    const sy = Math.max(0.05, Number(p.scale?.[1]) || 0.2) * visualScale;
    const sz = Math.max(0.05, Number(p.scale?.[2]) || 0.2) * visualScale;
    partBoxes.push({
      pos: [
        origin[0] + (Number(p.pos?.[0]) || 0) * visualScale,
        origin[1] + (Number(p.pos?.[1]) || 0) * visualScale,
        origin[2] + (Number(p.pos?.[2]) || 0) * visualScale
      ],
      scale: [sx, sy, sz],
      color,
      emissive: p.coilCurrentA > 100 ? 0.35 : 0.1
    });
  }
}

async function boot() {
  const canvas = document.getElementById('md-canvas');
  const hudRoot = document.getElementById('md-hud');
  if (!canvas || !hudRoot) return;

  if (!navigator.gpu) {
    showWebGpuFallback('Manifest Destiny runs real-time ULG2 WebGPU astrophysics & Workshop shaders. Please use a WebGPU-capable browser.');
    return;
  }

  let adapter = null;
  let device = null;
  try {
    adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) {
      showWebGpuFallback('No compatible WebGPU adapter was found on this device.');
      return;
    }
    device = await adapter.requestDevice();
  } catch (err) {
    showWebGpuFallback(`WebGPU initialization failed: ${err?.message || err}`);
    return;
  }

  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.floor(window.innerWidth * dpr));
    const h = Math.max(1, Math.floor(window.innerHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
  }
  resizeCanvas();
  window.addEventListener('resize', resizeCanvas);

  const urlParams = new URLSearchParams(window.location.search || '');
  const deepGalaxyId = urlParams.get('galaxy') || null;
  const deepSystemId = urlParams.get('system') || null;
  const customRoom = urlParams.get('room') || undefined;

  const sm = createGameStateMachine({ phase: GAME_PHASES.BIG_BANG });
  const scaleBridge = createScaleBridge40Oom({ initialScaleM: SCALE_BANDS_M.cosmicWeb });
  const inventory = createElementalInventory({}, { maxCapacityKg: 60_000 });
  const renderer = createUnified40OomRenderer(device, canvas);
  const net = createPeerComputeUniverse({ roomId: customRoom, enableNodeKernel: true, enableBroadcastChannel: true });
  const planetInspector = createPlanetInspectionManager(device);
  const childFleet = createChildProbeFleet();
  const audio = createAudioSynth();
  audio.playBigBangPulse();

  const cosmologySim = createCosmologySim(device, { seed: UNIVERSE_SEED });
  let galaxySim = null;
  let nebularSim = null;
  let systemSim = null;
  let activeGalaxy = null;
  let probeState = createProbeState();
  let lastRenderFrame = null;
  let hudRef = null;
  let lastPresencePushMs = 0;
  let lastDepletionPushMs = 0;

  let camYaw = 0.55;
  let camPitch = 0.44;
  let camDist = 20.0;
  let camTarget = [0, 0, 0];
  let smoothTargetVel = [0, 0, 0];
  let prevDesiredTarget = [0, 0, 0];
  let planetFocusMode = false;
  let followProbeCamera = false;
  let selectedWorkshopGizmoPos = null;

  const workshopBridge = createWorkshopCoreBridge({
    device,
    inventory,
    initialAssembly: createStarterVnProbeAssembly(),
    onAssemblyChanged: () => {
      if (sm.getState().phase === GAME_PHASES.WORKSHOP_BUILD) {
        camDist = Math.max(5.8, workshopBridge.getAssemblyBoundR() * 2.75);
      }
      audio.playBuildSuccess();
      workshopUi?.render();
      hudRef?.update(buildHudContext(true));
    },
    onReplicaBuilt: ({ bom }) => {
      const sys = systemSim?.getSystemSummary();
      const sysId = sys?.systemId || 'unknown';
      const id = `replica-${Date.now().toString(36)}`;
      childFleet.spawnChildProbe({
        id,
        systemId: sysId,
        posM: [probeState.posM[0] + 1.5e8, probeState.posM[1], probeState.posM[2]],
        targetBodyId: probeState.targetBodyId
      });
      net.publishStructure(id, {
        systemId: sysId,
        galaxyId: activeGalaxy?.id || 'gal-spiral-0',
        name: 'Child VNProbe Seed',
        posM: [...probeState.posM],
        massKg: bom.totalMassKg
      });
    }
  });

  const workshopUi = createWorkshopUiController({
    bridge: workshopBridge,
    inventory,
    onReturnToFlight: () => {
      workshopBridge.stopLivePhysicsTest();
      selectedWorkshopGizmoPos = null;
      sm.transition(GAME_PHASES.PROBE_PLAY);
      scaleBridge.setTargetScaleM(SCALE_BANDS_M.system * 0.4);
      camDist = followProbeCamera ? 5.2 : 18.0;
      hudRef?.update(buildHudContext(true));
    },
    onSelectPart: (_idx, part) => {
      selectedWorkshopGizmoPos = part?.pos ? [...part.pos] : null;
    },
    showToast: (msg, kind, ms) => hudRef?.showToast(msg, kind, ms)
  });

  function triggerBodyInspection(bodyId) {
    if (!systemSim) return;
    const body = systemSim.getBodyById(bodyId);
    if (!body) return;
    const sysId = systemSim.getSystemSummary()?.systemId || '';
    planetInspector.inspectBody(body, {
      systemId: sysId,
      onReady: () => {
        hudRef?.update(buildHudContext(true));
      }
    });
  }

  function enterGalaxySelect(preferredGalaxyId = null) {
    if (nebularSim) { nebularSim.dispose(); nebularSim = null; }
    if (systemSim) { systemSim.dispose(); systemSim = null; }
    planetInspector.clear();
    audio.setMiningHum(false);
    planetFocusMode = false;
    followProbeCamera = false;
    const allGalaxies = cosmologySim.getGalaxies();
    const spiralPick = net.chooseMostPopulatedSpiralGalaxy(allGalaxies);
    const chosen = (preferredGalaxyId && allGalaxies.find((g) => g.id === preferredGalaxyId))
      || (deepGalaxyId && allGalaxies.find((g) => g.id === deepGalaxyId))
      || spiralPick?.galaxy
      || allGalaxies[0];
    if (!chosen) return;

    if (!activeGalaxy || activeGalaxy.id !== chosen.id || !galaxySim) {
      if (galaxySim) galaxySim.dispose();
      activeGalaxy = chosen;
      galaxySim = createGalaxySim(device, activeGalaxy);
    }

    const firstStar = (deepSystemId && galaxySim.getStarById(deepSystemId)) || galaxySim.getStarSystems()[0] || null;
    if (sm.getState().phase !== GAME_PHASES.GALAXY_SELECT) {
      sm.transition(GAME_PHASES.GALAXY_SELECT, {
        selectedGalaxyId: activeGalaxy.id,
        selectedSystemId: firstStar?.id || null
      });
    } else {
      sm.updateSelection({
        selectedGalaxyId: activeGalaxy.id,
        selectedSystemId: firstStar?.id || null
      });
    }

    scaleBridge.setTargetScaleM(SCALE_BANDS_M.galaxy);
    camTarget = [0, 0, 0];
    camDist = 20.0;
    camPitch = 0.56;
    net.publishPresence({
      galaxyId: activeGalaxy.id,
      systemId: null,
      phase: GAME_PHASES.GALAXY_SELECT
    });
    const otherCnt = spiralPick?.playerCount || 0;
    hudRef?.showToast(
      `16.0 Gyr reached — spiral galaxy ${activeGalaxy.name} (${otherCnt} other player${otherCnt === 1 ? '' : 's'})`,
      'success'
    );
    hudRef?.update(buildHudContext(true));
  }

  function startNebularGenesis(starId) {
    if (!galaxySim) return;
    const star = galaxySim.getStarById(starId) || galaxySim.getStarSystems()[0];
    if (!star) return;
    if (nebularSim) nebularSim.dispose();
    if (systemSim) { systemSim.dispose(); systemSim = null; }
    nebularSim = createNebularGenesisSim(device, star, {
      seedBump: sm.getState().nebularSeedBump
    });
    sm.transition(GAME_PHASES.NEBULAR_GENESIS, {
      selectedGalaxyId: activeGalaxy?.id,
      selectedSystemId: star.id,
      selectedBodyId: null
    });
    scaleBridge.setTargetScaleM(SCALE_BANDS_M.stellar * 0.005);
    camTarget = [0, 0, 0];
    camDist = 17.5;
    camPitch = 0.62;
    net.publishPresence({
      galaxyId: activeGalaxy?.id,
      systemId: star.id,
      phase: GAME_PHASES.NEBULAR_GENESIS
    });
    hudRef?.update(buildHudContext(true));
  }

  function enterSystemPreview() {
    const synth = nebularSim?.getSynthesizedSystem();
    if (!synth) return;
    if (systemSim) systemSim.dispose();
    planetInspector.clear();
    systemSim = createSolarSystemSim(device, synth);
    const defaultBody = systemSim.getBodies().find((b) => !b.isStar) || systemSim.getBodies()[0];
    planetFocusMode = false;
    sm.transition(GAME_PHASES.SYSTEM_PREVIEW, {
      selectedBodyId: defaultBody?.id || null
    });
    audio.playNebulaSettleChime();
    scaleBridge.setTargetScaleM(SCALE_BANDS_M.system);
    camTarget = [0, 0, 0];
    camDist = 24.0;
    camPitch = 0.52;
    if (defaultBody) triggerBodyInspection(defaultBody.id);
    hudRef?.update(buildHudContext(true));
  }

  function deployProbeAtSelectedBody(bodyId) {
    if (!systemSim) return;
    const body = systemSim.getBodyById(bodyId) || systemSim.getBodies().find((b) => !b.isStar);
    if (!body) return;
    const bp = bodyPositionM(body);
    const standOff = Math.max(body.radiusM * 3.0, 2e7);
    probeState = createProbeState({
      posM: [bp[0] + standOff, bp[1], bp[2]],
      velMS: [...(body.velMS || [0, 0, 0])],
      targetBodyId: body.id
    });
    const sysSum = systemSim.getSystemSummary();
    net.claimSystem(sysSum.systemId, activeGalaxy?.id);
    planetFocusMode = false;
    sm.transition(GAME_PHASES.PROBE_PLAY, { selectedBodyId: body.id });
    scaleBridge.setTargetScaleM(SCALE_BANDS_M.probe * 10);
    camDist = 16.0;
    camPitch = 0.42;
    net.publishPresence({
      galaxyId: activeGalaxy?.id,
      systemId: sysSum.systemId,
      bodyId: body.id,
      probePosM: [...probeState.posM],
      phase: GAME_PHASES.PROBE_PLAY
    });
    hudRef?.showToast(`VNProbe deployed in orbit of ${body.name}`, 'success');
    hudRef?.update(buildHudContext(true));
  }

  const hud = createHudController({
    rootEl: hudRoot,
    workshopMountEl: workshopUi.el,
    callbacks: {
      onSkipBigBang: async () => {
        await cosmologySim.skipTo16Gyr();
        enterGalaxySelect();
      },
      onSelectGalaxy: (galId) => {
        enterGalaxySelect(galId);
      },
      onSelectStar: (starId) => {
        sm.updateSelection({ selectedSystemId: starId });
        hudRef?.update(buildHudContext(true));
      },
      onSimulateStar: (starId) => {
        startNebularGenesis(starId);
      },
      onCompleteNebula: async () => {
        if (!nebularSim) return;
        await nebularSim.completeNow();
        enterSystemPreview();
      },
      onBackToGalaxy: () => {
        enterGalaxySelect(activeGalaxy?.id);
      },
      onSelectBody: (bodyId) => {
        sm.updateSelection({ selectedBodyId: bodyId });
        probeState.targetBodyId = bodyId;
        triggerBodyInspection(bodyId);
        hudRef?.update(buildHudContext(true));
      },
      onTogglePlanetFocus: () => {
        planetFocusMode = !planetFocusMode;
        if (planetFocusMode && systemSim) {
          const sel = systemSim.getBodyById(sm.getState().selectedBodyId);
          if (sel) {
            const p = auPosToScene(sel.posAu);
            // Frame planet at a dramatic side-lit crescent angle so the star never blocks the lens
            camYaw = Math.atan2(p[0], p[2]) + 1.05;
            camPitch = 0.24;
          }
        }
        camDist = planetFocusMode ? 2.6 : 24.0;
        hudRef?.update(buildHudContext(true));
      },
      onToggleProbeCamera: () => {
        followProbeCamera = !followProbeCamera;
        camDist = followProbeCamera ? 4.8 : 16.0;
        hudRef?.update(buildHudContext(true));
      },
      onDeployProbe: (bodyId) => {
        deployProbeAtSelectedBody(bodyId);
      },
      onApproachTarget: () => {
        probeState.autopilotApproach = true;
        hudRef?.showToast('Autopilot engaged — matching target orbit', 'info');
      },
      onToggleMining: () => {
        probeState.miningActive = !probeState.miningActive;
        if (probeState.miningActive) {
          const target = systemSim?.getBodyById(probeState.targetBodyId || sm.getState().selectedBodyId);
          if (target) {
            const tp = bodyPositionM(target);
            const d = Math.hypot(probeState.posM[0] - tp[0], probeState.posM[1] - tp[1], probeState.posM[2] - tp[2]);
            if (d > target.radiusM + 2.5e10) {
              probeState.autopilotApproach = true;
              hudRef?.showToast(`Approaching ${target.name} to enter mining range...`, 'info');
            }
          }
        }
        hudRef?.update(buildHudContext(true));
      },
      onOpenWorkshop: () => {
        probeState.miningActive = false;
        audio.setMiningHum(false);
        sm.transition(GAME_PHASES.WORKSHOP_BUILD);
        scaleBridge.setTargetScaleM(SCALE_BANDS_M.probe);
        camTarget = [0.55, 0.1, 0];
        camDist = Math.max(5.8, workshopBridge.getAssemblyBoundR() * 2.75);
        camPitch = 0.36;
        camYaw = 0.72;
        workshopUi.render();
        hudRef?.update(buildHudContext(true));
      },
      onCopyInvite: () => {
        const u = new URL(window.location.href);
        if (activeGalaxy?.id) u.searchParams.set('galaxy', activeGalaxy.id);
        const sysId = sm.getState().selectedSystemId;
        if (sysId) u.searchParams.set('system', sysId);
        if (customRoom) u.searchParams.set('room', customRoom);
        navigator.clipboard?.writeText(u.toString()).catch(() => {});
        hudRef?.showToast(`Invite link copied for ${activeGalaxy?.name || 'universe'}!`, 'success');
      },
      onToggleMute: () => {
        const next = !audio.isMuted();
        audio.setMuted(next);
        return next;
      },
      onWarpToPeer: (peerId) => {
        const peer = net.getSnapshot().presence?.[peerId];
        if (!peer) return;
        if (peer.systemId === systemSim?.getSystemSummary()?.systemId && Array.isArray(peer.probePosM)) {
          probeState.posM = [peer.probePosM[0] + 1e7, peer.probePosM[1], peer.probePosM[2]];
          probeState.velMS = [...(peer.probeVelMS || [0, 0, 0])];
          followProbeCamera = true;
          camDist = 5.2;
          hudRef?.showToast(`Warped beside ${peer.callsign}!`, 'success');
        } else if (peer.galaxyId) {
          enterGalaxySelect(peer.galaxyId);
        }
      }
    }
  });
  hudRef = hud;
  sm.subscribe(() => {
    hudRef?.clearToast();
  });

  function buildHudContext(forceRebuild = false) {
    const state = sm.getState();
    const cosmoState = cosmologySim.getState();
    const bodies = systemSim ? systemSim.getBodies() : [];
    const starSystems = galaxySim ? galaxySim.getStarSystems() : [];
    const selStar = starSystems.find((s) => s.id === state.selectedSystemId) || null;
    const sysId = systemSim?.getSystemSummary()?.systemId || null;
    return {
      phase: state.phase,
      scaleChart: scaleBridge.getChart(),
      cosmicAgeGyr: cosmoState.reached16Gyr ? TARGET_UNIVERSE_AGE_GYR : cosmoState.ageGyr,
      cmbTempK: cosmoState.reached16Gyr ? COSMIC_STATE_AT_16_GYR.cmbTempK : cosmoState.cmbTempK,
      netSnap: net.getSnapshot(),
      selfPeerId: net.peerId,
      fleetSummary: childFleet.getFleetSummary(sysId),
      cosmologyState: cosmoState,
      nebularState: nebularSim?.getState() || null,
      galaxies: cosmologySim.getGalaxies(),
      activeGalaxy,
      starSystems,
      selectedStarId: state.selectedSystemId,
      selectedStarName: selStar?.systemName || '',
      bodies,
      selectedBodyId: state.selectedBodyId,
      systemSummary: systemSim?.getSystemSummary() || null,
      coolingProgress: systemSim?.getCoolingProgress() ?? 1,
      planetFocusMode,
      followProbeCamera,
      inspectionState: planetInspector.getState(),
      probeState,
      capabilities: workshopBridge.getCapabilities(),
      inventorySnap: inventory.snapshot(),
      forceRebuild
    };
  }

  const keys = new Set();
  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
    keys.add(e.code);
    const curPhase = sm.getState().phase;
    if (e.code === 'KeyH' && curPhase === GAME_PHASES.PROBE_PLAY) {
      probeState.miningActive = !probeState.miningActive;
      hud.update(buildHudContext(true));
    } else if (e.code === 'KeyB' && curPhase === GAME_PHASES.PROBE_PLAY) {
      probeState.miningActive = false;
      audio.setMiningHum(false);
      sm.transition(GAME_PHASES.WORKSHOP_BUILD);
      scaleBridge.setTargetScaleM(SCALE_BANDS_M.probe);
      camTarget = [0.55, 0.1, 0];
      camDist = Math.max(5.8, workshopBridge.getAssemblyBoundR() * 2.75);
      workshopUi.render();
      hud.update(buildHudContext(true));
    } else if (e.code === 'KeyB' && curPhase === GAME_PHASES.WORKSHOP_BUILD) {
      workshopBridge.stopLivePhysicsTest();
      selectedWorkshopGizmoPos = null;
      sm.transition(GAME_PHASES.PROBE_PLAY);
      hud.update(buildHudContext(true));
    } else if (e.code === 'KeyF' && curPhase === GAME_PHASES.SYSTEM_PREVIEW) {
      planetFocusMode = !planetFocusMode;
      camDist = planetFocusMode ? 2.8 : 24.0;
      hud.update(buildHudContext(true));
    } else if (e.code === 'KeyF' && curPhase === GAME_PHASES.PROBE_PLAY) {
      followProbeCamera = !followProbeCamera;
      camDist = followProbeCamera ? 4.8 : 16.0;
      hud.update(buildHudContext(true));
    } else if (e.code === 'KeyG' && (curPhase === GAME_PHASES.SYSTEM_PREVIEW || curPhase === GAME_PHASES.PROBE_PLAY)) {
      enterGalaxySelect(activeGalaxy?.id);
    }
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));

  let dragging = false;
  let dragMoved = false;
  let lastX = 0;
  let lastY = 0;
  canvas.addEventListener('pointerdown', (e) => {
    dragging = true;
    dragMoved = false;
    lastX = e.clientX;
    lastY = e.clientY;
  });
  window.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    if (Math.hypot(dx, dy) > 2) dragMoved = true;
    camYaw -= dx * 0.007;
    camPitch = clamp(camPitch + dy * 0.006, -1.42, 1.42);
  });
  window.addEventListener('pointerup', (e) => {
    if (dragging && !dragMoved && lastRenderFrame) {
      handleCanvasClick(e.clientX, e.clientY);
    }
    dragging = false;
  });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const factor = Math.exp(e.deltaY * 0.0011);
    camDist = clamp(camDist * factor, 1.8, 70.0);
    scaleBridge.zoomByLog10Delta(e.deltaY * 0.0012);
  }, { passive: false });

  function handleCanvasClick(clientX, clientY) {
    if (!lastRenderFrame) return;
    const phase = sm.getState().phase;
    const rect = canvas.getBoundingClientRect();
    const dpr = canvas.width / Math.max(1, rect.width);
    const sx = (clientX - rect.left) * dpr;
    const sy = (clientY - rect.top) * dpr;
    const ndcX = (sx / canvas.width) * 2 - 1;
    const ndcY = 1 - (sy / canvas.height) * 2;
    const ray = rayFromCameraScreen(
      lastRenderFrame.eye,
      lastRenderFrame.target,
      [0, 1, 0],
      0.85,
      canvas.width / Math.max(1, canvas.height),
      ndcX,
      ndcY
    );

    if (phase === GAME_PHASES.GALAXY_SELECT && galaxySim) {
      const cands = galaxySim.getStarSystems().map((s) => ({
        id: s.id,
        pos: s.posGal,
        radius: 0.45
      }));
      const hit = pickNearestCandidate(cands, ray, lastRenderFrame.vp, canvas.width, canvas.height, sx, sy, { screenPickRadiusPx: 30 });
      if (hit) {
        sm.updateSelection({ selectedSystemId: hit.id });
        hud.update(buildHudContext(true));
      }
    } else if ((phase === GAME_PHASES.SYSTEM_PREVIEW || phase === GAME_PHASES.PROBE_PLAY) && systemSim) {
      const cands = systemSim.getBodies().map((b) => ({
        id: b.id,
        pos: auPosToScene(b.posAu),
        radius: b.isStar ? 1.1 : Math.max(0.35, 0.25 + Math.log10(Math.max(10, b.radiusKm || 1000)) * 0.14)
      }));
      const hit = pickNearestCandidate(cands, ray, lastRenderFrame.vp, canvas.width, canvas.height, sx, sy, { screenPickRadiusPx: 32 });
      if (hit) {
        sm.updateSelection({ selectedBodyId: hit.id });
        probeState.targetBodyId = hit.id;
        triggerBodyInspection(hit.id);
        hud.update(buildHudContext(true));
      }
    }
  }

  net.start().catch(() => {});

  window.__manifestDestiny = {
    getState: () => ({
      sm: sm.getState(),
      cosmology: cosmologySim.getState(),
      nebula: nebularSim?.getState() || null,
      system: systemSim?.getSystemSummary() || null,
      activeGalaxy: activeGalaxy?.id || null,
      coolingProgress: systemSim?.getCoolingProgress() ?? 0,
      inspection: planetInspector.getState(),
      probe: { ...probeState, posM: [...probeState.posM], velMS: [...probeState.velMS] },
      inventory: inventory.snapshot(),
      workshopParts: workshopBridge.getAssembly().parts.length,
      workshopPhysicsPlaying: workshopBridge.isPhysicsPlaying(),
      workshopPhysicsTelemetry: workshopBridge.getPhysicsTelemetry(),
      capabilities: workshopBridge.getCapabilities(),
      net: net.getSnapshot()
    }),
    skipBigBang: async () => { await cosmologySim.skipTo16Gyr(); enterGalaxySelect(); },
    completeNebula: async () => { if (nebularSim) { await nebularSim.completeNow(); enterSystemPreview(); } },
    selectGalaxy: (galId) => enterGalaxySelect(galId),
    publishTestStructure: (name = 'Orbital Beacon Relay') => {
      const sys = systemSim?.getSystemSummary();
      return net.publishStructure(`beacon-${Date.now().toString(36)}`, {
        systemId: sys?.systemId || 'unknown',
        galaxyId: activeGalaxy?.id || 'gal-spiral-0',
        name,
        posM: [...probeState.posM]
      });
    },
    approachAndHarvestFast: (kgTarget = 20_000) => {
      if (!systemSim) return false;
      const body = systemSim.getBodyById(probeState.targetBodyId || sm.getState().selectedBodyId) || systemSim.getBodies().find((b) => !b.isStar);
      if (!body) return false;
      const bp = bodyPositionM(body);
      probeState.posM = [bp[0] + Math.max(body.radiusM * 2.1, 5e6), bp[1], bp[2]];
      probeState.velMS = [...(body.velMS || [0, 0, 0])];
      probeState.miningActive = true;
      probeState.targetBodyId = body.id;
      const caps = workshopBridge.getCapabilities();
      const depletions = net.getDepletionsMap();
      for (let i = 0; i < 60 && inventory.totalMassKg() < kgTarget; i += 1) {
        stepResourceHarvesting(probeState, body, body.elementalProfile, inventory, caps, 1.0, {
          harvestRangeM: 2.5e10,
          depletionsKg: depletions
        });
      }
      if (depletions[body.id] > 0) net.publishDepletion(body.id, depletions[body.id]);
      hud.update(buildHudContext(true));
      return true;
    },
    sm,
    net,
    inventory,
    childFleet,
    workshopBridge
  };

  let lastTime = performance.now();
  let disposed = false;

  function frame(now) {
    if (disposed) return;
    const dtS = Math.min(0.05, Math.max(0.001, (now - lastTime) * 0.001));
    lastTime = now;
    const timeS = now * 0.001;

    scaleBridge.step(dtS);
    const phase = sm.getState().phase;

    if (!dragging && (phase === GAME_PHASES.BIG_BANG || phase === GAME_PHASES.GALAXY_SELECT || phase === GAME_PHASES.NEBULAR_GENESIS || phase === GAME_PHASES.SYSTEM_PREVIEW)) {
      camYaw += dtS * (phase === GAME_PHASES.GALAXY_SELECT ? 0.07 : 0.11);
    }

    let desiredTarget = [0, 0, 0];
    if (phase === GAME_PHASES.SYSTEM_PREVIEW && planetFocusMode && systemSim) {
      const sel = systemSim.getBodyById(sm.getState().selectedBodyId);
      if (sel) desiredTarget = auPosToScene(sel.posAu);
    } else if (phase === GAME_PHASES.PROBE_PLAY && followProbeCamera) {
      desiredTarget = auPosToScene([probeState.posM[0] / AU_M, probeState.posM[1] / AU_M, probeState.posM[2] / AU_M]);
    } else if (phase === GAME_PHASES.WORKSHOP_BUILD) {
      desiredTarget = [0.55, 0.1, 0];
    }

    if (phase !== GAME_PHASES.WORKSHOP_BUILD) {
      const tr = stepSmoothOrbitTrackingTarget(camTarget, desiredTarget, dtS, {
        prevDesiredTarget,
        smoothVel: smoothTargetVel,
        timeConstantS: 0.12
      });
      camTarget = tr.target;
      smoothTargetVel = tr.smoothVel;
      prevDesiredTarget = desiredTarget;
    }

    const eye = [
      camTarget[0] + Math.cos(camPitch) * Math.sin(camYaw) * camDist,
      camTarget[1] + Math.sin(camPitch) * camDist,
      camTarget[2] + Math.cos(camPitch) * Math.cos(camYaw) * camDist
    ];

    if (phase === GAME_PHASES.BIG_BANG) {
      const cState = cosmologySim.step(dtS);
      const cmbNorm = clamp((Math.log10(Math.max(2.0, cState.cmbTempK)) - Math.log10(2.3)) / (Math.log10(3000) - Math.log10(2.3)), 0, 1);
      lastRenderFrame = renderer.renderSpaceScene({
        eye,
        target: camTarget,
        cmbTempNorm: cmbNorm,
        particleMode: 0,
        particleBuffer: cosmologySim.getResidentBuffer(),
        particleCount: cosmologySim.getParticleCount(),
        boxScale: cosmologySim.getBoxLengthMpc(),
        timeS,
        glowTint: [1.0, 0.55, 0.22, cmbNorm * 0.45]
      });
      if (cState.reached16Gyr) {
        enterGalaxySelect();
      }
    } else if (phase === GAME_PHASES.GALAXY_SELECT && galaxySim) {
      galaxySim.step(dtS);
      const stars = galaxySim.getStarSystems();
      const selId = sm.getState().selectedSystemId;
      const spheres = stars.map((s, idx) => {
        const isSel = s.id === selId;
        const pColor = starVisualColor(s.stars?.[0]?.effectiveTempK);
        return {
          pos: s.posGal,
          radius: isSel ? 0.28 : 0.12,
          color0: pColor,
          color1: [0.95, 0.65, 0.35],
          kind: 0,
          emissive: isSel ? 1.2 : 0.75,
          selected: isSel,
          seed: idx * 2.1
        };
      });
      spheres.push({
        pos: [0, 0, 0],
        radius: 0.32,
        color0: [1.0, 0.90, 0.62],
        color1: [1.0, 0.55, 0.2],
        kind: 0,
        emissive: 1.5,
        seed: 0.1
      });
      lastRenderFrame = renderer.renderSpaceScene({
        eye,
        target: camTarget,
        cmbTempNorm: 0,
        particleMode: 1,
        particleBuffer: galaxySim.getResidentBuffer(),
        particleCount: galaxySim.getBodyCount(),
        timeS,
        glowTint: [0.42, 0.56, 1.0, 0.12],
        spheres
      });
    } else if (phase === GAME_PHASES.NEBULAR_GENESIS && nebularSim) {
      const nState = nebularSim.step(dtS);
      const fade = nState.progress > 0.8 ? clamp(1.0 - (nState.progress - 0.8) / 0.2, 0.15, 1.0) : 1.0;
      const rSpheres = nebularSim.getRenderSpheres().map((s, idx) => ({
        pos: s.pos,
        radius: s.radius * 1.15,
        color0: s.color0,
        color1: s.color1,
        kind: s.kind,
        atm: s.atm,
        cooling: clamp((nState.progress - 0.35) / 0.65, 0, 1),
        emissive: idx === 0 ? 1.4 : 0,
        seed: s.seed || idx * 1.9
      }));
      const snowVisR = clamp(0.88 + Math.log10(Math.max(0.2, nState.snowLineAu) + 1) * 3.8, 1.5, 9.0);
      const snowLineVerts = new Float32Array(buildOrbitRingVerts(snowVisR, [0.35, 0.92, 1.0, 0.55], 80));
      lastRenderFrame = renderer.renderSpaceScene({
        eye,
        target: camTarget,
        cmbTempNorm: 0,
        particleMode: 2,
        particleBuffer: nebularSim.getResidentParcelsBuffer(),
        particleCount: nebularSim.getParcelCount(),
        alphaMul: fade,
        timeS,
        glowTint: [1.0, 0.68, 0.30, 0.20],
        spheres: rSpheres,
        lineVerts: snowLineVerts
      });
      if (nState.complete && nebularSim.getSynthesizedSystem()) {
        enterSystemPreview();
      }
    } else if ((phase === GAME_PHASES.SYSTEM_PREVIEW || phase === GAME_PHASES.PROBE_PLAY) && systemSim) {
      systemSim.step(dtS);
      const bodies = systemSim.getBodies();
      const cool = systemSim.getCoolingProgress();
      const selId = sm.getState().selectedBodyId;
      const lineList = [];
      const spheres = [];
      const partBoxes = [];
      const rings = [];
      const sphMap = planetInspector.getActiveSphMap();
      let sphBodyInstanceIdx = -1;

      for (let i = 0; i < bodies.length; i += 1) {
        const b = bodies[i];
        const pos = auPosToScene(b.posAu);
        const isSel = b.id === selId;
        if (!b.isStar && !b.isMinorBody && b.aAu > 0) {
          lineList.push(...buildOrbitRingVerts(
            auToSceneRadius(b.aAu),
            isSel ? [0.38, 0.90, 1.0, 0.68] : [0.32, 0.48, 0.78, 0.28],
            96
          ));
        }
        const r = b.isStar
          ? 0.92
          : (b.isMinorBody ? 0.16 : clamp(0.18 + Math.log10(Math.max(500, b.radiusKm || 3000)) * 0.13, 0.22, 0.72));
        const hasOcean = String(b.planetClass || '').includes('earth') || String(b.planetClass || '').includes('ocean') || Boolean(sphMap && sphMap.bodyId === b.id && sphMap.hasOcean);
        if (sphMap && sphMap.bodyId === b.id) {
          sphBodyInstanceIdx = spheres.length;
        }
        spheres.push({
          pos,
          radius: r,
          color0: b.color0 || [0.7, 0.65, 0.6],
          color1: b.color1 || [0.25, 0.24, 0.28],
          kind: b.isStar ? 0 : (String(b.planetClass || '').includes('gas') || String(b.planetClass || '').includes('giant') ? 2 : 1),
          atm: b.atm || 0.18,
          cooling: b.isStar ? 1.0 : cool,
          selected: isSel,
          emissive: b.isStar ? 1.35 : 0,
          hasOcean,
          seed: (i + 1) * 3.17
        });
        if (b.ringed) {
          rings.push({
            pos,
            outerRadius: r * 2.35,
            innerRatio: 0.56,
            color: b.ringColor || [0.80, 0.72, 0.58]
          });
        }
      }

      if (phase === GAME_PHASES.PROBE_PLAY) {
        const caps = workshopBridge.getCapabilities();
        let tx = 0, ty = 0, tz = 0;
        if (keys.has('KeyW') || keys.has('ArrowUp')) tz -= 1;
        if (keys.has('KeyS') || keys.has('ArrowDown')) tz += 1;
        if (keys.has('KeyA') || keys.has('ArrowLeft')) tx -= 1;
        if (keys.has('KeyD') || keys.has('ArrowRight')) tx += 1;
        if (keys.has('Space')) ty += 1;
        if (keys.has('KeyC')) ty -= 1;
        const gpRaw = typeof navigator.getGamepads === 'function' ? navigator.getGamepads()?.[0] : null;
        const gp = gpRaw ? readXboxGamepadInput(gpRaw) : null;
        if (gp?.connected) {
          tx += gp.strafe;
          tz -= gp.thrust;
          ty += gp.ascend;
          if (gp.tractor) probeState.miningActive = true;
        }
        if (tx !== 0 || ty !== 0 || tz !== 0) probeState.autopilotApproach = false;

        stepProbePhysics(probeState, bodies, caps, {
          thrustVec: [tx, ty, tz],
          boost: keys.has('ShiftLeft') || keys.has('ShiftRight') || Boolean(gp?.warpBoost > 0.3),
          brake: keys.has('ControlLeft') || Boolean(gp?.brake > 0.3),
          inertialDamper: true,
          driveScale: 2400
        }, dtS);

        const pVis = auPosToScene([probeState.posM[0] / AU_M, probeState.posM[1] / AU_M, probeState.posM[2] / AU_M]);
        const targetBody = systemSim.getBodyById(probeState.targetBodyId || selId);
        const depletions = net.getDepletionsMap();
        const sysIdNow = systemSim.getSystemSummary().systemId;
        const fleetYield = childFleet.stepFleet(sysIdNow, bodies, inventory, depletions, dtS);
        let miningOkNow = false;
        if (probeState.miningActive && targetBody) {
          const res = stepResourceHarvesting(probeState, targetBody, targetBody.elementalProfile, inventory, caps, dtS, {
            harvestRangeM: 2.5e10,
            depletionsKg: depletions
          });
          miningOkNow = res.ok;
          if (res.ok && performance.now() - lastDepletionPushMs > 1200) {
            lastDepletionPushMs = performance.now();
            net.publishDepletion(targetBody.id, depletions[targetBody.id]);
          }
          if (res.ok) {
            const tVis = auPosToScene(targetBody.posAu);
            for (const off of [[0, 0, 0], [0.05, 0.04, 0], [-0.05, -0.04, 0], [0, 0.05, -0.05]]) {
              lineList.push(
                pVis[0] + off[0], pVis[1] + off[1], pVis[2] + off[2], 0.25, 0.96, 1.0, 0.95,
                tVis[0] + off[0] * 1.4, tVis[1] + off[1] * 1.4, tVis[2] + off[2] * 1.4, 1.0, 0.85, 0.35, 0.92
              );
            }
            for (let k = 0; k < 5; k += 1) {
              const frac = (timeS * 1.6 + k * 0.2) % 1.0;
              spheres.push({
                pos: [
                  tVis[0] + (pVis[0] - tVis[0]) * frac,
                  tVis[1] + (pVis[1] - tVis[1]) * frac,
                  tVis[2] + (pVis[2] - tVis[2]) * frac
                ],
                radius: 0.065,
                color0: [1.0, 0.92, 0.45],
                color1: [0.35, 0.96, 1.0],
                kind: 0,
                emissive: 1.4,
                seed: k
              });
            }
          }
        }
        audio.setMiningHum(miningOkNow || fleetYield > 0);

        // Autonomous child VNProbes rendered as golden miniature craft with live harvesting beams
        for (const cp of childFleet.listProbes(sysIdNow)) {
          const cpVis = auPosToScene([cp.posM[0] / AU_M, cp.posM[1] / AU_M, cp.posM[2] / AU_M]);
          partBoxes.push(
            { pos: cpVis, scale: [0.14, 0.11, 0.20], color: [1.0, 0.82, 0.34], emissive: 0.55 },
            { pos: [cpVis[0] + 0.28, cpVis[1], cpVis[2]], scale: [0.16, 0.02, 0.10], color: [0.95, 0.72, 0.26], emissive: 0.4 },
            { pos: [cpVis[0] - 0.28, cpVis[1], cpVis[2]], scale: [0.16, 0.02, 0.10], color: [0.95, 0.72, 0.26], emissive: 0.4 }
          );
          if (cp.beamActive && cp.targetBodyId) {
            const tb = systemSim.getBodyById(cp.targetBodyId);
            if (tb) {
              const tVis = auPosToScene(tb.posAu);
              lineList.push(
                cpVis[0], cpVis[1], cpVis[2], 1.0, 0.88, 0.36, 0.92,
                tVis[0], tVis[1], tVis[2], 1.0, 0.65, 0.20, 0.75
              );
            }
          }
        }

        // Real multi-part 3D VNProbe derived from player's live Workshop assembly!
        appendAssemblyBoxes(partBoxes, pVis, workshopBridge.getAssembly().parts, 0.26);
        if (probeState.throttle > 0.05) {
          const d = probeState.thrustDir;
          lineList.push(
            pVis[0], pVis[1], pVis[2], 0.45, 0.88, 1.0, 0.95,
            pVis[0] - d[0] * 1.1, pVis[1] - d[1] * 1.1, pVis[2] - d[2] * 1.1, 0.25, 0.55, 1.0, 0.2
          );
        }

        // Remote PeerCompute players & shared structures as multi-part 3D craft
        const netSnap = net.getSnapshot();
        const sysId = systemSim.getSystemSummary().systemId;
        for (const peer of Object.values(netSnap.presence)) {
          if (peer.peerId === net.peerId || peer.systemId !== sysId) continue;
          const rPos = auPosToScene([peer.probePosM[0] / AU_M, peer.probePosM[1] / AU_M, peer.probePosM[2] / AU_M]);
          partBoxes.push(
            { pos: rPos, scale: [0.16, 0.12, 0.24], color: [0.35, 1.0, 0.62], emissive: 0.55 },
            { pos: [rPos[0] + 0.34, rPos[1], rPos[2]], scale: [0.18, 0.02, 0.12], color: [0.22, 0.85, 0.48], emissive: 0.4 },
            { pos: [rPos[0] - 0.34, rPos[1], rPos[2]], scale: [0.18, 0.02, 0.12], color: [0.22, 0.85, 0.48], emissive: 0.4 }
          );
        }
        for (const st of Object.values(netSnap.structures)) {
          if (st.systemId !== sysId || !Array.isArray(st.posM)) continue;
          const sPos = auPosToScene([st.posM[0] / AU_M, st.posM[1] / AU_M, st.posM[2] / AU_M]);
          partBoxes.push(
            { pos: [sPos[0] + 0.55, sPos[1] + 0.22, sPos[2]], scale: [0.12, 0.12, 0.12], color: [1.0, 0.82, 0.32], emissive: 0.6 },
            { pos: [sPos[0] + 0.55, sPos[1] + 0.38, sPos[2]], scale: [0.05, 0.16, 0.05], color: [1.0, 0.90, 0.52], emissive: 0.8 }
          );
        }

        if (performance.now() - lastPresencePushMs > 1200) {
          lastPresencePushMs = performance.now();
          net.publishPresence({
            galaxyId: activeGalaxy?.id,
            systemId: sysId,
            bodyId: selId,
            probePosM: [...probeState.posM],
            probeVelMS: [...probeState.velMS],
            probeMassKg: caps.totalMassKg,
            phase: GAME_PHASES.PROBE_PLAY
          });
        }
      }

      lastRenderFrame = renderer.renderSpaceScene({
        eye,
        target: camTarget,
        cmbTempNorm: 0,
        particleMode: 3,
        particleBuffer: systemSim.getResidentBuffer(),
        particleCount: Math.max(0, systemSim.getTotalCount() - systemSim.getMassiveCount()),
        particleOffset: systemSim.getMassiveCount(),
        boxScale: 3.1,
        timeS,
        starLightPos: [0, 0, 0],
        glowTint: [1.0, 0.80, 0.48, 0.10],
        sphMap,
        sphBodyInstanceIdx,
        spheres,
        partBoxes,
        rings,
        lineVerts: lineList.length >= 14 ? new Float32Array(lineList) : null
      });
    } else if (phase === GAME_PHASES.WORKSHOP_BUILD) {
      workshopBridge.stepPhysicsTest(dtS);
      workshopUi.updatePhysicsTelemetryLive();
      renderer.renderWorkshopScene({
        camera: {
          yaw: camYaw,
          pitch: camPitch,
          distance: camDist,
          target: camTarget,
          fovYRad: 0.78
        },
        compiled: workshopBridge.getCompiled(),
        session: workshopBridge.getPhysicsSession(),
        selectedSubIdx: workshopUi.getSelectedPartIndex(),
        gizmoPos: selectedWorkshopGizmoPos,
        overlayMode: workshopBridge.getPhysicsSession() ? 0 : 4,
        lightTheme: false,
        lightsOut: false,
        blackbodyLights: true
      });
    }

    hud.update(buildHudContext(false));
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);

  window.addEventListener('beforeunload', () => {
    disposed = true;
    net.stop();
    cosmologySim.dispose();
    galaxySim?.dispose();
    nebularSim?.dispose();
    systemSim?.dispose();
    planetInspector.dispose();
    workshopBridge.stopLivePhysicsTest();
    renderer.dispose();
  });
}

boot();
