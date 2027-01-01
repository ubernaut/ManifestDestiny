// Pure 2D scientific orbital spectrograph visualizer (380-1200 nm) powered directly
// by ULG2's `orbitalRemoteSensing.js` output (`spectralFeaturesNm`, `biosignatureLevel`).

function wavelengthToRgb(nm) {
  let r = 0; let g = 0; let b = 0;
  if (nm < 440) { r = -(nm - 440) / 60; g = 0; b = 1; }
  else if (nm < 490) { r = 0; g = (nm - 440) / 50; b = 1; }
  else if (nm < 510) { r = 0; g = 1; b = -(nm - 510) / 20; }
  else if (nm < 580) { r = (nm - 510) / 70; g = 1; b = 0; }
  else if (nm < 645) { r = 1; g = -(nm - 645) / 65; b = 0; }
  else if (nm <= 740) { r = 1; g = 0; b = 0; }
  else {
    // Near-IR rendered as subtle crimson-violet false color
    const t = Math.min(1, (nm - 740) / 460);
    r = 0.58 * (1 - t * 0.55);
    g = 0.14 * t;
    b = 0.36 + 0.34 * t;
  }
  return `rgb(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)})`;
}

export function drawOrbitalSpectrograph(canvas, spectroscopy, bodySpec = null) {
  if (!canvas || typeof canvas.getContext !== 'function') return false;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;

  const w = canvas.width || 240;
  const h = canvas.height || 78;
  ctx.clearRect(0, 0, w, h);

  // Dark instrument backing
  ctx.fillStyle = '#070c18';
  ctx.fillRect(0, 0, w, h);

  const nmMin = 380;
  const nmMax = 1200;
  const padL = 8;
  const padR = 8;
  const padT = 14;
  const barH = 8;
  const plotW = w - padL - padR;
  const plotY0 = padT + 4;
  const plotH = h - plotY0 - barH - 8;

  // Rainbow + NIR spectrum reference ribbon
  const barY = h - barH - 2;
  for (let x = 0; x < plotW; x += 2) {
    const nm = nmMin + (x / plotW) * (nmMax - nmMin);
    ctx.fillStyle = wavelengthToRgb(nm);
    ctx.fillRect(padL + x, barY, 2, barH);
  }

  // Subtle grid lines
  ctx.strokeStyle = 'rgba(130, 178, 255, 0.16)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const frac of [0.25, 0.5, 0.75]) {
    const y = plotY0 + plotH * frac;
    ctx.moveTo(padL, y);
    ctx.lineTo(padL + plotW, y);
  }
  ctx.stroke();

  const features = Array.isArray(spectroscopy?.spectralFeaturesNm) ? spectroscopy.spectralFeaturesNm : [];
  const tempK = Number(bodySpec?.tempK) || 280;
  const isBioStrong = spectroscopy?.biosignatureLevel === 'strong';

  // Build continuum + Gaussian absorption dips at each spectral feature
  ctx.beginPath();
  for (let i = 0; i <= 120; i += 1) {
    const f = i / 120;
    const nm = nmMin + f * (nmMax - nmMin);
    // Gentle Rayleigh blue tilt + NIR red edge bump if strong biosphere
    let flux = 0.78 - 0.18 * Math.sin(f * Math.PI * 0.9) + 0.08 * Math.cos(f * 5.0 + tempK * 0.01);
    if (isBioStrong && nm > 700) {
      flux += 0.18 * Math.min(1, (nm - 700) / 120) * Math.exp(-Math.max(0, nm - 980) / 260);
    }
    for (const feat of features) {
      const center = Number(feat.nm) || 600;
      const sigma = feat.isBio ? 18 : 24;
      const depth = feat.isBio ? 0.52 : 0.34;
      flux -= depth * Math.exp(-Math.pow((nm - center) / sigma, 2));
    }
    flux = Math.max(0.06, Math.min(0.96, flux));
    const px = padL + f * plotW;
    const py = plotY0 + (1 - flux) * plotH;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.strokeStyle = isBioStrong ? '#4ade80' : '#4ec8ff';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Feature markers & labels
  ctx.font = '600 8.5px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'center';
  let lastLabelX = -100;
  for (const feat of features) {
    const nm = Number(feat.nm) || 600;
    if (nm < nmMin || nm > nmMax) continue;
    const px = padL + ((nm - nmMin) / (nmMax - nmMin)) * plotW;
    ctx.strokeStyle = feat.isBio ? 'rgba(74, 222, 128, 0.75)' : 'rgba(255, 182, 92, 0.68)';
    ctx.beginPath();
    ctx.moveTo(px, plotY0);
    ctx.lineTo(px, barY);
    ctx.stroke();
    if (Math.abs(px - lastLabelX) > 28) {
      ctx.fillStyle = feat.isBio ? '#9ef7be' : '#ffd59a';
      ctx.fillText(feat.label || `${nm}`, Math.max(padL + 14, Math.min(w - padR - 14, px)), 10);
      lastLabelX = px;
    }
  }
  return true;
}
