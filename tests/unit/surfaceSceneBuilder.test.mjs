import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WORKSHOP_OVERLAY_FOV_Y_RAD,
  buildSurfaceSceneOverlays,
  computeSurfaceWorkshopCamera
} from '../../src/render/surfaceSceneBuilder.js';
import { GAME_PHASES } from '../../src/core/gameStateMachine.js';
import {
  formatCargoBayRatioLine,
  formatOrbitalDisplay,
  formatProbePowerLine,
  formatProbeTargetLine,
  formatProbeThermalDisplay,
  formatRemotePeerSubLabel,
  formatStarArchLabel,
  formatProbeTargetTooltip,
  formatSurfaceSiteLine,
  getMobilePanelTabSpec
} from '../../src/ui/hudFormatters.js';
import { buildDefaultSurfaceBeaconName, computeTerrainSlopeDeg } from '../../src/sim/planetSurfaceSim.js';

test('formatProbePowerLine switches to compact Warp without superluminal speed', () => {
  const caps = { powerW: 15_070, solarPowerW: 70, nuclearPowerW: 0 };
  const idle = formatProbePowerLine(caps, { velMS: [30_800, 0, 0], autopilotApproach: false, transferPlan: null });
  assert.equal(idle, 'Power: 15.1 kW (Solar 0.1) · 30.8 km/s');
  assert.ok(idle.length <= 40);

  const cruising = formatProbePowerLine(caps, {
    velMS: [1.686e9, 0, 0],
    autopilotApproach: true,
    transferPlan: { elapsedS: 0.5, durationS: 3.5 }
  });
  assert.equal(cruising, 'Power: 15.1 kW (Solar 0.1) · Warp');
  assert.ok(cruising.length <= 40);
  assert.ok(!cruising.includes('km/s'));

  const nucOnly = formatProbePowerLine(
    { powerW: 11_377_000, solarPowerW: 0, nuclearPowerW: 11_362_000 },
    { autopilotApproach: true, transferPlan: { elapsedS: 0.5, durationS: 3.5 } }
  );
  assert.equal(nucOnly, 'Power: 11.4 MW (Nuc 11.4M) · Warp');
  assert.ok(nucOnly.length <= 40);

  const nucMixed = formatProbePowerLine(
    { powerW: 13_100_000, solarPowerW: 1_700_000, nuclearPowerW: 11_400_000 },
    { autopilotApproach: true, transferPlan: { elapsedS: 0.5, durationS: 3.5 } }
  );
  assert.equal(nucMixed, 'Power: 13.1 MW (1.7M·Nuc 11.4M) · Warp');
  assert.ok(nucMixed.length <= 40);

  const nucUmbra = formatProbeThermalDisplay(
    0,
    { equilibriumTempK: 1512, status: 'Thermal Alert', absorbedSolarW: 0, wasteHeatW: 2_840_000 },
    null,
    { inUmbra: true, occluderName: 'Aurelia-395 b' }
  );
  assert.match(nucUmbra.title, /Reactor waste heat \(in Aurelia-395 b umbra\)/);
  assert.equal(nucUmbra.color, '#ff7b88');
});

test('formatProbeTargetLine and formatOrbitalDisplay emit crisp single-line transfer telemetry', () => {
  const body = { id: 'b-1', name: 'Belt Ore Cluster 1 (Metallic)' };
  const transferState = {
    autopilotApproach: true,
    transferPlan: { elapsedS: 1.5, durationS: 3.0 }
  };
  const transfer = formatProbeTargetLine(body, '0.12 AU', { dvTotalMS: 8000, transferTimeDays: 77 }, transferState);
  assert.equal(transfer, '50% → Belt Ore Cluster 1 · 0.12 AU');
  assert.ok(transfer.length <= 40);

  const orbitDisp = formatOrbitalDisplay({ vCircMS: 0, vEscMS: 0, eccentricity: 2, periapsisAltM: -1, regime: 'Hyperbolic Escape' }, transferState, { dvTotalMS: 8000, transferTimeDays: 77 });
  assert.equal(orbitDisp.text, 'Hohmann · Δv_H 8.0 km/s (77 d)');
  assert.equal(orbitDisp.color, '#7dd3fc');
  assert.equal(formatOrbitalDisplay({ vCircMS: 7670, vEscMS: 10850, eccentricity: 0.001, periapsisAltM: 4e5, orbitalPeriodS: 5500, regime: 'Bound Orbit' }, { freeOrbit: true }).color, '#4ade80');
  assert.equal(formatOrbitalDisplay({ vCircMS: 7670, vEscMS: 10850, eccentricity: 1.2, periapsisAltM: 4e5, orbitalPeriodS: Infinity, regime: 'Hyperbolic Escape' }, { freeOrbit: false }).color, '#fbbf24');
  assert.equal(formatOrbitalDisplay({ vCircMS: 7670, vEscMS: 10850, eccentricity: 0.35, periapsisAltM: 4e5, orbitalPeriodS: 6000, regime: 'Bound Orbit' }, { freeOrbit: false }).color, '');
  const moonTransfer = formatOrbitalDisplay(
    { vCircMS: 0, vEscMS: 0, eccentricity: 2, periapsisAltM: -1, regime: 'Hyperbolic Escape' },
    transferState,
    { frame: 'planetocentric', centerBodyName: 'Aurelia-395 b', dvTotalMS: 4200, transferTimeS: 21_600, transferTimeDays: 0.25 }
  );
  assert.equal(moonTransfer.text, 'Hohmann · Δv_H 4.2 km/s (6 h)');
  assert.match(moonTransfer.title, /Planetocentric Hohmann transfer around Aurelia-395 b/);

  assert.equal(formatRemotePeerSubLabel({ systemId: 's1', probePosM: [15e6, 0, 0], galaxyId: 'g0' }, 's1', [0, 0, 0]), 'In system · 15.0 Mm');
  assert.equal(formatRemotePeerSubLabel({ systemId: 's1', galaxyId: 'g0' }, 's1', null), 'In this system');
  assert.equal(formatRemotePeerSubLabel({ systemId: 's2', galaxyId: 'gal-spiral-1' }, 's1', [0, 0, 0]), 'gal-spiral-1');

  assert.equal(formatStarArchLabel('hierarchical-trinary'), 'trinary');
  assert.equal(formatStarArchLabel('binary-s-type'), 'binary-s');
  assert.equal(formatStarArchLabel('binary-p-type'), 'binary-p');
  assert.equal(formatStarArchLabel('single'), 'single');
  assert.equal(formatProbeTargetTooltip(null), '');
  const tip = formatProbeTargetTooltip({
    frame: 'heliocentric',
    dv1MS: 2945,
    dv2MS: 2648,
    transferTimeS: 258.9 * 86400,
    transferTimeDays: 258.9,
    synodicPeriodS: 780 * 86400,
    synodicPeriodDays: 780,
    optimalPhaseDeg: 44.3,
    currentPhaseDeg: 40.1,
    launchWindowOpen: true
  });
  assert.match(tip, /T_syn 2\.1 yr/);
  assert.match(tip, /Phase \+40° \(Opt \+44° · WINDOW OPEN\)/);

  const idle = formatProbeTargetLine({ id: 'p-1', name: 'Mars' }, '0.52 AU', { dvTotalMS: 5593, transferTimeDays: 258.9 }, {
    autopilotApproach: false,
    transferPlan: null
  });
  assert.equal(idle, 'Mars · 0.52 AU · Δv 5.6 km/s');
  assert.ok(idle.length <= 39);

  const norma = formatProbeTargetLine({ id: 'n-1', name: 'Norma-367 b-I' }, '20.0 Mm', { dvTotalMS: 200, transferTimeS: 90_000 }, {
    autopilotApproach: false,
    transferPlan: null
  });
  assert.equal(norma, 'Norma-367 b-I · 20.0 Mm · Δv 0.2 km/s');
  assert.ok(norma.length <= 39);

  const longCluster = formatProbeTargetLine({ id: 'b-1', name: 'Belt Ore Cluster 1 (Metallic)' }, '0.12 AU', { dvTotalMS: 8000, transferTimeDays: 77 }, {
    autopilotApproach: false,
    transferPlan: null
  });
  assert.equal(longCluster, 'Belt Ore Cluster 1 · 0.12 AU · 8.0 km/s');
  assert.ok(longCluster.length <= 39);
});

test('buildSurfaceSceneOverlays assembles outcrops, deduped beacons, waypoint, fine sparks, sky markers, and shadow', () => {
  const res = buildSurfaceSceneOverlays({
    sState: {
      probeWorldPos: [0, 5, 0],
      groundHeightM: 0,
      altitudeAglM: 5,
      drillActive: true,
      activeOutcrop: { color: [0.35, 0.96, 0.82] },
      outcrops: [{ id: 'oc-1', shortLabel: 'SiC Vein', x: 10, y: 1, z: 0, distM: 10, color: [0.35, 0.96, 0.82] }],
      deployedBeacons: [{ id: 'b-local', name: 'Alpha', worldPos: [4, 0, 3] }],
      customWaypoint: { x: -5, y: 0, z: 5, label: 'WP-1' }
    },
    eyeSurf: [0, 6, 12],
    distSurf: 12,
    timeS: 1.2,
    systemId: 'sys-1',
    bodyId: 'ast-2',
    evalHeightAt: () => 2,
    netStructures: {
      'b-local': { structureId: 'b-local', systemId: 'sys-1', bodyId: 'ast-2', name: 'Dup', surfacePosXZ: [4, 3] },
      'b-remote': { structureId: 'b-remote', systemId: 'sys-1', bodyId: 'ast-2', name: 'Peer Alpha', surfacePosXZ: [20, 0] },
      'b-other': { structureId: 'b-other', systemId: 'sys-1', bodyId: 'other-body', name: 'Wrong Body', surfacePosXZ: [1, 1] }
    },
    skyEphemeris: {
      sunSkyBody: { id: 'sun', name: 'Sol', kind: 0, posOffset: [100, 50, -100], radius: 40, distM: 1.5e11, color0: [1, 0.9, 0.7] },
      skySpheres: [
        { id: 'sun', name: 'Sol', kind: 0, posOffset: [100, 50, -100], radius: 40, distM: 1.5e11 },
        { id: 'giant', name: 'Jove', kind: 2, posOffset: [-100, 40, -120], radius: 80, distM: 4e8 },
        { id: 'rock', name: 'Minor', kind: 1, posOffset: [0, 20, -200], radius: 10, distM: 1e8 }
      ]
    },
    formatRangeFn: (m) => `${Math.round(m / 1e6)} Mm`
  });

  // 3 outcrop + 3 local beacon + 3 remote beacon + 2 waypoint + 6 drill sparks = 17 boxes
  assert.equal(res.surfBoxes.length, 17);
  const spark = res.surfBoxes[11];
  assert.deepEqual(spark.scale, [0.055, 0.055, 0.055]);
  assert.deepEqual(spark.color, [0.35, 0.96, 0.82]);
  assert.equal(res.radarBeacons.length, 2);
  assert.equal(res.radarBeacons[0].remote, false);
  assert.equal(res.radarBeacons[1].remote, true);
  assert.equal(res.surfaceMarkers.filter((m) => m.kind === 'sky').length, 2);
  const wpMarker = res.surfaceMarkers.find((m) => m.label.startsWith('WP-1'));
  const ocMarker = res.surfaceMarkers.find((m) => m.label.startsWith('SiC Vein'));
  assert.equal(wpMarker?.isNavTarget, true);
  assert.equal(ocMarker?.isNavTarget, false);
  assert.ok(res.sunCorona && res.sunCorona.posChart[0] === 100);
  assert.ok(res.groundShadow.radiusPx >= 14 && res.groundShadow.radiusPx <= 72);

  // Verify autopilotOutcropId marks targeted outcrop as isNavTarget
  const apRes = buildSurfaceSceneOverlays({
    sState: {
      probeWorldPos: [0, 5, 0],
      groundHeightM: 0,
      altitudeAglM: 5,
      autopilotOutcropId: 'oc-target',
      outcrops: [
        { id: 'oc-other', shortLabel: 'Other Vein', x: 5, y: 0, z: 0, distM: 5, color: [0.3, 0.8, 1.0] },
        { id: 'oc-target', shortLabel: 'Target Vein', x: -12, y: 0, z: -8, distM: 14, color: [1.0, 0.8, 0.2] }
      ]
    },
    eyeSurf: [0, 6, 12],
    distSurf: 12
  });
  assert.equal(apRes.surfaceMarkers.find((m) => m.label.startsWith('Other Vein'))?.isNavTarget, false);
  assert.equal(apRes.surfaceMarkers.find((m) => m.label.startsWith('Target Vein'))?.isNavTarget, true);

  // Auto-landing dust motes stay muted instead of neon blocks
  const dustRes = buildSurfaceSceneOverlays({
    sState: { probeWorldPos: [0, 4, 0], groundHeightM: 0, altitudeAglM: 4, autoLanding: true, drillActive: false }
  });
  assert.equal(dustRes.surfBoxes.length, 6);
  assert.ok(dustRes.surfBoxes[0].emissive <= 0.25);
  assert.deepEqual(dustRes.surfBoxes[0].scale, [0.055, 0.055, 0.055]);
});

test('computeSurfaceWorkshopCamera reproduces eyeSurf - pPos even with target offset and ground clamp', () => {
  const pPos = [12, 3.65, -8];
  const tgtSurf = [12, 4.30, -8]; // +0.65 m sky-framing target offset
  const eyeSurf = [18.4, 5.80, 2.5]; // clamped above ground height
  const wCam = computeSurfaceWorkshopCamera(pPos, eyeSurf, tgtSurf);
  assert.equal(wCam.fovYRad, WORKSHOP_OVERLAY_FOV_Y_RAD);
  assert.ok(Math.abs(wCam.target[1] - 0.65) < 1e-6);

  const cp = Math.cos(wCam.pitch);
  const sp = Math.sin(wCam.pitch);
  const reconstructedEyeRel = [
    wCam.target[0] + wCam.distance * cp * Math.sin(wCam.yaw),
    wCam.target[1] + wCam.distance * sp,
    wCam.target[2] + wCam.distance * cp * Math.cos(wCam.yaw)
  ];
  for (let i = 0; i < 3; i += 1) {
    assert.ok(Math.abs(reconstructedEyeRel[i] - (eyeSurf[i] - pPos[i])) < 1e-6, `Axis ${i} mismatch`);
  }

  // headingYaw offset rotates craft around +Y while keeping pitch, distance, and target locked
  const rotated = computeSurfaceWorkshopCamera(pPos, eyeSurf, tgtSurf, WORKSHOP_OVERLAY_FOV_Y_RAD, Math.PI / 3);
  assert.ok(Math.abs(rotated.yaw - (wCam.yaw - Math.PI / 3)) < 1e-6);
  assert.equal(rotated.pitch, wCam.pitch);
  assert.equal(rotated.distance, wCam.distance);
  assert.deepEqual(rotated.target, wCam.target);
});

test('computeTerrainSlopeDeg computes exact flat, 45°, and diagonal slopes', () => {
  assert.equal(computeTerrainSlopeDeg(() => 10, 0, 0), 0);
  const slope45 = computeTerrainSlopeDeg((x) => x, 5, -3);
  assert.ok(Math.abs(slope45 - 45.0) < 1e-6, `Expected 45°, got ${slope45}`);
  const diag = computeTerrainSlopeDeg((x, z) => 0.3 * x + 0.4 * z, 0, 0);
  const expDiag = Math.atan(0.5) * (180 / Math.PI);
  assert.ok(Math.abs(diag - expDiag) < 1e-6, `Expected ${expDiag}°, got ${diag}`);
});

test('formatSurfaceSiteLine, formatProbeTargetLine, formatOrbitalDisplay, and formatCargoBayRatioLine stay compact', () => {
  const flatSite = formatSurfaceSiteLine({ landingSite: { name: 'Highland NE-1 Borealis' }, terrainSlopeDeg: 4.2 });
  assert.equal(flatSite.text, 'Site: Highland NE-1 N. · Slope 4.2°');
  assert.equal(flatSite.steep, false);
  assert.ok(flatSite.text.length <= 38);

  const steepSite = formatSurfaceSiteLine({ landingSite: { name: 'Ridge Alpha Australis' }, terrainSlopeDeg: 22.7 });
  assert.equal(steepSite.steep, true);
  assert.equal(steepSite.color, '#fbbf24');
  assert.ok(steepSite.text.length <= 38);

  const subNepTarget = formatProbeTargetLine({ id: 'sn', name: 'Lyra-577 e (Sub-Neptune)' }, '28.3 Mm', null, { autopilotApproach: false });
  assert.equal(subNepTarget, 'Target: Lyra-577 e · 28.3 Mm');
  assert.ok(subNepTarget.length <= 38);

  const boundLine = formatOrbitalDisplay({ vCircMS: 8350, vEscMS: 11800, eccentricity: 1.0, periapsisAltM: -1, regime: 'Bound Orbit' });
  assert.equal(boundLine.text, 'v_c 8.35 · v_e 11.80 km/s · Bound');
  assert.ok(boundLine.text.length <= 38);

  const escLine = formatOrbitalDisplay({ vCircMS: 8350, vEscMS: 11800, eccentricity: 1.4, periapsisAltM: -1, regime: 'Hyperbolic Escape' });
  assert.equal(escLine.text, 'v_c 8.35 · v_e 11.80 km/s · Escape');
  assert.ok(escLine.text.length <= 38);

  const dayEc = formatOrbitalDisplay(
    { vCircMS: 7670, vEscMS: 10840, eccentricity: 0.002, periapsisAltM: 400_000, apoapsisAltM: 405_000, orbitalPeriodS: 5545, regime: 'Bound Orbit' },
    null,
    null,
    { hasEclipseOnOrbit: true, currentlyEclipsed: false, eclipseFractionOfOrbit: 0.35, eclipseDurationS: 1940, timeToNextEclipseS: 800, timeToExitEclipseS: 0 }
  );
  assert.match(dayEc.title, /Shadow 35% \(.*next in .*\)/);

  const nightEc = formatOrbitalDisplay(
    { vCircMS: 7670, vEscMS: 10840, eccentricity: 0.002, periapsisAltM: 400_000, apoapsisAltM: 405_000, orbitalPeriodS: 5545, regime: 'Bound Orbit' },
    null,
    null,
    { hasEclipseOnOrbit: true, currentlyEclipsed: true, eclipseFractionOfOrbit: 0.35, eclipseDurationS: 1940, timeToNextEclipseS: 0, timeToExitEclipseS: 620 }
  );
  assert.match(nightEc.title, /In Shadow \(exits in .*\)/);

  const normCargo = formatCargoBayRatioLine({ totalMassKg: 50_000, maxCapacityKg: 100_000 });
  assert.equal(normCargo.overCap, false);
  assert.equal(normCargo.pctClamped, 50);

  const overCargo = formatCargoBayRatioLine({ totalMassKg: 122_360, maxCapacityKg: 98_110 });
  assert.equal(overCargo.overCap, true);
  assert.equal(overCargo.color, '#fbbf24');
  assert.equal(overCargo.pctClamped, 100);
  assert.match(overCargo.text, /Over Cap/);
});

test('getMobilePanelTabSpec configures mobile drawer tabs and defaults per phase', () => {
  assert.deepEqual(getMobilePanelTabSpec(GAME_PHASES.GALAXY_SELECT), { showTabs: true, leftLabel: 'Galaxies', rightLabel: 'Star Info', defaultTab: 'right' });
  assert.deepEqual(getMobilePanelTabSpec(GAME_PHASES.SYSTEM_PREVIEW), { showTabs: true, leftLabel: 'Bodies', rightLabel: 'Inspector', defaultTab: 'right' });
  assert.deepEqual(getMobilePanelTabSpec(GAME_PHASES.PROBE_PLAY), { showTabs: true, leftLabel: 'Flight', rightLabel: 'Cargo', defaultTab: 'left' });
  assert.deepEqual(getMobilePanelTabSpec(GAME_PHASES.PLANET_SURFACE), { showTabs: true, leftLabel: 'Surface', rightLabel: 'Cargo', defaultTab: 'left' });
  assert.deepEqual(getMobilePanelTabSpec(GAME_PHASES.WORKSHOP_BUILD), { showTabs: true, leftLabel: null, rightLabel: 'Workshop', defaultTab: 'right' });
  assert.equal(getMobilePanelTabSpec(GAME_PHASES.BIG_BANG).showTabs, false);
  assert.equal(getMobilePanelTabSpec(GAME_PHASES.NEBULAR_GENESIS).showTabs, false);
});

test('buildDefaultSurfaceBeaconName strips parentheticals, numbers sequentially, and caps length', () => {
  assert.equal(buildDefaultSurfaceBeaconName({ name: 'Draco-701 b (Super-Earth)' }, null, 1), 'Draco-701 b Outpost #1');
  assert.equal(buildDefaultSurfaceBeaconName({ name: 'Draco-701 b (Super-Earth)' }, null, 2), 'Draco-701 b Outpost #2');
  const longName = buildDefaultSurfaceBeaconName({ name: 'Very Long Astronomical System Designation Alpha-999' }, null, 12);
  assert.ok(longName.length <= 40);
});
