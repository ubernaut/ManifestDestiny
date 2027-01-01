// Exercise the actual browser modules without rewriting application imports or
// substituting physics/rendering functions. The production bundle minifies names,
// so collect V8 invocation counts in a private Vite instance on loopback.
import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import config from './playwright.config.mjs';

const required = [
  ['ulgWorkshopRenderer.js', 'createWorkshopRendererWebGpu'],
  ['planetarySurfaceVehiclesGpu.js', 'evaluateRenderedTerrainTriangleHeight'],
  ['flightInput.js', 'computeSurfaceDriveInput'],
  ['probeEffects.js', 'buildSpaceMotionDustVerts'],
  ['gameViewport.js', 'observeGameViewport'],
  ['touchFlightPad.js', 'createTouchFlightPad']
];

const server = await createServer({ cacheDir: 'node_modules/.vite-architecture', server: { host: '127.0.0.1', port: 4197, strictPort: false, hmr: false } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch(config.use.launchOptions);
  const page = await browser.newPage({ viewport: config.use.viewport });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const click = id => page.getByTestId(id).click();
  const phase = expected => page.waitForFunction(name => window.__manifestDestiny?.getState().sm.phase === name, expected);
  await page.coverage.startJSCoverage({ resetOnNavigation: false });
  await page.goto(server.resolvedUrls.local[0] + '?fresh=1&room=architecture-' + Date.now());
  await phase('BIG_BANG');
  await click('skip-bigbang');
  await phase('GALAXY_SELECT');
  await click('star-0');
  await click('simulate-star');
  await phase('NEBULAR_GENESIS');
  await click('neb-complete');
  await phase('SYSTEM_PREVIEW');
  const bodies = await page.evaluate(() => window.__manifestDestiny.getState().bodiesSummary);
  const planet = bodies.find(b => !b.isStar && b.radiusKm < 16000 && !/carbon/i.test(b.planetClass));
  assert.ok(planet, 'a solid landing target');
  await click('body-' + planet.id);
  await click('deploy-probe');
  await phase('PROBE_PLAY');
  await page.waitForFunction(() => window.__manifestDestiny.getCameraState().log10SpanM < 1.5);
  await page.keyboard.down('w');
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.keyboard.up('w');
  await click('land-on-planet');
  await phase('PLANET_SURFACE');
  await page.getByTestId('surface-touchdown').waitFor({ state: 'visible' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByTestId('touch-forward').waitFor({ state: 'visible' });
  const coverage = await page.coverage.stopJSCoverage();
  const missing = [];
  for (const [file, name] of required) {
    const count = coverage.filter(script => script.url.split('?')[0].endsWith('/' + file))
      .flatMap(script => script.functions)
      .filter(fn => fn.functionName === name)
      .reduce((n, fn) => n + fn.ranges[0].count, 0);
    console.log(file, name, count);
    if (!count) missing.push(name);
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(missing, [], 'Every required dependency must run during this flight');
} finally {
  await browser?.close();
  await server.close();
}
