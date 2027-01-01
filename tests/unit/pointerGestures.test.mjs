import test from 'node:test';
import assert from 'node:assert/strict';
import { createPointerGestureController } from '../../src/input/pointerGestures.js';

test('pointerGestures distinguishes single click, orbit drag, and pointercancel', () => {
  const clicks = [];
  const orbits = [];
  const pg = createPointerGestureController({
    onClick: (x, y) => clicks.push([x, y]),
    onOrbit: (dx, dy) => orbits.push([dx, dy])
  });

  // Clean click (<= 2px jitter)
  pg.onPointerDown({ pointerId: 1, clientX: 100, clientY: 120 });
  pg.onPointerMove({ pointerId: 1, clientX: 101, clientY: 121 });
  pg.onPointerUp({ pointerId: 1, clientX: 101, clientY: 121 });
  assert.deepEqual(clicks, [[101, 121]]);
  assert.deepEqual(orbits, [[1, 1]]);
  assert.deepEqual(pg.getState(), { dragging: false, dragMoved: false, rightDragging: false, pointerCount: 0 });

  // Drag (>2px suppresses click)
  clicks.length = 0;
  orbits.length = 0;
  pg.onPointerDown({ pointerId: 2, clientX: 200, clientY: 200 });
  pg.onPointerMove({ pointerId: 2, clientX: 215, clientY: 204 });
  pg.onPointerUp({ pointerId: 2, clientX: 215, clientY: 204 });
  assert.deepEqual(clicks, []);
  assert.deepEqual(orbits, [[15, 4]]);

  // pointercancel never triggers click
  pg.onPointerDown({ pointerId: 3, clientX: 50, clientY: 60 });
  pg.onPointerCancel({ pointerId: 3, clientX: 50, clientY: 60 });
  assert.deepEqual(clicks, []);
});

test('pointerGestures handles 2-finger pinch zoom and graceful 2->1 finger release without click', () => {
  const pinches = [];
  const clicks = [];
  const orbits = [];
  const pg = createPointerGestureController({
    onPinchZoom: (d) => pinches.push(d),
    onClick: (x, y) => clicks.push([x, y]),
    onOrbit: (dx, dy) => orbits.push([dx, dy])
  });

  pg.onPointerDown({ pointerId: 1, clientX: 100, clientY: 200 });
  pg.onPointerDown({ pointerId: 2, clientX: 200, clientY: 200 }); // dist = 100
  assert.equal(pg.getState().pointerCount, 2);

  pg.onPointerMove({ pointerId: 2, clientX: 260, clientY: 200 }); // dist = 160 (spread -> zoom in negative deltaY)
  assert.equal(pinches.length, 1);
  assert.ok(pinches[0] < 0, `Expected spread pinch to emit negative deltaY, got ${pinches[0]}`);
  assert.deepEqual(orbits, []);

  // Release finger 2 -> drops to 1 finger, no click
  pg.onPointerUp({ pointerId: 2, clientX: 260, clientY: 200 });
  assert.equal(pg.getState().pointerCount, 1);
  assert.deepEqual(clicks, []);

  // Release finger 1 -> dragMoved stayed true, still no click
  pg.onPointerUp({ pointerId: 1, clientX: 100, clientY: 200 });
  assert.equal(pg.getState().pointerCount, 0);
  assert.deepEqual(clicks, []);
});

test('pointerGestures throttles hover picking (>120ms), suppresses during drag, and handles wheel preventDefault', () => {
  let now = 200;
  const hovers = [];
  const wheels = [];
  const pg = createPointerGestureController({
    nowMs: () => now,
    shouldHoverPick: () => true,
    onHoverMove: (x, y) => hovers.push([x, y]),
    onWheelZoom: (dy) => wheels.push(dy)
  });

  pg.onPointerMove({ pointerId: 1, clientX: 10, clientY: 20 });
  assert.deepEqual(hovers, [[10, 20]]);

  now = 250; // <= 120ms -> throttled
  pg.onPointerMove({ pointerId: 1, clientX: 12, clientY: 22 });
  assert.equal(hovers.length, 1);

  now = 400; // > 120ms -> fires again
  pg.onPointerMove({ pointerId: 1, clientX: 30, clientY: 40 });
  assert.deepEqual(hovers, [[10, 20], [30, 40]]);

  // Drag suppresses hover
  pg.onPointerDown({ pointerId: 1, clientX: 30, clientY: 40 });
  now = 700;
  pg.onPointerMove({ pointerId: 1, clientX: 40, clientY: 50 });
  assert.equal(hovers.length, 2);
  pg.onPointerUp({ pointerId: 1, clientX: 40, clientY: 50 });

  // Wheel calls preventDefault and forwards deltaY
  let prevented = false;
  pg.onWheel({ deltaY: -120, preventDefault: () => { prevented = true; } });
  assert.equal(prevented, true);
  assert.deepEqual(wheels, [-120]);
});

test('pointerGestures suppresses accidental click after slow cumulative drag (>5px total)', () => {
  const clicks = [];
  const orbits = [];
  const pg = createPointerGestureController({
    onClick: (x, y) => clicks.push([x, y]),
    onOrbit: (dx, dy) => orbits.push([dx, dy])
  });

  pg.onPointerDown({ pointerId: 7, clientX: 100, clientY: 100 });
  for (let i = 1; i <= 20; i += 1) {
    pg.onPointerMove({ pointerId: 7, clientX: 100 + i * 1.5, clientY: 100 });
  }
  pg.onPointerUp({ pointerId: 7, clientX: 130, clientY: 100 });
  assert.equal(orbits.length, 20);
  assert.deepEqual(clicks, [], 'Slow cumulative 30px drag must NOT trigger accidental click/waypoint');
});

test('pointerGestures tracks rightDragging and suppresses onClick on right-button release', () => {
  const clicks = [];
  const orbits = [];
  const pg = createPointerGestureController({
    onClick: (x, y) => clicks.push([x, y]),
    onOrbit: (dx, dy) => orbits.push([dx, dy])
  });

  pg.onPointerDown({ pointerId: 9, button: 2, clientX: 200, clientY: 200 });
  assert.equal(pg.getState().rightDragging, true);
  pg.onPointerMove({ pointerId: 9, clientX: 224, clientY: 192 });
  assert.deepEqual(orbits, [[24, -8]]);
  pg.onPointerUp({ pointerId: 9, button: 2, clientX: 224, clientY: 192 });
  assert.equal(pg.getState().rightDragging, false);
  assert.deepEqual(clicks, [], 'Right-button click/drag must never fire left-click handler');
});

test('flight-pad pointers cannot move the camera or end its drag', () => {
  const orbits = [];
  const pg = createPointerGestureController({ onOrbit: (dx, dy) => orbits.push([dx, dy]) });
  pg.onPointerDown({ pointerId: 1, clientX: 100, clientY: 100 });
  pg.onPointerMove({ pointerId: 2, clientX: 200, clientY: 400 });
  pg.onPointerUp({ pointerId: 2 });
  pg.onPointerMove({ pointerId: 1, clientX: 110, clientY: 100 });
  assert.deepEqual(orbits, [[10, 0]]);
  assert.equal(pg.getState().dragging, true);
});
