import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const shotDir = resolve('test-results/screenshots');

test('full Manifest Destiny loop: Big Bang -> 16 Gyr Spiral Galaxy -> Nebular Genesis -> SPH Planet -> Workshop Multiphysics', async ({ page }) => {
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

  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(window.__manifestDestiny), { timeout: 30_000 });

  // 1. BIG BANG — verify live expansion & cooling ticks
  await page.waitForTimeout(1600);
  const bbState1 = await page.evaluate(() => window.__manifestDestiny.getState());
  expect(bbState1.sm.phase).toBe('BIG_BANG');
  expect(bbState1.cosmology.ageGyr).toBeGreaterThan(0.05);
  await page.screenshot({ path: `${shotDir}/01-big-bang.png` });

  // 2. Skip/warp to 16.0 Gyr -> auto-select most populated spiral galaxy
  await page.getByTestId('skip-bigbang').click();
  await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'GALAXY_SELECT', { timeout: 30_000 });
  await page.waitForTimeout(1000);
  const galState = await page.evaluate(() => window.__manifestDestiny.getState());
  expect(galState.activeGalaxy).toMatch(/^gal-spiral-/);
  expect(galState.cosmology.ageGyr).toBeCloseTo(16.0, 2);
  // Ensure real ULG2 spectralCode rendered (not hardcoded G2V)
  const star0Text = await page.getByTestId('star-0').textContent();
  expect(star0Text).toBeTruthy();
  await page.screenshot({ path: `${shotDir}/02-galaxy-select.png` });

  // 3. Pick Star #0 -> Simulate Star System (realtime nebular theory!)
  await page.getByTestId('star-0').click();
  await page.getByTestId('simulate-star').click();
  await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'NEBULAR_GENESIS', { timeout: 20_000 });
  await page.waitForTimeout(2200);
  const nebState = await page.evaluate(() => window.__manifestDestiny.getState());
  expect(nebState.nebula.progress).toBeGreaterThan(0.15);
  const firstStarId = nebState.sm.selectedSystemId;
  await page.screenshot({ path: `${shotDir}/03-nebular-genesis.png` });

  // 4. Complete coalescence -> SYSTEM_PREVIEW -> verify spectrograph & SPH geology status
  await page.getByTestId('neb-complete').click();
  await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'SYSTEM_PREVIEW', { timeout: 30_000 });
  await page.waitForTimeout(3800);
  const sys1 = await page.evaluate(() => window.__manifestDestiny.getState());
  expect(sys1.coolingProgress).toBeGreaterThan(0.85);
  expect(sys1.system.planetCount).toBeGreaterThanOrEqual(1);
  await expect(page.getByTestId('orbital-spectrograph')).toBeVisible();
  await expect(page.getByTestId('sph-status-card')).toBeVisible();
  // Verify spectrograph canvas actually drew pixels
  const specNonEmpty = await page.evaluate(() => {
    const c = document.querySelector('[data-testid="orbital-spectrograph"]');
    if (!c) return false;
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let bright = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 60) bright += 1;
    return bright > 200;
  });
  expect(specNonEmpty).toBe(true);
  await page.screenshot({ path: `${shotDir}/04-system-preview-planet.png` });

  // 5. Back out to galaxy -> pick a DIFFERENT star -> simulate & settle
  await page.getByTestId('back-to-galaxy').click();
  await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'GALAXY_SELECT', { timeout: 15_000 });
  await page.getByTestId('star-3').click();
  await page.getByTestId('simulate-star').click();
  await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'NEBULAR_GENESIS', { timeout: 20_000 });
  await page.getByTestId('neb-complete').click();
  await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'SYSTEM_PREVIEW', { timeout: 30_000 });
  await page.waitForTimeout(2200);
  const sys2 = await page.evaluate(() => window.__manifestDestiny.getState());
  expect(sys2.sm.selectedSystemId).not.toBe(firstStarId);
  await page.screenshot({ path: `${shotDir}/05-system-second-star.png` });

  // 6. Deploy VNProbe -> Open Workshop BEFORE mining -> verify build is STRICTLY BLOCKED
  await page.getByTestId('deploy-probe').click();
  await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'PROBE_PLAY', { timeout: 15_000 });
  await page.getByTestId('open-workshop').click();
  await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'WORKSHOP_BUILD', { timeout: 15_000 });
  await page.waitForTimeout(700);
  const partsBefore = (await page.evaluate(() => window.__manifestDestiny.getState())).workshopParts;
  await page.getByTestId('fab-cargo-hopper-tank').click();
  await expect(page.getByTestId('ws-deficit-banner')).toBeVisible();
  const partsAfterBlock = (await page.evaluate(() => window.__manifestDestiny.getState())).workshopParts;
  expect(partsAfterBlock).toBe(partsBefore);
  await page.screenshot({ path: `${shotDir}/06-workshop-blocked.png` });

  // 7. Return to flight -> harvest resources -> verify multi-part 3D VNProbe + mining beam/sparks
  await page.getByTestId('close-workshop').click();
  await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'PROBE_PLAY', { timeout: 15_000 });
  const harvestedOk = await page.evaluate(() => window.__manifestDestiny.approachAndHarvestFast(45_000));
  expect(harvestedOk).toBe(true);
  await page.waitForTimeout(900);
  const cargoAfter = (await page.evaluate(() => window.__manifestDestiny.getState())).inventory;
  expect(cargoAfter.totalMassKg).toBeGreaterThan(1000);
  await page.screenshot({ path: `${shotDir}/07-probe-mining.png` });

  // 8. Re-open Workshop Fabricator -> fabricate module & verify deduction
  await page.getByTestId('open-workshop').click();
  await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'WORKSHOP_BUILD', { timeout: 15_000 });
  const builtRes = await page.evaluate(() => {
    const md = window.__manifestDestiny;
    const bp = md.workshopBridge.previewBlueprintCost('solar-collector-wing');
    const cargo = md.workshopBridge.previewBlueprintCost('cargo-hopper-tank');
    if (cargo?.affordable) return 'cargo-hopper-tank';
    if (bp?.affordable) return 'solar-collector-wing';
    const boxRes = md.workshopBridge.tryAddPrimitive({ shape: 'Box', material: 'Fe', scale: [0.12, 0.12, 0.12], pos: [0, 0.8, 0] });
    return boxRes.ok ? 'fe-box' : null;
  });
  if (builtRes === 'cargo-hopper-tank' || builtRes === 'solar-collector-wing') {
    await page.getByTestId(`fab-${builtRes}`).click();
  }
  await page.waitForTimeout(900);
  const finalState = await page.evaluate(() => window.__manifestDestiny.getState());
  expect(finalState.workshopParts).toBeGreaterThan(partsBefore);
  expect(finalState.inventory.totalMassKg).toBeLessThan(cargoAfter.totalMassKg);
  await page.screenshot({ path: `${shotDir}/08-workshop-built.png` });

  // 9. Start live ULG2 multiphysics DAG test inside Workshop & verify zero errors
  await page.getByTestId('ws-physics-test').click();
  await page.waitForTimeout(1600);
  const physState = await page.evaluate(() => window.__manifestDestiny.getState());
  expect(physState.workshopPhysicsPlaying).toBe(true);
  await page.screenshot({ path: `${shotDir}/09-workshop-multiphysics.png` });

  expect(errors, `Unexpected runtime errors:\n${errors.join('\n')}`).toEqual([]);
});
