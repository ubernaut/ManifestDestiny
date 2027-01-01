import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_PHASES } from '../../src/core/gameStateMachine.js';
import { createKeyboardShortcutHandler } from '../../src/input/keyboardShortcuts.js';

function makeHarness(overrides = {}) {
  const calls = [];
  const keys = new Set();
  const state = {
    phase: GAME_PHASES.PROBE_PLAY,
    overlayOpen: false,
    selectedPart: -1,
    hasWaypoint: false,
    transferActive: false,
    ...overrides
  };
  const handler = createKeyboardShortcutHandler({
    keys,
    getPhase: () => state.phase,
    isOverlayOpen: () => state.overlayOpen,
    getSelectedWorkshopPartIndex: () => state.selectedPart,
    hasActiveSurfaceWaypoint: () => state.hasWaypoint,
    isSpaceTransferActive: () => state.transferActive,
    onCloseOverlays: () => calls.push('closeOverlays'),
    onToggleHelp: () => calls.push('toggleHelp'),
    onToggleSpaceMining: () => calls.push('toggleSpaceMining'),
    onToggleSurfaceDrill: () => calls.push('toggleSurfaceDrill'),
    onToggleSurfaceTouchdown: () => calls.push('toggleSurfaceTouchdown'),
    onOpenWorkshop: () => calls.push('openWorkshop'),
    onCloseWorkshop: () => calls.push('closeWorkshop'),
    onToggleSystemFocus: () => calls.push('toggleSystemFocus'),
    onToggleProbeFollow: () => calls.push('toggleProbeFollow'),
    onBackToGalaxy: () => calls.push('backToGalaxy'),
    onDeselectWorkshopPart: () => calls.push('deselectPart'),
    onCancelSurfaceWaypoint: () => calls.push('cancelWaypoint'),
    onCancelSpaceTransfer: () => calls.push('cancelTransfer'),
    onWorkshopUndo: () => calls.push('undo'),
    onWorkshopRedo: () => calls.push('redo'),
    onWorkshopDeleteSelectedPart: () => calls.push('deletePart')
  });
  const send = (ev) => {
    let prevented = false;
    handler({ preventDefault: () => { prevented = true; }, ...ev });
    return prevented;
  };
  return { calls, keys, state, send };
}

test('keyboardShortcuts suppresses INPUT, SELECT, and TEXTAREA events without recording keys', () => {
  const h = makeHarness({ phase: GAME_PHASES.PROBE_PLAY });
  for (const tagName of ['INPUT', 'SELECT', 'TEXTAREA']) {
    h.send({ code: 'KeyH', target: { tagName } });
    h.send({ code: 'Escape', target: { tagName } });
  }
  assert.deepEqual(h.calls, []);
  assert.equal(h.keys.size, 0);
});

test('keyboardShortcuts routes H, L, B, F, G, and ? per active game phase', () => {
  const h = makeHarness({ phase: GAME_PHASES.PROBE_PLAY });
  h.send({ code: 'KeyH' });
  h.send({ code: 'KeyB' });
  h.send({ code: 'KeyF' });
  h.send({ code: 'KeyG' });
  h.send({ code: 'Slash', shiftKey: true, key: '?' });
  assert.deepEqual(h.calls, ['toggleSpaceMining', 'openWorkshop', 'toggleProbeFollow', 'backToGalaxy', 'toggleHelp']);
  h.calls.length = 0;

  h.state.phase = GAME_PHASES.PLANET_SURFACE;
  h.send({ code: 'KeyH' });
  h.send({ code: 'KeyL' });
  h.send({ code: 'KeyB' });
  assert.deepEqual(h.calls, ['toggleSurfaceDrill', 'toggleSurfaceTouchdown', 'openWorkshop']);
  h.calls.length = 0;

  h.state.phase = GAME_PHASES.SYSTEM_PREVIEW;
  h.send({ code: 'KeyF' });
  h.send({ code: 'KeyG' });
  assert.deepEqual(h.calls, ['toggleSystemFocus', 'backToGalaxy']);
  h.calls.length = 0;

  h.state.phase = GAME_PHASES.WORKSHOP_BUILD;
  h.send({ code: 'KeyB' });
  assert.deepEqual(h.calls, ['closeWorkshop']);
});

test('keyboardShortcuts enforces exact 4-tier Escape precedence without double firing', () => {
  const h = makeHarness({
    phase: GAME_PHASES.WORKSHOP_BUILD,
    overlayOpen: true,
    selectedPart: 2,
    hasWaypoint: true,
    transferActive: true
  });
  // Tier 1: overlay wins over everything
  h.send({ code: 'Escape' });
  assert.deepEqual(h.calls, ['closeOverlays']);

  // Tier 2: Workshop selected part
  h.state.overlayOpen = false;
  h.calls.length = 0;
  h.send({ code: 'Escape' });
  assert.deepEqual(h.calls, ['deselectPart']);

  // Tier 3: Surface waypoint
  h.state.phase = GAME_PHASES.PLANET_SURFACE;
  h.calls.length = 0;
  h.send({ code: 'Escape' });
  assert.deepEqual(h.calls, ['cancelWaypoint']);

  // Tier 4: Hohmann transfer autopilot
  h.state.phase = GAME_PHASES.PROBE_PLAY;
  h.calls.length = 0;
  h.send({ code: 'Escape' });
  assert.deepEqual(h.calls, ['cancelTransfer']);
});

test('keyboardShortcuts handles Workshop Undo, Redo, and Delete/Backspace with preventDefault', () => {
  const h = makeHarness({ phase: GAME_PHASES.WORKSHOP_BUILD, selectedPart: -1 });
  assert.equal(h.send({ code: 'KeyZ', ctrlKey: true }), true);
  assert.equal(h.send({ code: 'KeyY', ctrlKey: true }), true);
  assert.equal(h.send({ code: 'KeyZ', metaKey: true, shiftKey: true }), true);
  assert.equal(h.send({ code: 'Delete' }), false); // nothing selected -> no preventDefault or action
  assert.equal(h.send({ code: 'Backspace' }), false);
  assert.deepEqual(h.calls, ['undo', 'redo', 'redo']);

  h.state.selectedPart = 1;
  h.calls.length = 0;
  assert.equal(h.send({ code: 'Delete' }), true);
  assert.equal(h.send({ code: 'Backspace' }), true);
  assert.deepEqual(h.calls, ['deletePart', 'deletePart']);
});
