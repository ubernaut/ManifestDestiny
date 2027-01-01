// Crisp 2D hydrostatic planetary interior cross-section cutaway canvas (`256×84`).
// Draws physically scaled core, silicate/ice mantle, crust/ocean, gas envelope,
// and dipolar magnetic field arcs whenever `interior.dynamoActive` is true.

export function formatCentralPressureGpa(pGpa) {
  const p = Math.max(0, Number(pGpa) || 0);
  if (p < 0.001) return `${Math.max(1, Math.round(p * 1e6))} kPa`;
  if (p < 0.1) return `${(p * 1000).toFixed(1)} MPa`;
  return `${p.toFixed(1)} GPa`;
}

export function formatInteriorLegendRows(interior, isGas = false) {
  const layers = interior?.layers || {};
  const coreFrac = Math.max(0, Number(layers.coreFrac) || 0);
  const mantleFrac = Math.max(0, Number(layers.mantleFrac) || 0);
  const crustFrac = Math.max(0, Number(layers.crustOceanFrac) || 0);
  const envFrac = Math.max(0, Number(layers.envelopeFrac) || 0);
  const g = Math.max(0, Number(interior?.surfaceGravityMS2) || 0);
  const gStr = g < 1 ? g.toFixed(2) : g.toFixed(1);
  const pStr = formatCentralPressureGpa(interior?.centralPressureGpa);
  const rhoStr = ((Number(interior?.meanDensityKgM3) || 0) / 1000).toFixed(2);
  return [
    { color: '#ffb74d', text: `Core    ${Math.round(coreFrac * 100)}% (Fe/Ni)` },
    { color: isGas ? '#7b9ec9' : '#c05a2d', text: `Mantle  ${Math.round(mantleFrac * 100)}%` },
    { color: isGas ? '#8eb8e8' : '#5aa6e8', text: `Shell   ${Math.round(crustFrac * 100)}% · Env ${Math.round(envFrac * 100)}%` },
    { color: interior?.dynamoActive ? '#4ec8ff' : '#93a7c8', text: `P_c ${pStr} · ${interior?.dynamoActive ? 'Dynamo ON' : 'Weak'}` },
    { color: '#dbeeff', text: `g=${gStr} m/s² · ρ=${rhoStr} g/cm³` }
  ];
}

export function drawInteriorCrossSection(canvas, interior, bodySpec = {}) {
  if (!canvas || !interior) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const scale = canvas.width / 256;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  const w = 256;
  const h = canvas.height / scale;
  ctx.clearRect(0, 0, w, h);

  // Subtle dark instrument backdrop
  ctx.fillStyle = 'rgba(6, 11, 22, 0.92)';
  ctx.fillRect(0, 0, w, h);

  const cx = 44;
  const cy = 40;
  const outerR = 30;
  const layers = interior.layers || {};
  const coreFrac = Math.max(0, Number(layers.coreFrac) || 0);
  const mantleFrac = Math.max(0, Number(layers.mantleFrac) || 0);
  const crustFrac = Math.max(0, Number(layers.crustOceanFrac) || 0);
  const envFrac = Math.max(0, Number(layers.envelopeFrac) || 0);

  // Optional dipolar magnetic field arcs behind globe
  if (interior.dynamoActive) {
    ctx.save();
    ctx.strokeStyle = 'rgba(78, 200, 255, 0.36)';
    ctx.lineWidth = 1.0;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(cx + s * 16, cy, 17, 29, 0, -Math.PI * 0.45, Math.PI * 0.45, s < 0);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Outer shell / gas envelope
  const cls = String(bodySpec?.planetClass || '').toLowerCase();
  const isGas = cls.includes('gas-giant') || cls.includes('jupiter') || cls.includes('ice-giant') || envFrac > 0.25;
  const baseC0 = Array.isArray(bodySpec?.color0) ? bodySpec.color0 : [0.46, 0.64, 0.88];
  const outerRgb = `rgb(${Math.round(baseC0[0] * 255)},${Math.round(baseC0[1] * 255)},${Math.round(baseC0[2] * 255)})`;

  // Full sphere (left hemisphere exterior + right cutaway)
  ctx.fillStyle = isGas ? outerRgb : '#3a5d8c';
  ctx.beginPath();
  ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
  ctx.fill();

  // Compute physical concentric radii
  const rCore = Math.max(3, Math.min(outerR - 6, outerR * (Number(interior.coreRadiusRatio) || 0.45)));
  const solidSum = Math.max(0.01, coreFrac + mantleFrac + crustFrac);
  const rSolid = isGas
    ? Math.max(rCore + 4, outerR * Math.min(0.86, 0.48 + solidSum * 0.38))
    : outerR * (1.0 - Math.min(0.14, crustFrac * 0.22));
  const rMantle = Math.max(rCore + 2.5, rSolid - (isGas ? 2.5 : Math.max(2.5, outerR * 0.08)));

  // Cutaway wedge (lower-right 140 degrees)
  const startA = -Math.PI * 0.28;
  const endA = Math.PI * 0.56;

  // Mantle layer
  ctx.fillStyle = isGas ? '#7b9ec9' : '#c05a2d';
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.arc(cx, cy, rMantle, startA, endA);
  ctx.closePath();
  ctx.fill();

  // Crust / H2O ice ocean shell
  ctx.fillStyle = isGas ? outerRgb : '#5aa6e8';
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.arc(cx, cy, outerR, startA, endA);
  ctx.arc(cx, cy, rSolid, endA, startA, true);
  ctx.closePath();
  ctx.fill();

  // Metallic Fe/Ni core (warm glowing inner sphere)
  const coreGrad = ctx.createRadialGradient(cx, cy, 1, cx, cy, rCore);
  coreGrad.addColorStop(0, '#fff5cc');
  coreGrad.addColorStop(0.55, '#ffb74d');
  coreGrad.addColorStop(1, '#c96f18');
  ctx.fillStyle = coreGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, rCore, 0, Math.PI * 2);
  ctx.fill();

  // Rim highlight
  ctx.strokeStyle = 'rgba(180, 222, 255, 0.45)';
  ctx.lineWidth = 1.0;
  ctx.beginPath();
  ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
  ctx.stroke();

  // Compact radial legend on the right side
  const lx = 90;
  ctx.font = '600 9.5px "JetBrains Mono", ui-monospace, monospace';
  ctx.textBaseline = 'middle';

  const rows = formatInteriorLegendRows(interior, isGas);

  rows.forEach((r, idx) => {
    const ry = 11 + idx * 14;
    ctx.fillStyle = r.color;
    ctx.fillRect(lx, ry - 3, 6, 6);
    ctx.fillStyle = '#d8e9ff';
    ctx.fillText(r.text, lx + 11, ry);
  });

  // Hydrostatic Radial Pressure P(r) & Temperature T(r) profile strip across bottom
  const prof = Array.isArray(interior.radialProfile) ? interior.radialProfile : [];
  if (h >= 110 && prof.length >= 2) {
    const x0 = 10;
    const x1 = w - 10;
    const yLabel = 85;
    const yTop = 92;
    const yBot = h - 5;
    const pw = x1 - x0;
    const ph = yBot - yTop;

    const maxT = Math.max(300, Number(interior.coreTempK) || prof[0].tK || 1000);
    const minT = Math.max(0, prof[prof.length - 1].tK || 0);
    const spanT = Math.max(1, maxT - minT);

    // Header row strictly above curve region (zero text-curve overlap!)
    ctx.strokeStyle = 'rgba(130, 178, 255, 0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x0, 77);
    ctx.lineTo(x1, 77);
    ctx.moveTo(x0, yBot);
    ctx.lineTo(x1, yBot);
    ctx.stroke();

    ctx.font = '600 8px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillStyle = '#ffb74d';
    ctx.fillText('P(r) core→surf', x0 + 1, yLabel);
    ctx.fillStyle = '#4ec8ff';
    ctx.fillText(`T_c=${Math.round(maxT)} K`, x0 + 88, yLabel);
    ctx.fillStyle = '#93a7c8';
    ctx.fillText('r=0 → R', x1 - 38, yLabel);

    // P(r) amber curve
    ctx.strokeStyle = '#ffb74d';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    prof.forEach((s, idx) => {
      const px = x0 + s.rNorm * pw;
      const py = yBot - Math.max(0, Math.min(1, s.pNorm)) * (ph - 1);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();

    // T(r) cyan curve
    ctx.strokeStyle = '#4ec8ff';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    prof.forEach((s, idx) => {
      const tNorm = Math.max(0, Math.min(1, (s.tK - minT) / spanT));
      const px = x0 + s.rNorm * pw;
      const py = yBot - tNorm * (ph - 1);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
  }
}
