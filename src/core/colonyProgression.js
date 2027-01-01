// First-principles Von Neumann Civilization & Sagan-Kardashev progression metrics.
// Computes real total controlled power (probe reactor + autonomous child fleet +
// deployed orbital/surface beacons + claimed star systems) and maps it onto the
// continuous Sagan-Kardashev scale: K = (log10(P_W) - 6) / 10.

export function formatPowerW(watts) {
  const p = Number(watts);
  if (!Number.isFinite(p) || p <= 0) return '0 W';
  if (p >= 1e15) return `${(p / 1e15).toFixed(2)} PW`;
  if (p >= 1e12) return `${(p / 1e12).toFixed(2)} TW`;
  if (p >= 1e9) return `${(p / 1e9).toFixed(2)} GW`;
  if (p >= 1e6) return `${(p / 1e6).toFixed(2)} MW`;
  if (p >= 1e3) return `${(p / 1e3).toFixed(1)} kW`;
  return `${Math.round(p)} W`;
}

export function computeColonyProgression({
  probePowerW = 50_000,
  childProbeCount = 0,
  structureCount = 0,
  claimedSystemCount = 0,
  activePeerCount = 1,
  harvestedKg = 0,
  assayCount = 0,
  exploredCount = 0,
  landedCount = 0
} = {}) {
  const baseW = Math.max(1e4, Number(probePowerW) || 50_000);
  const children = Math.max(0, Math.floor(Number(childProbeCount) || 0));
  const structs = Math.max(0, Math.floor(Number(structureCount) || 0));
  const claims = Math.max(0, Math.floor(Number(claimedSystemCount) || 0));
  const peers = Math.max(1, Math.floor(Number(activePeerCount) || 1));
  const oreKg = Math.max(0, Number(harvestedKg) || 0);
  const assays = Math.max(0, Math.floor(Number(assayCount) || 0));
  const explored = Math.max(0, Math.floor(Number(exploredCount) || 0));
  const landed = Math.max(0, Math.floor(Number(landedCount) || 0));

  const totalPowerW = baseW + children * 120_000 + structs * 450_000 + claims * 2_500_000;
  const kardashevIndex = Number(Math.max(0, (Math.log10(Math.max(1e4, totalPowerW)) - 6) / 10).toFixed(3));

  let tierLabel = 'Seed Probe';
  let tierIndex = 1;
  if (claims >= 3 || (children >= 4 && structs >= 3)) {
    tierLabel = 'Interstellar Wavefront';
    tierIndex = 5;
  } else if (children >= 2) {
    tierLabel = 'Self-Replicating Swarm';
    tierIndex = 4;
  } else if (structs >= 2 || claims >= 2) {
    tierLabel = 'Planetary Outpost Network';
    tierIndex = 3;
  } else if (oreKg >= 5000 || structs >= 1 || claims >= 1) {
    tierLabel = 'Orbital Harvester';
    tierIndex = 2;
  }

  return Object.freeze({
    totalPowerW,
    powerLabel: formatPowerW(totalPowerW),
    kardashevIndex,
    tierIndex,
    tierLabel,
    childProbeCount: children,
    structureCount: structs,
    claimedSystemCount: claims,
    activePeerCount: peers,
    harvestedKg: oreKg,
    assayCount: assays,
    exploredCount: explored,
    landedCount: landed
  });
}
