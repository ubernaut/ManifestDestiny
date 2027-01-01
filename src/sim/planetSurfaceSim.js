// Planetary Surface Landing, Hover/Rover Traversal & Core-Drill Harvesting Simulator.
// Wraps ULG2's real GPU 2-ring terrain clipmap (`createPlanetarySurfaceSessionWebGpu`)
// fed directly by the planet's 1-to-1 SPH local geology patch (`sphSurfacePatch`),
// governed by true local gravity `g`, atmospheric density, and surface mineral enrichment!
import {
  createPlanetarySurfaceSessionWebGpu,
  evaluatePlanetaryTerrainHeight
} from '@ulg/src/runtime/astrophysics/planetarySurfaceVehiclesGpu.js';
import { clamp, hashStringToSeed } from '../core/deterministicRng.js';
import { applySiteMineralEnrichment } from './planetaryGeologyEngine.js';

export function createPlanetSurfaceSim(device, {
  bodySpec = {},
  sphSurfacePatch = null,
  landingSite = null,
  geology = null,
  seed = null
} = {}) {
  const safeSeed = seed || hashStringToSeed(`${bodySpec?.id || 'world'}:${landingSite?.id || 'site'}`);
  const session = createPlanetarySurfaceSessionWebGpu(device, {
    bodySpec,
    sphSurfacePatch,
    landingSite,
    gridN: 65,
    cellSizeM: 9.5,
    particleCount: 512,
    initialVehicle: 'rover',
    seed: safeSeed,
    label: `md-surface-${bodySpec?.id || 'world'}`
  });

  const env = session.env;
  let posX = 0;
  let posZ = 0;
  let velX = 0;
  let velY = 0;
  let velZ = 0;
  let altitudeAglM = 28.0; // Starts in smooth powered retro-burn descent!
  let autoLanding = true;
  let landed = false;
  let drillRequested = false;
  let stepInFlight = false;
  let disposed = false;
  let lastGroundH = env.hasSolidCrust ? evaluatePlanetaryTerrainHeight(0, 0, env) : 0;
  const enrichedProfile = applySiteMineralEnrichment(bodySpec?.elementalProfile, landingSite);

  function step(dtS, controls = {}) {
    if (disposed) return;
    const dt = clamp(Number(dtS) || 0.016, 0.001, 0.05);
    const moveX = Number(controls.strafe) || 0;
    const moveZ = Number(controls.throttle) || 0;
    const thrustUp = Number(controls.ascend) || 0;
    const boost = Boolean(controls.boost);
    const speedMax = boost ? 42.0 : 18.0;
    const g = Math.max(0.05, Number(env.gravityMS2) || 9.81);

    if (moveX !== 0 || moveZ !== 0 || thrustUp > 0.1) {
      autoLanding = false;
    }

    if (autoLanding) {
      // Soft powered retro-burn from 48 m -> 0 m touchdown
      const targetVy = altitudeAglM > 8.0 ? -Math.min(24.0, altitudeAglM * 0.85) : -Math.max(1.8, altitudeAglM * 1.1);
      velY += (targetVy - velY) * Math.min(1, dt * 6.0);
      altitudeAglM += velY * dt;
      if (altitudeAglM <= 0.08) {
        altitudeAglM = 0;
        velY = 0;
        landed = true;
        autoLanding = false;
      }
    } else if (thrustUp > 0.05) {
      landed = false;
      const liftAcc = g * 1.45 + 6.5;
      velY += (liftAcc - g) * dt;
      velY = clamp(velY, -35, 32);
      altitudeAglM = Math.max(0, altitudeAglM + velY * dt);
    } else if (thrustUp < -0.05) {
      velY = Math.max(-28, velY - (g + 8.0) * dt);
      altitudeAglM += velY * dt;
      if (altitudeAglM <= 0) {
        altitudeAglM = 0;
        velY = 0;
        landed = true;
      }
    } else if (!landed) {
      velY -= g * 0.45 * dt;
      altitudeAglM += velY * dt;
      if (altitudeAglM <= 0) {
        altitudeAglM = 0;
        velY = 0;
        landed = true;
      }
    }

    // Horizontal hover/skim traversal across the SPH terrain clipmap
    const drag = Math.exp(-3.4 * dt);
    velX = velX * drag + moveX * speedMax * (1 - drag);
    velZ = velZ * drag + moveZ * speedMax * (1 - drag);
    posX += velX * dt;
    posZ += velZ * dt;

    if (env.hasSolidCrust) {
      lastGroundH = evaluatePlanetaryTerrainHeight(posX, posZ, env);
    }

    if (!stepInFlight) {
      stepInFlight = true;
      session.step({
        dt,
        controls: {
          throttle: moveZ,
          steer: moveX,
          jump: thrustUp > 0.1
        },
        readTelemetry: false
      })
        .catch((err) => {
          if (!disposed) console.warn('[planetSurfaceSim] surface step error:', err?.message || err);
        })
        .finally(() => {
          stepInFlight = false;
        });
    }
  }

  function toggleTouchdown() {
    if (landed) {
      landed = false;
      autoLanding = false;
      altitudeAglM = Math.max(altitudeAglM, 6.5);
      velY = 5.0;
    } else {
      autoLanding = true;
    }
    return { landed, autoLanding };
  }

  function setDrillActive(active) {
    drillRequested = Boolean(active);
    if (drillRequested && altitudeAglM > 8.5) {
      autoLanding = true;
    }
    return drillRequested;
  }

  function getSurfaceRenderState() {
    const probeY = lastGroundH + altitudeAglM + (landed ? 0.55 : 0.9);
    const probeWorldPos = [posX, probeY, posZ];
    const groundPt = [posX, lastGroundH, posZ];
    const localSample = session.getLocalSample?.() || null;
    const skyEnv = session.getActiveSkyEnv?.() || env;
    const drillFiring = drillRequested && altitudeAglM <= 8.5;
    return {
      terrainVertBuf: session.getResidentTerrainVertBuffer(),
      terrainIdxBuf: session.getResidentTerrainIndexBuffer(),
      indexCount: session.indexCount,
      boulderVertBuf: session.getResidentBoulderVertBuffer(),
      boulderVertCount: session.boulderVertCount || 0,
      probeWorldPos,
      groundHeightM: lastGroundH,
      groundPt,
      altitudeAglM,
      landed,
      autoLanding,
      drillRequested,
      drillActive: drillFiring,
      drillBeamWorld: drillFiring ? { start: probeWorldPos, end: groundPt } : null,
      skyEnv,
      localSample,
      enrichedProfile,
      landingSite,
      geology,
      gravityMS2: Number(env.gravityMS2) || 9.81,
      pressurePa: Number(env.pressurePa) || 0,
      tempK: Number(env.tempK) || 288,
      bodySpec
    };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    try { session.dispose(); } catch { /* ignore */ }
    if (sphSurfacePatch?.dispose) {
      try { sphSurfacePatch.dispose(); } catch { /* ignore */ }
    }
  }

  return Object.freeze({
    step,
    toggleTouchdown,
    setDrillActive,
    getSurfaceRenderState,
    getEnrichedProfile: () => enrichedProfile,
    getProbePos: () => [posX, lastGroundH + altitudeAglM, posZ],
    dispose
  });
}
