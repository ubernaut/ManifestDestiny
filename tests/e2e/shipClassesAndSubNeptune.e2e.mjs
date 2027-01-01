import { test, expect } from '@playwright/test';

async function refitViaAdvisor(page, presetTestId, expectedName) {
  for (let round = 0; round < 8; round += 1) {
    await page.getByTestId('open-workshop').click();
    await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'WORKSHOP_BUILD', { timeout: 15_000 });
    await page.getByTestId(presetTestId).click();
    const asmName = await page.evaluate(() => window.__manifestDestiny.workshopBridge.getAssembly().name);
    if (asmName === expectedName) return true;
    await expect(page.getByTestId('ws-deficit-banner')).toBeVisible({ timeout: 5_000 });
    const recBtns = page.locator('[data-testid^="ws-source-rec-"]');
    expect(await recBtns.count(), `Expected Workshop Mining-Source Advisor recommendations for ${expectedName}`).toBeGreaterThan(0);
    await recBtns.first().click();
    await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'PROBE_PLAY', { timeout: 15_000 });
    await page.evaluate(() => {
      window.__manifestDestiny.approachAndHarvestFast(window.__manifestDestiny.inventory.totalMassKg() + 45_000);
    });
  }
  return false;
}

test('Deep-Core Harvester, Sub-Neptune/Ice Giant Envelope Skim & AlON Optical Recon Scout', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const txt = msg.text();
      if (/secretworkshop\.net|WebSocket|Failed to load resource.*relay-config/i.test(txt)) return;
      errors.push(`console.error: ${txt}`);
    }
  });

  const room = `md-classes-${Date.now().toString(36)}`;
  await page.goto(`/?fresh=1&room=${room}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(window.__manifestDestiny), { timeout: 30_000 });
  await page.getByTestId('skip-bigbang').click();
  await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'GALAXY_SELECT', { timeout: 30_000 });

  // Locate a star system with a real Sub-Neptune or Ice Giant body
  let targetSubNep = null;
  let bodies = [];
  for (let idx = 0; idx < 7; idx += 1) {
    await page.getByTestId(`star-${idx}`).click();
    await page.getByTestId('simulate-star').click();
    await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'NEBULAR_GENESIS', { timeout: 20_000 });
    await page.getByTestId('neb-complete').click();
    await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'SYSTEM_PREVIEW', { timeout: 30_000 });
    bodies = await page.evaluate(() => window.__manifestDestiny.getState().bodiesSummary || []);
    targetSubNep = bodies.find((b) => !b.isStar && /sub-neptune|ice-giant|hycean/i.test(b.planetClass || '')) || null;
    if (targetSubNep) break;
    await page.getByTestId('back-to-galaxy').click();
    await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'GALAXY_SELECT', { timeout: 20_000 });
    await page.waitForTimeout(250);
  }
  expect(targetSubNep, 'Expected a Sub-Neptune or Ice Giant across catalog stars 0..6').not.toBeNull();

  // Deploy probe at a solid/other body first
  const startBody = bodies.find((b) => !b.isStar && b.id !== targetSubNep.id) || targetSubNep;
  await page.getByTestId(`body-${startBody.id}`).click();
  await page.getByTestId('deploy-probe').click();
  await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'PROBE_PLAY', { timeout: 20_000 });

  // Stoichiometrically refit into Deep-Core Harvester via Workshop Mining-Source Advisor
  const builtHarvester = await refitViaAdvisor(page, 'preset-deep-core-harvester', 'Deep-Core Harvester');
  expect(builtHarvester, 'Expected Deep-Core Harvester refit to succeed').toBe(true);
  const harvCheck = await page.evaluate(() => {
    const st = window.__manifestDestiny.getState();
    return {
      name: window.__manifestDestiny.workshopBridge.getAssembly().name,
      parts: st.workshopParts,
      cargoCapacityKg: st.capabilities.cargoCapacityKg,
      miningRateKgS: st.capabilities.miningRateKgS
    };
  });
  expect(harvCheck.name).toBe('Deep-Core Harvester');
  expect(harvCheck.parts).toBe(10);
  expect(harvCheck.cargoCapacityKg).toBeGreaterThan(450_000);
  expect(harvCheck.miningRateKgS).toBeGreaterThan(300);

  await expect(page.getByTestId('preset-spec-fusion-tug')).toContainText('MW');
  await expect(page.getByTestId('preset-spec-deep-core-harvester')).toContainText('t bay');
  await page.getByTestId('ws-bp-filter-eng').click();
  await expect(page.locator('[data-testid^="fab-"]')).toHaveCount(4);
  await page.getByTestId('ws-bp-filter-all').click();
  await expect(page.locator('[data-testid^="fab-"]')).toHaveCount(9);

  await page.getByTestId('close-workshop').click();
  await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'PROBE_PLAY', { timeout: 15_000 });

  // Select the Sub-Neptune / Ice Giant and verify Envelope Skim stoichiometry (H/O/H-2 up, Fe strictly 0 delta)
  await page.getByTestId(`nav-${targetSubNep.id}`).click();
  await page.waitForTimeout(150);
  const landBtn = page.getByTestId('land-on-planet');
  await expect(landBtn).toBeDisabled();
  await expect(landBtn).toHaveText(/No Solid Crust \((Sub-Neptune|Ice Giant)\)/);

  const { invBefore, invAfter } = await page.evaluate(() => {
    const md = window.__manifestDestiny;
    const before = md.inventory.snapshot();
    md.approachAndHarvestFast(md.inventory.totalMassKg() + 18_000);
    const after = md.inventory.snapshot();
    return { invBefore: before, invAfter: after };
  });
  await page.getByTestId('scale-stop-probe').click();
  await page.waitForTimeout(900);

  const dH = (invAfter.elementsKg.H || 0) - (invBefore.elementsKg.H || 0);
  const dO = (invAfter.elementsKg.O || 0) - (invBefore.elementsKg.O || 0);
  const dFe = (invAfter.elementsKg.Fe || 0) - (invBefore.elementsKg.Fe || 0);
  expect(dH, 'Envelope Skim must yield H').toBeGreaterThan(0);
  expect(dO, 'Envelope Skim must yield O').toBeGreaterThan(0);
  expect(dFe, 'Envelope Skim must yield zero Fe').toBe(0);
  expect(invAfter.isotopesKg['H-2'] || 0, 'Envelope Skim must yield H-2 isotope').toBeGreaterThan(0);

  await page.screenshot({ path: 'test-results/screenshots/08g-deep-core-harvester-subneptune-skim.png' });

  // Refit into AlON Optical Recon Scout and capture Workshop PBR view
  const builtScout = await refitViaAdvisor(page, 'preset-alon-recon-scout', 'AlON Optical Recon Scout');
  expect(builtScout, 'Expected AlON Optical Recon Scout refit to succeed').toBe(true);
  const scoutCheck = await page.evaluate(() => {
    const st = window.__manifestDestiny.getState();
    return {
      name: window.__manifestDestiny.workshopBridge.getAssembly().name,
      parts: st.workshopParts,
      totalMassKg: st.capabilities.totalMassKg
    };
  });
  expect(scoutCheck.name).toBe('AlON Optical Recon Scout');
  expect(scoutCheck.parts).toBe(8);
  expect(scoutCheck.totalMassKg).toBeLessThan(9_000);

  await page.evaluate(() => {
    const p = document.getElementById('panel-right');
    if (p) p.scrollTop = 0;
  });
  await page.waitForTimeout(250);
  await expect(page.getByTestId('ws-cargo-summary')).toContainText('OVER');
  await expect(page.getByTestId('jettison-excess-cargo')).toBeVisible();
  await page.screenshot({ path: 'test-results/screenshots/08h-alon-recon-scout-workshop.png' });

  // Verify smart bulk-first jettison restores cargo <= capacity while preserving rare Au / U-235
  const preJet = await page.evaluate(() => window.__manifestDestiny.inventory.snapshot());
  await page.getByTestId('jettison-excess-cargo').click();
  await page.waitForTimeout(200);
  const postJet = await page.evaluate(() => window.__manifestDestiny.inventory.snapshot());
  expect(postJet.totalMassKg).toBeLessThanOrEqual(postJet.maxCapacityKg + 1);
  expect(postJet.elementsKg.Au || 0).toBeGreaterThanOrEqual((preJet.elementsKg.Au || 0) - 1e-6);
  expect(postJet.isotopesKg['U-235'] || 0).toBeGreaterThanOrEqual((preJet.isotopesKg['U-235'] || 0) - 1e-6);
  await expect(page.getByTestId('ws-cargo-summary')).not.toContainText('OVER');
  await expect(page.getByTestId('jettison-excess-cargo')).toHaveCount(0);

  // Scroll Ship Class Refit cards into view and capture desktop visual audit screenshot
  const wingsSelectedText = await page.locator('select[aria-label="Wings3D Shape"] option:checked').textContent();
  expect(wingsSelectedText).toBe('Icosahedron');
  await page.evaluate(() => {
    const target = document.querySelector('[data-testid="preset-fusion-tug"]');
    if (target) target.scrollIntoView({ block: 'center' });
  });
  await page.waitForTimeout(200);
  await page.screenshot({ path: 'test-results/screenshots/08i-workshop-ship-refits.png' });

  // Mobile 390x844 Workshop drawer check
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(250);
  await expect(page.getByTestId('mobile-tab-left')).toBeHidden();
  await expect(page.getByTestId('mobile-tab-right')).toBeVisible();
  await expect(page.getByTestId('mobile-tab-clear')).toBeVisible();
  const wsScrollW = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(wsScrollW).toBeLessThanOrEqual(395);
  await page.screenshot({ path: 'test-results/screenshots/12b-mobile-workshop-layout.png' });
  await page.setViewportSize({ width: 1280, height: 720 });

  expect(errors, `Ship classes & Sub-Neptune E2E runtime errors:\n${errors.join('\n')}`).toEqual([]);
});
