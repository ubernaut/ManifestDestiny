// Resource-gated Workshop Fabricator UI mounted inside the right dock during
// `WORKSHOP_BUILD`. Displays exact elemental BOM vs available cargo BEFORE building,
// supports isotope selection, Wings3D B-rep primitives, live part-size scaling,
// 3D gizmo part selection, and live ULG2 multiphysics DAG testing with telemetry!
import { computePrimitiveElementalBom, formatMassKg, recommendMiningTargetsForDeficits } from '../sim/resourceEconomy.js';
import { computeProbePropulsionBudget, computeProbeThermalEquilibriumK, computeSurfaceLaunchDeltaVMS } from '../core/orbitalTelemetry.js';
import { formatSurfaceLaunchTooltip } from '../ui/hudFormatters.js';
import { VNPROBE_SHIP_PRESETS, createPresetShipAssembly, deriveProbeCapabilitiesFromAssembly } from './vnProbeBlueprints.js';

function el(tag, className = '', text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== '') node.textContent = text;
  return node;
}

const ISOTOPE_OPTIONS = Object.freeze([
  { value: '', label: 'Natural' },
  { value: 'U-235', label: 'U-235' },
  { value: 'U-238', label: 'U-238' },
  { value: 'H-2', label: 'H-2 (D)' },
  { value: 'H-3', label: 'H-3 (T)' },
  { value: 'Li-6', label: 'Li-6' },
  { value: 'He-3', label: 'He-3' }
]);

const WINGS_SHAPE_OPTIONS = Object.freeze([
  'Icosahedron', 'Octahedron', 'Dodecahedron', 'Torus', 'Tube', 'HollowPipe', 'Gear', 'Wedge', 'Arch'
]);

export function sortBlueprintsByAffordability(blueprints, previewFn) {
  const list = Array.isArray(blueprints) ? blueprints : [];
  const enriched = list.map((bp, idx) => ({
    bp,
    idx,
    preview: typeof previewFn === 'function' ? previewFn(bp.id) : null
  }));
  enriched.sort((a, b) => {
    const aa = a.preview?.affordable ? 1 : 0;
    const bb = b.preview?.affordable ? 1 : 0;
    if (aa !== bb) return bb - aa;
    return a.idx - b.idx;
  });
  return enriched;
}

export function filterWorkshopBlueprints(sortedBps = [], filterMode = 'all') {
  const list = Array.isArray(sortedBps) ? sortedBps : [];
  if (filterMode === 'ready') {
    return list.filter((item) => Boolean(item?.preview?.affordable));
  }
  if (filterMode === 'eng') {
    return list.filter((item) => /^(power|thermal|propulsion)$/i.test(String(item?.bp?.category || '')));
  }
  if (filterMode === 'ops') {
    return list.filter((item) => /^(harvesting|storage|network|replication)$/i.test(String(item?.bp?.category || '')));
  }
  return [...list];
}

export function formatPresetCapabilityLine(caps) {
  if (!caps) return '';
  const massStr = formatMassKg(caps.totalMassKg || 0);
  const thrustStr = `${Math.round((Number(caps.thrustN) || 0) / 1000)} kN`;
  const pW = Number(caps.powerW) || 0;
  const pwrStr = pW >= 1e6 ? `${(pW / 1e6).toFixed(1)} MW` : `${(pW / 1000).toFixed(1)} kW`;
  const bayStr = `${Math.round((Number(caps.cargoCapacityKg) || 0) / 1000)} t bay`;
  return `${massStr} · ${thrustStr} · ${pwrStr} · ${bayStr}`;
}

export function formatSelectedPartTransformLine(part, partBom = null) {
  const pos = Array.isArray(part?.pos) ? part.pos : [0, 0, 0];
  const rot = Array.isArray(part?.rotDeg) ? part.rotDeg : [0, 0, 0];
  const scale = Array.isArray(part?.scale) ? part.scale : [0.2, 0.2, 0.2];
  const ry = Math.round(((Number(rot[1]) || 0) % 360 + 360) % 360) % 360;
  const massKg = Number(partBom?.totalMassKg ?? partBom?.massKg) || 0;
  const massSeg = massKg > 0 ? ` · ${formatMassKg(massKg)}` : '';
  const px = (Number(pos[0]) || 0).toFixed(2);
  const py = (Number(pos[1]) || 0).toFixed(2);
  const pz = (Number(pos[2]) || 0).toFixed(2);
  return {
    text: `Pos [${px},${py},${pz}]${massSeg} · Y ${ry}°`,
    title: `Position [${px}, ${py}, ${pz}] m · Half-Extents [${(Number(scale[0]) || 0).toFixed(2)}, ${(Number(scale[1]) || 0).toFixed(2)}, ${(Number(scale[2]) || 0).toFixed(2)}] m · Rot [${Math.round(Number(rot[0]) || 0)}°, ${ry}°, ${Math.round(Number(rot[2]) || 0)}°]${massKg > 0 ? ` · Mass ${formatMassKg(massKg)} (${part?.material || partBom?.material || 'Ti'})` : ''}`
  };
}

export function formatLiveDagTelemetry(tel, assembly = null, fallbackBodies = 1) {
  if (!tel) return '';
  const simT = Number(tel.simTimeS ?? tel.timeS ?? 0);
  const step = Number(tel.stepCount ?? tel.stepIndex ?? tel.step ?? 0);
  const partTemps = Array.isArray(assembly?.parts) ? assembly.parts.map((p) => Number(p?.tempK) || 0) : [];
  const partMaxT = partTemps.length > 0 ? Math.max(...partTemps) : 290;
  const rawPeak = Number(tel.maxSolidTempK ?? tel.bodyPeakTempK ?? tel.fvmPeakTempK ?? tel.peakTempK ?? 0);
  const peakT = rawPeak > partMaxT ? rawPeak : (rawPeak > 40 ? rawPeak : partMaxT);
  const bodies = Number(tel.bodyCount ?? fallbackBodies ?? 1);
  return `DAG #${step} · ${simT.toFixed(2)}s · Peak ${Math.round(peakT)} K · ${bodies} bodies`;
}

export function formatWorkshopPowerSummary(caps) {
  const powerW = Number(caps?.powerW) || 0;
  const solarPowerW = Number(caps?.solarPowerW) || 0;
  const nuclearPowerW = Number(caps?.nuclearPowerW) || 0;
  if (powerW >= 1e6) {
    const totalStr = `${(powerW / 1e6).toFixed(2)} MW`;
    if (solarPowerW >= 10_000 && nuclearPowerW > 0) {
      return `Power: ${totalStr} (Sol ${(solarPowerW / 1e6).toFixed(2)} · Nuc ${(nuclearPowerW / 1e6).toFixed(2)} MW)`;
    }
    if (nuclearPowerW > 0) {
      return `Power: ${totalStr} (Nuc ${(nuclearPowerW / 1e6).toFixed(2)} MW)`;
    }
    return `Power: ${totalStr} (Solar ${(solarPowerW / 1e6).toFixed(2)} MW)`;
  }
  return `Power: ${(powerW / 1000).toFixed(2)} kW (Solar ${(solarPowerW / 1000).toFixed(2)} kW${nuclearPowerW > 0 ? ` · Nuc ${(nuclearPowerW / 1000).toFixed(0)} kW` : ''})`;
}

export function formatWorkshopThermalSummary(caps, fluxWM2 = 1361) {
  const flux = Number.isFinite(Number(fluxWM2)) ? Math.max(0, Number(fluxWM2)) : 1361;
  const radArea = Number(caps?.radiatorAreaM2) || 18;
  const sunArea = caps?.sunlitAreaM2 ?? radArea;
  const wastePowerW = (Number(caps?.powerW) || 0) * 0.14 + (Number(caps?.nuclearPowerW) || 0) * 0.25;
  const therm = computeProbeThermalEquilibriumK({
    fluxWM2: flux,
    wastePowerW,
    surfaceAreaM2: radArea,
    sunlitAreaM2: sunArea
  });
  const tag = therm.status === 'Thermal Alert' ? 'Alert' : therm.status;
  const color = therm.status === 'Thermal Alert' ? '#ff7b88' : (therm.status === 'Warm' ? '#fbbf24' : '#93c5fd');
  const radM2 = Math.round(radArea);
  return {
    text: `Thermal: ${Math.round(therm.equilibriumTempK)} K (${tag}) · Rad ${radM2} m²`,
    color,
    tempK: therm.equilibriumTempK,
    status: therm.status,
    radiatorAreaM2: radM2
  };
}

export function formatWorkshopMassBreakdown(massBreakdown) {
  const sKg = Math.max(0, Number(massBreakdown?.structureKg) || 0);
  const prKg = Math.max(0, Number(massBreakdown?.propulsionKg) || 0);
  const pwKg = Math.max(0, Number(massBreakdown?.powerThermalKg) || 0);
  const paKg = Math.max(0, Number(massBreakdown?.payloadKg) || 0);
  const totalKg = Math.max(1e-6, Number(massBreakdown?.totalKg) || (sKg + prKg + pwKg + paKg));
  const structPct = Math.round((sKg / totalKg) * 100);
  const propPct = Math.round((prKg / totalKg) * 100);
  const pwrPct = Math.round((pwKg / totalKg) * 100);
  const payPct = Math.round((paKg / totalKg) * 100);
  return {
    legend: `Struct ${structPct}% · Prop ${propPct}% · Pwr ${pwrPct}% · Pay ${payPct}%`,
    title: `Structure ${structPct}% (${formatMassKg(sKg)}) · Propulsion ${propPct}% (${formatMassKg(prKg)}) · Power/Rad ${pwrPct}% (${formatMassKg(pwKg)}) · Payload ${payPct}% (${formatMassKg(paKg)})`,
    segments: [
      { key: 'structure', label: 'Struct', kg: sKg, pct: structPct, color: '#818cf8' },
      { key: 'propulsion', label: 'Prop', kg: prKg, pct: propPct, color: '#38bdf8' },
      { key: 'powerThermal', label: 'Pwr', kg: pwKg, pct: pwrPct, color: '#fbbf24' },
      { key: 'payload', label: 'Pay', kg: paKg, pct: payPct, color: '#4ade80' }
    ]
  };
}

export function formatWorkshopSurfaceAscentSummary(launchBudget, propBudget = null, bodyName = '') {
  if (!launchBudget) return null;
  const fmtV = (v) => {
    const val = Math.max(0, Number(v) || 0);
    return val < 1000 ? `${Math.round(val)} m/s` : `${(val / 1000).toFixed(2)} km/s`;
  };
  const twrStr = (propBudget?.twr != null && Number.isFinite(Number(propBudget.twr)))
    ? ` · TWR ${Number(propBudget.twr) >= 100 ? Math.round(Number(propBudget.twr)) : Number(propBudget.twr).toFixed(1)}×`
    : '';
  const baseTip = formatSurfaceLaunchTooltip(launchBudget, propBudget);
  const title = bodyName ? `${bodyName}: ${baseTip}` : baseTip;
  if (!launchBudget.twrOk) {
    return {
      text: `Ascent: Low TWR${twrStr} (<1.05×)`,
      color: '#ff7b88',
      title
    };
  }
  if (!launchBudget.canReachOrbit) {
    const shortfallMS = Math.max(0, (Number(launchBudget.totalDeltaVMS) || 0) - (Number(propBudget?.deltaVMS) || 0));
    return {
      text: `Ascent: Need +${fmtV(shortfallMS)} Δv${twrStr}`,
      color: '#fbbf24',
      title
    };
  }
  return {
    text: `Ascent: Δv ${fmtV(launchBudget.totalDeltaVMS)}${twrStr} (Go)`,
    color: '#4ade80',
    title
  };
}

export function formatWorkshopCargoSummary(invSnap, propBudget) {
  const total = Math.max(0, Number(invSnap?.totalMassKg) || 0);
  const cap = Math.max(1, Number(invSnap?.maxCapacityKg) || 1);
  const overCap = total > cap + 1e-3;
  const dvStr = ((Number(propBudget?.deltaVMS) || 0) / 1000).toFixed(1);
  if (overCap) {
    return {
      text: `Cargo ${formatMassKg(total)}/${formatMassKg(cap)} (OVER) · Δv ${dvStr} km/s`,
      color: '#fbbf24',
      title: 'Cargo exceeds bay capacity — fabricate modules or add an Aluminum Cargo Hopper to resume harvesting',
      overCap: true
    };
  }
  return {
    text: `Cargo ${formatMassKg(total)}/${formatMassKg(cap)} · Δv ${dvStr} km/s · Isp ${Math.round(Number(propBudget?.ispS) || 0)}s`,
    color: '',
    title: '',
    overCap: false
  };
}

export function createWorkshopUiController({
  bridge,
  inventory,
  getLocalFluxWM2 = () => 1361,
  getSurfaceContext = () => null,
  getSystemBodies = () => [],
  onTrackMiningTarget = null,
  onReturnToFlight,
  onSelectPart,
  onShareBlueprint,
  onJettisonExcessCargo = null,
  onBuildBlocked,
  showToast
}) {
  const root = el('div', '');
  root.style.display = 'flex';
  root.style.flexDirection = 'column';
  root.style.gap = '7px';

  let lastDeficits = [];
  let lastActionLabel = '';
  let selectedPartIdx = -1;
  let customShape = 'Box';
  let customMat = 'Ti';
  let customIso = '';
  let customWingsShape = 'Icosahedron';
  let customSizeM = 0.22;
  let physTelEl = null;
  let sharedBlueprints = [];
  let bpFilterMode = 'all';
  const presetAsmCache = new Map();

  function setSharedBlueprints(list) {
    sharedBlueprints = Array.isArray(list) ? list : [];
  }

  function formatDeficitSummary(deficits) {
    return deficits.map((d) => `${d.symbol}: need ${formatMassKg(d.missingKg)} more`).join(', ');
  }

  function updatePhysicsTelemetryLive() {
    if (!physTelEl) return;
    const tel = bridge.getPhysicsTelemetry();
    if (!bridge.isPhysicsPlaying() || !tel) {
      physTelEl.textContent = '';
      return;
    }
    physTelEl.textContent = formatLiveDagTelemetry(
      tel,
      bridge.getAssembly(),
      bridge.getCompiled()?.bodyCount ?? 1
    );
  }

  function render() {
    root.replaceChildren();
    const assembly = bridge.getAssembly();
    const rawFlux = getLocalFluxWM2?.();
    const flux = Number.isFinite(Number(rawFlux)) ? Number(rawFlux) : 1361;
    const caps = bridge.getCapabilities(flux);
    const invSnap = inventory.snapshot();
    const surfCtx = typeof getSurfaceContext === 'function' ? getSurfaceContext() : null;
    const propBudget = computeProbePropulsionBudget({
      dryMassKg: caps.totalMassKg,
      cargoMassKg: invSnap.totalMassKg,
      thrustN: caps.thrustN,
      powerW: caps.powerW,
      localG: surfCtx?.gravityMS2 || 0
    });
    const surfLaunch = surfCtx
      ? computeSurfaceLaunchDeltaVMS({
        massKg: surfCtx.massKg || 0,
        radiusM: surfCtx.radiusM || 0,
        gravityMS2: surfCtx.gravityMS2 || 0,
        pressurePa: surfCtx.pressurePa || 0,
        twr: propBudget.twr,
        probeDeltaVMS: propBudget.deltaVMS
      })
      : null;
    const ascentSummary = formatWorkshopSurfaceAscentSummary(surfLaunch, propBudget, surfCtx?.bodyName || '');
    const catalog = bridge.getCatalogChoices();

    const header = el('h2', '', 'Workshop Fabricator');
    const backBtn = el('button', 'btn', '← Fly Probe');
    backBtn.id = 'btn-close-workshop';
    backBtn.dataset.testid = 'close-workshop';
    backBtn.addEventListener('click', () => onReturnToFlight?.());
    header.append(backBtn);
    root.append(header);

    // Probe summary + custom name + live multiphysics test
    const summary = el('div', 'ws-card');
    const nameRow = el('div', 'field-row');
    nameRow.style.gridTemplateColumns = '1fr auto';
    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.value = assembly.name || 'VNProbe Mk-I';
    nameInput.maxLength = 48;
    nameInput.setAttribute('aria-label', 'VNProbe name');
    nameInput.dataset.testid = 'ws-probe-name';
    const nameSaveBtn = el('button', 'btn', 'Rename');
    nameSaveBtn.addEventListener('click', () => {
      if (bridge.setAssemblyName(nameInput.value)) {
        showToast(`Renamed craft to ${nameInput.value.trim()}`, 'success', 2000);
      }
    });
    nameRow.append(nameInput, nameSaveBtn);
    const powerSummaryEl = el('div', 'item-sub', formatWorkshopPowerSummary(caps));
    powerSummaryEl.dataset.testid = 'ws-power-summary';
    const thermSummary = formatWorkshopThermalSummary(caps, flux);
    const thermSummaryEl = el('div', 'item-sub', thermSummary.text);
    thermSummaryEl.dataset.testid = 'ws-thermal-summary';
    thermSummaryEl.style.color = thermSummary.color;
    const cargoSummary = formatWorkshopCargoSummary(invSnap, propBudget);
    const cargoSummaryEl = el('div', 'item-sub', cargoSummary.text);
    cargoSummaryEl.dataset.testid = 'ws-cargo-summary';
    if (cargoSummary.color) cargoSummaryEl.style.color = cargoSummary.color;
    if (cargoSummary.title) cargoSummaryEl.title = cargoSummary.title;
    const mb = formatWorkshopMassBreakdown(caps.massBreakdown);
    const mbBar = el('div', 'ws-mass-bar');
    mbBar.dataset.testid = 'ws-mass-breakdown';
    mbBar.title = mb.title;
    for (const seg of mb.segments) {
      if (!(seg.kg > 0)) continue;
      const segEl = el('span', '');
      segEl.style.flexGrow = String(seg.kg);
      segEl.style.background = seg.color;
      mbBar.append(segEl);
    }
    const mbLegend = el('div', 'item-sub ws-mass-legend', mb.legend);
    mbLegend.title = mb.title;
    summary.append(
      nameRow,
      el('div', 'item-sub', `Parts: ${assembly.parts.length} · Mass: ${formatMassKg(caps.totalMassKg)}`),
      mbBar,
      mbLegend,
      el('div', 'item-sub', `Thrust: ${(caps.thrustN / 1000).toFixed(0)} kN · Mine: ${caps.miningRateKgS.toFixed(0)} kg/s`),
      powerSummaryEl,
      thermSummaryEl,
      cargoSummaryEl
    );
    if (ascentSummary) {
      const ascEl = el('div', 'item-sub', ascentSummary.text);
      ascEl.dataset.testid = 'ws-surface-ascent';
      ascEl.style.color = ascentSummary.color;
      ascEl.title = ascentSummary.title;
      summary.append(ascEl);
    }
    if (cargoSummary.overCap && onJettisonExcessCargo) {
      const jetBtn = el('button', 'btn warn', `Jettison Excess (${formatMassKg(invSnap.totalMassKg - invSnap.maxCapacityKg)})`);
      jetBtn.dataset.testid = 'jettison-excess-cargo';
      jetBtn.style.marginTop = '3px';
      jetBtn.addEventListener('click', () => {
        onJettisonExcessCargo();
        render();
      });
      summary.append(jetBtn);
    }
    const shareRow = el('div', 'btn-row');
    const shareBtn = el('button', 'btn', 'Share Mesh');
    shareBtn.dataset.testid = 'ws-share-blueprint';
    shareBtn.addEventListener('click', () => {
      onShareBlueprint?.(bridge.getAssembly(), caps.totalMassKg);
      showToast('Published VNProbe blueprint to PeerCompute mesh!', 'success');
    });
    const exportBtn = el('button', 'btn', 'Export JSON');
    exportBtn.dataset.testid = 'ws-export-json';
    exportBtn.addEventListener('click', () => {
      try {
        const json = JSON.stringify(bridge.getAssembly(), null, 2);
        navigator.clipboard?.writeText(json).catch(() => {});
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${(assembly.name || 'vnprobe').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        showToast('Exported blueprint JSON (copied + downloaded)', 'success');
      } catch (err) {
        showToast(err?.message || 'Export failed', 'error');
      }
    });
    const importBtn = el('button', 'btn', 'Import JSON');
    importBtn.dataset.testid = 'ws-import-json';
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = 'application/json';
    fileInput.style.display = 'none';
    fileInput.addEventListener('change', async () => {
      const f = fileInput.files?.[0];
      if (!f) return;
      try {
        const parsed = JSON.parse(await f.text());
        const res = bridge.tryAdoptBlueprintAssembly(parsed);
        if (!res.ok) {
          lastDeficits = res.deficits || [];
          lastActionLabel = parsed?.name || 'Imported Blueprint';
          onBuildBlocked?.();
          showToast(`Blocked import: ${formatDeficitSummary(lastDeficits)}`, 'error', 5000);
        } else {
          lastDeficits = [];
          showToast(`Adopted ${parsed.name || 'Blueprint'}!`, 'success');
        }
      } catch {
        showToast('Invalid blueprint JSON', 'error');
      }
      render();
    });
    importBtn.addEventListener('click', () => fileInput.click());
    shareRow.append(shareBtn, exportBtn, importBtn, fileInput);
    summary.append(shareRow);
    const physRow = el('div', 'btn-row');
    const physPlaying = bridge.isPhysicsPlaying();
    const physBtn = el('button', `btn ${physPlaying ? 'warn' : ''}`, physPlaying ? 'Stop Multiphysics Test' : 'Test ULG Multiphysics');
    physBtn.dataset.testid = 'ws-physics-test';
    physBtn.addEventListener('click', () => {
      if (bridge.isPhysicsPlaying()) {
        bridge.stopLivePhysicsTest();
        showToast('Stopped live multiphysics test', 'info');
      } else {
        const s = bridge.startLivePhysicsTest();
        showToast(s ? 'ULG2 multiphysics DAG live on VNProbe!' : 'Could not start multiphysics test', s ? 'success' : 'error');
      }
      render();
    });
    physRow.append(physBtn);
    summary.append(physRow);
    physTelEl = el('div', 'item-sub', '');
    physTelEl.dataset.testid = 'ws-phys-telemetry';
    physTelEl.style.color = '#7ae7a6';
    summary.append(physTelEl);
    updatePhysicsTelemetryLive();
    root.append(summary);

    // Deficit block feedback banner
    if (lastDeficits.length > 0) {
      const defBox = el('div', 'deficit-banner');
      defBox.id = 'ws-deficit-banner';
      defBox.dataset.testid = 'ws-deficit-banner';
      defBox.append(el('div', '', `BLOCKED (${lastActionLabel}): ${formatDeficitSummary(lastDeficits)}`));
      const recs = recommendMiningTargetsForDeficits(lastDeficits, getSystemBodies?.() || []);
      if (recs.length > 0) {
        const recTitle = el('div', 'item-sub', 'Best sources in this system:');
        recTitle.style.marginTop = '5px';
        recTitle.style.color = '#ffe2e5';
        const recRow = el('div', 'btn-row');
        recRow.style.marginTop = '4px';
        for (const rec of recs) {
          const btn = el(
            'button',
            'btn',
            `Track ${rec.bodyName} (${rec.symbol} ${Math.round(rec.fraction * 100)}% · ${rec.orbitalRateMultiplier.toFixed(1)}×)`
          );
          btn.dataset.testid = `ws-source-rec-${rec.symbol}`;
          btn.title = `${rec.extractionLabel} — ${rec.bodyName} yields ${Math.round(rec.fraction * 100)}% ${rec.symbol} at ${rec.orbitalRateMultiplier.toFixed(1)}× rate`;
          btn.style.fontSize = '10px';
          btn.style.padding = '3px 6px';
          btn.style.flex = '1 1 auto';
          btn.addEventListener('click', () => onTrackMiningTarget?.(rec));
          recRow.append(btn);
        }
        defBox.append(recTitle, recRow);
      }
      root.append(defBox);
    }

    // Current elemental cargo
    root.append(el('h3', '', 'Available Cargo Elements'));
    const invEntries = Object.entries(invSnap.elementsKg || {}).sort((a, b) => b[1] - a[1]);
    if (invEntries.length === 0) {
      root.append(el('p', 'muted', 'No elements harvested yet. Fly out and mine asteroids/planets first!'));
    } else {
      const grid = el('div', 'elem-grid');
      for (const [sym, kg] of invEntries.slice(0, 10)) {
        const chip = el('div', 'elem-chip');
        chip.append(el('span', '', sym), el('span', '', formatMassKg(kg)));
        grid.append(chip);
      }
      root.append(grid);
    }

    // Buildable VNProbe Blueprints (resource-gated, affordable-first, category-filtered!)
    const sortedBps = sortBlueprintsByAffordability(catalog.blueprints, (id) => bridge.previewBlueprintCost(id));
    const readyCount = sortedBps.filter((item) => item.preview?.affordable).length;
    const bpHeadRow = el('div', '');
    bpHeadRow.style.display = 'flex';
    bpHeadRow.style.alignItems = 'center';
    bpHeadRow.style.justifyContent = 'space-between';
    bpHeadRow.style.gap = '4px';
    const bpHeading = el('h3', '', `Blueprints (${readyCount}/${catalog.blueprints.length} ready)`);
    bpHeading.style.margin = '2px 0';
    bpHeading.style.whiteSpace = 'nowrap';
    const bpFilterWrap = el('div', '');
    bpFilterWrap.style.display = 'inline-flex';
    bpFilterWrap.style.gap = '3px';
    const bpList = el('div', 'list-scroll');
    bpList.style.maxHeight = '195px';
    const renderFilteredBlueprints = () => {
      bpList.replaceChildren();
      const filteredBps = filterWorkshopBlueprints(sortedBps, bpFilterMode);
      if (filteredBps.length === 0) {
        bpList.append(el('div', 'muted', 'No blueprints match this filter.'));
        return;
      }
      for (const { bp, preview } of filteredBps) {
        const card = el('div', 'ws-card');
        const top = el('div', 'item-top');
        top.append(el('span', '', bp.name), el('span', 'item-sub', bp.category));
        card.append(top, el('p', 'muted', bp.description));

        const costGrid = el('div', 'elem-grid');
        const reqEntries = Object.entries(preview?.bom?.elementsKg || {});
        for (const [sym, reqKg] of reqEntries) {
          const avail = invSnap.elementsKg[sym] || 0;
          const ok = avail + 1e-6 >= reqKg;
          const chip = el('div', `elem-chip ${ok ? 'ok' : 'deficit'}`);
          chip.append(el('span', '', sym), el('span', '', `${formatMassKg(reqKg)}`));
          costGrid.append(chip);
        }
        card.append(costGrid);

        const fabBtn = el('button', `btn ${preview?.affordable ? 'primary' : ''}`, preview?.affordable ? 'Fabricate Module' : 'Fabricate (Insufficient Elements)');
        fabBtn.dataset.testid = `fab-${bp.id}`;
        fabBtn.addEventListener('click', () => {
          const res = bridge.tryFabricateBlueprint(bp.id);
          if (!res.ok) {
            lastDeficits = res.deficits || [];
            lastActionLabel = bp.name;
            onBuildBlocked?.();
            showToast(`Missing resources for ${bp.name}: ${formatDeficitSummary(lastDeficits)}`, 'error', 5000);
          } else {
            lastDeficits = [];
            lastActionLabel = '';
            showToast(res.isReplica ? 'Built & deployed Child VNProbe Replica!' : `Fabricated ${bp.name}!`, 'success');
          }
          render();
        });
        card.append(fabBtn);
        bpList.append(card);
      }
    };
    for (const bfOpt of [
      { id: 'all', label: 'All' },
      { id: 'ready', label: 'Ready' },
      { id: 'eng', label: 'Eng' },
      { id: 'ops', label: 'Ops' }
    ]) {
      const fb = el('button', `btn${bpFilterMode === bfOpt.id ? ' primary' : ''}`, bfOpt.label);
      fb.dataset.testid = `ws-bp-filter-${bfOpt.id}`;
      fb.style.padding = '1px 5px';
      fb.style.fontSize = '9px';
      fb.style.lineHeight = '1.2';
      fb.addEventListener('click', () => {
        bpFilterMode = bfOpt.id;
        for (const sib of bpFilterWrap.children) sib.classList.remove('primary');
        fb.classList.add('primary');
        renderFilteredBlueprints();
      });
      bpFilterWrap.append(fb);
    }
    bpHeadRow.append(bpHeading, bpFilterWrap);
    renderFilteredBlueprints();
    root.append(bpHeadRow, bpList);

    // Complete Ship Class Refits (strictly resource-gated via tryAdoptBlueprintAssembly!)
    root.append(el('h3', '', 'Ship Class Refits (Resource-Gated)'));
    const presetList = el('div', 'list-scroll');
    presetList.style.maxHeight = '216px';
    for (const pr of VNPROBE_SHIP_PRESETS) {
      let asm = presetAsmCache.get(pr.id);
      if (!asm) {
        asm = createPresetShipAssembly(pr.id);
        presetAsmCache.set(pr.id, asm);
      }
      const pCaps = deriveProbeCapabilitiesFromAssembly(asm, { localSolarFluxWM2: flux });
      const pPrev = bridge.previewCandidateCost?.(asm) || null;
      const pCard = el('div', 'ws-card');
      const top = el('div', 'item-top');
      top.append(el('span', '', pr.name));
      const specLine = el('div', 'item-sub', formatPresetCapabilityLine(pCaps));
      specLine.dataset.testid = `preset-spec-${pr.id}`;
      specLine.style.color = '#93c5fd';
      const pCostEntries = Object.entries(pPrev?.delta?.elementsKg || {}).slice(0, 6);
      const pCostGrid = el('div', 'elem-grid');
      for (const [sym, reqKg] of pCostEntries) {
        const avail = invSnap.elementsKg[sym] || 0;
        const ok = avail + 1e-6 >= reqKg;
        const chip = el('div', `elem-chip ${ok ? 'ok' : 'deficit'}`);
        chip.append(el('span', '', sym), el('span', '', formatMassKg(reqKg)));
        pCostGrid.append(chip);
      }
      const pBtn = el('button', `btn ${pPrev?.affordable ? 'primary' : ''}`, pPrev?.affordable ? 'Refit Craft (Ready)' : 'Refit Craft (Need Elements)');
      pBtn.dataset.testid = `preset-${pr.id}`;
      pBtn.addEventListener('click', () => {
        const res = bridge.tryAdoptBlueprintAssembly(structuredClone(asm));
        if (!res.ok) {
          lastDeficits = res.deficits || [];
          lastActionLabel = pr.name;
          onBuildBlocked?.();
          showToast(`Blocked (${pr.name}): ${formatDeficitSummary(lastDeficits)}`, 'error', 5000);
        } else {
          lastDeficits = [];
          showToast(`Refitted craft to ${pr.name}!`, 'success');
        }
        render();
      });
      pCard.append(top, el('p', 'muted', pr.description), specLine);
      if (pCostEntries.length > 0) pCard.append(pCostGrid);
      pCard.append(pBtn);
      presetList.append(pCard);
    }
    root.append(presetList);

    // Custom Primitive / Wings3D Part Builder with live BOM preview & Isotope selector
    root.append(el('h3', '', 'Custom Workshop Part'));
    const customCard = el('div', 'ws-card');
    const row1 = el('div', 'field-row');
    const shapeSel = el('select');
    shapeSel.setAttribute('aria-label', 'Shape');
    for (const s of catalog.shapes) {
      const opt = el('option', '', s);
      opt.value = s;
      if (s === customShape) opt.selected = true;
      shapeSel.append(opt);
    }
    const matSel = el('select');
    matSel.setAttribute('aria-label', 'Material');
    for (const m of catalog.materials) {
      const opt = el('option', '', m.key);
      opt.value = m.key;
      if (m.key === customMat) opt.selected = true;
      matSel.append(opt);
    }
    row1.append(shapeSel, matSel);

    const row2 = el('div', 'field-row');
    const isoSel = el('select');
    isoSel.setAttribute('aria-label', 'Isotope');
    for (const iso of ISOTOPE_OPTIONS) {
      const opt = el('option', '', iso.label);
      opt.value = iso.value;
      if (iso.value === customIso) opt.selected = true;
      isoSel.append(opt);
    }
    const wingsSel = el('select');
    wingsSel.setAttribute('aria-label', 'Wings3D Shape');
    wingsSel.title = 'Wings3D procedural B-rep hull shape';
    for (const ws of WINGS_SHAPE_OPTIONS) {
      const opt = el('option', '', ws);
      opt.value = ws;
      if (ws === customWingsShape) opt.selected = true;
      wingsSel.append(opt);
    }
    row2.append(isoSel, wingsSel);

    const sizeLabel = el('div', 'item-sub', `Part half-extent: ${customSizeM.toFixed(2)} m`);
    const sizeRange = document.createElement('input');
    sizeRange.type = 'range';
    sizeRange.min = '0.08';
    sizeRange.max = '0.65';
    sizeRange.step = '0.02';
    sizeRange.value = String(customSizeM);
    sizeRange.setAttribute('aria-label', 'Part size meters');

    const previewBox = el('div', 'elem-grid');
    previewBox.dataset.testid = 'ws-custom-bom-preview';
    function refreshCustomBomPreview() {
      sizeLabel.textContent = `Part half-extent: ${customSizeM.toFixed(2)} m`;
      previewBox.replaceChildren();
      const cand = {
        ...bridge.getAssembly(),
        parts: [
          ...bridge.getAssembly().parts,
          {
            id: '__preview__',
            shape: customShape,
            material: customMat,
            isotope: customIso || null,
            scale: [customSizeM, customSizeM, customSizeM],
            pos: [0, 0.75, 0]
          }
        ]
      };
      const pv = bridge.previewCandidateCost(cand);
      const reqs = Object.entries(pv.delta.requiredElementsKg || {});
      for (const [sym, reqKg] of reqs) {
        const avail = invSnap.elementsKg[sym] || 0;
        const ok = avail + 1e-6 >= reqKg;
        const chip = el('div', `elem-chip ${ok ? 'ok' : 'deficit'}`);
        chip.append(el('span', '', sym), el('span', '', formatMassKg(reqKg)));
        previewBox.append(chip);
      }
    }
    shapeSel.addEventListener('change', () => { customShape = shapeSel.value; refreshCustomBomPreview(); });
    matSel.addEventListener('change', () => { customMat = matSel.value; refreshCustomBomPreview(); });
    isoSel.addEventListener('change', () => { customIso = isoSel.value; refreshCustomBomPreview(); });
    wingsSel.addEventListener('change', () => { customWingsShape = wingsSel.value; });
    sizeRange.addEventListener('input', () => { customSizeM = Number(sizeRange.value) || 0.22; refreshCustomBomPreview(); });
    refreshCustomBomPreview();

    const addRow = el('div', 'btn-row');
    const addPrimBtn = el('button', 'btn', '+ Add Primitive');
    addPrimBtn.dataset.testid = 'ws-add-primitive';
    addPrimBtn.addEventListener('click', () => {
      const res = bridge.tryAddPrimitive({
        shape: customShape,
        material: customMat,
        isotope: customIso || null,
        scale: [customSizeM, customSizeM, customSizeM],
        pos: [(Math.random() - 0.5) * 1.4, 0.72, (Math.random() - 0.5) * 1.0]
      });
      if (!res.ok) {
        lastDeficits = res.deficits || [];
        lastActionLabel = `${customMat} ${customShape}`;
        showToast(`Blocked: ${formatDeficitSummary(lastDeficits)}`, 'error', 5000);
      } else {
        lastDeficits = [];
        showToast(`Added ${customMat} ${customShape}`, 'success');
      }
      render();
    });
    const addWingsBtn = el('button', 'btn', '+ Wings3D Hull');
    addWingsBtn.dataset.testid = 'ws-add-wings';
    addWingsBtn.addEventListener('click', () => {
      const res = bridge.tryAddWingsPrimitive({
        kind: customWingsShape,
        material: customMat,
        scale: [customSizeM, customSizeM, customSizeM]
      });
      if (!res.ok) {
        lastDeficits = res.deficits || [];
        lastActionLabel = `${customMat} ${customWingsShape}`;
        showToast(`Blocked: ${formatDeficitSummary(lastDeficits)}`, 'error', 5000);
      } else {
        lastDeficits = [];
        showToast(`Added ${customMat} ${customWingsShape} Wings3D mesh`, 'success');
      }
      render();
    });
    addRow.append(addPrimBtn, addWingsBtn);
    customCard.append(row1, row2, sizeLabel, sizeRange, previewBox, addRow);
    root.append(customCard);

    // Installed Parts List (with 85% recycle refund, Undo/Redo & 3D gizmo highlight)
    const hist = bridge.getHistoryState?.() || { canUndo: false, canRedo: false, undoCount: 0, redoCount: 0 };
    const partsHead = el('div', '');
    partsHead.style.display = 'flex';
    partsHead.style.justifyContent = 'space-between';
    partsHead.style.alignItems = 'center';
    partsHead.style.gap = '6px';
    const partsTitle = el('h3', '', `Installed Parts (${assembly.parts.length})`);
    partsTitle.style.margin = '0';
    const histBtns = el('div', '');
    histBtns.style.display = 'flex';
    histBtns.style.gap = '4px';
    const undoBtn = el('button', 'btn', '↶ Undo');
    undoBtn.dataset.testid = 'ws-undo';
    undoBtn.disabled = !hist.canUndo;
    undoBtn.style.padding = '2px 6px';
    undoBtn.style.fontSize = '9.5px';
    undoBtn.addEventListener('click', () => {
      const res = bridge.tryUndo?.();
      if (!res?.ok) {
        if (res?.deficits?.length) {
          lastDeficits = res.deficits;
          lastActionLabel = 'Undo edit';
          onBuildBlocked?.();
          showToast(`Blocked (Undo): ${formatDeficitSummary(lastDeficits)}`, 'error', 5000);
        } else {
          showToast(res?.reason || 'Nothing to undo', 'info', 1800);
        }
      } else {
        lastDeficits = [];
        const nextParts = bridge.getAssembly().parts;
        if (selectedPartIdx >= nextParts.length) {
          selectedPartIdx = -1;
          onSelectPart?.(-1, null);
        } else if (selectedPartIdx >= 0) {
          onSelectPart?.(selectedPartIdx, nextParts[selectedPartIdx] || null);
        }
        showToast('Undid Workshop edit', 'success', 1800);
      }
      render();
    });
    const redoBtn = el('button', 'btn', '↷ Redo');
    redoBtn.dataset.testid = 'ws-redo';
    redoBtn.disabled = !hist.canRedo;
    redoBtn.style.padding = '2px 6px';
    redoBtn.style.fontSize = '9.5px';
    redoBtn.addEventListener('click', () => {
      const res = bridge.tryRedo?.();
      if (!res?.ok) {
        if (res?.deficits?.length) {
          lastDeficits = res.deficits;
          lastActionLabel = 'Redo edit';
          onBuildBlocked?.();
          showToast(`Blocked (Redo): ${formatDeficitSummary(lastDeficits)}`, 'error', 5000);
        } else {
          showToast(res?.reason || 'Nothing to redo', 'info', 1800);
        }
      } else {
        lastDeficits = [];
        const nextParts = bridge.getAssembly().parts;
        if (selectedPartIdx >= nextParts.length) {
          selectedPartIdx = -1;
          onSelectPart?.(-1, null);
        } else if (selectedPartIdx >= 0) {
          onSelectPart?.(selectedPartIdx, nextParts[selectedPartIdx] || null);
        }
        showToast('Redid Workshop edit', 'success', 1800);
      }
      render();
    });
    histBtns.append(undoBtn, redoBtn);
    partsHead.append(partsTitle, histBtns);
    root.append(partsHead);
    const pList = el('div', 'list-scroll');
    pList.style.maxHeight = '120px';
    assembly.parts.forEach((p, idx) => {
      const row = el('div', `list-item${idx === selectedPartIdx ? ' selected' : ''}`);
      row.style.flexDirection = 'row';
      row.style.justifyContent = 'space-between';
      row.style.alignItems = 'center';
      const info = el('div', '');
      info.append(
        el('div', 'item-top', p.name || p.id),
        el('div', 'item-sub', `${p.shape} · ${p.material}${p.isotope ? ` (${p.isotope})` : ''}`)
      );
      const delBtn = el('button', 'btn danger', 'Recycle');
      delBtn.style.padding = '3px 7px';
      delBtn.style.fontSize = '10px';
      delBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const res = bridge.tryDeletePart(idx);
        if (!res.ok) {
          showToast(res.reason || 'Cannot remove part', 'error');
        } else {
          lastDeficits = [];
          if (selectedPartIdx === idx) {
            selectedPartIdx = -1;
            onSelectPart?.(-1, null);
          } else if (selectedPartIdx > idx) {
            selectedPartIdx -= 1;
            onSelectPart?.(selectedPartIdx, bridge.getAssembly().parts[selectedPartIdx] || null);
          }
          showToast(`Recycled ${p.name} (+${formatMassKg(res.refundedKg || 0)})`, 'success');
        }
        render();
      });
      row.addEventListener('click', () => {
        selectedPartIdx = idx;
        onSelectPart?.(idx, p);
        render();
      });
      row.append(info, delBtn);
      pList.append(row);
    });
    root.append(pList);

    // Shared Peer Blueprints received over PeerCompute mesh (strictly resource-gated!)
    if (sharedBlueprints.length > 0) {
      root.append(el('h3', '', `Shared Peer Blueprints (${sharedBlueprints.length})`));
      const sbList = el('div', 'list-scroll');
      sbList.style.maxHeight = '110px';
      for (const bp of sharedBlueprints.slice(0, 6)) {
        const card = el('div', 'ws-card');
        const top = el('div', 'item-top');
        top.append(el('span', '', bp.name || 'Peer Probe'), el('span', 'item-sub', bp.ownerCallsign || 'peer'));
        const meta = el('div', 'item-sub', `${bp.partCount || 0} parts · ${formatMassKg(bp.massKg || 0)}`);
        const adoptBtn = el('button', 'btn', 'Adopt Design (Resource-Gated)');
        adoptBtn.dataset.testid = `adopt-${bp.blueprintId}`;
        adoptBtn.addEventListener('click', () => {
          const res = bridge.tryAdoptBlueprintAssembly(bp.assembly);
          if (!res.ok) {
            lastDeficits = res.deficits || [];
            lastActionLabel = bp.name || 'Peer Design';
            onBuildBlocked?.();
            showToast(`Blocked (${bp.name}): ${formatDeficitSummary(lastDeficits)}`, 'error', 5000);
          } else {
            lastDeficits = [];
            showToast(`Adopted ${bp.name}!`, 'success');
          }
          render();
        });
        card.append(top, meta, adoptBtn);
        sbList.append(card);
      }
      root.append(sbList);
    }

    // Selected Part Inspector (ULG2 Law Graph badge + resource-gated Edit / Wings3D Smooth & Hollow)
    if (selectedPartIdx >= 0 && selectedPartIdx < assembly.parts.length) {
      const selPart = assembly.parts[selectedPartIdx];
      const lawInfo = bridge.inspectPartLaws(selectedPartIdx);
      const partBom = computePrimitiveElementalBom(selPart, selectedPartIdx);
      const tf = formatSelectedPartTransformLine(selPart, partBom);
      const tfEl = el('div', 'item-sub', tf.text);
      tfEl.dataset.testid = 'ws-selected-transform';
      tfEl.title = tf.title;
      const inspCard = el('div', 'ws-card');
      inspCard.dataset.testid = 'ws-selected-inspector';
      inspCard.append(
        el('div', 'item-top', `Inspector: ${selPart.name || selPart.id}`),
        tfEl,
        el('div', 'item-sub', `Laws (${lawInfo.activeCount}/${lawInfo.totalCount}): ${lawInfo.activeLabels.slice(0, 4).join(' · ') || 'Rigid'}`)
      );
      const nudgeRow = el('div', 'btn-row');
      const nudges = [
        { label: 'X-', axis: 0, delta: -0.15, tid: 'ws-nudge-x-minus' },
        { label: 'X+', axis: 0, delta: 0.15, tid: 'ws-nudge-x-plus' },
        { label: 'Y-', axis: 1, delta: -0.15, tid: 'ws-nudge-y-minus' },
        { label: 'Y+', axis: 1, delta: 0.15, tid: 'ws-nudge-y-plus' },
        { label: 'Z-', axis: 2, delta: -0.15, tid: 'ws-nudge-z-minus' },
        { label: 'Z+', axis: 2, delta: 0.15, tid: 'ws-nudge-z-plus' }
      ];
      for (const nd of nudges) {
        const nb = el('button', 'btn', nd.label);
        nb.dataset.testid = nd.tid;
        nb.style.padding = '3px 4px';
        nb.style.fontSize = '9.5px';
        nb.addEventListener('click', () => {
          const cur = selPart.pos || [0, 0, 0];
          const nextPos = [cur[0] || 0, cur[1] || 0, cur[2] || 0];
          nextPos[nd.axis] = Number((nextPos[nd.axis] + nd.delta).toFixed(3));
          const res = bridge.tryEditPart(selectedPartIdx, { pos: nextPos });
          if (res.ok) {
            onSelectPart?.(selectedPartIdx, bridge.getAssembly().parts[selectedPartIdx]);
          } else {
            showToast(res.reason || 'Could not move part', 'error');
          }
          render();
        });
        nudgeRow.append(nb);
      }
      const editRow = el('div', 'btn-row');
      const shrinkBtn = el('button', 'btn', 'Scale -15%');
      shrinkBtn.addEventListener('click', () => {
        const s = selPart.scale || [0.2, 0.2, 0.2];
        const res = bridge.tryEditPart(selectedPartIdx, { scale: [s[0] * 0.85, s[1] * 0.85, s[2] * 0.85] });
        if (res.ok) showToast(`Shrank ${selPart.name} (+${formatMassKg(res.refundedKg || 0)})`, 'success');
        else showToast('Could not shrink part', 'error');
        render();
      });
      const growBtn = el('button', 'btn', 'Scale +15%');
      growBtn.addEventListener('click', () => {
        const s = selPart.scale || [0.2, 0.2, 0.2];
        const res = bridge.tryEditPart(selectedPartIdx, { scale: [s[0] * 1.15, s[1] * 1.15, s[2] * 1.15] });
        if (!res.ok) {
          lastDeficits = res.deficits || [];
          lastActionLabel = `Scale ${selPart.name}`;
          onBuildBlocked?.();
          showToast(`Blocked: ${formatDeficitSummary(lastDeficits)}`, 'error', 5000);
        } else {
          lastDeficits = [];
          showToast(`Scaled ${selPart.name} +15%`, 'success');
        }
        render();
      });
      editRow.append(shrinkBtn, growBtn);

      const cadRow = el('div', 'btn-row');
      const mirrorBtn = el('button', 'btn', 'Mirror ±X');
      mirrorBtn.dataset.testid = 'ws-mirror-x';
      mirrorBtn.style.padding = '3px 5px';
      mirrorBtn.style.fontSize = '10px';
      mirrorBtn.addEventListener('click', () => {
        const res = bridge.tryClonePart(selectedPartIdx, { mirrorX: true });
        if (!res.ok) {
          lastDeficits = res.deficits || [];
          lastActionLabel = `Mirror ${selPart.name}`;
          onBuildBlocked?.();
          showToast(`Blocked: ${formatDeficitSummary(lastDeficits)}`, 'error', 5000);
        } else {
          lastDeficits = [];
          selectedPartIdx = bridge.getAssembly().parts.length - 1;
          onSelectPart?.(selectedPartIdx, bridge.getAssembly().parts[selectedPartIdx]);
          showToast(`Mirrored ${selPart.name} across X`, 'success');
        }
        render();
      });
      const cloneBtn = el('button', 'btn', 'Clone');
      cloneBtn.dataset.testid = 'ws-clone-part';
      cloneBtn.style.padding = '3px 5px';
      cloneBtn.style.fontSize = '10px';
      cloneBtn.addEventListener('click', () => {
        const res = bridge.tryClonePart(selectedPartIdx, { mirrorX: false });
        if (!res.ok) {
          lastDeficits = res.deficits || [];
          lastActionLabel = `Clone ${selPart.name}`;
          onBuildBlocked?.();
          showToast(`Blocked: ${formatDeficitSummary(lastDeficits)}`, 'error', 5000);
        } else {
          lastDeficits = [];
          selectedPartIdx = bridge.getAssembly().parts.length - 1;
          onSelectPart?.(selectedPartIdx, bridge.getAssembly().parts[selectedPartIdx]);
          showToast(`Cloned ${selPart.name}`, 'success');
        }
        render();
      });
      const rotYBtn = el('button', 'btn', 'Rot Y 45°');
      rotYBtn.dataset.testid = 'ws-rot-y';
      rotYBtn.style.padding = '3px 5px';
      rotYBtn.style.fontSize = '10px';
      rotYBtn.addEventListener('click', () => {
        const r = selPart.rotDeg || [0, 0, 0];
        const nextRot = [r[0] || 0, ((r[1] || 0) + 45) % 360, r[2] || 0];
        const res = bridge.tryEditPart(selectedPartIdx, { rotDeg: nextRot });
        if (res.ok) {
          onSelectPart?.(selectedPartIdx, bridge.getAssembly().parts[selectedPartIdx]);
          showToast(`Rotated ${selPart.name} Y → ${nextRot[1]}°`, 'success', 1800);
        } else {
          showToast(res.reason || 'Could not rotate part', 'error');
        }
        render();
      });
      cadRow.append(mirrorBtn, cloneBtn, rotYBtn);

      const wingsRow = el('div', 'btn-row');
      const smoothBtn = el('button', 'btn', 'Wings Smooth');
      smoothBtn.dataset.testid = 'ws-wings-smooth';
      smoothBtn.addEventListener('click', () => {
        const res = bridge.tryApplyWingsOp(selectedPartIdx, 'smooth');
        if (!res.ok) {
          lastDeficits = res.deficits || [];
          lastActionLabel = 'Wings Smooth';
          onBuildBlocked?.();
          showToast(res.reason || `Blocked: ${formatDeficitSummary(lastDeficits)}`, 'error');
        } else {
          lastDeficits = [];
          showToast('Applied Catmull-Clark smooth!', 'success');
        }
        render();
      });
      const hollowBtn = el('button', 'btn', 'Wings Hollow');
      hollowBtn.dataset.testid = 'ws-wings-hollow';
      hollowBtn.addEventListener('click', () => {
        const res = bridge.tryApplyWingsOp(selectedPartIdx, 'hollow');
        if (!res.ok) {
          lastDeficits = res.deficits || [];
          lastActionLabel = 'Wings Hollow';
          onBuildBlocked?.();
          showToast(res.reason || `Blocked: ${formatDeficitSummary(lastDeficits)}`, 'error');
        } else {
          lastDeficits = [];
          showToast(`Hollowed shell (+${formatMassKg(res.refundedKg || 0)})`, 'success');
        }
        render();
      });
      wingsRow.append(smoothBtn, hollowBtn);

      const swapRow = el('div', 'field-row');
      const swapSel = el('select');
      swapSel.setAttribute('aria-label', 'Swap material');
      for (const m of catalog.materials) {
        const opt = el('option', '', m.key);
        opt.value = m.key;
        if (m.key === selPart.material) opt.selected = true;
        swapSel.append(opt);
      }
      const swapBtn = el('button', 'btn', 'Swap Material');
      swapBtn.dataset.testid = 'ws-swap-material';
      swapBtn.addEventListener('click', () => {
        const nextMat = swapSel.value;
        if (nextMat === selPart.material) return;
        const res = bridge.tryEditPart(selectedPartIdx, { material: nextMat });
        if (!res.ok) {
          lastDeficits = res.deficits || [];
          lastActionLabel = `Swap to ${nextMat}`;
          onBuildBlocked?.();
          showToast(`Blocked: ${formatDeficitSummary(lastDeficits)}`, 'error', 5000);
        } else {
          lastDeficits = [];
          showToast(`Swapped ${selPart.name} → ${nextMat} (+${formatMassKg(res.refundedKg || 0)} recycled)`, 'success');
        }
        render();
      });
      swapRow.append(swapSel, swapBtn);

      inspCard.append(nudgeRow, editRow, cadRow, wingsRow, swapRow);
      root.append(inspCard);
    }
  }

  function selectPart(index) {
    const parts = bridge.getAssembly().parts;
    if (!Number.isInteger(index) || index < 0 || index >= parts.length) {
      selectedPartIdx = -1;
      onSelectPart?.(-1, null);
    } else {
      selectedPartIdx = index;
      onSelectPart?.(index, parts[index]);
    }
    render();
  }

  return Object.freeze({
    el: root,
    render,
    selectPart,
    setSharedBlueprints,
    updatePhysicsTelemetryLive,
    getSelectedPartIndex: () => selectedPartIdx
  });
}
