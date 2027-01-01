// Autonomous self-replicating Child Von Neumann Probe fleet manager.
// Every fabricated `child-vnprobe-replica` flies autonomously between ore bodies
// in the active star system and harvests exact mass-conserving elements into the
// player's shared cargo bay (respecting finite node depletion and capacity).
import { bodyMassKg, bodyPositionM, bodyRadiusM, stepResourceHarvesting } from './probePhysics.js';

function isNodeDepleted(body, depletionsKg) {
  if (!body || !depletionsKg) return false;
  const nodeCap = Math.max(1e6, bodyMassKg(body) * 1e-9);
  const alreadyDepleted = Math.max(0, Number(depletionsKg[body.id]) || 0);
  return (nodeCap - alreadyDepleted) <= 1e-6;
}

export function createChildProbeFleet() {
  const probes = [];
  let seq = 1;

  function spawnChildProbe({
    id = null,
    systemId = 'sys',
    posM = [0, 0, 0],
    targetBodyId = null,
    miningRateKgS = 165,
    harvestedTotalKg = 0
  } = {}) {
    if (typeof id === 'string') {
      const m = /^child-(\d+)$/.exec(id);
      if (m) seq = Math.max(seq, Number(m[1]) + 1);
    }
    const unit = {
      id: id || `child-${seq++}`,
      systemId,
      posM: [Number(posM[0]) || 0, Number(posM[1]) || 0, Number(posM[2]) || 0],
      velMS: [0, 0, 0],
      targetBodyId,
      miningRateKgS: Math.max(40, Number(miningRateKgS) || 165),
      beamActive: false,
      harvestedTotalKg: Math.max(0, Number(harvestedTotalKg) || 0),
      lastHarvestRateKgS: 0,
      distanceToTargetM: Infinity,
      autopilotApproach: true
    };
    probes.push(unit);
    return unit;
  }

  function pickTargetBody(probe, bodies, depletionsKg = null) {
    if (!Array.isArray(bodies) || bodies.length === 0) return null;
    const isHarvestable = (b) => Boolean(b && !b.isStar && b.elementalProfile);
    if (probe.targetBodyId) {
      const existing = bodies.find((b) => b.id === probe.targetBodyId && isHarvestable(b));
      if (existing && !isNodeDepleted(existing, depletionsKg)) return existing;
    }
    const nonStars = bodies.filter(isHarvestable);
    if (nonStars.length === 0) return null;
    const activeClusters = nonStars.filter((b) => b.isCluster && !isNodeDepleted(b, depletionsKg));
    const activeAny = nonStars.filter((b) => !isNodeDepleted(b, depletionsKg));
    const pool = activeClusters.length > 0 ? activeClusters : (activeAny.length > 0 ? activeAny : nonStars);
    let best = pool[0];
    let bestD = Infinity;
    for (const b of pool) {
      const bp = bodyPositionM(b);
      const d = Math.hypot(bp[0] - probe.posM[0], bp[1] - probe.posM[1], bp[2] - probe.posM[2]);
      if (d < bestD) { bestD = d; best = b; }
    }
    probe.targetBodyId = best.id;
    return best;
  }

  function stepFleet(systemId, bodies, inventory, depletionsKg, dtS, {
    harvestRangeM = 2.5e10,
    transferSpeedMS = 6e9,
    onBodyDepleted = null
  } = {}) {
    const dt = Math.max(0, Math.min(2.0, Number(dtS) || 0));
    if (dt <= 0) return 0;
    let extractedTotal = 0;

    for (const p of probes) {
      if (p.systemId !== systemId) {
        p.beamActive = false;
        p.lastHarvestRateKgS = 0;
        p.velMS = [0, 0, 0];
        continue;
      }
      const target = pickTargetBody(p, bodies, depletionsKg);
      if (!target) {
        p.beamActive = false;
        p.lastHarvestRateKgS = 0;
        p.velMS = [0, 0, 0];
        continue;
      }
      const tp = bodyPositionM(target);
      const standOff = Math.max(bodyRadiusM(target) * 2.4, 2.5e7);
      const dx = tp[0] - p.posM[0];
      const dy = tp[1] - p.posM[1];
      const dz = tp[2] - p.posM[2];
      const dist = Math.hypot(dx, dy, dz);

      if (dist > standOff) {
        const move = Math.min(dist - standOff, transferSpeedMS * dt);
        const inv = 1.0 / Math.max(1e-6, dist);
        const speedStep = move / dt;
        p.posM[0] += dx * inv * move;
        p.posM[1] += dy * inv * move;
        p.posM[2] += dz * inv * move;
        p.velMS = [dx * inv * speedStep, dy * inv * speedStep, dz * inv * speedStep];
      } else {
        p.velMS = [0, 0, 0];
      }

      const surfDist = Math.max(0, Math.hypot(tp[0] - p.posM[0], tp[1] - p.posM[1], tp[2] - p.posM[2]) - bodyRadiusM(target));
      p.distanceToTargetM = surfDist;

      if (surfDist <= harvestRangeM && target.elementalProfile) {
        const res = stepResourceHarvesting(
          p,
          target,
          target.elementalProfile,
          inventory,
          { miningRateKgS: p.miningRateKgS },
          dt,
          { harvestRangeM, depletionsKg }
        );
        p.beamActive = res.ok;
        if (!res.ok) p.lastHarvestRateKgS = 0;
        extractedTotal += res.extractedKg;
        if (res.reason === 'node-depleted') {
          p.targetBodyId = null;
        }
        if (res.extractedKg > 0 && depletionsKg && typeof onBodyDepleted === 'function') {
          onBodyDepleted(target.id, depletionsKg[target.id]);
        }
      } else {
        p.beamActive = false;
        p.lastHarvestRateKgS = 0;
      }
    }
    return extractedTotal;
  }

  function assignFleetTarget(systemId, targetBodyId) {
    let count = 0;
    for (const p of probes) {
      if (p.systemId !== systemId) continue;
      p.targetBodyId = targetBodyId || null;
      count += 1;
    }
    return count;
  }

  function listProbes(systemId = null) {
    return systemId ? probes.filter((p) => p.systemId === systemId) : [...probes];
  }

  function getFleetSummary(systemId = null) {
    const active = listProbes(systemId);
    const totalHarvestRateKgS = active.reduce(
      (s, p) => s + (p.beamActive ? (Number(p.lastHarvestRateKgS) || Number(p.miningRateKgS) || 0) : 0),
      0
    );
    let assignedTargetId = null;
    if (active.length > 0 && active[0].targetBodyId) {
      const candidate = active[0].targetBodyId;
      if (active.every((p) => p.targetBodyId === candidate)) assignedTargetId = candidate;
    }
    return Object.freeze({
      count: active.length,
      activeMiners: active.filter((p) => p.beamActive).length,
      totalFleetHarvestedKg: active.reduce((s, p) => s + p.harvestedTotalKg, 0),
      totalHarvestRateKgS,
      assignedTargetId
    });
  }

  return Object.freeze({
    spawnChildProbe,
    assignFleetTarget,
    stepFleet,
    listProbes,
    getFleetSummary
  });
}
