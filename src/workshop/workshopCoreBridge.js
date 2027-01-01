// Resource-gated bridge into ULG2's real 40-OOM Workshop compiler, material bank,
// Wings3D B-rep primitives, and live WebGPU multiphysics DAG engine.
// EVERY mutation routes through `commitResourceGatedAssemblyMutation` — zero bypasses!
import {
  WORKSHOP_SHAPE_LIST,
  compileWorkshopAssembly,
  inspectWorkshopEntityLawGraph,
  normalizeWorkshopAssembly
} from '@ulg/src/runtime/unified/workshopAssemblyCompiler.js';
import { WORKSHOP_MATERIAL_CATALOG } from '@ulg/src/runtime/unified/workshopMaterialPhysics.js';
import { createWorkshopMultiphysicsSessionWebGpu } from '@ulg/src/runtime/unified/workshopMultiphysicsGpu.js';
import {
  WINGS_PRIMITIVE_KINDS,
  convertWorkshopPartToWingsMesh,
  createWingsPrimitive,
  wingsBodyHollow,
  wingsBodySmoothCatmullClark
} from '@ulg/src/runtime/unified/workshopWingsMeshEngine.js';
import {
  commitResourceGatedAssemblyMutation,
  computeAssemblyBomDelta,
  computeAssemblyElementalBom
} from '../sim/resourceEconomy.js';
import {
  VNPROBE_MODULE_BLUEPRINTS,
  appendBlueprintToAssembly,
  computeBlueprintBom,
  createStarterVnProbeAssembly,
  deriveProbeCapabilitiesFromAssembly
} from './vnProbeBlueprints.js';

let customPartSeq = 1;

export function createWorkshopCoreBridge({
  device = null,
  inventory,
  initialAssembly = createStarterVnProbeAssembly(),
  onAssemblyChanged = null,
  onReplicaBuilt = null,
  onBeaconBuilt = null
} = {}) {
  let assembly = normalizeWorkshopAssembly(initialAssembly);
  let compiled = compileWorkshopAssembly(assembly);
  let physicsSession = null;
  let physicsPlaying = false;
  let physStepInFlight = false;
  let physFrameCount = 0;
  let lastPhysTelemetry = null;
  let lastMutationResult = null;
  const MAX_HISTORY = 20;
  const undoStack = [];
  const redoStack = [];

  function syncInventoryCapacity() {
    const caps = deriveProbeCapabilitiesFromAssembly(assembly);
    inventory.setMaxCapacityKg(caps.cargoCapacityKg);
    return caps;
  }
  syncInventoryCapacity();

  function notify() {
    const capabilities = syncInventoryCapacity();
    if (typeof onAssemblyChanged === 'function') {
      onAssemblyChanged({ assembly, compiled, capabilities });
    }
  }

  function commitCandidate(nextAssemblyRaw, { historyMode = 'record' } = {}) {
    const prevAssembly = assembly;
    const res = commitResourceGatedAssemblyMutation(inventory, assembly, nextAssemblyRaw, {
      recycleEfficiency: 0.85
    });
    lastMutationResult = res;
    if (!res.ok) {
      return res;
    }
    if (historyMode === 'record') {
      undoStack.push(prevAssembly);
      if (undoStack.length > MAX_HISTORY) undoStack.shift();
      redoStack.length = 0;
    } else if (historyMode === 'undo') {
      redoStack.push(prevAssembly);
      if (redoStack.length > MAX_HISTORY) redoStack.shift();
    } else if (historyMode === 'redo') {
      undoStack.push(prevAssembly);
      if (undoStack.length > MAX_HISTORY) undoStack.shift();
    }
    assembly = res.assembly;
    compiled = compileWorkshopAssembly(assembly);
    if (physicsSession) {
      stopLivePhysicsTest();
    }
    notify();
    return res;
  }

  function tryUndo() {
    if (undoStack.length === 0) return { ok: false, deficits: [], reason: 'nothing-to-undo' };
    const target = undoStack.pop();
    const res = commitCandidate(target, { historyMode: 'undo' });
    if (!res.ok) undoStack.push(target);
    return res;
  }

  function tryRedo() {
    if (redoStack.length === 0) return { ok: false, deficits: [], reason: 'nothing-to-redo' };
    const target = redoStack.pop();
    const res = commitCandidate(target, { historyMode: 'redo' });
    if (!res.ok) redoStack.push(target);
    return res;
  }

  function getHistoryState() {
    return Object.freeze({
      canUndo: undoStack.length > 0,
      canRedo: redoStack.length > 0,
      undoCount: undoStack.length,
      redoCount: redoStack.length
    });
  }

  function previewCandidateCost(nextAssemblyRaw) {
    const candidate = normalizeWorkshopAssembly(nextAssemblyRaw);
    const delta = computeAssemblyBomDelta(assembly, candidate);
    const deficits = inventory.getDeficits(delta);
    return Object.freeze({
      candidate,
      delta,
      deficits,
      affordable: deficits.length === 0
    });
  }

  function previewBlueprintCost(blueprintId) {
    if (blueprintId === 'child-vnprobe-replica') {
      const bom = computeBlueprintBom(blueprintId);
      if (!bom) return null;
      const deficits = inventory.getDeficits(bom);
      return Object.freeze({
        blueprintId,
        bom,
        deficits,
        affordable: deficits.length === 0
      });
    }
    const candidate = appendBlueprintToAssembly(assembly, blueprintId);
    const p = previewCandidateCost(candidate);
    return Object.freeze({
      blueprintId,
      bom: computeBlueprintBom(blueprintId),
      delta: p.delta,
      deficits: p.deficits,
      affordable: p.affordable
    });
  }

  function tryFabricateBlueprint(blueprintId) {
    if (blueprintId === 'child-vnprobe-replica') {
      const bom = computeBlueprintBom(blueprintId);
      if (!bom) return { ok: false, deficits: [], reason: 'unknown-blueprint' };
      const consumeRes = inventory.consumeForBom(bom);
      lastMutationResult = consumeRes;
      if (!consumeRes.ok) {
        return { ok: false, deficits: consumeRes.deficits, reason: 'insufficient-resources' };
      }
      if (typeof onReplicaBuilt === 'function') {
        onReplicaBuilt({ blueprintId, bom });
      }
      notify();
      return { ok: true, isReplica: true, bom, deficits: [] };
    }
    const candidate = appendBlueprintToAssembly(assembly, blueprintId);
    const res = commitCandidate(candidate);
    if (res.ok && blueprintId === 'orbital-beacon-relay' && typeof onBeaconBuilt === 'function') {
      onBeaconBuilt({ blueprintId, bom: computeBlueprintBom(blueprintId) });
    }
    return res;
  }

  function tryAddPrimitive({
    name = null,
    shape = 'Box',
    material = 'Ti',
    isotope = null,
    scale = [0.22, 0.22, 0.22],
    pos = [0, 0.65, 0],
    rotDeg = [0, 0, 0],
    coilCurrentA = 0,
    cavityFill = 'none',
    weldGroupId = 'vnprobe-frame'
  } = {}) {
    const id = `part-${customPartSeq++}`;
    const candidate = {
      ...assembly,
      parts: [
        ...assembly.parts,
        {
          id,
          name: name || `${material} ${shape}`,
          shape,
          material,
          isotope,
          scale,
          pos,
          rotDeg,
          coilCurrentA,
          cavityFill,
          weldGroupId,
          tempK: 290
        }
      ]
    };
    return commitCandidate(candidate);
  }

  function tryAddWingsPrimitive({
    kind = 'Icosahedron',
    material = 'Ti',
    scale = [0.24, 0.24, 0.24],
    pos = [0, 0.72, 0.25]
  } = {}) {
    const mesh = createWingsPrimitive(kind);
    const id = `wings-${customPartSeq++}`;
    const candidate = {
      ...assembly,
      parts: [
        ...assembly.parts,
        {
          id,
          name: `${material} ${kind} (Wings3D)`,
          shape: 'CustomMesh',
          material,
          customMesh: mesh,
          scale,
          pos,
          rotDeg: [0, 0, 0],
          weldGroupId: 'vnprobe-frame',
          tempK: 290
        }
      ]
    };
    return commitCandidate(candidate);
  }

  function tryEditPart(partIndex, patch = {}) {
    if (partIndex < 0 || partIndex >= assembly.parts.length) {
      return { ok: false, deficits: [], reason: 'invalid-index' };
    }
    const parts = assembly.parts.map((p, idx) => {
      if (idx !== partIndex) return p;
      const nextPart = { ...p, ...patch };
      if (patch.material !== undefined && patch.material !== p.material && patch.isotope === undefined) {
        nextPart.isotope = null;
      }
      return nextPart;
    });
    return commitCandidate({ ...assembly, parts });
  }

  function tryClonePart(partIndex, { mirrorX = false } = {}) {
    if (partIndex < 0 || partIndex >= assembly.parts.length) {
      return { ok: false, deficits: [], reason: 'invalid-index' };
    }
    const orig = assembly.parts[partIndex];
    const px = Number(orig.pos?.[0]) || 0;
    const py = Number(orig.pos?.[1]) || 0;
    const pz = Number(orig.pos?.[2]) || 0;
    const rx = Number(orig.rotDeg?.[0]) || 0;
    const ry = Number(orig.rotDeg?.[1]) || 0;
    const rz = Number(orig.rotDeg?.[2]) || 0;
    let nextPos;
    let nextRot;
    let nextName;
    if (mirrorX) {
      nextPos = [Math.abs(px) < 0.05 ? 0.55 : Number((-px).toFixed(3)), py, pz];
      nextRot = [rx, Number((-ry).toFixed(2)), Number((-rz).toFixed(2))];
      const rawName = String(orig.name || orig.id || 'Part');
      if (/\bPort\b/i.test(rawName)) nextName = rawName.replace(/\bPort\b/i, 'Stbd');
      else if (/\bStbd\b/i.test(rawName)) nextName = rawName.replace(/\bStbd\b/i, 'Port');
      else nextName = `${rawName.slice(0, 38)} (Mirror)`;
    } else {
      nextPos = [px, Number((py + 0.32).toFixed(3)), pz];
      nextRot = [rx, ry, rz];
      nextName = `${String(orig.name || orig.id || 'Part').slice(0, 40)} (Copy)`;
    }
    const clonedCustomMesh = (orig.shape === 'CustomMesh' && orig.customMesh)
      ? {
        verts: (orig.customMesh.verts || []).map((v) => [...v]),
        faces: (orig.customMesh.faces || []).map((f) => [...f])
      }
      : null;
    const clone = {
      ...orig,
      id: `part-clone-${customPartSeq++}`,
      name: nextName,
      pos: nextPos,
      rotDeg: nextRot,
      scale: [...(orig.scale || [0.2, 0.2, 0.2])],
      ...(clonedCustomMesh ? { customMesh: clonedCustomMesh } : {})
    };
    return commitCandidate({ ...assembly, parts: [...assembly.parts, clone] });
  }

  function tryDeletePart(partIndex) {
    if (assembly.parts.length <= 1) {
      return { ok: false, deficits: [], reason: 'cannot-delete-last-core-part' };
    }
    if (partIndex < 0 || partIndex >= assembly.parts.length) {
      return { ok: false, deficits: [], reason: 'invalid-index' };
    }
    const parts = assembly.parts.filter((_, idx) => idx !== partIndex);
    return commitCandidate({ ...assembly, parts });
  }

  function tryApplyWingsOp(partIndex, opName) {
    if (partIndex < 0 || partIndex >= assembly.parts.length) {
      return { ok: false, deficits: [], reason: 'invalid-index' };
    }
    const orig = assembly.parts[partIndex];
    try {
      const baseMesh = orig.shape === 'CustomMesh' && orig.customMesh
        ? orig.customMesh
        : convertWorkshopPartToWingsMesh(orig);
      let nextMesh = baseMesh;
      if (opName === 'smooth') {
        const res = wingsBodySmoothCatmullClark(baseMesh, 1);
        nextMesh = res?.mesh || res;
      } else if (opName === 'hollow') {
        const res = wingsBodyHollow(baseMesh, 0.035);
        nextMesh = res?.mesh || res;
      } else {
        return { ok: false, deficits: [], reason: 'unknown-wings-op' };
      }
      const parts = assembly.parts.map((p, idx) => (idx === partIndex ? {
        ...p,
        shape: 'CustomMesh',
        customMesh: nextMesh
      } : p));
      return commitCandidate({ ...assembly, parts });
    } catch (err) {
      return { ok: false, deficits: [], reason: err?.message || 'wings-op-failed' };
    }
  }

  function inspectPartLaws(partIndex = -1) {
    try {
      const report = inspectWorkshopEntityLawGraph(compiled, partIndex, lastPhysTelemetry);
      const activeLabels = (report?.nodes || [])
        .filter((n) => n.activeForEntity)
        .map((n) => n.label || n.name || n.id);
      return Object.freeze({
        activeCount: report?.activeCount ?? activeLabels.length,
        totalCount: report?.totalCount ?? (report?.nodes?.length || 0),
        activeLabels: Object.freeze(activeLabels),
        scaleRegimeNote: report?.scaleRegimeNote || ''
      });
    } catch {
      return Object.freeze({ activeCount: 0, totalCount: 0, activeLabels: Object.freeze([]), scaleRegimeNote: '' });
    }
  }

  function startLivePhysicsTest() {
    if (!device) return null;
    stopLivePhysicsTest();
    try {
      physicsSession = createWorkshopMultiphysicsSessionWebGpu(device, assembly, {
        gridDims: [16, 12, 16],
        substepsPerFrame: 4,
        ppfIterations: 6,
        label: 'md-workshop-probe-test'
      });
      physicsPlaying = true;
      physFrameCount = 0;
      physStepInFlight = false;
      lastPhysTelemetry = physicsSession.getTelemetry?.() || null;
      return physicsSession;
    } catch (err) {
      console.warn('[workshopCoreBridge] live physics session failed:', err);
      physicsSession = null;
      physicsPlaying = false;
      return null;
    }
  }

  function stepPhysicsTest(dtS) {
    if (!physicsSession || !physicsPlaying || physStepInFlight) return;
    const sess = physicsSession;
    const doRead = (physFrameCount % 3) === 0;
    physFrameCount += 1;
    physStepInFlight = true;
    Promise.resolve(sess.step(Math.max(0.001, Math.min(0.016, Number(dtS) || 0.016)), { readTelemetry: doRead }))
      .then((tel) => {
        if (physicsSession === sess) {
          lastPhysTelemetry = tel || sess.getTelemetry?.() || lastPhysTelemetry;
        }
      })
      .catch((err) => {
        console.warn('[workshopCoreBridge] physics step failed:', err);
        if (physicsSession === sess) physicsPlaying = false;
      })
      .finally(() => {
        if (physicsSession === sess) physStepInFlight = false;
      });
  }

  function stopLivePhysicsTest() {
    physicsPlaying = false;
    physStepInFlight = false;
    lastPhysTelemetry = null;
    if (physicsSession) {
      try { physicsSession.dispose(); } catch { /* ignore */ }
      physicsSession = null;
    }
  }

  function setAssemblyName(nextName) {
    const clean = String(nextName || '').trim().slice(0, 48);
    if (!clean) return false;
    assembly = normalizeWorkshopAssembly({ ...assembly, name: clean });
    compiled = compileWorkshopAssembly(assembly);
    notify();
    return true;
  }

  function tryAdoptBlueprintAssembly(targetAssembly) {
    if (!targetAssembly || !Array.isArray(targetAssembly.parts) || targetAssembly.parts.length === 0) {
      return { ok: false, deficits: [], reason: 'invalid-blueprint-assembly' };
    }
    return commitCandidate(targetAssembly);
  }

  function getCatalogChoices() {
    return Object.freeze({
      shapes: WORKSHOP_SHAPE_LIST.filter((s) => s !== 'CustomMesh'),
      wingsPrimitives: WINGS_PRIMITIVE_KINDS,
      materials: WORKSHOP_MATERIAL_CATALOG.map((m) => ({
        key: m.key || m.material || m.id,
        label: m.label || m.name || m.key
      })),
      blueprints: VNPROBE_MODULE_BLUEPRINTS
    });
  }

  function getPhysicsTelemetry() {
    if (!physicsSession) return null;
    if (lastPhysTelemetry) return lastPhysTelemetry;
    try {
      return physicsSession.getTelemetry?.() || null;
    } catch {
      return null;
    }
  }

  function getAssemblyBoundR() {
    let maxR = 1.2;
    for (const p of assembly.parts) {
      const px = Number(p.pos?.[0]) || 0;
      const py = Number(p.pos?.[1]) || 0;
      const pz = Number(p.pos?.[2]) || 0;
      const sx = Number(p.scale?.[0]) || 0.2;
      const sy = Number(p.scale?.[1]) || 0.2;
      const sz = Number(p.scale?.[2]) || 0.2;
      const r = Math.hypot(px, py, pz) + Math.max(sx, sy, sz);
      if (r > maxR) maxR = r;
    }
    return maxR;
  }

  function restoreAssembly(savedAssembly, { silent = false } = {}) {
    if (!savedAssembly || !Array.isArray(savedAssembly.parts) || savedAssembly.parts.length === 0) {
      return false;
    }
    assembly = normalizeWorkshopAssembly(savedAssembly);
    compiled = compileWorkshopAssembly(assembly);
    undoStack.length = 0;
    redoStack.length = 0;
    syncInventoryCapacity();
    if (physicsSession) stopLivePhysicsTest();
    if (!silent) notify();
    return true;
  }

  return Object.freeze({
    getAssembly: () => assembly,
    getCompiled: () => compiled,
    getAssemblyBom: () => computeAssemblyElementalBom(assembly),
    getAssemblyBoundR,
    getCapabilities: (localSolarFluxWM2 = 1361) => deriveProbeCapabilitiesFromAssembly(assembly, { localSolarFluxWM2 }),
    getPhysicsSession: () => physicsSession,
    getPhysicsTelemetry,
    isPhysicsPlaying: () => physicsPlaying,
    getLastMutationResult: () => lastMutationResult,
    previewCandidateCost,
    previewBlueprintCost,
    tryFabricateBlueprint,
    tryAddPrimitive,
    tryAddWingsPrimitive,
    tryEditPart,
    tryClonePart,
    tryDeletePart,
    tryUndo,
    tryRedo,
    getHistoryState,
    tryApplyWingsOp,
    setAssemblyName,
    tryAdoptBlueprintAssembly,
    restoreAssembly,
    inspectPartLaws,
    startLivePhysicsTest,
    stepPhysicsTest,
    stopLivePhysicsTest,
    getCatalogChoices
  });
}
