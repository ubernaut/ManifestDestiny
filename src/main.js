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
  MPC_M,
  assignNonOverlappingDistantShells,
  computeScaleBlendWeights,
  createContinuousCameraController,
  estimateProjectedRadiusPx,
  idealBodyFramingLog10Span,
  projectTrueScaleBodyToChart,
  wrapPeriodicMpc
} from './core/continuousCamera.js';
import { createElementalInventory } from './sim/resourceEconomy.js';
import { computeAssemblyBottomClearanceM, createStarterVnProbeAssembly } from './workshop/vnProbeBlueprints.js';
import { createWorkshopCoreBridge } from './workshop/workshopCoreBridge.js';
import { createWorkshopUiController } from './workshop/workshopUiController.js';
import { createCosmologySim } from './sim/cosmologySim.js';
import { createGalaxySim } from './sim/galaxySim.js';
import { createNebularGenesisSim } from './sim/nebularGenesisSim.js';
import { createSolarSystemSim } from './sim/solarSystemSim.js';
import { createPlanetInspectionManager } from './sim/planetInspectionSim.js';
import { isCryoWorldEffective, latLonDegToUnitNormal } from './sim/planetaryGeologyEngine.js';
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
import { createPeerComputeUniverse } from './net/peerComputeUniverse.js';
import { createUnified40OomRenderer } from './render/unified40OomRenderer.js';
import {
  mat4LookAt,
  mat4Mul,
  mat4Perspective,
  pickNearestCandidate,
  pickWorkshopPartRay,
  projectWorldToNdc,
  rayFromCameraScreen
} from './render/picking.js';
import { computeSecondaryStarLight } from './core/multiStarLighting.js';
import { createHudController, formatBodyOrbitLabel, formatStarSpectralCode } from './ui/hudController.js';
import { createReticleOverlay } from './ui/reticleOverlay.js';
import { createAudioSynth } from './ui/audioSynth.js';
import { clearGameState, loadGameState, saveGameState, serializeSaveState } from './core/saveStore.js';
import { evaluateMissionProgress } from './core/missionTracker.js';
import { computeColonyProgression } from './core/colonyProgression.js';
import {
  buildGalaxyColonyArcPoints,
  buildKeplerianOrbitPointsM,
  buildTransferArcPoints,
  formatTargetRangeM
} from './core/orbitalTrajectories.js';
import {
  buildProbeTelemetryBundle,
  computeAtmosphericEntryProfile,
  computeCircularizeVelocityMS,
  computeLocalStellarFluxWM2,
  computeSolarRadiationPressureAccel,
  formatDurationS,
  inferAtmosphericMolarMassKgMol
} from './core/orbitalTelemetry.js';
import { GPU_PICK_LAYOUT } from '@ulg/src/runtime/gpuMath/gpuEntityPickerWebGpu.js';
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

function starVisualColor(tempK) {
  const t = clamp((Number(tempK) || 5778) / 10000, 0.25, 1.5);
  if (t < 0.4) return [1.0, 0.56, 0.30];
  if (t < 0.65) return [1.0, 0.88, 0.64];
  if (t < 0.95) return [0.95, 0.96, 1.0];
  return [0.66, 0.82, 1.0];
}

function buildProbeStandOffPosM(body) {
  const bp = bodyPositionM(body);
  const standOff = Math.max(body.radiusM * 2.5, 2.0e7);
  // Position probe perpendicular to the star->body vector for dramatic side-lit planet backdrop
  const rLen = Math.hypot(bp[0], bp[2]);
  if (rLen > 1e5) {
    const perpX = -bp[2] / rLen;
    const perpZ = bp[0] / rLen;
    return [bp[0] + perpX * standOff, bp[1] + standOff * 0.08, bp[2] + perpZ * standOff];
  }
  return [bp[0] + standOff, bp[1], bp[2]];
}

async function boot() {
  const canvas = document.getElementById('md-canvas');
  const reticleCanvas = document.getElementById('md-reticle-canvas');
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
  const freshStart = urlParams.get('fresh') === '1';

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
  const net = createPeerComputeUniverse({ roomId: customRoom, enableNodeKernel: true, enableBroadcastChannel: true });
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
  let selectedLandingSiteId = null;
  let sphXrayMode = false;
  let workshopReturnPhase = GAME_PHASES.PROBE_PLAY;
  let activeGalaxy = null;
  let cosmoFocusMpc = [0, 0, 0];
  let galaxyFocusPos = [0, 0, 0];
  let probeState = createProbeState();
  let lastRenderFrame = null;
  let hudRef = null;
  let lastPresencePushMs = 0;
  let lastDepletionPushMs = 0;
  let lastAutoSaveMs = 0;
  let lastHoverPickMs = 0;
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
  let planetFocusMode = false;
  let followProbeCamera = true;
  let selectedWorkshopGizmoPos = null;
  let autoReturnPending = false;
  let currentWeights = computeScaleBlendWeights(24.6);
  const missionFlags = {
    reached16Gyr: false,
    hasPickedStar: false,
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
      hasSystem: Boolean(systemSim),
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
    if (customRoom) return { ok: false, reason: 'custom-room' };
    return saveGameState({
      inventorySnap: inventory.snapshot(),
      assembly: workshopBridge.getAssembly(),
      activeGalaxyId: activeGalaxy?.id || savedState?.activeGalaxyId || null,
      activeSystemId: sm.getState().selectedSystemId || savedState?.activeSystemId || null,
      selectedBodyId: sm.getState().selectedBodyId || null,
      childProbes: childFleet.listProbes(),
      coreAssays: discoveredAssays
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

  const workshopUi = createWorkshopUiController({
    bridge: workshopBridge,
    inventory,
    getLocalFluxWM2: () => getCurrentLocalSolarFluxWM2(),
    getSystemBodies: () => (systemSim ? systemSim.getBodies() : []),
    onTrackMiningTarget: (rec) => {
      if (!rec?.bodyId || !systemSim) return;
      workshopBridge.stopLivePhysicsTest();
      selectedWorkshopGizmoPos = null;
      sm.updateSelection({ selectedBodyId: rec.bodyId });
      probeState.targetBodyId = rec.bodyId;
      probeState.freeOrbit = false;
      triggerBodyInspection(rec.bodyId);
      if (workshopReturnPhase !== GAME_PHASES.PLANET_SURFACE) {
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
    if (!body.isStar) missionFlags.hasInspectedBody = true;
    const sysSum = systemSim.getSystemSummary() || {};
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
      spectral: formatStarSpectralCode(starSys),
      posGal: [...starSys.posGal]
    };
    sm.updateSelection({ selectedSystemId: starSys.id });
    if (announce) {
      audio.playMoteSelectPing();
      hudRef?.showToast(`Selected GPU mote #${starSys.bodyIndex}: ${starSys.systemName} (${formatStarSpectralCode(starSys)})`, 'info', 2600);
    }
    hudRef?.update(buildHudContext(true));
  }

  function enterGalaxySelect(preferredGalaxyId = null) {
    missionFlags.reached16Gyr = true;
    disposeResidualNebula();
    disposeSurfaceSim();
    if (nebularSim) { nebularSim.dispose(); nebularSim = null; }
    if (systemSim) { systemSim.dispose(); systemSim = null; }
    planetInspector.clear();
    audio.setMiningHum(false);
    planetFocusMode = false;
    autoReturnPending = false;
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
        spectral: formatStarSpectralCode(initialStar),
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
      `16.0 Gyr — ${activeGalaxy.name} (${otherCnt} other player${otherCnt === 1 ? '' : 's'}) · Click any star mote`,
      'success'
    );
    hudRef?.update(buildHudContext(true));
  }

  function startNebularGenesis(starId) {
    if (!galaxySim) return;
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
      spectral: formatStarSpectralCode(star),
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

    // Keep finished nebula alive briefly for smooth dust photoevaporation crossfade into N-body orbits!
    disposeResidualNebula();
    residualNebulaSim = nebularSim;
    residualNebulaFade = 1.0;
    nebularSim = null;

    const defaultBody = systemSim.getBodies().find((b) => !b.isStar) || systemSim.getBodies()[0];
    planetFocusMode = false;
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
    const body = systemSim.getBodyById(bodyId || sm.getState().selectedBodyId) || systemSim.getBodies().find((b) => !b.isStar && (Number(b.radiusM) || 0) < 1.6e7);
    if (!body) return false;
    if (body.isStar || (Number(body.radiusM) || 0) >= 1.6e7) {
      hudRef?.showToast('Gas/ice giant has no solid crust — choose a rocky planet, moon, or asteroid!', 'error', 4200);
      return false;
    }
    hudRef?.showToast(`Preparing SPH landing patch for ${body.name}...`, 'info', 2500);
    const sysSum = systemSim.getSystemSummary() || {};
    await planetInspector.inspectBody(body, {
      systemId: sysSum.systemId || '',
      nebulaEnv: {
        metallicitySolar: Math.pow(10, Number(sysSum.metallicityFeH) || 0),
        cToO: Number(sysSum.cToO ?? 0.55)
      },
      systemAgeGyr: 4.5
    });
    const insp = planetInspector.getState();
    const sites = insp.geology?.landingSites || [];
    const chosenSite = sites.find((s) => s.id === (siteId || selectedLandingSiteId)) || sites[0] || null;
    if (chosenSite) selectedLandingSiteId = chosenSite.id;
    const sphPatch = await planetInspector.extractLandingPatch(chosenSite);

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
    if (sm.getState().phase !== GAME_PHASES.PLANET_SURFACE) {
      sm.transition(GAME_PHASES.PLANET_SURFACE, { selectedBodyId: body.id });
    }
    net.claimSystem(sysSum.systemId, activeGalaxy?.id);
    audio.playWarpWhoosh();
    continuousCam.flyTo({ log10SpanM: 1.15, yaw: 0.22, pitch: 0.08, durationS: 0.9 });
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
        disposeSurfaceSim();
        probeState.freeOrbit = false;
        audio.setMiningHum(false);
        audio.playWarpWhoosh();
        sm.transition(GAME_PHASES.PROBE_PLAY);
        continuousCam.flyTo({ log10SpanM: 1.15, pitch: 0.16, durationS: 0.85 });
        hudRef?.showToast('Launched to orbit above surface!', 'success', 2600);
        hudRef?.update(buildHudContext(true));
      }
    };
  }

  function openWorkshopSmooth() {
    const curPhase = sm.getState().phase;
    workshopReturnPhase = curPhase === GAME_PHASES.PLANET_SURFACE ? GAME_PHASES.PLANET_SURFACE : GAME_PHASES.PROBE_PLAY;
    probeState.miningActive = false;
    if (surfaceSim) surfaceSim.setDrillActive(false);
    audio.setMiningHum(false);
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
    if (autoReturnPending) return;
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

  const hud = createHudController({
    rootEl: hudRoot,
    workshopMountEl: workshopUi.el,
    callbacks: {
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
        if (s) selectStarMote(s, { announce: false });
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
      onTouchThrust: (vec, boost) => {
        touchThrustVec = Array.isArray(vec) ? [Number(vec[0]) || 0, Number(vec[1]) || 0, Number(vec[2]) || 0] : [0, 0, 0];
        touchBoost = Boolean(boost);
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
      onToggleProbeCamera: () => {
        followProbeCamera = !followProbeCamera;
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
      onDeploySurfaceBeacon: () => {
        if (!surfaceSim) return;
        const body = systemSim?.getBodyById(sm.getState().selectedBodyId);
        const label = `${body?.name || 'World'} Outpost`;
        const b = surfaceSim.deploySurfaceBeacon(label);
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
          hudRef?.showToast(`Autopilot cruising to ${oc.name} (2.5× bonus)`, 'info', 2800);
          hudRef?.update(buildHudContext(true));
        }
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
      onForceMeshSync: () => {
        net.requestSync();
        hudRef?.showToast('PeerCompute mesh sync requested', 'info', 2200);
      },
      onResetSave: () => {
        clearGameState();
        const u = new URL(window.location.href);
        u.searchParams.set('fresh', '1');
        window.location.href = u.toString();
      },
      onScaleJump: (stopId) => {
        const curPhase = sm.getState().phase;
        if (stopId === 'probe' && (curPhase === GAME_PHASES.PROBE_PLAY || curPhase === GAME_PHASES.WORKSHOP_BUILD)) {
          followProbeCamera = true;
          continuousCam.flyTo({ log10SpanM: 1.05, durationS: 1.1 });
        } else if (stopId === 'planet' && systemSim) {
          const sel = systemSim.getBodyById(sm.getState().selectedBodyId) || systemSim.getBodies().find((b) => !b.isStar);
          if (sel) {
            if (curPhase === GAME_PHASES.WORKSHOP_BUILD) {
              workshopBridge.stopLivePhysicsTest();
              sm.transition(GAME_PHASES.PROBE_PLAY);
            }
            followProbeCamera = false;
            focusBodySmooth(sel);
            continuousCam.setTrackedFocusWorldM(bodyPositionM(sel));
          }
        } else if (stopId === 'system' && systemSim) {
          if (curPhase === GAME_PHASES.WORKSHOP_BUILD) {
            workshopBridge.stopLivePhysicsTest();
            sm.transition(GAME_PHASES.PROBE_PLAY);
          }
          followProbeCamera = false;
          returnToSystemOverview();
        } else if (stopId === 'galaxy') {
          if (curPhase === GAME_PHASES.SYSTEM_PREVIEW || curPhase === GAME_PHASES.PROBE_PLAY || curPhase === GAME_PHASES.WORKSHOP_BUILD || curPhase === GAME_PHASES.NEBULAR_GENESIS) {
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
    const colony = computeColonyProgression({
      probePowerW: tel.capabilities.powerW,
      childProbeCount: childFleet.listProbes().length,
      structureCount: Object.keys(netSnapNow.structures || {}).length,
      claimedSystemCount: Object.keys(netSnapNow.claims || {}).length,
      activePeerCount: netSnapNow.activePeerCount,
      harvestedKg: Math.max(missionFlags.peakHarvestedKg, inventory.totalMassKg()),
      assayCount: Math.max(discoveredAssays.length, Object.keys(netSnapNow.assays || {}).length)
    });
    return {
      phase: state.phase,
      scaleChart: scaleBridge.getChart(),
      cosmicAgeGyr: cosmoState.reached16Gyr ? TARGET_UNIVERSE_AGE_GYR : cosmoState.ageGyr,
      cmbTempK: cosmoState.reached16Gyr ? COSMIC_STATE_AT_16_GYR.cmbTempK : cosmoState.cmbTempK,
      netSnap: netSnapNow,
      selfPeerId: net.peerId,
      fleetSummary: childFleet.getFleetSummary(sysId),
      colony,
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
      probeThermal: tel.probeThermal,
      propulsionBudget: tel.propulsionBudget,
      hohmannTransfer: tel.hohmannTransfer,
      surfaceAtmoProfile: tel.surfaceAtmoProfile,
      solarRadiationAccel: tel.solarRadiationAccel,
      inventorySnap: inventory.snapshot(),
      targetRangeLabel,
      orbitalTelemetry: tel.orbitalTelemetry,
      mission: computeMissionState(),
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
    } else if (e.code === 'KeyH' && curPhase === GAME_PHASES.PLANET_SURFACE && surfaceSim) {
      const s = surfaceSim.getSurfaceRenderState();
      surfaceSim.setDrillActive(!(s.drillRequested || s.drillActive));
      hud.update(buildHudContext(true));
    } else if (e.code === 'KeyL' && curPhase === GAME_PHASES.PLANET_SURFACE && surfaceSim) {
      surfaceSim.toggleTouchdown();
      hud.update(buildHudContext(true));
    } else if (e.code === 'KeyB' && (curPhase === GAME_PHASES.PROBE_PLAY || curPhase === GAME_PHASES.PLANET_SURFACE)) {
      openWorkshopSmooth();
    } else if (e.code === 'KeyB' && curPhase === GAME_PHASES.WORKSHOP_BUILD) {
      workshopBridge.stopLivePhysicsTest();
      selectedWorkshopGizmoPos = null;
      const destPhase = (workshopReturnPhase === GAME_PHASES.PLANET_SURFACE && surfaceSim)
        ? GAME_PHASES.PLANET_SURFACE
        : GAME_PHASES.PROBE_PLAY;
      sm.transition(destPhase);
      continuousCam.flyTo({ log10SpanM: destPhase === GAME_PHASES.PLANET_SURFACE ? 1.08 : 1.15, durationS: 0.9 });
      hud.update(buildHudContext(true));
    } else if (e.code === 'KeyF' && curPhase === GAME_PHASES.SYSTEM_PREVIEW) {
      if (planetFocusMode) returnToSystemOverview();
      else {
        const sel = systemSim?.getBodyById(sm.getState().selectedBodyId);
        if (sel) focusBodySmooth(sel);
      }
      hud.update(buildHudContext(true));
    } else if (e.code === 'KeyF' && curPhase === GAME_PHASES.PROBE_PLAY) {
      followProbeCamera = !followProbeCamera;
      continuousCam.flyTo({
        log10SpanM: followProbeCamera ? 1.15 : 12.6,
        focusWorldM: followProbeCamera ? undefined : [0, 0, 0],
        durationS: 1.2
      });
      hud.update(buildHudContext(true));
    } else if (e.code === 'KeyG' && (curPhase === GAME_PHASES.SYSTEM_PREVIEW || curPhase === GAME_PHASES.PROBE_PLAY)) {
      backOutToGalaxySmooth();
    } else if (e.key === '?' || (e.code === 'Slash' && e.shiftKey)) {
      hud.toggleHelpModal();
    } else if (e.code === 'Escape') {
      hud.setHelpVisible(false);
    }
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));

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
    if (!hit) return null;
    const starSys = galaxySim.resolveStarSystemForMote(
      hit.index,
      [hit.vec0[0], hit.vec0[1], hit.vec0[2]],
      hit.vec1[3]
    );
    return { hit, starSys };
  }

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
    if (dragging) {
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      if (Math.hypot(dx, dy) > 2) dragMoved = true;
      if (continuousCam.getSnapshot().centerBlend > 0.5) {
        continuousCam.orbit(dx * 0.007, -dy * 0.006);
      } else {
        continuousCam.orbit(-dx * 0.007, dy * 0.006);
      }
      return;
    }
    const phase = sm.getState().phase;
    if (phase === GAME_PHASES.GALAXY_SELECT && galaxySim && performance.now() - lastHoverPickMs > 120) {
      lastHoverPickMs = performance.now();
      pickGalaxyMoteAtClientPos(e.clientX, e.clientY, { isHover: true })
        .then((res) => {
          hoverMote = res ? {
            index: res.starSys.bodyIndex,
            posGal: [...res.starSys.posGal],
            spectral: formatStarSpectralCode(res.starSys)
          } : null;
        })
        .catch(() => {});
    }
  });
  window.addEventListener('pointerup', (e) => {
    if (dragging && !dragMoved && lastRenderFrame) {
      handleCanvasClick(e.clientX, e.clientY);
    }
    dragging = false;
  });
  canvas.addEventListener('dblclick', async (e) => {
    if (sm.getState().phase !== GAME_PHASES.GALAXY_SELECT || !galaxySim) return;
    const res = await pickGalaxyMoteAtClientPos(e.clientX, e.clientY, { isHover: false });
    if (res?.starSys) {
      startNebularGenesis(res.starSys.id);
    }
  });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const phase = sm.getState().phase;
    if (phase === GAME_PHASES.GALAXY_SELECT) {
      continuousCam.applyWheelDelta(e.deltaY, { minLog10: 17.5, maxLog10: 25.4 });
    } else if (phase === GAME_PHASES.WORKSHOP_BUILD) {
      continuousCam.applyWheelDelta(e.deltaY, { minLog10: 0.45, maxLog10: 2.2 });
    } else {
      continuousCam.applyWheelDelta(e.deltaY, { minLog10: 0.65, maxLog10: 17.2 });
    }
  }, { passive: false });

  function computeWorkshopCameraMatrices(camNow, aspect) {
    const dist = clamp(camNow.workshopCamDistM, 2.5, 450.0);
    const cy = Math.cos(camNow.yaw);
    const sy = Math.sin(camNow.yaw);
    const cp = Math.cos(camNow.pitch);
    const sp = Math.sin(camNow.pitch);
    const target = [0, 0, 0];
    const eye = [dist * cp * sy, dist * sp, dist * cp * cy];
    const proj = mat4Perspective(camNow.fovYRad, aspect, 0.05, 500.0);
    const view = mat4LookAt(eye, target, [0, 1, 0]);
    const vp = mat4Mul(proj, view);
    return { eye, target, vp };
  }

  async function handleCanvasClick(clientX, clientY) {
    if (!lastRenderFrame) return;
    const phase = sm.getState().phase;
    if (phase === GAME_PHASES.WORKSHOP_BUILD) {
      const rect = canvas.getBoundingClientRect();
      const dpr = canvas.width / Math.max(1, rect.width);
      const sx = (clientX - rect.left) * dpr;
      const sy = (clientY - rect.top) * dpr;
      const ndcX = (sx / canvas.width) * 2 - 1;
      const ndcY = 1 - (sy / canvas.height) * 2;
      const camNow = continuousCam.getSnapshot();
      const aspect = canvas.width / Math.max(1, canvas.height);
      const { eye, target, vp } = computeWorkshopCameraMatrices(camNow, aspect);
      const ray = rayFromCameraScreen(eye, target, [0, 1, 0], camNow.fovYRad, aspect, ndcX, ndcY);
      const hit = pickWorkshopPartRay(workshopBridge.getAssembly().parts, ray, vp, canvas.width, canvas.height, sx, sy, {
        screenPickRadiusPx: 28 * dpr
      });
      if (hit) {
        workshopUi.selectPart(hit.index);
        audio.playMoteSelectPing();
      }
      return;
    }
    if (phase === GAME_PHASES.PLANET_SURFACE && surfaceSim) {
      const rect = canvas.getBoundingClientRect();
      const dpr = canvas.width / Math.max(1, rect.width);
      const sx = (clientX - rect.left) * dpr;
      const sy = (clientY - rect.top) * dpr;
      const ndcX = (sx / canvas.width) * 2 - 1;
      const ndcY = 1 - (sy / canvas.height) * 2;
      const camNow = continuousCam.getSnapshot();
      const aspect = canvas.width / Math.max(1, canvas.height);
      const ray = rayFromCameraScreen(lastRenderFrame.eye, lastRenderFrame.target, [0, 1, 0], camNow.fovYRad, aspect, ndcX, ndcY);
      const sNow = surfaceSim.getSurfaceRenderState();
      const ocCands = (sNow.outcrops || []).map((oc) => ({ id: oc.id, pos: [oc.x, oc.y + 1.0, oc.z], radius: 1.6 }));
      const ocHit = pickNearestCandidate(ocCands, ray, lastRenderFrame.vp, canvas.width, canvas.height, sx, sy, { screenPickRadiusPx: 30 * dpr });
      if (ocHit) {
        const picked = surfaceSim.setTargetOutcrop(ocHit.id);
        if (picked) {
          audio.playMoteSelectPing();
          hud.showToast(`Autopilot cruising to ${picked.name} (2.5× bonus)`, 'info', 2600);
          hud.update(buildHudContext(true));
        }
        return;
      }
      const gHit = raycastTerrainHeight(lastRenderFrame.eye, ray.dir, surfaceSim.evalHeightAt);
      if (gHit) {
        surfaceSim.setTargetWaypoint(gHit.x, gHit.z, 'Nav Waypoint');
        audio.playMoteSelectPing();
        hud.showToast(`Waypoint set (${Math.round(gHit.x)}m, ${Math.round(gHit.z)}m)`, 'info', 2200);
        hud.update(buildHudContext(true));
      }
      return;
    }
    if (phase === GAME_PHASES.GALAXY_SELECT && galaxySim) {
      const camNow = continuousCam.getSnapshot();
      // At Cosmic Web scale (>= 10^22 m), click golden/emerald galaxy halos directly!
      if (camNow.log10SpanM >= 22.0 && lastProjectedHalos.length > 0) {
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
          camNow.fovYRad,
          canvas.width / Math.max(1, canvas.height),
          ndcX,
          ndcY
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
      const rect = canvas.getBoundingClientRect();
      const dpr = canvas.width / Math.max(1, rect.width);
      const sx = (clientX - rect.left) * dpr;
      const sy = (clientY - rect.top) * dpr;
      const ndcX = (sx / canvas.width) * 2 - 1;
      const ndcY = 1 - (sy / canvas.height) * 2;
      const camNow = continuousCam.getSnapshot();
      const ray = rayFromCameraScreen(
        lastRenderFrame.eye,
        lastRenderFrame.target,
        [0, 1, 0],
        camNow.fovYRad,
        canvas.width / Math.max(1, canvas.height),
        ndcX,
        ndcY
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
      return {
        sm: sm.getState(),
        cosmology: cosmologySim.getState(),
        nebula: nebularSim?.getState() || null,
        system: systemSim?.getSystemSummary() || null,
        activeGalaxy: activeGalaxy?.id || null,
        coolingProgress: systemSim?.getCoolingProgress() ?? 0,
        inspection: planetInspector.getState(),
        probe: {
          ...probeState,
          posM: [...probeState.posM],
          velMS: [...probeState.velMS],
          autopilotApproach: Boolean(probeState.autopilotApproach),
          transferProgress: probeState.transferPlan
            ? clamp(probeState.transferPlan.elapsedS / Math.max(0.1, probeState.transferPlan.durationS), 0, 1)
            : 0
        },
        orbitalTelemetry: tel.orbitalTelemetry,
        inventory: inventory.snapshot(),
        workshopParts: workshopBridge.getAssembly().parts.length,
        workshopPhysicsPlaying: workshopBridge.isPhysicsPlaying(),
        workshopPhysicsTelemetry: workshopBridge.getPhysicsTelemetry(),
        capabilities: tel.capabilities,
        localSolarFluxWM2: tel.localSolarFluxWM2,
        probeThermal: tel.probeThermal,
        propulsionBudget: tel.propulsionBudget,
        hohmannTransfer: tel.hohmannTransfer,
        surfaceAtmoProfile: tel.surfaceAtmoProfile,
        solarRadiationAccel: tel.solarRadiationAccel,
        bodiesSummary: (systemSim?.getBodies() || []).map((b) => ({
          id: b.id,
          name: b.name || b.id,
          planetClass: b.planetClass || b.kind || '',
          isStar: Boolean(b.isStar),
          radiusKm: Math.round(Number(b.radiusKm) || (Number(b.radiusM) || 0) / 1000),
          surfacePressurePa: Math.round(Number(b.surfacePressurePa) || 0),
          tempK: Math.round(Number(b.tempK) || 0)
        })),
        net: net.getSnapshot(),
        colony: computeColonyProgression({
          probePowerW: tel.capabilities.powerW,
          childProbeCount: childFleet.listProbes().length,
          structureCount: Object.keys(net.getSnapshot().structures || {}).length,
          claimedSystemCount: Object.keys(net.getSnapshot().claims || {}).length,
          activePeerCount: net.getSnapshot().activePeerCount,
          harvestedKg: Math.max(missionFlags.peakHarvestedKg, inventory.totalMassKg()),
          assayCount: Math.max(discoveredAssays.length, Object.keys(net.getSnapshot().assays || {}).length)
        }),
        discoveredAssays: [...discoveredAssays],
        mission: computeMissionState()
      };
    },
    getCameraState: () => {
      const s = continuousCam.getSnapshot();
      return {
        log10SpanM: s.log10SpanM,
        spanM: s.spanM,
        chartScaleM: s.chartScaleM,
        focusWorldM: [...s.focusWorldM],
        centerBlend: s.centerBlend,
        isFlying: s.isFlying,
        weights: currentWeights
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
        x: (ndc[0] * 0.5 + 0.5) * window.innerWidth,
        y: (-ndc[1] * 0.5 + 0.5) * window.innerHeight,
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
        x: (ndc[0] * 0.5 + 0.5) * window.innerWidth,
        y: (-ndc[1] * 0.5 + 0.5) * window.innerHeight,
        projectedRadiusPx: pb.projectedRadiusPx
      };
    },
    getWorkshopPartScreenPos: (partIndex = 0) => {
      const parts = workshopBridge.getAssembly().parts;
      const part = parts[partIndex];
      if (!part) return null;
      const camNow = continuousCam.getSnapshot();
      const aspect = canvas.width / Math.max(1, canvas.height);
      const { vp } = computeWorkshopCameraMatrices(camNow, aspect);
      const ndc = projectWorldToNdc(vp, part.pos || [0, 0, 0]);
      if (!ndc || ndc[2] < 0 || ndc[2] > 1) return null;
      return {
        index: partIndex,
        id: part.id,
        x: (ndc[0] * 0.5 + 0.5) * window.innerWidth,
        y: (-ndc[1] * 0.5 + 0.5) * window.innerHeight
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
        x: (ndc[0] * 0.5 + 0.5) * window.innerWidth,
        y: (-ndc[1] * 0.5 + 0.5) * window.innerHeight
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
      continuousCam.flyTo({ yaw: awayYaw, pitch: 0.14, durationS: 0.45 });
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
    const dtS = Math.min(0.05, Math.max(0.001, (now - lastTime) * 0.001));
    lastTime = now;
    const timeS = now * 0.001;
    const phase = sm.getState().phase;

    // Gentle orbital camera drift when idle (stops once spiral galaxy settles or hovering a mote!)
    const galSettled = Boolean(galaxySim?.getSettleState()?.settled);
    if (!dragging && !continuousCam.getSnapshot().isFlying && (phase === GAME_PHASES.BIG_BANG || (phase === GAME_PHASES.GALAXY_SELECT && !galSettled && !hoverMote) || phase === GAME_PHASES.NEBULAR_GENESIS || (phase === GAME_PHASES.SYSTEM_PREVIEW && !planetFocusMode))) {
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
    if (!continuousCam.getSnapshot().isFlying && (phase === GAME_PHASES.SYSTEM_PREVIEW || phase === GAME_PHASES.PROBE_PLAY) && cam.log10SpanM > 16.55) {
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
    let nebulaCoreGlow = null;
    const childMarkers = [];
    const peerMarkers = [];
    const surfacePins = [];
    const orbitApsides = [];

    // 1. L0 Cosmic Web (true Mpc scale!)
    lastProjectedHalos = [];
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
        const popCounts = net.getSnapshot().countsByGalaxy || {};
        for (const g of cosmologySim.getGalaxies()) {
          if (!g.isSpiral && activeGalaxy?.id !== g.id) continue;
          const dx = wrapPeriodicMpc((g.posMpc?.[0] || 0) - cosmoFocusMpc[0], boxL);
          const dy = wrapPeriodicMpc((g.posMpc?.[1] || 0) - cosmoFocusMpc[1], boxL);
          const dz = wrapPeriodicMpc((g.posMpc?.[2] || 0) - cosmoFocusMpc[2], boxL);
          if (activeGalaxy?.id !== g.id && Math.hypot(dx, dy, dz) > boxL * 0.5) continue;
          lastProjectedHalos.push({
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
      const netSnapGal = net.getSnapshot();
      const countsBySys = netSnapGal.countsBySystem || {};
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
        const claimedInGal = Object.values(netSnapGal.claims || {})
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
            lineList.push(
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

    // 3. L2 Nebular Coalescence (continuous linearAuBlend -> exact true AU!)
    const auToChart = AU_M / cam.chartScaleM;
    if (activeNeb && currentWeights.nebula > 0.01) {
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
            color: starVisualColor(nebularSim.getStarSystem()?.stars?.[0]?.effectiveTempK)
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
        const starRadWorld = Math.max(0.015, (696340 * 1000) / cam.chartScaleM);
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
        const snowR = (nState.snowLineAu * auToChart);
        if (snowR > 0.08 && snowR < 220.0) {
          lineList.push(...buildTrueScaleOrbitRingVerts(
            snowR,
            [0.35, 0.92, 1.0, 0.45 * currentWeights.nebula],
            96,
            [-focusChartOff[0], -focusChartOff[1], -focusChartOff[2]]
          ));
        }
      }
    }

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

      const projectedById = new Map();
      const starCenterChart = [
        (starPosM[0] - cam.focusWorldM[0]) / cam.chartScaleM,
        (starPosM[1] - cam.focusWorldM[1]) / cam.chartScaleM,
        (starPosM[2] - cam.focusWorldM[2]) / cam.chartScaleM
      ];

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
        const projectedRadiusPx = estimateProjectedRadiusPx(proj.radiusChart, distFromEye, window.innerHeight, cam.fovYRad);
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

      // Guarantee strictly ordered, non-overlapping distant shells (fixes moon/gas-giant clipping at 4 m scale!)
      assignNonOverlappingDistantShells(bodyRecords, cam.eyeChart, { shellStart: 120.0, maxShellDist: 780.0 });

      for (let idx = 0; idx < bodyRecords.length; idx += 1) {
        const { b, i, bPosM, proj, projectedRadiusPx } = bodyRecords[idx];
        const entry = {
          id: b.id,
          name: b.name || b.id,
          label: `${b.name || b.id} · ${formatBodyOrbitLabel(b)}`,
          isStar: Boolean(b.isStar),
          isMinorBody: Boolean(b.isMinorBody),
          color: b.isStar ? starVisualColor(b.effectiveTempK) : (b.color0 || [0.76, 0.72, 0.68]),
          posChart: proj.posChart,
          radiusChart: proj.radiusChart,
          projectedRadiusPx
        };
        lastProjectedBodies.push(entry);
        projectedById.set(b.id, proj);

        // True-scale orbital ellipse ring around host star when visible in chart
        if (!b.isStar && !b.isMinorBody && b.aAu > 0) {
          const orbitR = b.aAu * auToChart;
          if (orbitR > 0.15 && orbitR < 260.0) {
            const isSel = b.id === selId;
            lineList.push(...buildTrueScaleOrbitRingVerts(
              orbitR,
              isSel ? [0.38, 0.90, 1.0, 0.62] : [0.32, 0.48, 0.78, 0.28],
              128,
              starCenterChart
            ));
          }
        }

        const hasOcean = String(b.planetClass || '').includes('earth') || String(b.planetClass || '').includes('ocean') || Boolean(activeSphMap && activeSphMap.bodyId === b.id && activeSphMap.hasOcean);
        const isSphBody = Boolean(activeSphMap && activeSphMap.bodyId === b.id);
        const inspNow = planetInspector.getState();
        // Live 3D 5-species SPH planetary genesis X-ray parcel cloud!
        if (sphXrayMode && phase === GAME_PHASES.SYSTEM_PREVIEW && inspNow.bodyId === b.id) {
          if (inspNow.replaying) {
            planetInspector.stepGenesisReplay({ onFinished: () => hudRef?.update(buildHudContext(true)) });
          }
          const parcels = planetInspector.getActiveSphParcels();
          if (parcels && parcels.buffer && parcels.count > 0) {
            particleClouds.push({
              buffer: parcels.buffer,
              count: parcels.count,
              mode: 5,
              worldScale: proj.radiusChart * 1.06,
              pointSize: clamp(proj.radiusChart * 0.048, 0.03, 0.24),
              alphaGain: 0.92,
              offsetHi: proj.posChart
            });
          }
        }
        // Only send sphere to GPU if physically resolvable (angular size > ~0.3 px) so tiny sub-pixel bodies
        // render cleanly via crisp optical glints on the reticle overlay without raster aliasing!
        if ((projectedRadiusPx >= 0.35 || b.isStar) && !(sphXrayMode && phase === GAME_PHASES.SYSTEM_PREVIEW && inspNow.bodyId === b.id)) {
          if (isSphBody) {
            sphBodyInstanceIdx = spheres.length;
          }
          const secLight = b.isStar
            ? { lightDir2: [0, 0, 0], intensity: 0, color: [0, 0, 0] }
            : computeSecondaryStarLight(bPosM, starBodies, starVisualColor);
          spheres.push({
            pos: proj.posChart,
            radius: Math.max(0.002, proj.radiusChart),
            color0: b.color0 || [0.7, 0.65, 0.6],
            color1: b.color1 || [0.25, 0.24, 0.28],
            kind: b.isStar ? 0 : ((b.isMinorBody || b.isCluster) ? 3 : ((String(b.planetClass || '').includes('gas') || String(b.planetClass || '').includes('giant')) ? 2 : 1)),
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
        // Orbital globe front-hemisphere Volcano & Landing-Site Pins when focused!
        if (phase === GAME_PHASES.SYSTEM_PREVIEW && planetFocusMode && b.id === selId && projectedRadiusPx > 32) {
          const geoNow = planetInspector.getState().geology;
          if (geoNow && planetInspector.getState().bodyId === b.id) {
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

      if (phase === GAME_PHASES.PROBE_PLAY || phase === GAME_PHASES.WORKSHOP_BUILD) {
        const caps = workshopBridge.getCapabilities(getCurrentLocalSolarFluxWM2());
        const sysIdNow = systemSim.getSystemSummary().systemId;
        const depletions = net.getDepletionsMap();

        if (phase === GAME_PHASES.PROBE_PLAY) {
          let tx = touchThrustVec[0], ty = touchThrustVec[1], tz = touchThrustVec[2];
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
          const braking = keys.has('ControlLeft') || Boolean(gp?.brake > 0.3);
          if (tx !== 0 || ty !== 0 || tz !== 0) {
            if (probeState.autopilotApproach) {
              clampProbeSpeedRelativeToBody(probeState, systemSim.getBodyById(probeState.targetBodyId || selId));
            }
            probeState.autopilotApproach = false;
            probeState.transferPlan = null;
            probeState.freeOrbit = false;
          } else if (braking) {
            if (probeState.autopilotApproach) {
              clampProbeSpeedRelativeToBody(probeState, systemSim.getBodyById(probeState.targetBodyId || selId));
            }
            probeState.autopilotApproach = false;
            probeState.transferPlan = null;
            probeState.freeOrbit = false;
          }

          const driveScale = clamp(cam.spanM * 1e-7, 4.0, 24_000);
          const srpNow = computeSolarRadiationPressureAccel(probeState.posM, bodies, {
            areaM2: (caps.solarAreaM2 || 0) + (caps.radiatorAreaM2 || 18) * 0.25,
            massKg: caps.totalMassKg + inventory.totalMassKg(),
            reflectivity: 0.65
          });
          const wasTransferring = Boolean(probeState.autopilotApproach);
          stepProbePhysics(probeState, bodies, caps, {
            thrustVec: [tx, ty, tz],
            boost: touchBoost || keys.has('ShiftLeft') || keys.has('ShiftRight') || Boolean(gp?.warpBoost > 0.3),
            brake: braking,
            inertialDamper: !probeState.freeOrbit,
            coOrbitWithTarget: Boolean(probeState.freeOrbit),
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

        const pProj = projectTrueScaleBodyToChart(probeState.posM, 2.0, cam.focusWorldM, cam.eyeChart, cam.chartScaleM, { starPosM });
        const probeRenderPosChart = followProbeCamera ? [0, 0, 0] : pProj.posChart;
        probeMarker = { posChart: probeRenderPosChart, label: 'VNProbe · 4 m' };

        const targetBody = systemSim.getBodyById(probeState.targetBodyId || selId);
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
              lineList.push(
                a0[0], a0[1], a0[2], 0.30, 0.88 - fade * 0.15, 0.98 - fade * 0.35, 0.65,
                a1[0], a1[1], a1[2], 0.30, 0.88 - fade * 0.15, 0.98 - fade * 0.35, 0.65
              );
            }
          }
          if (!targetBody.isStar) {
            const kep = buildKeplerianOrbitPointsM(probeState, targetBody, { segments: 72 });
            if (kep && (probeState.freeOrbit || (kep.eccentricity < 0.92 && (kep.semiLatusRectumM / (1 + kep.eccentricity)) > (Number(targetBody.radiusM) || 0) * 1.02))) {
              const alpha = probeState.freeOrbit ? 0.85 : 0.68;
              for (let k = 0; k < kep.pointsM.length - 1; k += 1) {
                const a0 = projectTrueScaleBodyToChart(kep.pointsM[k], 1, cam.focusWorldM, cam.eyeChart, cam.chartScaleM, { starPosM, shellStart: 120.0 }).posChart;
                const a1 = projectTrueScaleBodyToChart(kep.pointsM[k + 1], 1, cam.focusWorldM, cam.eyeChart, cam.chartScaleM, { starPosM, shellStart: 120.0 }).posChart;
                lineList.push(
                  a0[0], a0[1], a0[2], 0.22, 0.96, 0.72, alpha,
                  a1[0], a1[1], a1[2], 0.22, 0.96, 0.72, alpha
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
        }
        const onFleetDepleted = (bodyId, totalDepletedKg) => {
          if (performance.now() - lastDepletionPushMs > 1200) {
            lastDepletionPushMs = performance.now();
            net.publishDepletion(bodyId, totalDepletedKg);
          }
        };
        const fleetYield = phase === GAME_PHASES.PROBE_PLAY
          ? childFleet.stepFleet(sysIdNow, bodies, inventory, depletions, dtS, { onBodyDepleted: onFleetDepleted })
          : 0;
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
              const bowDist = Math.min(bDist * 0.12, Math.min(0.65, 0.35 / cam.chartScaleM));
              const startPt = [
                probeRenderPosChart[0] + bDir[0] * bowDist,
                probeRenderPosChart[1] + bDir[1] * bowDist,
                probeRenderPosChart[2] + bDir[2] * bowDist
              ];
              const surfDist = Math.max(bowDist + 0.5, bDist - tProj.radiusChart * 1.03);
              const surfacePt = [
                probeRenderPosChart[0] + bDir[0] * surfDist,
                probeRenderPosChart[1] + bDir[1] * surfDist,
                probeRenderPosChart[2] + bDir[2] * surfDist
              ];
              // 5-strand helical oscillating cyan-gold plasma beam terminated on the front sunlit surface!
              const segs = 12;
              for (let sIdx = 0; sIdx < 5; sIdx += 1) {
                const phaseOff = (sIdx / 5) * Math.PI * 2 + timeS * 5.0;
                const amp = sIdx === 0 ? 0 : 0.14;
                for (let k = 0; k < segs; k += 1) {
                  const u0 = k / segs;
                  const u1 = (k + 1) / segs;
                  const o0 = Math.sin(u0 * 10 + phaseOff) * amp;
                  const o1 = Math.sin(u1 * 10 + phaseOff) * amp;
                  const beamRgb = targetBody.elementalProfile?.beamColorRgb || [0.25, 0.96, 1.0];
                  const colR = sIdx % 2 === 0 ? beamRgb[0] : Math.min(1.0, beamRgb[0] * 0.45 + 0.55);
                  const colG = sIdx % 2 === 0 ? beamRgb[1] : Math.min(1.0, beamRgb[1] * 0.45 + 0.55);
                  const colB = sIdx % 2 === 0 ? beamRgb[2] : Math.min(1.0, beamRgb[2] * 0.45 + 0.55);
                  lineList.push(
                    startPt[0] + (surfacePt[0] - startPt[0]) * u0 + o0,
                    startPt[1] + (surfacePt[1] - startPt[1]) * u0 + o0 * 0.6,
                    startPt[2] + (surfacePt[2] - startPt[2]) * u0,
                    colR, colG, colB, 0.95,
                    startPt[0] + (surfacePt[0] - startPt[0]) * u1 + o1,
                    startPt[1] + (surfacePt[1] - startPt[1]) * u1 + o1 * 0.6,
                    startPt[2] + (surfacePt[2] - startPt[2]) * u1,
                    colR, colG, colB, 0.90
                  );
                }
              }
              const oreRgb = targetBody.elementalProfile?.beamColorRgb || [0.32, 0.95, 1.0];
              for (let k = 0; k < 8; k += 1) {
                const frac = ((timeS * 1.4) + k / 8) % 1.0;
                spheres.push({
                  pos: [
                    surfacePt[0] + (startPt[0] - surfacePt[0]) * frac,
                    surfacePt[1] + (startPt[1] - surfacePt[1]) * frac,
                    surfacePt[2] + (startPt[2] - surfacePt[2]) * frac
                  ],
                  radius: 0.09 + (k % 2) * 0.04,
                  color0: k % 2 === 0 ? oreRgb : [Math.min(1, oreRgb[0] * 0.4 + 0.6), Math.min(1, oreRgb[1] * 0.4 + 0.6), Math.min(1, oreRgb[2] * 0.4 + 0.6)],
                  color1: oreRgb,
                  kind: 0,
                  emissive: 1.5,
                  seed: k
                });
              }
              miningBeamOverlay = { startChart: startPt, endChart: surfacePt, timeS };
            }
          }
        }
        audio.setMiningHum(miningOkNow || fleetYield > 0);
        audio.setThrustRumble(phase === GAME_PHASES.PROBE_PLAY && probeState.throttle > 0.05);

        const meterToChart = 1.0 / cam.chartScaleM;
        for (const cp of childFleet.listProbes(sysIdNow)) {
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
              const bx = tp.posChart[0] - cpProj.posChart[0];
              const by = tp.posChart[1] - cpProj.posChart[1];
              const bz = tp.posChart[2] - cpProj.posChart[2];
              const bDist = Math.hypot(bx, by, bz) || 1;
              const surfDist = Math.max(0.5, bDist - tp.radiusChart * 1.03);
              const invD = 1.0 / bDist;
              const endPt = [
                cpProj.posChart[0] + bx * invD * surfDist,
                cpProj.posChart[1] + by * invD * surfDist,
                cpProj.posChart[2] + bz * invD * surfDist
              ];
              const tBody = systemSim.getBodyById(cp.targetBodyId);
              const tRgb = tBody?.elementalProfile?.beamColorRgb || [0.35, 0.92, 1.0];
              const cR = 0.5 * (tRgb[0] + 1.0);
              const cG = 0.5 * (tRgb[1] + 0.86);
              const cB = 0.5 * (tRgb[2] + 0.36);
              lineList.push(
                cpProj.posChart[0], cpProj.posChart[1], cpProj.posChart[2], cR, cG, cB, 0.92,
                endPt[0], endPt[1], endPt[2], tRgb[0], tRgb[1], tRgb[2], 0.78
              );
            }
          }
        }

        const netSnap = net.getSnapshot();
        for (const peer of Object.values(netSnap.presence)) {
          if (peer.peerId === net.peerId || peer.systemId !== sysIdNow) continue;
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
              lineList.push(
                rProj.posChart[0], rProj.posChart[1], rProj.posChart[2], 0.25, 1.0, 0.58, 0.92,
                mp.posChart[0], mp.posChart[1], mp.posChart[2], 0.25, 1.0, 0.58, 0.62
              );
            }
          }
        }
        const hasLocalChildProbes = childFleet.listProbes(sysIdNow).length > 0;
        for (const st of Object.values(netSnap.structures || {})) {
          if (st.systemId !== sysIdNow || !Array.isArray(st.posM)) continue;
          if ((st.kind === 'child-probe' || String(st.id || '').startsWith('replica-')) && hasLocalChildProbes) continue;
          const sProj = projectTrueScaleBodyToChart(st.posM, 2.0, cam.focusWorldM, cam.eyeChart, cam.chartScaleM, { starPosM });
          if (sProj.trueDistChart > 4.0 * meterToChart && sProj.trueDistChart < 40.0) {
            partBoxes.push(
              { pos: sProj.posChart, scale: [0.6 * meterToChart, 0.6 * meterToChart, 0.6 * meterToChart], color: [1.0, 0.82, 0.32], emissive: 0.6 },
              { pos: [sProj.posChart[0], sProj.posChart[1] + 0.9 * meterToChart, sProj.posChart[2]], scale: [0.22 * meterToChart, 0.8 * meterToChart, 0.22 * meterToChart], color: [1.0, 0.90, 0.52], emissive: 0.8 }
            );
          }
        }

        if (phase === GAME_PHASES.PROBE_PLAY && performance.now() - lastAutoSaveMs > 4000) {
          lastAutoSaveMs = performance.now();
          persistProgressNow();
        }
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
      let strafe = touchThrustVec[0];
      let throttle = -touchThrustVec[2];
      let ascend = touchThrustVec[1];
      if (phase === GAME_PHASES.PLANET_SURFACE) {
        if (keys.has('KeyA') || keys.has('ArrowLeft')) strafe -= 1;
        if (keys.has('KeyD') || keys.has('ArrowRight')) strafe += 1;
        if (keys.has('KeyW') || keys.has('ArrowUp')) throttle += 1;
        if (keys.has('KeyS') || keys.has('ArrowDown')) throttle -= 1;
        if (keys.has('Space')) ascend += 1;
        if (keys.has('KeyC')) ascend -= 1;
        surfaceSim.step(dtS, {
          strafe,
          throttle,
          ascend,
          boost: touchBoost || keys.has('ShiftLeft') || keys.has('ShiftRight')
        });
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
        drillLines = new Float32Array([
          beamStart[0], beamStart[1], beamStart[2], 0.25, 0.96, 1.0, 0.95,
          beamEnd[0], beamEnd[1], beamEnd[2], 1.0, 0.85, 0.30, 0.95
        ]);
        surfMiningOverlay = { startChart: beamStart, endChart: beamEnd, timeS };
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
      const eyeSurf = [
        pPos[0] + cp * sy * distSurf,
        Math.max(sState.groundHeightM + 1.8, pPos[1] + sp * distSurf),
        pPos[2] + cp * cy * distSurf
      ];
      const tgtSurf = [pPos[0], pPos[1] + 0.65, pPos[2]];

      // Build glowing mineral crystal outcrops, local & remote beacons, drill dust & soft shadow
      const surfBoxes = [];
      const surfaceMarkers = [];
      const radarBeacons = [];
      const shadowScale = clamp(1.0 - (sState.altitudeAglM || 0) * 0.025, 0.35, 1.0);
      const groundShadow = {
        posChart: [pPos[0], sState.groundHeightM + 0.03, pPos[2]],
        altitudeM: sState.altitudeAglM || 0,
        radiusPx: clamp((320 / Math.max(4, distSurf)) * shadowScale, 14, 72)
      };
      for (const oc of (sState.outcrops || [])) {
        surfBoxes.push(
          { pos: [oc.x, oc.y + 0.9, oc.z], scale: [0.55, 1.15, 0.55], color: oc.color, emissive: 0.55 },
          { pos: [oc.x + 0.7, oc.y + 0.55, oc.z - 0.3], scale: [0.35, 0.7, 0.35], color: oc.color, emissive: 0.42 },
          { pos: [oc.x - 0.65, oc.y + 0.45, oc.z + 0.4], scale: [0.3, 0.55, 0.3], color: oc.color, emissive: 0.36 }
        );
        surfaceMarkers.push({
          kind: 'outcrop',
          label: `${oc.shortLabel} · ${Math.round(oc.distM)} m`,
          color: `rgb(${Math.round(oc.color[0] * 255)},${Math.round(oc.color[1] * 255)},${Math.round(oc.color[2] * 255)})`,
          posChart: [oc.x, oc.y + 2.4, oc.z]
        });
      }
      const localBeaconIds = new Set();
      for (const bc of (sState.deployedBeacons || [])) {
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
      const surfSysId = systemSim?.getSystemSummary()?.systemId || null;
      const surfBodyId = sm.getState().selectedBodyId;
      for (const st of Object.values(net.getSnapshot().structures || {})) {
        if (!st || localBeaconIds.has(st.id)) continue;
        if (st.systemId !== surfSysId || st.bodyId !== surfBodyId || !Array.isArray(st.surfacePosXZ)) continue;
        const bx = Number(st.surfacePosXZ[0]) || 0;
        const bz = Number(st.surfacePosXZ[1]) || 0;
        const by = surfaceSim.evalHeightAt(bx, bz);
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
      if (sState.customWaypoint) {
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
          posChart: [wp.x, wp.y + 3.1, wp.z]
        });
      }
      if (sState.drillActive || (sState.autoLanding && sState.altitudeAglM < 10.0)) {
        for (let k = 0; k < 6; k += 1) {
          const ang = timeS * 3.8 + (k / 6) * Math.PI * 2;
          const rad = 0.6 + ((timeS * 2.2 + k * 0.37) % 1.8);
          surfBoxes.push({
            pos: [pPos[0] + Math.cos(ang) * rad, sState.groundHeightM + 0.25 + (k % 3) * 0.25, pPos[2] + Math.sin(ang) * rad],
            scale: [0.14, 0.14, 0.14],
            color: k % 2 === 0 ? [1.0, 0.86, 0.42] : [0.42, 0.92, 1.0],
            emissive: 0.9
          });
        }
      }

      const landedBody = systemSim?.getBodyById(sm.getState().selectedBodyId) || sState.bodySpec || null;
      const skyEphemeris = computeSurfaceSkyBodies(landedBody, systemSim?.getBodies() || [], { skyDistM: 2800 });
      for (const s of skyEphemeris.skySpheres) {
        if (s.kind !== 0 && s.kind !== 2 && s.id !== skyEphemeris.sunSkyBody?.id) continue;
        const isStarSky = s.kind === 0 || s.id === skyEphemeris.sunSkyBody?.id;
        surfaceMarkers.push({
          kind: 'sky',
          label: `${s.name} · ${formatTargetRangeM(s.distM)}`,
          color: isStarSky ? '#ffefc8' : '#cfe5ff',
          borderColor: isStarSky ? 'rgba(255,212,130,0.4)' : 'rgba(130,178,255,0.35)',
          posChart: [
            eyeSurf[0] + s.posOffset[0],
            eyeSurf[1] + s.posOffset[1] + s.radius * 0.08,
            eyeSurf[2] + s.posOffset[2]
          ]
        });
      }

      lastRenderFrame = renderer.renderSurfaceScene({
        eye: eyeSurf,
        target: tgtSurf,
        fovYRad: cam.fovYRad,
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
        lineVerts: drillLines,
        workshopOverlay: {
          alpha: 1.0,
          camera: {
            yaw: cam.yaw,
            pitch: cam.pitch,
            distance: distSurf,
            target: [0, 0, 0],
            fovYRad: cam.fovYRad
          },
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

      const sunCorona = skyEphemeris.sunSkyBody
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

      reticles.render({
        vp: lastRenderFrame.vp,
        widthCss: window.innerWidth,
        heightCss: window.innerHeight,
        dpr: Math.min(window.devicePixelRatio || 1, 2),
        log10SpanM: cam.log10SpanM,
        rightPanelWide: workshopMode,
        surfaceMarkers,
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
        miningBeamOverlay: surfMiningOverlay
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
          yaw: cam.yaw,
          pitch: cam.pitch,
          distance: clamp(cam.workshopCamDistM, 2.5, 450.0),
          target: [0, 0, 0],
          fovYRad: cam.fovYRad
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
      widthCss: window.innerWidth,
      heightCss: window.innerHeight,
      dpr: Math.min(window.devicePixelRatio || 1, 2),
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
      nebulaAlpha: currentWeights.nebula
    });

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
    disposeResidualNebula();
    systemSim?.dispose();
    planetInspector.dispose();
    workshopBridge.stopLivePhysicsTest();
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

boot();
