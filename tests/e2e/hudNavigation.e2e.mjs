import { test, expect } from '@playwright/test';
import { SAVE_KEY } from '../../src/core/saveStore.js';

test.use({ hasTouch: true, viewport: { width: 320, height: 568 } });

test('small-screen navigation, modal input, flight pad and Workshop exits', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  const button = id => page.getByTestId(id);
  const state = () => page.evaluate(() => window.__manifestDestiny.getState());
  const phase = name => expect.poll(async () => (await state()).sm.phase).toBe(name);
  const fits = async (id, panel) => {
    const rect = await button(id).boundingBox();
    const parent = await page.locator(panel).boundingBox();
    expect(rect.y).toBeGreaterThanOrEqual(parent.y);
    expect(rect.y + rect.height).toBeLessThanOrEqual(parent.y + parent.height);
    expect(rect.x + rect.width).toBeLessThanOrEqual(page.viewportSize().width);
  };
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined });
  });
  await page.goto('/?fresh=1&room=flight-' + Date.now() + '&callsign=TestPilot');
  await page.waitForFunction(() => Boolean(window.__manifestDestiny));
  expect(page.url()).not.toContain('fresh=');
  await page.mouse.move(140, 150);
  await page.mouse.wheel(0, 125);
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.__manifestDestiny.getCameraState().log10SpanM)).toBeGreaterThan(23);
  await button('skip-bigbang').tap();
  await phase('GALAXY_SELECT');
  await fits('simulate-star', '#panel-right');
  await button('copy-invite').tap();
  const invite = page.getByRole('textbox', { name: 'Invite link' });
  await expect(invite).toBeVisible();
  expect(await invite.inputValue()).not.toContain('callsign=');
  await button('mesh-callsign-input').focus();
  await page.keyboard.press('Escape');
  await expect(button('mesh-popover')).toBeHidden();
  await button('simulate-star').tap();
  await phase('NEBULAR_GENESIS');
  await button('neb-complete').tap();
  await phase('SYSTEM_PREVIEW');
  await fits('deploy-probe', '#panel-right');
  await button('deploy-probe').tap();
  await phase('PROBE_PLAY');
  await page.setViewportSize({ width: 844, height: 390 });
  await expect.poll(async () => (await page.locator('#md-canvas').boundingBox()).height).toBeGreaterThan(300);
  const canvas = await page.locator('#md-canvas').boundingBox();
  expect(canvas.width).toBeLessThanOrEqual((await page.locator('#panel-left').boundingBox()).x + 1);
  await button('open-help').click();
  await expect(button('close-help')).toBeFocused();
  await page.keyboard.press('b');
  await phase('PROBE_PLAY');
  await page.keyboard.press('Escape');
  await expect(button('open-help')).toBeFocused();
  await button('comms-input').fill('flight draft');
  await page.keyboard.press('ArrowLeft');
  await page.evaluate(() => window.__manifestDestiny.publishTestStructure());
  await button('toggle-probe-camera').click();
  await expect(button('comms-input')).toHaveValue('flight draft');

  const cdp = await page.context().newCDPSession(page);
  const contact = async (key, id) => {
    const b = await button('touch-' + key).boundingBox();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2, id };
  };
  const forward = await contact('forward', 1);
  const boost = await contact('boost', 2);
  const touch = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  await touch('touchStart', [forward]);
  await touch('touchStart', [forward, boost]);
  await expect(button('touch-boost')).toHaveAttribute('aria-pressed', 'true');
  await expect(button('touch-forward')).toHaveAttribute('aria-pressed', 'true');
  await touch('touchEnd', [boost]);
  await expect(button('touch-boost')).toHaveAttribute('aria-pressed', 'false');
  await expect(button('touch-forward')).toHaveAttribute('aria-pressed', 'true');
  await touch('touchEnd', []);
  await expect(button('touch-forward')).toHaveAttribute('aria-pressed', 'false');
  await button('mobile-tab-right').tap();
  await button('open-workshop').tap();
  await phase('WORKSHOP_BUILD');
  await button('scale-stop-web').tap();
  await phase('GALAXY_SELECT');
  expect((await state()).mission.steps.find(step => step.id === 'nebula_coalesce').done).toBe(true);
  expect(errors).toEqual([]);
});

test('a room restart leaves the default save intact', async ({ page }) => {
  await page.goto('/?room=reset-' + Date.now());
  await page.waitForFunction(() => Boolean(window.__manifestDestiny));
  await page.evaluate(key => localStorage.setItem(key, 'local save'), SAVE_KEY);
  page.once('dialog', dialog => dialog.accept());
  await Promise.all([page.waitForEvent('load'), page.getByTestId('reset-save').click()]);
  expect(await page.evaluate(key => localStorage.getItem(key), SAVE_KEY)).toBe('local save');
});

test('a browser without WebGPU gets an accessible retry screen', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }));
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText('WebGPU required');
  await expect(page.getByRole('button', { name: 'Try again' })).toBeFocused();
  await expect(page.locator('#startup')).toHaveCount(0);
});
