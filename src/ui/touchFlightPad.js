// A separate hold per pointer lets a pilot steer, climb and boost together.
export function createTouchFlightPad(callbacks) {
  const pad = document.createElement('div');
  pad.className = 'touch-pad hud-interactive hidden';
  pad.dataset.testid = 'touch-pad';
  pad.role = 'group';
  pad.ariaLabel = 'Flight controls';
  const held = new Map();

  function publish() {
    const pressed = new Set(held.values());
    for (const button of pad.children) {
      if (button.dataset.hold) button.ariaPressed = String(pressed.has(button.dataset.hold));
    }
    const axis = (a, b) => Number(pressed.has(a)) - Number(pressed.has(b));
    const boostOnly = pressed.has('boost') && pressed.size === 1;
    callbacks.onTouchThrust?.([
      axis('right', 'left'), axis('rise', 'lower'), boostOnly ? -1 : axis('back', 'forward')
    ], pressed.has('boost'), pressed.has('brake'));
  }

  function release(id) {
    if (held.delete(id)) publish();
  }
  function clear() {
    if (!held.size) return;
    held.clear();
    publish();
  }
  function add(id, text, label) {
    const button = document.createElement('button');
    button.className = 'btn';
    button.dataset.testid = 'touch-' + id;
    button.textContent = text;
    button.ariaLabel = label;
    pad.append(button);
    return button;
  }
  for (const [id, text, label] of [
    ['left', '◀', 'Strafe left'], ['forward', '▲', 'Fly forward'],
    ['back', '▼', 'Fly backward'], ['right', '▶', 'Strafe right'],
    ['rise', 'Up', 'Ascend'], ['lower', 'Down', 'Descend'],
    ['boost', 'Boost', 'Boost'], ['brake', 'Brake', 'Brake']
  ]) {
    const button = add(id, text, label);
    button.dataset.hold = id;
    button.ariaPressed = 'false';
    button.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      e.preventDefault();
      button.setPointerCapture(e.pointerId);
      held.set(e.pointerId, id);
      publish();
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      button.addEventListener(type, e => release(e.pointerId));
    }
    button.addEventListener('keydown', e => {
      if (!['Space', 'Enter'].includes(e.code) || e.repeat) return;
      e.preventDefault();
      held.set(e.code, id);
      publish();
    });
    button.addEventListener('keyup', e => release(e.code));
    button.addEventListener('blur', () => { release('Space'); release('Enter'); });
  }
  const drill = add('drill', 'Drill', 'Core drill');
  const land = add('touchdown', 'Land', 'Touch down');
  drill.addEventListener('click', () => callbacks.onToggleSurfaceDrill?.());
  land.addEventListener('click', () => callbacks.onToggleSurfaceTouchdown?.());

  function update(visible, surface) {
    pad.classList.toggle('hidden', !visible);
    drill.hidden = land.hidden = !surface;
    if (!surface) return;
    const active = surface.drillRequested || surface.drillActive;
    const drillText = surface.drillActive ? 'Stop' : active ? 'Disarm' : 'Drill';
    if (drill.textContent !== drillText) drill.textContent = drillText;
    drill.ariaLabel = active ? 'Stop drilling' : 'Core drill';
    drill.ariaPressed = String(Boolean(active));
    const landText = surface.landed ? 'Hover' : 'Land';
    if (land.textContent !== landText) land.textContent = landText;
    land.ariaLabel = surface.landed ? 'Lift off and hover' : 'Touch down';
  }
  return { pad, update, clear };
}
