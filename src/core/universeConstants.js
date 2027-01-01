// Shared first-principles cosmological & 40-OOM scale constants grounded directly
// in ULG2's `cosmicEpochState.js` (Planck 2018 flat ΛCDM Friedmann cosmology).
import {
  COSMO_H0_KM_S_MPC,
  COSMO_H0_PER_GYR,
  COSMO_OMEGA_B,
  COSMO_OMEGA_L,
  COSMO_OMEGA_M,
  COSMO_OMEGA_R,
  T_CMB_TODAY_K,
  computeCosmicAgeGyr,
  evaluateCosmicEpochState,
  evaluateCosmicIonizationFraction,
  hubbleDimensionlessE
} from '@ulg/src/runtime/astrophysics/cosmicEpochState.js';
import {
  WORKSHOP_SCALE_MAX_M,
  WORKSHOP_SCALE_MIN_M
} from '@ulg/src/runtime/unified/workshopUrlState.js';

export const UNIVERSE_ID = 'manifest-destiny-prime-v1';
export const UNIVERSE_SEED = 20270101;
export const TARGET_UNIVERSE_AGE_GYR = 16.0;

// Recombination (z ≈ 1100, T_CMB ≈ 3000 K) and FLRW TreePM structure start (z ≈ 21.2)
export const BIG_BANG_START_SCALE_FACTOR = 0.000909;
export const TREEEPM_START_SCALE_FACTOR = 0.045;

// Exact SI astronomical constants
export const AU_M = 1.495978707e11;
export const G_SI = 6.67430e-11;
export const M_SUN_KG = 1.98847e30;
export const M_EARTH_KG = 5.9722e24;
export const R_SUN_M = 6.957e8;
export const R_EARTH_M = 6.371e6;
export const LY_M = 9.4607304725808e15;
export const PC_M = 3.085677581491367e16;
export const KPC_M = 3.085677581491367e19;
export const MPC_M = 3.085677581491367e22;
export const C_LIGHT_MS = 299_792_458;

// 40-OOM Workshop scale anchors (meters)
export const SCALE_BANDS_M = Object.freeze({
  min: WORKSHOP_SCALE_MIN_M, // 1e-15 m (1 fm)
  workshop: 2.0,             // 2 m bench scale
  probe: 4.0,                // 4 m VNProbe hull scale
  asteroid: 2.5e3,           // 2.5 km rubble-pile/asteroid scale
  planet: 1.5e7,             // 15 Mm planetary horizon
  system: 4.0e12,            // ~26.7 AU star system span
  stellar: 9.46e15,          // 1 ly molecular cloud / stellar nursery
  galaxy: 1.0e21,            // ~32 kpc spiral galaxy span
  cosmicWeb: WORKSHOP_SCALE_MAX_M // 1e25 m (~324 Mpc)
});

/**
 * Inverts ULG2's exact flat ΛCDM Gauss-Legendre Friedmann age integral
 * `t(a) = (1 / H_0) ∫_0^a da' / (a' E(a'))` via bisection to find `a`
 * such that `computeCosmicAgeGyr(a) == targetGyr` within `< 1e-6 Gyr`.
 */
export function solveScaleFactorForAgeGyr(targetGyr = TARGET_UNIVERSE_AGE_GYR, toleranceGyr = 1e-7) {
  const goal = Math.max(0.001, Math.min(40.0, Number(targetGyr) || TARGET_UNIVERSE_AGE_GYR));
  let lo = 1e-5;
  let hi = 4.0;
  // Expand upper bracket if ever needed (cosmicEpochState clamps internal aTarget at 4.0)
  for (let iter = 0; iter < 64; iter += 1) {
    const mid = 0.5 * (lo + hi);
    const age = computeCosmicAgeGyr(mid);
    if (Math.abs(age - goal) <= toleranceGyr) return mid;
    if (age < goal) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return 0.5 * (lo + hi);
}

/**
 * Computes CMB blackbody temperature T_CMB(a) = T_0 / a (Kelvin).
 */
export function cmbTemperatureAtScaleFactorK(scaleFactorA) {
  const a = Math.max(1e-6, Number(scaleFactorA) || 1.0);
  return T_CMB_TODAY_K / a;
}

/**
 * Evaluates flat ΛCDM Friedmann expansion dynamics at scale factor `a`:
 *   H(a) = H_0 E(a)  [km/s/Mpc]
 *   q(a) = (Ω_r / a⁴ + 0.5 Ω_m / a³ - Ω_Λ) / E(a)²
 */
export function computeFriedmannDynamicsAtScaleFactor(scaleFactorA) {
  const a = Math.max(1e-6, Number(scaleFactorA) || 1.0);
  const a2 = a * a;
  const a3 = a2 * a;
  const a4 = a3 * a;
  const eVal = hubbleDimensionlessE(a);
  const e2 = Math.max(1e-12, eVal * eVal);
  const hubbleKmSMpc = COSMO_H0_KM_S_MPC * eVal;
  const decelerationQ = (COSMO_OMEGA_R / a4 + 0.5 * COSMO_OMEGA_M / a3 - COSMO_OMEGA_L) / e2;
  const redshiftZ = (1.0 / a) - 1.0;
  const expansionRegime = decelerationQ < 0 ? 'Λ-Accelerating' : 'Gravity-Decelerating';
  return Object.freeze({
    scaleFactorA: a,
    redshiftZ,
    hubbleKmSMpc,
    decelerationQ,
    expansionRegime
  });
}

export const SCALE_FACTOR_AT_16_GYR = solveScaleFactorForAgeGyr(TARGET_UNIVERSE_AGE_GYR);
export const REDSHIFT_AT_16_GYR = (1.0 / SCALE_FACTOR_AT_16_GYR) - 1.0;
export const COSMIC_STATE_AT_16_GYR = Object.freeze(
  evaluateCosmicEpochState({
    redshiftZ: REDSHIFT_AT_16_GYR
  })
);

export {
  COSMO_H0_KM_S_MPC,
  COSMO_H0_PER_GYR,
  COSMO_OMEGA_B,
  COSMO_OMEGA_L,
  COSMO_OMEGA_M,
  COSMO_OMEGA_R,
  T_CMB_TODAY_K,
  computeCosmicAgeGyr,
  evaluateCosmicEpochState,
  evaluateCosmicIonizationFraction,
  hubbleDimensionlessE
};
