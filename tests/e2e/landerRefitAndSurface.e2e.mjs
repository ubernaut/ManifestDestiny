import { test, expect } from '@playwright/test';

test('Stoichiometric harvest -> Workshop Planetary Geology Lander refit -> flush skid touchdown & core drill', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const txt = msg.text();
      if (/secretworkshop\.net|WebSocket|Failed to load resource.*relay-config/i.test(txt)) return;
      errors.push(`console.error: ${txt}`);
    }
  });

  const room = `md-lander-${Date.now().toString(36)}`;
  await page.goto(`/?fresh=1&room=${room}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(window.__manifestDestiny), { timeout: 30_000 });
  await page.getByTestId('skip-bigbang').click();
  await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'GALAXY_SELECT', { timeout: 30_000 });

  await page.getByTestId('star-0').click();
  await page.getByTestId('simulate-star').click();
  await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'NEBULAR_GENESIS', { timeout: 20_000 });
  await page.getByTestId('neb-complete').click();
  await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'SYSTEM_PREVIEW', { timeout: 30_000 });

  const bodies = await page.evaluate(() => window.__manifestDestiny.getState().bodiesSummary || []);
  const rockyBody = bodies.find((b) => !b.isStar && b.radiusKm < 16_000 && !/carbon/i.test(b.planetClass || ''))
    || bodies.find((b) => !b.isStar && b.radiusKm < 16_000);
  expect(rockyBody, 'Expected a landable rocky body in star-0').toBeTruthy();

  await page.getByTestId(`body-${rockyBody.id}`).click();
  await page.getByTestId('deploy-probe').click();
  await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'PROBE_PLAY', { timeout: 20_000 });

  // Harvest stoichometrically via the real Workshop Mining-Source Advisor loop!
  let refitDone = false;
  for (let round = 0; round < 5 && !refitDone; round += 1) {
    await page.getByTestId('open-workshop').click();
    await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'WORKSHOP_BUILD', { timeout: 15_000 });
    await page.getByTestId('preset-surface-geology-lander').click();
    const asmName = await page.evaluate(() => window.__manifestDestiny.workshopBridge.getAssembly().name);
    if (asmName === 'Planetary Geology Lander') {
      refitDone = true;
      break;
    }
    // Check recommended deficit mining target button from Workshop Mining-Source Advisor
    await expect(page.getByTestId('ws-deficit-banner')).toBeVisible({ timeout: 5_000 });
    const recBtns = page.locator('[data-testid^="ws-source-rec-"]');
    const recCount = await recBtns.count();
    expect(recCount, 'Expected Workshop Mining-Source Advisor to suggest at least one deficit source').toBeGreaterThan(0);
    await recBtns.first().click();
    await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'PROBE_PLAY', { timeout: 15_000 });
    await page.evaluate(() => {
      window.__manifestDestiny.approachAndHarvestFast(window.__manifestDestiny.inventory.totalMassKg() + 8_000);
    });
  }

  expect(refitDone, 'Expected Planetary Geology Lander refit to succeed via stoichiometric harvesting').toBe(true);
  const landerCheck = await page.evaluate(() => ({
    name: window.__manifestDestiny.workshopBridge.getAssembly().name,
    parts: window.__manifestDestiny.workshopBridge.getAssembly().parts.length,
    miningRateKgS: window.__manifestDestiny.getState().capabilities.miningRateKgS,
    elements: window.__manifestDestiny.inventory.snapshot().elementsKg
  }));
  expect(landerCheck.name).toBe('Planetary Geology Lander');
  expect(landerCheck.parts).toBe(13);
  expect(landerCheck.miningRateKgS).toBeGreaterThan(220);

  await page.getByTestId('close-workshop').click();
  await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'PROBE_PLAY', { timeout: 15_000 });

  // Live planetary umbra eclipse check behind the largest non-star body in the system
  const enteredShadow = await page.evaluate(() => window.__manifestDestiny.enterBodyShadowForTest());
  expect(enteredShadow).toBe(true);
  await page.waitForTimeout(250);
  const eclState = await page.evaluate(() => window.__manifestDestiny.getState());
  expect(eclState.eclipse.inUmbra).toBe(true);
  expect(eclState.localSolarFluxWM2).toBe(0);
  expect(eclState.capabilities.solarPowerW).toBe(0);
  await expect(page.getByTestId('probe-thermal-readout')).toContainText('(Umbra)');
  const thermalColor = await page.getByTestId('probe-thermal-readout').evaluate((el) => getComputedStyle(el).color);
  expect(thermalColor).toBe('rgb(147, 197, 253)');
  await page.waitForTimeout(250);
  await page.screenshot({ path: 'test-results/screenshots/08d-planetary-umbra-eclipse.png' });

  await page.getByTestId(`nav-${rockyBody.id}`).click();
  await page.getByTestId('land-on-planet').click();
  await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'PLANET_SURFACE', { timeout: 30_000 });

  const statusNow = (await page.locator('#md-surf-live-status').textContent()) || '';
  if (!statusNow.includes('LANDED') && !statusNow.includes('DESCENDING')) {
    await page.getByTestId('surface-touchdown').click();
  }
  await page.waitForFunction(
    () => (document.getElementById('md-surf-live-status')?.textContent || '').includes('LANDED'),
    { timeout: 15_000 }
  );
  await expect(page.locator('#md-surf-live-status')).toContainText('Alt: 0.0 m');

  const massBeforeDrill = await page.evaluate(() => window.__manifestDestiny.inventory.totalMassKg());
  await page.getByTestId('surface-drill').click();
  await page.waitForTimeout(900);
  const massAfterDrill = await page.evaluate(() => window.__manifestDestiny.inventory.totalMassKg());
  expect(massAfterDrill).toBeGreaterThan(massBeforeDrill);

  await page.getByTestId('surface-beacon-name').fill('Titania Ridge Lab');
  await page.getByTestId('deploy-surface-beacon').click();
  await expect(page.getByTestId('surface-beacon-name')).toHaveValue('');
  const beaconNames = await page.evaluate(() => Object.values(window.__manifestDestiny.getState().net?.structures || {}).map((b) => b.name));
  expect(beaconNames).toContain('Titania Ridge Lab');

  await page.screenshot({ path: 'test-results/screenshots/15f-geology-lander-touchdown.png' });
  expect(errors, `Lander refit & surface E2E runtime errors:\n${errors.join('\n')}`).toEqual([]);
});
