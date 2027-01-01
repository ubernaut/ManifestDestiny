// Pure 2D scientific orbital spectrograph visualizer (380-1200 nm) powered directly
// by ULG2's `orbitalRemoteSensing.js` output (`spectralFeaturesNm`, `biosignatureLevel`)
// and exact Planck blackbody / Wien displacement radiation laws.
const WIEN_B_NM_K = 2_897_771.955;
const PLANCK_HC_OVER_KB_NM_K = 14_387_768.77;

export function computeWienPeakNm(tempK) {
  return WIEN_B_NM_K / Math.max(20, Number(tempK) || 280);
}

export function evaluatePlanckSpectralRadiance(nm, tempK) {
  const lamNm = Math.max(10, Number(nm) || 550);
  const tK = Math.max(20, Number(tempK) || 280);
  const x = PLANCK_HC_OVER_KB_NM_K / (lamNm * tK);
  if (x > 700) return 0;
  const lamM = lamNm * 1e-9;
  const denom = Math.expm1(x);
  if (!(denom > 0) || !Number.isFinite(denom)) return 0;
  return Math.pow(lamM, -5) / denom;
}

export function computeNormalizedPlanckCurve(tempK, nmMin = 380, nmMax = 1200, steps = 120) {
  const count = Math.max(2, Math.round(Number(steps) || 120));
  const raw = new Array(count + 1);
  let maxVal = 0;
  for (let i = 0; i <= count; i += 1) {
    const nm = nmMin + (i / count) * (nmMax - nmMin);
    const val = evaluatePlanckSpectralRadiance(nm, tempK);
    raw[i] = val;
    if (val > maxVal) maxVal = val;
  }
  const values = maxVal > 0 ? raw.map((v) => v / maxVal) : raw.map(() => 0);
  return { peakNm: computeWienPeakNm(tempK), values };
}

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

  const scale = canvas.width / 256;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  const w = 256;
  const h = canvas.height / scale;
  ctx.clearRect(0, 0, w, h);

  // Dark instrument backing
  ctx.fillStyle = '#070c18';
  ctx.fillRect(0, 0, w, h);

  const nmMin = 380;
  const nmMax = 1200;
  const padL = 8;
  const padR = 8;
  const padT = 22;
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
  const tempK = Number(bodySpec?.tempK ?? bodySpec?.effectiveTempK) || 280;
  const isStar = Boolean(bodySpec?.isStar);
  const isBioStrong = spectroscopy?.biosignatureLevel === 'strong';

  // Subtle VIS | NIR boundary tick at 700 nm
  const x700 = padL + ((700 - nmMin) / (nmMax - nmMin)) * plotW;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.beginPath();
  ctx.moveTo(x700, plotY0);
  ctx.lineTo(x700, barY);
  ctx.stroke();

  // Build continuum + Gaussian absorption dips at each spectral feature
  const planck = (isStar || tempK >= 950) ? computeNormalizedPlanckCurve(tempK, nmMin, nmMax, 120) : null;
  const curvePts = [];
  for (let i = 0; i <= 120; i += 1) {
    const f = i / 120;
    const nm = nmMin + f * (nmMax - nmMin);
    let flux;
    if (isStar && planck) {
      flux = 0.12 + 0.80 * planck.values[i];
    } else {
      // Gentle Rayleigh blue tilt + NIR red edge bump if strong biosphere
      flux = 0.78 - 0.18 * Math.sin(f * Math.PI * 0.9) + 0.08 * Math.cos(f * 5.0 + tempK * 0.01);
      if (isBioStrong && nm > 700) {
        flux += 0.18 * Math.min(1, (nm - 700) / 120) * Math.exp(-Math.max(0, nm - 980) / 260);
      }
    }
    for (const feat of features) {
      const center = Number(feat.nm) || 600;
      const sigma = feat.isBio ? 18 : 24;
      const depth = feat.isBio ? 0.52 : 0.34;
      flux -= depth * Math.exp(-Math.pow((nm - center) / sigma, 2));
    }
    flux = Math.max(0.06, Math.min(0.96, flux));
    curvePts.push([padL + f * plotW, plotY0 + (1 - flux) * plotH]);
  }
  const baseLineY = plotY0 + plotH;
  ctx.beginPath();
  ctx.moveTo(curvePts[0][0], baseLineY);
  for (const [px, py] of curvePts) ctx.lineTo(px, py);
  ctx.lineTo(curvePts[curvePts.length - 1][0], baseLineY);
  ctx.closePath();
  ctx.fillStyle = isStar
    ? 'rgba(255, 209, 102, 0.14)'
    : (isBioStrong ? 'rgba(74, 222, 128, 0.14)' : 'rgba(78, 200, 255, 0.13)');
  ctx.fill();

  ctx.beginPath();
  curvePts.forEach(([px, py], i) => {
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.strokeStyle = isStar ? '#ffd166' : (isBioStrong ? '#4ade80' : '#4ec8ff');
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Golden Wien displacement peak (λ_max) marker on stellar Planck curves
  if (isStar && planck && planck.peakNm >= nmMin && planck.peakNm <= nmMax) {
    const fPeak = (planck.peakNm - nmMin) / (nmMax - nmMin);
    const peakX = padL + fPeak * plotW;
    const peakY = plotY0 + (1 - Math.max(0.06, Math.min(0.96, 0.92))) * plotH;
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 209, 102, 0.58)';
    ctx.lineWidth = 1.0;
    ctx.setLineDash([2, 2]);
    ctx.beginPath();
    ctx.moveTo(peakX, peakY);
    ctx.lineTo(peakX, barY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#ffd166';
    ctx.strokeStyle = '#070c18';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(peakX, peakY - 3.5);
    ctx.lineTo(peakX + 3.5, peakY);
    ctx.lineTo(peakX, peakY + 3.5);
    ctx.lineTo(peakX - 3.5, peakY);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Dashed NIR thermal blackbody emission overlay for hot magma/lava worlds (>= 950 K)
  if (!isStar && tempK >= 950 && planck) {
    const thScale = Math.max(0.25, Math.min(0.85, (tempK - 850) / 1400));
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 118, 56, 0.85)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([3, 2]);
    ctx.beginPath();
    for (let i = 0; i <= 120; i += 1) {
      const f = i / 120;
      const px = padL + f * plotW;
      const py = plotY0 + (1 - Math.max(0.02, planck.values[i] * thScale)) * plotH;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // Feature markers & staggered 2-row labels to prevent text collisions
  ctx.font = '600 8px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'center';
  const rowLastX = [-100, -100];
  let rowPref = 0;
  const sortedFeats = [...features].sort((a, b) => (Number(a.nm) || 600) - (Number(b.nm) || 600));
  for (const feat of sortedFeats) {
    const nm = Number(feat.nm) || 600;
    if (nm < nmMin || nm > nmMax) continue;
    const px = padL + ((nm - nmMin) / (nmMax - nmMin)) * plotW;
    ctx.strokeStyle = feat.isBio ? 'rgba(74, 222, 128, 0.75)' : 'rgba(255, 182, 92, 0.68)';
    ctx.beginPath();
    ctx.moveTo(px, plotY0);
    ctx.lineTo(px, barY);
    ctx.stroke();

    const text = feat.label || `${nm}`;
    const minGap = Math.max(46, text.length * 5.2 + 8);
    let chosenRow = -1;
    for (let k = 0; k < 2; k += 1) {
      const rIdx = (rowPref + k) % 2;
      if (px - rowLastX[rIdx] >= minGap) {
        chosenRow = rIdx;
        break;
      }
    }
    if (chosenRow >= 0) {
      ctx.fillStyle = feat.isBio ? '#9ef7be' : '#ffd59a';
      const labelX = Math.max(padL + 18, Math.min(w - padR - 18, px));
      ctx.fillText(text, labelX, chosenRow === 0 ? 9 : 19);
      rowLastX[chosenRow] = labelX;
      rowPref = (chosenRow + 1) % 2;
    }
  }

  // Crisp wavelength axis markers over the spectrum ribbon
  ctx.font = '600 7px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const nm of [400, 700, 1000]) {
    const ax = padL + ((nm - nmMin) / (nmMax - nmMin)) * plotW;
    const lbl = `${nm}`;
    const pillW = 22;
    const pillH = barH;
    ctx.fillStyle = 'rgba(6, 11, 22, 0.72)';
    ctx.fillRect(ax - pillW * 0.5, barY, pillW, pillH);
    ctx.fillStyle = 'rgba(226, 238, 255, 0.92)';
    ctx.fillText(lbl, ax, barY + pillH * 0.5 + 0.5);
  }
  return true;
}
