// Manifest Destiny — Continuous Zero-Hard-Cut 40-OOM True-Scale Orchestrator (Milestone 5)
//   - Direct GPU mote picking (`createGpuEntityPickerWebGpu`) across 8,192 live spiral-galaxy stars
//   - Seamless continuous logarithmic camera flights & simultaneous multi-layer crossfades
//     from Big Bang Cosmic Web (10^25 m) <-> Spiral Galaxy (10^21 m) <-> Nebular Genesis (linearAuBlend)
//     <-> 1:1 True-Scale Solar System (10^12 m) <-> Planetary Globe (~5.4*R) <-> 4 m VNProbe & Workshop PBR!
//   - Zero nonlinear orbit compression (`auToSceneRadius` / `auPosToScene` deleted!), zero fake yellow beacons!

import {
  AU_M,
  COSMIC_STATE_AT_16_GYR,
  TARGET_UNIVERSE_AGE_GYR,
  UNIVERSE_SEED
} from './core/universeConstants.js';
import { GAME_PHASES, createGameStateMachine } from './core/gameStateMachine.js';
import { createScaleBridge40Oom } from './core/scaleBridge40Oom.js';
import {
  GAL_UNIT_M,
  computeScaleBlendWeights,
  createContinuousCameraController,
  idealBodyFramingLog10Span,
  projectTrueScaleBodyToChart
} from './core/continuousCamera.js';
import { createElementalInventory, formatMassKg } from './sim/resourceEconomy.js';
import {
  computeAssemblyAftNozzleOffsetM,
  computeAssemblyBottomClearanceM,
  computeAssemblyBowOffsetM,
  createStarterVnProbeAssembly
} from './workshop/vnProbeBlueprints.js';
import { createWorkshopCoreBridge } from './workshop/workshopCoreBridge.js';
import { createWorkshopUiController } from './workshop/workshopUiController.js';
import { createCosmologySim } from './sim/cosmologySim.js';
import { createGalaxySim } from './sim/galaxySim.js';
import { createNebularGenesisSim } from './sim/nebularGenesisSim.js';
import { createSolarSystemSim, isSolidLandableBody } from './sim/solarSystemSim.js';
import { createPlanetInspectionManager } from './sim/planetInspectionSim.js';
import { latLonDegToUnitNormal } from './sim/planetaryGeologyEngine.js';
import {
  computeSurfaceSkyBodies,
  computeSurfaceTransitionVeil,
  createPlanetSurfaceSim,
  raycastTerrainHeight
} from './sim/planetSurfaceSim.js';
import { createChildProbeFleet } from './sim/childProbeFleet.js';
import {
  bodyPositionM,
  clampProbeSpeedRelativeToBody,
  createProbeState,
  stepProbePhysics,
  stepResourceHarvesting
} from './sim/probePhysics.js';
import { createPeerComputeUniverse, sanitizeCallsign, sanitizeRoomId } from './net/peerComputeUniverse.js';
import { createUnified40OomRenderer } from './render/unified40OomRenderer.js';
import {
  buildSpaceMiningBeamPrimitives,
  buildSpaceMotionDustVerts,
  buildThrusterPlumeOverlay
} from './render/probeEffects.js';
import { buildProbeFlightSceneOverlays } from './render/probeSceneBuilder.js';
import { createKeyboardShortcutHandler } from './input/keyboardShortcuts.js';
import { createPointerGestureController } from './input/pointerGestures.js';
import {
  WORKSHOP_OVERLAY_FOV_Y_RAD,
  buildSurfaceSceneOverlays,
  computeSurfaceWorkshopCamera
} from './render/surfaceSceneBuilder.js';
import { buildSystemBodyScenePrimitives } from './render/systemSceneBuilder.js';
import { buildCosmicAndGalaxySceneOverlays } from './render/cosmicSceneBuilder.js';
import { buildNebularSceneOverlays } from './render/nebularSceneBuilder.js';
import {
  computeCanvasRayFromClientPoint,
  pickNearestCandidate,
  pickWorkshopPartRay,
  projectWorldToNdc
} from './render/picking.js';
import {
  computeSpaceFlightInput,
  computeSurfaceDriveInput,
  computeWorkshopCameraMatrices,
  getWheelZoomBoundsForPhase
} from './input/flightInput.js';
import { observeGameViewport } from './ui/gameViewport.js';
import { buildInviteUrl, consumeFreshStart, copyInvite, resetSession } from './ui/sessionActions.js';
import { createHudController, formatBodyOrbitLabel, formatHabitableZoneRange, formatStarSpectralSummary } from './ui/hudController.js';
import {
  buildColonySnapshot,
  buildDebugStateSnapshot,
  buildProbeStandOffPosM,
  buildTrueScaleOrbitRingVerts,
  computeHabitableZoneFramingLog10Span,
  starVisualColor
} from './core/sessionHelpers.js';
import { createReticleOverlay } from './ui/reticleOverlay.js';
import { createAudioSynth } from './ui/audioSynth.js';
import { clearGameState, loadGameState, saveGameState, serializeSaveState } from './core/saveStore.js';
import { evaluateMissionProgress } from './core/missionTracker.js';
import { formatTargetRangeM } from './core/orbitalTrajectories.js';
import {
  buildProbeTelemetryBundle,
  computeAtmosphericEntryProfile,
  computeCircularizeVelocityMS,
  computeLocalStellarFluxWM2,
  computeOrbitEclipsePrediction,
  computeSolarRadiationPressureAccel,
  computeStellarEclipseState,
  formatDurationS,
  inferAtmosphericMolarMassKgMol
} from './core/orbitalTelemetry.js';
import { GPU_PICK_LAYOUT } from '@ulg/src/runtime/gpuMath/gpuEntityPickerWebGpu.js';
import { readXboxGamepadInput } from '@ulg/src/demos/ufoFlightController.js';
import { clamp } from './core/deterministicRng.js';

import { requestGraphicsDevice, showWebGpuFallback } from './ui/graphicsStartup.js';

async function boot() {
  const canvas = document.getElementById('md-canvas');
  const reticleCanvas = document.getElementById('md-reticle-canvas');
  const hudRoot = document.getElementById('md-hud');
  if (!canvas || !hudRoot) return;

  const device = await requestGraphicsDevice();
  if (!device) return;

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const urlParams = new URLSearchParams(window.location.search || '');
  const deepGalaxyId = urlParams.get('galaxy') || null;
  const deepSystemId = urlParams.get('system') || null;
  const customRoom = urlParams.get('room') || undefined;
  const freshStart = consumeFreshStart(new URL(window.location.href));

  const savedState = (!freshStart && !customRoom) ? loadGameState() : null;
  const preferredSavedGalaxyId = deepGalaxyId || savedState?.activeGalaxyId || null;
  const preferredSavedSystemId = deepSystemId || savedState?.activeSystemId || null;

  const sm = createGameStateMachine({ phase: GAME_PHASES.BIG_BANG });
  const continuousCam = createContinuousCameraController({
    initialLog10SpanM: 24.35,
    initialYaw: 0.55,
    initialPitch: 0.08,
    initialCenterBlend: 1.0,
    initialFocusM: [0, 0, 0]
  });
  const scaleBridge = createScaleBridge40Oom({ initialScaleM: Math.pow(10, 24.35) });
  const inventory = createElementalInventory({}, { maxCapacityKg: 60_000 });
  const renderer = createUnified40OomRenderer(device, canvas);
  const reticles = createReticleOverlay(reticleCanvas);
  const initialCallsign = urlParams.get('callsign') || savedState?.callsign || null;
  const net = createPeerComputeUniverse({ roomId: customRoom, callsign: initialCallsign, enableNodeKernel: true, enableBroadcastChannel: true });
  const planetInspector = createPlanetInspectionManager(device);
  const childFleet = createChildProbeFleet();
  const audio = createAudioSynth();
  audio.playBigBangPulse();

  const cosmologySim = createCosmologySim(device, { seed: UNIVERSE_SEED });
  let galaxySim = null;
  let nebularSim = null;
  let residualNebulaSim = null;
  let residualNebulaFade = 0;
  let systemSim = null;
  let surfaceSim = null;
  let surfaceTransition = null;
  let discoveredAssays = [];
  const exploredBodyKeys = new Set();
  const landedBodyKeys = new Set();
  let selectedLandingSiteId = null;
  let sphXrayMode = false;
  let workshopReturnPhase = GAME_PHASES.PROBE_PLAY;
  let activeGalaxy = null;
  let cosmoFocusMpc = [0, 0, 0];
  let galaxyFocusPos = [0, 0, 0];
  let probeState = createProbeState();
  let lastRenderFrame = null;
  let workshopCamera = null;
  let landingRequest = 0;
  let resetting = false;
  let hudRef = null;
  let lastPresencePushMs = 0;
  let lastDepletionPushMs = 0;
  let lastAutoSaveMs = 0;
  let lastPickedMote = null;
  let hoverMote = null;
  let activePickPromise = null;
  let trackFrameCounter = 0;
  let lastProjectedBodies = [];
  let lastProjectedHalos = [];
  let activePingFlares = [];
  let lastSeenCommsCount = 0;
  let systemTimeScale = 1.0;
  let touchThrustVec = [0, 0, 0];
  let touchBoost = false;
  let touchBrake = false;
  let planetFocusMode = false;
  let followProbeCamera = true;
  let selectedWorkshopGizmoPos = null;
  let autoReturnPending = false;
  let hasSettledInsideSystemSpan = false;
  let currentWeights = computeScaleBlendWeights(24.6);
  const missionFlags = {
    reached16Gyr: false,
    hasPickedStar: false,
    hasSystem: false,
    hasInspectedBody: false,
    hasDeployedProbe: false,
    hasLandedOnPlanet: false,
    fabricatedCount: 0,
    peakHarvestedKg: 0
  };
  let hydrated = false;

  function computeMissionState() {
    missionFlags.peakHarvestedKg = Math.max(missionFlags.peakHarvestedKg, inventory.totalMassKg());
    return evaluateMissionProgress({
      ...missionFlags,
      childProbeCount: childFleet.listProbes().length
    });
  }

  const workshopBridge = createWorkshopCoreBridge({
    device,
    inventory,
    initialAssembly: createStarterVnProbeAssembly(),
    onAssemblyChanged: () => {
      if (hydrated) missionFlags.fabricatedCount += 1;
      audio.playBuildSuccess();
      persistProgressNow();
      workshopUi?.render();
      hudRef?.update(buildHudContext(true));
    },
    onReplicaBuilt: ({ bom }) => {
      const sys = systemSim?.getSystemSummary();
      const sysId = sys?.systemId || 'unknown';
      const id = `replica-${Date.now().toString(36)}`;
      const spawnPosM = [probeState.posM[0] + 1.5e7, probeState.posM[1], probeState.posM[2]];
      childFleet.spawnChildProbe({
        id,
        systemId: sysId,
        posM: spawnPosM,
        targetBodyId: probeState.targetBodyId
      });
      persistProgressNow();
      net.publishStructure(id, {
        kind: 'child-probe',
        systemId: sysId,
        galaxyId: activeGalaxy?.id || 'gal-spiral-0',
        name: 'Child VNProbe Seed',
        posM: spawnPosM,
        massKg: bom.totalMassKg
      });
    },
    onBeaconBuilt: ({ bom }) => {
      const sys = systemSim?.getSystemSummary();
      const id = `beacon-${Date.now().toString(36)}`;
      net.publishStructure(id, {
        systemId: sys?.systemId || 'unknown',
        galaxyId: activeGalaxy?.id || 'gal-spiral-0',
        name: `${workshopBridge.getAssembly().name || 'VNProbe'} Beacon`,
        posM: [probeState.posM[0] + 12, probeState.posM[1] + 2, probeState.posM[2]],
        massKg: bom?.totalMassKg || 0
      });
      hudRef?.showToast('Orbital Beacon published to PeerCompute mesh!', 'success');
    }
  });

  function persistProgressNow() {
    if (resetting) return { ok: false, reason: 'reset' };
    if (customRoom) return { ok: false, reason: 'custom-room' };
    return saveGameState({
      inventorySnap: inventory.snapshot(),
      assembly: workshopBridge.getAssembly(),
      activeGalaxyId: activeGalaxy?.id || savedState?.activeGalaxyId || null,
      activeSystemId: sm.getState().selectedSystemId || savedState?.activeSystemId || null,
      selectedBodyId: sm.getState().selectedBodyId || null,
      childProbes: childFleet.listProbes(),
      coreAssays: discoveredAssays,
      exploredBodyKeys: [...exploredBodyKeys],
      landedBodyKeys: [...landedBodyKeys],
      callsign: net.callsign
    });
  }

  // Hydrate saved assembly, cargo, child probes & discovered assays from localStorage BEFORE any autosave can fire
  if (savedState) {
    if (savedState.assembly) {
      workshopBridge.restoreAssembly(savedState.assembly, { silent: true });
    }
    if (savedState.inventory) {
      inventory.setMaxCapacityKg(Math.max(
        workshopBridge.getCapabilities().cargoCapacityKg,
        savedState.inventory.maxCapacityKg || 60_000
      ));
      inventory.addResources(savedState.inventory.elementsKg || {}, savedState.inventory.isotopesKg || {});
    }
    if (Array.isArray(savedState.childProbes)) {
      for (const cp of savedState.childProbes) {
        childFleet.spawnChildProbe(cp);
      }
    }
    if (Array.isArray(savedState.coreAssays)) {
      discoveredAssays = savedState.coreAssays.slice(0, 24);
    }
    if (Array.isArray(savedState.exploredBodyKeys)) {
      for (const k of savedState.exploredBodyKeys) exploredBodyKeys.add(String(k));
    }
    if (Array.isArray(savedState.landedBodyKeys)) {
      for (const k of savedState.landedBodyKeys) landedBodyKeys.add(String(k));
    }
  }
  hydrated = true;

  function getCurrentLocalSolarFluxWM2() {
    if (!systemSim) return 1361.0;
    const phaseNow = sm.getState().phase;
    const useBody = (phaseNow === GAME_PHASES.PLANET_SURFACE)
      || (workshopReturnPhase === GAME_PHASES.PLANET_SURFACE && Boolean(surfaceSim));
    const landed = useBody ? systemSim.getBodyById(sm.getState().selectedBodyId) : null;
    const refPos = landed ? bodyPositionM(landed) : probeState.posM;
    return computeLocalStellarFluxWM2(refPos, systemSim.getBodies());
  }

  function computeCurrentTelemetryBundle() {
    const state = sm.getState();
    const isSurfacePhase = (state.phase === GAME_PHASES.PLANET_SURFACE)
      || (workshopReturnPhase === GAME_PHASES.PLANET_SURFACE && Boolean(surfaceSim));
    const bodies = systemSim ? systemSim.getBodies() : [];
    const targetBody = systemSim ? systemSim.getBodyById(probeState.targetBodyId || state.selectedBodyId) : null;
    const landedBody = (isSurfacePhase && systemSim) ? systemSim.getBodyById(state.selectedBodyId) : null;
    const surfaceState = surfaceSim
      ? surfaceSim.getSurfaceRenderState({ landingClearanceM: computeAssemblyBottomClearanceM(workshopBridge.getAssembly()) })
      : null;
    return buildProbeTelemetryBundle({
      probeState,
      bodies,
      targetBody,
      capabilitiesForFluxFn: (flux) => workshopBridge.getCapabilities(flux),
      inventoryMassKg: inventory.totalMassKg(),
      isSurfacePhase,
      surfaceState,
      landedBody
    });
  }

  function handleJettisonExcessCargo() {
    const res = inventory.trimExcessCargo(1.0);
    if (res.jettisonedKg > 0) {
      persistProgressNow();
      workshopUi.render();
      hudRef?.update(buildHudContext(true));
      hudRef?.showToast(`Jettisoned ${formatMassKg(res.jettisonedKg)} surplus bulk ore (rare elements preserved)`, 'info', 3000);
    }
  }

  const workshopUi = createWorkshopUiController({
    bridge: workshopBridge,
    inventory,
    getLocalFluxWM2: () => getCurrentLocalSolarFluxWM2(),
    getSurfaceContext: () => {
      if (workshopReturnPhase !== GAME_PHASES.PLANET_SURFACE || !surfaceSim) return null;
      const ss = surfaceSim.getSurfaceRenderState();
      const body = systemSim?.getBodyById(sm.getState().selectedBodyId) || ss?.bodySpec || null;
      return {
        bodyName: body?.name || 'Surface',
        massKg: body?.massKg || 0,
        radiusM: body?.radiusM || 0,
        gravityMS2: ss?.gravityMS2 || 0,
        pressurePa: ss?.pressurePa || 0
      };
    },
    getSystemBodies: () => (systemSim ? systemSim.getBodies() : []),
    onJettisonExcessCargo: handleJettisonExcessCargo,
    onTrackMiningTarget: (rec) => {
      if (!rec?.bodyId || !systemSim) return;
      workshopBridge.stopLivePhysicsTest();
      selectedWorkshopGizmoPos = null;
      probeState.targetBodyId = rec.bodyId;
      probeState.freeOrbit = false;
      if (workshopReturnPhase !== GAME_PHASES.PLANET_SURFACE) {
        sm.updateSelection({ selectedBodyId: rec.bodyId });
        triggerBodyInspection(rec.bodyId);
        sm.transition(GAME_PHASES.PROBE_PLAY);
        audio.playMoteSelectPing();
        continuousCam.flyTo({ log10SpanM: 1.15, durationS: 0.9 });
        hudRef?.showToast(
          `Target locked: ${rec.bodyName} (${rec.extractionLabel} · ${rec.symbol} ${Math.round(rec.fraction * 100)}%)`,
          'success',
          3400
        );
      } else {
        audio.playMoteSelectPing();
        hudRef?.showToast(
          `Target locked: ${rec.bodyName} for ${rec.symbol} — launch to orbit to harvest!`,
          'info',
          3600
        );
      }
      hudRef?.update(buildHudContext(true));
    },
    onReturnToFlight: () => {
      workshopBridge.stopLivePhysicsTest();
      selectedWorkshopGizmoPos = null;
      const destPhase = (workshopReturnPhase === GAME_PHASES.PLANET_SURFACE && surfaceSim)
        ? GAME_PHASES.PLANET_SURFACE
        : GAME_PHASES.PROBE_PLAY;
      sm.transition(destPhase);
      audio.playWarpWhoosh();
      continuousCam.flyTo({ log10SpanM: destPhase === GAME_PHASES.PLANET_SURFACE ? 1.08 : 1.15, durationS: 0.9 });
      hudRef?.update(buildHudContext(true));
    },
    onSelectPart: (_idx, part) => {
      selectedWorkshopGizmoPos = part?.pos ? [...part.pos] : null;
    },
    onShareBlueprint: (asm, massKg) => {
      const compact = serializeSaveState({ assembly: asm }).assembly;
      if (!compact) return;
      const bpId = `${net.peerId.slice(-6)}-${Date.now().toString(36)}`;
      net.publishBlueprint(bpId, {
        name: compact.name,
        assembly: compact,
        massKg,
        partCount: compact.parts.length
      });
    },
    onBuildBlocked: () => audio.playBuildBlocked(),
    showToast: (msg, kind, ms) => hudRef?.showToast(msg, kind, ms)
  });

  function triggerBodyInspection(bodyId) {
    if (!systemSim) return;
    const body = systemSim.getBodyById(bodyId);
    if (!body) return;
    const sysSum = systemSim.getSystemSummary() || {};
    if (!body.isStar) {
      missionFlags.hasInspectedBody = true;
      exploredBodyKeys.add(`${sysSum.systemId || 'sys'}:${body.id}`);
    }
    planetInspector.inspectBody(body, {
      systemId: sysSum.systemId || '',
      nebulaEnv: {
        metallicitySolar: Math.pow(10, Number(sysSum.metallicityFeH) || 0),
        cToO: Number(sysSum.cToO ?? 0.55)
      },
      systemAgeGyr: 4.5,
      onReady: () => {
        const sites = planetInspector.getState().geology?.landingSites;
        if (Array.isArray(sites) && sites.length > 0 && !sites.some((s) => s.id === selectedLandingSiteId)) {
          selectedLandingSiteId = sites[0].id;
        }
        hudRef?.update(buildHudContext(true));
      }
    });
  }

  function disposeSurfaceSim() {
    surfaceTransition = null;
    audio.setWindAmbience(0, 0);
    audio.setThrustRumble(false);
    if (surfaceSim) {
      try { surfaceSim.dispose(); } catch { /* ignore */ }
      surfaceSim = null;
    }
  }

  function disposeResidualNebula() {
    if (residualNebulaSim) {
      residualNebulaSim.dispose();
      residualNebulaSim = null;
    }
    residualNebulaFade = 0;
  }

  function selectStarMote(starSys, { announce = false } = {}) {
    if (!starSys) return;
    if (announce) missionFlags.hasPickedStar = true;
    lastPickedMote = {
      index: starSys.bodyIndex,
      id: starSys.id,
      systemName: starSys.systemName,
      spectral: formatStarSpectralSummary(starSys),
      posGal: [...starSys.posGal]
    };
    sm.updateSelection({ selectedSystemId: starSys.id });
    if (announce) {
      audio.playMoteSelectPing();
      hudRef?.showToast(`Selected GPU mote #${starSys.bodyIndex}: ${starSys.systemName} (${formatStarSpectralSummary(starSys)})`, 'info', 2600);
    }
    hudRef?.update(buildHudContext(true));
  }

  function enterGalaxySelect(preferredGalaxyId = null) {
    if (sm.getState().phase === GAME_PHASES.WORKSHOP_BUILD) leaveLocalView();
    missionFlags.reached16Gyr = true;
    disposeResidualNebula();
    disposeSurfaceSim();
    workshopBridge.stopLivePhysicsTest();
    if (nebularSim) { nebularSim.dispose(); nebularSim = null; }
    if (systemSim) { systemSim.dispose(); systemSim = null; }
    planetInspector.clear();
    audio.setMiningHum(false);
    audio.setThrustRumble(false);
    planetFocusMode = false;
    autoReturnPending = false;
    hasSettledInsideSystemSpan = false;
    hoverMote = null;

    const allGalaxies = cosmologySim.getGalaxies();
    const spiralPick = net.chooseMostPopulatedSpiralGalaxy(allGalaxies, { excludeSelf: true });
    const chosen = (preferredGalaxyId && allGalaxies.find((g) => g.id === preferredGalaxyId))
      || (preferredSavedGalaxyId && allGalaxies.find((g) => g.id === preferredSavedGalaxyId))
      || spiralPick?.galaxy
      || allGalaxies[0];
    if (!chosen) return;

    cosmoFocusMpc = [
      chosen.posMpc?.[0] || 0,
      chosen.posMpc?.[1] || 0,
      chosen.posMpc?.[2] || 0
    ];

    if (!activeGalaxy || activeGalaxy.id !== chosen.id || !galaxySim) {
      if (galaxySim) galaxySim.dispose();
      activeGalaxy = chosen;
      galaxySim = createGalaxySim(device, activeGalaxy);
    }

    galaxyFocusPos = [0, 0, 0];
    const initialStar = (preferredSavedSystemId && galaxySim.getStarById(preferredSavedSystemId))
      || (lastPickedMote && galaxySim.getStarById(lastPickedMote.id))
      || galaxySim.getStarSystems()[0]
      || null;
    if (initialStar) {
      lastPickedMote = {
        index: initialStar.bodyIndex,
        id: initialStar.id,
        systemName: initialStar.systemName,
        spectral: formatStarSpectralSummary(initialStar),
        posGal: [...initialStar.posGal]
      };
    }

    if (sm.getState().phase !== GAME_PHASES.GALAXY_SELECT) {
      sm.transition(GAME_PHASES.GALAXY_SELECT, {
        selectedGalaxyId: activeGalaxy.id,
        selectedSystemId: initialStar?.id || null
      });
    } else {
      sm.updateSelection({
        selectedGalaxyId: activeGalaxy.id,
        selectedSystemId: initialStar?.id || null
      });
    }

    // Smooth continuous exponential zoom from Cosmic Web sphere center -> Spiral Galaxy (21.15) — frames full disk!
    continuousCam.flyTo({
      log10SpanM: 21.15,
      pitch: 0.56,
      centerBlend: 0.0,
      focusWorldM: [0, 0, 0],
      durationS: 1.5
    });

    net.publishPresence({
      galaxyId: activeGalaxy.id,
      systemId: null,
      phase: GAME_PHASES.GALAXY_SELECT
    });
    const otherCnt = Object.values(net.getLivePresenceMap())
      .filter((p) => p.peerId !== net.peerId && p.galaxyId === activeGalaxy.id)
      .length;
    hudRef?.showToast(
      `${activeGalaxy.name} · ${otherCnt + 1} online · Select a star`,
      'success'
    );
    hudRef?.update(buildHudContext(true));
  }

  function startNebularGenesis(starId) {
    if (!galaxySim || !sm.canTransition(GAME_PHASES.NEBULAR_GENESIS)) return;
    const star = galaxySim.getStarById(starId) || galaxySim.getStarSystems()[0];
    if (!star) return;
    missionFlags.hasPickedStar = true;
    disposeResidualNebula();
    if (nebularSim) nebularSim.dispose();
    if (systemSim) { systemSim.dispose(); systemSim = null; }
    autoReturnPending = false;
    hoverMote = null;

    lastPickedMote = {
      index: star.bodyIndex,
      id: star.id,
      systemName: star.systemName,
      spectral: formatStarSpectralSummary(star),
      posGal: [...star.posGal]
    };
    galaxyFocusPos = [...star.posGal];
    nebularSim = createNebularGenesisSim(device, star, {
      seedBump: sm.getState().nebularSeedBump
    });

    sm.transition(GAME_PHASES.NEBULAR_GENESIS, {
      selectedGalaxyId: activeGalaxy?.id,
      selectedSystemId: star.id,
      selectedBodyId: null
    });

    // Continuous 8-OOM dive right into the clicked star mote (`20.9 -> 12.6`) while galaxy fades into skybox!
    audio.playWarpWhoosh();
    continuousCam.flyTo({
      log10SpanM: 12.6,
      pitch: 0.60,
      focusWorldM: [0, 0, 0],
      durationS: 1.8
    });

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
    missionFlags.hasSystem = true;

    // Keep finished nebula alive briefly for smooth dust photoevaporation crossfade into N-body orbits!
    disposeResidualNebula();
    residualNebulaSim = nebularSim;
    residualNebulaFade = 1.0;
    nebularSim = null;

    const defaultBody = systemSim.getBodies().find((b) => !b.isStar) || systemSim.getBodies()[0];
    planetFocusMode = false;
    hasSettledInsideSystemSpan = false;
    sm.transition(GAME_PHASES.SYSTEM_PREVIEW, {
      selectedBodyId: defaultBody?.id || null
    });
    audio.playNebulaSettleChime();
    continuousCam.flyTo({
      log10SpanM: 12.6,
      pitch: 0.52,
      focusWorldM: [0, 0, 0],
      durationS: 1.0
    });
    if (defaultBody) triggerBodyInspection(defaultBody.id);
    hudRef?.update(buildHudContext(true));
  }

  function focusBodySmooth(body) {
    if (!body) return;
    const bp = bodyPositionM(body);
    const star0 = systemSim?.getBodies().find((b) => b.isStar);
    const starPosM = star0 ? bodyPositionM(star0) : [0, 0, 0];
    const sunYaw = Math.atan2(starPosM[0] - bp[0], starPosM[2] - bp[2]);
    const sideYaw = sunYaw - 0.85;
    planetFocusMode = true;
    continuousCam.flyTo({
      log10SpanM: idealBodyFramingLog10Span(body),
      yaw: sideYaw,
      pitch: 0.24,
      durationS: 1.4
    });
  }

  function returnToSystemOverview() {
    planetFocusMode = false;
    continuousCam.flyTo({
      log10SpanM: 12.6,
      pitch: 0.52,
      focusWorldM: [0, 0, 0],
      durationS: 1.3
    });
  }

  function deployProbeAtSelectedBody(bodyId) {
    if (!systemSim) return;
    const body = systemSim.getBodyById(bodyId) || systemSim.getBodies().find((b) => !b.isStar);
    if (!body) return;
    missionFlags.hasDeployedProbe = true;
    const startPos = buildProbeStandOffPosM(body);
    probeState = createProbeState({
      posM: startPos,
      velMS: [...(body.velMS || [0, 0, 0])],
      targetBodyId: body.id
    });
    const sysSum = systemSim.getSystemSummary();
    net.claimSystem(sysSum.systemId, activeGalaxy?.id);
    planetFocusMode = false;
    followProbeCamera = true;
    hasSettledInsideSystemSpan = false;
    sm.transition(GAME_PHASES.PROBE_PLAY, { selectedBodyId: body.id });

    // Aim camera past the 4-meter VNProbe directly toward the true-scale sunlit planet behind it!
    const bp = bodyPositionM(body);
    const awayYaw = Math.atan2(startPos[0] - bp[0], startPos[2] - bp[2]) + 0.28;
    continuousCam.setTrackedFocusWorldM(probeState.posM, { immediate: false });
    continuousCam.flyTo({
      log10SpanM: 1.05,
      yaw: awayYaw,
      pitch: 0.14,
      durationS: 1.35
    });

    net.publishPresence({
      galaxyId: activeGalaxy?.id,
      systemId: sysSum.systemId,
      bodyId: body.id,
      probePosM: [...probeState.posM],
      phase: GAME_PHASES.PROBE_PLAY
    });
    hudRef?.showToast(`VNProbe (4 m) deployed at true scale beside ${body.name}`, 'success');
    hudRef?.update(buildHudContext(true));
  }

  async function landProbeOnBody(bodyId, siteId = null) {
    if (!systemSim) return false;
    const body = systemSim.getBodyById(bodyId || sm.getState().selectedBodyId) || systemSim.getBodies().find((b) => isSolidLandableBody(b));
    if (!body) return false;
    if (!isSolidLandableBody(body)) {
      hudRef?.showToast('Gas/ice giant has no solid crust — choose a rocky planet, moon, or asteroid!', 'error', 4200);
      return false;
    }
    hudRef?.showToast(`Preparing SPH landing patch for ${body.name}...`, 'info', 2500);
    const request = ++landingRequest;
    const origin = sm.getState();
    const isCurrent = () => request === landingRequest && origin === sm.getState() && !autoReturnPending;
    const sysSum = systemSim.getSystemSummary() || {};
    await planetInspector.inspectBody(body, {
      systemId: sysSum.systemId || '',
      nebulaEnv: {
        metallicitySolar: Math.pow(10, Number(sysSum.metallicityFeH) || 0),
        cToO: Number(sysSum.cToO ?? 0.55)
      },
      systemAgeGyr: 4.5
    });
    if (!isCurrent()) return false;
    const insp = planetInspector.getState();
    const sites = insp.geology?.landingSites || [];
    const chosenSite = sites.find((s) => s.id === (siteId || selectedLandingSiteId)) || sites[0] || null;
    if (chosenSite) selectedLandingSiteId = chosenSite.id;
    const sphPatch = await planetInspector.extractLandingPatch(chosenSite);
    if (!isCurrent()) return false;
    if (origin.phase === GAME_PHASES.SYSTEM_PREVIEW) {
      probeState = createProbeState({
        posM: buildProbeStandOffPosM(body), velMS: [...(body.velMS || [0, 0, 0])], targetBodyId: body.id
      });
    }
    probeState.autopilotApproach = false;
    probeState.transferPlan = null;

    disposeSurfaceSim();
    probeState.miningActive = false;
    audio.setMiningHum(false);
    surfaceSim = createPlanetSurfaceSim(device, {
      bodySpec: body,
      sphSurfacePatch: sphPatch,
      landingSite: chosenSite,
      geology: insp.geology
    });
    const pPa = Number(body.surfacePressurePa) || 0;
    const entryProf = computeAtmosphericEntryProfile({
      pressurePa: pPa,
      gravityMS2: Number(surfaceSim.getSurfaceRenderState()?.gravityMS2) || 9.81,
      tempK: Number(body.tempK) || 288,
      radiusM: Number(body.radiusM) || 6.371e6,
      molarMassKgMol: inferAtmosphericMolarMassKgMol(body)
    });
    surfaceTransition = {
      mode: 'entry',
      elapsedS: 0,
      durationS: pPa >= 200 ? 1.8 : 1.0,
      pressurePa: pPa,
      peakHeatFluxWM2: entryProf.peakHeatFluxWM2,
      regime: entryProf.regime,
      onDone: null
    };
    missionFlags.hasLandedOnPlanet = true;
    missionFlags.hasDeployedProbe = true;
    const landKey = `${sysSum.systemId || 'sys'}:${body.id}`;
    exploredBodyKeys.add(landKey);
    landedBodyKeys.add(landKey);
    persistProgressNow();
    if (sm.getState().phase !== GAME_PHASES.PLANET_SURFACE) {
      sm.transition(GAME_PHASES.PLANET_SURFACE, { selectedBodyId: body.id });
    }
    net.claimSystem(sysSum.systemId, activeGalaxy?.id);
    audio.playWarpWhoosh();
    continuousCam.flyTo({ log10SpanM: 1.15, yaw: 0.22, pitch: 0.28, durationS: 0.9 });
    net.publishPresence({
      galaxyId: activeGalaxy?.id,
      systemId: sysSum.systemId,
      bodyId: body.id,
      phase: GAME_PHASES.PLANET_SURFACE
    });
    hudRef?.showToast(`Descending to ${chosenSite?.name || body.name} (${insp.geology?.tectonicRegime || 'solid crust'})`, 'success', 3800);
    hudRef?.update(buildHudContext(true));
    return true;
  }

  function launchToOrbitFromSurface() {
    if (!surfaceSim || surfaceTransition?.mode === 'launch') return;
    const pressurePa = Number(surfaceSim.getSurfaceRenderState()?.pressurePa) || 0;
    const surfBody = systemSim?.getBodyById(sm.getState().selectedBodyId);
    const launchBudget = computeCurrentTelemetryBundle().surfaceLaunchBudget;
    const launchNote = launchBudget
      ? ` (Δv ${launchBudget.totalDeltaVMS < 1000 ? `${Math.round(launchBudget.totalDeltaVMS)} m/s` : `${(launchBudget.totalDeltaVMS / 1000).toFixed(2)} km/s`})`
      : '';
    surfaceSim.triggerAscentBurn?.();
    audio.setMiningHum(false);
    audio.setWindAmbience(0, 0);
    audio.playWarpWhoosh();
    continuousCam.flyTo({ log10SpanM: 0.85, pitch: 0.36, durationS: 0.65 });
    surfaceTransition = {
      mode: 'launch',
      elapsedS: 0,
      durationS: 0.65,
      pressurePa,
      onDone: () => {
        leaveLocalView();
        audio.setMiningHum(false);
        audio.playWarpWhoosh();
        continuousCam.flyTo({ log10SpanM: 1.15, pitch: 0.16, durationS: 0.85 });
        hudRef?.showToast(`Launched to orbit above ${surfBody?.name || 'surface'}${launchNote}!`, 'success', 2800);
        hudRef?.update(buildHudContext(true));
      }
    };
  }

  // The Workshop returns through flight before changing scale. A field
  // workshop keeps the landing body selected until the actual departure.
  function leaveLocalView() {
    const phase = sm.getState().phase;
    if (phase !== GAME_PHASES.WORKSHOP_BUILD && phase !== GAME_PHASES.PLANET_SURFACE) return;
    workshopBridge.stopLivePhysicsTest();
    selectedWorkshopGizmoPos = null;
    if (surfaceSim) {
      persistProgressNow();
      disposeSurfaceSim();
      probeState.freeOrbit = false;
      followProbeCamera = true;
    }
    sm.transition(GAME_PHASES.PROBE_PLAY, { selectedBodyId: probeState.targetBodyId || sm.getState().selectedBodyId });
  }

  function openWorkshopSmooth() {
    if (surfaceTransition?.mode === 'launch' || autoReturnPending) return;
    const curPhase = sm.getState().phase;
    workshopReturnPhase = curPhase === GAME_PHASES.PLANET_SURFACE ? GAME_PHASES.PLANET_SURFACE : GAME_PHASES.PROBE_PLAY;
    probeState.miningActive = false;
    if (surfaceSim) surfaceSim.setDrillActive(false);
    audio.setMiningHum(false);
    audio.setThrustRumble(false);
    sm.transition(GAME_PHASES.WORKSHOP_BUILD);
    continuousCam.flyTo({
      log10SpanM: 0.92,
      pitch: 0.22,
      durationS: 0.9
    });
    workshopUi.render();
    hudRef?.update(buildHudContext(true));
  }

  function backOutToGalaxySmooth() {
    if (autoReturnPending && continuousCam.getSnapshot().isFlying) return;
    leaveLocalView();
    landingRequest += 1;
    autoReturnPending = true;
    const starId = sm.getState().selectedSystemId;
    const curSpan = continuousCam.getSnapshot().log10SpanM;
    if (curSpan >= 16.5) {
      enterGalaxySelect(activeGalaxy?.id);
      return;
    }
    hudRef?.showToast(`Pulling back to ${activeGalaxy?.name || 'spiral galaxy'}...`, 'info', 1600);
    continuousCam.flyTo({
      log10SpanM: 16.85,
      pitch: 0.56,
      focusWorldM: [0, 0, 0],
      durationS: 1.25,
      onArrive: () => {
        autoReturnPending = false;
        enterGalaxySelect(activeGalaxy?.id);
        if (starId && galaxySim) {
          const s = galaxySim.getStarById(starId);
          if (s) selectStarMote(s, { announce: false });
        }
      }
    });
  }

  const hudOptions = {
    rootEl: hudRoot,
    workshopMountEl: workshopUi.el,
    callbacks: {
      onJettisonExcessCargo: handleJettisonExcessCargo,
      onSkipBigBang: async () => {
        if (sm.getState().phase !== GAME_PHASES.BIG_BANG) return;
        await cosmologySim.skipTo16Gyr();
        if (sm.getState().phase === GAME_PHASES.BIG_BANG) enterGalaxySelect();
      },
      onSelectGalaxy: (galId) => {
        enterGalaxySelect(galId);
      },
      onSelectStar: (starId) => {
        if (!galaxySim) return;
        const s = galaxySim.getStarById(starId);
        if (s) selectStarMote(s, { announce: true });
      },
      onSimulateStar: (starId) => {
        startNebularGenesis(starId);
      },
      onCompleteNebula: async () => {
        if (!nebularSim) return;
        await nebularSim.completeNow();
        enterSystemPreview();
      },
      onSetNebulaSpeed: (mult) => {
        nebularSim?.setTimeScale(mult);
      },
      onSetSystemSpeed: (mult) => {
        const v = Number(mult);
        systemTimeScale = Number.isFinite(v) ? clamp(v, 0, 16) : 1.0;
      },
      onOverlayOpen: () => {
        clearAllFlightInputs();
        if (document.pointerLockElement === canvas) document.exitPointerLock?.();
      },
      onTouchThrust: (vec, boost, brake) => {
        touchThrustVec = Array.isArray(vec) ? [Number(vec[0]) || 0, Number(vec[1]) || 0, Number(vec[2]) || 0] : [0, 0, 0];
        touchBoost = Boolean(boost);
        touchBrake = Boolean(brake);
      },
      onBackToGalaxy: () => {
        backOutToGalaxySmooth();
      },
      onSelectBody: (bodyId) => {
        if (bodyId !== probeState.targetBodyId) {
          if (probeState.autopilotApproach) {
            clampProbeSpeedRelativeToBody(probeState, systemSim?.getBodyById(probeState.targetBodyId));
          }
          probeState.autopilotApproach = false;
          probeState.transferPlan = null;
          probeState.freeOrbit = false;
        }
        sm.updateSelection({ selectedBodyId: bodyId });
        probeState.targetBodyId = bodyId;
        triggerBodyInspection(bodyId);
        const body = systemSim?.getBodyById(bodyId);
        if (sm.getState().phase === GAME_PHASES.SYSTEM_PREVIEW && body && planetFocusMode) {
          focusBodySmooth(body);
        }
        hudRef?.update(buildHudContext(true));
      },
      onTogglePlanetFocus: () => {
        if (!systemSim) return;
        if (planetFocusMode) {
          returnToSystemOverview();
        } else {
          const sel = systemSim.getBodyById(sm.getState().selectedBodyId);
          if (sel) focusBodySmooth(sel);
        }
        hudRef?.update(buildHudContext(true));
      },
      onFocusHabitableZone: (hz) => {
        if (!systemSim || !hz) return;
        planetFocusMode = false;
        continuousCam.flyTo({
          log10SpanM: computeHabitableZoneFramingLog10Span(hz),
          pitch: 0.62,
          focusWorldM: [0, 0, 0],
          durationS: 1.1
        });
        hudRef?.showToast(`Framed Habitable Zone (${formatHabitableZoneRange(hz)})`, 'info', 2600);
        hudRef?.update(buildHudContext(true));
      },
      onToggleProbeCamera: () => {
        followProbeCamera = !followProbeCamera;
        planetFocusMode = false;
        if (followProbeCamera) {
          continuousCam.flyTo({ log10SpanM: 1.15, durationS: 1.2 });
        } else {
          continuousCam.flyTo({ log10SpanM: 12.6, focusWorldM: [0, 0, 0], durationS: 1.2 });
        }
        hudRef?.update(buildHudContext(true));
      },
      onAssignFleetTarget: (bodyId) => {
        const sysId = systemSim?.getSystemSummary()?.systemId || null;
        if (!sysId || !bodyId) return;
        const count = childFleet.assignFleetTarget(sysId, bodyId);
        const body = systemSim.getBodyById(bodyId);
        if (count > 0) {
          audio.playMoteSelectPing();
          hudRef?.showToast(`Assigned ${count} child probe${count === 1 ? '' : 's'} to ${body?.name || bodyId}`, 'success', 3200);
        }
        hudRef?.update(buildHudContext(true));
      },
      onDeployProbe: (bodyId) => {
        deployProbeAtSelectedBody(bodyId);
      },
      onSelectLandingSite: (siteId) => {
        selectedLandingSiteId = siteId;
        const sites = planetInspector.getState().geology?.landingSites || [];
        const picked = sites.find((s) => s.id === siteId);
        if (picked && sm.getState().phase === GAME_PHASES.SYSTEM_PREVIEW && planetFocusMode) {
          const n = latLonDegToUnitNormal(picked.latDeg, picked.lonDeg);
          continuousCam.flyTo({
            yaw: Math.atan2(n[0], n[2]),
            pitch: clamp(Math.asin(clamp(n[1], -0.98, 0.98)), -1.1, 1.1),
            durationS: 0.9
          });
        }
        hudRef?.update(buildHudContext(true));
      },
      onToggleGalaxyFreeze: () => {
        if (!galaxySim) return;
        const next = galaxySim.setFrozen(!galaxySim.isFrozen());
        hudRef?.showToast(next ? 'Galaxy frozen — click any star mote effortlessly' : 'Galaxy drift resumed', 'info', 2200);
        hudRef?.update(buildHudContext(true));
      },
      onToggleSphXray: () => {
        sphXrayMode = !sphXrayMode;
        hudRef?.update(buildHudContext(true));
      },
      onReplaySphGenesis: () => {
        if (planetInspector.startGenesisReplay()) {
          sphXrayMode = true;
          hudRef?.showToast('Replaying 3D 5-species SPH planetary differentiation!', 'info', 2800);
          hudRef?.update(buildHudContext(true));
        }
      },
      onDeploySurfaceBeacon: (customName = null) => {
        if (!surfaceSim) return;
        const body = systemSim?.getBodyById(sm.getState().selectedBodyId);
        const b = surfaceSim.deploySurfaceBeacon(customName);
        net.publishStructure(b.id, {
          systemId: systemSim?.getSystemSummary()?.systemId || 'unknown',
          galaxyId: activeGalaxy?.id || 'gal-spiral-0',
          bodyId: body?.id || null,
          name: b.name,
          posM: [...probeState.posM],
          surfacePosXZ: b.posXZ
        });
        audio.playBuildSuccess();
        hudRef?.showToast(`Deployed ${b.name} on terrain & published to mesh!`, 'success', 3200);
        hudRef?.update(buildHudContext(true));
      },
      onApproachOutcrop: (outcropId) => {
        if (!surfaceSim) return;
        const oc = surfaceSim.setTargetOutcrop(outcropId);
        if (oc) {
          audio.playMoteSelectPing();
          hudRef?.showToast(`Autopilot cruising to ${oc.name} (3.5× drill rate)`, 'info', 2800);
          hudRef?.update(buildHudContext(true));
        }
      },
      onClearSurfaceWaypoint: () => {
        if (!surfaceSim) return;
        surfaceSim.clearTargetWaypoint();
        hudRef?.showToast('Surface waypoint cleared', 'info', 1800);
        hudRef?.update(buildHudContext(true));
      },
      onTakeCoreSample: () => {
        if (!surfaceSim) return;
        const assay = surfaceSim.recordCoreAssay();
        discoveredAssays = [assay, ...discoveredAssays].slice(0, 24);
        persistProgressNow();
        const sysId = systemSim?.getSystemSummary()?.systemId || null;
        net.publishAssay(assay.id, {
          ...assay,
          galaxyId: activeGalaxy?.id || null,
          systemId: sysId,
          bodyId: sm.getState().selectedBodyId || null
        });
        net.publishComms({
          text: `Core Assay: ${assay.mineralName} (${assay.formula}) at ${assay.coordsLabel}`,
          kind: 'chat',
          galaxyId: activeGalaxy?.id || null,
          systemId: sysId,
          posM: [...probeState.posM]
        });
        audio.playBuildSuccess();
        hudRef?.showToast(`Core Assay: ${assay.mineralName} (${assay.formula})`, 'success', 3200);
        hudRef?.update(buildHudContext(true));
      },
      onLandOnPlanet: (bodyId, siteId) => {
        landProbeOnBody(bodyId, siteId);
      },
      onToggleSurfaceDrill: () => {
        if (!surfaceSim) return;
        const s = surfaceSim.getSurfaceRenderState();
        surfaceSim.setDrillActive(!(s.drillRequested || s.drillActive));
        hudRef?.update(buildHudContext(true));
      },
      onToggleSurfaceTouchdown: () => {
        if (!surfaceSim) return;
        surfaceSim.toggleTouchdown();
        hudRef?.update(buildHudContext(true));
      },
      onLaunchToOrbit: () => {
        launchToOrbitFromSurface();
      },
      onApproachTarget: () => {
        const target = systemSim?.getBodyById(probeState.targetBodyId || sm.getState().selectedBodyId);
        if (probeState.autopilotApproach) {
          probeState.autopilotApproach = false;
          probeState.transferPlan = null;
          clampProbeSpeedRelativeToBody(probeState, target);
          hudRef?.showToast('Transfer autopilot cancelled', 'info', 2200);
          hudRef?.update(buildHudContext(true));
          return;
        }
        probeState.freeOrbit = false;
        probeState.transferPlan = null;
        probeState.autopilotApproach = true;
        audio.playWarpWhoosh();
        hudRef?.showToast(`Hohmann transfer engaged → ${target?.name || target?.id || 'target'}`, 'info', 2600);
        hudRef?.update(buildHudContext(true));
      },
      onCircularizeOrbit: () => {
        const target = systemSim?.getBodyById(probeState.targetBodyId || sm.getState().selectedBodyId);
        const burn = computeCircularizeVelocityMS(probeState, target);
        if (!burn) return;
        probeState.autopilotApproach = false;
        probeState.freeOrbit = true;
        probeState.velMS = [...burn.targetVelMS];
        audio.playWarpWhoosh();
        hudRef?.showToast(
          `Circularized around ${target.name || target.id} · v_c ${(burn.vCircMS / 1000).toFixed(2)} km/s · T ${formatDurationS(burn.orbitalPeriodS)}`,
          'success',
          3200
        );
        hudRef?.update(buildHudContext(true));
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
            } else if (target.elementalProfile) {
              const p = target.elementalProfile;
              hudRef?.showToast(`${p.extractionLabel} · ${(p.orbitalRateMultiplier || 1).toFixed(1)}× rate on ${target.name}`, 'info', 2800);
            }
          }
        }
        hudRef?.update(buildHudContext(true));
      },
      onOpenWorkshop: () => {
        openWorkshopSmooth();
      },
      onCopyInvite: () => copyInvite(buildInviteUrl(location.href, activeGalaxy?.id, sm.getState().selectedSystemId, customRoom)),
      onSetCallsign: (raw) => {
        const clean = sanitizeCallsign(raw);
        if (!clean) return;
        const updated = net.setCallsign(clean);
        persistProgressNow();
        hudRef?.showToast(`Callsign updated to ${updated}`, 'success', 2400);
        hudRef?.update(buildHudContext(true));
      },
      onSwitchRoom: (raw) => {
        const slug = sanitizeRoomId(raw);
        const u = new URL(window.location.href);
        if (slug) u.searchParams.set('room', slug);
        else u.searchParams.delete('room');
        window.location.href = u.toString();
      },
      onToggleMute: () => {
        const next = !audio.isMuted();
        audio.setMuted(next);
        return next;
      },
      onForceMeshSync: () => {
        net.requestSync();
        hudRef?.showToast('PeerCompute mesh sync requested', 'info', 2200);
      },
      onResetSave: () => {
        const result = resetSession(customRoom, clearGameState);
        if (result === false) hudRef.showToast('Unable to erase this local save.', 'error');
        resetting = result === true;
      },
      onScaleJump: (stopId) => {
        const curPhase = sm.getState().phase;
        if (stopId !== 'galaxy') autoReturnPending = false;
        if (stopId === 'probe' && (curPhase === GAME_PHASES.PROBE_PLAY || curPhase === GAME_PHASES.WORKSHOP_BUILD || curPhase === GAME_PHASES.PLANET_SURFACE)) {
          followProbeCamera = true;
          continuousCam.flyTo({ log10SpanM: 1.05, durationS: 1.1 });
        } else if (stopId === 'planet' && systemSim) {
          const sel = systemSim.getBodyById(sm.getState().selectedBodyId) || systemSim.getBodies().find((b) => !b.isStar);
          if (sel) {
            leaveLocalView();
            followProbeCamera = false;
            focusBodySmooth(sel);
            continuousCam.setTrackedFocusWorldM(bodyPositionM(sel));
          }
        } else if (stopId === 'system' && systemSim) {
          leaveLocalView();
          followProbeCamera = false;
          returnToSystemOverview();
        } else if (stopId === 'galaxy') {
          if (curPhase === GAME_PHASES.SYSTEM_PREVIEW || curPhase === GAME_PHASES.PROBE_PLAY || curPhase === GAME_PHASES.PLANET_SURFACE || curPhase === GAME_PHASES.WORKSHOP_BUILD || curPhase === GAME_PHASES.NEBULAR_GENESIS) {
            backOutToGalaxySmooth();
          } else {
            continuousCam.flyTo({ log10SpanM: 21.15, pitch: 0.56, focusWorldM: [0, 0, 0], durationS: 1.2 });
          }
        } else if (stopId === 'web') {
          if (curPhase === GAME_PHASES.GALAXY_SELECT) {
            continuousCam.flyTo({ log10SpanM: 24.35, pitch: 0.32, centerBlend: 0.0, focusWorldM: [0, 0, 0], durationS: 1.4 });
          } else if (curPhase !== GAME_PHASES.BIG_BANG) {
            enterGalaxySelect(activeGalaxy?.id);
            continuousCam.flyTo({ log10SpanM: 24.35, pitch: 0.32, centerBlend: 0.0, focusWorldM: [0, 0, 0], durationS: 1.6 });
          }
        }
        hudRef?.update(buildHudContext(true));
      },
      onWarpToPeer: (peerId) => {
        const peer = net.getSnapshot().presence?.[peerId];
        if (!peer) return;
        if (peer.systemId === systemSim?.getSystemSummary()?.systemId && Array.isArray(peer.probePosM)) {
          probeState.posM = [peer.probePosM[0] + 15, peer.probePosM[1], peer.probePosM[2]];
          probeState.velMS = [...(peer.probeVelMS || [0, 0, 0])];
          followProbeCamera = true;
          continuousCam.flyTo({ log10SpanM: 1.15, durationS: 1.0 });
          hudRef?.showToast(`Warped beside ${peer.callsign}!`, 'success');
        } else if (peer.galaxyId) {
          enterGalaxySelect(peer.galaxyId);
        }
      },
      onSendComms: (text) => {
        const sysId = systemSim?.getSystemSummary()?.systemId || null;
        net.publishComms({ text, kind: 'chat', galaxyId: activeGalaxy?.id || null, systemId: sysId, posM: [...probeState.posM] });
      },
      onSendPing: () => {
        const sysId = systemSim?.getSystemSummary()?.systemId || null;
        net.publishComms({ text: `Signal from ${workshopBridge.getAssembly().name || 'VNProbe'}`, kind: 'ping', galaxyId: activeGalaxy?.id || null, systemId: sysId, posM: [...probeState.posM] });
        activePingFlares.push({ posM: [...probeState.posM], callsign: net.callsign, bornMs: performance.now() });
        audio.playMoteSelectPing();
      }
    }
  };
  const hudActions = hudOptions.callbacks;
  const hud = createHudController(hudOptions);
  hudRef = hud;
  const viewport = observeGameViewport(canvas, reticleCanvas, hudRoot, device);
  let previousPhase = sm.getState().phase;
  sm.subscribe(({ phase }) => {
    if (phase === previousPhase) return;
    previousPhase = phase;
    clearAllFlightInputs();
    workshopCamera = null;
    if (document.pointerLockElement === canvas) {
      try { document.exitPointerLock?.(); } catch { /* ignore */ }
    }
    hudRef?.clearToast();
  });

  function buildHudContext(forceRebuild = false) {
    const state = sm.getState();
    const cosmoState = cosmologySim.getState();
    const bodies = systemSim ? systemSim.getBodies() : [];
    const starSystems = galaxySim ? galaxySim.getStarSystems() : [];
    const selStar = (galaxySim && state.selectedSystemId ? galaxySim.getStarById(state.selectedSystemId) : null)
      || starSystems.find((s) => s.id === state.selectedSystemId)
      || null;
    const sysId = systemSim?.getSystemSummary()?.systemId || null;
    const tgtBody = systemSim ? systemSim.getBodyById(probeState.targetBodyId || state.selectedBodyId) : null;
    const tel = computeCurrentTelemetryBundle();
    const targetRangeLabel = (state.phase === GAME_PHASES.PROBE_PLAY && tgtBody)
      ? (() => {
          const bp = bodyPositionM(tgtBody);
          return formatTargetRangeM(Math.hypot(bp[0] - probeState.posM[0], bp[1] - probeState.posM[1], bp[2] - probeState.posM[2]));
        })()
      : '';
    const netSnapNow = net.getSnapshot();
    const colony = buildColonySnapshot({
      probePowerW: tel.capabilities.powerW,
      childProbes: childFleet.listProbes(),
      netSnap: netSnapNow,
      peakHarvestedKg: missionFlags.peakHarvestedKg,
      inventoryMassKg: inventory.totalMassKg(),
      discoveredAssays,
      exploredBodyKeys,
      landedBodyKeys
    });
    const sysPrefix = `${sysId || 'sys'}:`;
    const systemWorldCount = bodies.filter((b) => !b.isStar).length;
    const systemExploredCount = bodies.filter((b) => !b.isStar && exploredBodyKeys.has(`${sysPrefix}${b.id}`)).length;
    return {
      phase: state.phase,
      scaleChart: scaleBridge.getChart(),
      cosmicAgeGyr: cosmoState.reached16Gyr ? TARGET_UNIVERSE_AGE_GYR : cosmoState.ageGyr,
      cmbTempK: cosmoState.reached16Gyr ? COSMIC_STATE_AT_16_GYR.cmbTempK : cosmoState.cmbTempK,
      netSnap: netSnapNow,
      selfPeerId: net.peerId,
      fleetSummary: childFleet.getFleetSummary(sysId),
      colony,
      systemWorldCount,
      systemExploredCount,
      discoveredAssays,
      cosmologyState: cosmoState,
      nebularState: nebularSim?.getState() || null,
      galaxies: cosmologySim.getGalaxies(),
      activeGalaxy,
      starSystems,
      selectedStarId: state.selectedSystemId,
      selectedStarName: selStar?.systemName || '',
      bodies,
      selectedBodyId: state.selectedBodyId,
      selectedLandingSiteId,
      sphXrayMode,
      galaxySettle: galaxySim?.getSettleState() || null,
      surfaceState: surfaceSim?.getSurfaceRenderState() || null,
      systemSummary: systemSim?.getSystemSummary() || null,
      coolingProgress: systemSim?.getCoolingProgress() ?? 1,
      planetFocusMode,
      followProbeCamera,
      inspectionState: planetInspector.getState(),
      probeState,
      capabilities: tel.capabilities,
      localSolarFluxWM2: tel.localSolarFluxWM2,
      eclipse: tel.eclipse,
      orbitEclipse: tel.orbitEclipse,
      probeThermal: tel.probeThermal,
      propulsionBudget: tel.propulsionBudget,
      hohmannTransfer: tel.hohmannTransfer,
      surfaceAtmoProfile: tel.surfaceAtmoProfile,
      surfaceLaunchBudget: tel.surfaceLaunchBudget,
      solarRadiationAccel: tel.solarRadiationAccel,
      inventorySnap: inventory.snapshot(),
      targetRangeLabel,
      orbitalTelemetry: tel.orbitalTelemetry,
      mission: computeMissionState(),
      forceRebuild
    };
  }

  const keys = new Set();
  const handleKeydown = createKeyboardShortcutHandler({
    keys,
    getPhase: () => sm.getState().phase,
    isOverlayOpen: () => Boolean(hud.isOverlayOpen?.()),
    onCloseOverlays: () => {
      hud.setHelpVisible(false);
      hud.setMeshPopoverVisible?.(false);
      hud.setMissionPopoverVisible?.(false);
    },
    onToggleHelp: () => hud.toggleHelpModal(),
    onToggleSpaceMining: hudActions.onToggleMining,
    onToggleSurfaceDrill: hudActions.onToggleSurfaceDrill,
    onToggleSurfaceTouchdown: hudActions.onToggleSurfaceTouchdown,
    onOpenWorkshop: openWorkshopSmooth,
    onCloseWorkshop: () => {
      workshopBridge.stopLivePhysicsTest();
      selectedWorkshopGizmoPos = null;
      const destPhase = (workshopReturnPhase === GAME_PHASES.PLANET_SURFACE && surfaceSim)
        ? GAME_PHASES.PLANET_SURFACE
        : GAME_PHASES.PROBE_PLAY;
      sm.transition(destPhase);
      continuousCam.flyTo({ log10SpanM: destPhase === GAME_PHASES.PLANET_SURFACE ? 1.08 : 1.15, durationS: 0.9 });
      hud.update(buildHudContext(true));
    },
    onToggleSystemFocus: hudActions.onTogglePlanetFocus,
    onToggleProbeFollow: hudActions.onToggleProbeCamera,
    onBackToGalaxy: backOutToGalaxySmooth,
    onToggleMouseLook: () => {
      if (document.pointerLockElement === canvas) {
        try { document.exitPointerLock?.(); } catch { /* ignore */ }
      } else {
        try {
          const p = canvas.requestPointerLock?.();
          if (p && typeof p.catch === 'function') p.catch(() => {});
          hud.showToast('Mouse Look active (Esc to release, right-drag anytime)', 'info', 2200);
        } catch {
          hud.showToast('Pointer Lock unavailable — hold right-click to look', 'info', 2400);
        }
      }
    },
    getSelectedWorkshopPartIndex: () => workshopUi.getSelectedPartIndex(),
    onDeselectWorkshopPart: () => workshopUi.selectPart(-1),
    hasActiveSurfaceWaypoint: () => {
      if (!surfaceSim) return false;
      const ss = surfaceSim.getSurfaceRenderState();
      return Boolean(ss?.customWaypoint || ss?.autopilotOutcropId);
    },
    onCancelSurfaceWaypoint: () => {
      if (!surfaceSim) return;
      surfaceSim.clearTargetWaypoint();
      hud.showToast('Surface waypoint cancelled', 'info', 1800);
      hud.update(buildHudContext(true));
    },
    isSpaceTransferActive: () => Boolean(probeState.autopilotApproach),
    onCancelSpaceTransfer: () => {
      const target = systemSim?.getBodyById(probeState.targetBodyId || sm.getState().selectedBodyId);
      probeState.autopilotApproach = false;
      probeState.transferPlan = null;
      clampProbeSpeedRelativeToBody(probeState, target);
      hud.showToast('Transfer autopilot cancelled', 'info', 2000);
      hud.update(buildHudContext(true));
    },
    onWorkshopUndo: () => {
      const res = workshopBridge.tryUndo();
      if (res.ok) {
        if (workshopUi.getSelectedPartIndex() >= workshopBridge.getAssembly().parts.length) workshopUi.selectPart(-1);
        else workshopUi.render();
        hud.showToast('Undid Workshop edit', 'success', 1800);
      } else if (res.deficits?.length) {
        hud.showToast('Cannot undo: insufficient elements', 'error', 3000);
      }
    },
    onWorkshopRedo: () => {
      const res = workshopBridge.tryRedo();
      if (res.ok) {
        if (workshopUi.getSelectedPartIndex() >= workshopBridge.getAssembly().parts.length) workshopUi.selectPart(-1);
        else workshopUi.render();
        hud.showToast('Redid Workshop edit', 'success', 1800);
      } else if (res.deficits?.length) {
        hud.showToast('Cannot redo: insufficient elements', 'error', 3000);
      }
    },
    onWorkshopDeleteSelectedPart: () => {
      const idx = workshopUi.getSelectedPartIndex();
      const res = workshopBridge.tryDeletePart(idx);
      if (res.ok) {
        workshopUi.selectPart(-1);
        hud.showToast(`Recycled part (+${formatMassKg(res.refundedKg || 0)})`, 'success', 2200);
      } else {
        hud.showToast(res.reason || 'Cannot remove part', 'error', 2400);
      }
    }
  });
  window.addEventListener('keydown', handleKeydown);
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  const clearAllFlightInputs = () => {
    keys.clear();
    touchThrustVec = [0, 0, 0];
    touchBoost = false;
    touchBrake = false;
    hud.clearTouches();
  };
  window.addEventListener('blur', clearAllFlightInputs);
  window.matchMedia('(max-width: 900px)').addEventListener('change', clearAllFlightInputs);
  hudRoot.addEventListener('focusin', e => {
    if (e.target.matches('input, textarea, select')) clearAllFlightInputs();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clearAllFlightInputs();
  });

  async function pickGalaxyMoteAtClientPos(clientX, clientY, { isHover = false } = {}) {
    if (!galaxySim || !lastRenderFrame) return null;
    if (activePickPromise) {
      if (isHover) return null;
      try { await activePickPromise; } catch { /* ignore */ }
    }
    const rect = canvas.getBoundingClientRect();
    const dpr = canvas.width / Math.max(1, rect.width);
    const sx = (clientX - rect.left) * dpr;
    const sy = (clientY - rect.top) * dpr;
    const ndcX = (sx / canvas.width) * 2 - 1;
    const ndcY = 1 - (sy / canvas.height) * 2;
    const camNow = continuousCam.getSnapshot();
    const sourceGalaxy = galaxySim;
    const p = renderer.gpuPicker.pickEntity({
      buffer: galaxySim.getResidentBuffer(),
      count: galaxySim.getBodyCount(),
      strideFloats: 8,
      layoutMode: GPU_PICK_LAYOUT.GALAXY_VISIBLE,
      skipFirst: 1,
      viewProj: lastRenderFrame.vp,
      clickNdcX: ndcX,
      clickNdcY: ndcY,
      aspect: canvas.width / Math.max(1, canvas.height),
      maxPickNdc: isHover ? 0.055 : 0.095,
      offsetHi: galaxyFocusPos,
      worldScale: GAL_UNIT_M / camNow.chartScaleM,
      includeDarkMatter: false
    });
    activePickPromise = p;
    let hit = null;
    try {
      hit = await p;
    } finally {
      if (activePickPromise === p) activePickPromise = null;
    }
    if (!hit || sm.getState().phase !== GAME_PHASES.GALAXY_SELECT || galaxySim !== sourceGalaxy) return null;
    const starSys = galaxySim.resolveStarSystemForMote(
      hit.index,
      [hit.vec0[0], hit.vec0[1], hit.vec0[2]],
      hit.vec1[3]
    );
    return { hit, starSys };
  }

  function zoomBy(deltaY) {
    autoReturnPending = false;
    const phase = sm.getState().phase;
    const localField = phase === GAME_PHASES.WORKSHOP_BUILD && surfaceSim;
    continuousCam.applyWheelDelta(deltaY, getWheelZoomBoundsForPhase(localField ? GAME_PHASES.PLANET_SURFACE : phase));
  }

  const pointerGestures = createPointerGestureController({
    onPinchZoom: zoomBy,
    onOrbit: (dx, dy) => {
      if (sm.getState().phase === GAME_PHASES.PLANET_SURFACE) {
        continuousCam.orbit(-dx * 0.007, dy * 0.006, { minPitch: 0.06, maxPitch: 1.25 });
      } else if (continuousCam.getSnapshot().centerBlend > 0.5) {
        continuousCam.orbit(dx * 0.007, -dy * 0.006);
      } else {
        continuousCam.orbit(-dx * 0.007, dy * 0.006);
      }
    },
    shouldHoverPick: () => sm.getState().phase === GAME_PHASES.GALAXY_SELECT && Boolean(galaxySim),
    onHoverMove: (clientX, clientY) => {
      pickGalaxyMoteAtClientPos(clientX, clientY, { isHover: true })
        .then((res) => {
          hoverMote = res ? {
            index: res.starSys.bodyIndex,
            posGal: [...res.starSys.posGal],
            spectral: formatStarSpectralSummary(res.starSys)
          } : null;
        })
        .catch(() => {});
    },
    onClick: (clientX, clientY, ev) => {
      if (lastRenderFrame) handleCanvasClick(clientX, clientY, ev);
    },
    onWheelZoom: zoomBy
  });
  canvas.addEventListener('pointerdown', pointerGestures.onPointerDown);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('pointermove', pointerGestures.onPointerMove);
  window.addEventListener('pointerup', pointerGestures.onPointerUp);
  window.addEventListener('pointercancel', pointerGestures.onPointerCancel);
  window.addEventListener('mousemove', (e) => {
    if (document.pointerLockElement !== canvas) return;
    const phase = sm.getState().phase;
    if (phase === GAME_PHASES.PLANET_SURFACE) {
      continuousCam.orbit(-(e.movementX || 0) * 0.0045, (e.movementY || 0) * 0.004, { minPitch: 0.06, maxPitch: 1.25 });
    } else if (phase === GAME_PHASES.PROBE_PLAY) {
      continuousCam.orbit(-(e.movementX || 0) * 0.0045, (e.movementY || 0) * 0.004);
    }
  });
  canvas.addEventListener('dblclick', async (e) => {
    const phase = sm.getState().phase;
    if (phase === GAME_PHASES.PLANET_SURFACE && surfaceSim && lastRenderFrame) {
      const rect = canvas.getBoundingClientRect();
      const { ray } = computeCanvasRayFromClientPoint(
        e.clientX,
        e.clientY,
        rect,
        canvas.width,
        canvas.height,
        { eye: lastRenderFrame.eye, target: lastRenderFrame.target, fovYRad: WORKSHOP_OVERLAY_FOV_Y_RAD }
      );
      const gHit = raycastTerrainHeight(lastRenderFrame.eye, ray.dir, surfaceSim.evalHeightAt);
      if (gHit) {
        const wp = surfaceSim.setTargetWaypoint(gHit.x, gHit.z, 'Nav Waypoint');
        if (wp) {
          audio.playMoteSelectPing();
          hud.showToast(`Waypoint set (${Math.round(gHit.x)}m, ${Math.round(gHit.z)}m)`, 'info', 2200);
          hud.update(buildHudContext(true));
        }
      }
      return;
    }
    if (phase !== GAME_PHASES.GALAXY_SELECT || !galaxySim) return;
    const res = await pickGalaxyMoteAtClientPos(e.clientX, e.clientY, { isHover: false });
    if (res?.starSys) {
      startNebularGenesis(res.starSys.id);
    }
  });
  canvas.addEventListener('wheel', pointerGestures.onWheel, { passive: false });

  function workshopProjection() {
    return computeWorkshopCameraMatrices(workshopCamera, canvas.width / canvas.height);
  }

  async function handleCanvasClick(clientX, clientY, ev = null) {
    if (!lastRenderFrame) return;
    const phase = sm.getState().phase;
    const rect = canvas.getBoundingClientRect();
    if (phase === GAME_PHASES.WORKSHOP_BUILD) {
      if (!workshopCamera) return;
      const { eye, target, vp } = workshopProjection();
      const { sx, sy, dpr, ray } = computeCanvasRayFromClientPoint(
        clientX,
        clientY,
        rect,
        canvas.width,
        canvas.height,
        { eye, target, fovYRad: workshopCamera.fovYRad }
      );
      const hit = pickWorkshopPartRay(workshopBridge.getAssembly().parts, ray, vp, canvas.width, canvas.height, sx, sy, {
        screenPickRadiusPx: 28 * dpr
      });
      if (hit) {
        workshopUi.selectPart(hit.index);
        hud.revealWorkshopPart();
        audio.playMoteSelectPing();
      }
      return;
    }
    if (phase === GAME_PHASES.PLANET_SURFACE && surfaceSim) {
      const { sx, sy, dpr, ray } = computeCanvasRayFromClientPoint(
        clientX,
        clientY,
        rect,
        canvas.width,
        canvas.height,
        { eye: lastRenderFrame.eye, target: lastRenderFrame.target, fovYRad: WORKSHOP_OVERLAY_FOV_Y_RAD }
      );
      const sNow = surfaceSim.getSurfaceRenderState();
      const ocCands = (sNow.outcrops || []).map((oc) => ({ id: oc.id, pos: [oc.x, oc.y + 1.0, oc.z], radius: 1.6 }));
      const ocHit = pickNearestCandidate(ocCands, ray, lastRenderFrame.vp, canvas.width, canvas.height, sx, sy, { screenPickRadiusPx: 30 * dpr });
      if (ocHit) {
        const picked = surfaceSim.setTargetOutcrop(ocHit.id);
        if (picked) {
          audio.playMoteSelectPing();
          hud.showToast(`Autopilot cruising to ${picked.name} (3.5× drill rate)`, 'info', 2600);
          hud.update(buildHudContext(true));
        }
        return;
      }
      // Single left-click on empty ground must NOT hijack flight; use Shift+Click or double-click for waypoints!
      if (ev?.shiftKey) {
        const gHit = raycastTerrainHeight(lastRenderFrame.eye, ray.dir, surfaceSim.evalHeightAt);
        if (gHit) {
          const wp = surfaceSim.setTargetWaypoint(gHit.x, gHit.z, 'Nav Waypoint');
          if (wp) {
            audio.playMoteSelectPing();
            hud.showToast(`Waypoint set (${Math.round(gHit.x)}m, ${Math.round(gHit.z)}m)`, 'info', 2200);
            hud.update(buildHudContext(true));
          }
        }
      }
      return;
    }
    if (phase === GAME_PHASES.GALAXY_SELECT && galaxySim) {
      const camNow = continuousCam.getSnapshot();
      // At Cosmic Web scale (>= 10^22 m), click golden/emerald galaxy halos directly!
      if (camNow.log10SpanM >= 22.0 && lastProjectedHalos.length > 0) {
        const { sx, sy, dpr, ray } = computeCanvasRayFromClientPoint(
          clientX,
          clientY,
          rect,
          canvas.width,
          canvas.height,
          { eye: lastRenderFrame.eye, target: lastRenderFrame.target, fovYRad: camNow.fovYRad }
        );
        const hCands = lastProjectedHalos.map((h) => ({ id: h.id, pos: h.posChart, radius: 0.45 }));
        const hHit = pickNearestCandidate(hCands, ray, lastRenderFrame.vp, canvas.width, canvas.height, sx, sy, { screenPickRadiusPx: 34 * dpr });
        if (hHit) {
          enterGalaxySelect(hHit.id);
          return;
        }
      }
      const res = await pickGalaxyMoteAtClientPos(clientX, clientY, { isHover: false });
      if (res?.starSys) {
        selectStarMote(res.starSys, { announce: true });
      }
      return;
    }

    if ((phase === GAME_PHASES.SYSTEM_PREVIEW || phase === GAME_PHASES.PROBE_PLAY) && systemSim) {
      const camNow = continuousCam.getSnapshot();
      const { sx, sy, dpr, ray } = computeCanvasRayFromClientPoint(
        clientX,
        clientY,
        rect,
        canvas.width,
        canvas.height,
        { eye: lastRenderFrame.eye, target: lastRenderFrame.target, fovYRad: camNow.fovYRad }
      );
      const cands = lastProjectedBodies.map((pb) => ({
        id: pb.id,
        pos: pb.posChart,
        radius: Math.max(0.08, pb.radiusChart)
      }));
      const hit = pickNearestCandidate(cands, ray, lastRenderFrame.vp, canvas.width, canvas.height, sx, sy, { screenPickRadiusPx: 32 * dpr });
      if (hit) {
        if (hit.id !== probeState.targetBodyId) probeState.freeOrbit = false;
        sm.updateSelection({ selectedBodyId: hit.id });
        probeState.targetBodyId = hit.id;
        triggerBodyInspection(hit.id);
        const body = systemSim.getBodyById(hit.id);
        if (phase === GAME_PHASES.SYSTEM_PREVIEW && body) {
          focusBodySmooth(body);
        }
        hud.update(buildHudContext(true));
      }
    }
  }

  net.subscribe((snap) => {
    workshopUi.setSharedBlueprints(Object.values(snap.blueprints || {}));
    const list = snap.comms || [];
    if (list.length > lastSeenCommsCount) {
      const latest = list[list.length - 1];
      if (latest && latest.peerId !== net.peerId && latest.kind === 'ping' && Array.isArray(latest.posM)) {
        activePingFlares.push({ posM: [...latest.posM], callsign: latest.callsign, bornMs: performance.now() });
        audio.playMoteSelectPing();
      }
      lastSeenCommsCount = list.length;
    }
  });
  net.start().catch(() => {});

  window.__manifestDestiny = {
    getState: () => {
      const tel = computeCurrentTelemetryBundle();
      return buildDebugStateSnapshot({
        smState: sm.getState(),
        cosmologyState: cosmologySim.getState(),
        nebulaState: nebularSim?.getState() || null,
        systemSummary: systemSim?.getSystemSummary() || null,
        activeGalaxyId: activeGalaxy?.id || null,
        coolingProgress: systemSim?.getCoolingProgress() ?? 0,
        inspectionState: planetInspector.getState(),
        probeState,
        telemetry: tel,
        inventorySnap: inventory.snapshot(),
        workshopParts: workshopBridge.getAssembly().parts.length,
        workshopPhysicsPlaying: workshopBridge.isPhysicsPlaying(),
        workshopPhysicsTelemetry: workshopBridge.getPhysicsTelemetry(),
        bodies: systemSim?.getBodies() || [],
        netSnap: net.getSnapshot(),
        childProbes: childFleet.listProbes(),
        peakHarvestedKg: missionFlags.peakHarvestedKg,
        inventoryMassKg: inventory.totalMassKg(),
        discoveredAssays,
        exploredBodyKeys,
        landedBodyKeys,
        mission: computeMissionState()
      });
    },
    getCameraState: () => {
      const s = continuousCam.getSnapshot();
      return {
        log10SpanM: s.log10SpanM,
        spanM: s.spanM,
        chartScaleM: s.chartScaleM,
        focusWorldM: [...s.focusWorldM],
        yaw: s.yaw,
        pitch: s.pitch,
        centerBlend: s.centerBlend,
        isFlying: s.isFlying,
        weights: currentWeights
      };
    },
    getSurfaceState: () => {
      if (!surfaceSim) return null;
      const st = surfaceSim.getSurfaceRenderState();
      return {
        pos: surfaceSim.getProbePos(),
        altitudeAglM: st.altitudeAglM,
        landed: st.landed,
        headingYaw: st.headingYaw,
        hasWaypoint: Boolean(st.customWaypoint)
      };
    },
    getLastPickedMote: () => lastPickedMote ? { ...lastPickedMote } : null,
    getSampleMoteScreenPos: (rosterIdx = 2) => {
      if (!galaxySim || !lastRenderFrame) return null;
      const mote = galaxySim.getSampleVisibleMote(rosterIdx);
      if (!mote) return null;
      const camNow = continuousCam.getSnapshot();
      const ws = GAL_UNIT_M / camNow.chartScaleM;
      const posChart = [
        (mote.posGal[0] - galaxyFocusPos[0]) * ws,
        (mote.posGal[1] - galaxyFocusPos[1]) * ws,
        (mote.posGal[2] - galaxyFocusPos[2]) * ws
      ];
      const ndc = projectWorldToNdc(lastRenderFrame.vp, posChart);
      if (!ndc) return null;
      return {
        x: (ndc[0] * 0.5 + 0.5) * viewport.width,
        y: (-ndc[1] * 0.5 + 0.5) * viewport.height,
        index: mote.bodyIndex,
        id: mote.id
      };
    },
    getBodyScreenPos: (bodyId) => {
      if (!lastRenderFrame) return null;
      const pb = lastProjectedBodies.find((b) => b.id === bodyId);
      if (!pb) return null;
      const ndc = projectWorldToNdc(lastRenderFrame.vp, pb.posChart);
      if (!ndc) return null;
      return {
        x: (ndc[0] * 0.5 + 0.5) * viewport.width,
        y: (-ndc[1] * 0.5 + 0.5) * viewport.height,
        projectedRadiusPx: pb.projectedRadiusPx
      };
    },
    getWorkshopPartScreenPos: (partIndex = 0) => {
      const parts = workshopBridge.getAssembly().parts;
      const part = parts[partIndex];
      if (!part) return null;
      if (!workshopCamera) return null;
      const { vp } = workshopProjection();
      const ndc = projectWorldToNdc(vp, part.pos || [0, 0, 0]);
      if (!ndc || ndc[2] < 0 || ndc[2] > 1) return null;
      return {
        index: partIndex,
        id: part.id,
        x: (ndc[0] * 0.5 + 0.5) * viewport.width,
        y: (-ndc[1] * 0.5 + 0.5) * viewport.height
      };
    },
    getProjectedHaloScreenPos: (galaxyId = null) => {
      if (!lastRenderFrame || lastProjectedHalos.length === 0) return null;
      const h = galaxyId ? lastProjectedHalos.find((x) => x.id === galaxyId) : lastProjectedHalos.find((x) => !x.isActive) || lastProjectedHalos[0];
      if (!h) return null;
      const ndc = projectWorldToNdc(lastRenderFrame.vp, h.posChart);
      if (!ndc) return null;
      return {
        id: h.id,
        name: h.name,
        x: (ndc[0] * 0.5 + 0.5) * viewport.width,
        y: (-ndc[1] * 0.5 + 0.5) * viewport.height
      };
    },
    skipBigBang: async () => {
      if (sm.getState().phase !== GAME_PHASES.BIG_BANG) return;
      await cosmologySim.skipTo16Gyr();
      if (sm.getState().phase === GAME_PHASES.BIG_BANG) enterGalaxySelect();
    },
    landOnSelectedPlanet: (siteId = null) => landProbeOnBody(sm.getState().selectedBodyId, siteId),
    launchToOrbit: () => launchToOrbitFromSurface(),
    getGalaxySettle: () => galaxySim?.getSettleState() || null,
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
    enterBodyShadowForTest: (bodyId = null) => {
      if (!systemSim) return false;
      const bodies = systemSim.getBodies();
      const star = bodies.find((b) => b.isStar) || bodies[0];
      const occ = (bodyId ? systemSim.getBodyById(bodyId) : null)
        || bodies.filter((b) => !b.isStar).sort((a, b) => (b.radiusM || 0) - (a.radiusM || 0))[0];
      if (!star || !occ || occ.isStar) return false;
      const sp = bodyPositionM(star);
      const bp = bodyPositionM(occ);
      const dx = bp[0] - sp[0];
      const dy = bp[1] - sp[1];
      const dz = bp[2] - sp[2];
      const dLen = Math.hypot(dx, dy, dz) || 1;
      const shadowDist = Math.max(occ.radiusM * 2.2, 2.0e7);
      probeState.posM = [
        bp[0] + (dx / dLen) * shadowDist,
        bp[1] + (dy / dLen) * shadowDist,
        bp[2] + (dz / dLen) * shadowDist
      ];
      probeState.velMS = [...(occ.velMS || [0, 0, 0])];
      probeState.freeOrbit = false;
      probeState.autopilotApproach = false;
      probeState.transferPlan = null;
      probeState.targetBodyId = occ.id;
      sm.updateSelection({ selectedBodyId: occ.id });
      continuousCam.setTrackedFocusWorldM(probeState.posM, { immediate: true });
      const sideYaw = Math.atan2(dx, dz) + 0.65;
      continuousCam.flyTo({
        log10SpanM: Math.max(8.2, idealBodyFramingLog10Span(occ) + 0.45),
        yaw: sideYaw,
        pitch: 0.22,
        durationS: 0.05
      });
      hud.update(buildHudContext(true));
      return true;
    },
    approachAndHarvestFast: (kgTarget = 20_000) => {
      if (!systemSim) return false;
      const body = systemSim.getBodyById(probeState.targetBodyId || sm.getState().selectedBodyId) || systemSim.getBodies().find((b) => !b.isStar);
      if (!body) return false;
      const bp = bodyPositionM(body);
      const standOff = Math.max(body.radiusM * 2.5, 2.0e7);
      const rLen = Math.hypot(bp[0], bp[2]) || 1;
      probeState.posM = [bp[0] + (-bp[2] / rLen) * standOff, bp[1], bp[2] + (bp[0] / rLen) * standOff];
      probeState.velMS = [...(body.velMS || [0, 0, 0])];
      probeState.freeOrbit = false;
      probeState.miningActive = true;
      probeState.targetBodyId = body.id;
      continuousCam.setTrackedFocusWorldM(probeState.posM, { immediate: true });
      const awayYaw = Math.atan2(probeState.posM[0] - bp[0], probeState.posM[2] - bp[2]) + 0.32;
      continuousCam.flyTo({ log10SpanM: 1.15, yaw: awayYaw, pitch: 0.14, durationS: 0.45 });
      const caps = workshopBridge.getCapabilities();
      const depletions = net.getDepletionsMap();
      for (let i = 0; i < 120 && inventory.totalMassKg() < kgTarget; i += 1) {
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
    workshopBridge,
    saveNow: persistProgressNow,
    clearSave: () => clearGameState()
  };

  let lastTime = performance.now();
  let disposed = false;

  function frame(now) {
    if (disposed) return;
    if (autoReturnPending && !continuousCam.getSnapshot().isFlying) autoReturnPending = false;
    const dtS = Math.min(0.05, Math.max(0.001, (now - lastTime) * 0.001));
    lastTime = now;
    const timeS = now * 0.001;
    const phase = sm.getState().phase;
    if ((phase === GAME_PHASES.PROBE_PLAY || phase === GAME_PHASES.PLANET_SURFACE) && now - lastAutoSaveMs > 4000) {
      lastAutoSaveMs = now;
      persistProgressNow();
    }

    // Gentle orbital camera drift when idle (stops once spiral galaxy settles or hovering a mote!)
    const galSettled = Boolean(galaxySim?.getSettleState()?.settled);
    if (!reducedMotion.matches && !pointerGestures.getState().dragging && !continuousCam.getSnapshot().isFlying && (phase === GAME_PHASES.BIG_BANG || (phase === GAME_PHASES.GALAXY_SELECT && !galSettled && !hoverMote) || phase === GAME_PHASES.NEBULAR_GENESIS || (phase === GAME_PHASES.SYSTEM_PREVIEW && !planetFocusMode))) {
      continuousCam.orbit(dtS * (phase === GAME_PHASES.BIG_BANG ? 0.035 : (phase === GAME_PHASES.GALAXY_SELECT ? 0.04 : 0.09)), 0);
    }

    // Advance residual nebula fade-out cleanly into live N-body system
    if (residualNebulaSim && residualNebulaFade > 0) {
      residualNebulaFade = Math.max(0, residualNebulaFade - dtS / 1.4);
      if (residualNebulaFade <= 0.005) {
        disposeResidualNebula();
      }
    }

    // Step solar system orbits BEFORE updating camera tracking focus so co-orbiting
    // cameras lock onto the exact same-frame body position with zero drift!
    if (systemSim) {
      const orbitTimeScale = (phase === GAME_PHASES.PROBE_PLAY || phase === GAME_PHASES.WORKSHOP_BUILD || planetFocusMode)
        ? 0.0
        : systemTimeScale;
      systemSim.step(dtS, { timeScale: orbitTimeScale });
    }

    // Track moving focus target smoothly in f64
    if (phase === GAME_PHASES.SYSTEM_PREVIEW && planetFocusMode && systemSim) {
      const sel = systemSim.getBodyById(sm.getState().selectedBodyId);
      if (sel) continuousCam.setTrackedFocusWorldM(bodyPositionM(sel));
    } else if ((phase === GAME_PHASES.PROBE_PLAY || phase === GAME_PHASES.WORKSHOP_BUILD) && followProbeCamera) {
      continuousCam.setTrackedFocusWorldM(probeState.posM);
    } else if (phase === GAME_PHASES.PROBE_PLAY && planetFocusMode && systemSim) {
      const sel = systemSim.getBodyById(sm.getState().selectedBodyId);
      if (sel) continuousCam.setTrackedFocusWorldM(bodyPositionM(sel));
    } else {
      continuousCam.setTrackedFocusWorldM([0, 0, 0]);
    }

    const cam = continuousCam.step(dtS);
    scaleBridge.setTargetScaleM(cam.spanM, { immediate: true });
    scaleBridge.step(dtS);

    // Seamless auto-return to galaxy when user continuously wheel-zooms out past 10^16.55 m
    if ((phase === GAME_PHASES.SYSTEM_PREVIEW || phase === GAME_PHASES.PROBE_PLAY) && cam.log10SpanM < 15.5) {
      hasSettledInsideSystemSpan = true;
    }
    if (hasSettledInsideSystemSpan && !continuousCam.getSnapshot().isFlying && (phase === GAME_PHASES.SYSTEM_PREVIEW || phase === GAME_PHASES.PROBE_PLAY) && cam.log10SpanM > 16.55) {
      enterGalaxySelect(activeGalaxy?.id);
    }

    // Step remaining live GPU sims
    const cState = cosmologySim.step(dtS);
    if (phase === GAME_PHASES.BIG_BANG && cState.reached16Gyr) {
      enterGalaxySelect();
    }
    if (galaxySim) {
      galaxySim.step(dtS);
      // Zero-compute 32-byte DMA tracking of selected star mote's live GPU orbit!
      trackFrameCounter += 1;
      if (phase === GAME_PHASES.GALAXY_SELECT && lastPickedMote && (trackFrameCounter % 10 === 0)) {
        const idx = lastPickedMote.index;
        renderer.gpuPicker.readSingleEntity(galaxySim.getResidentBuffer(), idx, 8)
          .then((raw) => {
            if (raw && raw.length >= 3 && !disposed) {
              galaxySim.updateTrackedMotePosition(idx, [raw[0], raw[1], raw[2]]);
              if (lastPickedMote && lastPickedMote.index === idx) {
                lastPickedMote.posGal = [raw[0], raw[1], raw[2]];
              }
            }
          })
          .catch(() => {});
      }
    }
    if (nebularSim) {
      const nState = nebularSim.step(dtS);
      if (nState.complete && nebularSim.getSynthesizedSystem()) {
        enterSystemPreview();
      }
    }

    const activeNeb = nebularSim || residualNebulaSim;
    const nebAlphaFactor = nebularSim ? nebularSim.getDustAlpha() : residualNebulaFade;
    const workshopMode = phase === GAME_PHASES.WORKSHOP_BUILD;
    const probeClose = phase === GAME_PHASES.PROBE_PLAY || workshopMode;
    currentWeights = computeScaleBlendWeights(cam.log10SpanM, {
      nebulaActive: Boolean(activeNeb),
      nebulaFade: nebAlphaFactor,
      systemActive: Boolean(systemSim),
      workshopActive: probeClose
    });

    const cmbNorm = clamp((Math.log10(Math.max(2.0, cState.cmbTempK)) - Math.log10(2.3)) / (Math.log10(3000) - Math.log10(2.3)), 0, 1);
    const particleClouds = [];
    const spheres = [];
    const rings = [];
    const lineList = [];
    const partBoxes = [];
    let sphMap = null;
    let sphBodyInstanceIdx = -1;
    let selectedMoteMarker = null;
    let hoverMoteMarker = null;
    const peerMoteMarkers = [];
    lastProjectedBodies = [];
    let probeMarker = null;
    let miningBeamOverlay = null;
    let thrusterPlumeOverlay = null;
    let nebulaCoreGlow = null;
    const childMarkers = [];
    const peerMarkers = [];
    const surfacePins = [];
    const orbitApsides = [];

    const cosmicOverlays = buildCosmicAndGalaxySceneOverlays({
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
      netSnap: net.getSnapshot(),
      cmbNorm
    });
    particleClouds.push(...cosmicOverlays.particleClouds);
    lastProjectedHalos = cosmicOverlays.projectedHalos;
    selectedMoteMarker = cosmicOverlays.selectedMoteMarker;
    hoverMoteMarker = cosmicOverlays.hoverMoteMarker;
    peerMoteMarkers.push(...cosmicOverlays.peerMoteMarkers);
    if (cosmicOverlays.colonyArcVerts.length > 0) {
      lineList.push(...cosmicOverlays.colonyArcVerts);
    }

    const auToChart = AU_M / cam.chartScaleM;
    const nebOverlays = buildNebularSceneOverlays({
      activeNeb,
      residualNebulaSim,
      nebularSim,
      currentWeights,
      cam,
      starVisualColorFn: starVisualColor,
      buildOrbitRingVertsFn: buildTrueScaleOrbitRingVerts
    });
    particleClouds.push(...nebOverlays.particleClouds);
    spheres.push(...nebOverlays.spheres);
    if (nebOverlays.snowLineVerts.length > 0) {
      lineList.push(...nebOverlays.snowLineVerts);
    }
    nebulaCoreGlow = nebOverlays.nebulaCoreGlow;

    // 4. L2/L4 True-Scale 1:1 Solar System + Dekker f32x2 Asteroid Belt + Probe Physics!
    if (systemSim && currentWeights.system > 0.01) {
      const bodies = systemSim ? systemSim.getBodies() : [];
      const starBodies = bodies.filter((b) => b.isStar);
      const cool = systemSim.getCoolingProgress();
      const selId = sm.getState().selectedBodyId;
      const star0 = bodies.find((b) => b.isStar) || bodies[0];
      const starPosM = star0 ? bodyPositionM(star0) : [0, 0, 0];
      const activeSphMap = planetInspector.getActiveSphMap();

      // Asteroid belt cloud in exact Dekker f32x2 AU coordinates!
      const focusAuX = cam.focusWorldM[0] / AU_M;
      const focusAuY = cam.focusWorldM[1] / AU_M;
      const focusAuZ = cam.focusWorldM[2] / AU_M;
      const fHi = [Math.fround(focusAuX), Math.fround(focusAuY), Math.fround(focusAuZ)];
      const fLo = [Math.fround(focusAuX - fHi[0]), Math.fround(focusAuY - fHi[1]), Math.fround(focusAuZ - fHi[2])];
      particleClouds.push({
        buffer: systemSim.getResidentBuffer(),
        count: Math.max(0, systemSim.getTotalCount() - systemSim.getMassiveCount()),
        mode: 3,
        worldScale: auToChart,
        pointSize: 0.045,
        alphaGain: 0.72 * currentWeights.system,
        offsetHi: fHi,
        offsetLo: fLo,
        aux1: systemSim.getMassiveCount()
      });

      const inspNow = planetInspector.getState();
      const sphereBaseIdx = spheres.length;
      const sysScene = buildSystemBodyScenePrimitives({
        bodies,
        cam,
        viewportHeight: viewport.height,
        starPosM,
        auToChart,
        cool,
        selId,
        phase,
        planetFocusMode,
        activeSphMap,
        inspectionState: inspNow,
        sphXrayMode,
        selectedLandingSiteId,
        starVisualColorFn: starVisualColor,
        formatBodyOrbitLabelFn: formatBodyOrbitLabel
      });
      const projectedById = sysScene.projectedById;
      for (const pb of sysScene.projectedBodies) lastProjectedBodies.push(pb);
      for (let i = 0; i < sysScene.orbitLineVerts.length; i += 1) lineList.push(sysScene.orbitLineVerts[i]);
      for (const sp of sysScene.spheres) spheres.push(sp);
      for (const rg of sysScene.rings) rings.push(rg);
      for (const pin of sysScene.surfacePins) surfacePins.push(pin);
      if (sysScene.sphBodyInstanceIdx >= 0) {
        sphBodyInstanceIdx = sphereBaseIdx + sysScene.sphBodyInstanceIdx;
      }
      if (sysScene.sphXrayBodyRecord) {
        if (inspNow.replaying) {
          planetInspector.stepGenesisReplay({ onFinished: () => hudRef?.update(buildHudContext(true)) });
        }
        const parcels = planetInspector.getActiveSphParcels();
        if (parcels && parcels.buffer && parcels.count > 0) {
          particleClouds.push({
            buffer: parcels.buffer,
            count: parcels.count,
            mode: 5,
            worldScale: sysScene.sphXrayBodyRecord.radiusChart * 1.06,
            pointSize: clamp(sysScene.sphXrayBodyRecord.radiusChart * 0.048, 0.03, 0.24),
            alphaGain: 0.92,
            offsetHi: sysScene.sphXrayBodyRecord.posChart
          });
        }
      }

      if (phase === GAME_PHASES.PROBE_PLAY || phase === GAME_PHASES.WORKSHOP_BUILD) {
        const caps = workshopBridge.getCapabilities(getCurrentLocalSolarFluxWM2());
        const sysIdNow = systemSim.getSystemSummary().systemId;
        const depletions = net.getDepletionsMap();

        if (phase === GAME_PHASES.PROBE_PLAY) {
          const gpRaw = typeof navigator.getGamepads === 'function' ? navigator.getGamepads()?.[0] : null;
          const gp = gpRaw ? readXboxGamepadInput(gpRaw) : null;
          const fIn = computeSpaceFlightInput({
            keys,
            touchThrustVec,
            touchBoost,
            touchBrake,
            gamepad: hud.isOverlayOpen() ? null : gp,
            cameraYawRad: cam.yaw,
            cameraPitchRad: cam.pitch
          });
          if (fIn.turnYaw !== 0) {
            continuousCam.orbit(fIn.turnYaw * 1.85 * dtS, 0);
          }
          const [tx, ty, tz] = fIn.thrustVec;
          if (fIn.tractorActive) probeState.miningActive = true;
          const braking = fIn.braking;
          if (fIn.hasManualThrust || braking) {
            if (probeState.autopilotApproach) {
              clampProbeSpeedRelativeToBody(probeState, systemSim.getBodyById(probeState.targetBodyId || selId));
            }
            probeState.autopilotApproach = false;
            probeState.transferPlan = null;
            if (braking) probeState.freeOrbit = false;
          }

          const tgtDistM = Math.max(0, Number(probeState.distanceToTargetM) || 0);
          const distDrive = tgtDistM > 5e4 ? clamp(tgtDistM * 3e-5, 1.0, 24_000) : 1.0;
          const cappedDistDrive = fIn.boost ? distDrive : Math.min(distDrive, 25.0);
          const driveScale = Math.max(cam.spanM <= 2e5 ? 1.0 : clamp(cam.spanM * 2e-6, 1.0, 24_000), cappedDistDrive);
          const srpNow = computeSolarRadiationPressureAccel(probeState.posM, bodies, {
            areaM2: (caps.solarAreaM2 || 0) + (caps.sunlitAreaM2 || caps.radiatorAreaM2 || 18) * 0.25,
            massKg: caps.totalMassKg + inventory.totalMassKg(),
            reflectivity: 0.65
          });
          const wasTransferring = Boolean(probeState.autopilotApproach);
          stepProbePhysics(probeState, bodies, caps, {
            thrustVec: [tx, ty, tz],
            boost: fIn.boost,
            brake: braking,
            inertialDamper: !probeState.freeOrbit,
            coOrbitWithTarget: true,
            solarRadiationAccel: srpNow.accelMS2,
            driveScale
          }, dtS);
          const arrivedBody = systemSim.getBodyById(probeState.targetBodyId || selId);
          if (wasTransferring && !probeState.autopilotApproach && arrivedBody) {
            audio.playMoteSelectPing();
            hudRef?.showToast(`Arrived in circular orbit around ${arrivedBody.name || arrivedBody.id}!`, 'success', 3200);
            if (followProbeCamera) {
              const tPos = bodyPositionM(arrivedBody);
              const awayYaw = Math.atan2(probeState.posM[0] - tPos[0], probeState.posM[2] - tPos[2]) + 0.32;
              continuousCam.flyTo({ yaw: awayYaw, pitch: 0.14, durationS: 0.65 });
            }
            hudRef?.update(buildHudContext(true));
          }
        }

        const targetBody = systemSim.getBodyById(probeState.targetBodyId || selId);
        const onFleetDepleted = (bodyId, totalDepletedKg) => {
          if (performance.now() - lastDepletionPushMs > 1200) {
            lastDepletionPushMs = performance.now();
            net.publishDepletion(bodyId, totalDepletedKg);
          }
        };
        const fleetYield = phase === GAME_PHASES.PROBE_PLAY
          ? childFleet.stepFleet(sysIdNow, bodies, inventory, depletions, dtS, { onBodyDepleted: onFleetDepleted })
          : 0;
        const netSnap = net.getSnapshot();
        const eclipseNow = computeStellarEclipseState(probeState.posM, bodies);
        const orbitEclipseNow = (phase === GAME_PHASES.PROBE_PLAY && targetBody && !targetBody.isStar)
          ? computeOrbitEclipsePrediction(probeState, targetBody, bodies)
          : null;
        const probeOverlays = buildProbeFlightSceneOverlays({
          phase,
          probeState,
          targetBody,
          primaryStar: star0,
          starPosM,
          projectedById,
          cam,
          followProbeCamera,
          childProbes: childFleet.listProbes(sysIdNow),
          netSnap,
          selfPeerId: net.peerId,
          sysIdNow,
          eclipse: eclipseNow,
          orbitEclipse: orbitEclipseNow,
          getBodyByIdFn: (id) => systemSim.getBodyById(id)
        });
        const probeRenderPosChart = probeOverlays.probeRenderPosChart;
        probeMarker = probeOverlays.probeMarker;
        if (probeOverlays.lineVerts.length > 0) lineList.push(...probeOverlays.lineVerts);
        if (probeOverlays.orbitApsides.length > 0) orbitApsides.push(...probeOverlays.orbitApsides);
        if (probeOverlays.childMarkers.length > 0) childMarkers.push(...probeOverlays.childMarkers);
        if (probeOverlays.peerMarkers.length > 0) peerMarkers.push(...probeOverlays.peerMarkers);
        if (probeOverlays.partBoxes.length > 0) partBoxes.push(...probeOverlays.partBoxes);

        const meterToChart = 1.0 / cam.chartScaleM;
        const spaceFovParity = currentWeights.workshopProbe > 0.01
          ? Math.tan(cam.fovYRad * 0.5) / Math.tan(WORKSHOP_OVERLAY_FOV_Y_RAD * 0.5)
          : 1.0;
        if (phase === GAME_PHASES.PROBE_PLAY) {
          thrusterPlumeOverlay = buildThrusterPlumeOverlay({
            probePosChart: probeRenderPosChart,
            thrustDir: probeState.thrustDir,
            throttle: probeState.throttle,
            nuclearPowerW: caps.nuclearPowerW,
            meterToChart,
            nozzleOffsetM: computeAssemblyAftNozzleOffsetM(workshopBridge.getAssembly()),
            fovParity: spaceFovParity,
            headingYaw: probeState.headingInitialized ? probeState.headingYaw : null,
            timeS
          });
          if (thrusterPlumeOverlay?.lineVerts) {
            for (let i = 0; i < thrusterPlumeOverlay.lineVerts.length; i += 1) {
              lineList.push(thrusterPlumeOverlay.lineVerts[i]);
            }
          }
          if (followProbeCamera && currentWeights.workshopProbe > 0.1) {
            const bVel = Array.isArray(targetBody?.velMS) ? targetBody.velMS : [0, 0, 0];
            const relVel = [
              probeState.velMS[0] - (Number(bVel[0]) || 0),
              probeState.velMS[1] - (Number(bVel[1]) || 0),
              probeState.velMS[2] - (Number(bVel[2]) || 0)
            ];
            const dustVerts = buildSpaceMotionDustVerts({
              relVelMS: relVel,
              probePosChart: probeRenderPosChart,
              timeS
            });
            for (let i = 0; i < dustVerts.length; i += 1) {
              lineList.push(dustVerts[i]);
            }
          }
        }
        let miningOkNow = false;
        if (phase === GAME_PHASES.PROBE_PLAY && probeState.miningActive && targetBody) {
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
            const tProj = projectedById.get(targetBody.id);
            if (tProj) {
              const bx = tProj.posChart[0] - probeRenderPosChart[0];
              const by = tProj.posChart[1] - probeRenderPosChart[1];
              const bz = tProj.posChart[2] - probeRenderPosChart[2];
              const bDist = Math.hypot(bx, by, bz) || 1;
              const bDir = [bx / bDist, by / bDist, bz / bDist];
              let bowDist;
              let startPt;
              if (currentWeights.workshopProbe > 0.01 && probeState.headingInitialized) {
                const bowOffsetM = computeAssemblyBowOffsetM(workshopBridge.getAssembly());
                bowDist = Math.min(bDist * 0.18, bowOffsetM * spaceFovParity * meterToChart);
                const bowDirX = Math.sin(probeState.headingYaw);
                const bowDirZ = Math.cos(probeState.headingYaw);
                startPt = [
                  probeRenderPosChart[0] + bowDirX * bowDist,
                  probeRenderPosChart[1],
                  probeRenderPosChart[2] + bowDirZ * bowDist
                ];
              } else {
                bowDist = Math.min(bDist * 0.12, Math.min(0.65, 0.35 / cam.chartScaleM));
                startPt = [
                  probeRenderPosChart[0] + bDir[0] * bowDist,
                  probeRenderPosChart[1] + bDir[1] * bowDist,
                  probeRenderPosChart[2] + bDir[2] * bowDist
                ];
              }
              const surfDist = Math.max(bowDist + 0.5, bDist - tProj.radiusChart * 1.03);
              const surfacePt = [
                probeRenderPosChart[0] + bDir[0] * surfDist,
                probeRenderPosChart[1] + bDir[1] * surfDist,
                probeRenderPosChart[2] + bDir[2] * surfDist
              ];
              const beamRgb = targetBody.elementalProfile?.beamColorRgb || [0.25, 0.96, 1.0];
              const beamPrims = buildSpaceMiningBeamPrimitives({ startPt, surfacePt, beamRgb, timeS });
              for (let i = 0; i < beamPrims.lineVerts.length; i += 1) {
                lineList.push(beamPrims.lineVerts[i]);
              }
              for (const s of beamPrims.spheres) spheres.push(s);
              miningBeamOverlay = { startChart: startPt, endChart: surfacePt, colorRgb: beamRgb, timeS };
            }
          }
        }
        audio.setMiningHum(miningOkNow || fleetYield > 0);
        audio.setThrustRumble(
          phase === GAME_PHASES.PROBE_PLAY ? (probeState.throttle > 0.05 ? probeState.throttle : 0) : 0,
          { nuclear: (caps.nuclearPowerW || 0) > 1e5 }
        );

        if (phase === GAME_PHASES.PROBE_PLAY && performance.now() - lastPresencePushMs > 1200) {
          lastPresencePushMs = performance.now();
          net.publishPresence({
            galaxyId: activeGalaxy?.id,
            systemId: sysIdNow,
            bodyId: selId,
            miningBodyId: miningOkNow ? targetBody?.id || null : null,
            probeName: workshopBridge.getAssembly().name || 'VNProbe Mk-I',
            probePosM: [...probeState.posM],
            probeVelMS: [...probeState.velMS],
            probeMassKg: caps.totalMassKg,
            phase: GAME_PHASES.PROBE_PLAY
          });
        }
      }
    }

    // 5. Transparent ULG2 Workshop PBR VNProbe overlay — ZERO hard cut between Flight & Workshop!
    const inSurfaceView = Boolean(surfaceSim && (phase === GAME_PHASES.PLANET_SURFACE || (workshopMode && workshopReturnPhase === GAME_PHASES.PLANET_SURFACE)));
    if (inSurfaceView) {
      let entryVeil = null;
      if (surfaceTransition) {
        surfaceTransition.elapsedS += dtS;
        const u = surfaceTransition.elapsedS / Math.max(0.05, surfaceTransition.durationS);
        if (u >= 1.0) {
          const cb = surfaceTransition.onDone;
          surfaceTransition = null;
          if (cb) {
            cb();
            requestAnimationFrame(frame);
            return;
          }
        } else {
          entryVeil = computeSurfaceTransitionVeil(u, {
            pressurePa: surfaceTransition.pressurePa,
            mode: surfaceTransition.mode,
            peakHeatFluxWM2: surfaceTransition.peakHeatFluxWM2 || 0,
            regime: surfaceTransition.regime || ''
          });
        }
      }
      if (phase === GAME_PHASES.PLANET_SURFACE) {
        const gpRaw = typeof navigator.getGamepads === 'function' ? navigator.getGamepads()?.[0] : null;
        const gp = gpRaw ? readXboxGamepadInput(gpRaw) : null;
        const isMouseSteer = Boolean(document.pointerLockElement === canvas || pointerGestures.getState().rightDragging);
        const sIn = computeSurfaceDriveInput({
          keys,
          touchThrustVec,
          touchBoost,
          touchBrake,
          gamepad: hud.isOverlayOpen() ? null : gp,
          cameraYawRad: cam.yaw,
          steerWithAD: !isMouseSteer
        });
        if (sIn.turnYaw !== 0) {
          continuousCam.orbit(sIn.turnYaw * 2.1 * dtS, 0, { minPitch: 0.06, maxPitch: 1.25 });
        }
        const nextYaw = continuousCam.getSnapshot().yaw;
        const alignHeadingYaw = (sIn.turnYaw !== 0 || isMouseSteer || (sIn.throttle < 0 && sIn.strafe === 0))
          ? (nextYaw + Math.PI)
          : null;
        surfaceSim.step(dtS, { ...sIn, alignHeadingYaw });
      }
      const sState = surfaceSim.getSurfaceRenderState({ landingClearanceM: computeAssemblyBottomClearanceM(workshopBridge.getAssembly()) });
      const caps = workshopBridge.getCapabilities(getCurrentLocalSolarFluxWM2());
      if (phase === GAME_PHASES.PLANET_SURFACE && systemSim) {
        const sysIdSurf = systemSim.getSystemSummary().systemId;
        const surfDepletions = net.getDepletionsMap();
        childFleet.stepFleet(sysIdSurf, systemSim.getBodies(), inventory, surfDepletions, dtS, {
          onBodyDepleted: (bodyId, totalDepletedKg) => {
            if (performance.now() - lastDepletionPushMs > 1200) {
              lastDepletionPushMs = performance.now();
              net.publishDepletion(bodyId, totalDepletedKg);
            }
          }
        });
      }
      let drillLines = null;
      let surfMiningOverlay = null;
      if (phase === GAME_PHASES.PLANET_SURFACE && sState.drillActive) {
        const body = systemSim?.getBodyById(sm.getState().selectedBodyId);
        if (body) {
          const depletions = net.getDepletionsMap();
          const pseudoProbe = {
            posM: [0, 0, 0],
            miningActive: true
          };
          const pseudoBody = { id: body.id, posM: [0, 0, 0], radiusM: 0, massKg: body.massKg };
          const res = stepResourceHarvesting(pseudoProbe, pseudoBody, sState.enrichedProfile, inventory, caps, dtS, {
            harvestRangeM: 1e6,
            depletionsKg: depletions,
            rateMultiplier: sState.activeOutcrop ? 3.5 : 2.5
          });
          if (res.extractedKg > 0 && performance.now() - lastDepletionPushMs > 1800) {
            lastDepletionPushMs = performance.now();
            net.publishDepletion(body.id, depletions[body.id] || 0);
          }
          audio.setMiningHum(res.extractedKg > 0);
        }
        const beamStart = sState.drillBeamWorld.start;
        const beamEnd = sState.drillBeamWorld.end;
        const drillRgb = sState.activeOutcrop?.color || [0.25, 0.96, 1.0];
        drillLines = new Float32Array([
          beamStart[0], beamStart[1], beamStart[2], drillRgb[0], drillRgb[1], drillRgb[2], 0.95,
          beamEnd[0], beamEnd[1], beamEnd[2], Math.min(1, drillRgb[0] * 0.5 + 0.5), Math.min(1, drillRgb[1] * 0.5 + 0.5), Math.min(1, drillRgb[2] * 0.5 + 0.5), 0.95
        ]);
        surfMiningOverlay = { startChart: beamStart, endChart: beamEnd, colorRgb: drillRgb, timeS };
      } else {
        audio.setMiningHum(false);
      }

      if (workshopMode) {
        workshopBridge.stepPhysicsTest(dtS);
        workshopUi.updatePhysicsTelemetryLive();
      }
      const pPos = sState.probeWorldPos;
      const distSurf = clamp(cam.workshopCamDistM, 5.5, 42.0);
      const cp = Math.cos(cam.pitch);
      const sp = Math.sin(cam.pitch);
      const cy = Math.cos(cam.yaw);
      const sy = Math.sin(cam.yaw);
      const eyeX = pPos[0] + cp * sy * distSurf;
      const eyeZ = pPos[2] + cp * cy * distSurf;
      const eyeGroundH = surfaceSim.evalHeightAt(eyeX, eyeZ);
      const eyeSurf = [
        eyeX,
        Math.max(sState.groundHeightM + 1.4, eyeGroundH + 1.6, pPos[1] + sp * distSurf),
        eyeZ
      ];
      const tgtSurf = [pPos[0], pPos[1] + 0.65, pPos[2]];

      const landedBody = systemSim?.getBodyById(sm.getState().selectedBodyId) || sState.bodySpec || null;
      const skyEphemeris = computeSurfaceSkyBodies(landedBody, systemSim?.getBodies() || [], { skyDistM: 2800 });
      const {
        surfBoxes,
        surfaceMarkers,
        radarBeacons,
        groundShadow,
        sunCorona
      } = buildSurfaceSceneOverlays({
        sState,
        eyeSurf,
        distSurf,
        timeS,
        netStructures: net.getSnapshot().structures || {},
        systemId: systemSim?.getSystemSummary()?.systemId || null,
        bodyId: sm.getState().selectedBodyId,
        evalHeightAt: (x, z) => surfaceSim.evalHeightAt(x, z),
        skyEphemeris,
        formatRangeFn: formatTargetRangeM
      });

      const surfPlumeOverlay = (!workshopMode && !sState.landed && sState.throttle > 0.05)
        ? buildThrusterPlumeOverlay({
          probePosChart: pPos,
          thrustDir: sState.thrustDir,
          throttle: sState.throttle,
          nuclearPowerW: caps.nuclearPowerW,
          meterToChart: 1.0,
          nozzleOffsetM: computeAssemblyAftNozzleOffsetM(workshopBridge.getAssembly()),
          fovParity: 1.0,
          headingYaw: sState.headingYaw,
          timeS
        })
        : null;
      const mergedSurfLines = (() => {
        const aLen = drillLines ? drillLines.length : 0;
        const bLen = surfPlumeOverlay?.lineVerts ? surfPlumeOverlay.lineVerts.length : 0;
        if (aLen === 0 && bLen === 0) return null;
        const out = new Float32Array(aLen + bLen);
        if (aLen > 0) out.set(drillLines, 0);
        if (bLen > 0) out.set(surfPlumeOverlay.lineVerts, aLen);
        return out;
      })();

      const surfaceCamera = computeSurfaceWorkshopCamera(
        pPos, eyeSurf, tgtSurf, WORKSHOP_OVERLAY_FOV_Y_RAD, workshopMode ? 0 : (sState.headingYaw || 0)
      );
      workshopCamera = workshopMode ? surfaceCamera : null;
      lastRenderFrame = renderer.renderSurfaceScene({
        eye: eyeSurf,
        target: tgtSurf,
        fovYRad: WORKSHOP_OVERLAY_FOV_Y_RAD,
        timeS,
        skyEnv: sState.skyEnv,
        terrainVertBuf: sState.terrainVertBuf,
        terrainIdxBuf: sState.terrainIdxBuf,
        indexCount: sState.indexCount,
        boulderVertBuf: sState.boulderVertBuf,
        boulderVertCount: sState.boulderVertCount,
        plumeBuf: sState.plumeBuf,
        plumeCount: sState.plumeCount,
        skySunDir: skyEphemeris.skySunDir,
        skySpheres: skyEphemeris.skySpheres,
        skyRings: skyEphemeris.skyRings,
        partBoxes: surfBoxes,
        lineVerts: mergedSurfLines,
        workshopOverlay: {
          alpha: 1.0,
          camera: surfaceCamera,
          compiled: workshopBridge.getCompiled(),
          session: workshopMode ? workshopBridge.getPhysicsSession() : null,
          selectedSubIdx: workshopMode ? workshopUi.getSelectedPartIndex() : -1,
          gizmoPos: workshopMode ? selectedWorkshopGizmoPos : null,
          overlayMode: workshopMode && workshopBridge.getPhysicsSession() ? 0 : 4,
          lightTheme: false,
          lightsOut: false,
          blackbodyLights: true
        }
      });

      const surfAtmoForWind = (Number(sState.pressurePa) || 0) >= 200
        ? computeAtmosphericEntryProfile({
          pressurePa: sState.pressurePa,
          gravityMS2: sState.gravityMS2,
          tempK: sState.tempK,
          radiusM: landedBody?.radiusM || sState.bodySpec?.radiusM,
          molarMassKgMol: inferAtmosphericMolarMassKgMol(landedBody || sState.bodySpec)
        })
        : null;
      const surfaceWind = surfAtmoForWind
        ? {
          speedMS: surfAtmoForWind.windSpeedMS,
          rhoKgM3: surfAtmoForWind.rhoSurfaceKgM3,
          colorRgb: sState.skyEnv?.skyHorizonRgb || [0.95, 0.85, 0.72],
          timeS,
          yawRad: cam.yaw
        }
        : null;
      audio.setWindAmbience(
        surfAtmoForWind ? surfAtmoForWind.windSpeedMS : 0,
        surfAtmoForWind ? surfAtmoForWind.rhoSurfaceKgM3 : 0
      );
      audio.setThrustRumble(
        workshopMode ? 0 : (surfaceTransition?.mode === 'launch' ? 1.0 : (sState.landed ? 0 : clamp(0.16 + (sState.speedMS || 0) * 0.018, 0.16, 0.85))),
        { nuclear: (workshopBridge.getCapabilities().nuclearPowerW || 0) > 1e5 }
      );

      reticles.render({
        vp: lastRenderFrame.vp,
        widthCss: viewport.width,
        heightCss: viewport.height,
        dpr: viewport.dpr,
        log10SpanM: cam.log10SpanM,
        rightPanelWide: workshopMode,
        surfaceMarkers,
        probeMarker: { posChart: pPos, isSurface: true },
        groundShadow,
        surfaceRadar: {
          probeXZ: [pPos[0], pPos[2]],
          yawRad: cam.yaw,
          outcrops: sState.outcrops || [],
          beacons: radarBeacons,
          waypoint: sState.customWaypoint || null
        },
        surfaceWind,
        nebulaCoreGlow: sunCorona,
        entryVeil,
        miningBeamOverlay: surfMiningOverlay,
        thrusterPlumeOverlay: surfPlumeOverlay
      });

      hud.update(buildHudContext(false));
      requestAnimationFrame(frame);
      return;
    }

    let workshopOverlay = null;
    if (currentWeights.workshopProbe > 0.01) {
      if (workshopMode) {
        workshopBridge.stepPhysicsTest(dtS);
        workshopUi.updatePhysicsTelemetryLive();
      }
      workshopOverlay = {
        alpha: currentWeights.workshopProbe,
        camera: {
          yaw: (!workshopMode && phase === GAME_PHASES.PROBE_PLAY)
            ? (cam.yaw - (probeState.headingYaw || 0))
            : cam.yaw,
          pitch: cam.pitch,
          distance: clamp(cam.workshopCamDistM, 2.5, 450.0),
          target: [0, 0, 0],
          fovYRad: WORKSHOP_OVERLAY_FOV_Y_RAD
        },
        compiled: workshopBridge.getCompiled(),
        session: workshopMode ? workshopBridge.getPhysicsSession() : null,
        selectedSubIdx: workshopMode ? workshopUi.getSelectedPartIndex() : -1,
        gizmoPos: workshopMode ? selectedWorkshopGizmoPos : null,
        overlayMode: workshopMode && workshopBridge.getPhysicsSession() ? 0 : 4,
        lightTheme: false,
        lightsOut: false,
        blackbodyLights: true
      };
    }

    workshopCamera = workshopMode ? workshopOverlay?.camera : null;
    lastRenderFrame = renderer.renderSpaceScene({
      eye: cam.eyeChart,
      target: cam.targetChart,
      fovYRad: cam.fovYRad,
      cmbTempNorm: cmbNorm,
      timeS,
      starLightPos: [0, 0, 0],
      glowTint: phase === GAME_PHASES.BIG_BANG
        ? [1.0, 0.55, 0.22, cmbNorm * 0.45]
        : [0.32, 0.48, 0.90, 0.06],
      sphMap: activeSphMapOrNull(planetInspector),
      sphBodyInstanceIdx,
      particleClouds,
      spheres,
      partBoxes,
      rings,
      lineVerts: lineList.length >= 14 ? new Float32Array(lineList) : null,
      workshopOverlay
    });

    const nowMs = performance.now();
    activePingFlares = activePingFlares.filter((pf) => nowMs - pf.bornMs < 3500);
    const pingFlares = activePingFlares.map((pf) => {
      const proj = projectTrueScaleBodyToChart(pf.posM, 2.0, cam.focusWorldM, cam.eyeChart, cam.chartScaleM);
      return {
        posChart: proj.posChart,
        ageS: (nowMs - pf.bornMs) * 0.001,
        callsign: pf.callsign
      };
    });

    // Crisp 2D tactical reticle & optical pinpoint glint overlay
    reticles.render({
      vp: lastRenderFrame.vp,
      widthCss: viewport.width,
      heightCss: viewport.height,
      dpr: viewport.dpr,
      log10SpanM: cam.log10SpanM,
      rightPanelWide: workshopMode,
      cosmoAlpha: currentWeights.cosmo,
      galaxyHalos: lastProjectedHalos,
      galaxyAlpha: currentWeights.galaxy,
      selectedMote: selectedMoteMarker,
      hoverMote: hoverMoteMarker,
      peerMotes: peerMoteMarkers,
      bodies: lastProjectedBodies,
      selectedBodyId: sm.getState().selectedBodyId,
      probeMarker,
      childMarkers,
      peerMarkers,
      pingFlares,
      surfacePins,
      orbitApsides,
      nebulaCoreGlow,
      miningBeamOverlay,
      thrusterPlumeOverlay,
      nebulaAlpha: currentWeights.nebula
    });

    hud.update(buildHudContext(false));
    requestAnimationFrame(frame);
  }

  document.getElementById('startup')?.remove();
  device.lost.then(() => {
    if (disposed) return;
    disposed = true;
    clearAllFlightInputs();
    audio.dispose();
    net.stop();
    showWebGpuFallback('The graphics device disconnected. Reload to resume from your last local save.', 'Graphics connection lost');
  });
  requestAnimationFrame(frame);

  window.addEventListener('beforeunload', () => {
    disposed = true;
    audio.setMiningHum(false);
    audio.setThrustRumble(false);
    audio.setWindAmbience(0, 0);
    audio.dispose();
    net.stop();
    cosmologySim.dispose();
    galaxySim?.dispose();
    nebularSim?.dispose();
    disposeResidualNebula();
    disposeSurfaceSim();
    systemSim?.dispose();
    planetInspector.dispose();
    workshopBridge.stopLivePhysicsTest();
    reticles.dispose();
    renderer.dispose();
  });
}

function activeSphMapOrNull(planetInspector) {
  try {
    return planetInspector.getActiveSphMap();
  } catch {
    return null;
  }
}

boot().catch(error => {
  console.error(error);
  showWebGpuFallback(error.message, 'The game could not start');
});
