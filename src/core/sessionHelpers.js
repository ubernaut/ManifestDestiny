// Pure DOM-free session helper utilities extracted from src/main.js.
import { AU_M } from './universeConstants.js';
import { clamp } from './deterministicRng.js';
import { bodyPositionM } from '../sim/probePhysics.js';
import { computeColonyProgression } from './colonyProgression.js';

export function buildTrueScaleOrbitRingVerts(radiusChart, color = [0.35, 0.58, 0.92, 0.34], segs = 128, center = [0, 0, 0]) {
  const r = Number(radiusChart);
  if (!Number.isFinite(r) || r <= 0) return [];
  const nSegs = Math.max(8, Math.floor(Number(segs) || 128));
  const out = [];
  const cx = Number.isFinite(Number(center?.[0])) ? Number(center[0]) : 0;
  const cy = Number.isFinite(Number(center?.[1])) ? Number(center[1]) : 0;
  const cz = Number.isFinite(Number(center?.[2])) ? Number(center[2]) : 0;
  for (let i = 0; i < nSegs; i += 1) {
    const a0 = (i / nSegs) * Math.PI * 2;
    const a1 = ((i + 1) / nSegs) * Math.PI * 2;
    out.push(
      cx + Math.cos(a0) * r, cy, cz + Math.sin(a0) * r, ...color,
      cx + Math.cos(a1) * r, cy, cz + Math.sin(a1) * r, ...color
    );
  }
  return out;
}

export function starVisualColor(tempK) {
  const t = clamp((Number(tempK) || 5778) / 10000, 0.25, 1.5);
  if (t < 0.4) return [1.0, 0.56, 0.30];
  if (t < 0.65) return [1.0, 0.88, 0.64];
  if (t < 0.95) return [0.95, 0.96, 1.0];
  return [0.66, 0.82, 1.0];
}

export function buildProbeStandOffPosM(body) {
  const bp = bodyPositionM(body);
  const rM = Number(body?.radiusM);
  const standOff = Math.max(Number.isFinite(rM) && rM > 0 ? rM * 2.5 : 0, 2.0e7);
  // Position probe perpendicular to the star->body vector for dramatic side-lit planet backdrop
  const rLen = Math.hypot(bp[0], bp[2]);
  if (rLen > 1e5) {
    const perpX = -bp[2] / rLen;
    const perpZ = bp[0] / rLen;
    return [bp[0] + perpX * standOff, bp[1] + standOff * 0.08, bp[2] + perpZ * standOff];
  }
  return [bp[0] + standOff, bp[1], bp[2]];
}

/**
 * Computes logarithmic camera span [log10 m] framing a star system's inner/outer
 * Kopparapu Habitable Zone rings across ~65% of the viewport.
 */
export function computeHabitableZoneFramingLog10Span(hz) {
  const outerAu = Math.max(0.05, Number(hz?.outerAu) || 1.0);
  return clamp(Math.log10(outerAu * AU_M * 3.2), 9.8, 14.2);
}

/**
 * Pure aggregator building the Von Neumann Sagan-Kardashev colony snapshot
 * from live probe, child fleet, PeerCompute CRDT, and exploration survey state.
 */
export function buildColonySnapshot({
  probePowerW = 0,
  childProbes = [],
  netSnap = {},
  peakHarvestedKg = 0,
  inventoryMassKg = 0,
  discoveredAssays = [],
  exploredBodyKeys = [],
  landedBodyKeys = []
} = {}) {
  const sizeOf = (v) => (v instanceof Set ? v.size : (Array.isArray(v) ? v.length : 0));
  return computeColonyProgression({
    probePowerW,
    childProbeCount: Array.isArray(childProbes) ? childProbes.length : 0,
    structureCount: Object.keys(netSnap?.structures || {}).length,
    claimedSystemCount: Object.keys(netSnap?.claims || {}).length,
    activePeerCount: netSnap?.activePeerCount || 0,
    harvestedKg: Math.max(Number(peakHarvestedKg) || 0, Number(inventoryMassKg) || 0),
    assayCount: Math.max(sizeOf(discoveredAssays), Object.keys(netSnap?.assays || {}).length),
    exploredCount: sizeOf(exploredBodyKeys),
    landedCount: sizeOf(landedBodyKeys)
  });
}

/**
 * Pure snapshot builder backing `window.__manifestDestiny.getState()`, keeping
 * `src/main.js` focused on runtime orchestration and enabling direct unit tests.
 */
export function buildDebugStateSnapshot({
  smState,
  cosmologyState,
  nebulaState = null,
  systemSummary = null,
  activeGalaxyId = null,
  coolingProgress = 0,
  inspectionState = null,
  probeState = null,
  telemetry = null,
  inventorySnap = null,
  workshopParts = 0,
  workshopPhysicsPlaying = false,
  workshopPhysicsTelemetry = null,
  bodies = [],
  netSnap = {},
  childProbes = [],
  peakHarvestedKg = 0,
  inventoryMassKg = 0,
  discoveredAssays = [],
  exploredBodyKeys = [],
  landedBodyKeys = [],
  mission = null
} = {}) {
  const safeProbe = probeState || {};
  const transferProgress = safeProbe.transferPlan
    ? clamp(safeProbe.transferPlan.elapsedS / Math.max(0.1, safeProbe.transferPlan.durationS), 0, 1)
    : 0;
  return {
    sm: smState,
    cosmology: cosmologyState,
    nebula: nebulaState || null,
    system: systemSummary || null,
    activeGalaxy: activeGalaxyId || null,
    coolingProgress: coolingProgress ?? 0,
    inspection: inspectionState,
    probe: {
      ...safeProbe,
      posM: Array.isArray(safeProbe.posM) ? [...safeProbe.posM] : [0, 0, 0],
      velMS: Array.isArray(safeProbe.velMS) ? [...safeProbe.velMS] : [0, 0, 0],
      autopilotApproach: Boolean(safeProbe.autopilotApproach),
      transferProgress
    },
    orbitalTelemetry: telemetry?.orbitalTelemetry || null,
    inventory: inventorySnap,
    workshopParts,
    workshopPhysicsPlaying,
    workshopPhysicsTelemetry,
    capabilities: telemetry?.capabilities || null,
    localSolarFluxWM2: telemetry?.localSolarFluxWM2 ?? 0,
    eclipse: telemetry?.eclipse || null,
    orbitEclipse: telemetry?.orbitEclipse || null,
    probeThermal: telemetry?.probeThermal || null,
    propulsionBudget: telemetry?.propulsionBudget || null,
    hohmannTransfer: telemetry?.hohmannTransfer || null,
    surfaceAtmoProfile: telemetry?.surfaceAtmoProfile || null,
    surfaceLaunchBudget: telemetry?.surfaceLaunchBudget || null,
    solarRadiationAccel: telemetry?.solarRadiationAccel || null,
    bodiesSummary: (Array.isArray(bodies) ? bodies : []).map((b) => ({
      id: b.id,
      name: b.name || b.id,
      planetClass: b.planetClass || b.kind || '',
      isStar: Boolean(b.isStar),
      radiusKm: Math.round(Number(b.radiusKm) || (Number(b.radiusM) || 0) / 1000),
      surfacePressurePa: Math.round(Number(b.surfacePressurePa) || 0),
      tempK: Math.round(Number(b.tempK) || 0)
    })),
    net: netSnap,
    colony: buildColonySnapshot({
      probePowerW: telemetry?.capabilities?.powerW || 0,
      childProbes,
      netSnap,
      peakHarvestedKg,
      inventoryMassKg,
      discoveredAssays,
      exploredBodyKeys,
      landedBodyKeys
    }),
    discoveredAssays: Array.isArray(discoveredAssays) ? [...discoveredAssays] : [],
    mission
  };
}
