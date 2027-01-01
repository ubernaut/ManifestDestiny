// Sharp, non-overlapping Canvas2D tactical reticle & optical pinpoint glint overlay.
// Renders directly over the true-scale 1:1 WebGPU viewport so:
//   - Galaxy star motes are selectable directly without fake 3D beacon spheres
//   - True-scale sub-pixel stars & planets at AU distances remain effortlessly visible & clickable
//   - Labels dissolve smoothly as the camera zooms in and real 3D spheres fill the frame
import { projectWorldToNdc } from '../render/picking.js';
import { smoothstep } from '../core/continuousCamera.js';

function drawCornerBrackets(ctx, cx, cy, half, color, lineW = 1.4, arm = 6) {
  ctx.strokeStyle = color;
  ctx.lineWidth = lineW;
  const a = Math.min(arm, half * 0.7);
  ctx.beginPath();
  // TL
  ctx.moveTo(cx - half, cy - half + a);
  ctx.lineTo(cx - half, cy - half);
  ctx.lineTo(cx - half + a, cy - half);
  // TR
  ctx.moveTo(cx + half - a, cy - half);
  ctx.lineTo(cx + half, cy - half);
  ctx.lineTo(cx + half, cy - half + a);
  // BR
  ctx.moveTo(cx + half, cy + half - a);
  ctx.lineTo(cx + half, cy + half);
  ctx.lineTo(cx + half - a, cy + half);
  // BL
  ctx.moveTo(cx - half + a, cy + half);
  ctx.lineTo(cx - half, cy + half);
  ctx.lineTo(cx - half, cy + half - a);
  ctx.stroke();
}

function drawStarburst(ctx, cx, cy, r, rgb, alpha) {
  ctx.save();
  ctx.globalAlpha = alpha;
  const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 2.2);
  grad.addColorStop(0, `rgba(255,255,255,1)`);
  grad.addColorStop(0.28, `rgba(${Math.round(rgb[0] * 255)},${Math.round(rgb[1] * 255)},${Math.round(rgb[2] * 255)},0.92)`);
  grad.addColorStop(1, `rgba(${Math.round(rgb[0] * 255)},${Math.round(rgb[1] * 255)},${Math.round(rgb[2] * 255)},0)`);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 2.2, 0, Math.PI * 2);
  ctx.fill();

  // Subtle 4-point diffraction spikes
  ctx.strokeStyle = `rgba(${Math.round(rgb[0] * 255)},${Math.round(rgb[1] * 255)},${Math.round(rgb[2] * 255)},0.72)`;
  ctx.lineWidth = 1.0;
  ctx.beginPath();
  ctx.moveTo(cx - r * 2.6, cy);
  ctx.lineTo(cx + r * 2.6, cy);
  ctx.moveTo(cx, cy - r * 2.6);
  ctx.lineTo(cx, cy + r * 2.6);
  ctx.stroke();
  ctx.restore();
}

export function computeEntryVeilBannerBox(label, widthCss, heightCss, textWidthPx) {
  if (!label) return null;
  const w = Math.max(0, Number(textWidthPx) || 0) + 24;
  const h = 26;
  const x = widthCss * 0.5 - w * 0.5;
  const y = Math.max(66, heightCss * 0.14);
  return {
    x,
    y,
    w,
    h,
    reserve: { x: x - 6, y: y - 4, w: w + 12, h: h + 8 }
  };
}

/**
 * Computes a clamped HUD-safe edge chevron for an off-screen or behind-camera
 * target position using perspective clip coordinates (avoids negative-w flips).
 * Returns null when the target is already visible inside the safe viewport box.
 */
export function computeOffscreenEdgeIndicator(vp, posChart, {
  widthCss = 1280,
  heightCss = 720,
  rightPanelWide = false,
  safeArea = null
} = {}) {
  if (!vp || !posChart) return null;
  const x = Number(posChart[0]) || 0;
  const y = Number(posChart[1]) || 0;
  const z = Number(posChart[2]) || 0;
  const cx = vp[0] * x + vp[4] * y + vp[8] * z + vp[12];
  const cy = vp[1] * x + vp[5] * y + vp[9] * z + vp[13];
  const cz = vp[2] * x + vp[6] * y + vp[10] * z + vp[14];
  const cw = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];

  const isWide = widthCss > 900;
  const minX = safeArea ? safeArea.left + 12 : (isWide ? 314 : 24);
  const maxX = safeArea ? safeArea.right - 12 : widthCss - (isWide ? (rightPanelWide ? 374 : 314) : 24);
  const minY = safeArea ? safeArea.top + 12 : (isWide ? 66 : 104);
  const maxY = safeArea ? safeArea.bottom - 12 : Math.max(minY + 24, heightCss - (isWide ? 68 : 160));

  if (cw > 1e-6) {
    const ndcX = cx / cw;
    const ndcY = cy / cw;
    const ndcZ = cz / cw;
    const sx = (ndcX * 0.5 + 0.5) * widthCss;
    const sy = (-ndcY * 0.5 + 0.5) * heightCss;
    if (ndcZ >= 0 && ndcZ <= 1 && sx >= minX - 18 && sx <= maxX + 18 && sy >= minY - 12 && sy <= maxY + 12) {
      return null;
    }
  }

  let dx = cx * (widthCss * 0.5);
  let dy = -cy * (heightCss * 0.5);
  const len = Math.hypot(dx, dy);
  let ux = 0;
  let uy = 1;
  if (len >= 1e-6) {
    ux = dx / len;
    uy = dy / len;
  }
  const centerX = 0.5 * (minX + maxX);
  const centerY = 0.5 * (minY + maxY);
  const halfW = Math.max(1, 0.5 * (maxX - minX));
  const halfH = Math.max(1, 0.5 * (maxY - minY));
  const tX = Math.abs(ux) > 1e-6 ? halfW / Math.abs(ux) : Infinity;
  const tY = Math.abs(uy) > 1e-6 ? halfH / Math.abs(uy) : Infinity;
  const t = Math.min(tX, tY);

  return {
    x: centerX + ux * t,
    y: centerY + uy * t,
    angleRad: Math.atan2(uy, ux),
    ux,
    uy,
    behind: cw <= 1e-6
  };
}

export function createReticleOverlay(canvasEl) {
  const ctx = canvasEl ? canvasEl.getContext('2d') : null;
  let observer = null;
  let hudBounds = null;

  // The HUD mounts after the overlay. Read its geometry on layout changes
  // only, keeping all reticle coordinates in the canvas's CSS pixels.
  function observeHud() {
    const root = canvasEl.ownerDocument?.getElementById('md-hud');
    if (!root || typeof ResizeObserver !== 'function') return;
    const nodes = root.querySelectorAll('.hud-topbar, .side-panel, .hud-bottom, .touch-pad, .mobile-panel-tabs');
    observer = new ResizeObserver(() => {
      const frame = canvasEl.getBoundingClientRect();
      let left = 0, top = 0, right = frame.width, bottom = frame.height;
      for (const node of nodes) {
        const rect = node.getBoundingClientRect();
        if (!rect.width || !rect.height || rect.top >= frame.bottom) continue;
        if (rect.left >= frame.right - 1 && !node.matches('.hud-topbar')) continue;
        if (node.matches('.hud-topbar')) {
          top = Math.max(top, rect.bottom - frame.top);
        } else if (node.matches('.side-panel') && rect.width < frame.width * 0.65) {
          if (rect.left + rect.width / 2 < frame.left + frame.width / 2) {
            left = Math.max(left, rect.right - frame.left);
          } else {
            right = Math.min(right, rect.left - frame.left);
          }
        } else {
          bottom = Math.min(bottom, rect.top - frame.top);
        }
      }
      hudBounds = right - left > 60 && bottom - top > 60
        ? { left: left + 8, right: right - 8, top: top + 6, bottom: bottom - 6 }
        : null;
    });
    observer.observe(canvasEl);
    for (const node of nodes) observer.observe(node);
  }

  function resize(widthCss, heightCss, dpr) {
    if (!canvasEl) return;
    const w = Math.max(1, Math.floor(widthCss * dpr));
    const h = Math.max(1, Math.floor(heightCss * dpr));
    if (canvasEl.width !== w || canvasEl.height !== h) {
      canvasEl.width = w;
      canvasEl.height = h;
    }
  }

  function toScreen(vp, posChart, widthCss, heightCss) {
    const ndc = projectWorldToNdc(vp, posChart);
    if (!ndc || ndc[2] < 0 || ndc[2] > 1) return null;
    const sx = (ndc[0] * 0.5 + 0.5) * widthCss;
    const sy = (-ndc[1] * 0.5 + 0.5) * heightCss;
    if (sx < -60 || sx > widthCss + 60 || sy < -60 || sy > heightCss + 60) return null;
    return { x: sx, y: sy, depth: ndc[2] };
  }

  function overlapsAny(box, placed, padX = 4, padY = 3) {
    for (let i = 0; i < placed.length; i += 1) {
      const b = placed[i];
      if (
        box.x - padX < b.x + b.w
        && box.x + box.w + padX > b.x
        && box.y - padY < b.y + b.h
        && box.y + box.h + padY > b.y
      ) {
        return true;
      }
    }
    return false;
  }

  function render({
    vp,
    widthCss,
    heightCss,
    dpr = 1,
    log10SpanM = 20,
    rightPanelWide = false,
    cosmoAlpha = 0,
    galaxyHalos = [],
    galaxyAlpha = 0,
    selectedMote = null,
    hoverMote = null,
    peerMotes = [],
    bodies = [],
    selectedBodyId = null,
    probeMarker = null,
    childMarkers = [],
    peerMarkers = [],
    pingFlares = [],
    surfacePins = [],
    orbitApsides = [],
    surfaceMarkers = [],
    groundShadow = null,
    surfaceRadar = null,
    surfaceWind = null,
    entryVeil = null,
    nebulaCoreGlow = null,
    miningBeamOverlay = null,
    thrusterPlumeOverlay = null,
    nebulaAlpha = 0
  } = {}) {
    if (!ctx || !canvasEl || !vp) return;
    if (!observer) observeHud();
    const compact = widthCss <= 900;
    const safeArea = hudBounds || {
      left: compact ? 10 : 304,
      right: widthCss - (compact ? 10 : (rightPanelWide ? 366 : 304)),
      top: compact ? 90 : 58,
      bottom: Math.max(135, heightCss - 60)
    };
    const edgeOptions = { widthCss, heightCss, rightPanelWide, safeArea };
    resize(widthCss, heightCss, dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, widthCss, heightCss);
    ctx.font = '600 11.5px "JetBrains Mono", ui-monospace, monospace';
    ctx.textBaseline = 'middle';

    // Soft radial translucent ground contact shadow under probe on PLANET_SURFACE
    if (groundShadow && groundShadow.posChart) {
      const sp = toScreen(vp, groundShadow.posChart, widthCss, heightCss);
      if (sp) {
        const alt = Math.max(0, Number(groundShadow.altitudeM) || 0);
        const rx = Math.max(14, Math.min(82, Number(groundShadow.radiusPx) || 28));
        const ry = rx * 0.42;
        const alpha = 0.52 * Math.max(0.24, 1 - alt * 0.018);
        ctx.save();
        ctx.translate(sp.x, sp.y);
        ctx.scale(1, ry / rx);
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
        g.addColorStop(0, `rgba(2, 5, 12, ${alpha.toFixed(3)})`);
        g.addColorStop(0.52, `rgba(2, 5, 12, ${(alpha * 0.45).toFixed(3)})`);
        g.addColorStop(1, 'rgba(2, 5, 12, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, rx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    const placedBoxes = [];
    const globeBoxes = [];
    // Reserve circular Surface Radar footprint before placing any floating tags so zero labels overlap it!
    const hasRadar = Boolean(surfaceRadar && Array.isArray(surfaceRadar.probeXZ));
    const radarR = Math.max(20, Math.min(compact ? 35 : 46, (safeArea.bottom - safeArea.top - 30) / 2));
    const radarCx = safeArea.right - Math.max(46, radarR + 8);
    const radarCy = compact ? safeArea.top + radarR + 8 : safeArea.bottom - radarR - 22;
    if (hasRadar) {
      placedBoxes.push({
        x: radarCx - radarR - 8,
        y: radarCy - radarR - 8,
        w: (radarR + 8) * 2,
        h: (radarR + 8) * 2 + 18
      });
    }
    // Reserve landed/hovering craft hull on PLANET_SURFACE so distant outcrop tags clear the probe
    if (probeMarker?.isSurface && probeMarker?.posChart) {
      const sp = toScreen(vp, probeMarker.posChart, widthCss, heightCss);
      if (sp) {
        placedBoxes.push({ x: sp.x - 95, y: sp.y - 68, w: 190, h: 136 });
      }
    }
    // Reserve Sutton-Graves entry veil pill box before any sky/surface tags are placed
    let entryBannerBox = null;
    if (entryVeil && (entryVeil.alpha || 0) > 0.01 && entryVeil.label) {
      ctx.save();
      ctx.font = '700 12px "JetBrains Mono", ui-monospace, monospace';
      const tw = ctx.measureText(String(entryVeil.label)).width;
      ctx.restore();
      entryBannerBox = computeEntryVeilBannerBox(entryVeil.label, widthCss, heightCss, tw);
      if (entryBannerBox) {
        const right = hasRadar && compact ? radarCx - radarR - 12 : safeArea.right;
        const w = Math.min(entryBannerBox.w, Math.max(40, right - safeArea.left));
        const x = (safeArea.left + right - w) / 2;
        const y = Math.max(safeArea.top, Math.min(entryBannerBox.y, safeArea.bottom - entryBannerBox.h));
        entryBannerBox = { x, y, w, h: entryBannerBox.h };
        placedBoxes.push(entryBannerBox);
      }
    }

    function drawTag(text, x, y, color = '#dbeeff', borderColor = null, force = false) {
      const { left, right, top, bottom } = safeArea;
      if (!force && (x < left - 4 || x > right + 4 || y < top - 10 || y > bottom + 10)) return false;
      const padX = 6;
      const maxText = Math.floor(right - left - padX * 2);
      if (maxText < 18) return false;
      let label = String(text);
      let textWidth = ctx.measureText(label).width;
      if (textWidth > maxText) {
        let limit = Math.min(label.length, Math.floor(maxText / 6));
        while (limit && ctx.measureText(label.slice(0, limit) + '…').width > maxText) limit--;
        label = label.slice(0, limit) + '…';
        textWidth = ctx.measureText(label).width;
      }
      const w = Math.ceil(textWidth) + padX * 2;
      const h = 19;
      const onRight = x + w <= right;
      const near = onRight ? x : x - w - 24;
      const far = onRight ? x - w - 24 : x;
      const offsets = force ? [0, -22, 22, -44, 44, -66, 66, -88, 88] : [0, -22, 22, -44, 44];
      for (const off of offsets) {
        const ty = Math.round(Math.max(top, Math.min(bottom - h, y - h * 0.5 + off)));
        for (const pos of [near, far]) {
          const tx = Math.round(Math.max(left, Math.min(right - w, pos)));
          const box = { x: tx, y: ty, w, h };
          if (overlapsAny(box, placedBoxes) || overlapsAny(box, globeBoxes)) continue;
          placedBoxes.push(box);
          ctx.beginPath();
          ctx.roundRect(tx + 0.5, ty + 0.5, w, h, 5);
          ctx.fillStyle = 'rgba(4, 11, 24, 0.90)';
          ctx.fill();
          ctx.strokeStyle = borderColor || 'rgba(144, 193, 230, 0.18)';
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.fillStyle = color;
          ctx.fillText(label, tx + padX, ty + h * 0.5 + 1);
          return true;
        }
      }
      return false;
    }

    function drawDirection(ind, label, color) {
      ctx.save();
      ctx.translate(ind.x, ind.y);
      ctx.rotate(ind.angleRad);
      ctx.beginPath();
      ctx.moveTo(11, 0);
      ctx.lineTo(-6, -7);
      ctx.lineTo(-3, 0);
      ctx.lineTo(-6, 7);
      ctx.closePath();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#061021';
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.fill();
      ctx.restore();
      placedBoxes.push({ x: ind.x - 10, y: ind.y - 10, w: 20, h: 20 });
      drawTag(label, ind.x - ind.ux * 22, ind.y - ind.uy * 24, '#dff6ff', color, true);
    }

    // 0. Cosmic Web 16 Gyr spiral galaxy halo reticles
    if (cosmoAlpha > 0.12 && galaxyHalos.length > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, cosmoAlpha);
      for (const h of galaxyHalos) {
        if (h.isActive && galaxyAlpha > 0.25) continue;
        const pt = toScreen(vp, h.posChart, widthCss, heightCss);
        if (!pt) continue;
        const isPop = (h.playerCount || 0) > 0;
        const color = h.isActive || isPop ? '#4ade80' : '#ffb65c';
        ctx.strokeStyle = color;
        ctx.lineWidth = h.isActive ? 1.8 : 1.2;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, h.isActive ? 12 : 8.5, 0, Math.PI * 2);
        ctx.stroke();
        const tag = `${h.name}${isPop ? ` · ${h.playerCount} plyr` : ''}`;
        drawTag(tag, pt.x + 14, pt.y, h.isActive ? '#d6fbe3' : '#ffebc4', h.isActive ? 'rgba(74,222,128,0.55)' : null, Boolean(h.isActive));
      }
      ctx.restore();
    }

    // 1. Galaxy live GPU star mote reticles (NO fake 3D spheres!)
    if (galaxyAlpha > 0.08) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, galaxyAlpha);

      for (const pm of peerMotes) {
        const pt = toScreen(vp, pm.posChart, widthCss, heightCss);
        if (!pt) continue;
        ctx.strokeStyle = 'rgba(74, 222, 128, 0.9)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 10, 0, Math.PI * 2);
        ctx.stroke();
        drawTag(`${pm.count} plyr`, pt.x + 13, pt.y - 10, '#86efac', 'rgba(74,222,128,0.5)');
      }

      if (hoverMote && (!selectedMote || hoverMote.index !== selectedMote.index)) {
        const pt = toScreen(vp, hoverMote.posChart, widthCss, heightCss);
        if (pt) {
          ctx.save();
          ctx.setLineDash([3, 3]);
          ctx.strokeStyle = 'rgba(180, 232, 255, 0.78)';
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 10, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
          drawTag(`Mote #${hoverMote.index} · ${hoverMote.spectral || 'G'}`, pt.x + 13, pt.y, '#cfefff');
        }
      }

      if (selectedMote) {
        const pt = toScreen(vp, selectedMote.posChart, widthCss, heightCss);
        if (pt) {
          // Diamond + corner brackets
          ctx.strokeStyle = 'rgba(78, 200, 255, 0.95)';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(pt.x, pt.y - 10);
          ctx.lineTo(pt.x + 10, pt.y);
          ctx.lineTo(pt.x, pt.y + 10);
          ctx.lineTo(pt.x - 10, pt.y);
          ctx.closePath();
          ctx.stroke();
          drawCornerBrackets(ctx, pt.x, pt.y, 14, 'rgba(78, 200, 255, 0.9)', 1.3, 5);
          drawTag(
            `${selectedMote.label || `Mote #${selectedMote.index}`} · ${selectedMote.spectral || ''}`,
            pt.x + 18,
            pt.y,
            '#e8f7ff',
            'rgba(78, 200, 255, 0.55)',
            true
          );
        }
      }
      ctx.restore();
    }

    // 1b. Protostellar accretion corona & Herbig-Haro flare during NEBULAR_GENESIS
    if (nebulaCoreGlow && nebulaCoreGlow.posChart && (nebulaCoreGlow.alpha || 0) > 0.02) {
      const cp = toScreen(vp, nebulaCoreGlow.posChart, widthCss, heightCss);
      if (cp) {
        const rgb = Array.isArray(nebulaCoreGlow.color) ? nebulaCoreGlow.color : [1.0, 0.85, 0.56];
        const r8 = Math.round(rgb[0] * 255);
        const g8 = Math.round(rgb[1] * 255);
        const b8 = Math.round(rgb[2] * 255);
        const a = Math.max(0, Math.min(1, Number(nebulaCoreGlow.alpha) || 0.8));
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const rad = Math.min(widthCss * 0.22, 130);
        const g = ctx.createRadialGradient(cp.x, cp.y, 4, cp.x, cp.y, rad);
        g.addColorStop(0, `rgba(255, 250, 232, ${(0.95 * a).toFixed(3)})`);
        g.addColorStop(0.18, `rgba(${r8}, ${g8}, ${b8}, ${(0.72 * a).toFixed(3)})`);
        g.addColorStop(0.55, `rgba(${r8}, ${Math.round(g8 * 0.65)}, ${Math.round(b8 * 0.45)}, ${(0.22 * a).toFixed(3)})`);
        g.addColorStop(1, `rgba(${r8}, ${g8}, ${b8}, 0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cp.x, cp.y, rad, 0, Math.PI * 2);
        ctx.fill();
        drawStarburst(ctx, cp.x, cp.y, 18, rgb, a * 0.65);
        ctx.restore();
      }
    }

    // 2. True-scale solar system optical pinpoint glints & non-overlapping labels
    const showSystemMarkers = bodies.length > 0 && nebulaAlpha < 0.75;
    if (showSystemMarkers) {
      if (probeMarker && log10SpanM < 2.2) {
        const probePt = toScreen(vp, probeMarker.posChart, widthCss, heightCss);
        if (probePt) {
          placedBoxes.push({ x: probePt.x - 115, y: probePt.y - 84, w: 230, h: 156 });
        }
      }
      const markerAlpha = (1.0 - smoothstep(0.25, 0.75, nebulaAlpha)) * (rightPanelWide ? 0.62 : 1.0);
      ctx.save();
      ctx.globalAlpha = markerAlpha;

      // Sort selected first so its tag never loses a collision check
      const priority = b => b.id === selectedBodyId ? 0 : (b.isStar ? 1 : 2);
      const ordered = [...bodies].sort((a, b) => priority(a) - priority(b));

      // Pre-register pinpoint dot exclusion boxes so labels never cover sibling body dots
      const globes = [];
      for (const b of ordered) {
        const isSel = b.id === selectedBodyId;
        if (rightPanelWide && !isSel && !b.isStar) continue;
        const pt = toScreen(vp, b.posChart, widthCss, heightCss);
        if (!pt) continue;
        const pxR = Number(b.projectedRadiusPx) || 0;
        const dotFade = 1.0 - smoothstep(4.5, 11.0, pxR);
        if (pxR >= 12) {
          globes.push({ ...pt, r: pxR });
          globeBoxes.push({ x: pt.x - pxR, y: pt.y - pxR, w: pxR * 2, h: pxR * 2 });
        } else if (dotFade > 0.03) {
          placedBoxes.push({ x: pt.x - 6, y: pt.y - 6, w: 12, h: 12 });
        }
      }

      const selBodyForEdge = (selectedBodyId && !rightPanelWide)
        ? bodies.find((b) => b.id === selectedBodyId && b.posChart)
        : null;
      const selOffscreenInd = selBodyForEdge
        ? computeOffscreenEdgeIndicator(vp, selBodyForEdge.posChart, edgeOptions)
        : null;

      for (const b of ordered) {
        const pt = toScreen(vp, b.posChart, widthCss, heightCss);
        if (!pt) continue;
        const pxR = Number(b.projectedRadiusPx) || 0;
        const isSel = b.id === selectedBodyId;
        if (rightPanelWide && !isSel && !b.isStar) continue;
        // Canvas glints bypass GPU depth testing. Suppress them when the
        // entire disk is occulted by a nearer globe, including total eclipses.
        if (globes.some(g => g.depth < pt.depth && Math.hypot(g.x - pt.x, g.y - pt.y) + pxR < g.r)) continue;
        const rgb = Array.isArray(b.color) ? b.color : [0.78, 0.86, 1.0];

        if (b.isStar) {
          if (pxR >= 5.0) {
            const outerR = Math.min(widthCss * 0.45, Math.max(pxR * 2.4, pxR + 28));
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            ctx.globalAlpha = 0.30 * markerAlpha;
            const cGrad = ctx.createRadialGradient(pt.x, pt.y, pxR * 0.78, pt.x, pt.y, outerR);
            const r8 = Math.round(rgb[0] * 255);
            const g8 = Math.round(rgb[1] * 255);
            const b8 = Math.round(rgb[2] * 255);
            cGrad.addColorStop(0, `rgba(${r8},${g8},${b8},0.85)`);
            cGrad.addColorStop(0.38, `rgba(${r8},${g8},${b8},0.28)`);
            cGrad.addColorStop(1, `rgba(${r8},${g8},${b8},0)`);
            ctx.fillStyle = cGrad;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, outerR, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
          // Star diffraction glint dissolves smoothly once true-scale photosphere exceeds ~14 px
          const glintFade = 1.0 - smoothstep(6.0, 16.0, pxR);
          if (glintFade > 0.03) {
            drawStarburst(ctx, pt.x, pt.y, 5.2, rgb, glintFade * markerAlpha);
          }
          if (isSel) {
            drawCornerBrackets(ctx, pt.x, pt.y, Math.max(15, Math.min(220, pxR + 6)), 'rgba(78, 200, 255, 0.92)', 1.4, 7);
          }
          if (!(isSel && selOffscreenInd) && (isSel || pxR < 26)) {
            drawTag(b.label || b.name || b.id, pt.x + Math.max(14, pxR + 9), pt.y - 2, '#ffefc8', isSel ? 'rgba(78,200,255,0.55)' : null, isSel);
          }
        } else {
          // Planet / moon / asteroid belt pinpoint glint fades out smoothly as real 3D globe fills view
          const dotFade = 1.0 - smoothstep(4.5, 11.0, pxR);
          if (dotFade > 0.03) {
            ctx.save();
            ctx.globalAlpha = dotFade * markerAlpha;
            const dotR = b.isMinorBody ? 2.4 : 3.2;
            ctx.fillStyle = `rgb(${Math.round(rgb[0] * 255)},${Math.round(rgb[1] * 255)},${Math.round(rgb[2] * 255)})`;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, dotR, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = isSel ? 'rgba(78, 200, 255, 0.95)' : 'rgba(200, 224, 255, 0.55)';
            ctx.lineWidth = isSel ? 1.3 : 0.9;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, dotR + (isSel ? 5 : 3.2), 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          }

          if (isSel && pxR < heightCss * 0.28) {
            const half = Math.max(13, Math.min(260, pxR + 6));
            if (half < widthCss * 0.42) {
              drawCornerBrackets(ctx, pt.x, pt.y, half, 'rgba(78, 200, 255, 0.9)', 1.4, 7);
            }
          }

          // Label fades out smoothly when zoomed close enough that the globe itself fills >22% height
          const labelFade = isSel ? 1.0 : (1.0 - smoothstep(18.0, 52.0, pxR));
          // Clustered moons and asteroids remain selectable at system scale.
          // Reveal their names on selection or when zooming into local space.
          const showName = isSel || log10SpanM < 10.5 || !(b.isMinorBody || b.isMoon);
          if (showName && !(isSel && selOffscreenInd) && labelFade > 0.08 && pxR < heightCss * 0.34) {
            ctx.save();
            ctx.globalAlpha = labelFade * markerAlpha;
            const off = Math.max(14, pxR + 9);
            drawTag(
              (isSel ? b.label : b.name?.split(' (')[0]) || b.name || b.id,
              pt.x + off,
              pt.y,
              isSel ? '#e8f7ff' : '#c8ddf6',
              isSel ? 'rgba(78, 200, 255, 0.55)' : null,
              isSel
            );
            ctx.restore();
          }
        }
      }

      if (selBodyForEdge && selOffscreenInd) {
        const shortName = String(selBodyForEdge.name || selBodyForEdge.id).replace(/\s*\([^)]*\)\s*/g, '').trim().slice(0, 18);
        drawDirection(selOffscreenInd, shortName, '#4ec8ff');
      }
      ctx.restore();
    }

    // 3. True-scale 4-meter VNProbe, Child Probes & Remote Peers (tactical markers when sub-pixel!)
    const craftFade = smoothstep(1.95, 2.75, log10SpanM);
    if (craftFade > 0.04) {
      ctx.save();
      ctx.globalAlpha = craftFade;

      if (probeMarker && !probeMarker.isSurface) {
        const pt = toScreen(vp, probeMarker.posChart, widthCss, heightCss);
        if (pt) {
          ctx.strokeStyle = 'rgba(78, 200, 255, 0.95)';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(pt.x, pt.y - 7);
          ctx.lineTo(pt.x + 7, pt.y + 6);
          ctx.lineTo(pt.x - 7, pt.y + 6);
          ctx.closePath();
          ctx.stroke();
          drawTag(probeMarker.label || 'VNProbe · 4 m', pt.x + 11, pt.y, '#9be8ff', 'rgba(78, 200, 255, 0.5)', true);
        }
      }

      for (const cm of childMarkers) {
        const pt = toScreen(vp, cm.posChart, widthCss, heightCss);
        if (!pt) continue;
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 3.0, 0, Math.PI * 2);
        ctx.fill();
        drawTag(cm.label || 'Child Probe', pt.x + 9, pt.y, '#fde68a');
      }

      for (const pm of peerMarkers) {
        const pt = toScreen(vp, pm.posChart, widthCss, heightCss);
        if (!pt) continue;
        ctx.strokeStyle = '#4ade80';
        ctx.lineWidth = 1.4;
        ctx.strokeRect(pt.x - 5, pt.y - 5, 10, 10);
        drawTag(pm.label || 'Peer', pt.x + 10, pt.y, '#86efac', 'rgba(74,222,128,0.45)');
      }
      ctx.restore();
    }

    // 3b. Expanding PeerCompute radar ping flares
    if (pingFlares.length > 0) {
      ctx.save();
      for (const pf of pingFlares) {
        const pt = toScreen(vp, pf.posChart, widthCss, heightCss);
        if (!pt) continue;
        const frac = Math.max(0, Math.min(1, (pf.ageS || 0) / 3.5));
        const alpha = 1.0 - frac;
        const r = 10 + (pf.ageS || 0) * 32;
        ctx.strokeStyle = `rgba(74, 222, 128, ${alpha * 0.9})`;
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = `rgba(78, 200, 255, ${alpha * 0.65})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, r * 0.62, 0, Math.PI * 2);
        ctx.stroke();
        if (pf.callsign && alpha > 0.25) {
          drawTag(`PING · ${pf.callsign}`, pt.x + 14, pt.y - 16, '#86efac', 'rgba(74,222,128,0.55)');
        }
      }
      ctx.restore();
    }

    // 3b-ii. Keplerian orbital apsides (Pe / Ap) diamonds along bound orbit ring
    if (orbitApsides.length > 0) {
      for (const ap of orbitApsides) {
        const pt = toScreen(vp, ap.posChart, widthCss, heightCss);
        if (!pt) continue;
        const isPe = ap.kind === 'pe';
        ctx.fillStyle = isPe ? '#34d399' : '#38bdf8';
        ctx.strokeStyle = 'rgba(6, 12, 24, 0.85)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(pt.x, pt.y - 4.5);
        ctx.lineTo(pt.x + 4.5, pt.y);
        ctx.lineTo(pt.x, pt.y + 4.5);
        ctx.lineTo(pt.x - 4.5, pt.y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        drawTag(ap.label, pt.x + 8, pt.y, isPe ? '#d1fae5' : '#e0f2fe', isPe ? 'rgba(52,211,153,0.45)' : 'rgba(56,189,248,0.45)', false);
      }
    }

    // 3c. Orbital globe front-hemisphere Volcano & Landing-Site Pins
    if (surfacePins.length > 0) {
      globeBoxes.length = 0; // Pins are intentionally drawn on the globe.
      for (const pin of surfacePins) {
        const pt = toScreen(vp, pin.posChart, widthCss, heightCss);
        if (!pt) continue;
        if (pin.kind === 'volcano') {
          ctx.strokeStyle = '#ff9234';
          ctx.fillStyle = 'rgba(255, 118, 36, 0.85)';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(pt.x, pt.y - 6);
          ctx.lineTo(pt.x + 6, pt.y);
          ctx.lineTo(pt.x, pt.y + 6);
          ctx.lineTo(pt.x - 6, pt.y);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          drawTag(`🔥 ${pin.label}`, pt.x + 10, pt.y, '#ffd8b2', 'rgba(255,146,52,0.55)');
        } else {
          ctx.strokeStyle = '#4ec8ff';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 7.5, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 2.2, 0, Math.PI * 2);
          ctx.fillStyle = '#e6f8ff';
          ctx.fill();
          drawTag(`◎ ${pin.label}`, pt.x + 11, pt.y, '#d6f4ff', 'rgba(78,200,255,0.65)', true);
        }
      }
    }

    // 3d. Surface mineral outcrop, outpost beacon & celestial sky body range tags
    if (surfaceMarkers.length > 0) {
      const labeledBeacons = [];
      for (const sm of surfaceMarkers) {
        const navInd = (!rightPanelWide && sm.isNavTarget && sm.posChart)
          ? computeOffscreenEdgeIndicator(vp, sm.posChart, edgeOptions)
          : null;
        if (navInd) {
          drawDirection(navInd, sm.label || 'Waypoint', sm.color || '#38e0ff');
          continue;
        }
        const pt = toScreen(vp, sm.posChart, widthCss, heightCss);
        if (!pt) continue;
        if (sm.kind === 'sky') {
          ctx.fillStyle = sm.color || '#cfe5ff';
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 2.4, 0, Math.PI * 2);
          ctx.fill();
          drawTag(sm.label, pt.x + 8, pt.y, sm.color || '#dbeeff', sm.borderColor || 'rgba(130,178,255,0.32)');
          continue;
        }
        const isBeacon = sm.kind === 'beacon';
        ctx.fillStyle = sm.color || (isBeacon ? '#fbbf24' : '#4ec8ff');
        ctx.beginPath();
        if (isBeacon) {
          ctx.moveTo(pt.x, pt.y - 6);
          ctx.lineTo(pt.x + 5, pt.y + 5);
          ctx.lineTo(pt.x - 5, pt.y + 5);
          ctx.closePath();
        } else {
          ctx.moveTo(pt.x, pt.y - 5);
          ctx.lineTo(pt.x + 5, pt.y);
          ctx.lineTo(pt.x, pt.y + 5);
          ctx.lineTo(pt.x - 5, pt.y);
          ctx.closePath();
        }
        ctx.strokeStyle = '#061021';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.fill();
        // Independent pilots can place identically named outposts within a few metres.
        // Keep every pin and radar contact, but label each tight cluster once.
        if (isBeacon) {
          const name = sm.label.split(' · ').slice(0, -1).join(' · ') || sm.label;
          if (labeledBeacons.some(b => b.name === name && Math.hypot(pt.x - b.x, pt.y - b.y) < 50)) continue;
          labeledBeacons.push({ name, x: pt.x, y: pt.y });
        }
        drawTag(sm.label, pt.x + 10, pt.y, isBeacon ? '#fde68a' : '#d6f4ff', sm.color || '#4ec8ff', sm.isNavTarget);
      }
    }

    // 4. Bow-anchored mining plasma laser & pulsing surface impact flare (draws cleanly over transparent probe hull!)
    if (miningBeamOverlay && miningBeamOverlay.startChart && miningBeamOverlay.endChart) {
      const p0 = toScreen(vp, miningBeamOverlay.startChart, widthCss, heightCss);
      const p1 = toScreen(vp, miningBeamOverlay.endChart, widthCss, heightCss);
      if (p0 && p1) {
        const rgb = Array.isArray(miningBeamOverlay.colorRgb) ? miningBeamOverlay.colorRgb : [0.22, 0.88, 1.0];
        const r8 = Math.round(Math.max(0, Math.min(1, Number(rgb[0]) || 0)) * 255);
        const g8 = Math.round(Math.max(0, Math.min(1, Number(rgb[1]) || 0)) * 255);
        const b8 = Math.round(Math.max(0, Math.min(1, Number(rgb[2]) || 0)) * 255);
        const sr8 = Math.round(Math.min(1, (Number(rgb[0]) || 0) * 0.55 + 0.45) * 255);
        const sg8 = Math.round(Math.min(1, (Number(rgb[1]) || 0) * 0.55 + 0.45) * 255);
        const sb8 = Math.round(Math.min(1, (Number(rgb[2]) || 0) * 0.55 + 0.45) * 255);
        const tPulse = 0.72 + 0.28 * Math.sin((miningBeamOverlay.timeS || 0) * 14.0);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';

        // Outer chemistry-tinted glow sheath
        ctx.strokeStyle = `rgba(${r8}, ${g8}, ${b8}, ${0.46 * tPulse})`;
        ctx.lineWidth = 7.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();

        // Mid brightened plasma strand
        ctx.strokeStyle = `rgba(${sr8}, ${sg8}, ${sb8}, ${0.82 * tPulse})`;
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();

        // Crisp hot white core
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.94)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();

        // Animated ore stream sparks returning from planet surface -> probe collector
        const now = miningBeamOverlay.timeS || 0;
        for (let k = 0; k < 6; k += 1) {
          const u = ((now * 1.45) + k / 6) % 1.0;
          const sx = p1.x + (p0.x - p1.x) * u;
          const sy = p1.y + (p0.y - p1.y) * u;
          ctx.fillStyle = k % 2 === 0
            ? `rgba(${sr8}, ${sg8}, ${sb8}, 0.95)`
            : `rgba(${r8}, ${g8}, ${b8}, 0.95)`;
          ctx.beginPath();
          ctx.arc(sx, sy, 2.4 + (k % 2), 0, Math.PI * 2);
          ctx.fill();
        }

        // Bow emitter flare & planet surface extraction flare
        const drawFlare = (fx, fy, fr) => {
          const g = ctx.createRadialGradient(fx, fy, 0, fx, fy, fr);
          g.addColorStop(0, 'rgba(255, 255, 248, 0.95)');
          g.addColorStop(0.35, `rgba(${r8}, ${g8}, ${b8}, 0.76)`);
          g.addColorStop(1, `rgba(${r8}, ${g8}, ${b8}, 0)`);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(fx, fy, fr, 0, Math.PI * 2);
          ctx.fill();
        };
        drawFlare(p0.x, p0.y, 13 * tPulse);
        drawFlare(p1.x, p1.y, 24 * tPulse);
        ctx.restore();
      }
    }

    // 4b. Additive Lorentz / Nuclear-Electric thruster exhaust plume & Mach shock diamonds
    if (thrusterPlumeOverlay && thrusterPlumeOverlay.nozzleChart && thrusterPlumeOverlay.tipChart) {
      const p0 = toScreen(vp, thrusterPlumeOverlay.nozzleChart, widthCss, heightCss);
      const p1 = toScreen(vp, thrusterPlumeOverlay.tipChart, widthCss, heightCss);
      if (p0 && p1) {
        const dx = p1.x - p0.x;
        const dy = p1.y - p0.y;
        const lenPx = Math.hypot(dx, dy);
        if (lenPx >= 3) {
          const nx = -dy / lenPx;
          const ny = dx / lenPx;
          const rgb = Array.isArray(thrusterPlumeOverlay.colorRgb) ? thrusterPlumeOverlay.colorRgb : [0.36, 0.74, 1.0];
          const r8 = Math.round(Math.max(0, Math.min(1, Number(rgb[0]) || 0)) * 255);
          const g8 = Math.round(Math.max(0, Math.min(1, Number(rgb[1]) || 0)) * 255);
          const b8 = Math.round(Math.max(0, Math.min(1, Number(rgb[2]) || 0)) * 255);
          const intensity = Math.max(0.2, Math.min(1, Number(thrusterPlumeOverlay.intensity) || 0.6));
          const tPulse = 0.85 + 0.15 * Math.sin((thrusterPlumeOverlay.timeS || 0) * 26.0);
          const baseHalfW = Math.max(4, Math.min(18, lenPx * 0.24));

          ctx.save();
          ctx.globalCompositeOperation = 'lighter';

          // Outer tapered plasma cone
          const coneGrad = ctx.createLinearGradient(p0.x, p0.y, p1.x, p1.y);
          coneGrad.addColorStop(0, `rgba(${r8}, ${g8}, ${b8}, ${0.72 * intensity * tPulse})`);
          coneGrad.addColorStop(0.55, `rgba(${r8}, ${g8}, ${b8}, ${0.30 * intensity})`);
          coneGrad.addColorStop(1, `rgba(${r8}, ${g8}, ${b8}, 0)`);
          ctx.fillStyle = coneGrad;
          ctx.beginPath();
          ctx.moveTo(p0.x + nx * baseHalfW, p0.y + ny * baseHalfW);
          ctx.lineTo(p1.x, p1.y);
          ctx.lineTo(p0.x - nx * baseHalfW, p0.y - ny * baseHalfW);
          ctx.closePath();
          ctx.fill();

          // Inner hot white-tinted core cone
          const coreHalfW = baseHalfW * 0.45;
          const coreGrad = ctx.createLinearGradient(p0.x, p0.y, p0.x + dx * 0.72, p0.y + dy * 0.72);
          coreGrad.addColorStop(0, `rgba(255, 255, 255, ${0.92 * intensity * tPulse})`);
          coreGrad.addColorStop(0.5, `rgba(${r8}, ${g8}, ${b8}, ${0.55 * intensity})`);
          coreGrad.addColorStop(1, `rgba(${r8}, ${g8}, ${b8}, 0)`);
          ctx.fillStyle = coreGrad;
          ctx.beginPath();
          ctx.moveTo(p0.x + nx * coreHalfW, p0.y + ny * coreHalfW);
          ctx.lineTo(p0.x + dx * 0.72, p0.y + dy * 0.72);
          ctx.lineTo(p0.x - nx * coreHalfW, p0.y - ny * coreHalfW);
          ctx.closePath();
          ctx.fill();

          // 3 pulsing Mach shock diamonds along exhaust axis
          for (const u of [0.22, 0.48, 0.74]) {
            const sx = p0.x + dx * u;
            const sy = p0.y + dy * u;
            const dw = baseHalfW * (0.48 - u * 0.34) * tPulse;
            const dl = Math.max(3, lenPx * 0.08 * (1 - u * 0.4));
            const ux = dx / lenPx;
            const uy = dy / lenPx;
            ctx.fillStyle = `rgba(240, 252, 255, ${(0.75 - u * 0.52) * intensity})`;
            ctx.beginPath();
            ctx.moveTo(sx + ux * dl, sy + uy * dl);
            ctx.lineTo(sx + nx * dw, sy + ny * dw);
            ctx.lineTo(sx - ux * dl, sy - uy * dl);
            ctx.lineTo(sx - nx * dw, sy - ny * dw);
            ctx.closePath();
            ctx.fill();
          }

          // Bright nozzle exit glow flare
          const nfR = Math.max(9, baseHalfW * 1.45) * tPulse;
          const nGrad = ctx.createRadialGradient(p0.x, p0.y, 0, p0.x, p0.y, nfR);
          nGrad.addColorStop(0, 'rgba(255, 255, 255, 0.96)');
          nGrad.addColorStop(0.4, `rgba(${r8}, ${g8}, ${b8}, ${0.75 * intensity})`);
          nGrad.addColorStop(1, `rgba(${r8}, ${g8}, ${b8}, 0)`);
          ctx.fillStyle = nGrad;
          ctx.beginPath();
          ctx.arc(p0.x, p0.y, nfR, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    }

    // 5. Sleek circular Surface Radar compass (bottom-right open viewport margin on PLANET_SURFACE)
    if (hasRadar) {
      const rangeM = 120;
      const cx = radarCx;
      const cy = radarCy;
      const r = radarR;
      const [px0, pz0] = surfaceRadar.probeXZ;
      const yaw = Number(surfaceRadar.yawRad) || 0;
      const cY = Math.cos(yaw);
      const sY = Math.sin(yaw);

      const toRadar = (wx, wz) => {
        const dx = wx - px0;
        const dz = wz - pz0;
        const sRight = dx * cY - dz * sY;
        const sFwd = -dx * sY - dz * cY;
        const frac = Math.hypot(sRight, sFwd) / rangeM;
        const scale = frac > 0.94 ? (0.94 / frac) : 1.0;
        return [cx + (sRight / rangeM) * r * scale, cy - (sFwd / rangeM) * r * scale];
      };

      ctx.save();
      ctx.fillStyle = 'rgba(5, 12, 26, 0.90)';
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(110, 178, 255, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Inner 60 m range ring & crosshairs
      ctx.strokeStyle = 'rgba(110, 178, 255, 0.18)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.5, 0, Math.PI * 2);
      ctx.moveTo(cx - r, cy);
      ctx.lineTo(cx + r, cy);
      ctx.moveTo(cx, cy - r);
      ctx.lineTo(cx, cy + r);
      ctx.stroke();

      // True north tick
      const [nx, ny] = toRadar(px0, pz0 - rangeM * 0.80);
      ctx.font = '700 10px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(180, 224, 255, 0.85)';
      ctx.fillText('N', nx, ny);

      // Mineral outcrops (colored diamonds)
      for (const oc of (surfaceRadar.outcrops || [])) {
        const [ox, oy] = toRadar(oc.x, oc.z);
        const rgb = Array.isArray(oc.color) ? oc.color : [0.35, 0.9, 1.0];
        ctx.fillStyle = `rgb(${Math.round(rgb[0] * 255)},${Math.round(rgb[1] * 255)},${Math.round(rgb[2] * 255)})`;
        ctx.beginPath();
        ctx.moveTo(ox, oy - 3.5);
        ctx.lineTo(ox + 3.5, oy);
        ctx.lineTo(ox, oy + 3.5);
        ctx.lineTo(ox - 3.5, oy);
        ctx.closePath();
        ctx.fill();
      }

      // Local (amber triangle) & remote peer (emerald square) surface beacons
      for (const bc of (surfaceRadar.beacons || [])) {
        const bx = Array.isArray(bc.posXZ) ? bc.posXZ[0] : (bc.x ?? 0);
        const bz = Array.isArray(bc.posXZ) ? bc.posXZ[1] : (bc.z ?? 0);
        const [rxPt, ryPt] = toRadar(bx, bz);
        if (bc.remote) {
          ctx.fillStyle = '#4ade80';
          ctx.fillRect(rxPt - 3, ryPt - 3, 6, 6);
        } else {
          ctx.fillStyle = '#fbbf24';
          ctx.beginPath();
          ctx.moveTo(rxPt, ryPt - 4);
          ctx.lineTo(rxPt + 3.5, ryPt + 3);
          ctx.lineTo(rxPt - 3.5, ryPt + 3);
          ctx.closePath();
          ctx.fill();
        }
      }

      // Custom click-to-navigate terrain waypoint (pulsing cyan circle)
      if (surfaceRadar.waypoint && Number.isFinite(surfaceRadar.waypoint.x)) {
        const [wx, wy] = toRadar(surfaceRadar.waypoint.x, surfaceRadar.waypoint.z);
        ctx.strokeStyle = '#38e0ff';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(wx, wy, 4.2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = 'rgba(56, 224, 255, 0.35)';
        ctx.fill();
      }

      // Probe chevron at center pointing camera-forward
      ctx.fillStyle = '#e8f7ff';
      ctx.strokeStyle = '#38e0ff';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx, cy - 5);
      ctx.lineTo(cx + 3.5, cy + 4);
      ctx.lineTo(cx - 3.5, cy + 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      const hasAtmoWind = Boolean(surfaceWind && (Number(surfaceWind.speedMS) || 0) > 0.5 && (Number(surfaceWind.rhoKgM3) || 0) > 0.005);
      if (hasAtmoWind) {
        const wx = Math.cos(yaw);
        const wy = Math.sin(yaw);
        const rx = cx + wx * (r + 3);
        const ry = cy + wy * (r + 3);
        ctx.save();
        ctx.translate(rx, ry);
        ctx.rotate(Math.atan2(wy, wx));
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.moveTo(6, 0);
        ctx.lineTo(-4, -3.5);
        ctx.lineTo(-2, 0);
        ctx.lineTo(-4, 3.5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      const footerText = hasAtmoWind ? `120m · ${Math.round(surfaceWind.speedMS)}m/s` : '120m';
      ctx.font = '600 10px "JetBrains Mono", ui-monospace, monospace';
      const fw = Math.ceil(ctx.measureText(footerText).width) + 10;
      const fh = 13;
      const fyCenter = cy + r + 10;
      const fx = cx - fw * 0.5;
      const fy = fyCenter - fh * 0.5;
      ctx.fillStyle = 'rgba(6, 12, 24, 0.80)';
      ctx.fillRect(fx, fy, fw, fh);
      ctx.strokeStyle = hasAtmoWind ? 'rgba(251, 191, 36, 0.48)' : 'rgba(110, 178, 255, 0.36)';
      ctx.lineWidth = 1;
      ctx.strokeRect(fx, fy, fw, fh);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = hasAtmoWind ? '#fde68a' : '#dbeeff';
      ctx.fillText(footerText, cx, fyCenter + 0.5);
      ctx.restore();
    }

    // 5b. Subtle atmospheric wind & dust drift wisps scaled by real surface density & wind speed
    if (surfaceWind && (Number(surfaceWind.speedMS) || 0) > 0.5 && (Number(surfaceWind.rhoKgM3) || 0) > 0.005) {
      const spd = Math.min(30, Number(surfaceWind.speedMS) || 0);
      const rho = Math.max(0.005, Number(surfaceWind.rhoKgM3) || 0.01);
      const t = Number(surfaceWind.timeS) || 0;
      const yawMod = Math.cos(Number(surfaceWind.yawRad) || 0);
      const dirSign = yawMod >= 0 ? 1 : -1;
      const baseAlpha = Math.max(0.07, Math.min(0.20, 0.06 + Math.log10(1 + rho) * 0.09));
      const rgb = Array.isArray(surfaceWind.colorRgb) ? surfaceWind.colorRgb : [0.95, 0.85, 0.72];
      const r8 = Math.round(Math.min(255, (rgb[0] * 0.55 + 0.45) * 255));
      const g8 = Math.round(Math.min(255, (rgb[1] * 0.55 + 0.45) * 255));
      const b8 = Math.round(Math.min(255, (rgb[2] * 0.55 + 0.45) * 255));
      ctx.save();
      ctx.strokeStyle = `rgba(${r8},${g8},${b8},${baseAlpha.toFixed(3)})`;
      ctx.lineWidth = 1.25;
      ctx.lineCap = 'round';
      for (let i = 0; i < 18; i += 1) {
        const seedA = (i * 0.6180339) % 1;
        const seedB = (i * 0.381966 + 0.17) % 1;
        const lenPx = 22 + seedB * 36 + spd * 1.1;
        const driftPx = t * spd * (7.5 + seedA * 4.5) * (0.45 + 0.55 * Math.abs(yawMod));
        const rawX = (seedA * (widthCss + 120) + dirSign * driftPx) % (widthCss + 120);
        const x0 = rawX < 0 ? rawX + widthCss + 120 : rawX;
        const sx = x0 - 60;
        const sy = 64 + seedB * Math.max(120, heightCss - 150) + Math.sin(t * 0.8 + i) * 6;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + dirSign * lenPx, sy + lenPx * 0.08);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 6. Continuous atmospheric entry plasma / vacuum retro-burn transition veil
    if (entryVeil && (entryVeil.alpha || 0) > 0.01) {
      const a = Math.max(0, Math.min(0.85, Number(entryVeil.alpha) || 0));
      const rgb = Array.isArray(entryVeil.colorRgb) ? entryVeil.colorRgb : [0.24, 0.86, 1.0];
      const r8 = Math.round(rgb[0] * 255);
      const g8 = Math.round(rgb[1] * 255);
      const b8 = Math.round(rgb[2] * 255);
      const maxR = Math.hypot(widthCss, heightCss) * 0.58;
      ctx.save();
      const grad = ctx.createRadialGradient(
        widthCss * 0.5,
        heightCss * 0.5,
        maxR * 0.24,
        widthCss * 0.5,
        heightCss * 0.5,
        maxR
      );
      grad.addColorStop(0, `rgba(${r8},${g8},${b8},0)`);
      grad.addColorStop(0.68, `rgba(${r8},${g8},${b8},${(a * 0.35).toFixed(3)})`);
      grad.addColorStop(1, `rgba(${r8},${g8},${b8},${(a * 0.92).toFixed(3)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, widthCss, heightCss);

      if (entryBannerBox) {
        ctx.font = '700 12px "JetBrains Mono", ui-monospace, monospace';
        ctx.textAlign = 'center';
        const pillText = String(entryVeil.label);
        const { x: px, y: py, w: pw, h: ph } = entryBannerBox;
        ctx.fillStyle = `rgba(6, 12, 24, ${(0.78 * Math.min(1, a * 2.1)).toFixed(3)})`;
        ctx.fillRect(px, py, pw, ph);
        ctx.strokeStyle = `rgba(${r8},${g8},${b8},${Math.min(1, a * 2.2).toFixed(3)})`;
        ctx.lineWidth = 1.2;
        ctx.strokeRect(px, py, pw, ph);
        ctx.fillStyle = `rgba(240, 249, 255, ${Math.min(1, a * 2.4).toFixed(3)})`;
        ctx.fillText(pillText, px + pw * 0.5, py + ph * 0.5, pw - 12);
      }
      ctx.restore();
    }
  }

  return Object.freeze({
    render,
    dispose: () => observer?.disconnect(),
    clear: () => {
      if (ctx && canvasEl) ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
    }
  });
}
