import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_PHASES, createGameStateMachine } from '../../src/core/gameStateMachine.js';
import { createScaleBridge40Oom } from '../../src/core/scaleBridge40Oom.js';

test('state machine supports full loop including SYSTEM_PREVIEW -> GALAXY_SELECT back-out', () => {
  const sm = createGameStateMachine();
  assert.equal(sm.getState().phase, GAME_PHASES.BIG_BANG);
  assert.throws(() => sm.transition(GAME_PHASES.PROBE_PLAY), /Illegal game phase transition/);

  sm.transition(GAME_PHASES.GALAXY_SELECT, { selectedGalaxyId: 'gal-0' });
  assert.equal(sm.getState().phase, GAME_PHASES.GALAXY_SELECT);

  assert.throws(() => sm.transition(GAME_PHASES.NEBULAR_GENESIS), /requires selectedSystemId/);

  // Try star system A -> settle -> back out to galaxy -> try star system B
  sm.transition(GAME_PHASES.NEBULAR_GENESIS, { selectedSystemId: 'sys-A' });
  sm.transition(GAME_PHASES.SYSTEM_PREVIEW);
  sm.transition(GAME_PHASES.GALAXY_SELECT);
  assert.equal(sm.getState().selectedBodyId, null);

  sm.transition(GAME_PHASES.NEBULAR_GENESIS, { selectedSystemId: 'sys-B' });
  sm.transition(GAME_PHASES.SYSTEM_PREVIEW, { selectedBodyId: 'planet-2' });
  sm.transition(GAME_PHASES.PROBE_PLAY);
  sm.transition(GAME_PHASES.WORKSHOP_BUILD);
  sm.transition(GAME_PHASES.PROBE_PLAY);
  assert.equal(sm.getState().selectedSystemId, 'sys-B');
});

test('scaleBridge40Oom preserves jitter-free round-trip precision across 40 orders of magnitude', () => {
  const bridge = createScaleBridge40Oom({ initialScaleM: 1e25 });
  assert.equal(bridge.getChart().regimeLabel, 'Cosmic Web');

  for (const scaleM of [1e-15, 1e-10, 1.0, 1e7, 1.496e11, 1e21, 1e25]) {
    bridge.setTargetScaleM(scaleM, { immediate: true });
    const origin = [scaleM * 1e6, -scaleM * 2e5, scaleM * 3e4];
    bridge.setFocusWorldM(origin);
    const point = [origin[0] + scaleM * 0.75, origin[1] - scaleM * 0.25, origin[2] + scaleM * 1.1];
    const local = bridge.worldToChartLocal(point);
    const roundTrip = bridge.chartLocalToWorld(local);
    const err = Math.hypot(
      roundTrip[0] - point[0],
      roundTrip[1] - point[1],
      roundTrip[2] - point[2]
    );
    assert.ok(err <= scaleM * 1e-12, `Round-trip error ${err} too large at scale ${scaleM}`);
  }
});

test('scaleBridge40Oom ignores NaN and Infinity across orbit, zoom, and focus inputs', () => {
  const bridge = createScaleBridge40Oom({ initialScaleM: 1e12, initialFocusM: [NaN, 5, Infinity], initialYaw: NaN, initialPitch: Infinity });
  bridge.orbit(Infinity, NaN);
  bridge.zoomByLog10Delta(NaN);
  bridge.setFocusWorldM([Infinity, -Infinity, NaN]);
  const chart = bridge.getChart();
  assert.ok(Number.isFinite(chart.workingScaleM) && chart.workingScaleM > 0);
  assert.ok(Number.isFinite(chart.cameraYaw));
  assert.ok(Number.isFinite(chart.cameraPitch));
  assert.deepEqual([...chart.originWorldM], [0, 0, 0]);
  const basis = bridge.getCameraBasisAndEye();
  assert.ok(basis.eyeLocal.every(Number.isFinite));
  assert.ok(basis.direction.every(Number.isFinite));
  assert.ok(bridge.worldToChartLocal([NaN, 10, Infinity]).every(Number.isFinite));
  assert.ok(bridge.chartLocalToWorld([Infinity, NaN, -2]).every(Number.isFinite));
});
