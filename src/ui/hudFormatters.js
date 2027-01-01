// Pure DOM-free HUD formatters, sorters, and mobile tab descriptors.
// Extracted from src/ui/hudController.js for maintainability and direct unit testing.
import { GAME_PHASES } from '../core/gameStateMachine.js';
import { G_SI } from '../core/universeConstants.js';
import {
  computeAtmosphericEntryProfile,
  computeSurfaceLaunchDeltaVMS,
  formatDurationS,
  inferAtmosphericMolarMassKgMol
} from '../core/orbitalTelemetry.js';
import { formatTargetRangeM } from '../core/orbitalTrajectories.js';
import { formatMassKg } from '../sim/resourceEconomy.js';

function formatOrbitAltKm(altM) {
  if (!Number.isFinite(altM)) return '∞';
  const km = altM / 1000;
  if (Math.abs(km) >= 1e5) return `${(km / 1000).toFixed(1)} Mm`;
  return `${Math.round(km).toLocaleString()} km`;
}

export function formatHohmannTimeShort(hohmannTransfer) {
  const tS = Number(hohmannTransfer?.transferTimeS) || 0;
  const tD = Number(hohmannTransfer?.transferTimeDays) || (tS / 86400);
  if (tS > 0 && tS < 3600) return `${Math.max(1, Math.round(tS / 60))} m`;
  if (tD < 2) return `${Math.max(1, Math.round(tS / 3600))} h`;
  if (tD >= 400) return `${(tD / 365.25).toFixed(1)} yr`;
  return `${Math.round(tD)} d`;
}

export function formatOrbitalDisplay(ot, probeState = null, hohmannTransfer = null, orbitEclipse = null) {
  if (probeState?.autopilotApproach && probeState?.transferPlan) {
    if (hohmannTransfer) {
      const timeStr = formatHohmannTimeShort(hohmannTransfer);
      const title = hohmannTransfer.frame === 'planetocentric'
        ? `Planetocentric Hohmann transfer around ${hohmannTransfer.centerBodyName || 'parent body'} with automatic circular capture`
        : 'Curved heliocentric transfer with automatic circular capture';
      return {
        text: `Hohmann · Δv_H ${(hohmannTransfer.dvTotalMS / 1000).toFixed(1)} km/s (${timeStr})`,
        title,
        color: '#7dd3fc'
      };
    }
    return {
      text: 'Hohmann Cruise · Auto-Capture',
      title: 'Curved heliocentric transfer with automatic circular capture',
      color: '#7dd3fc'
    };
  }
  const shortRegime = ot.regime === 'Hyperbolic Escape' ? 'Escape' : 'Bound';
  const text = (ot.eccentricity < 0.98 && ot.periapsisAltM >= 0)
    ? `v_c ${(ot.vCircMS / 1000).toFixed(2)} · v_e ${(ot.vEscMS / 1000).toFixed(2)} km/s · e=${ot.eccentricity.toFixed(2)}`
    : `v_c ${(ot.vCircMS / 1000).toFixed(2)} · v_e ${(ot.vEscMS / 1000).toFixed(2)} km/s · ${shortRegime}`;
  let title = `Pe ${formatOrbitAltKm(ot.periapsisAltM)} · Ap ${Number.isFinite(ot.apoapsisAltM) ? formatOrbitAltKm(ot.apoapsisAltM) : '∞'} · T ${formatDurationS(ot.orbitalPeriodS)} · e=${ot.eccentricity.toFixed(3)}`;
  if (orbitEclipse?.hasEclipseOnOrbit) {
    if (orbitEclipse.currentlyEclipsed) {
      title += ` · In Shadow (exits in ${formatDurationS(orbitEclipse.timeToExitEclipseS)})`;
    } else {
      title += ` · Shadow ${Math.round(orbitEclipse.eclipseFractionOfOrbit * 100)}% (${formatDurationS(orbitEclipse.eclipseDurationS)}, next in ${formatDurationS(orbitEclipse.timeToNextEclipseS)})`;
    }
  }
  const color = (probeState?.freeOrbit && ot.eccentricity < 0.05 && ot.regime === 'Bound Orbit')
    ? '#4ade80'
    : (ot.regime === 'Hyperbolic Escape' ? '#fbbf24' : '');
  return { text, title, color };
}

function formatThermalTitle(probeThermal, solarRadiationAccel) {
  const absW = Math.round(probeThermal?.absorbedSolarW || 0);
  const wasteW = Math.round(probeThermal?.wasteHeatW || 0);
  const fUn = ((solarRadiationAccel?.forceN || 0) * 1e6).toFixed(1);
  const aUm = ((solarRadiationAccel?.accelMagMS2 || 0) * 1e6).toFixed(3);
  return `Absorbed ${absW} W · Waste ${wasteW} W · SRP ${fUn} µN (${aUm} µm/s²)`;
}

export function formatProbeThermalDisplay(localSolarFluxWM2, probeThermal, solarRadiationAccel, eclipse = null) {
  const flux = Math.max(0, Number(localSolarFluxWM2) || 0);
  let fluxStr;
  if (flux >= 1e6) {
    fluxStr = `${(flux / 1e6).toFixed(2)} MW/m²`;
  } else if (flux >= 1000) {
    fluxStr = `${(flux / 1000).toFixed(1)} kW/m²`;
  } else {
    fluxStr = `${Math.round(flux)} W/m²`;
  }
  const tK = Math.round(probeThermal?.equilibriumTempK || 275);
  let status = probeThermal?.status || 'Nominal';
  let color = status === 'Thermal Alert'
    ? '#ff7b88'
    : (status === 'Warm' ? '#fbbf24' : '');
  let extraTitle = '';
  if (status === 'Thermal Alert' && flux < 50 && (Number(probeThermal?.wasteHeatW) || 0) > 10_000) {
    extraTitle = eclipse?.inUmbra
      ? ` · Reactor waste heat (in ${eclipse.occluderName || 'Planet'} umbra)`
      : ' · Reactor waste heat';
  } else if (status !== 'Thermal Alert') {
    if (eclipse?.inUmbra) {
      status = 'Umbra';
      color = '#93c5fd';
      extraTitle = ` · Eclipsed by ${eclipse.occluderName || 'Planet'} (100% umbra)`;
    } else if (eclipse?.inPenumbra) {
      const pct = Math.round((Number(eclipse.eclipsedFrac) || 0) * 100);
      status = `Eclipse ${pct}%`;
      color = '#93c5fd';
      extraTitle = ` · Partial eclipse by ${eclipse.occluderName || 'Planet'} (${pct}%)`;
    }
  }
  return {
    text: `${fluxStr} · ${tK} K (${status})`,
    title: `T_hull ${tK} K · ${formatThermalTitle(probeThermal, solarRadiationAccel)}${extraTitle}`,
    color
  };
}

export function formatFleetReadout(fleetSummary) {
  const count = fleetSummary?.count || 0;
  const activeMiners = fleetSummary?.activeMiners || 0;
  const mined = fleetSummary?.totalFleetHarvestedKg || 0;
  const rate = fleetSummary?.totalHarvestRateKgS || 0;
  if (count > 0 && activeMiners > 0 && mined > 10) {
    return `Child Probes: ${count} · ${formatMassKg(mined)}${rate > 1 ? ` (+${Math.round(rate)}/s)` : ''}`;
  }
  return `Child Probes: ${count} (${activeMiners} mining${rate > 1 ? ` · +${Math.round(rate)}/s` : ''})`;
}

export function formatFleetTooltip(fleetSummary, bodies = []) {
  const count = Number(fleetSummary?.count) || 0;
  if (count === 0) {
    return 'No child VNProbes deployed yet — fabricate a Child VNProbe Seed in Workshop (B) for autonomous harvesting & auto-retargeting on node depletion.';
  }
  const activeMiners = Number(fleetSummary?.activeMiners) || 0;
  const mined = Math.max(0, Number(fleetSummary?.totalFleetHarvestedKg) || 0);
  const rate = Math.max(0, Number(fleetSummary?.totalHarvestRateKgS) || 0);
  const targetId = fleetSummary?.assignedTargetId || null;
  const targetBody = targetId && Array.isArray(bodies) ? bodies.find((b) => b && b.id === targetId) : null;
  const targetLabel = targetBody ? (targetBody.name || targetId) : (targetId || 'auto-nearest ore');
  return `Fleet: ${count} deployed · ${activeMiners} mining · +${Math.round(rate)} kg/s · Harvested ${formatMassKg(mined)} · Target: ${targetLabel} (auto-retargets on depletion)`;
}

function resolveBodyGravityForEntry(body, gravityMS2 = null) {
  const rM = Number(body?.radiusM) || ((Number(body?.radiusKm) || 0) * 1000);
  const mKg = Number(body?.massKg) || 0;
  const gExact = (Number(gravityMS2) > 0)
    ? Number(gravityMS2)
    : (mKg > 0 && rM > 0 ? (G_SI * mKg) / (rM * rM) : 9.81);
  return { rM, mKg, gExact };
}

export function formatAtmosphereEntryBrief(body, gravityMS2 = null) {
  if (!body || body.isStar) return '';
  const pressurePa = Math.max(0, Number(body.surfacePressurePa) || 0);
  if (pressurePa < 200) return '';
  const { rM, gExact } = resolveBodyGravityForEntry(body, gravityMS2);
  const atmo = computeAtmosphericEntryProfile({
    pressurePa,
    gravityMS2: Math.max(0.05, gExact),
    tempK: body.tempK || body.effectiveTempK || 250,
    radiusM: Math.max(1e4, rM),
    molarMassKgMol: inferAtmosphericMolarMassKgMol(body)
  });
  const rhoStr = atmo.rhoSurfaceKgM3 >= 100 ? Math.round(atmo.rhoSurfaceKgM3) : atmo.rhoSurfaceKgM3.toFixed(1);
  return `H ${(atmo.scaleHeightM / 1000).toFixed(1)} km · ρ ${rhoStr} kg/m³ · ${atmo.regime}`;
}

export function formatPreLandingEntryTooltip(body, { gravityMS2 = null, probePropulsionBudget = null } = {}) {
  if (!body || body.isStar) return '';
  const { rM, mKg, gExact } = resolveBodyGravityForEntry(body, gravityMS2);
  const pressurePa = Math.max(0, Number(body.surfacePressurePa) || 0);
  const atmo = computeAtmosphericEntryProfile({
    pressurePa,
    gravityMS2: Math.max(0.05, gExact),
    tempK: body.tempK || body.effectiveTempK || 250,
    radiusM: Math.max(1e4, rM),
    molarMassKgMol: inferAtmosphericMolarMassKgMol(body)
  });
  const launch = computeSurfaceLaunchDeltaVMS({
    massKg: mKg,
    radiusM: rM,
    gravityMS2: gExact,
    pressurePa,
    twr: probePropulsionBudget?.twr ?? null,
    probeDeltaVMS: probePropulsionBudget?.deltaVMS ?? null
  });
  const fmtVel = (v) => {
    const val = Math.max(0, Number(v) || 0);
    return val < 1000 ? `${Math.round(val)} m/s` : `${(val / 1000).toFixed(2)} km/s`;
  };
  const fmtFlux = (q) => {
    const val = Math.max(0, Number(q) || 0);
    if (val >= 1e6) return `${(val / 1e6).toFixed(1)} MW/m²`;
    if (val >= 1e3) return `${Math.round(val / 1e3)} kW/m²`;
    return `${Math.round(val)} W/m²`;
  };
  const segs = [`Entry: ${atmo.regime}`];
  if (pressurePa >= 200) {
    const rhoStr = atmo.rhoSurfaceKgM3 >= 100 ? Math.round(atmo.rhoSurfaceKgM3) : atmo.rhoSurfaceKgM3.toFixed(1);
    segs.push(`H ${(atmo.scaleHeightM / 1000).toFixed(1)} km`);
    segs.push(`ρ ${rhoStr} kg/m³`);
    segs.push(`q_peak ${fmtFlux(atmo.peakHeatFluxWM2)}`);
    segs.push(`Wind ${Math.round(atmo.windSpeedMS)} m/s`);
  } else {
    segs.push(`g ${gExact.toFixed(2)} m/s²`);
  }
  segs.push(`Return Δv ${fmtVel(launch.totalDeltaVMS)}`);
  if (probePropulsionBudget?.deltaVMS != null && Number.isFinite(Number(probePropulsionBudget.deltaVMS))) {
    const status = !launch.twrOk ? 'Low TWR' : (!launch.canReachOrbit ? 'Insufficient Δv' : 'Go');
    segs.push(`Probe Δv ${fmtVel(probePropulsionBudget.deltaVMS)} (${status})`);
  }
  return segs.join(' · ');
}

export function formatBodyOrbitLabel(body) {
  if (!body) return '';
  if (body.isStar) return 'Star';
  if ((Number(body.parent) || 0) > 0 || String(body.planetClass || '').toLowerCase().includes('moon')) {
    return 'Moon';
  }
  return `${(Number(body.aAu) || 0).toFixed(2)} AU`;
}

export function sortStarCatalog(starSystems = [], sortMode = 'default') {
  const list = Array.isArray(starSystems) ? starSystems.map((s, idx) => ({ s, idx })) : [];
  list.sort((a, b) => {
    if (sortMode === 'mass') {
      return (Number(b.s?.stars?.[0]?.massSolar) || 0) - (Number(a.s?.stars?.[0]?.massSolar) || 0);
    }
    if (sortMode === 'metal') {
      const fa = Number(a.s?.stars?.[0]?.feH ?? a.s?.metallicityFeH ?? -99);
      const fb = Number(b.s?.stars?.[0]?.feH ?? b.s?.metallicityFeH ?? -99);
      return fb - fa;
    }
    if (sortMode === 'multi') {
      const ma = String(a.s?.architecture || 'single') !== 'single' ? 1 : 0;
      const mb = String(b.s?.architecture || 'single') !== 'single' ? 1 : 0;
      if (mb !== ma) return mb - ma;
      return (Number(b.s?.stars?.[0]?.massSolar) || 0) - (Number(a.s?.stars?.[0]?.massSolar) || 0);
    }
    const ra = Number(a.s?.rosterIndex ?? a.idx);
    const rb = Number(b.s?.rosterIndex ?? b.idx);
    return ra - rb;
  });
  return list.map((x) => x.s);
}

export function formatBodyClassLabel(body) {
  if (body?.isStar) {
    return body.spectralClass ? `${body.spectralClass} star` : 'host star';
  }
  return body?.planetClass || 'world';
}

export function formatHabitableZoneRange(hz) {
  if (!hz || !(hz.innerAu > 0) || !(hz.outerAu > 0)) return '—';
  const fmtAu = (au) => (au < 0.1 ? au.toFixed(3) : (au < 10 ? au.toFixed(2) : au.toFixed(1)));
  return `${fmtAu(hz.innerAu)}–${fmtAu(hz.outerAu)} AU`;
}

export function formatBodyDynamicsLine(dyn) {
  if (!dyn || !Number.isFinite(dyn.vOrbMS)) return null;
  const fmtDist = (m) => (m >= 1e9 ? `${(m / 1e9).toFixed(1)} Gm` : (m >= 1e6 ? `${(m / 1e6).toFixed(1)} Mm` : `${Math.round(m / 1e3)} km`));
  const vStr = (dyn.vOrbMS / 1000).toFixed(1);
  const hillStr = fmtDist(dyn.hillRadiusM || 0);
  const rocheR = (Number(dyn.rocheInRadii) || 0).toFixed(1);
  const rocheKm = Math.round((Number(dyn.rocheLimitM) || 0) / 1000).toLocaleString();
  const lockGyr = Number(dyn.tidalLockTimeGyr);
  const lockTimeStr = !Number.isFinite(lockGyr)
    ? '∞'
    : (lockGyr < 0.001 ? '<1 Myr' : (lockGyr < 1 ? `${Math.round(lockGyr * 1000)} Myr` : (lockGyr >= 1000 ? `${lockGyr.toExponential(1)} Gyr` : `${lockGyr.toFixed(1)} Gyr`)));
  const lockDesc = dyn.tidallyLocked ? 'Tidally Locked (1:1)' : 'Free Rotator';
  let tidalSuffix = '';
  if ((Number(dyn.tidalFluxWM2) || 0) >= 0.05) {
    const tW = Number(dyn.tidalHeatingW) || 0;
    const twStr = tW >= 1e12 ? `${(tW / 1e12).toFixed(1)} TW` : `${(tW / 1e9).toFixed(1)} GW`;
    const fluxStr = dyn.tidalFluxWM2 >= 10 ? Math.round(dyn.tidalFluxWM2) : dyn.tidalFluxWM2.toFixed(2);
    tidalSuffix = ` · Tidal ${twStr} (${fluxStr} W/m²)`;
  }
  return {
    text: `${vStr} km/s · Hill ${hillStr} · R_R ${rocheR}R`,
    title: `Orbital Period ${formatDurationS(dyn.periodS)} · Hill Sphere ${hillStr} (${Math.round(dyn.hillInRadii || 0)} R) · Fluid Roche Limit ${rocheKm} km (${rocheR} R) · ${lockDesc} (t_lock ${lockTimeStr})${tidalSuffix}`,
    tidallyLocked: Boolean(dyn.tidallyLocked)
  };
}

export function formatPeerSyncTooltip(netSnap, nowMs = Date.now()) {
  const lastMs = Number(netSnap?.lastSyncAtMs) || 0;
  let ageStr = 'pending';
  if (lastMs > 0) {
    const ageSec = Math.max(0, Math.round((nowMs - lastMs) / 1000));
    if (ageSec < 2) ageStr = 'just now';
    else if (ageSec < 60) ageStr = `${ageSec}s ago`;
    else ageStr = `${Math.floor(ageSec / 60)}m ago`;
  }
  return `PeerCompute ${netSnap?.transportMode || 'solo'} · Room ${netSnap?.roomId || 'default'} · Peer ${netSnap?.callsign || 'local'} · ${Number(netSnap?.activePeerCount) || 1} online · Sync #${Number(netSnap?.syncCount) || 0} (${ageStr}) · Click to force sync`;
}

export function formatRemotePeerSubLabel(remotePeer, systemId, probePosM) {
  if (remotePeer?.systemId === systemId) {
    if (Array.isArray(remotePeer?.probePosM) && Array.isArray(probePosM)) {
      const distM = Math.hypot(
        (Number(remotePeer.probePosM[0]) || 0) - (Number(probePosM[0]) || 0),
        (Number(remotePeer.probePosM[1]) || 0) - (Number(probePosM[1]) || 0),
        (Number(remotePeer.probePosM[2]) || 0) - (Number(probePosM[2]) || 0)
      );
      return `In system · ${formatTargetRangeM(distM)}`;
    }
    return 'In this system';
  }
  return remotePeer?.galaxyId || 'Other system';
}

export function getMobilePanelTabSpec(phase) {
  if (phase === GAME_PHASES.GALAXY_SELECT) {
    return Object.freeze({ showTabs: true, leftLabel: 'Galaxies', rightLabel: 'Star Info', defaultTab: 'right' });
  }
  if (phase === GAME_PHASES.SYSTEM_PREVIEW) {
    return Object.freeze({ showTabs: true, leftLabel: 'Bodies', rightLabel: 'Inspector', defaultTab: 'right' });
  }
  if (phase === GAME_PHASES.PROBE_PLAY) {
    return Object.freeze({ showTabs: true, leftLabel: 'Flight', rightLabel: 'Cargo', defaultTab: 'left' });
  }
  if (phase === GAME_PHASES.PLANET_SURFACE) {
    return Object.freeze({ showTabs: true, leftLabel: 'Surface', rightLabel: 'Cargo', defaultTab: 'left' });
  }
  if (phase === GAME_PHASES.WORKSHOP_BUILD) {
    return Object.freeze({ showTabs: true, leftLabel: null, rightLabel: 'Workshop', defaultTab: 'right' });
  }
  return Object.freeze({ showTabs: false, leftLabel: null, rightLabel: null, defaultTab: 'clear' });
}

export function formatStarSpectralCode(starSystem) {
  const p = starSystem?.stars?.[0] || {};
  return p.spectralCode || p.spectralType || 'G2V';
}

export function formatStarArchLabel(arch) {
  const a = String(arch || 'single');
  if (a === 'hierarchical-trinary') return 'trinary';
  if (a === 'binary-s-type') return 'binary-s';
  if (a === 'binary-p-type') return 'binary-p';
  return a;
}

export function formatSurfaceStatusLine(surfaceState) {
  const alt = Number(surfaceState?.altitudeAglM) || 0;
  const st = surfaceState?.autopilotOutcropId
    ? 'AUTOPILOT'
    : (surfaceState?.customWaypoint
      ? 'WAYPOINT'
      : (surfaceState?.landed ? 'LANDED' : (surfaceState?.autoLanding ? 'DESCENDING' : 'HOVERING')));
  const px = Math.round(surfaceState?.probeWorldPos?.[0] || 0);
  const pz = Math.round(surfaceState?.probeWorldPos?.[2] || 0);
  return `${st} · Alt: ${alt.toFixed(1)} m · (${px}, ${pz}) m`;
}

export function formatSurfaceActivityLine(surfaceState) {
  const wp = surfaceState?.customWaypoint;
  if (wp) {
    const px = Number(surfaceState?.probeWorldPos?.[0]) || 0;
    const pz = Number(surfaceState?.probeWorldPos?.[2]) || 0;
    const distM = Math.round(Math.hypot((Number(wp.x) || 0) - px, (Number(wp.z) || 0) - pz));
    const rawLbl = String(wp.label || 'Survey Waypoint').trim();
    const lbl = rawLbl.length > 13 ? `${rawLbl.slice(0, 12).trim()}…` : rawLbl;
    const etaS = distM > 2 ? Math.max(1, Math.round(distM / 18.0)) : 0;
    return {
      text: `Waypoint: ${lbl} · ${distM} m${etaS > 0 ? ` (~${etaS}s)` : ''}`,
      color: '#7dd3fc',
      hasWaypoint: true
    };
  }
  if (surfaceState?.activeOutcrop) {
    return {
      text: `Outcrop Bonus: ${surfaceState.activeOutcrop.shortLabel} (ACTIVE!)`,
      color: '#4ade80',
      hasWaypoint: false
    };
  }
  return {
    text: `Outcrops: ${surfaceState?.outcrops?.length || 0} nearby · Beacons: ${surfaceState?.deployedBeacons?.length || 0}`,
    color: '',
    hasWaypoint: false
  };
}

export function formatSurfaceSiteLine(surfaceState) {
  const rawSite = String(surfaceState?.landingSite?.name || 'Surveyed Plain').trim();
  const compact = rawSite
    .replace(/\s+Borealis\b/gi, ' N.')
    .replace(/\s+Australis\b/gi, ' S.')
    .replace(/\s+Equatorialis\b/gi, ' Eq.');
  const siteLabel = compact.length > 18 ? `${compact.slice(0, 17).trim()}…` : compact;
  const slope = Number.isFinite(Number(surfaceState?.terrainSlopeDeg)) ? Math.max(0, Number(surfaceState.terrainSlopeDeg)) : 0;
  const steep = slope >= 18;
  return {
    text: `Site: ${siteLabel} · Slope ${slope.toFixed(1)}°`,
    color: steep ? '#fbbf24' : '',
    steep
  };
}

export function formatCargoBayRatioLine(inventorySnap) {
  const total = Math.max(0, Number(inventorySnap?.totalMassKg) || 0);
  const cap = Math.max(1, Number(inventorySnap?.maxCapacityKg) || 1);
  const rawPct = (total / cap) * 100;
  const overCap = total > cap + 1e-3;
  return {
    text: overCap
      ? `${formatMassKg(total)} / ${formatMassKg(cap)} (${Math.round(rawPct)}% · Over Cap)`
      : `${formatMassKg(total)} / ${formatMassKg(cap)} (${Math.min(100, rawPct).toFixed(1)}%)`,
    pctClamped: Math.min(100, rawPct),
    overCap,
    color: overCap ? '#fbbf24' : ''
  };
}

export function formatSurfacePressureLine(surfaceState, surfaceAtmoProfile) {
  if ((surfaceState?.pressurePa || 0) < 200 || !surfaceAtmoProfile) {
    return 'P = 0.000 atm · Vacuum';
  }
  const atm = surfaceAtmoProfile.pressurePa / 101325;
  const atmStr = atm >= 10 ? atm.toFixed(1) : atm.toFixed(2);
  const rho = Number(surfaceAtmoProfile.rhoSurfaceKgM3) || 0;
  const rhoStr = rho >= 100 ? Math.round(rho).toString() : rho.toFixed(1);
  const hKm = (surfaceAtmoProfile.scaleHeightM / 1000).toFixed(1);
  return `P ${atmStr} atm · ρ ${rhoStr} kg/m³ · H ${hKm} km`;
}

export function formatProbePowerLine(capabilities, probeState) {
  const powerW = Number(capabilities?.powerW) || 0;
  const solarW = Number(capabilities?.solarPowerW) || 0;
  const nucW = Number(capabilities?.nuclearPowerW) || 0;
  const pStr = powerW >= 1e6
    ? `${(powerW / 1e6).toFixed(1)} MW`
    : (powerW >= 100_000 ? `${(powerW / 1000).toFixed(0)} kW` : `${(powerW / 1000).toFixed(1)} kW`);
  let detail;
  if (nucW > 0) {
    const nucStr = nucW >= 1e6 ? `${(nucW / 1e6).toFixed(1)}M` : `${(nucW / 1000).toFixed(0)}`;
    if (solarW < Math.max(500, nucW * 0.01)) {
      detail = `Nuc ${nucStr}`;
    } else {
      const solBrief = solarW >= 1e6
        ? `${(solarW / 1e6).toFixed(1)}M`
        : (solarW >= 100_000 ? `${(solarW / 1000).toFixed(0)}k` : `${(solarW / 1000).toFixed(1)}`);
      detail = `${solBrief}·Nuc ${nucStr}`;
    }
  } else {
    const solStr = solarW >= 100_000 ? `${(solarW / 1000).toFixed(0)}` : `${(solarW / 1000).toFixed(1)}`;
    detail = `Solar ${solStr}`;
  }
  const base = `Power: ${pStr} (${detail})`;
  if (probeState?.autopilotApproach && probeState?.transferPlan) {
    return `${base} · Warp`;
  }
  const speedKms = Math.hypot(...(probeState?.velMS || [0, 0, 0])) / 1000;
  return `${base} · ${speedKms.toFixed(1)} km/s`;
}

export function formatProbeTargetLine(selBody, targetRangeLabel, hohmannTransfer, probeState) {
  if (!selBody || !targetRangeLabel) return '';
  const shortName = String(selBody.name || selBody.id).replace(/\s*\([^)]*\)\s*/g, '').trim();
  if (probeState?.autopilotApproach && probeState?.transferPlan) {
    const plan = probeState.transferPlan;
    const pct = Math.round(Math.max(0, Math.min(1, plan.elapsedS / Math.max(0.1, plan.durationS))) * 100);
    return `${pct}% → ${shortName} · ${targetRangeLabel}`;
  }
  if (hohmannTransfer) {
    const dvStr = (hohmannTransfer.dvTotalMS / 1000).toFixed(1);
    const withDv = `${shortName} · ${targetRangeLabel} · Δv ${dvStr} km/s`;
    return withDv.length <= 39 ? withDv : `${shortName} · ${targetRangeLabel} · ${dvStr} km/s`;
  }
  const rawFull = `Target: ${selBody.name || selBody.id} · ${targetRangeLabel}`;
  return rawFull.length > 38 ? `Target: ${shortName} · ${targetRangeLabel}` : rawFull;
}

export function formatProbeTargetTooltip(hohmannTransfer) {
  if (!hohmannTransfer) return '';
  const synStr = Number.isFinite(hohmannTransfer.synodicPeriodDays)
    ? formatHohmannTimeShort({ transferTimeS: hohmannTransfer.synodicPeriodS, transferTimeDays: hohmannTransfer.synodicPeriodDays })
    : '∞';
  const tofStr = formatHohmannTimeShort(hohmannTransfer);
  const opt = Math.round(Number(hohmannTransfer.optimalPhaseDeg) || 0);
  const now = Math.round(Number(hohmannTransfer.currentPhaseDeg) || 0);
  const optStr = `${opt >= 0 ? '+' : ''}${opt}°`;
  const nowStr = `${now >= 0 ? '+' : ''}${now}°`;
  const dv1 = ((Number(hohmannTransfer.dv1MS) || 0) / 1000).toFixed(1);
  const dv2 = ((Number(hohmannTransfer.dv2MS) || 0) / 1000).toFixed(1);
  let windowSuffix = '';
  if (hohmannTransfer.launchWindowOpen) {
    windowSuffix = ' · WINDOW OPEN';
  } else if (Number.isFinite(hohmannTransfer.timeToLaunchWindowS) && hohmannTransfer.timeToLaunchWindowS > 0) {
    windowSuffix = ` · Next window ${formatDurationS(hohmannTransfer.timeToLaunchWindowS)}`;
  }
  return `Hohmann (${hohmannTransfer.frame || 'heliocentric'}) · Δv ${dv1}+${dv2} km/s · TOF ${tofStr} · T_syn ${synStr} · Phase ${nowStr} (Opt ${optStr}${windowSuffix})`;
}

export function formatIsotopeLine(inventorySnap) {
  const isoEntries = Object.entries(inventorySnap?.isotopesKg || {})
    .filter(([, kg]) => Number(kg) > 1e-6)
    .sort((a, b) => b[1] - a[1]);
  if (isoEntries.length === 0) return null;
  const full = isoEntries.map(([iso, kg]) => `${iso} ${formatMassKg(kg)}`).join(' · ');
  const compact = isoEntries.slice(0, 3).map(([iso, kg]) => `${iso} ${formatMassKg(kg)}`).join(' · ');
  return {
    text: `Iso: ${compact}`,
    title: `Isotopes: ${full}`
  };
}

export function formatCompactAu(au) {
  const v = Math.max(0, Number(au) || 0);
  if (v < 0.1) return v.toFixed(3);
  if (v < 10) return v.toFixed(2);
  return v.toFixed(1);
}

export function formatStarArchAndSnowLine(starSystem, metrics) {
  return `Arch: ${formatStarArchLabel(starSystem?.architecture)} · Snow ${formatCompactAu(metrics?.snowLineAu)} AU`;
}

export function formatStarGalacticAndHzLine(starSystem, metrics) {
  const rKpc = ((Number(starSystem?.radiusGal) || 0) * 1.65).toFixed(1);
  return `r_gal ${rKpc} kpc · HZ ~${formatCompactAu(metrics?.hzCenterAu)} AU`;
}

function fmtLumCompact(l) {
  const lum = Math.max(0, Number(l) || 0);
  if (lum < 0.01) return lum.toExponential(2);
  if (lum >= 100) return lum.toFixed(0);
  return lum.toFixed(2);
}

export function formatStarSpectralSummary(starSystem) {
  const stars = Array.isArray(starSystem?.stars) && starSystem.stars.length > 0
    ? starSystem.stars
    : [{}];
  return stars.slice(0, 3).map((s) => s?.spectralCode || s?.spectralType || 'G2V').join(' + ');
}

export function formatStarMassLumLine(starSystem, metrics) {
  const stars = Array.isArray(starSystem?.stars) ? starSystem.stars : [];
  const p = stars[0] || {};
  const mass = Number(p.massSolar) || 1.0;
  if (stars.length > 1) {
    const totalLum = Number(metrics?.totalLumSolar) || Number(p.luminositySolar) || 0;
    const suffix = stars.length >= 3 ? 'A+B+C' : 'A+B';
    return `Mass: ${mass.toFixed(2)} M☉ · Lum: ${fmtLumCompact(totalLum)} L☉ (${suffix})`;
  }
  return `Mass: ${mass.toFixed(3)} M☉ · Lum: ${fmtLumCompact(Number(p.luminositySolar) || 0)} L☉`;
}

export function formatStarEvolutionTooltip(metrics, starSystem = null) {
  const snow = formatCompactAu(metrics?.snowLineAu);
  const hz = formatCompactAu(metrics?.hzCenterAu);
  let base;
  if (metrics?.isRemnant || !Number.isFinite(metrics?.mainSeqLifetimeGyr)) {
    base = `Stellar Remnant (cooling) · Frost Line ~${snow} AU · HZ Center ~${hz} AU`;
  } else {
    const t = Number(metrics.mainSeqLifetimeGyr);
    const tStr = t < 1 ? `${Math.round(t * 1000)} Myr` : (t > 999 ? '>1000 Gyr' : `${t.toFixed(1)} Gyr`);
    base = `Main-Sequence Lifetime ~${tStr} · Frost Line ~${snow} AU · HZ Center ~${hz} AU`;
  }
  if (Array.isArray(starSystem?.stars) && starSystem.stars.length > 1) {
    const comp = starSystem.stars.slice(0, 3)
      .map((s, i) => `${['A', 'B', 'C'][i]}:${s?.spectralCode || s?.spectralType || '?'} ${fmtLumCompact(Number(s?.luminositySolar) || 0)}L☉`)
      .join(' ');
    return `${base} · ${comp}`;
  }
  return base;
}

export function formatSurfaceLaunchTooltip(launchBudget, propulsionBudget = null) {
  if (!launchBudget) return '';
  const fmtVel = (v) => {
    const val = Math.max(0, Number(v) || 0);
    return val < 1000 ? `${Math.round(val)} m/s` : `${(val / 1000).toFixed(2)} km/s`;
  };
  const lossParts = [
    `v_orb ${fmtVel(launchBudget.vOrbMS)}`,
    `grav ${fmtVel(launchBudget.gravityLossMS)}`
  ];
  if ((Number(launchBudget.atmoLossMS) || 0) > 1) {
    lossParts.push(`aero ${fmtVel(launchBudget.atmoLossMS)}`);
  }
  const segs = [`Ascent Δv: ${fmtVel(launchBudget.totalDeltaVMS)} (${lossParts.join(' + ')})`];
  if (propulsionBudget?.deltaVMS != null && Number.isFinite(Number(propulsionBudget.deltaVMS))) {
    segs.push(`Probe Δv ${fmtVel(propulsionBudget.deltaVMS)}`);
  }
  let status = 'Go for Orbit';
  if (!launchBudget.twrOk) status = 'Low TWR (<1.05×)';
  else if (!launchBudget.canReachOrbit) status = 'Insufficient Δv';
  if (propulsionBudget?.twr != null && Number.isFinite(Number(propulsionBudget.twr))) {
    const twrNum = Number(propulsionBudget.twr);
    const twrLabel = twrNum >= 100 ? `${Math.round(twrNum)}×` : `${twrNum.toFixed(1)}×`;
    segs.push(`TWR ${twrLabel} (${status})`);
  } else {
    segs.push(`(${status})`);
  }
  return segs.join(' · ');
}

export function filterSystemBodies(bodies = [], filterMode = 'all', { hz = null, isSolidFn = null, classifyHzFn = null } = {}) {
  const list = Array.isArray(bodies) ? bodies : [];
  if (filterMode === 'hz') {
    return list.filter((b) => {
      if (!b || b.isStar) return false;
      const cls = classifyHzFn?.(b, hz, list);
      return Boolean(cls?.inConservativeHz || cls?.inOptimisticHz);
    });
  }
  if (filterMode === 'solid') {
    return list.filter((b) => Boolean(b && !b.isStar && isSolidFn?.(b)));
  }
  if (filterMode === 'rich') {
    const sorted = list
      .filter((b) => b && !b.isStar)
      .sort((a, b) => (Number(b.elementalProfile?.orbitalRateMultiplier) || 1) - (Number(a.elementalProfile?.orbitalRateMultiplier) || 1));
    const rich = sorted.filter((b) => (Number(b.elementalProfile?.orbitalRateMultiplier) || 1) >= 1.15);
    return rich.length > 0 ? rich : sorted.slice(0, 6);
  }
  return [...list];
}

export function formatSphStatusLine(inspectionState) {
  const intr = inspectionState?.interior;
  const shortLabel = inspectionState?.status === 'ready'
    ? 'SPH Ready'
    : (inspectionState?.status === 'computing' ? 'SPH Sim...' : 'Interior');
  const fullLabel = inspectionState?.status === 'ready'
    ? '3D SPH Geology Ready'
    : (inspectionState?.status === 'computing' ? 'Running 3D SPH...' : 'Analytic Interior');
  const gVal = Math.max(0, Number(intr?.surfaceGravityMS2) || 0);
  const gStr = gVal < 1 ? gVal.toFixed(2) : gVal.toFixed(1);
  const vKmS = Math.max(0, Number(intr?.escapeVelKmS) || 0);
  const vPart = vKmS < 1 ? `${Math.round(vKmS * 1000)} m/s` : `${vKmS.toFixed(1)} km/s`;
  const titleParts = [`${fullLabel} · g=${gStr} m/s² · v_esc=${vPart}`];
  if (Number.isFinite(Number(intr?.meanDensityKgM3)) && Number(intr.meanDensityKgM3) > 0) {
    titleParts.push(`ρ=${(Number(intr.meanDensityKgM3) / 1000).toFixed(2)} g/cm³`);
  }
  if (Number.isFinite(Number(intr?.momentOfInertiaFactor)) && Number(intr.momentOfInertiaFactor) > 0) {
    titleParts.push(`I/MR²=${Number(intr.momentOfInertiaFactor).toFixed(3)}`);
  }
  if (Number.isFinite(Number(intr?.coreTempK)) && Number(intr.coreTempK) > 0) {
    titleParts.push(`T_c=${Math.round(Number(intr.coreTempK))} K`);
  }
  return {
    text: `${shortLabel} · g ${gStr} m/s² · v_e ${vPart}`,
    title: titleParts.join(' · ')
  };
}

export function formatTectonicsSummaryLine(geology) {
  const fullRegime = String(geology?.tectonicRegime || 'Stagnant-Lid');
  const shortRegime = fullRegime.replace(/\s+Tectonics$/i, '').replace(/^Fractured\s+/i, '').trim();
  const plates = Math.max(0, Math.round(Number(geology?.plateCountEst) || 0));
  const volc = Math.max(0, Math.round(Number(geology?.activeVolcanoCount) || 0));
  const plateLabel = plates === 1 ? '1 plate' : `${plates} plates`;
  return {
    text: `${shortRegime} · ${plateLabel} · 🔥 ${volc}`,
    title: `${fullRegime} · ${plateLabel} · ${volc} active ${volc === 1 ? 'volcano' : 'volcanoes'}`
  };
}

export function formatColonyMetricsLines(colony) {
  const claims = Math.max(0, Math.round(Number(colony?.claimedSystemCount) || 0));
  const beacons = Math.max(0, Math.round(Number(colony?.structureCount) || 0));
  const fleet = Math.max(0, Math.round(Number(colony?.childProbeCount) || 0));
  const explored = Math.max(0, Math.round(Number(colony?.exploredCount) || 0));
  const landed = Math.max(0, Math.round(Number(colony?.landedCount) || 0));
  const assays = Math.max(0, Math.round(Number(colony?.assayCount) || 0));
  return {
    assetsLine: `Claims ${claims} · Beacons ${beacons} · Fleet ${fleet}`,
    worldsLine: `Surveyed ${explored} · Landed ${landed} · Assays ${assays}`
  };
}

export function formatNebularStageLine(nebularState) {
  const stageLabel = String(nebularState?.stageLabel || '');
  const age = Number(nebularState?.diskAgeMyr);
  if (nebularState?.diskAgeMyr !== null && nebularState?.diskAgeMyr !== undefined && Number.isFinite(age)) {
    return `t = ${age.toFixed(2)} Myr · ${stageLabel}`;
  }
  return stageLabel;
}

export function formatNebularStatsLine(nebularState) {
  const snow = (Number(nebularState?.snowLineAu) || 0).toFixed(2);
  const parcels = Math.max(0, Math.round(Number(nebularState?.parcelCount) || 0));
  const cores = Math.max(0, Math.round(Number(nebularState?.planetCandidateCount) || 0));
  const spd = nebularState?.timeScale === 0 ? 'PAUSED' : `${nebularState?.timeScale ?? 1}×`;
  return `Snow ${snow} AU · ${parcels} parcels · ${cores} cores · ${spd}`;
}

export function formatNebularStatsTooltip(nebularState) {
  const snow = Number(nebularState?.snowLineAu) || 0;
  let tip = `Condensation Fronts — Tar (425 K): ${(snow * 0.16).toFixed(2)} AU · H₂O Snow (170 K): ${snow.toFixed(2)} AU · CO₂ Ice (75 K): ${(snow * 5.14).toFixed(2)} AU`;
  if (Number.isFinite(Number(nebularState?.rMinStableAu)) && Number.isFinite(Number(nebularState?.rMaxStableAu))) {
    tip += ` · Stable Disk ${Number(nebularState.rMinStableAu).toFixed(2)}–${Number(nebularState.rMaxStableAu).toFixed(1)} AU`;
  }
  if (Number.isFinite(Number(nebularState?.diskLifetimeMyr))) {
    tip += ` · XUV Disk Lifetime ~${Number(nebularState.diskLifetimeMyr).toFixed(1)} Myr`;
  }
  return tip;
}

export function formatGalaxySettleLabel(galaxySettle) {
  if (galaxySettle?.frozen) return 'Galaxy frozen · pick any mote';
  if (galaxySettle?.settled) return 'Galaxy slow drift (0.06×)';
  return `Spiral arms settling (${Math.round((galaxySettle?.progress || 0) * 100)}%)…`;
}

export function formatGalaxyMorphologyLabel(galaxy) {
  if (!galaxy) return 'Halo';
  if (galaxy.isSpiral) return 'Spiral';
  const raw = String(galaxy.rawMorphology || galaxy.morphology || '').trim().toLowerCase();
  if (!raw) return 'Halo';
  if (raw === 'sphere' || raw === 'elliptical') return 'Elliptical';
  if (raw === 'lenticular' || raw === 's0') return 'Lenticular';
  if (raw === 'irregular' || raw === 'irr') return 'Irregular';
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}
