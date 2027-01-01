import test from 'node:test';
import assert from 'node:assert/strict';
import { computeSecondaryStarLight } from '../../src/core/multiStarLighting.js';
import { computeCanvasRayFromClientPoint, mat4LookAt, mat4Mul, mat4Perspective, pickWorkshopPartRay, rayFromCameraScreen } from '../../src/render/picking.js';
import { createElementalInventory } from '../../src/sim/resourceEconomy.js';
import { createWorkshopCoreBridge } from '../../src/workshop/workshopCoreBridge.js';
import { AU_M } from '../../src/core/universeConstants.js';

test('computeSecondaryStarLight handles single, binary, and trinary star systems accurately', () => {
  const colFn = (t) => (t > 6500 ? [0.65, 0.82, 1.0] : [1.0, 0.65, 0.35]);
  const s0 = { posM: [0, 0, 0], luminositySolar: 1.0, effectiveTempK: 5800 };
  const bodyPos = [AU_M, 0, 0];

  const single = computeSecondaryStarLight(bodyPos, [s0], colFn);
  assert.equal(single.intensity, 0);
  assert.deepEqual(single.lightDir2, [0, 0, 0]);

  const sWeak = { posM: [AU_M * 4, 0, 0], luminositySolar: 0.25, effectiveTempK: 4200 };
  const sStrong = { posM: [AU_M, AU_M * 1.2, 0], luminositySolar: 1.8, effectiveTempK: 7500 };

  const binary = computeSecondaryStarLight(bodyPos, [s0, sWeak], colFn);
  assert.ok(binary.intensity > 0 && binary.intensity < 0.2);
  assert.ok(Math.abs(binary.lightDir2[0] - 1) < 1e-6);

  const trinary = computeSecondaryStarLight(bodyPos, [s0, sWeak, sStrong], colFn);
  assert.ok(trinary.intensity > binary.intensity);
  assert.ok(Math.abs(trinary.lightDir2[1] - 1) < 1e-6);
  assert.deepEqual(trinary.color, [0.65, 0.82, 1.0]);
});

test('pickWorkshopPartRay hits nearest occluding part and returns null on miss', () => {
  const parts = [
    { id: 'back', pos: [0, 0, -2.0], scale: [0.4, 0.4, 0.4] },
    { id: 'front', pos: [0, 0, 0.5], scale: [0.3, 0.3, 0.3] },
    { id: 'side', pos: [2.2, 0, 0], scale: [0.3, 0.3, 0.3] }
  ];
  const eye = [0, 0, 6];
  const target = [0, 0, 0];
  const vp = mat4Mul(mat4Perspective(0.84, 16 / 9, 0.05, 100), mat4LookAt(eye, target, [0, 1, 0]));
  const centerRay = rayFromCameraScreen(eye, target, [0, 1, 0], 0.84, 16 / 9, 0, 0);
  const hit = pickWorkshopPartRay(parts, centerRay, vp, 1280, 720, 640, 360);
  assert.equal(hit?.index, 1);
  assert.equal(hit?.part.id, 'front');

  const missRay = rayFromCameraScreen(eye, target, [0, 1, 0], 0.84, 16 / 9, -0.8, 0.8);
  const miss = pickWorkshopPartRay(parts, missRay, vp, 1280, 720, 128, 72);
  assert.equal(miss, null);
});

test('workshopCoreBridge position nudge updates part pos with zero resource cost', () => {
  const inv = createElementalInventory({ Fe: 1000, Ti: 1000 });
  const beforeMass = inv.totalMassKg();
  const bridge = createWorkshopCoreBridge({ inventory: inv });
  const origPos = [...(bridge.getAssembly().parts[0].pos || [0, 0, 0])];
  const nextPos = [origPos[0], origPos[1] + 0.15, origPos[2]];
  const res = bridge.tryEditPart(0, { pos: nextPos });
  assert.equal(res.ok, true);
  assert.equal(inv.totalMassKg(), beforeMass);
  assert.ok(Math.abs(bridge.getAssembly().parts[0].pos[1] - nextPos[1]) < 1e-6);
});

test('computeCanvasRayFromClientPoint maps DPR-scaled offset client clicks accurately to NDC and ray direction', () => {
  const rect = { left: 100, top: 40, width: 640, height: 360 };
  const center = computeCanvasRayFromClientPoint(420, 220, rect, 1280, 720, {
    eye: [0, 0, 10],
    target: [0, 0, 0],
    up: [0, 1, 0],
    fovYRad: 0.84
  });
  assert.equal(center.dpr, 2);
  assert.equal(center.sx, 640);
  assert.equal(center.sy, 360);
  assert.ok(Math.abs(center.ndcX) < 1e-9);
  assert.ok(Math.abs(center.ndcY) < 1e-9);
  assert.ok(Math.abs(center.ray.dir[0]) < 1e-9);
  assert.ok(Math.abs(center.ray.dir[1]) < 1e-9);
  assert.ok(Math.abs(center.ray.dir[2] + 1) < 1e-9);

  const corner = computeCanvasRayFromClientPoint(100, 40, rect, 1280, 720, {
    eye: [0, 0, 10],
    target: [0, 0, 0]
  });
  assert.ok(Math.abs(corner.ndcX + 1) < 1e-9);
  assert.ok(Math.abs(corner.ndcY - 1) < 1e-9);
});
