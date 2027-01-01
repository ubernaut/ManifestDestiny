import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const shotDir = resolve('test-results/screenshots');

test('two-tab live PeerCompute sync: Tab B auto-selects most populated spiral galaxy, sees structure & mining depletion', async ({ context }) => {
  mkdirSync(shotDir, { recursive: true });
  const errors = [];
  const watchPage = (page, label) => {
    page.on('pageerror', (err) => errors.push(`${label} pageerror: ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const txt = msg.text();
        if (/secretworkshop\.net|WebSocket|Failed to load resource.*relay-config/i.test(txt)) return;
        errors.push(`${label} console.error: ${txt}`);
      }
    });
  };

  const roomId = `md-e2e-${Date.now().toString(36)}`;
  const url = `/?room=${roomId}`;

  const pageA = await context.newPage();
  watchPage(pageA, 'tabA');
  await pageA.goto(url, { waitUntil: 'domcontentloaded' });
  await pageA.waitForFunction(() => Boolean(window.__manifestDestiny), { timeout: 30_000 });
  await pageA.evaluate(() => window.__manifestDestiny.skipBigBang());
  await pageA.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'GALAXY_SELECT', { timeout: 30_000 });

  // Move Tab A deliberately into NON-default Spiral Galaxy #1 (`gal-spiral-1`)!
  await pageA.evaluate(() => window.__manifestDestiny.selectGalaxy('gal-spiral-1'));
  await pageA.waitForFunction(() => window.__manifestDestiny.getState().activeGalaxy === 'gal-spiral-1', { timeout: 20_000 });
  await pageA.getByTestId('star-1').click();
  await pageA.getByTestId('simulate-star').click();
  await pageA.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'NEBULAR_GENESIS', { timeout: 20_000 });
  await pageA.evaluate(() => window.__manifestDestiny.completeNebula());
  await pageA.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'SYSTEM_PREVIEW', { timeout: 30_000 });
  await pageA.getByTestId('deploy-probe').click();
  await pageA.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'PROBE_PLAY', { timeout: 15_000 });
  await pageA.evaluate(() => {
    window.__manifestDestiny.publishTestStructure('PeerA Orbital Relay');
    window.__manifestDestiny.net.publishStructure('surf-peer-a-1', {
      systemId: window.__manifestDestiny.getState().system?.systemId || 'unknown',
      galaxyId: 'gal-spiral-1',
      bodyId: window.__manifestDestiny.getState().sm.selectedBodyId || 'body-1',
      name: 'PeerA Surface Outpost',
      posM: [...window.__manifestDestiny.getState().probe.posM],
      surfacePosXZ: [12.5, -8.0]
    });
    window.__manifestDestiny.net.publishAssay('assay-peer-a-1', {
      systemId: window.__manifestDestiny.getState().system?.systemId || 'unknown',
      galaxyId: 'gal-spiral-1',
      bodyId: window.__manifestDestiny.getState().sm.selectedBodyId || 'body-1',
      mineralName: 'Ilmenite Oxide Vein',
      formula: 'FeTiO3',
      workshopMaterials: ['Ti', 'Fe'],
      biome: 'Volcanic Ridge',
      coordsLabel: 'PeerA Site (8m, -3m)',
      tempK: 178
    });
    window.__manifestDestiny.approachAndHarvestFast(10_000);
  });

  // Update Tab A callsign live via the Invite / PeerCompute Mesh popover
  await pageA.getByTestId('copy-invite').click();
  await pageA.getByTestId('mesh-callsign-input').fill('Voyager-7');
  await pageA.getByTestId('mesh-callsign-save').click();
  await pageA.getByTestId('mesh-popover-close').click();

  // Now open Tab B in the SAME room and warp to 16.0 Gyr — it MUST automatically select `gal-spiral-1`!
  const pageB = await context.newPage();
  watchPage(pageB, 'tabB');
  await pageB.goto(url, { waitUntil: 'domcontentloaded' });
  await pageB.waitForFunction(() => Boolean(window.__manifestDestiny), { timeout: 30_000 });
  await pageB.waitForFunction(() => window.__manifestDestiny.getState().net.countsByGalaxy['gal-spiral-1'] >= 1, { timeout: 20_000 });
  await pageA.evaluate(() => window.__manifestDestiny.net.publishComms({ text: 'Hello from Peer A', kind: 'chat' }));
  await pageB.evaluate(() => window.__manifestDestiny.skipBigBang());
  await pageB.waitForFunction(() => window.__manifestDestiny.getState().sm.phase === 'GALAXY_SELECT', { timeout: 30_000 });
  await pageB.waitForTimeout(1000);

  const stateB = await pageB.evaluate(() => window.__manifestDestiny.getState());
  expect(stateB.activeGalaxy).toBe('gal-spiral-1');
  expect(stateB.net.activePeerCount).toBeGreaterThanOrEqual(2);
  expect(Object.values(stateB.net.presence || {}).some((p) => p.callsign === 'Voyager-7')).toBe(true);
  expect(Object.values(stateB.net.structures).some((s) => s.name === 'PeerA Orbital Relay')).toBe(true);
  expect(Object.values(stateB.net.structures).some((s) => s.name === 'PeerA Surface Outpost' && Array.isArray(s.surfacePosXZ) && s.bodyId)).toBe(true);
  expect(Object.values(stateB.net.assays || {}).some((a) => a.mineralName === 'Ilmenite Oxide Vein')).toBe(true);
  expect(Object.values(stateB.net.depletions).some((kg) => kg > 0)).toBe(true);
  expect((stateB.net.comms || []).some((m) => m.text === 'Hello from Peer A' && m.callsign === 'Voyager-7')).toBe(true);
  await pageB.screenshot({ path: `${shotDir}/10-multiplayer-two-tabs.png` });

  await pageA.close();
  await pageB.close();
  expect(errors, `Unexpected multiplayer errors:\n${errors.join('\n')}`).toEqual([]);
});
