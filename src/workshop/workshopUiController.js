// Resource-gated Workshop Fabricator UI mounted inside the right dock during
// `WORKSHOP_BUILD`. Displays exact elemental BOM vs available cargo BEFORE building,
// blocks unaffordable mutations with explicit kg deficits, and lets the player
// fabricate blueprints, custom primitives, Wings3D B-rep shapes, or test-fire
// live ULG2 multiphysics directly on the shared 40-OOM canvas!
import { formatMassKg } from '../sim/resourceEconomy.js';

function el(tag, className = '', text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== '') node.textContent = text;
  return node;
}

export function createWorkshopUiController({
  bridge,
  inventory,
  onReturnToFlight,
  showToast
}) {
  const root = el('div', '');
  root.style.display = 'flex';
  root.style.flexDirection = 'column';
  root.style.gap = '8px';

  let lastDeficits = [];
  let lastActionLabel = '';
  let selectedPartIdx = -1;

  function formatDeficitSummary(deficits) {
    return deficits.map((d) => `${d.symbol}: need ${formatMassKg(d.missingKg)} more`).join(', ');
  }

  function render() {
    root.replaceChildren();
    const assembly = bridge.getAssembly();
    const caps = bridge.getCapabilities();
    const invSnap = inventory.snapshot();
    const catalog = bridge.getCatalogChoices();

    const header = el('h2', '', 'Workshop Fabricator');
    const backBtn = el('button', 'btn', '← Fly Probe');
    backBtn.id = 'btn-close-workshop';
    backBtn.dataset.testid = 'close-workshop';
    backBtn.addEventListener('click', () => onReturnToFlight?.());
    header.append(backBtn);
    root.append(header);

    // Probe summary + live physics test
    const summary = el('div', 'ws-card');
    summary.append(
      el('div', 'item-sub', `Parts: ${assembly.parts.length} · Mass: ${formatMassKg(caps.totalMassKg)}`),
      el('div', 'item-sub', `Thrust: ${(caps.thrustN / 1000).toFixed(0)} kN · Mine: ${caps.miningRateKgS.toFixed(0)} kg/s`),
      el('div', 'item-sub', `Cargo: ${formatMassKg(invSnap.totalMassKg)} / ${formatMassKg(invSnap.maxCapacityKg)}`)
    );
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
    root.append(summary);

    // Deficit block feedback banner
    if (lastDeficits.length > 0) {
      const defBox = el('div', 'deficit-banner', `BLOCKED (${lastActionLabel}): ${formatDeficitSummary(lastDeficits)}`);
      defBox.id = 'ws-deficit-banner';
      defBox.dataset.testid = 'ws-deficit-banner';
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

    // Buildable VNProbe Blueprints (resource-gated!)
    root.append(el('h3', '', 'Fabricate Blueprint Modules'));
    const bpList = el('div', 'list-scroll');
    bpList.style.maxHeight = '230px';
    for (const bp of catalog.blueprints) {
      const preview = bridge.previewBlueprintCost(bp.id);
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
    root.append(bpList);

    // Custom Primitive / Wings3D Part Builder
    root.append(el('h3', '', 'Custom Workshop Part'));
    const customCard = el('div', 'ws-card');
    const row1 = el('div', 'field-row');
    const shapeSel = el('select');
    shapeSel.setAttribute('aria-label', 'Shape');
    for (const s of catalog.shapes) {
      const opt = el('option', '', s);
      opt.value = s;
      shapeSel.append(opt);
    }
    const matSel = el('select');
    matSel.setAttribute('aria-label', 'Material');
    for (const m of catalog.materials) {
      const opt = el('option', '', m.key);
      opt.value = m.key;
      matSel.append(opt);
    }
    row1.append(shapeSel, matSel);
    const addRow = el('div', 'btn-row');
    const addPrimBtn = el('button', 'btn', '+ Add Primitive');
    addPrimBtn.dataset.testid = 'ws-add-primitive';
    addPrimBtn.addEventListener('click', () => {
      const res = bridge.tryAddPrimitive({
        shape: shapeSel.value,
        material: matSel.value,
        scale: [0.22, 0.22, 0.22],
        pos: [(Math.random() - 0.5) * 1.4, 0.65, (Math.random() - 0.5) * 1.0]
      });
      if (!res.ok) {
        lastDeficits = res.deficits || [];
        lastActionLabel = `${matSel.value} ${shapeSel.value}`;
        showToast(`Blocked: ${formatDeficitSummary(lastDeficits)}`, 'error', 5000);
      } else {
        lastDeficits = [];
        showToast(`Added ${matSel.value} ${shapeSel.value}`, 'success');
      }
      render();
    });
    const addWingsBtn = el('button', 'btn', '+ Wings3D Hull');
    addWingsBtn.dataset.testid = 'ws-add-wings';
    addWingsBtn.addEventListener('click', () => {
      const res = bridge.tryAddWingsPrimitive({
        kind: 'Icosahedron',
        material: matSel.value,
        scale: [0.24, 0.24, 0.24]
      });
      if (!res.ok) {
        lastDeficits = res.deficits || [];
        lastActionLabel = `${matSel.value} Wings3D`;
        showToast(`Blocked: ${formatDeficitSummary(lastDeficits)}`, 'error', 5000);
      } else {
        lastDeficits = [];
        showToast(`Added ${matSel.value} Wings3D hull mesh`, 'success');
      }
      render();
    });
    addRow.append(addPrimBtn, addWingsBtn);
    customCard.append(row1, addRow);
    root.append(customCard);

    // Installed Parts List (with 85% recycle refund)
    root.append(el('h3', '', `Installed Parts (${assembly.parts.length})`));
    const pList = el('div', 'list-scroll');
    pList.style.maxHeight = '140px';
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
          showToast(`Recycled ${p.name} (+${formatMassKg(res.refundedKg || 0)})`, 'success');
        }
        render();
      });
      row.addEventListener('click', () => {
        selectedPartIdx = idx;
        render();
      });
      row.append(info, delBtn);
      pList.append(row);
    });
    root.append(pList);
  }

  return Object.freeze({
    el: root,
    render,
    getSelectedPartIndex: () => selectedPartIdx
  });
}
