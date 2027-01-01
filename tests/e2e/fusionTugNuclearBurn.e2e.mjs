import { test, expect } from '@playwright/test';

test('Superconducting Fusion Tug: Advisor harvest -> stoichiometric refit -> nuclear umbra survival -> blue-white nuclear plume', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const txt = msg.text();
      if (/secretworkshop\.net|WebSocket|Failed to load resource.*relay-config/i.test(txt)) return;
      errors.push(`console.error: ${txt}`);
    }
  });

  const room = `md-tug-${Date.now().toString(36)}`;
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
  const startBody = bodies.find((b) => !b.isStar) || bodies[0];
  expect(startBody).toBeTruthy();

  await page.getByTestId(`body-${startBody.id}`).click();
  await page.getByTestId('deploy-probe').click();
  await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'PROBE_PLAY', { timeout: 20_000 });

  let refitDone = false;
  for (let round = 0; round < 8 && !refitDone; round += 1) {
    await page.getByTestId('open-workshop').click();
    await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'WORKSHOP_BUILD', { timeout: 15_000 });
    await page.getByTestId('preset-fusion-tug').click();
    const asmName = await page.evaluate(() => window.__manifestDestiny.workshopBridge.getAssembly().name);
    if (asmName === 'Superconducting Fusion Tug') {
      refitDone = true;
      break;
    }
    await expect(page.getByTestId('ws-deficit-banner')).toBeVisible({ timeout: 5_000 });
    const recBtns = page.locator('[data-testid^="ws-source-rec-"]');
    expect(await recBtns.count(), 'Expected Workshop Mining-Source Advisor recommendations for Fusion Tug deficits').toBeGreaterThan(0);
    await recBtns.first().click();
    await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'PROBE_PLAY', { timeout: 15_000 });
    await page.evaluate(() => {
      window.__manifestDestiny.approachAndHarvestFast(window.__manifestDestiny.inventory.totalMassKg() + 45_000);
    });
  }

  expect(refitDone, 'Expected Superconducting Fusion Tug refit to succeed via Goldschmidt stoichiometric harvesting').toBe(true);
  const tugCheck = await page.evaluate(() => {
    const st = window.__manifestDestiny.getState();
    return {
      name: window.__manifestDestiny.workshopBridge.getAssembly().name,
      nuclearPowerW: st.capabilities.nuclearPowerW,
      thrustN: st.capabilities.thrustN
    };
  });
  expect(tugCheck.name).toBe('Superconducting Fusion Tug');
  expect(tugCheck.nuclearPowerW).toBeGreaterThan(100_000);
  expect(tugCheck.thrustN).toBeGreaterThan(300_000);

  await page.getByTestId('close-workshop').click();
  await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'PROBE_PLAY', { timeout: 15_000 });

  // Prove nuclear reactor sustains full power right through total planetary umbra!
  const enteredShadow = await page.evaluate(() => window.__manifestDestiny.enterBodyShadowForTest());
  expect(enteredShadow).toBe(true);
  await page.waitForTimeout(250);
  const umbraTug = await page.evaluate(() => window.__manifestDestiny.getState());
  expect(umbraTug.eclipse.inUmbra).toBe(true);
  expect(umbraTug.localSolarFluxWM2).toBe(0);
  expect(umbraTug.capabilities.solarPowerW).toBe(0);
  expect(umbraTug.capabilities.powerW).toBeGreaterThan(100_000);
  await expect(page.locator('#md-probe-live-power')).toContainText('Nuc ');

  // Frame 4 m Superconducting Fusion Tug and launch a Hohmann burn to capture the blue-white nuclear plume
  await page.getByTestId('scale-stop-probe').click();
  await page.waitForTimeout(950);

  const farTarget = bodies.find((b) => !b.isStar && b.id !== umbraTug.sm.selectedBodyId)
    || bodies.find((b) => b.isStar);
  expect(farTarget).toBeTruthy();
  await page.getByTestId(`nav-${farTarget.id}`).click();
  await page.waitForTimeout(150);
  await page.getByTestId('probe-approach').click();
  await page.waitForFunction(
    () => window.__manifestDestiny.getState().probe.throttle > 0.2,
    { timeout: 10_000 }
  );
  await page.waitForTimeout(350);
  const camBurn = await page.evaluate(() => window.__manifestDestiny.getCameraState());
  expect(camBurn.centerBlend).toBeLessThan(0.05);
  const alignCheck = await page.evaluate(() => {
    const p = window.__manifestDestiny.getState().probe;
    const targetYaw = Math.atan2(p.thrustDir[0], p.thrustDir[2]);
    return {
      headingInitialized: p.headingInitialized,
      throttle: p.throttle,
      horizThrust: Math.hypot(p.thrustDir[0], p.thrustDir[2]),
      cosAlign: Math.cos(p.headingYaw - targetYaw)
    };
  });
  expect(alignCheck.headingInitialized).toBe(true);
  expect(alignCheck.horizThrust).toBeGreaterThan(0.05);
  expect(alignCheck.cosAlign).toBeGreaterThan(0.9);
  await expect(page.locator('#md-probe-live-power')).toContainText('MW');
  await page.screenshot({ path: 'test-results/screenshots/08e-fusion-tug-nuclear-plume.png' });

  // Open Workshop and weld 2x SiC/C Thermal Radiator fins onto the Fusion Tug to cool reactor waste heat below 700 K
  await page.getByTestId('open-workshop').click();
  await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'WORKSHOP_BUILD', { timeout: 15_000 });
  await page.waitForTimeout(300);
  await expect(page.getByTestId('ws-power-summary')).toContainText('MW');
  await expect(page.getByTestId('ws-thermal-summary')).toContainText('Alert');
  const beforeRad = await page.evaluate(() => {
    const st = window.__manifestDestiny.getState();
    return {
      parts: st.workshopParts,
      radiatorAreaM2: st.capabilities.radiatorAreaM2,
      tempK: st.probeThermal.equilibriumTempK
    };
  });
  await page.getByTestId('fab-thermal-radiator-fin').click();
  await page.waitForTimeout(250);
  await page.getByTestId('fab-thermal-radiator-fin').click();
  await page.waitForTimeout(300);
  const afterRad = await page.evaluate(() => {
    const st = window.__manifestDestiny.getState();
    return {
      parts: st.workshopParts,
      radiatorAreaM2: st.capabilities.radiatorAreaM2,
      tempK: st.probeThermal.equilibriumTempK,
      status: st.probeThermal.status
    };
  });
  expect(afterRad.parts).toBe(beforeRad.parts + 6);
  expect(afterRad.radiatorAreaM2).toBeGreaterThan(beforeRad.radiatorAreaM2 + 250);
  expect(afterRad.tempK).toBeLessThan(beforeRad.tempK - 300);
  expect(afterRad.tempK).toBeLessThan(700);
  expect(afterRad.status).not.toBe('Thermal Alert');
  await expect(page.getByTestId('ws-thermal-summary')).toContainText(/Warm|Nominal/);
  await page.evaluate(() => {
    const p = document.getElementById('panel-right');
    if (p) p.scrollTop = 0;
  });
  await page.waitForTimeout(150);
  await page.screenshot({ path: 'test-results/screenshots/08f-fusion-tug-radiator-cooled.png' });

  expect(errors, `Fusion Tug E2E runtime errors:\n${errors.join('\n')}`).toEqual([]);
});
