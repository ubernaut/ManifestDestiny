// Pure, injectable local persistence layer for Manifest Destiny.
// Persists elemental cargo, isotopes, custom VNProbe Workshop assembly, child probes,
// and last visited galaxy/system/body across page reloads without modifying external stores.

export const SAVE_KEY = 'manifest-destiny:save:v1';
export const SAVE_VERSION = 1;

function sanitizeMassMap(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw)) {
    const n = Number(v);
    if (Number.isFinite(n) && n > 0) out[String(k)] = n;
  }
  return out;
}

function sanitizeChildProbes(list) {
  if (!Array.isArray(list)) return [];
  return list.slice(0, 24).map((cp) => ({
    id: String(cp?.id || 'child'),
    systemId: String(cp?.systemId || ''),
    targetBodyId: cp?.targetBodyId ? String(cp.targetBodyId) : null,
    posM: Array.isArray(cp?.posM) ? [Number(cp.posM[0]) || 0, Number(cp.posM[1]) || 0, Number(cp.posM[2]) || 0] : [0, 0, 0],
    miningRateKgS: Math.max(40, Number(cp?.miningRateKgS) || 165),
    harvestedTotalKg: Math.max(0, Number(cp?.harvestedTotalKg) || 0)
  }));
}

function positiveScale(v, fallback = 0.2) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.max(0.02, n) : fallback;
}

function sanitizeCoreAssays(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const a of list) {
    if (!a || typeof a !== 'object') continue;
    out.push({
      id: String(a.id || 'assay'),
      mineralName: String(a.mineralName || 'Regolith'),
      formula: String(a.formula || 'SiO2'),
      workshopMaterials: Array.isArray(a.workshopMaterials) ? a.workshopMaterials.slice(0, 6).map(String) : [],
      biome: String(a.biome || 'Regolith'),
      coordsLabel: String(a.coordsLabel || ''),
      tempK: Math.round(Number(a.tempK) || 288)
    });
    if (out.length >= 24) break;
  }
  return out;
}

function cloneCustomMeshCompact(mesh) {
  if (!mesh || typeof mesh !== 'object') return null;
  const verts = Array.isArray(mesh.verts) ? mesh.verts : null;
  const faces = Array.isArray(mesh.faces) ? mesh.faces : null;
  if (!verts || !faces || verts.length > 1500 || faces.length > 1500) return null;
  return {
    verts: verts.map((v) => (Array.isArray(v) ? [Number(v[0]) || 0, Number(v[1]) || 0, Number(v[2]) || 0] : [0, 0, 0])),
    faces: faces.map((f) => (Array.isArray(f) ? f.map((i) => Math.trunc(Number(i) || 0)) : []))
  };
}

function sanitizeAssembly(assembly) {
  if (!assembly || !Array.isArray(assembly.parts)) return null;
  return {
    schema: assembly.schema,
    id: assembly.id || 'vnprobe-saved',
    name: String(assembly.name || 'VNProbe'),
    description: String(assembly.description || ''),
    environment: assembly.environment || 'deep_space',
    floorEnabled: false,
    gravityEnabled: false,
    workingScaleM: Number(assembly.workingScaleM) || 4.0,
    parts: assembly.parts.slice(0, 96).map((p) => {
      const clean = {
        id: String(p.id || 'part'),
        name: String(p.name || p.id || 'Part'),
        shape: String(p.shape || 'Box'),
        material: String(p.material || 'Ti'),
        isotope: p.isotope ? String(p.isotope) : null,
        pos: Array.isArray(p.pos) ? [Number(p.pos[0]) || 0, Number(p.pos[1]) || 0, Number(p.pos[2]) || 0] : [0, 0, 0],
        rotDeg: Array.isArray(p.rotDeg) ? [Number(p.rotDeg[0]) || 0, Number(p.rotDeg[1]) || 0, Number(p.rotDeg[2]) || 0] : [0, 0, 0],
        scale: Array.isArray(p.scale) ? [positiveScale(p.scale[0]), positiveScale(p.scale[1]), positiveScale(p.scale[2])] : [0.2, 0.2, 0.2],
        innerRadiusRatio: p.innerRadiusRatio !== undefined ? Number(p.innerRadiusRatio) : undefined,
        coilCurrentA: p.coilCurrentA ? Number(p.coilCurrentA) : 0,
        magnetizationT: Array.isArray(p.magnetizationT) ? [...p.magnetizationT] : undefined,
        cavityFill: p.cavityFill || 'none',
        weldGroupId: p.weldGroupId || 'vnprobe-frame',
        tempK: Number(p.tempK) || 290
      };
      if (clean.shape === 'CustomMesh' && p.customMesh) {
        const cm = cloneCustomMeshCompact(p.customMesh);
        if (cm) clean.customMesh = cm;
        else clean.shape = 'Box';
      }
      return clean;
    })
  };
}

export function serializeSaveState({
  inventorySnap = null,
  assembly = null,
  activeGalaxyId = null,
  activeSystemId = null,
  selectedBodyId = null,
  childProbes = [],
  coreAssays = [],
  exploredBodyKeys = [],
  landedBodyKeys = [],
  callsign = null
} = {}) {
  const payload = {
    version: SAVE_VERSION,
    savedAtMs: Date.now(),
    activeGalaxyId: activeGalaxyId ? String(activeGalaxyId) : null,
    activeSystemId: activeSystemId ? String(activeSystemId) : null,
    selectedBodyId: selectedBodyId ? String(selectedBodyId) : null,
    inventory: inventorySnap ? {
      elementsKg: sanitizeMassMap(inventorySnap.elementsKg),
      isotopesKg: sanitizeMassMap(inventorySnap.isotopesKg),
      maxCapacityKg: Math.max(1000, Number(inventorySnap.maxCapacityKg) || 60_000)
    } : null,
    assembly: sanitizeAssembly(assembly),
    childProbes: sanitizeChildProbes(childProbes),
    coreAssays: sanitizeCoreAssays(coreAssays),
    exploredBodyKeys: Array.isArray(exploredBodyKeys) ? exploredBodyKeys.slice(0, 128).map(String) : [],
    landedBodyKeys: Array.isArray(landedBodyKeys) ? landedBodyKeys.slice(0, 64).map(String) : [],
    callsign: callsign ? String(callsign).trim().slice(0, 24) : null
  };
  return payload;
}

export function saveGameState(state, storage = globalThis.localStorage) {
  if (!storage || typeof storage.setItem !== 'function') {
    return { ok: false, bytes: 0, reason: 'no-storage' };
  }
  try {
    const json = JSON.stringify(serializeSaveState(state));
    storage.setItem(SAVE_KEY, json);
    return { ok: true, bytes: json.length };
  } catch (err) {
    return { ok: false, bytes: 0, reason: err?.message || 'quota-exceeded' };
  }
}

export function loadGameState(storage = globalThis.localStorage) {
  if (!storage || typeof storage.getItem !== 'function') return null;
  try {
    const raw = storage.getItem(SAVE_KEY);
    if (!raw || typeof raw !== 'string') return null;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.version !== SAVE_VERSION) return null;
    return {
      version: SAVE_VERSION,
      savedAtMs: Number(parsed.savedAtMs) || 0,
      activeGalaxyId: parsed.activeGalaxyId ? String(parsed.activeGalaxyId) : null,
      activeSystemId: parsed.activeSystemId ? String(parsed.activeSystemId) : null,
      selectedBodyId: parsed.selectedBodyId ? String(parsed.selectedBodyId) : null,
      inventory: parsed.inventory && typeof parsed.inventory === 'object' ? {
        elementsKg: sanitizeMassMap(parsed.inventory.elementsKg),
        isotopesKg: sanitizeMassMap(parsed.inventory.isotopesKg),
        maxCapacityKg: Math.max(1000, Number(parsed.inventory.maxCapacityKg) || 60_000)
      } : null,
      assembly: sanitizeAssembly(parsed.assembly),
      childProbes: sanitizeChildProbes(parsed.childProbes),
      coreAssays: sanitizeCoreAssays(parsed.coreAssays),
      exploredBodyKeys: Array.isArray(parsed.exploredBodyKeys) ? parsed.exploredBodyKeys.slice(0, 128).map(String) : [],
      landedBodyKeys: Array.isArray(parsed.landedBodyKeys) ? parsed.landedBodyKeys.slice(0, 64).map(String) : [],
      callsign: parsed.callsign ? String(parsed.callsign).trim().slice(0, 24) : null
    };
  } catch {
    return null;
  }
}

export function clearGameState(storage = globalThis.localStorage) {
  if (!storage || typeof storage.removeItem !== 'function') return false;
  try {
    storage.removeItem(SAVE_KEY);
    return true;
  } catch {
    return false;
  }
}
