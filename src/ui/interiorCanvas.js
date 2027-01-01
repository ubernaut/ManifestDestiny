// Crisp 2D hydrostatic planetary interior cross-section cutaway canvas (`256×84`).
// Draws physically scaled core, silicate/ice mantle, crust/ocean, gas envelope,
// and dipolar magnetic field arcs whenever `interior.dynamoActive` is true.

export function drawInteriorCrossSection(canvas, interior, bodySpec = {}) {
  if (!canvas || !interior) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  // Subtle dark instrument backdrop
  ctx.fillStyle = 'rgba(6, 11, 22, 0.92)';
  ctx.fillRect(0, 0, w, h);

  const cx = 44;
  const cy = h * 0.5;
  const outerR = 31;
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

  const rows = [
    { color: '#ffb74d', text: `Core    ${Math.round(coreFrac * 100)}% (Fe/Ni)` },
    { color: isGas ? '#7b9ec9' : '#c05a2d', text: `Mantle  ${Math.round(mantleFrac * 100)}%` },
    { color: isGas ? '#8eb8e8' : '#5aa6e8', text: `Shell   ${Math.round(crustFrac * 100)}% · Env ${Math.round(envFrac * 100)}%` },
    { color: interior.dynamoActive ? '#4ec8ff' : '#93a7c8', text: `P_c ${interior.centralPressureGpa.toFixed(1)} GPa · ${interior.dynamoActive ? 'Dynamo ON' : 'Weak'}` },
    { color: '#dbeeff', text: `g=${interior.surfaceGravityMS2.toFixed(1)} m/s² · ρ=${(interior.meanDensityKgM3 / 1000).toFixed(2)} g/cm³` }
  ];

  rows.forEach((r, idx) => {
    const ry = 13 + idx * 14.5;
    ctx.fillStyle = r.color;
    ctx.fillRect(lx, ry - 3, 6, 6);
    ctx.fillStyle = '#d8e9ff';
    ctx.fillText(r.text, lx + 11, ry);
  });
}
