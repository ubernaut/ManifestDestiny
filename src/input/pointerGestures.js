// Pure pointer, mouse-wheel, and 2-finger touch pinch gesture controller
// extracted from src/main.js for clarity and direct unit testing.
import { computePinchZoomDelta } from './flightInput.js';

export function createPointerGestureController(actions = {}) {
  const activePointers = new Map();
  let dragging = false;
  let dragMoved = false;
  let activeButton = -1;
  let downButton = 0;
  let downX = 0;
  let downY = 0;
  let lastX = 0;
  let lastY = 0;
  let lastPinchDistPx = 0;
  let lastHoverPickMs = 0;

  function getPinchDist() {
    if (activePointers.size < 2) return 0;
    const it = activePointers.values();
    const a = it.next().value;
    const b = it.next().value;
    return Math.hypot(b.x - a.x, b.y - a.y);
  }

  function onPointerDown(e) {
    if (!e) return;
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (activePointers.size >= 2) {
      lastPinchDistPx = getPinchDist();
      dragMoved = true;
      return;
    }
    dragging = true;
    dragMoved = false;
    downButton = Number.isInteger(e.button) ? e.button : 0;
    activeButton = downButton;
    downX = e.clientX;
    downY = e.clientY;
    lastX = e.clientX;
    lastY = e.clientY;
  }

  function onPointerMove(e) {
    if (!e || (dragging && !activePointers.has(e.pointerId))) return;
    if (activePointers.has(e.pointerId)) {
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    if (activePointers.size >= 2) {
      const curDist = getPinchDist();
      const deltaY = computePinchZoomDelta(lastPinchDistPx, curDist);
      if (deltaY !== 0) {
        actions.onPinchZoom?.(deltaY);
      }
      lastPinchDistPx = curDist;
      dragMoved = true;
      return;
    }
    if (dragging) {
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 5) dragMoved = true;
      actions.onOrbit?.(dx, dy);
      return;
    }
    if (actions.shouldHoverPick?.()) {
      const nowMs = actions.nowMs ? actions.nowMs() : performance.now();
      if (nowMs - lastHoverPickMs > 120) {
        lastHoverPickMs = nowMs;
        actions.onHoverMove?.(e.clientX, e.clientY);
      }
    }
  }

  function handlePointerEnd(e, allowClick) {
    if (!e || !activePointers.has(e.pointerId)) return;
    activePointers.delete(e.pointerId);
    if (activePointers.size === 1) {
      lastPinchDistPx = 0;
      const rem = activePointers.values().next().value;
      downX = rem.x;
      downY = rem.y;
      lastX = rem.x;
      lastY = rem.y;
      return;
    }
    if (activePointers.size === 0) {
      if (allowClick && dragging && !dragMoved && downButton === 0) {
        actions.onClick?.(e.clientX, e.clientY, e);
      }
      dragging = false;
      activeButton = -1;
      lastPinchDistPx = 0;
    }
  }

  function onPointerUp(e) {
    handlePointerEnd(e, true);
  }

  function onPointerCancel(e) {
    handlePointerEnd(e, false);
  }

  function onWheel(e) {
    if (!e) return;
    e.preventDefault?.();
    actions.onWheelZoom?.(e.deltaY);
  }

  return Object.freeze({
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
    onWheel,
    getState: () => ({
      dragging,
      dragMoved,
      rightDragging: dragging && activeButton === 2,
      pointerCount: activePointers.size
    })
  });
}
