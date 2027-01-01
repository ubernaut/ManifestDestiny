import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const shotDir = resolve('test-results/screenshots');

async function sampleSpanSeries(page, samples = 10, intervalMs = 150) {
  const series = [];
  for (let i = 0; i < samples; i += 1) {
    series.push(await page.evaluate(() => window.__manifestDestiny.getCameraState().log10SpanM));
    await page.waitForTimeout(intervalMs);
  }
  return series;
}

test('full Milestone 5 loop: GPU mote click -> continuous zero-hard-cut 40-OOM zoom -> true 1:1 scale -> transparent Workshop PBR overlay', async ({ page }) => {
  mkdirSync(shotDir, { recursive: true });
  const errors = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const txt = msg.text();
      if (/secretworkshop\.net|WebSocket|Failed to load resource.*relay-config/i.test(txt)) return;
      errors.push(`console.error: ${txt}`);
    }
  });

  await page.goto('/?fresh=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(window.__manifestDestiny), { timeout: 30_000 });

  // 1. BIG BANG at 10^24.6 m
  await page.waitForTimeout(1500);
  const bbState1 = await page.evaluate(() => window.__manifestDestiny.getState());
  const bbCam = await page.evaluate(() => window.__manifestDestiny.getCameraState());
  expect(bbState1.sm.phase).toBe('BIG_BANG');
  expect(bbState1.cosmology.ageGyr).toBeGreaterThan(0.05);
  expect(bbCam.log10SpanM).toBeGreaterThan(23.5);
  expect(bbCam.centerBlend).toBeGreaterThan(0.95);
  await page.screenshot({ path: `${shotDir}/01-big-bang.png` });

  // 2. Skip to 16.0 Gyr -> verify continuous zoom progression into GALAXY_SELECT (24.6 -> 20.9)
  await page.getByTestId('skip-bigbang').click();
  await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'GALAXY_SELECT', { timeout: 30_000 });
  const bbToGalSpans = await sampleSpanSeries(page, 10, 160);
  expect(bbToGalSpans[0]).toBeGreaterThan(bbToGalSpans[bbToGalSpans.length - 1] + 0.3);
  await page.waitForTimeout(600);
  await expect(page.getByTestId('toggle-galaxy-freeze')).toBeVisible();
  await page.getByTestId('toggle-galaxy-freeze').click();
  await expect(page.getByTestId('galaxy-settle-status')).toContainText('frozen');
  await page.getByTestId('toggle-galaxy-freeze').click();
  await page.getByTestId('star-sort-metal').click();
  const metalOrder = await page.evaluate(() =>
    Array.from(document.querySelectorAll('#panel-left [data-testid^="star-"]'))
      .filter((el) => /^star-\d+$/.test(el.dataset.testid || ''))
      .map((el) => {
        const m = (el.textContent || '').match(/\[Fe\/H\]\s*([+-]?\d+\.\d+)/);
        return m ? Number(m[1]) : null;
      })
      .filter((v) => v !== null)
  );
  expect(metalOrder.length).toBeGreaterThan(2);
  expect(metalOrder[0]).toBeGreaterThanOrEqual(metalOrder[metalOrder.length - 1]);
  await page.getByTestId('star-sort-mass').click();
  await page.getByTestId('star-sort-default').click();
  const galState = await page.evaluate(() => window.__manifestDestiny.getState());
  const galCam = await page.evaluate(() => window.__manifestDestiny.getCameraState());
  expect(galState.activeGalaxy).toMatch(/^gal-spiral-/);
  expect(galState.cosmology.ageGyr).toBeCloseTo(16.0, 2);
  expect(galCam.centerBlend).toBeLessThan(0.05);
  await page.screenshot({ path: `${shotDir}/02-galaxy-select.png` });

  // 2b. Pull smoothly out to Cosmic Web scale via Scale Ladder -> verify 16 Gyr spiral halo reticles + direct click!
  await page.getByTestId('scale-stop-web').click();
  await page.waitForFunction(() => window.__manifestDestiny.getCameraState().log10SpanM > 23.8, { timeout: 15_000 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${shotDir}/13-cosmic-web-halos.png` });
  const haloTarget = await page.evaluate(() => {
    const md = window.__manifestDestiny;
    const h = md.getProjectedHaloScreenPos();
    if (!h) return null;
    const el = document.elementFromPoint(h.x, h.y);
    return { ...h, hitId: el?.id || el?.tagName };
  });
  if (haloTarget && haloTarget.hitId === 'md-canvas' && haloTarget.x > 300 && haloTarget.x < 980) {
    await page.mouse.click(haloTarget.x, haloTarget.y);
    await page.waitForFunction((id) => window.__manifestDestiny.getState().activeGalaxy === id, haloTarget.id, { timeout: 15_000 });
    await page.evaluate(() => window.__manifestDestiny.selectGalaxy('gal-spiral-0'));
  }
  await page.getByTestId('scale-stop-galaxy').click();
  await page.waitForFunction(() => window.__manifestDestiny.getCameraState().log10SpanM < 21.6, { timeout: 15_000 });
  await page.waitForTimeout(300);

  // 2c. Open & close `?` Help Manual modal
  await page.getByTestId('open-help').click();
  await expect(page.getByTestId('help-modal')).toBeVisible();
  await page.getByTestId('close-help').click();
  await expect(page.getByTestId('help-modal')).toHaveClass(/hidden/);

  // 3. CLICK AN ACTUAL LIVE GPU STAR MOTE ON #md-canvas!
  const beforeMote = await page.evaluate(() => window.__manifestDestiny.getLastPickedMote());
  const moteCandidates = await page.evaluate(() => {
    const md = window.__manifestDestiny;
    const out = [];
    for (let i = 1; i < 12; i += 1) {
      const p = md.getSampleMoteScreenPos(i);
      if (!p) continue;
      const el = document.elementFromPoint(p.x, p.y);
      out.push({ ...p, rosterIdx: i, hitId: el?.id || el?.tagName });
    }
    return out;
  });
  const moteScreen = moteCandidates.find((c) => c.hitId === 'md-canvas' && c.index !== beforeMote?.index && c.x > 310 && c.x < 970 && c.y > 90 && c.y < 640);
  console.log('beforeMote:', beforeMote, 'picked target:', moteScreen, 'all:', moteCandidates.length);
  expect(moteScreen).toBeTruthy();
  await page.mouse.click(moteScreen.x, moteScreen.y);
  await page.waitForTimeout(800);
  const afterMote = await page.evaluate(() => window.__manifestDestiny.getLastPickedMote());
  console.log('afterMote:', afterMote);
  expect(afterMote).not.toBeNull();
  expect(afterMote.id).toMatch(/:mote-\d+$/);
  expect(afterMote.index).not.toBe(beforeMote?.index);
  await page.screenshot({ path: `${shotDir}/02b-galaxy-mote-clicked.png` });

  // 4. Simulate the GPU-picked star mote -> continuous dive (20.9 -> 12.6) into NEBULAR_GENESIS!
  await page.getByTestId('simulate-star').click();
  await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'NEBULAR_GENESIS', { timeout: 20_000 });
  const galToNebSpans = await sampleSpanSeries(page, 10, 170);
  expect(galToNebSpans[0]).toBeGreaterThan(galToNebSpans[galToNebSpans.length - 1] + 2.0);
  const firstStarId = (await page.evaluate(() => window.__manifestDestiny.getState())).sm.selectedSystemId;
  await page.screenshot({ path: `${shotDir}/03-nebular-genesis.png` });

  // 5. Complete coalescence -> SYSTEM_PREVIEW at true 1:1 AU scale (`log10SpanM ≈ 12.6`)
  await page.getByTestId('neb-complete').click();
  await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'SYSTEM_PREVIEW', { timeout: 30_000 });
  await page.waitForTimeout(2600);
  const sys1 = await page.evaluate(() => window.__manifestDestiny.getState());
  const sysCam = await page.evaluate(() => window.__manifestDestiny.getCameraState());
  expect(sys1.system.planetCount).toBeGreaterThanOrEqual(1);
  expect(sysCam.log10SpanM).toBeGreaterThan(11.8);
  expect(sysCam.log10SpanM).toBeLessThan(13.5);
  await expect(page.getByTestId('orbital-spectrograph')).toBeVisible();
  await expect(page.getByTestId('sph-status-card')).toBeVisible();
  const tempTitle = await page.getByTestId('inspector-temp').getAttribute('title');
  expect(tempTitle || '').toContain('T_eq ');
  expect(tempTitle || '').toContain('A_B=');
  expect(tempTitle || '').toContain('Jeans:');
  await page.getByTestId('sys-speed-16').click();
  await page.screenshot({ path: `${shotDir}/04-system-preview-true-scale.png` });

  // 5a. Capture habitable ocean / super-earth SPH world closeup if present in first system
  const habitableBodyId = await page.evaluate(() => {
    const summary = window.__manifestDestiny.getState().bodiesSummary || [];
    const atmo = summary.find((b) => !b.isStar && b.radiusKm < 16_000 && b.surfacePressurePa >= 500);
    if (atmo) return atmo.id;
    const btns = Array.from(document.querySelectorAll('[data-testid^="body-"]'));
    for (const b of btns) {
      const txt = b.textContent?.toLowerCase() || '';
      if (txt.includes('super-earth') || txt.includes('earth-like') || txt.includes('ocean') || txt.includes('terrestrial') || txt.includes('greenhouse') || txt.includes('arid') || txt.includes('temperate') || txt.includes('titan')) {
        return b.dataset.testid.replace(/^body-/, '');
      }
    }
    return null;
  });
  let returnedToGalaxy = false;
  if (habitableBodyId) {
    await page.getByTestId(`body-${habitableBodyId}`).click();
    await page.waitForFunction(() => ['ready', 'error', 'analytic-only'].includes(window.__manifestDestiny.getState().inspection.status), { timeout: 25_000 });
    await page.getByTestId('toggle-planet-focus').click();
    await page.waitForFunction(() => !window.__manifestDestiny.getCameraState().isFlying, { timeout: 15_000 });
    await page.waitForTimeout(450);
    await page.screenshot({ path: `${shotDir}/04b-habitable-world-sph.png` });
    const canLandHab = await page.getByTestId('deploy-and-land').isVisible().catch(() => false)
      && await page.getByTestId('deploy-and-land').isEnabled().catch(() => false);
    if (canLandHab) {
      const landTip = await page.getByTestId('deploy-and-land').getAttribute('title');
      expect(landTip).toContain('Entry:');
      expect(landTip).toContain('Return Δv');
      await page.getByTestId('deploy-and-land').click();
      await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'PLANET_SURFACE', { timeout: 30_000 });
      await page.waitForTimeout(600);
      await page.screenshot({ path: `${shotDir}/15d-atmospheric-surface-landing.png` });
      await page.getByTestId('launch-to-orbit').click();
      await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'PROBE_PLAY', { timeout: 15_000 });
      await page.getByTestId('probe-back-galaxy').click();
      await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'GALAXY_SELECT', { timeout: 20_000 });
      returnedToGalaxy = true;
    } else {
      await page.getByTestId('toggle-planet-focus').click();
      await page.waitForFunction(() => !window.__manifestDestiny.getCameraState().isFlying, { timeout: 15_000 });
    }
  }

  // 6. Smoothly pull back to galaxy -> pick Star #3 -> simulate -> SPH geology -> true-scale planet close-up!
  if (!returnedToGalaxy) {
    await page.getByTestId('back-to-galaxy').click();
    await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'GALAXY_SELECT', { timeout: 20_000 });
  }
  await page.waitForTimeout(900);
  await page.getByTestId('star-3').click();
  await page.getByTestId('simulate-star').click();
  await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'NEBULAR_GENESIS', { timeout: 20_000 });
  await page.getByTestId('neb-complete').click();
  await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'SYSTEM_PREVIEW', { timeout: 30_000 });
  await page.waitForFunction(() => ['ready', 'analytic-only', 'error'].includes(window.__manifestDestiny.getState().inspection.status), { timeout: 25_000 });
  const sys2 = await page.evaluate(() => window.__manifestDestiny.getState());
  expect(sys2.sm.selectedSystemId).not.toBe(firstStarId);

  // 5b. Check interior cutaway canvas + pick a rocky/moon body eligible for real ULG2 3D SPH geology!
  await expect(page.getByTestId('interior-cutaway')).toBeVisible();
  const rockyBodyId = await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('[data-testid^="body-"]'));
    for (const b of btns) {
      const txt = b.textContent?.toLowerCase() || '';
      if (txt.includes('moon') || txt.includes('terrestrial') || txt.includes('rocky') || txt.includes('super-earth') || txt.includes('lava') || txt.includes('ocean') || txt.includes('desert')) {
        return b.dataset.testid.replace(/^body-/, '');
      }
    }
    return null;
  });
  if (rockyBodyId) {
    await page.getByTestId(`body-${rockyBodyId}`).click();
    await page.waitForFunction(() => ['ready', 'error', 'analytic-only'].includes(window.__manifestDestiny.getState().inspection.status), { timeout: 25_000 });
    await expect(page.getByTestId('geology-minerals-card')).toBeVisible({ timeout: 5_000 });
    await page.getByTestId('toggle-planet-focus').click();
    await page.waitForFunction(() => !window.__manifestDestiny.getCameraState().isFlying, { timeout: 15_000 });
    await page.waitForTimeout(500);
    await expect(page.getByTestId('toggle-sph-xray')).toBeVisible();
    await page.screenshot({ path: `${shotDir}/11-rocky-sph-true-scale.png` });
    await page.getByTestId('toggle-sph-xray').click();
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${shotDir}/11b-rocky-sph-xray.png` });
    await page.getByTestId('toggle-sph-xray').click();
    await page.getByTestId('toggle-planet-focus').click();
    await page.waitForFunction(() => !window.__manifestDestiny.getCameraState().isFlying, { timeout: 15_000 });
  }

  // 5b-ii. Contrast audit: icy cryo-moon SPH shading (`isCryo`)
  const icyBodyId = await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('[data-testid^="body-"]'));
    for (const b of btns) {
      const txt = b.textContent?.toLowerCase() || '';
      if (txt.includes('icy-moon') || txt.includes('cryo')) {
        return b.dataset.testid.replace(/^body-/, '');
      }
    }
    return null;
  });
  if (icyBodyId && icyBodyId !== rockyBodyId) {
    await page.getByTestId(`body-${icyBodyId}`).click();
    await page.waitForFunction(() => ['ready', 'error', 'analytic-only'].includes(window.__manifestDestiny.getState().inspection.status), { timeout: 25_000 });
    await page.getByTestId('toggle-planet-focus').click();
    await page.waitForFunction(() => !window.__manifestDestiny.getCameraState().isFlying, { timeout: 15_000 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${shotDir}/11c-icy-moon-sph.png` });
    await page.getByTestId('toggle-planet-focus').click();
    await page.waitForFunction(() => !window.__manifestDestiny.getCameraState().isFlying, { timeout: 15_000 });
    if (rockyBodyId) {
      await page.getByTestId(`body-${rockyBodyId}`).click();
    }
  }

  // 5c. Jagged triaxial asteroid belt cluster close-up screenshot (`kind == 3u`)
  const hasAsteroidCluster = await page.locator('[data-testid="body-asteroid-cluster-1"]').count();
  if (hasAsteroidCluster > 0) {
    await page.getByTestId('body-asteroid-cluster-1').click();
    await page.getByTestId('toggle-planet-focus').click();
    await page.waitForFunction(() => !window.__manifestDestiny.getCameraState().isFlying, { timeout: 15_000 });
    await page.waitForTimeout(450);
    await page.screenshot({ path: `${shotDir}/14-asteroid-jagged-closeup.png` });
    await page.getByTestId('toggle-planet-focus').click();
    await page.waitForFunction(() => !window.__manifestDestiny.getCameraState().isFlying, { timeout: 15_000 });
    if (rockyBodyId) {
      await page.getByTestId(`body-${rockyBodyId}`).click();
    }
  }

  // Focus selected planet -> verify continuous dive to true `idealBodyFramingLog10Span` (~10^7..10^9 m)!
  await page.getByTestId('toggle-planet-focus').click();
  await page.waitForFunction(() => !window.__manifestDestiny.getCameraState().isFlying, { timeout: 15_000 });
  await page.waitForTimeout(400);
  const planetCam = await page.evaluate(() => window.__manifestDestiny.getCameraState());
  expect(planetCam.log10SpanM).toBeGreaterThan(5.8);
  expect(planetCam.log10SpanM).toBeLessThan(9.6);
  await page.screenshot({ path: `${shotDir}/05-planet-closeup-true-scale.png` });

  // 7. Deploy 4-meter VNProbe -> continuous dive to `log10SpanM ≈ 1.05` (real Workshop PBR craft over true-scale planet!)
  await page.getByTestId('deploy-probe').click();
  await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'PROBE_PLAY', { timeout: 15_000 });
  await page.waitForFunction(() => !window.__manifestDestiny.getCameraState().isFlying, { timeout: 15_000 });
  await page.waitForTimeout(400);
  const probeCam = await page.evaluate(() => window.__manifestDestiny.getCameraState());
  expect(probeCam.log10SpanM).toBeGreaterThan(0.6);
  expect(probeCam.log10SpanM).toBeLessThan(1.7);
  await expect(page.getByTestId('probe-thermal-readout')).toBeVisible({ timeout: 5_000 });
  await expect(page.getByTestId('probe-harvest-mode')).toBeVisible({ timeout: 5_000 });
  const initialHarvestText = await page.getByTestId('probe-harvest-mode').textContent();
  expect(initialHarvestText).toContain('×');
  const landBox = await page.getByTestId('land-on-planet').boundingBox();
  expect(landBox).not.toBeNull();
  expect(landBox.y + landBox.height).toBeLessThanOrEqual(680);
  await page.screenshot({ path: `${shotDir}/06-probe-4m-true-scale.png` });

  // 7a. Verify live Hohmann transfer telemetry by selecting a distant body, then returning selection to current target
  const hohmannCheck = await page.evaluate(() => {
    const st = window.__manifestDestiny.getState();
    const curId = st.sm.selectedBodyId;
    const navIds = Array.from(document.querySelectorAll('[data-testid^="nav-"]'))
      .map((el) => el.dataset.testid.replace(/^nav-/, ''))
      .filter((id) => id !== curId);
    return { curId, navIds };
  });
  let foundHohmann = false;
  let sawDifferentHarvestMode = false;
  for (const candId of hohmannCheck.navIds.slice(0, 6)) {
    await page.getByTestId(`nav-${candId}`).click();
    await page.waitForTimeout(80);
    const modeNow = await page.getByTestId('probe-harvest-mode').textContent();
    if (modeNow && modeNow !== initialHarvestText) sawDifferentHarvestMode = true;
    const ht = await page.evaluate(() => window.__manifestDestiny.getState().hohmannTransfer);
    if (ht && ht.dvTotalMS > 100 && ht.transferTimeDays > 1) {
      await expect(page.locator('#md-probe-live-target')).toContainText(/\d+\.\d+ km\/s/);
      const tip = await page.locator('#md-probe-live-target').getAttribute('title');
      expect(tip).toContain('Hohmann');
      foundHohmann = true;
      if (sawDifferentHarvestMode) break;
    }
  }
  expect(foundHohmann).toBe(true);
  expect(sawDifferentHarvestMode).toBe(true);
  if (hohmannCheck.curId) {
    await page.getByTestId(`nav-${hohmannCheck.curId}`).click();
    await page.waitForTimeout(120);
  }

  // 7a-ii. Fire exact Circularize Orbit burn and verify live tidal co-moving free orbit holds e ≈ 0.00!
  await page.getByTestId('probe-circularize').click();
  await page.waitForTimeout(260);
  const circState = await page.evaluate(() => window.__manifestDestiny.getState());
  expect(circState.probe.freeOrbit).toBe(true);
  expect(circState.orbitalTelemetry).not.toBeNull();
  expect(circState.orbitalTelemetry.eccentricity).toBeLessThan(0.05);
  if (circState.eclipse?.inUmbra) {
    expect(circState.solarRadiationAccel.radPressurePa).toBe(0);
  } else {
    expect(circState.solarRadiationAccel.radPressurePa).toBeGreaterThan(0);
  }
  expect(circState.capabilities.solarAreaM2).toBeGreaterThan(0);
  const thermTitle = await page.locator('#md-probe-live-thermal').getAttribute('title');
  expect(thermTitle).toContain('SRP ');
  await expect(page.locator('#md-probe-live-orbit')).toContainText('e=0.0');
  const orbitTitle = await page.locator('#md-probe-live-orbit').getAttribute('title');
  expect(orbitTitle).toContain('Pe ');
  expect(orbitTitle).toContain('T ');
  const landBoxAfter = await page.getByTestId('land-on-planet').boundingBox();
  expect(landBoxAfter).not.toBeNull();
  expect(landBoxAfter.y + landBoxAfter.height).toBeLessThanOrEqual(680);
  await page.screenshot({ path: `${shotDir}/06-probe-4m-true-scale.png` });

  // 7b. Land VNProbe directly on the planetary surface (SPH geology patch + curved ULG2 GPU terrain!)
  const canLand = await page.getByTestId('land-on-planet').isEnabled();
  if (canLand) {
    await page.getByTestId('land-on-planet').click();
    await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'PLANET_SURFACE', { timeout: 30_000 });
    const firstOutcrop = page.locator('[data-testid^="outcrop-"]').first();
    await expect(firstOutcrop).toBeVisible({ timeout: 5_000 });
    await firstOutcrop.click();
    await page.waitForTimeout(600);
    await page.getByTestId('surface-drill').click();
    await page.getByTestId('deploy-surface-beacon').click();
    await page.getByTestId('surface-core-sample').click();
    await expect(page.getByTestId('surface-assay-card')).toBeVisible({ timeout: 5_000 });
    await page.waitForFunction(() => window.__manifestDestiny.getState().inventory.totalMassKg > 200, { timeout: 25_000 });
    await page.waitForTimeout(350);
    await page.screenshot({ path: `${shotDir}/15-planet-surface-landed.png` });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(250);
    await expect(page.getByTestId('touch-drill')).toBeVisible();
    await expect(page.getByTestId('touch-touchdown')).toBeVisible();
    await expect(page.getByTestId('mobile-tab-left')).toBeVisible();
    await expect(page.getByTestId('mobile-tab-right')).toBeVisible();
    await expect(page.getByTestId('mobile-tab-clear')).toBeVisible();
    await page.getByTestId('mobile-tab-right').click();
    await expect(page.locator('#panel-right')).toBeVisible();
    await expect(page.locator('#panel-left')).toBeHidden();
    await page.getByTestId('mobile-tab-clear').click();
    await expect(page.locator('#panel-left')).toBeHidden();
    await expect(page.locator('#panel-right')).toBeHidden();
    await page.getByTestId('mobile-tab-left').click();
    await expect(page.locator('#panel-left')).toBeVisible();
    await expect(page.locator('#panel-right')).toBeHidden();
    const surfScrollW = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(surfScrollW).toBeLessThanOrEqual(395);
    await page.screenshot({ path: `${shotDir}/15b-mobile-surface-layout.png` });
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.waitForTimeout(250);
    await page.getByTestId('open-workshop').click();
    await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'WORKSHOP_BUILD', { timeout: 15_000 });
    await page.waitForFunction(() => !window.__manifestDestiny.getCameraState().isFlying, { timeout: 15_000 });
    await page.waitForTimeout(350);
    await expect(page.getByTestId('fab-planetary-core-drill')).toBeVisible({ timeout: 5_000 });
    await expect(page.getByTestId('preset-surface-geology-lander')).toBeVisible({ timeout: 5_000 });
    const surfBefore = await page.evaluate(() => window.__manifestDestiny.getState());
    await page.getByTestId('fab-planetary-core-drill').click();
    await expect(page.getByTestId('ws-deficit-banner')).toBeVisible({ timeout: 5_000 });
    expect((await page.evaluate(() => window.__manifestDestiny.getState())).workshopParts).toBe(surfBefore.workshopParts);
    const wingAfford = await page.evaluate(() => window.__manifestDestiny.workshopBridge.previewBlueprintCost('solar-collector-wing')?.affordable === true);
    expect(wingAfford).toBe(true);
    await page.getByTestId('fab-solar-collector-wing').click();
    await page.waitForTimeout(500);
    const surfAfter = await page.evaluate(() => window.__manifestDestiny.getState());
    expect(surfAfter.workshopParts).toBeGreaterThan(surfBefore.workshopParts);
    expect(surfAfter.inventory.totalMassKg).toBeLessThan(surfBefore.inventory.totalMassKg);
    expect(surfAfter.capabilities.solarAreaM2).toBeGreaterThan(surfBefore.capabilities.solarAreaM2);
    if (surfAfter.localSolarFluxWM2 > 0) {
      expect(surfAfter.capabilities.solarPowerW).toBeGreaterThan(surfBefore.capabilities.solarPowerW);
      expect(surfAfter.capabilities.powerW).toBeGreaterThan(surfBefore.capabilities.powerW);
    } else {
      // Genuine total planetary eclipse (e.g. moon behind parent gas giant): zero solar flux yields 0 W
      expect(surfAfter.capabilities.solarPowerW).toBe(0);
    }
    await page.evaluate(() => {
      const p = document.getElementById('panel-right');
      if (p) p.scrollTop = 0;
    });
    await page.waitForTimeout(100);
    await page.screenshot({ path: `${shotDir}/15c-field-workshop-on-surface.png` });
    await page.getByTestId('close-workshop').click();
    await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'PLANET_SURFACE', { timeout: 15_000 });
    await page.waitForTimeout(250);
    await page.getByTestId('launch-to-orbit').click();
    await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'PROBE_PLAY', { timeout: 15_000 });
    await page.waitForTimeout(400);
  }

  // 8. Open Workshop Fabricator (NO hard cut! Transparent PBR overlay at ~8 m) -> verify build blocked
  await page.getByTestId('open-workshop').click();
  await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'WORKSHOP_BUILD', { timeout: 15_000 });
  await page.waitForFunction(() => !window.__manifestDestiny.getCameraState().isFlying, { timeout: 15_000 });
  await page.waitForTimeout(400);
  const partsBefore = (await page.evaluate(() => window.__manifestDestiny.getState())).workshopParts;
  await page.getByTestId('fab-cargo-hopper-tank').click();
  await expect(page.getByTestId('ws-deficit-banner')).toBeVisible();
  await expect(page.getByTestId('ws-deficit-banner')).toContainText('Best sources');
  await expect(page.locator('[data-testid^="ws-source-rec-"]').first()).toBeVisible();
  expect((await page.evaluate(() => window.__manifestDestiny.getState())).workshopParts).toBe(partsBefore);
  await page.screenshot({ path: `${shotDir}/07-workshop-overlay-blocked.png` });

  // 8b. Click Mining-Source Advisor button -> returns to PROBE_PLAY with recommended body locked!
  const recBtn = page.locator('[data-testid^="ws-source-rec-"]').first();
  await recBtn.click();
  await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'PROBE_PLAY', { timeout: 15_000 });
  await page.waitForFunction(() => !window.__manifestDestiny.getCameraState().isFlying, { timeout: 15_000 });

  // 8c. Run live curved Hohmann Transfer Autopilot to asteroid-cluster-1 (or another non-current body)
  const transferPlanInfo = await page.evaluate(() => {
    const st = window.__manifestDestiny.getState();
    const curId = st.probe.targetBodyId || st.sm.selectedBodyId;
    const navIds = Array.from(document.querySelectorAll('[data-testid^="nav-"]'))
      .map((el) => el.dataset.testid.replace(/^nav-/, ''));
    const hasAst = navIds.includes('asteroid-cluster-1');
    const targetId = hasAst && curId !== 'asteroid-cluster-1'
      ? 'asteroid-cluster-1'
      : (navIds.find((id) => id !== curId) || curId);
    return { curId, targetId, hasAst: targetId === 'asteroid-cluster-1' };
  });
  await page.getByTestId(`nav-${transferPlanInfo.targetId}`).click();
  await page.waitForTimeout(100);
  await page.getByTestId('probe-approach').click();
  await page.waitForTimeout(450);
  const midTransfer = await page.evaluate(() => window.__manifestDestiny.getState().probe);
  if (midTransfer.autopilotApproach) {
    expect(midTransfer.throttle).toBeGreaterThan(0.2);
    await expect(page.getByTestId('probe-approach')).toContainText('Cancel Transfer');
    await page.screenshot({ path: `${shotDir}/08a-hohmann-transfer-burn.png` });
  }
  await page.waitForFunction(() => window.__manifestDestiny.getState().probe.autopilotApproach === false, { timeout: 15_000 });
  const arrivedState = await page.evaluate(() => window.__manifestDestiny.getState());
  expect(arrivedState.probe.freeOrbit).toBe(true);
  expect(arrivedState.orbitalTelemetry?.eccentricity ?? 1).toBeLessThan(0.05);

  // 9. Harvest resources -> re-open Workshop -> fabricate module (+ Child VNProbe replica) & verify deduction
  const harvestGoalKg = transferPlanInfo.hasAst ? 125_000 : 45_000;
  const harvestedOk = await page.evaluate((goal) => window.__manifestDestiny.approachAndHarvestFast(goal), harvestGoalKg);
  expect(harvestedOk).toBe(true);
  await page.waitForTimeout(900);
  const cargoAfter = (await page.evaluate(() => window.__manifestDestiny.getState())).inventory;
  expect(cargoAfter.totalMassKg).toBeGreaterThan(1000);
  await page.screenshot({ path: `${shotDir}/08-probe-mining.png` });

  await page.getByTestId('open-workshop').click();
  await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'WORKSHOP_BUILD', { timeout: 15_000 });
  await page.waitForFunction(() => !window.__manifestDestiny.getCameraState().isFlying, { timeout: 15_000 });
  await page.waitForTimeout(400);
  // Read cargo strictly inside paused WORKSHOP_BUILD right before manufacturing so mining stops racing deduction
  const cargoBeforeBuild = (await page.evaluate(() => window.__manifestDestiny.getState())).inventory;
  const builtRes = await page.evaluate(() => {
    const md = window.__manifestDestiny;
    const bp = md.workshopBridge.previewBlueprintCost('solar-collector-wing');
    const cargo = md.workshopBridge.previewBlueprintCost('cargo-hopper-tank');
    if (bp?.affordable) return 'solar-collector-wing';
    if (cargo?.affordable) return 'cargo-hopper-tank';
    const boxRes = md.workshopBridge.tryAddPrimitive({ shape: 'Box', material: 'Fe', scale: [0.12, 0.12, 0.12], pos: [0, 0.8, 0] });
    return boxRes.ok ? 'fe-box' : null;
  });
  if (builtRes === 'cargo-hopper-tank' || builtRes === 'solar-collector-wing') {
    await page.getByTestId(`fab-${builtRes}`).click();
    await page.waitForTimeout(300);
  }
  let builtReplica = false;
  const replicaAfford = await page.evaluate(() => window.__manifestDestiny.workshopBridge.previewBlueprintCost('child-vnprobe-replica')?.affordable === true);
  if (replicaAfford) {
    await page.getByTestId('fab-child-vnprobe-replica').click();
    await page.waitForTimeout(350);
    const fCount = await page.evaluate(() => window.__manifestDestiny.childFleet.getFleetSummary().count);
    expect(fCount).toBeGreaterThanOrEqual(1);
    builtReplica = true;
  }
  await page.waitForTimeout(450);
  const finalState = await page.evaluate(() => window.__manifestDestiny.getState());
  expect(finalState.workshopParts).toBeGreaterThan(partsBefore);
  expect(finalState.inventory.totalMassKg).toBeLessThan(cargoBeforeBuild.totalMassKg);

  // 9b. Direct 3D Workshop canvas part click + position nudge (+0.15 m Y)
  const beforeNudge = await page.evaluate(() => {
    const md = window.__manifestDestiny;
    const parts = md.workshopBridge.getAssembly().parts;
    let pickPt = null;
    for (let i = 0; i < parts.length; i += 1) {
      const p = md.getWorkshopPartScreenPos(i);
      if (p && p.x > 20 && p.x < window.innerWidth - 380 && p.y > 60 && p.y < window.innerHeight - 60) {
        pickPt = p;
        break;
      }
    }
    return { pickPt, origYs: parts.map((p) => (p.pos || [0, 0, 0])[1]) };
  });
  expect(beforeNudge.pickPt).not.toBeNull();
  await page.mouse.click(beforeNudge.pickPt.x, beforeNudge.pickPt.y);
  await expect(page.getByTestId('ws-selected-inspector')).toBeVisible({ timeout: 5_000 });
  await page.getByTestId('ws-nudge-y-plus').click();
  const afterYs = await page.evaluate(() => window.__manifestDestiny.workshopBridge.getAssembly().parts.map((p) => (p.pos || [0, 0, 0])[1]));
  const nudgedAny = afterYs.some((y, idx) => y > beforeNudge.origYs[idx] + 0.12);
  expect(nudgedAny).toBe(true);
  await page.screenshot({ path: `${shotDir}/09-workshop-built.png` });

  // 10. Start live ULG2 multiphysics DAG test inside transparent Workshop overlay
  await page.getByTestId('ws-physics-test').click();
  await page.waitForTimeout(2000);
  const physState = await page.evaluate(() => window.__manifestDestiny.getState());
  expect(physState.workshopPhysicsPlaying).toBe(true);
  const stepNum = Number(physState.workshopPhysicsTelemetry?.stepCount ?? physState.workshopPhysicsTelemetry?.stepIndex ?? 0);
  expect(stepNum).toBeGreaterThan(0);
  await page.screenshot({ path: `${shotDir}/10-workshop-multiphysics.png` });

  // 11. Verify Scale Ladder smooth flight (Workshop -> System AU -> 4 m Probe)
  await page.getByTestId('scale-stop-system').click();
  await page.waitForFunction(() => window.__manifestDestiny.getCameraState().log10SpanM > 6.0, { timeout: 15_000 });
  const sysJumpSpan = (await page.evaluate(() => window.__manifestDestiny.getCameraState())).log10SpanM;
  expect(sysJumpSpan).toBeGreaterThan(6.0);
  await page.getByTestId('scale-stop-probe').click();
  await page.waitForFunction(() => !window.__manifestDestiny.getCameraState().isFlying, { timeout: 15_000 });

  // 11b. scale-stop-system already exited WORKSHOP_BUILD -> verify live Child VNProbe Fleet readout, Assign Fleet & capture screenshot
  const phaseAfterLadder = await page.evaluate(() => window.__manifestDestiny.getState().sm.phase);
  if (phaseAfterLadder === 'WORKSHOP_BUILD') {
    await page.getByTestId('close-workshop').click();
  }
  await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'PROBE_PLAY', { timeout: 15_000 });
  if (builtReplica) {
    await expect(page.getByTestId('probe-fleet-readout')).toContainText('Child Probes: 1');
    const fleetTargetPlan = await page.evaluate(() => {
      const st = window.__manifestDestiny.getState();
      const curId = st.probe.targetBodyId;
      const navIds = Array.from(document.querySelectorAll('[data-testid^="nav-"]'))
        .map((el) => el.dataset.testid.replace(/^nav-/, ''));
      const gasBody = (st.bodiesSummary || []).find(
        (b) => !b.isStar && b.id !== curId && navIds.includes(b.id) && /gas-giant|ice-giant|neptune|jupiter/i.test(b.planetClass || '')
      );
      if (gasBody) {
        return { id: gasBody.id, isGas: true, isGasGiant: /gas-giant|jupiter/i.test(gasBody.planetClass || '') };
      }
      const fallback = navIds.find((id) => id !== curId) || curId;
      return { id: fallback, isGas: false, isGasGiant: false };
    });
    await page.getByTestId(`nav-${fleetTargetPlan.id}`).click();
    await page.waitForTimeout(100);
    await page.getByTestId('assign-fleet-target').click();
    await page.waitForTimeout(250);
    const assignBox = await page.getByTestId('assign-fleet-target').boundingBox();
    expect(assignBox).not.toBeNull();
    expect(assignBox.y + assignBox.height).toBeLessThanOrEqual(690);
    const fleetSum = await page.evaluate(() => window.__manifestDestiny.childFleet.getFleetSummary());
    expect(fleetSum.assignedTargetId).toBe(fleetTargetPlan.id);

    if (fleetTargetPlan.isGas) {
      // Stop any leftover asteroid mining before transferring to the gas giant
      const wasMining = await page.evaluate(() => window.__manifestDestiny.getState().probe.miningActive);
      if (wasMining) {
        await page.getByTestId('probe-mine').click();
        await page.waitForTimeout(80);
      }
      await page.getByTestId('probe-approach').click();
      await page.waitForFunction(() => window.__manifestDestiny.getState().probe.autopilotApproach === false, { timeout: 15_000 });
      await expect(page.getByTestId('probe-harvest-mode')).toContainText(/Atmo Ram-Scoop|Envelope Skim/);
      const invBeforeScoop = await page.evaluate(() => window.__manifestDestiny.getState().inventory);
      await page.getByTestId('probe-mine').click();
      await page.waitForTimeout(1100);
      const invAfterScoop = await page.evaluate(() => window.__manifestDestiny.getState().inventory);
      expect(invAfterScoop.elementsKg.H || 0).toBeGreaterThan(invBeforeScoop.elementsKg.H || 0);
      expect(invAfterScoop.elementsKg.He || 0).toBeGreaterThan(invBeforeScoop.elementsKg.He || 0);
      expect(invAfterScoop.elementsKg.Fe || 0).toBe(invBeforeScoop.elementsKg.Fe || 0);
      if (fleetTargetPlan.isGasGiant) {
        expect(invAfterScoop.isotopesKg['He-3'] || 0).toBeGreaterThan(0);
      }
      await page.screenshot({ path: `${shotDir}/08b-gas-giant-ram-scoop.png` });
    } else {
      await page.screenshot({ path: `${shotDir}/08b-gas-giant-ram-scoop.png` });
    }
  }

  // 11c. Host Star Corona Scoop — transfer to 2.4 R_star, verify intense flux, zero landing, and H/He solar plasma harvest
  const starId = await page.evaluate(() => {
    const st = window.__manifestDestiny.getState();
    const s = (st.bodiesSummary || []).find((b) => b.isStar);
    return s ? s.id : null;
  });
  if (starId) {
    const miningNow = await page.evaluate(() => window.__manifestDestiny.getState().probe.miningActive);
    if (miningNow) {
      await page.getByTestId('probe-mine').click();
      await page.waitForTimeout(80);
    }
    await page.getByTestId(`nav-${starId}`).click();
    await page.waitForTimeout(100);
    await expect(page.getByTestId('probe-harvest-mode')).toContainText('Corona Scoop');
    await expect(page.getByTestId('land-on-planet')).toBeDisabled();
    await expect(page.getByTestId('land-on-planet')).toContainText('Stellar Photosphere');
    await page.getByTestId('probe-approach').click();
    await page.waitForFunction(() => window.__manifestDestiny.getState().probe.autopilotApproach === false, { timeout: 15_000 });
    const stStar = await page.evaluate(() => window.__manifestDestiny.getState());
    expect(stStar.localSolarFluxWM2).toBeGreaterThan(50_000);
    expect(stStar.probe.freeOrbit).toBe(true);
    const invBeforeStar = stStar.inventory;
    await page.getByTestId('probe-mine').click();
    await page.waitForTimeout(900);
    const invAfterStar = await page.evaluate(() => window.__manifestDestiny.getState().inventory);
    expect(invAfterStar.elementsKg.H || 0).toBeGreaterThan(invBeforeStar.elementsKg.H || 0);
    expect(invAfterStar.elementsKg.He || 0).toBeGreaterThan(invBeforeStar.elementsKg.He || 0);
    expect(invAfterStar.elementsKg.Fe || 0).toBe(invBeforeStar.elementsKg.Fe || 0);
    expect(invAfterStar.isotopesKg['He-3'] || 0).toBeGreaterThanOrEqual(invBeforeStar.isotopesKg['He-3'] || 0);
    await page.screenshot({ path: `${shotDir}/08c-star-corona-scoop.png` });
  }

  // 12. Verify Persistent Local Save / Resume across full page.reload()
  const savedParts = finalState.workshopParts;
  const saveRes = await page.evaluate(() => window.__manifestDestiny.saveNow());
  expect(saveRes.ok).toBe(true);
  await page.evaluate(() => window.__manifestDestiny.workshopBridge.stopLivePhysicsTest());
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(window.__manifestDestiny), { timeout: 30_000 });
  const reloaded = await page.evaluate(() => ({
    st: window.__manifestDestiny.getState(),
    fleetCount: window.__manifestDestiny.childFleet.getFleetSummary().count
  }));
  expect(reloaded.st.workshopParts).toBe(savedParts);
  expect(reloaded.st.inventory.totalMassKg).toBeGreaterThan(1000);
  if (builtReplica) expect(reloaded.fleetCount).toBeGreaterThanOrEqual(1);
  await page.evaluate(() => window.__manifestDestiny.clearSave());

  // 13. Mobile 390x844 layout & zero horizontal overflow audit
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByTestId('skip-bigbang').click();
  await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'GALAXY_SELECT', { timeout: 30_000 });
  await page.waitForTimeout(1200);
  await expect(page.getByTestId('simulate-star')).toBeVisible();
  const ctaFit = await page.evaluate(() => {
    const panel = document.getElementById('panel-right');
    const btn = document.querySelector('[data-testid="simulate-star"]');
    if (!panel || !btn) return { ok: false, reason: 'missing' };
    const pr = panel.getBoundingClientRect();
    const br = btn.getBoundingClientRect();
    return { ok: br.top >= pr.top - 1 && br.bottom <= pr.bottom + 1, prBottom: pr.bottom, brBottom: br.bottom };
  });
  expect(ctaFit.ok, `Expected Simulate Star System CTA fully inside mobile drawer (${JSON.stringify(ctaFit)})`).toBe(true);
  const scrollW = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(scrollW).toBeLessThanOrEqual(395);
  await page.screenshot({ path: `${shotDir}/12-mobile-layout.png` });
  await page.getByTestId('copy-invite').click();
  await expect(page.getByTestId('mesh-popover')).toBeVisible();
  const popRect = await page.getByTestId('mesh-popover').evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
  });
  expect(popRect.left, `mesh-popover clipped left: ${JSON.stringify(popRect)}`).toBeGreaterThanOrEqual(0);
  expect(popRect.right, `mesh-popover clipped right: ${JSON.stringify(popRect)}`).toBeLessThanOrEqual(390);
  expect(popRect.bottom, `mesh-popover clipped bottom: ${JSON.stringify(popRect)}`).toBeLessThanOrEqual(844);
  await page.screenshot({ path: `${shotDir}/12e-mobile-mesh-popover.png` });
  await page.getByTestId('mesh-popover-close').click();
  await expect(page.getByTestId('mesh-popover')).toBeHidden();
  const netTitle = await page.locator('#md-net-status').getAttribute('title');
  expect(netTitle || '').toContain('PeerCompute');
  expect(netTitle || '').toContain('Sync #');
  await page.getByTestId('mobile-tab-left').click();
  await expect(page.locator('#panel-left')).toBeVisible();
  await expect(page.locator('#panel-right')).toBeHidden();

  // 13b. Mobile SYSTEM_PREVIEW & PROBE_PLAY layout verification
  await page.getByTestId('mobile-tab-right').click();
  await page.getByTestId('simulate-star').click();
  await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'NEBULAR_GENESIS', { timeout: 30_000 });
  await page.getByTestId('neb-complete').click();
  await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'SYSTEM_PREVIEW', { timeout: 30_000 });
  await page.waitForTimeout(600);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(395);
  await page.getByTestId('mobile-tab-left').click();
  await expect(page.getByTestId('system-hz-range')).toBeVisible();
  await page.getByTestId('system-hz-range').click();
  await page.waitForTimeout(150);
  expect(await page.evaluate(() => window.__manifestDestiny.getState().sm.phase)).toBe('SYSTEM_PREVIEW');
  await page.getByTestId('mobile-tab-right').click();
  await expect(page.getByTestId('deploy-probe')).toBeVisible();
  await expect(page.getByTestId('inspector-dynamics')).toBeVisible();
  const deployFit = await page.evaluate(() => {
    const panel = document.getElementById('panel-right');
    const btn = document.querySelector('[data-testid="deploy-probe"]');
    if (!panel || !btn) return { ok: false, reason: 'missing' };
    const pr = panel.getBoundingClientRect();
    const br = btn.getBoundingClientRect();
    return { ok: br.top >= pr.top - 1 && br.bottom <= pr.bottom + 1, prBottom: pr.bottom, brBottom: br.bottom };
  });
  expect(deployFit.ok, `Expected sticky Deploy VNProbe CTA inside mobile drawer (${JSON.stringify(deployFit)})`).toBe(true);
  await page.screenshot({ path: `${shotDir}/12c-mobile-system-preview.png` });

  await page.getByTestId('deploy-probe').click();
  await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'PROBE_PLAY', { timeout: 30_000 });
  await page.waitForTimeout(600);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(395);
  await expect(page.getByTestId('touch-pad')).toBeVisible();
  await expect(page.locator('.mobile-panel-tabs')).toBeVisible();
  await page.screenshot({ path: `${shotDir}/12d-mobile-probe-play.png` });

  expect(errors, `Unexpected runtime errors:\n${errors.join('\n')}`).toEqual([]);
});
