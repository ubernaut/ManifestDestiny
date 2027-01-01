// Pure DOM-free session helper utilities extracted from src/main.js.
import { AU_M } from './universeConstants.js';
import { clamp } from './deterministicRng.js';
import { bodyPositionM } from '../sim/probePhysics.js';
import { computeColonyProgression } from './colonyProgression.js';

export function buildTrueScaleOrbitRingVerts(radiusChart, color = [0.35, 0.58, 0.92, 0.34], segs = 128, center = [0, 0, 0]) {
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

export function starVisualColor(tempK) {
  const t = clamp((Number(tempK) || 5778) / 10000, 0.25, 1.5);
  if (t < 0.4) return [1.0, 0.56, 0.30];
  if (t < 0.65) return [1.0, 0.88, 0.64];
  if (t < 0.95) return [0.95, 0.96, 1.0];
  return [0.66, 0.82, 1.0];
}

export function buildProbeStandOffPosM(body) {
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
