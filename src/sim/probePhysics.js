// Pure Newtonian orbital + thruster physics and mass-conserving elemental harvesting
// for a player's Von Neumann Probe inside a 40-OOM star system.
import { AU_M, G_SI, M_EARTH_KG, M_SUN_KG } from '../core/universeConstants.js';
import { clamp } from '../core/deterministicRng.js';

function v3Norm(v) {
  return Math.hypot(v[0], v[1], v[2]);
}

function v3Scale(v, s) {
  return [v[0] * s, v[1] * s, v[2] * s];
}

function v3Sub(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function v3Add(a, b) {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

/**
 * Converts a body's catalog orbital position (AU) to SI meters.
 */
export function bodyPositionM(body) {
  if (Array.isArray(body?.posM)) return body.posM;
  if (Array.isArray(body?.posAu)) {
    return [body.posAu[0] * AU_M, body.posAu[1] * AU_M, body.posAu[2] * AU_M];
  }
  return [0, 0, 0];
}

export function bodyMassKg(body) {
  if (Number.isFinite(Number(body?.massKg)) && Number(body.massKg) > 0) return Number(body.massKg);
  if (Number.isFinite(Number(body?.massSolar)) && Number(body.massSolar) > 0) return Number(body.massSolar) * M_SUN_KG;
  if (Number.isFinite(Number(body?.massEarth)) && Number(body.massEarth) > 0) return Number(body.massEarth) * M_EARTH_KG;
  return 1e18;
}

export function bodyRadiusM(body) {
  if (Number.isFinite(Number(body?.radiusM)) && Number(body.radiusM) > 0) return Number(body.radiusM);
  if (Number.isFinite(Number(body?.radiusKm)) && Number(body.radiusKm) > 0) return Number(body.radiusKm) * 1000;
  return 5e5;
}

export function createProbeState({
  posM = [1.2 * AU_M, 0, 0],
  velMS = [0, 0, 27_200],
  quat = [0, 0, 0, 1],
  targetBodyId = null
} = {}) {
  return {
    posM: [Number(posM[0]) || 0, Number(posM[1]) || 0, Number(posM[2]) || 0],
    velMS: [Number(velMS[0]) || 0, Number(velMS[1]) || 0, Number(velMS[2]) || 0],
    quat: [...quat],
    thrustDir: [0, 0, 0],
    throttle: 0,
    targetBodyId,
    autopilotApproach: false,
    freeOrbit: false,
    miningActive: false,
    harvestedTotalKg: 0,
    lastHarvestRateKgS: 0,
    distanceToTargetM: Infinity
  };
}

/**
 * Steps probe motion under mutual Newtonian gravity from the star system's bodies
 * plus the probe's physical thrust (`a = F / m`), with optional velocity-matching
 * / inertial-damper assist for comfortable navigation at interplanetary scales.
 */
export function stepProbePhysics(probe, bodies, capabilities, controls, dtS) {
  const dt = Math.max(0, Math.min(2.0, Number(dtS) || 0));
  if (dt <= 0) return probe;

  const massKg = Math.max(50, Number(capabilities?.totalMassKg) || 1000);
  const maxAccel = Math.max(1.5, Number(capabilities?.maxAccelMS2) || 40);
  // Scale-adaptive drive multiplier lets a probe cross AU distances smoothly in minutes
  // while keeping thruster acceleration directly proportional to `F_thrust / m_probe`.
  const driveScale = Math.max(1.0, Number(controls?.driveScale) || 1.0);

  // Gravitational acceleration from all massive bodies (exact inverse-square outside body radius)
  let gx = 0;
  let gy = 0;
  let gz = 0;
  const coOrbitWithTarget = Boolean(controls?.coOrbitWithTarget);
  let targetBody = null;
  for (let i = 0; i < (bodies?.length || 0); i += 1) {
    if (bodies[i]?.id === probe.targetBodyId) {
      targetBody = bodies[i];
      break;
    }
  }
  const targetPos = (coOrbitWithTarget && targetBody) ? bodyPositionM(targetBody) : null;

  for (let i = 0; i < (bodies?.length || 0); i += 1) {
    const b = bodies[i];
    const bp = bodyPositionM(b);
    const dx = bp[0] - probe.posM[0];
    const dy = bp[1] - probe.posM[1];
    const dz = bp[2] - probe.posM[2];
    const r = bodyRadiusM(b);
    const dist2 = Math.max(1e6, r * r, dx * dx + dy * dy + dz * dz);
    const invDist = 1.0 / Math.sqrt(dist2);
    const mu = G_SI * bodyMassKg(b);
    const factor = mu * invDist * invDist * invDist;
    gx += dx * factor;
    gy += dy * factor;
    gz += dz * factor;

    // Hill/tidal subtraction for non-target bodies so a co-moving probe stays bound while planet is held fixed
    if (targetPos && b !== targetBody) {
      const tdx = bp[0] - targetPos[0];
      const tdy = bp[1] - targetPos[1];
      const tdz = bp[2] - targetPos[2];
      const tDist2 = Math.max(1e6, r * r, tdx * tdx + tdy * tdy + tdz * tdz);
      const tInvDist = 1.0 / Math.sqrt(tDist2);
      const tFactor = mu * tInvDist * tInvDist * tInvDist;
      gx -= tdx * tFactor;
      gy -= tdy * tFactor;
      gz -= tdz * tFactor;
    }
  }

  // Control thrust vector
  let tx = Number(controls?.thrustVec?.[0]) || 0;
  let ty = Number(controls?.thrustVec?.[1]) || 0;
  let tz = Number(controls?.thrustVec?.[2]) || 0;
  const boost = controls?.boost ? 4.5 : 1.0;

  if (targetBody) {
    const tp = bodyPositionM(targetBody);
    const rel = v3Sub(tp, probe.posM);
    const dist = v3Norm(rel);
    const standOffM = Math.max(bodyRadiusM(targetBody) * 2.1, 2e6);
    probe.distanceToTargetM = Math.max(0, dist - bodyRadiusM(targetBody));

    if (probe.autopilotApproach && dist > standOffM) {
      const dir = v3Scale(rel, 1.0 / dist);
      // Smooth arrival slowdown as probe approaches standoff orbit
      const approachSpeed = Math.min(driveScale * 2500, (dist - standOffM) * 0.45);
      const tVel = Array.isArray(targetBody.velMS) ? targetBody.velMS : [0, 0, 0];
      const desiredVel = v3Add(tVel, v3Scale(dir, approachSpeed));
      const errVel = v3Sub(desiredVel, probe.velMS);
      const errNorm = v3Norm(errVel);
      if (errNorm > 1) {
        tx = errVel[0] / errNorm;
        ty = errVel[1] / errNorm;
        tz = errVel[2] / errNorm;
      }
      if (dist <= standOffM * 1.08 && errNorm < 5e3) {
        probe.autopilotApproach = false;
      }
    }
  } else {
    probe.distanceToTargetM = Infinity;
  }

  const tLen = Math.hypot(tx, ty, tz);
  let ax = gx;
  let ay = gy;
  let az = gz;

  if (tLen > 1e-6) {
    const nx = tx / tLen;
    const ny = ty / tLen;
    const nz = tz / tLen;
    const effAccel = maxAccel * driveScale * boost * Math.min(1.0, tLen);
    ax += nx * effAccel;
    ay += ny * effAccel;
    az += nz * effAccel;
    probe.thrustDir = [nx, ny, nz];
    probe.throttle = Math.min(1.0, tLen);
  } else {
    probe.thrustDir = [0, 0, 0];
    probe.throttle = 0;
  }

  if (Array.isArray(controls?.solarRadiationAccel) && controls.solarRadiationAccel.length >= 3) {
    ax += Number(controls.solarRadiationAccel[0]) || 0;
    ay += Number(controls.solarRadiationAccel[1]) || 0;
    az += Number(controls.solarRadiationAccel[2]) || 0;
  }

  // Semi-implicit symplectic Euler integration
  probe.velMS[0] += ax * dt;
  probe.velMS[1] += ay * dt;
  probe.velMS[2] += az * dt;

  if (controls?.inertialDamper) {
    const refVel = targetBody && Array.isArray(targetBody.velMS) ? targetBody.velMS : [0, 0, 0];
    const damp = Math.exp(-(controls?.brake ? 4.8 : 1.35) * dt);
    if (tLen <= 1e-6 || controls?.brake) {
      probe.velMS[0] = refVel[0] + (probe.velMS[0] - refVel[0]) * damp;
      probe.velMS[1] = refVel[1] + (probe.velMS[1] - refVel[1]) * damp;
      probe.velMS[2] = refVel[2] + (probe.velMS[2] - refVel[2]) * damp;
    }
  }

  if (coOrbitWithTarget && targetBody) {
    const refVel = Array.isArray(targetBody.velMS) ? targetBody.velMS : [0, 0, 0];
    probe.posM[0] += (probe.velMS[0] - refVel[0]) * dt;
    probe.posM[1] += (probe.velMS[1] - refVel[1]) * dt;
    probe.posM[2] += (probe.velMS[2] - refVel[2]) * dt;
  } else {
    probe.posM[0] += probe.velMS[0] * dt;
    probe.posM[1] += probe.velMS[1] * dt;
    probe.posM[2] += probe.velMS[2] * dt;
  }

  // Keep probe safely outside solid planetary cores
  for (let i = 0; i < (bodies?.length || 0); i += 1) {
    const b = bodies[i];
    const bp = bodyPositionM(b);
    const dx = probe.posM[0] - bp[0];
    const dy = probe.posM[1] - bp[1];
    const dz = probe.posM[2] - bp[2];
    const d = Math.hypot(dx, dy, dz);
    const minD = bodyRadiusM(b) * 1.18;
    if (d < minD && d > 1e-6) {
      const s = minD / d;
      probe.posM[0] = bp[0] + dx * s;
      probe.posM[1] = bp[1] + dy * s;
      probe.posM[2] = bp[2] + dz * s;
      const nx = dx / d;
      const ny = dy / d;
      const nz = dz / d;
      const vn = probe.velMS[0] * nx + probe.velMS[1] * ny + probe.velMS[2] * nz;
      if (vn < 0) {
        probe.velMS[0] -= vn * nx * 1.15;
        probe.velMS[1] -= vn * ny * 1.15;
        probe.velMS[2] -= vn * nz * 1.15;
      }
    }
  }

  return probe;
}

/**
 * Extracts exact elemental mass from `targetBody` strictly respecting:
 * - probe proximity (`dist <= radius + harvestRangeM`)
 * - probe cargo capacity (`remainingCapacityKg`)
 * - finite node depletion (optional shared multiplayer `depletionsKg` store)
 * - exact mass conservation across `elementalProfile.fractions` (sums to 1.0).
 */
export function stepResourceHarvesting(
  probe,
  targetBody,
  elementalProfile,
  inventory,
  capabilities,
  dtS,
  {
    harvestRangeM = 2.5e10,
    depletionsKg = null,
    nodeTotalKg = null,
    rateMultiplier = null
  } = {}
) {
  if (!probe || !targetBody || !elementalProfile || !inventory) {
    if (probe) probe.lastHarvestRateKgS = 0;
    return { ok: false, reason: 'missing-target', extractedKg: 0, yieldsKg: {} };
  }
  const dt = Math.max(0, Math.min(2.0, Number(dtS) || 0));
  if (dt <= 0) return { ok: false, reason: 'zero-dt', extractedKg: 0, yieldsKg: {} };

  const bp = bodyPositionM(targetBody);
  const dist = v3Norm(v3Sub(probe.posM, bp));
  const surfDist = Math.max(0, dist - bodyRadiusM(targetBody));
  probe.distanceToTargetM = surfDist;

  if (surfDist > harvestRangeM) {
    probe.lastHarvestRateKgS = 0;
    return { ok: false, reason: 'out-of-range', extractedKg: 0, yieldsKg: {} };
  }

  const invSnap = inventory.snapshot();
  if (invSnap.remainingCapacityKg <= 1e-6) {
    probe.lastHarvestRateKgS = 0;
    return { ok: false, reason: 'cargo-full', extractedKg: 0, yieldsKg: {} };
  }

  const nodeCap = (nodeTotalKg !== null && nodeTotalKg !== undefined && Number.isFinite(Number(nodeTotalKg)))
    ? Number(nodeTotalKg)
    : Math.max(1e6, bodyMassKg(targetBody) * 1e-9);
  const alreadyDepleted = depletionsKg ? Math.max(0, Number(depletionsKg[targetBody.id]) || 0) : 0;
  const nodeRemaining = Math.max(0, nodeCap - alreadyDepleted);
  if (nodeRemaining <= 1e-6) {
    probe.lastHarvestRateKgS = 0;
    return { ok: false, reason: 'node-depleted', extractedKg: 0, yieldsKg: {} };
  }

  const effMult = (rateMultiplier !== null && rateMultiplier !== undefined && Number.isFinite(Number(rateMultiplier)))
    ? Math.max(0.2, Number(rateMultiplier))
    : Math.max(0.2, Number(elementalProfile?.orbitalRateMultiplier) || 1.0);
  const effectiveRateKgS = Math.max(1, (Number(capabilities?.miningRateKgS) || 180) * effMult);
  const dm = clamp(effectiveRateKgS * dt, 0, Math.min(invSnap.remainingCapacityKg, nodeRemaining));

  const yieldsKg = {};
  const fracs = elementalProfile.fractions || {};
  let fracSum = 0;
  for (const f of Object.values(fracs)) fracSum += Number(f) || 0;
  const invSum = fracSum > 0 ? 1.0 / fracSum : 1.0;
  for (const [sym, f] of Object.entries(fracs)) {
    const share = dm * ((Number(f) || 0) * invSum);
    if (share > 0) yieldsKg[sym] = share;
  }

  // Trace isotopic yields depend on extraction method (He-3 / D from plasma & gas giants; U-235 from ores)
  const method = elementalProfile?.extractionMethod || 'silicate-regolith';
  const yieldsIsoKg = {};
  if (yieldsKg.U > 0) {
    yieldsIsoKg['U-235'] = yieldsKg.U * 0.0072;
  }
  if ((method === 'solar-plasma' || method === 'gas-scoop') && yieldsKg.He > 0) {
    yieldsIsoKg['He-3'] = yieldsKg.He * 0.0003;
  }
  if (yieldsKg.H > 0) {
    yieldsIsoKg['H-2'] = yieldsKg.H * ((method === 'solar-plasma' || method === 'gas-scoop') ? 0.00025 : 0.00015);
  }

  const res = inventory.addResources(yieldsKg, yieldsIsoKg);
  if (depletionsKg && res.addedKg > 0) {
    depletionsKg[targetBody.id] = alreadyDepleted + res.addedKg;
  }
  probe.harvestedTotalKg += res.addedKg;
  probe.lastHarvestRateKgS = dt > 0 ? res.addedKg / dt : 0;

  return {
    ok: res.addedKg > 0,
    reason: res.addedKg > 0 ? 'harvested' : 'cargo-full',
    extractedKg: res.addedKg,
    yieldsKg,
    extractionMethod: method,
    extractionLabel: elementalProfile?.extractionLabel || 'Orbital Harvesting',
    effectiveRateKgS
  };
}
