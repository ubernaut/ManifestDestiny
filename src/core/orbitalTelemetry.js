// First-principles two-body Keplerian orbital telemetry for VNProbe relative to a target body.
// Pure DOM-free module suitable for HUD telemetry, autopilot diagnostics, and Node unit tests.
export const G_SI = 6.67430e-11;

/**
 * Computes instantaneous circular/escape velocities, local gravitational acceleration,
 * altitude, relative speed, and bound-vs-escape orbital regime for `probeState` around `targetBody`.
 */
export function computeProbeOrbitalTelemetry(probeState, targetBody) {
  if (!probeState || !targetBody) return null;
  const massKg = Number(targetBody.massKg) || 0;
  const radiusM = Math.max(0, Number(targetBody.radiusM) || 0);
  if (massKg <= 0 || !Number.isFinite(massKg)) return null;

  const pPos = Array.isArray(probeState.posM) ? probeState.posM : [0, 0, 0];
  const bPos = Array.isArray(targetBody.posM) ? targetBody.posM : [0, 0, 0];
  const pVel = Array.isArray(probeState.velMS) ? probeState.velMS : [0, 0, 0];
  const bVel = Array.isArray(targetBody.velMS) ? targetBody.velMS : [0, 0, 0];

  const distM = Math.hypot(
    (Number(pPos[0]) || 0) - (Number(bPos[0]) || 0),
    (Number(pPos[1]) || 0) - (Number(bPos[1]) || 0),
    (Number(pPos[2]) || 0) - (Number(bPos[2]) || 0)
  );
  const rEff = Math.max(radiusM > 0 ? radiusM : 1.0, distM, 1.0);
  const altitudeM = Math.max(0, distM - radiusM);

  const mu = G_SI * massKg;
  const localG = mu / (rEff * rEff);
  const vCircMS = Math.sqrt(mu / rEff);
  const vEscMS = Math.sqrt((2 * mu) / rEff);
  const vRelMS = Math.hypot(
    (Number(pVel[0]) || 0) - (Number(bVel[0]) || 0),
    (Number(pVel[1]) || 0) - (Number(bVel[1]) || 0),
    (Number(pVel[2]) || 0) - (Number(bVel[2]) || 0)
  );
  const regime = vRelMS >= vEscMS ? 'Hyperbolic Escape' : 'Bound Orbit';

  return Object.freeze({
    targetId: targetBody.id || null,
    distM,
    altitudeM,
    localG,
    vCircMS,
    vEscMS,
    vRelMS,
    regime
  });
}
