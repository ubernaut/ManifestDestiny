// Resource-gated bridge into ULG2's real 40-OOM Workshop compiler, material bank,
// Wings3D B-rep primitives, and live WebGPU multiphysics DAG engine.
// EVERY mutation routes through `commitResourceGatedAssemblyMutation` — zero bypasses!
import {
  WORKSHOP_SHAPE_LIST,
  compileWorkshopAssembly,
  normalizeWorkshopAssembly
} from '@ulg/src/runtime/unified/workshopAssemblyCompiler.js';
import { WORKSHOP_MATERIAL_CATALOG } from '@ulg/src/runtime/unified/workshopMaterialPhysics.js';
import { createWorkshopMultiphysicsSessionWebGpu } from '@ulg/src/runtime/unified/workshopMultiphysicsGpu.js';
import {
  WINGS_PRIMITIVE_KINDS,
  createWingsPrimitive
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
  onReplicaBuilt = null
} = {}) {
  let assembly = normalizeWorkshopAssembly(initialAssembly);
  let compiled = compileWorkshopAssembly(assembly);
  let physicsSession = null;
  let physicsPlaying = false;
  let lastMutationResult = null;

  function syncInventoryCapacity() {
    const caps = deriveProbeCapabilitiesFromAssembly(assembly);
    inventory.setMaxCapacityKg(caps.cargoCapacityKg);
    return caps;
  }
  syncInventoryCapacity();

  function notify() {
    if (typeof onAssemblyChanged === 'function') {
      onAssemblyChanged({ assembly, compiled, capabilities: syncInventoryCapacity() });
    }
  }

  function commitCandidate(nextAssemblyRaw) {
    const res = commitResourceGatedAssemblyMutation(inventory, assembly, nextAssemblyRaw, {
      recycleEfficiency: 0.85
    });
    lastMutationResult = res;
    if (!res.ok) {
      return res;
    }
    assembly = res.assembly;
    compiled = compileWorkshopAssembly(assembly);
    if (physicsSession) {
      stopLivePhysicsTest();
    }
    notify();
    return res;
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
    return commitCandidate(candidate);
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
    const parts = assembly.parts.map((p, idx) => (idx === partIndex ? { ...p, ...patch } : p));
    return commitCandidate({ ...assembly, parts });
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
      return physicsSession;
    } catch (err) {
      console.warn('[workshopCoreBridge] live physics session failed:', err);
      physicsSession = null;
      physicsPlaying = false;
      return null;
    }
  }

  function stepPhysicsTest(dtS) {
    if (!physicsSession || !physicsPlaying) return;
    try {
      physicsSession.step(Math.max(0.001, Math.min(0.016, Number(dtS) || 0.016)));
    } catch (err) {
      console.warn('[workshopCoreBridge] physics step failed:', err);
      physicsPlaying = false;
    }
  }

  function stopLivePhysicsTest() {
    physicsPlaying = false;
    if (physicsSession) {
      try { physicsSession.dispose(); } catch { /* ignore */ }
      physicsSession = null;
    }
  }

  function getCatalogChoices() {
    return Object.freeze({
      shapes: WORKSHOP_SHAPE_LIST.filter((s) => s !== 'CustomMesh'),
      wingsPrimitives: WINGS_PRIMITIVE_KINDS,
      materials: WORKSHOP_MATERIAL_CATALOG.slice(0, 32).map((m) => ({
        key: m.key || m.material || m.id,
        label: m.label || m.name || m.key
      })),
      blueprints: VNPROBE_MODULE_BLUEPRINTS
    });
  }

  function getPhysicsTelemetry() {
    if (!physicsSession) return null;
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
    tryDeletePart,
    startLivePhysicsTest,
    stepPhysicsTest,
    stopLivePhysicsTest,
    getCatalogChoices
  });
}
