import test from 'node:test';
import assert from 'node:assert/strict';
import { G_SI, computeProbeOrbitalTelemetry } from '../../src/core/orbitalTelemetry.js';

test('computeProbeOrbitalTelemetry matches Earth 400 km LEO bound orbit kinematics', () => {
  const earth = {
    id: 'earth',
    massKg: 5.972e24,
    radiusM: 6_371_000,
    posM: [0, 0, 0],
    velMS: [0, 0, 0]
  };
  const probe = {
    posM: [6_771_000, 0, 0],
    velMS: [0, 7_670, 0]
  };
  const tel = computeProbeOrbitalTelemetry(probe, earth);
  assert.ok(tel);
  assert.equal(tel.targetId, 'earth');
  assert.equal(tel.distM, 6_771_000);
  assert.equal(tel.altitudeM, 400_000);
  assert.ok(Math.abs(tel.vCircMS - 7_672.5) < 5, `expected ~7.67 km/s, got ${tel.vCircMS}`);
  assert.ok(Math.abs(tel.vEscMS - 10_850.6) < 8, `expected ~10.85 km/s, got ${tel.vEscMS}`);
  assert.ok(Math.abs(tel.localG - 8.694) < 0.02, `expected ~8.69 m/s^2, got ${tel.localG}`);
  assert.equal(tel.vRelMS, 7_670);
  assert.equal(tel.regime, 'Bound Orbit');
});

test('computeProbeOrbitalTelemetry detects hyperbolic escape above v_esc and uses relative velocity', () => {
  const earth = {
    id: 'earth',
    massKg: 5.972e24,
    radiusM: 6_371_000,
    posM: [1e9, 0, 0],
    velMS: [30_000, 0, 0]
  };
  const escaping = {
    posM: [1e9 + 6_771_000, 0, 0],
    velMS: [30_000, 12_000, 0]
  };
  const coMoving = {
    posM: [1e9 + 6_771_000, 0, 0],
    velMS: [30_000, 2_000, 0]
  };
  assert.equal(computeProbeOrbitalTelemetry(escaping, earth).regime, 'Hyperbolic Escape');
  assert.equal(computeProbeOrbitalTelemetry(coMoving, earth).regime, 'Bound Orbit');
  assert.equal(computeProbeOrbitalTelemetry(coMoving, earth).vRelMS, 2_000);
});

test('computeProbeOrbitalTelemetry returns null safely for missing or zero-mass bodies and clamps inside radius', () => {
  assert.equal(computeProbeOrbitalTelemetry(null, { massKg: 1e24 }), null);
  assert.equal(computeProbeOrbitalTelemetry({ posM: [0, 0, 0] }, null), null);
  assert.equal(computeProbeOrbitalTelemetry({ posM: [0, 0, 0] }, { massKg: 0, radiusM: 1000 }), null);

  const body = { id: 'rock', massKg: 1e22, radiusM: 1e6, posM: [0, 0, 0], velMS: [0, 0, 0] };
  const inside = computeProbeOrbitalTelemetry({ posM: [100, 0, 0], velMS: [0, 0, 0] }, body);
  assert.equal(inside.altitudeM, 0);
  assert.equal(inside.localG, (G_SI * 1e22) / (1e6 * 1e6));
});
