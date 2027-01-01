// Live production headless Chromium WebGPU smoke check against GitHub Pages.
import { chromium } from '@playwright/test';
import { existsSync, mkdirSync } from 'node:fs';

const BASE_URL = process.env.PAGES_URL || 'https://ubernaut.github.io/ManifestDestiny/';
const candidateChrome = [
  process.env.ULG_CHROME_PATH,
  '/home/cos/.cache/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-linux64/chrome-headless-shell',
  '/home/cos/.cache/ms-playwright/chromium-1223/chrome-linux64/chrome',
  '/usr/bin/google-chrome'
].filter(Boolean);
const executablePath = candidateChrome.find((p) => existsSync(p));

async function main() {
  mkdirSync('test-results', { recursive: true });
  const room = `md-live-smoke-${Date.now().toString(36)}`;
  const url = `${BASE_URL}?fresh=1&room=${room}`;
  const browser = await chromium.launch({
    ...(executablePath ? { executablePath } : {}),
    headless: true,
    args: [
      '--enable-unsafe-webgpu',
      '--use-angle=vulkan',
      '--enable-features=Vulkan,UseSkiaRenderer',
      '--disable-gpu-sandbox'
    ]
  });

  const consoleErrors = [];
  const pageErrors = [];
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, ignoreHTTPSErrors: true });
    const page = await context.newPage();
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => {
      pageErrors.push(String(err?.message || err));
    });

    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45_000 });
    await page.waitForFunction(() => Boolean(window.__manifestDestiny), { timeout: 30_000 });

    const canvasBox = await page.locator('#md-canvas').boundingBox();
    if (!canvasBox || canvasBox.width < 100 || canvasBox.height < 100) {
      throw new Error(`Invalid canvas dimensions: ${JSON.stringify(canvasBox)}`);
    }

    await page.locator('[data-testid="skip-bigbang"]').click({ timeout: 20_000 });
    await page.waitForFunction(
      () => window.__manifestDestiny?.getState()?.sm?.phase === 'GALAXY_SELECT' && Boolean(window.__manifestDestiny?.getSampleMoteScreenPos(2)),
      { timeout: 30_000 }
    );

    // Wait briefly for PeerCompute relay handshake (do not flake if relay is unreachable offline)
    let transportMode = 'init';
    try {
      await page.waitForFunction(() => {
        const mode = window.__manifestDestiny?.getState()?.net?.transportMode;
        return mode === 'relay-online' || mode === 'p2p-mesh' || mode === 'local-broadcast';
      }, { timeout: 8_000 });
    } catch {
      // Keep reported transportMode as warning
    }
    const snap = await page.evaluate(() => window.__manifestDestiny.getState());
    transportMode = snap?.net?.transportMode || 'unknown';
    const mote = await page.evaluate(() => window.__manifestDestiny.getSampleMoteScreenPos(2));

    await page.waitForTimeout(900);
    await page.screenshot({ path: 'test-results/live-pages-smoke.png' });

    if (consoleErrors.length > 0 || pageErrors.length > 0) {
      throw new Error(`Runtime errors detected (console=${consoleErrors.length}, page=${pageErrors.length}): ${[...consoleErrors, ...pageErrors].join(' | ')}`);
    }
    if (transportMode !== 'relay-online' && transportMode !== 'p2p-mesh' && transportMode !== 'local-broadcast') {
      console.warn(`[smoke-live-pages] WARN: PeerCompute transportMode=${transportMode}`);
    }
    console.log(`[smoke-live-pages] OK — phase=${snap.sm.phase}, galaxy=${snap.activeGalaxy}, mote=#${mote?.index}, transport=${transportMode}, mission=${snap.mission?.completedCount}/${snap.mission?.totalCount}, 0 errors`);
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error('[smoke-live-pages] FAIL:', err?.message || err);
  process.exit(1);
});
