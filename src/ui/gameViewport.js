// Keep the projection, picking rays and overlay in the same CSS pixel space.
// On phones the center of the full browser window is often behind the HUD.
export function observeGameViewport(canvas, overlay, hudRoot, device) {
  const viewport = { width: 0, height: 0, dpr: 1 };
  const bar = hudRoot.querySelector('.hud-topbar');
  const footer = hudRoot.querySelector('.hud-bottom');
  const panels = [...hudRoot.querySelectorAll('.side-panel, .mobile-panel-tabs, .bigbang-banner, .touch-pad')];

  function refresh() {
    let width = window.innerWidth;
    let height = window.innerHeight;
    if (width <= 900) {
      const bounds = panels.map(el => el.getBoundingClientRect()).filter(r => r.height > 0);
      const side = bounds.find(r => r.left >= width * 0.48);
      if (side) width = Math.round(side.left);
      const top = bar.getBoundingClientRect().bottom;
      const bottom = Math.min(footer.getBoundingClientRect().top,
        ...bounds.filter(r => r.left < width * 0.5).map(r => r.top));
      // The extra top-bar height places the optical axis halfway between the two HUD edges.
      height = Math.min(height, Math.round(Math.max(160, top + bottom)));
    }
    const dpr = Math.min(window.devicePixelRatio || 1, 2, device.limits.maxTextureDimension2D / Math.max(width, height, 1));
    if (viewport.width === width && viewport.height === height && viewport.dpr === dpr) return;
    Object.assign(viewport, { width, height, dpr });
    for (const layer of [canvas, overlay]) {
      layer.style.width = width + 'px';
      layer.style.height = height + 'px';
    }
    canvas.width = Math.max(1, Math.floor(width * dpr));
    canvas.height = Math.max(1, Math.floor(height * dpr));
  }

  // Commit size changes on the next frame, outside ResizeObserver delivery.
  const observer = new ResizeObserver(() => requestAnimationFrame(refresh));
  for (const el of [bar, footer, ...panels]) observer.observe(el);
  window.addEventListener('resize', refresh);
  refresh();
  return viewport;
}
