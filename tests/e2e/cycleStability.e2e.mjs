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
    const st = await page.evaluate(() => window.__manifestDestiny.getState());
    const cam = await page.evaluate(() => window.__manifestDestiny.getCameraState());
    expect(Number.isFinite(cam.log10SpanM)).toBe(true);
    expect(st.system.planetCount).toBeGreaterThanOrEqual(1);
    visitedStars.add(st.sm.selectedSystemId);

    await page.getByTestId('back-to-galaxy').click();
    await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'GALAXY_SELECT', { timeout: 20_000 });
  }

  expect(visitedStars.size).toBe(4);
  expect(errors, `Stress test runtime errors:\n${errors.join('\n')}`).toEqual([]);
});
