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
  await expect(page.getByTestId('probe-thermal-readout')).toHaveCSS('color', 'rgb(147, 197, 253)');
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

  // Verify fixed surface controls in real Chromium WebGPU:
  // 1) Single left-click on empty ground must NOT hijack the probe with a waypoint,
  //    and slow cumulative camera drag rotates yaw without spawning a waypoint while keeping pitch >= 0.05
  await page.mouse.click(460, 520);
  await page.waitForTimeout(100);
  expect((await page.evaluate(() => window.__manifestDestiny.getSurfaceState())).hasWaypoint).toBe(false);

  const camBeforeDrag = await page.evaluate(() => window.__manifestDestiny.getCameraState());
  await page.mouse.move(640, 360);
  await page.mouse.down();
  for (let i = 1; i <= 20; i += 1) {
    await page.mouse.move(640 + i * 2, 360 + i * 3);
  }
  await page.mouse.up();
  await page.waitForTimeout(150);
  const camAfterDrag = await page.evaluate(() => window.__manifestDestiny.getCameraState());
  const surfAfterDrag = await page.evaluate(() => window.__manifestDestiny.getSurfaceState());
  expect(Math.abs(camAfterDrag.yaw - camBeforeDrag.yaw)).toBeGreaterThan(0.05);
  expect(camAfterDrag.pitch).toBeGreaterThanOrEqual(0.05);
  expect(surfAfterDrag.hasWaypoint).toBe(false);

  // 1b) Holding D turns camera yaw smoothly in keyboard steerWithAD mode
  const yawBeforeTurn = camAfterDrag.yaw;
  await page.keyboard.down('KeyD');
  await page.waitForTimeout(300);
  await page.keyboard.up('KeyD');
  const camAfterTurn = await page.evaluate(() => window.__manifestDestiny.getCameraState());
  expect(camAfterTurn.yaw).toBeLessThan(yawBeforeTurn - 0.1);

  // 2) Holding W flies FORWARD into the camera's look direction and auto-skims off ground
  const yawNow = camAfterTurn.yaw;
  const startPos = surfAfterDrag.pos;
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(550);
  await page.keyboard.up('KeyW');
  await page.waitForTimeout(120);
  const afterW = await page.evaluate(() => window.__manifestDestiny.getSurfaceState());
  const fwdX = -Math.sin(yawNow);
  const fwdZ = -Math.cos(yawNow);
  const dotFwd = (afterW.pos[0] - startPos[0]) * fwdX + (afterW.pos[2] - startPos[2]) * fwdZ;
  expect(dotFwd, `Expected W to fly forward along camera look (dotFwd=${dotFwd})`).toBeGreaterThan(1.0);
  expect(afterW.landed).toBe(false);

  // 3) Holding Space rises smoothly, and releasing Space holds steady hover altitude (zero drop!)
  await page.keyboard.down('Space');
  await page.waitForTimeout(450);
  await page.keyboard.up('Space');
  const altAtRelease = (await page.evaluate(() => window.__manifestDestiny.getSurfaceState())).altitudeAglM;
  await page.waitForTimeout(400);
  const afterHold = await page.evaluate(() => window.__manifestDestiny.getSurfaceState());
  expect(altAtRelease).toBeGreaterThan(1.5);
  expect(afterHold.altitudeAglM).toBeGreaterThan(altAtRelease - 0.5);
  expect(afterHold.landed).toBe(false);

  expect(errors, `Lander refit & surface E2E runtime errors:\n${errors.join('\n')}`).toEqual([]);
});
