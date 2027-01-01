import { test, expect } from '@playwright/test';

test('4-cycle stability stress: Galaxy -> Star -> Nebular Genesis (4x speed) -> System Preview -> Back to Galaxy', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const txt = msg.text();
      if (/secretworkshop\.net|WebSocket|Failed to load resource.*relay-config/i.test(txt)) return;
      errors.push(`console.error: ${txt}`);
    }
  });

  const room = `md-stress-${Date.now().toString(36)}`;
  await page.goto(`/?fresh=1&room=${room}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(window.__manifestDestiny), { timeout: 30_000 });
  await page.getByTestId('skip-bigbang').click();
  await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'GALAXY_SELECT', { timeout: 30_000 });

  const visitedStars = new Set();
  let landedCount = 0;
  let capturedAtmo = false;
  let capturedCarbon = false;
  let sawCarbonBody = false;
  const shotDir = 'test-results/screenshots';
  for (let cycle = 0; cycle < 4; cycle += 1) {
    await page.getByTestId(`star-${cycle}`).click();
    await page.getByTestId('simulate-star').click();
    await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'NEBULAR_GENESIS', { timeout: 20_000 });
    await page.getByTestId('neb-speed-4').click();
    await page.waitForTimeout(600);
    const nebState = await page.evaluate(() => window.__manifestDestiny.getState().nebula);
    expect(nebState.timeScale).toBe(4);
    expect(nebState.progress).toBeGreaterThan(0.05);

    await page.getByTestId('neb-complete').click();
    await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'SYSTEM_PREVIEW', { timeout: 30_000 });
    await page.waitForTimeout(350);
    const st = await page.evaluate(() => window.__manifestDestiny.getState());
    const cam = await page.evaluate(() => window.__manifestDestiny.getCameraState());
    expect(Number.isFinite(cam.log10SpanM)).toBe(true);
    expect(st.system.planetCount).toBeGreaterThanOrEqual(1);
    visitedStars.add(st.sm.selectedSystemId);

    const bodies = st.bodiesSummary || [];
    const isSolidClass = (b) => !b.isStar && b.radiusKm < 16_000 && !/gas|jupiter|neptune|hycean|ice-giant/i.test(b.planetClass || '');
    const atmoBody = !capturedAtmo
      ? bodies.find((b) => isSolidClass(b) && b.surfacePressurePa >= 500)
      : null;
    const carbonBody = !capturedCarbon
      ? bodies.find((b) => !b.isStar && /carbon/i.test(b.planetClass || ''))
      : null;
    if (carbonBody) sawCarbonBody = true;
    const landTarget = atmoBody
      || carbonBody
      || ((cycle === 0 || cycle === 2) ? bodies.find((b) => isSolidClass(b)) : null);

    if (landTarget) {
      await page.getByTestId(`body-${landTarget.id}`).click();
      await page.waitForTimeout(250);
      if (carbonBody && landTarget.id === carbonBody.id) {
        await page.waitForFunction(() => ['ready', 'error', 'analytic-only'].includes(window.__manifestDestiny.getState().inspection.status), { timeout: 25_000 });
        await expect(page.getByTestId('geology-minerals-card')).toBeVisible({ timeout: 5_000 });
        const geoText = await page.getByTestId('geology-minerals-card').textContent();
        expect(geoText).toContain('Graphite');
        expect(geoText).toContain('Moissanite');
        expect(geoText).not.toContain('Water Ice');
      }
      const canLand = await page.getByTestId('deploy-and-land').isVisible().catch(() => false)
        && await page.getByTestId('deploy-and-land').isEnabled().catch(() => false);
      if (canLand) {
        await page.getByTestId('deploy-and-land').click();
        await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'PLANET_SURFACE', { timeout: 30_000 });
        await page.waitForTimeout(1400);
        if (atmoBody && landTarget.id === atmoBody.id && !capturedAtmo) {
          await page.screenshot({ path: `${shotDir}/15d-atmospheric-surface-landing.png` });
          capturedAtmo = true;
        } else if (carbonBody && landTarget.id === carbonBody.id && !capturedCarbon) {
          await expect(page.locator('#panel-left')).toContainText(/Moissanite|SiC/);
          await expect(page.locator('#panel-left')).toContainText('Carbonaceous Regolith');
          const statusNow = (await page.locator('#md-surf-live-status').textContent()) || '';
          if (!statusNow.includes('LANDED') && !statusNow.includes('DESCENDING')) {
            await page.getByTestId('surface-touchdown').click();
          }
          await page.waitForFunction(
            () => (document.getElementById('md-surf-live-status')?.textContent || '').includes('LANDED'),
            { timeout: 12_000 }
          );
          await expect(page.locator('#md-surf-live-grav')).toContainText(/g = 0\.\d+ m\/s²/);
          await page.waitForTimeout(250);
          await page.screenshot({ path: `${shotDir}/15e-carbon-asteroid-surface.png` });
          capturedCarbon = true;
        }
        landedCount += 1;
        await page.getByTestId('launch-to-orbit').click();
        await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'PROBE_PLAY', { timeout: 15_000 });
        await page.getByTestId('probe-back-galaxy').click();
        await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'GALAXY_SELECT', { timeout: 20_000 });
        continue;
      }
    }

    await page.getByTestId('back-to-galaxy').click();
    await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'GALAXY_SELECT', { timeout: 20_000 });
  }

  expect(visitedStars.size).toBe(4);
  expect(landedCount).toBeGreaterThanOrEqual(2);
  if (sawCarbonBody) expect(capturedCarbon).toBe(true);
  expect(errors, `Stress test runtime errors:\n${errors.join('\n')}`).toEqual([]);
});
