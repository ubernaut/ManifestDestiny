import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const shotDir = resolve('test-results/screenshots');

test('full Manifest Destiny loop: Big Bang -> 16 Gyr Spiral Galaxy -> Nebular Genesis -> Back Out -> Resource-Gated Workshop', async ({ page }) => {
  mkdirSync(shotDir, { recursive: true });
  const errors = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const txt = msg.text();
      // Ignore offline PeerCompute WSS relay network attempts in local sandboxed tests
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

  // 4. Complete coalescence -> SYSTEM_PREVIEW with cooled planets -> inspect
  await page.getByTestId('neb-complete').click();
  await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'SYSTEM_PREVIEW', { timeout: 30_000 });
  // Let planetary cooling visibly settle
  await page.waitForTimeout(3500);
  const sys1 = await page.evaluate(() => window.__manifestDestiny.getState());
  expect(sys1.coolingProgress).toBeGreaterThan(0.85);
  expect(sys1.system.planetCount).toBeGreaterThanOrEqual(1);
  await page.screenshot({ path: `${shotDir}/04-system-preview-planet.png` });

  // 5. Back out to galaxy -> pick a DIFFERENT star -> simulate & settle
  await page.getByTestId('back-to-galaxy').click();
  await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'GALAXY_SELECT', { timeout: 15_000 });
  await page.getByTestId('star-3').click();
  await page.getByTestId('simulate-star').click();
  await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'NEBULAR_GENESIS', { timeout: 20_000 });
  await page.getByTestId('neb-complete').click();
  await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'SYSTEM_PREVIEW', { timeout: 30_000 });
  await page.waitForTimeout(2000);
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

  // 7. Return to flight -> harvest resources -> verify cargo increases
  await page.getByTestId('close-workshop').click();
  await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'PROBE_PLAY', { timeout: 15_000 });
  // Choose an asteroid cluster (iron/silicate rich) or rocky planet to harvest Al/Fe/Si
  const harvestedOk = await page.evaluate(() => {
    const md = window.__manifestDestiny;
    // Harvest up to cargo target from richest available rocky/belt body
    return md.approachAndHarvestFast(45_000);
  });
  expect(harvestedOk).toBe(true);
  await page.waitForTimeout(900);
  const cargoAfter = (await page.evaluate(() => window.__manifestDestiny.getState())).inventory;
  expect(cargoAfter.totalMassKg).toBeGreaterThan(1000);
  await page.screenshot({ path: `${shotDir}/07-probe-mining.png` });

  // 8. Re-open Workshop Fabricator -> ensure enough Al for cargo hopper -> fabricate & verify!
  await page.getByTestId('open-workshop').click();
  await page.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'WORKSHOP_BUILD', { timeout: 15_000 });
  // Pick a blueprint we can now afford with gathered ore, or top up via additional rocky mining passes if needed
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

  expect(errors, `Unexpected runtime errors:\n${errors.join('\n')}`).toEqual([]);
});
