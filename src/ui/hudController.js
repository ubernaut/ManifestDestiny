// Safe DOM HUD controller (zero innerHTML). Renders phase-appropriate overlays
// across BIG_BANG, GALAXY_SELECT, NEBULAR_GENESIS, SYSTEM_PREVIEW, PROBE_PLAY,
// and hosts the Workshop fabricator panel in WORKSHOP_BUILD.
import { createTouchFlightPad } from './touchFlightPad.js';
import { GAME_PHASES } from '../core/gameStateMachine.js';
import { formatSiLengthM } from '@ulg/src/runtime/unified/workshopUrlState.js';
import { formatMassKg } from '../sim/resourceEconomy.js';
import { isSolidLandableBody } from '../sim/solarSystemSim.js';
import { classifyBodyHabitableZone, computeBodyDynamicalMetrics, computeBodyEnergyBalance, computeHabitableZoneAu, computeJeansAtmosphericRetention, computeStellarPreviewMetrics, detectOrbitalResonances } from '../core/orbitalTelemetry.js';
import { computeWienPeakNm, drawOrbitalSpectrograph } from './spectrographCanvas.js';
import { drawInteriorCrossSection, formatCentralPressureGpa } from './interiorCanvas.js';
import {
  filterSystemBodies,
  formatAtmosphereEntryBrief,
  formatBodyClassLabel,
  formatBodyDynamicsLine,
  formatBodyOrbitLabel,
  formatCargoBayRatioLine,
  formatColonyMetricsLines,
  formatFleetReadout,
  formatFleetTooltip,
  formatGalaxyMorphologyLabel,
  formatGalaxySettleLabel,
  formatHabitableZoneRange,
  formatHohmannTimeShort,
  formatIsotopeLine,
  formatNebularStageLine,
  formatNebularStatsLine,
  formatNebularStatsTooltip,
  formatOrbitalDisplay,
  formatPeerSyncTooltip,
  formatPreLandingEntryTooltip,
  formatProbePowerLine,
  formatProbeTargetLine,
  formatProbeTargetTooltip,
  formatProbeThermalDisplay,
  formatRemotePeerSubLabel,
  formatSphStatusLine,
  formatStarArchAndSnowLine,
  formatStarArchLabel,
  formatStarEvolutionTooltip,
  formatStarGalacticAndHzLine,
  formatStarMassLumLine,
  formatStarSpectralCode,
  formatStarSpectralSummary,
  formatSurfaceActivityLine,
  formatSurfaceLaunchTooltip,
  formatSurfacePressureLine,
  formatSurfaceSiteLine,
  formatSurfaceStatusLine,
  formatTectonicsSummaryLine,
  getMobilePanelTabSpec,
  sortStarCatalog
} from './hudFormatters.js';

export {
  filterSystemBodies,
  formatAtmosphereEntryBrief,
  formatBodyClassLabel,
  formatBodyDynamicsLine,
  formatBodyOrbitLabel,
  formatCargoBayRatioLine,
  formatColonyMetricsLines,
  formatFleetReadout,
  formatFleetTooltip,
  formatGalaxyMorphologyLabel,
  formatGalaxySettleLabel,
  formatHabitableZoneRange,
  formatHohmannTimeShort,
  formatIsotopeLine,
  formatNebularStageLine,
  formatNebularStatsLine,
  formatNebularStatsTooltip,
  formatOrbitalDisplay,
  formatPeerSyncTooltip,
  formatPreLandingEntryTooltip,
  formatProbePowerLine,
  formatProbeTargetLine,
  formatProbeTargetTooltip,
  formatProbeThermalDisplay,
  formatRemotePeerSubLabel,
  formatSphStatusLine,
  formatStarArchAndSnowLine,
  formatStarArchLabel,
  formatStarEvolutionTooltip,
  formatStarGalacticAndHzLine,
  formatStarMassLumLine,
  formatStarSpectralCode,
  formatStarSpectralSummary,
  formatSurfaceActivityLine,
  formatSurfaceLaunchTooltip,
  formatSurfacePressureLine,
  formatSurfaceSiteLine,
  formatSurfaceStatusLine,
  formatTectonicsSummaryLine,
  getMobilePanelTabSpec,
  sortStarCatalog
};

function el(tag, className = '', text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== '') node.textContent = text;
  return node;
}

function scrollSelectedIntoList(listEl, selectedBtn) {
  if (!listEl || !selectedBtn) return;
  const applyScroll = () => {
    if (!listEl.clientHeight) return;
    const listRect = listEl.getBoundingClientRect();
    const btnRect = selectedBtn.getBoundingClientRect();
    const top = (btnRect.top - listRect.top) + listEl.scrollTop;
    const bottom = top + btnRect.height;
    const viewTop = listEl.scrollTop;
    const viewBottom = viewTop + listEl.clientHeight;
    if (top < viewTop) {
      listEl.scrollTop = Math.max(0, top - 4);
    } else if (bottom > viewBottom) {
      listEl.scrollTop = Math.max(0, bottom - listEl.clientHeight + 4);
    }
  };
  if (listEl.isConnected && listEl.clientHeight > 0) applyScroll();
  else requestAnimationFrame(applyScroll);
}

function instrument(height) {
  const canvas = el('canvas', 'instrument');
  canvas.width = 512;
  canvas.height = 2 * height;
  canvas.role = 'img';
  return canvas;
}

function appendIsotopeLine(parentEl, inventorySnap) {
  const iso = formatIsotopeLine(inventorySnap);
  if (!iso) return;
  const line = el('div', 'item-sub', iso.text);
  line.style.fontSize = '9.5px';
  line.style.whiteSpace = 'nowrap';
  line.style.overflow = 'hidden';
  line.style.textOverflow = 'ellipsis';
  line.title = iso.title;
  line.dataset.testid = 'cargo-isotopes';
  parentEl.append(line);
}

function makeMetric(label, valueId, initialText = '—') {
  const wrap = el('div', 'metric-item');
  const lbl = el('span', 'metric-label', label);
  const val = el('span', 'metric-val', initialText);
  val.id = valueId;
  wrap.append(lbl, val);
  return wrap;
}

export function createHudController({
  rootEl,
  workshopMountEl,
  callbacks
}) {
  rootEl.replaceChildren();

  const topbar = el('header', 'hud-topbar');
  const brand = el('div', 'brand-pill hud-interactive');
  brand.append(el('span', 'brand-title', 'Manifest Destiny'));
  const phaseBadge = el('span', 'phase-badge', 'BIG BANG');
  phaseBadge.id = 'md-phase-badge';
  brand.append(phaseBadge);

  const telemetry = el('div', 'telemetry-pill');
  const tGroup = el('div', 'telemetry-group');
  tGroup.append(
    makeMetric('Cosmic Time', 'md-metric-age', '0.00 Gyr'),
    makeMetric('CMB Temp', 'md-metric-cmb', '3000 K'),
    makeMetric('40-OOM Scale', 'md-metric-scale', '10²⁵ m'),
    makeMetric('Regime', 'md-metric-regime', 'Cosmic Web')
  );
  telemetry.append(tGroup);

  const netPill = el('div', 'net-pill hud-interactive');
  const netDot = el('span', 'net-dot');
  netDot.id = 'md-net-dot';
  const netText = el('button', 'metric-val', 'PeerCompute: init');
  netText.id = 'md-net-status';
  netText.dataset.testid = 'net-sync-btn';
  netText.title = 'Click to force PeerCompute mesh sync';
  netText.style.fontFamily = 'var(--mono)';
  netText.style.fontSize = '10.5px';
  netText.style.cursor = 'pointer';
  netText.addEventListener('click', () => callbacks.onForceMeshSync?.());
  const inviteBtn = el('button', 'btn', 'Invite');
  inviteBtn.dataset.testid = 'copy-invite';
  inviteBtn.style.padding = '3px 7px';
  inviteBtn.style.fontSize = '10px';
  inviteBtn.addEventListener('click', () => {
    if (meshPopover.classList.contains('hidden')) {
      setMeshPopoverVisible(true);
      copyRoomLink();
    } else {
      setMeshPopoverVisible(false);
    }
  });
  const meshPopover = el('div', 'mesh-popover hidden');
  meshPopover.dataset.testid = 'mesh-popover';
  const meshHead = el('div', '');
  meshHead.style.display = 'flex';
  meshHead.style.justifyContent = 'space-between';
  meshHead.style.alignItems = 'center';
  const meshTitle = el('span', 'metric-val', 'PeerCompute Mesh');
  meshTitle.style.fontSize = '11px';
  const meshCloseBtn = el('button', 'btn', '×');
  meshCloseBtn.dataset.testid = 'mesh-popover-close';
  meshCloseBtn.style.padding = '1px 6px';
  meshCloseBtn.style.fontSize = '11px';
  meshCloseBtn.addEventListener('click', () => setMeshPopoverVisible(false));
  meshHead.append(meshTitle, meshCloseBtn);
  const meshMetaEl = el('div', 'item-sub', '');
  const callsignRow = el('div', 'field-row');
  callsignRow.style.gridTemplateColumns = '1fr auto';
  const meshCallsignInput = document.createElement('input');
  meshCallsignInput.type = 'text';
  meshCallsignInput.maxLength = 24;
  meshCallsignInput.placeholder = 'Callsign...';
  meshCallsignInput.dataset.testid = 'mesh-callsign-input';
  const meshCallsignSave = el('button', 'btn primary', 'Save');
  meshCallsignSave.dataset.testid = 'mesh-callsign-save';
  meshCallsignSave.style.padding = '3px 8px';
  meshCallsignSave.style.fontSize = '10.5px';
  const doSaveCallsign = () => callbacks.onSetCallsign?.(meshCallsignInput.value);
  meshCallsignSave.addEventListener('click', doSaveCallsign);
  meshCallsignInput.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') doSaveCallsign();
  });
  callsignRow.append(meshCallsignInput, meshCallsignSave);

  const roomRow = el('div', 'field-row');
  roomRow.style.gridTemplateColumns = '1fr auto';
  const meshRoomInput = document.createElement('input');
  meshRoomInput.type = 'text';
  meshRoomInput.maxLength = 48;
  meshRoomInput.placeholder = 'Universe room...';
  meshRoomInput.dataset.testid = 'mesh-room-input';
  const meshRoomJoin = el('button', 'btn', 'Join');
  meshRoomJoin.dataset.testid = 'mesh-room-join';
  meshRoomJoin.style.padding = '3px 8px';
  meshRoomJoin.style.fontSize = '10.5px';
  const doJoinRoom = () => callbacks.onSwitchRoom?.(meshRoomInput.value);
  meshRoomJoin.addEventListener('click', doJoinRoom);
  meshRoomInput.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') doJoinRoom();
  });
  roomRow.append(meshRoomInput, meshRoomJoin);

  const meshActions = el('div', 'btn-row');
  const meshCopyBtn = el('button', 'btn', 'Copy Invite');
  meshCopyBtn.dataset.testid = 'mesh-copy-invite';
  meshCopyBtn.style.padding = '3px 7px';
  meshCopyBtn.style.fontSize = '10.5px';
  const inviteLink = el('input', 'invite-link hidden');
  inviteLink.readOnly = true;
  inviteLink.ariaLabel = 'Invite link';
  inviteLink.addEventListener('focus', () => inviteLink.select());
  const inviteStatus = el('span', 'muted');
  inviteStatus.role = 'status';
  async function copyRoomLink() {
    const result = await callbacks.onCopyInvite();
    inviteLink.value = result.link;
    inviteLink.classList.toggle('hidden', result.copied);
    inviteStatus.textContent = result.copied ? 'Invite link copied' : 'Select the link below to copy it.';
  }
  meshCopyBtn.addEventListener('click', copyRoomLink);
  const meshSyncBtn = el('button', 'btn', 'Sync Now');
  meshSyncBtn.dataset.testid = 'mesh-force-sync';
  meshSyncBtn.style.padding = '3px 7px';
  meshSyncBtn.style.fontSize = '10.5px';
  meshSyncBtn.addEventListener('click', () => callbacks.onForceMeshSync?.());
  meshActions.append(meshCopyBtn, meshSyncBtn);
  meshCallsignInput.ariaLabel = 'Callsign';
  meshRoomInput.ariaLabel = 'Universe room';
  meshCloseBtn.ariaLabel = 'Close invitation';
  inviteBtn.ariaExpanded = 'false';
  meshPopover.append(meshHead, meshMetaEl, callsignRow, roomRow, meshActions, inviteStatus, inviteLink);

  function setMeshPopoverVisible(visible) {
    const show = Boolean(visible);
    const hadFocus = meshPopover.contains(document.activeElement);
    meshPopover.classList.toggle('hidden', !show);
    inviteBtn.ariaExpanded = String(show);
    if (show) {
      callbacks.onOverlayOpen();
      setMissionPopoverVisible(false);
      meshCloseBtn.focus({ preventScroll: true });
    } else if (hadFocus) inviteBtn.focus({ preventScroll: true });
    if (show && lastNetSnap) {
      meshCallsignInput.value = lastNetSnap.callsign || '';
      meshRoomInput.value = lastNetSnap.roomId || '';
      meshMetaEl.textContent = `${lastNetSnap.transportMode} · ${lastNetSnap.activePeerCount} online · Sync #${lastNetSnap.syncCount || 0}`;
    }
  }
  const muteBtn = el('button', 'btn', '🔊');
  muteBtn.dataset.testid = 'toggle-mute';
  muteBtn.style.padding = '3px 7px';
  muteBtn.style.fontSize = '10px';
  muteBtn.setAttribute('aria-label', 'Toggle sound');
  muteBtn.ariaPressed = 'false';
  muteBtn.addEventListener('click', () => {
    const nextMuted = callbacks.onToggleMute?.();
    muteBtn.ariaPressed = String(nextMuted);
    muteBtn.textContent = nextMuted ? '🔇' : '🔊';
  });
  const resetBtn = el('button', 'btn danger', 'Reset');
  resetBtn.dataset.testid = 'reset-save';
  resetBtn.style.padding = '3px 7px';
  resetBtn.style.fontSize = '10px';
  resetBtn.addEventListener('click', () => callbacks.onResetSave?.());
  const helpBtn = el('button', 'btn', '?');
  helpBtn.dataset.testid = 'open-help';
  helpBtn.style.padding = '3px 7px';
  helpBtn.style.fontSize = '10px';
  helpBtn.setAttribute('aria-label', 'Open controls and physics guide');
  helpBtn.addEventListener('click', () => toggleHelpModal());
  netPill.append(netDot, netText, inviteBtn, muteBtn, helpBtn, resetBtn, meshPopover);
  topbar.append(brand, telemetry, netPill);

  const middle = el('div', 'hud-middle');

  const bigBangCard = el('section', 'bigbang-banner hud-interactive');
  bigBangCard.id = 'panel-bigbang';
  bigBangCard.append(
    el('div', 'eyebrow', 'Manifest Destiny'),
    el('h1', '', 'The first galaxies'),
    el('p', 'intro', 'Watch the universe cool or skip ahead to choose a star and build a probe.')
  );
  const bbClock = el('div', 'bigbang-clock', '0.000 Gyr');
  bbClock.id = 'md-bb-clock';
  const bbSub = el('p', 'muted', 'Flat ΛCDM Friedmann expansion & ULG2 FLRW 3D-FFT TreePM structure cooling from recombination (z = 1100) to 16.0 Gyr.');
  bbSub.id = 'md-bb-sub';
  const bbTrack = el('div', 'progress-track');
  const bbFill = el('div', 'progress-fill');
  bbFill.id = 'md-bb-fill';
  bbTrack.append(bbFill);
  const bbSkip = el('button', 'btn primary', 'Skip to galaxy selection  →');
  bbSkip.id = 'btn-skip-bigbang';
  bbSkip.dataset.testid = 'skip-bigbang';
  bbSkip.addEventListener('click', () => callbacks.onSkipBigBang?.());
  bigBangCard.append(bbClock, bbSub, bbTrack, bbSkip);

  const leftPanel = el('aside', 'side-panel hud-interactive hidden');
  leftPanel.id = 'panel-left';
  const rightPanel = el('aside', 'side-panel hud-interactive hidden');
  rightPanel.id = 'panel-right';

  const nebularCard = el('section', 'bigbang-banner hud-interactive hidden');
  nebularCard.id = 'panel-nebular';
  const nebTitle = el('h1', '', 'Nebular Genesis');
  nebTitle.id = 'md-neb-title';
  nebTitle.style.fontSize = '15px';
  const nebStage = el('p', 'muted', 'Disk Collapse & Viscous Heating');
  nebStage.id = 'md-neb-stage';
  const nebTrack = el('div', 'progress-track');
  const nebFill = el('div', 'progress-fill');
  nebFill.id = 'md-neb-fill';
  nebTrack.append(nebFill);
  const nebStats = el('p', 'item-sub', '');
  nebStats.id = 'md-neb-stats';
  const nebSpeedRow = el('div', 'btn-row');
  const nebSpeedBtns = {};
  for (const sp of [
    { mult: 0, label: 'Pause' },
    { mult: 1, label: '1×' },
    { mult: 2, label: '2×' },
    { mult: 4, label: '4×' }
  ]) {
    const sb = el('button', `btn${sp.mult === 1 ? ' primary' : ''}`, sp.label);
    sb.dataset.testid = `neb-speed-${sp.mult}`;
    sb.style.padding = '4px 6px';
    sb.style.fontSize = '10.5px';
    sb.addEventListener('click', () => {
      callbacks.onSetNebulaSpeed?.(sp.mult);
      for (const [m, node] of Object.entries(nebSpeedBtns)) {
        node.classList.toggle('primary', Number(m) === sp.mult);
      }
    });
    nebSpeedBtns[sp.mult] = sb;
    nebSpeedRow.append(sb);
  }
  const nebBtns = el('div', 'btn-row');
  const nebFast = el('button', 'btn primary', 'Finish Genesis');
  nebFast.id = 'btn-neb-complete';
  nebFast.dataset.testid = 'neb-complete';
  nebFast.addEventListener('click', () => callbacks.onCompleteNebula?.());
  const nebBack = el('button', 'btn', 'Back to Galaxy');
  nebBack.id = 'btn-neb-back';
  nebBack.dataset.testid = 'neb-back-galaxy';
  nebBack.addEventListener('click', () => callbacks.onBackToGalaxy?.());
  nebBtns.append(nebFast, nebBack);
  nebularCard.append(el('div', 'eyebrow', 'Nebular genesis'), nebTitle, nebStage, nebTrack, nebStats, nebSpeedRow, nebBtns);

  middle.append(bigBangCard, leftPanel, nebularCard, rightPanel);

  const bottom = el('footer', 'hud-bottom');
  const scaleLadder = el('div', 'scale-ladder hud-interactive');
  scaleLadder.dataset.testid = 'scale-ladder';
  const LADDER_STOPS = [
    { id: 'probe', label: '4 m Probe', title: '4 m VNProbe & Workshop Bench (~10¹ m)' },
    { id: 'planet', label: 'Planet', title: 'Planetary Horizon (~10⁷ m)' },
    { id: 'system', label: 'System AU', title: 'Solar System Span (~10¹² m / AU)' },
    { id: 'galaxy', label: 'Galaxy kpc', title: 'Spiral Galaxy Disk (~10²¹ m / kpc)' },
    { id: 'web', label: 'Cosmic Web', title: 'Observable Cosmic Web (~10²⁵ m / 240 Mpc)' }
  ];
  const ladderBtns = {};
  for (const st of LADDER_STOPS) {
    const b = el('button', 'scale-pill', st.label);
    b.title = st.title;
    b.dataset.testid = `scale-stop-${st.id}`;
    b.addEventListener('click', () => callbacks.onScaleJump?.(st.id));
    ladderBtns[st.id] = b;
    scaleLadder.append(b);
  }
  const missionWrap = el('div', 'mission-wrap hud-interactive');
  const missionBtn = el('button', 'mission-pill');
  missionBtn.type = 'button';
  missionBtn.dataset.testid = 'mission-pill';
  const missionBadge = el('span', 'mission-badge', '0/9');
  const missionText = el('span', '', 'Reach 16.0 Gyr Universe');
  missionBtn.append(missionBadge, missionText);
  const missionPopover = el('div', 'mission-popover hidden');
  missionPopover.dataset.testid = 'mission-popover';
  function setMissionPopoverVisible(show) {
    missionBtn.ariaExpanded = String(show);
    missionPopover.classList.toggle('hidden', !show);
    if (show) {
      callbacks.onOverlayOpen();
      setMeshPopoverVisible(false);
    }
  }
  missionBtn.ariaExpanded = 'false';
  missionBtn.addEventListener('click', () => setMissionPopoverVisible(missionPopover.classList.contains('hidden')));
  document.addEventListener('pointerdown', event => {
    if (!missionWrap.contains(event.target)) setMissionPopoverVisible(false);
    if (!netPill.contains(event.target)) setMeshPopoverVisible(false);
  });
  missionWrap.append(missionBtn, missionPopover);
  const hint = el('div', 'control-hint', 'Drag: Orbit · Wheel: Zoom · Click: Select Body');
  hint.id = 'md-control-hint';
  const toastEl = el('div', 'toast hidden', '');
  toastEl.id = 'md-toast';
  toastEl.role = 'status';
  bottom.append(scaleLadder, missionWrap, hint);

  const flightPad = createTouchFlightPad(callbacks);

  // Help / Controls & Physics Manual Modal
  const helpBackdrop = el('dialog', 'help-modal-backdrop hud-interactive hidden');
  helpBackdrop.id = 'md-help-modal';
  helpBackdrop.dataset.testid = 'help-modal';
  const helpCard = el('div', 'help-modal');
  const helpHead = el('h2', '', 'Flight manual');
  helpBackdrop.ariaLabel = 'Flight manual';
  const helpClose = el('button', 'btn', 'Close');
  helpClose.dataset.testid = 'close-help';
  helpClose.addEventListener('click', () => setHelpVisible(false));
  helpHead.append(helpClose);
  const sections = [
    ['Start exploring', 'Choose a galaxy, then select a star in the sky or catalog. Simulate the star system and finish genesis. Choose a solid world to land on, or deploy a probe in orbit.'],
    ['Look around', 'Drag to orbit. Pinch or scroll to zoom. Use the scale buttons to return to a wider view. On a phone, 3D View hides the drawer. Open the objectives at the bottom for your next step.'],
    ['Survey a planet', 'Filter by Solid for landing sites, Rich for resources or HZ for the habitable zone. Focus a world to inspect its geology. Choose a landing site in the Inspector before descending.'],
    ['Fly in space', 'Fly with WASD or the arrows. Use Space and C for altitude, Q and E to turn, Shift to boost and X to brake. Right-drag or press V to look around. F switches the camera. G returns to the galaxy.'],
    ['Land and drill', 'W and S move, A and D turn, Q and E strafe. Use Space and C to change altitude. Press L to land or hover. Select an outcrop to navigate there, or Shift-click or double-click the ground to set a waypoint.'],
    ['Build and replicate', 'Press H to harvest or drill. Open the Workshop with B. Select a part on the ship to edit it. Undo with Ctrl+Z, redo with Ctrl+Y and recycle with Delete. Collect missing elements to build a child probe.'],
    ['Get unstuck', 'Escape closes an overlay, deselects a part or cancels autopilot. Press ? to reopen this manual. Invite lets you copy a room link and change your callsign.']
  ];
  helpCard.append(helpHead);
  for (const sec of sections) {
    const box = el('div', 'ws-card');
    box.append(el('div', 'item-top', sec[0]), el('p', 'muted', sec[1]));
    helpCard.append(box);
  }
  helpBackdrop.append(helpCard);
  helpBackdrop.addEventListener('click', (ev) => {
    if (ev.target === helpBackdrop) setHelpVisible(false);
  });

  function setHelpVisible(show) {
    if (show === helpBackdrop.open) return;
    helpBackdrop.classList.toggle('hidden', !show);
    if (show) {
      setMeshPopoverVisible(false);
      setMissionPopoverVisible(false);
      callbacks.onOverlayOpen();
      helpBackdrop.showModal();
      helpCard.scrollTop = 0;
      helpClose.focus();
    } else {
      helpBackdrop.close();
    }
  }
  helpBackdrop.addEventListener('cancel', event => {
    event.preventDefault();
    setHelpVisible(false);
  });
  function toggleHelpModal() {
    setHelpVisible(!helpBackdrop.open);
  }

  let mobileTab = 'right';
  let lastMobilePhase = null;
  const mobileTabsBar = el('nav', 'mobile-panel-tabs hud-interactive hidden');
  mobileTabsBar.setAttribute('aria-label', 'HUD panel switcher');
  const mobileTabLeft = el('button', 'mobile-tab-btn', '');
  mobileTabLeft.type = 'button';
  mobileTabLeft.dataset.testid = 'mobile-tab-left';
  const mobileTabRight = el('button', 'mobile-tab-btn', '');
  mobileTabRight.type = 'button';
  mobileTabRight.dataset.testid = 'mobile-tab-right';
  const mobileTabClear = el('button', 'mobile-tab-btn', '3D View');
  mobileTabClear.type = 'button';
  mobileTabClear.dataset.testid = 'mobile-tab-clear';

  function applyMobileTabUi() {
    rootEl.dataset.mobileTab = mobileTab;
    for (const [tab, id] of [[mobileTabLeft, 'left'], [mobileTabRight, 'right'], [mobileTabClear, 'clear']]) {
      tab.classList.toggle('active', mobileTab === id);
      tab.ariaPressed = String(mobileTab === id);
    }
  }

  mobileTabLeft.addEventListener('click', () => {
    mobileTab = 'left';
    applyMobileTabUi();
  });
  mobileTabRight.addEventListener('click', () => {
    mobileTab = 'right';
    applyMobileTabUi();
  });
  mobileTabClear.addEventListener('click', () => {
    mobileTab = 'clear';
    applyMobileTabUi();
  });
  mobileTabsBar.append(mobileTabLeft, mobileTabRight, mobileTabClear);

  rootEl.append(topbar, middle, mobileTabsBar, flightPad.pad, bottom, toastEl, helpBackdrop);

  let toastTimer = null;
  function clearToast() {
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    toastEl.textContent = '';
    toastEl.className = 'toast hidden';
  }
  function showToast(message, kind = 'info', durationMs = 3800) {
    toastEl.textContent = message;
    toastEl.className = `toast ${kind}`;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.className = 'toast hidden';
    }, durationMs);
  }

  let lastRenderedPhase = null;
  let lastSelectionKey = '';
  let lastRightCargoKey = '';
  let lastLeftRebuildMs = 0;
  let lastMissionSig = '';
  let lastSysSpeed = 1;
  let starSortMode = 'default';
  let bodyFilterMode = 'all';
  let lastBodyFilterSystemId = null;
  let probeNavFilterMode = 'all';
  let lastProbeFilterSystemId = null;
  let lastNetTooltipUpdateMs = 0;
  let lastNetTooltipSig = '';
  let lastNetSnap = null;

  function renderGalaxyPanels({ galaxies, activeGalaxy, starSystems, selectedStarId, countsByGalaxy, countsBySystem, galaxySettle, colony, assays }) {
    leftPanel.replaceChildren();
    leftPanel.append(el('h2', '', '16 Gyr Spiral Galaxies'));
    const settleRow = el('div', 'btn-row');
    settleRow.style.alignItems = 'center';
    const settleBadge = el('div', 'item-sub', formatGalaxySettleLabel(galaxySettle));
    settleBadge.dataset.testid = 'galaxy-settle-status';
    settleBadge.title = 'Spiral galaxy rotation auto-freezes so individual star motes are easy to click (use Freeze/Resume to toggle)';
    settleBadge.style.color = galaxySettle?.settled ? 'var(--good)' : 'var(--accent-2)';
    settleBadge.style.flex = '1';
    settleBadge.style.whiteSpace = 'normal';
    settleBadge.style.overflow = 'hidden';
    settleBadge.style.textOverflow = 'ellipsis';
    const freezeBtn = el('button', `btn${galaxySettle?.frozen ? ' primary' : ''}`, galaxySettle?.frozen ? 'Resume' : 'Freeze');
    freezeBtn.dataset.testid = 'toggle-galaxy-freeze';
    freezeBtn.style.flex = '0 0 auto';
    freezeBtn.style.padding = '3px 8px';
    freezeBtn.style.fontSize = '10px';
    freezeBtn.addEventListener('click', () => callbacks.onToggleGalaxyFreeze?.());
    settleRow.append(settleBadge, freezeBtn);
    leftPanel.append(settleRow);
    leftPanel.append(el('p', 'muted', 'Choose a star in the sky or catalog. Double-click a star to simulate its system.'));

    const galList = el('div', 'list-scroll');
    galList.style.maxHeight = '145px';
    for (const g of galaxies) {
      const btn = el('button', `list-item${activeGalaxy?.id === g.id ? ' selected' : ''}`);
      btn.dataset.testid = `galaxy-${g.id}`;
      const pop = countsByGalaxy?.[g.id] || 0;
      const top = el('div', 'item-top');
      top.append(el('span', '', g.name), el('span', '', `${pop} online`));
      const morphLabel = formatGalaxyMorphologyLabel(g);
      const overden = Number.isFinite(Number(g.overdensity)) ? ` · δ=${Number(g.overdensity).toFixed(2)}` : '';
      btn.title = `${g.name} · ${g.morphologyLabel || morphLabel} · Halo ${g.haloMassSolar.toExponential(2)} M☉${overden}`;
      btn.append(top, el('span', 'item-sub', `${morphLabel} · ${g.haloMassSolar.toExponential(2)} M☉`));
      btn.addEventListener('click', () => callbacks.onSelectGalaxy?.(g.id));
      galList.append(btn);
    }
    leftPanel.append(galList);

    leftPanel.append(el('h3', '', `Star Systems in ${activeGalaxy?.name || 'Galaxy'}`));
    const sortRow = el('div', 'btn-row');
    const starList = el('div', 'list-scroll');
    starList.style.maxHeight = '215px';
    const renderSortedStarList = () => {
      starList.replaceChildren();
      let selectedStarBtn = null;
      for (const s of sortStarCatalog(starSystems, starSortMode)) {
        const isSel = s.id === selectedStarId;
        const btn = el('button', `list-item${isSel ? ' selected' : ''}`);
        btn.dataset.testid = `star-${s.rosterIndex}`;
        const top = el('div', 'item-top');
        const starPop = countsBySystem?.[s.id] || 0;
        const label = s.systemName || s.id;
        const pStar = s.stars?.[0] || {};
        const feH = Number(pStar.feH ?? s.metallicityFeH ?? 0);
        top.append(el('span', '', label), el('span', '', starPop > 0 ? `${starPop}★` : `${(pStar.massSolar || 1).toFixed(2)} M☉`));
        btn.append(top, el('span', 'item-sub', `${formatStarSpectralCode(s)} · ${formatStarArchLabel(s.architecture)} · [Fe/H] ${feH >= 0 ? '+' : ''}${feH.toFixed(2)}`));
        btn.addEventListener('click', () => callbacks.onSelectStar?.(s.id));
        if (isSel) selectedStarBtn = btn;
        starList.append(btn);
      }
      scrollSelectedIntoList(starList, selectedStarBtn);
    };
    for (const smOpt of [
      { id: 'default', label: 'Catalog' },
      { id: 'mass', label: 'Mass' },
      { id: 'metal', label: '[Fe/H]' },
      { id: 'multi', label: 'Multi' }
    ]) {
      const sb = el('button', `btn${starSortMode === smOpt.id ? ' primary' : ''}`, smOpt.label);
      sb.dataset.testid = `star-sort-${smOpt.id}`;
      sb.style.padding = '2px 4px';
      sb.style.fontSize = '9.5px';
      sb.addEventListener('click', () => {
        starSortMode = smOpt.id;
        for (const sib of sortRow.children) sib.classList.remove('primary');
        sb.classList.add('primary');
        renderSortedStarList();
      });
      sortRow.append(sb);
    }
    renderSortedStarList();
    leftPanel.append(sortRow, starList);

    rightPanel.replaceChildren();
    const selStar = starSystems.find((s) => s.id === selectedStarId) || starSystems[0] || null;
    rightPanel.append(el('h2', '', selStar?.systemName || 'Select a Star'));
    if (selStar) {
      const pStar = selStar.stars?.[0] || {};
      const feH = Number(pStar.feH ?? selStar.metallicityFeH ?? 0);
      const lum = Number(pStar.luminositySolar) || 0;
      const starMetrics = computeStellarPreviewMetrics(selStar);
      const evoTitle = formatStarEvolutionTooltip(starMetrics, selStar);
      const stats = el('div', 'ws-card');
      const moteLine = Number.isInteger(selStar.bodyIndex) ? `GPU Mote: #${selStar.bodyIndex} (live orbit)` : null;
      if (moteLine) stats.append(el('div', 'item-sub', moteLine));
      const massLine = el('div', 'item-sub', formatStarMassLumLine(selStar, starMetrics));
      massLine.dataset.testid = 'star-mass-lum';
      massLine.title = evoTitle;
      const archSnowLine = el('div', 'item-sub', formatStarArchAndSnowLine(selStar, starMetrics));
      archSnowLine.dataset.testid = 'star-arch-snow';
      archSnowLine.title = evoTitle;
      const galHzLine = el('div', 'item-sub', formatStarGalacticAndHzLine(selStar, starMetrics));
      galHzLine.dataset.testid = 'star-gal-hz';
      galHzLine.title = evoTitle;
      stats.append(
        el('div', 'item-sub', `Spectral: ${formatStarSpectralSummary(selStar)} (${Math.round(pStar.effectiveTempK || 5778)} K)`),
        el('div', 'item-sub', `Class: ${pStar.generationLabel || 'Main Sequence'}`),
        massLine,
        el('div', 'item-sub', `[Fe/H]: ${feH >= 0 ? '+' : ''}${feH.toFixed(2)} · C/O: ${(selStar.cToO ?? 0.55).toFixed(2)}`),
        archSnowLine,
        galHzLine
      );
      rightPanel.append(stats);
      const simBtn = el('button', 'btn primary', 'Simulate Star System  →');
      simBtn.id = 'btn-simulate-star';
      simBtn.dataset.testid = 'simulate-star';
      simBtn.addEventListener('click', () => callbacks.onSimulateStar?.(selStar.id));
      rightPanel.insertBefore(simBtn, stats);
    }
    if (colony) {
      const cCard = el('div', 'ws-card');
      cCard.dataset.testid = 'colony-kardashev-card';
      const cm = formatColonyMetricsLines(colony);
      cCard.append(
        el('h3', '', 'Von Neumann Colony'),
        el('div', 'item-top', colony.tierLabel),
        el('div', 'item-sub', `Kardashev K=${colony.kardashevIndex.toFixed(3)} · ${colony.powerLabel}`),
        el('div', 'item-sub', cm.assetsLine),
        el('div', 'item-sub', cm.worldsLine)
      );
      const sharedAssays = Object.values(assays || {})
        .sort((a, b) => (Number(b.updatedAtMs) || 0) - (Number(a.updatedAtMs) || 0))
        .slice(0, 2);
      for (const a of sharedAssays) {
        const aText = `[${a.ownerCallsign || 'peer'}] ${a.mineralName} · ${a.coordsLabel || a.biome}`;
        const aRow = el('div', 'item-sub', aText);
        aRow.style.overflow = 'hidden';
        aRow.style.textOverflow = 'ellipsis';
        aRow.style.whiteSpace = 'nowrap';
        aRow.title = aText;
        cCard.append(aRow);
      }
      rightPanel.append(cCard);
    }
  }

  function renderSystemPreviewPanels({ systemSummary, bodies, selectedBodyId, coolingProgress, claims, planetFocusMode, inspectionState, selectedLandingSiteId, sphXrayMode, systemExploredCount = 0, systemWorldCount = 0 }) {
    leftPanel.replaceChildren();
    leftPanel.append(el('h2', '', systemSummary?.systemName || 'Star System'));
    leftPanel.append(el('p', 'muted', coolingProgress < 0.99
      ? `Planets cooling from molten accretion: ${Math.round(coolingProgress * 100)}%`
      : 'System cooled & settled! Click planets to inspect SPH geology & spectrum, or back out to try another star.'));

    const hz = computeHabitableZoneAu(bodies);
    const resonances = detectOrbitalResonances(bodies);
    const surveySuffix = systemWorldCount > 0 ? ` · Surveyed ${systemExploredCount}/${systemWorldCount}` : '';
    if (hz) {
      const hzBtn = document.createElement('button');
      hzBtn.type = 'button';
      hzBtn.className = 'hz-focus-btn';
      hzBtn.dataset.testid = 'system-hz-range';
      hzBtn.textContent = `HZ: ${formatHabitableZoneRange(hz)}${surveySuffix} ⌖`;
      const lumStr = hz.totalLumSolar < 0.01 ? hz.totalLumSolar.toExponential(2) : hz.totalLumSolar.toFixed(2);
      const hzWorldCount = bodies.filter((b) => classifyBodyHabitableZone(b, hz, bodies)?.inConservativeHz).length;
      const mmrPairCount = Math.floor(Object.values(resonances).reduce((sum, arr) => sum + (Array.isArray(arr) ? arr.length : 0), 0) / 2);
      hzBtn.title = `Click to frame Habitable Zone · Kopparapu conservative HZ (Runaway–Max Greenhouse) · L = ${lumStr} L☉ · ${hzWorldCount} HZ world${hzWorldCount === 1 ? '' : 's'} · ${mmrPairCount} MMR pair${mmrPairCount === 1 ? '' : 's'}`;
      hzBtn.addEventListener('click', () => callbacks.onFocusHabitableZone?.(hz));
      leftPanel.append(hzBtn);
    } else if (systemWorldCount > 0) {
      const sLine = el('div', 'item-sub', `Surveyed ${systemExploredCount}/${systemWorldCount} worlds`);
      sLine.dataset.testid = 'system-survey-count';
      leftPanel.append(sLine);
    }

    if (systemSummary?.systemId && systemSummary.systemId !== lastBodyFilterSystemId) {
      bodyFilterMode = 'all';
      lastBodyFilterSystemId = systemSummary.systemId;
    }
    const filterRow = el('div', 'btn-row');
    const bodyList = el('div', 'list-scroll');
    bodyList.style.maxHeight = '294px';
    const renderFilteredBodyList = () => {
      bodyList.replaceChildren();
      const filtered = filterSystemBodies(bodies, bodyFilterMode, {
        hz,
        isSolidFn: isSolidLandableBody,
        classifyHzFn: classifyBodyHabitableZone
      });
      if (filtered.length === 0) {
        bodyList.append(el('div', 'muted', 'No matching worlds in this system.'));
        return;
      }
      let selectedBodyBtn = null;
      for (const b of filtered) {
        const isSel = b.id === selectedBodyId;
        const btn = el('button', `list-item${isSel ? ' selected' : ''}`);
        btn.dataset.testid = `body-${b.id}`;
        const hzClass = classifyBodyHabitableZone(b, hz, bodies);
        const top = el('div', 'item-top');
        const rightMeta = el('span', '');
        rightMeta.style.display = 'inline-flex';
        rightMeta.style.alignItems = 'center';
        rightMeta.style.gap = '5px';
        rightMeta.style.whiteSpace = 'nowrap';
        rightMeta.style.flexShrink = '0';
        if (hzClass?.inConservativeHz) {
          const badge = el('span', 'hz-badge', 'HZ');
          badge.title = `${hzClass.zoneLabel} · ${hzClass.insolationEarth.toFixed(2)} S⊕`;
          rightMeta.append(badge);
        } else if (hzClass?.inOptimisticHz) {
          const badge = el('span', 'hz-badge opt', 'HZ*');
          badge.title = `${hzClass.zoneLabel} · ${hzClass.insolationEarth.toFixed(2)} S⊕`;
          rightMeta.append(badge);
        }
        const bMmrs = !b.isStar ? (resonances[b.id] || []) : [];
        if (bMmrs.length > 0) {
          const bestB = bMmrs.reduce((acc, m) => (m.detunePct < acc.detunePct ? m : acc), bMmrs[0]);
          const mmrBadge = el('span', 'mmr-badge', bestB.ratioLabel);
          mmrBadge.title = `Mean-Motion Resonance ${bestB.ratioLabel} with ${bestB.partnerName} (${bestB.detunePct.toFixed(1)}% detune)`;
          rightMeta.append(mmrBadge);
        }
        const bDyn = !b.isStar ? computeBodyDynamicalMetrics(b, bodies) : null;
        if ((bDyn?.tidalFluxWM2 || 0) >= 0.15) {
          const tW = Number(bDyn.tidalHeatingW) || 0;
          const twStr = tW >= 1e12 ? `${(tW / 1e12).toFixed(1)} TW` : `${(tW / 1e9).toFixed(1)} GW`;
          const fluxStr = bDyn.tidalFluxWM2 >= 10 ? Math.round(bDyn.tidalFluxWM2) : bDyn.tidalFluxWM2.toFixed(2);
          const tidalBadge = el('span', 'tidal-badge', 'Tidal');
          tidalBadge.title = `Tidal Heating: ${twStr} (${fluxStr} W/m²)`;
          rightMeta.append(tidalBadge);
        }
        rightMeta.append(el('span', '', formatBodyOrbitLabel(b)));
        const nameEl = el('span', '', b.name || b.id);
        nameEl.title = b.name || b.id;
        nameEl.style.overflow = 'hidden';
        nameEl.style.textOverflow = 'ellipsis';
        nameEl.style.whiteSpace = 'nowrap';
        nameEl.style.minWidth = '0';
        top.append(nameEl, rightMeta);
        btn.append(top, el('span', 'item-sub', `${formatBodyClassLabel(b)} · ${Math.round(b.tempK || b.effectiveTempK || 250)} K`));
        btn.addEventListener('click', () => callbacks.onSelectBody?.(b.id));
        if (isSel) selectedBodyBtn = btn;
        bodyList.append(btn);
      }
      scrollSelectedIntoList(bodyList, selectedBodyBtn);
    };
    for (const bfOpt of [
      { id: 'all', label: 'All' },
      { id: 'hz', label: 'HZ' },
      { id: 'solid', label: 'Solid' },
      { id: 'rich', label: 'Rich' }
    ]) {
      const fb = el('button', `btn${bodyFilterMode === bfOpt.id ? ' primary' : ''}`, bfOpt.label);
      fb.dataset.testid = `body-filter-${bfOpt.id}`;
      fb.style.padding = '2px 4px';
      fb.style.fontSize = '9.5px';
      fb.addEventListener('click', () => {
        bodyFilterMode = bfOpt.id;
        for (const sib of filterRow.children) sib.classList.remove('primary');
        fb.classList.add('primary');
        renderFilteredBodyList();
      });
      filterRow.append(fb);
    }
    renderFilteredBodyList();
    leftPanel.append(filterRow, bodyList);

    const focusBtn = el('button', 'btn', planetFocusMode ? 'View: System Overview' : 'Focus Selected Planet');
    focusBtn.dataset.testid = 'toggle-planet-focus';
    focusBtn.addEventListener('click', () => callbacks.onTogglePlanetFocus?.());
    leftPanel.append(focusBtn);

    const spdRow = el('div', 'btn-row');
    const activeSpd = Number(lastSysSpeed) || 1;
    for (const sp of [
      { mult: 0, label: 'Pause' },
      { mult: 1, label: '1×' },
      { mult: 4, label: '4×' },
      { mult: 16, label: '16×' }
    ]) {
      const sb = el('button', `btn${Math.abs(activeSpd - sp.mult) < 0.1 ? ' primary' : ''}`, sp.label);
      sb.dataset.testid = `sys-speed-${sp.mult}`;
      sb.style.padding = '4px 5px';
      sb.style.fontSize = '10px';
      sb.addEventListener('click', () => {
        lastSysSpeed = sp.mult;
        callbacks.onSetSystemSpeed?.(sp.mult);
        for (const sib of spdRow.children) sib.classList.remove('primary');
        sb.classList.add('primary');
      });
      spdRow.append(sb);
    }
    leftPanel.append(spdRow);

    const backBtn = el('button', 'btn warn', '← Back to Galaxy (Try Another Star)');
    backBtn.id = 'btn-back-galaxy';
    backBtn.dataset.testid = 'back-to-galaxy';
    backBtn.addEventListener('click', () => callbacks.onBackToGalaxy?.());
    leftPanel.append(backBtn);

    rightPanel.replaceChildren();
    const sel = bodies.find((b) => b.id === selectedBodyId) || bodies.find((b) => !b.isStar) || bodies[0];
    rightPanel.append(el('h2', '', sel?.name || 'Inspect World'));
    if (sel) {
      const dyn = !sel.isStar ? computeBodyDynamicalMetrics(sel, bodies) : null;
      const dynLine = formatBodyDynamicsLine(dyn);
      const lockSuffix = dyn?.tidallyLocked ? ' · Locked' : '';
      const energy = !sel.isStar ? computeBodyEnergyBalance(sel, hz, bodies) : null;
      const jeans = !sel.isStar ? computeJeansAtmosphericRetention(sel) : null;
      const bodyMmrs = !sel.isStar ? (resonances[sel.id] || []) : [];
      const bestMmr = bodyMmrs.length > 0
        ? bodyMmrs.reduce((acc, m) => (m.detunePct < acc.detunePct ? m : acc), bodyMmrs[0])
        : null;
      const mmrSuffix = bestMmr ? ` · ${bestMmr.ratioLabel} MMR` : '';
      const card = el('div', 'ws-card');
      const orbitEl = el('div', 'item-sub', `Orbit: ${formatBodyOrbitLabel(sel)} · R: ${Math.round(sel.radiusKm || 0)} km${mmrSuffix}`);
      orbitEl.dataset.testid = 'inspector-orbit';
      if (bestMmr) {
        orbitEl.title = `Mean-Motion Resonance ${bestMmr.ratioLabel} with ${bestMmr.partnerName} (${bestMmr.detunePct.toFixed(1)}% detune)`;
      }
      const tempEl = el('div', 'item-sub', `Temp: ${Math.round(sel.tempK || sel.effectiveTempK || 0)} K · P: ${((sel.surfacePressurePa || 0) / 101325).toFixed(2)} atm${lockSuffix}`);
      tempEl.dataset.testid = 'inspector-temp';
      const tempTitleParts = [];
      if (energy) {
        const ghSign = energy.greenhouseDeltaK >= 0 ? '+' : '';
        tempTitleParts.push(`Surface ${Math.round(energy.surfaceTempK)} K · T_eq ${Math.round(energy.tEqK)} K · ΔT_GH ${ghSign}${Math.round(energy.greenhouseDeltaK)} K · Bond Albedo A_B=${energy.bondAlbedo.toFixed(2)}`);
      }
      if (jeans) tempTitleParts.push(jeans.summary);
      const atmoBrief = !sel.isStar ? formatAtmosphereEntryBrief(sel, inspectionState?.interior?.surfaceGravityMS2) : '';
      if (atmoBrief) tempTitleParts.push(atmoBrief);
      if (tempTitleParts.length > 0) tempEl.title = tempTitleParts.join(' · ');
      card.append(
        el('div', 'item-sub', `Class: ${formatBodyClassLabel(sel)}`),
        orbitEl,
        tempEl
      );
      if (!sel.isStar) {
        const selHz = classifyBodyHabitableZone(sel, hz, bodies);
        if (selHz) {
          const ins = selHz.insolationEarth;
          const insStr = ins >= 100 ? String(Math.round(ins)) : (ins >= 10 ? ins.toFixed(1) : ins.toFixed(2));
          const hzStatus = el('div', 'item-sub', `Insolation: ${insStr} S⊕ · ${selHz.zoneLabel}`);
          hzStatus.dataset.testid = 'inspector-hz-status';
          if (selHz.inConservativeHz) hzStatus.style.color = '#4ade80';
          else if (selHz.inOptimisticHz) hzStatus.style.color = '#6ee7b7';
          card.append(hzStatus);
        }
        if (dynLine) {
          const dynEl = el('div', 'item-sub', dynLine.text);
          dynEl.dataset.testid = 'inspector-dynamics';
          dynEl.title = dynLine.title;
          card.append(dynEl);
        }
      }
      if (sel.spectroscopy?.biosignatureBadge) {
        const bioEl = el('div', 'item-sub', sel.spectroscopy.biosignatureBadge);
        bioEl.style.overflow = 'hidden';
        bioEl.style.textOverflow = 'ellipsis';
        bioEl.style.whiteSpace = 'nowrap';
        bioEl.title = sel.spectroscopy.biosignatureBadge;
        card.append(bioEl);
      }
      rightPanel.append(card);

      // Orbital Spectrograph Canvas
      rightPanel.append(el('h3', '', 'Orbital Spectroscopy (380–1200 nm)'));
      const specCanvas = instrument(76);
      specCanvas.dataset.testid = 'orbital-spectrograph';
      const specTempK = Number(sel.tempK || sel.effectiveTempK) || 280;
      const wienNm = Math.round(computeWienPeakNm(specTempK));
      specCanvas.title = sel.isStar
        ? `Planck Photosphere Spectrum (380–1200 nm) · T_eff ${Math.round(specTempK)} K · Wien peak λ_max = ${wienNm} nm`
        : (specTempK >= 950
          ? `Reflectance + NIR Thermal Emission (380–1200 nm) · T ${Math.round(specTempK)} K · Wien peak λ_max = ${wienNm} nm`
          : `Orbital Reflectance Spectroscopy (380–1200 nm) · T ${Math.round(specTempK)} K · Thermal peak λ_max = ${(wienNm / 1000).toFixed(1)} µm`);
      specCanvas.ariaLabel = specCanvas.title;
      drawOrbitalSpectrograph(specCanvas, sel.spectroscopy, sel);
      rightPanel.append(specCanvas);

      // Interior Structure & SPH Geology Status
      if (inspectionState?.interior) {
        const intr = inspectionState.interior;
        const sphStat = formatSphStatusLine(inspectionState);
        const iCard = el('div', 'ws-card');
        iCard.dataset.testid = 'sph-status-card';
        iCard.title = jeans ? `${sphStat.title} · ${jeans.summary}` : sphStat.title;
        iCard.append(
          el('div', 'item-sub', sphStat.text),
          el('div', 'item-sub', `Core ${Math.round(intr.layers.coreFrac * 100)}% · Mantle ${Math.round(intr.layers.mantleFrac * 100)}% · Crust/Ice ${Math.round(intr.layers.crustOceanFrac * 100)}%`),
          el('div', 'item-sub', `P_c: ${formatCentralPressureGpa(intr.centralPressureGpa)} · Dynamo: ${intr.dynamoActive ? 'Active' : 'Weak'}`)
        );
        rightPanel.append(iCard);

        const intCanvas = instrument(118);
        intCanvas.dataset.testid = 'interior-cutaway';
        intCanvas.title = sphStat.title;
        intCanvas.ariaLabel = intCanvas.title;
        drawInteriorCrossSection(intCanvas, intr, sel);
        rightPanel.append(intCanvas);
      }

      if (sel.elementalProfile?.topElements?.length) {
        const heading = sel.elementalProfile.extractionLabel
          ? `Harvestable · ${sel.elementalProfile.extractionLabel} (${(sel.elementalProfile.orbitalRateMultiplier || 1).toFixed(1)}×)`
          : 'Harvestable Elements (Mass %)';
        rightPanel.append(el('h3', '', heading));
        const grid = el('div', 'elem-grid');
        for (const item of sel.elementalProfile.topElements) {
          const chip = el('div', 'elem-chip');
          chip.append(el('span', '', item.symbol), el('span', '', `${(item.fraction * 100).toFixed(1)}%`));
          grid.append(chip);
        }
        rightPanel.append(grid);
      }

      if (inspectionState?.geology) {
        const geo = inspectionState.geology;
        const tec = formatTectonicsSummaryLine(geo);
        const tecEl = el('div', 'item-sub', tec.text);
        tecEl.title = tec.title;
        const gCard = el('div', 'ws-card');
        gCard.dataset.testid = 'geology-minerals-card';
        gCard.append(
          el('h3', '', 'SPH Tectonics, Volcanism & Minerals'),
          tecEl,
          el('div', 'item-sub', `Diff: ${Math.round((geo.differentiationIndex || 0) * 100)}% · Flux: ${geo.volcanicFluxTW} TW · Ocean: ${Math.round((geo.oceanFrac || 0) * 100)}%`)
        );
        if (geo.minerals?.length) {
          const mGrid = el('div', 'elem-grid');
          for (const min of geo.minerals.slice(0, 4)) {
            const chip = el('div', 'elem-chip');
            chip.title = `${min.name} (${min.formula}) → ${min.workshopMaterials.join(', ')}`;
            chip.append(el('span', '', min.name.split(' ')[0]), el('span', '', `${Math.round(min.fraction * 100)}%`));
            mGrid.append(chip);
          }
          gCard.append(mGrid);
        }
        if (geo.workshopMaterials?.length) {
          const matEl = el('div', 'item-sub', `Workshop Mat: ${geo.workshopMaterials.slice(0, 5).join(' · ')}`);
          matEl.title = `All SPH-derived Workshop materials: ${geo.workshopMaterials.join(', ')}`;
          gCard.append(matEl);
        }
        if (inspectionState?.sphReady) {
          const sphRow = el('div', 'btn-row');
          const xrayBtn = el('button', `btn${sphXrayMode ? ' primary' : ''}`, sphXrayMode ? 'Hide 3D X-Ray' : 'SPH 3D X-Ray');
          xrayBtn.dataset.testid = 'toggle-sph-xray';
          xrayBtn.style.padding = '4px 6px';
          xrayBtn.style.fontSize = '10px';
          xrayBtn.addEventListener('click', () => callbacks.onToggleSphXray?.());
          const replayBtn = el('button', 'btn', inspectionState.replaying ? 'Replaying...' : 'Replay SPH');
          replayBtn.dataset.testid = 'replay-sph-genesis';
          replayBtn.style.padding = '4px 6px';
          replayBtn.style.fontSize = '10px';
          replayBtn.addEventListener('click', () => callbacks.onReplaySphGenesis?.());
          sphRow.append(xrayBtn, replayBtn);
          gCard.append(sphRow);
        }
        if (geo.landingSites?.length && isSolidLandableBody(sel)) {
          gCard.append(el('h3', '', 'SPH Landing Sites'));
          for (const site of geo.landingSites) {
            const active = selectedLandingSiteId === site.id || (!selectedLandingSiteId && site === geo.landingSites[0]);
            const sBtn = el('button', `list-item${active ? ' selected' : ''}`);
            sBtn.dataset.testid = `site-${site.id}`;
            sBtn.style.padding = '4px 6px';
            sBtn.append(
              el('div', 'item-top', site.name),
              el('div', 'item-sub', `${site.biome} · ${site.latDeg.toFixed(0)}°, ${site.lonDeg.toFixed(0)}°`)
            );
            sBtn.addEventListener('click', () => callbacks.onSelectLandingSite?.(site.id));
            gCard.append(sBtn);
          }
        }
        rightPanel.append(gCard);
      }

      const claim = claims?.[systemSummary?.systemId];
      if (claim) {
        rightPanel.append(el('p', 'muted', `Claimed by ${claim.ownerCallsign || claim.ownerPeerId}`));
      }

      const isSolidWorld = isSolidLandableBody(sel);
      const ctaBar = el('div', 'btn-row system-cta-bar');
      const deployBtn = el('button', 'btn primary', 'Deploy VNProbe');
      deployBtn.id = 'btn-deploy-probe';
      deployBtn.dataset.testid = 'deploy-probe';
      deployBtn.addEventListener('click', () => callbacks.onDeployProbe?.(sel.id));
      ctaBar.append(deployBtn);
      if (isSolidWorld) {
        const landBtn = el('button', 'btn warn', 'Deploy & Land');
        landBtn.dataset.testid = 'deploy-and-land';
        landBtn.title = formatPreLandingEntryTooltip(sel, { gravityMS2: inspectionState?.interior?.surfaceGravityMS2 });
        landBtn.addEventListener('click', () => callbacks.onLandOnPlanet?.(sel.id, selectedLandingSiteId));
        ctaBar.append(landBtn);
      }
      rightPanel.append(ctaBar);
    }
  }

  function makeCommsCard(commsList = []) {
    const card = el('div', 'ws-card');
    card.append(el('h3', '', 'Mesh Comms & Ping'));
    const log = el('div', 'list-scroll');
    log.dataset.testid = 'comms-log';
    log.style.maxHeight = '66px';
    const tail = (commsList || []).slice(-4);
    if (tail.length === 0) {
      log.append(el('div', 'item-sub', 'No messages yet on this mesh.'));
    } else {
      for (const m of tail) {
        log.append(el('div', 'item-sub', `[${m.callsign || 'peer'}] ${m.kind === 'ping' ? 'PING: ' : ''}${m.text}`));
      }
    }
    const row = el('div', 'field-row');
    row.style.gridTemplateColumns = '1fr auto auto';
    const input = document.createElement('input');
    input.type = 'text';
    input.ariaLabel = 'Chat message';
    input.placeholder = 'Hail mesh...';
    input.maxLength = 120;
    input.dataset.testid = 'comms-input';
    const sendBtn = el('button', 'btn', 'Send');
    sendBtn.dataset.testid = 'comms-send';
    sendBtn.style.padding = '3px 7px';
    sendBtn.style.fontSize = '10px';
    const doSend = () => {
      const txt = input.value.trim();
      if (!txt) return;
      callbacks.onSendComms?.(txt);
      input.value = '';
    };
    sendBtn.addEventListener('click', doSend);
    input.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') doSend();
    });
    const pingBtn = el('button', 'btn primary', 'Ping');
    pingBtn.dataset.testid = 'send-ping';
    pingBtn.style.padding = '3px 7px';
    pingBtn.style.fontSize = '10px';
    pingBtn.addEventListener('click', () => callbacks.onSendPing?.());
    row.append(input, sendBtn, pingBtn);
    card.append(log, row);
    return card;
  }

  function renderProbePanels({ bodies, selectedBodyId, probeState, capabilities, inventorySnap, structures, systemId, peerCount, remotePeers, fleetSummary, followProbeCamera, comms, targetRangeLabel, orbitalTelemetry, localSolarFluxWM2, probeThermal, propulsionBudget, hohmannTransfer, solarRadiationAccel, eclipse, orbitEclipse, rebuildLeft = true, rebuildRight = true }) {
    if (rebuildLeft) {
      leftPanel.replaceChildren();
    leftPanel.append(el('h2', '', 'VNProbe Flight'));
    const stats = el('div', 'ws-card');
    const selBody = (bodies || []).find((b) => b.id === (probeState?.targetBodyId || selectedBodyId));
    const dvStr = propulsionBudget ? ` · Δv ${(propulsionBudget.deltaVMS / 1000).toFixed(1)} km/s` : '';
    const massLine = el('div', 'item-sub', `${formatMassKg(capabilities?.totalMassKg || 0)} · ${((capabilities?.thrustN || 0) / 1000).toFixed(0)} kN${dvStr}`);
    massLine.id = 'md-probe-live-mass';
    const powerLine = el('div', 'item-sub', formatProbePowerLine(capabilities, probeState));
    powerLine.id = 'md-probe-live-power';
    const thermalDisp = formatProbeThermalDisplay(localSolarFluxWM2, probeThermal, solarRadiationAccel, eclipse);
    const thermalLine = el('div', 'item-sub', thermalDisp.text);
    thermalLine.id = 'md-probe-live-thermal';
    thermalLine.title = thermalDisp.title;
    thermalLine.style.color = thermalDisp.color;
    thermalLine.dataset.testid = 'probe-thermal-readout';
    const selProf = selBody?.elementalProfile || null;
    const effMult = selProf?.orbitalRateMultiplier || 1;
    const mineLine = el(
      'div',
      'item-sub',
      selProf
        ? `${selProf.extractionLabel} · ${Math.round((capabilities?.miningRateKgS || 0) * effMult)} kg/s (${effMult.toFixed(1)}×)`
        : `Mine Rate: ${(capabilities?.miningRateKgS || 0).toFixed(0)} kg/s`
    );
    mineLine.id = 'md-probe-live-mine';
    mineLine.dataset.testid = 'probe-harvest-mode';
    const fleetLine = el('div', 'item-sub', formatFleetReadout(fleetSummary));
    fleetLine.id = 'md-probe-live-fleet';
    fleetLine.title = formatFleetTooltip(fleetSummary, bodies);
    fleetLine.dataset.testid = 'probe-fleet-readout';
    stats.append(
      massLine,
      powerLine,
      thermalLine,
      mineLine,
      el('div', 'item-sub', `System Peers: ${peerCount} · Structures: ${Object.values(structures || {}).filter((s) => s.systemId === systemId).length}`),
      fleetLine
    );
    if (selBody && targetRangeLabel) {
      const targetLine = el('div', 'item-sub', formatProbeTargetLine(selBody, targetRangeLabel, hohmannTransfer, probeState));
      targetLine.id = 'md-probe-live-target';
      targetLine.title = formatProbeTargetTooltip(hohmannTransfer);
      stats.append(targetLine);
    }
    if (orbitalTelemetry) {
      const disp = formatOrbitalDisplay(orbitalTelemetry, probeState, hohmannTransfer, orbitEclipse);
      const orbitLine = el('div', 'item-sub', disp.text);
      orbitLine.id = 'md-probe-live-orbit';
      orbitLine.title = disp.title;
      orbitLine.style.color = disp.color || '';
      orbitLine.dataset.testid = 'probe-orbital-telemetry';
      stats.append(orbitLine);
    }
    leftPanel.append(stats);

    if (Array.isArray(remotePeers) && remotePeers.length > 0) {
      leftPanel.append(el('h3', '', 'Remote Peers'));
      const peerList = el('div', 'list-scroll');
      peerList.style.maxHeight = '54px';
      for (const rp of remotePeers.slice(0, 4)) {
        const pr = el('button', 'list-item');
        pr.append(
          el('div', 'item-top', `Warp → ${rp.callsign || rp.peerId.slice(0, 6)}`),
          el('div', 'item-sub', formatRemotePeerSubLabel(rp, systemId, probeState?.posM))
        );
        pr.addEventListener('click', () => callbacks.onWarpToPeer?.(rp.peerId));
        peerList.append(pr);
      }
      leftPanel.append(peerList);
    }

    if (systemId && systemId !== lastProbeFilterSystemId) {
      probeNavFilterMode = 'all';
      lastProbeFilterSystemId = systemId;
    }
    const navHeadRow = el('div', '');
    navHeadRow.style.display = 'flex';
    navHeadRow.style.alignItems = 'center';
    navHeadRow.style.justifyContent = 'space-between';
    navHeadRow.style.gap = '4px';
    const navHeading = el('h3', '', 'Navigation Targets');
    navHeading.style.margin = '2px 0';
    const navFilterWrap = el('div', '');
    navFilterWrap.style.display = 'inline-flex';
    navFilterWrap.style.gap = '3px';
    const targetList = el('div', 'list-scroll');
    targetList.style.maxHeight = (fleetSummary?.count || 0) > 0 ? '82px' : '106px';
    const renderFilteredNavTargets = () => {
      targetList.replaceChildren();
      const navBodies = probeNavFilterMode === 'all'
        ? [...bodies.filter((b) => !b.isStar), ...bodies.filter((b) => b.isStar)]
        : filterSystemBodies(bodies, probeNavFilterMode, { isSolidFn: isSolidLandableBody });
      if (navBodies.length === 0) {
        targetList.append(el('div', 'muted', 'No matching targets.'));
        return;
      }
      let selectedNavBtn = null;
      for (const b of navBodies) {
        const isSel = b.id === selectedBodyId;
        const btn = el('button', `list-item${isSel ? ' selected' : ''}`);
        btn.dataset.testid = `nav-${b.id}`;
        const top = el('div', 'item-top');
        const navNameEl = el('span', '', b.name || b.id);
        navNameEl.title = b.name || b.id;
        navNameEl.style.overflow = 'hidden';
        navNameEl.style.textOverflow = 'ellipsis';
        navNameEl.style.whiteSpace = 'nowrap';
        navNameEl.style.minWidth = '0';
        const navOrbitEl = el('span', '', formatBodyOrbitLabel(b));
        navOrbitEl.style.whiteSpace = 'nowrap';
        navOrbitEl.style.flexShrink = '0';
        top.append(navNameEl, navOrbitEl);
        const bProf = b.elementalProfile;
        const bElemStr = bProf?.topElements?.slice(0, 3)
          .map((e) => `${e.symbol} ${Math.round(e.fraction * 100)}%`)
          .join(' · ') || 'ore';
        const bMultStr = bProf?.orbitalRateMultiplier ? ` · ${bProf.orbitalRateMultiplier.toFixed(1)}×` : '';
        btn.append(top, el('span', 'item-sub', `${bElemStr}${bMultStr}`));
        btn.addEventListener('click', () => callbacks.onSelectBody?.(b.id));
        if (isSel) selectedNavBtn = btn;
        targetList.append(btn);
      }
      scrollSelectedIntoList(targetList, selectedNavBtn);
    };
    for (const nfOpt of [
      { id: 'all', label: 'All' },
      { id: 'rich', label: 'Rich' },
      { id: 'solid', label: 'Solid' }
    ]) {
      const nb = el('button', `btn${probeNavFilterMode === nfOpt.id ? ' primary' : ''}`, nfOpt.label);
      nb.dataset.testid = `probe-nav-filter-${nfOpt.id}`;
      nb.style.padding = '1px 5px';
      nb.style.fontSize = '9px';
      nb.style.lineHeight = '1.2';
      nb.addEventListener('click', () => {
        probeNavFilterMode = nfOpt.id;
        for (const sib of navFilterWrap.children) sib.classList.remove('primary');
        nb.classList.add('primary');
        renderFilteredNavTargets();
      });
      navFilterWrap.append(nb);
    }
    navHeadRow.append(navHeading, navFilterWrap);
    renderFilteredNavTargets();
    leftPanel.append(navHeadRow, targetList);

    const actions = el('div', 'btn-row');
    const transferring = Boolean(probeState?.autopilotApproach);
    const windowOpen = !transferring && Boolean(hohmannTransfer?.launchWindowOpen);
    const warpBtn = el('button', `btn${transferring ? ' warn' : (windowOpen ? ' success' : '')}`, transferring ? 'Cancel Transfer' : 'Approach Target');
    warpBtn.id = 'btn-probe-approach';
    warpBtn.dataset.testid = 'probe-approach';
    warpBtn.title = formatProbeTargetTooltip(hohmannTransfer);
    warpBtn.addEventListener('click', () => callbacks.onApproachTarget?.());
    const mineLabel = probeState?.miningActive
      ? 'Stop Harvest'
      : (selBody?.elementalProfile?.harvestActionLabel || 'Mine Regolith');
    const mineBtn = el('button', `btn ${probeState?.miningActive ? 'warn' : 'primary'}`, mineLabel);
    mineBtn.id = 'btn-probe-mine';
    mineBtn.dataset.testid = 'probe-mine';
    mineBtn.addEventListener('click', () => callbacks.onToggleMining?.());
    actions.append(warpBtn, mineBtn);
    leftPanel.insertBefore(actions, stats);

    const camRow = el('div', 'btn-row');
    const camBtn = el('button', 'btn', followProbeCamera ? 'System Overview' : 'Follow Probe');
    camBtn.dataset.testid = 'toggle-probe-camera';
    camBtn.addEventListener('click', () => callbacks.onToggleProbeCamera?.());
    const circBtn = el('button', `btn${probeState?.freeOrbit ? ' success' : ''}`, probeState?.freeOrbit ? 'Orbit Locked' : 'Circularize');
    circBtn.dataset.testid = 'probe-circularize';
    circBtn.disabled = !selBody;
    circBtn.addEventListener('click', () => callbacks.onCircularizeOrbit?.());
    camRow.append(camBtn, circBtn);
    leftPanel.append(camRow);

    if ((fleetSummary?.count || 0) > 0 && selBody && !selBody.isStar) {
      const shortTgtName = String(selBody.name || selBody.id).replace(/\s*\([^)]*\)\s*/g, '').trim();
      const fleetBtn = el('button', 'btn', `Assign Fleet (${fleetSummary.count}) → ${shortTgtName}`);
      fleetBtn.dataset.testid = 'assign-fleet-target';
      fleetBtn.addEventListener('click', () => callbacks.onAssignFleetTarget?.(selBody.id));
      leftPanel.append(fleetBtn);
    }

    const tgtSolid = isSolidLandableBody(selBody);
    const tgtCls = String(selBody?.planetClass || '').toLowerCase();
    const nonSolidLabel = tgtCls.includes('ice-giant')
      ? 'No Solid Crust (Ice Giant)'
      : ((tgtCls.includes('neptune') || tgtCls.includes('hycean'))
        ? 'No Solid Crust (Sub-Neptune)'
        : 'No Solid Crust (Gas Giant)');
    const landLabel = selBody?.isStar
      ? 'Stellar Photosphere (No Landing)'
      : (tgtSolid ? 'Land on Planet Surface' : nonSolidLabel);
    const landBtn = el('button', 'btn warn', landLabel);
    landBtn.dataset.testid = 'land-on-planet';
    landBtn.disabled = !tgtSolid;
    if (tgtSolid) {
      landBtn.title = formatPreLandingEntryTooltip(selBody, { probePropulsionBudget: propulsionBudget });
    }
    landBtn.addEventListener('click', () => callbacks.onLandOnPlanet?.(selBody?.id));
    leftPanel.append(landBtn);

    const backBtn = el('button', 'btn', '← Back to Galaxy');
    backBtn.dataset.testid = 'probe-back-galaxy';
    backBtn.addEventListener('click', () => callbacks.onBackToGalaxy?.());
    leftPanel.append(backBtn, makeCommsCard(comms));
    }

    if (rebuildRight) {
      rightPanel.replaceChildren();
    rightPanel.append(el('h2', '', 'Elemental Cargo Bay'));
    const cargoRatio = formatCargoBayRatioLine(inventorySnap);
    const cargoRatioEl = el('div', 'item-sub', cargoRatio.text);
    if (cargoRatio.color) cargoRatioEl.style.color = cargoRatio.color;
    rightPanel.append(cargoRatioEl);
    const track = el('div', 'progress-track');
    const fill = el('div', 'progress-fill');
    fill.style.width = `${cargoRatio.pctClamped.toFixed(1)}%`;
    if (cargoRatio.overCap) fill.style.background = '#fbbf24';
    track.append(fill);
    rightPanel.append(track);
    if (cargoRatio.overCap) {
      const jetBtn = el('button', 'btn warn', `Jettison Excess (${formatMassKg(inventorySnap.totalMassKg - inventorySnap.maxCapacityKg)})`);
      jetBtn.dataset.testid = 'jettison-excess-cargo';
      jetBtn.addEventListener('click', () => callbacks.onJettisonExcessCargo?.());
      rightPanel.append(jetBtn);
    }

    const entries = Object.entries(inventorySnap.elementsKg || {}).sort((a, b) => b[1] - a[1]);
    if (entries.length === 0) {
      rightPanel.append(el('p', 'muted', 'Cargo bay empty! Select a planet or belt cluster, approach it, and activate Harvest Resources to gather elements before building in the Workshop.'));
    } else {
      const grid = el('div', 'elem-grid');
      for (const [sym, kg] of entries.slice(0, 14)) {
        const chip = el('div', 'elem-chip');
        chip.append(el('span', '', sym), el('span', '', formatMassKg(kg)));
        grid.append(chip);
      }
      rightPanel.append(grid);
      appendIsotopeLine(rightPanel, inventorySnap);
    }

    const wsBtn = el('button', 'btn primary', 'Open Workshop Fabricator');
    wsBtn.id = 'btn-open-workshop';
    wsBtn.dataset.testid = 'open-workshop';
    wsBtn.addEventListener('click', () => callbacks.onOpenWorkshop?.());
    rightPanel.append(wsBtn);
    }
  }

  function renderSurfacePanels({ surfaceState, inventorySnap, bodySpec, comms, discoveredAssays = [], propulsionBudget = null, surfaceAtmoProfile = null, surfaceLaunchBudget = null, rebuildLeft = true, rebuildRight = true }) {
    if (rebuildLeft) {
      leftPanel.replaceChildren();
      leftPanel.append(el('h2', '', 'VNProbe Surface Ops'));
      const stats = el('div', 'ws-card');
      const surfStatusLine = el('div', 'item-sub', formatSurfaceStatusLine(surfaceState));
      surfStatusLine.id = 'md-surf-live-status';
      const twrStr = (propulsionBudget?.twr != null && Number.isFinite(propulsionBudget.twr))
        ? ` · TWR ${propulsionBudget.twr >= 100 ? Math.round(propulsionBudget.twr) : propulsionBudget.twr.toFixed(1)}×`
        : '';
      const surfGravLine = el('div', 'item-sub', `g = ${(surfaceState?.gravityMS2 || 9.81).toFixed(2)} m/s² · T = ${Math.round(surfaceState?.tempK || 288)} K${twrStr}`);
      surfGravLine.id = 'md-surf-live-grav';
      const launchTooltip = formatSurfaceLaunchTooltip(surfaceLaunchBudget, propulsionBudget);
      if (launchTooltip) surfGravLine.title = launchTooltip;
      const pressureLine = formatSurfacePressureLine(surfaceState, surfaceAtmoProfile);
      const siteFmt = formatSurfaceSiteLine(surfaceState);
      const surfSiteLine = el('div', 'item-sub', siteFmt.text);
      surfSiteLine.id = 'md-surf-live-site';
      if (siteFmt.color) surfSiteLine.style.color = siteFmt.color;
      const actFmt = formatSurfaceActivityLine(surfaceState);
      const surfActivityLine = el('div', 'item-sub', actFmt.text);
      surfActivityLine.id = 'md-surf-live-activity';
      surfActivityLine.dataset.testid = 'surface-activity-readout';
      surfActivityLine.style.color = actFmt.color;
      stats.append(
        el('div', 'item-top', bodySpec?.name || 'Planet Surface'),
        surfStatusLine,
        surfGravLine,
        el('div', 'item-sub', pressureLine),
        surfSiteLine,
        el('div', 'item-sub', `Biome: ${surfaceState?.biomeLabel || surfaceState?.localSample?.shortLabel || surfaceState?.landingSite?.biome || 'Regolith'}${(surfaceAtmoProfile?.windSpeedMS || 0) > 0.5 ? ` · Wind ${Math.round(surfaceAtmoProfile.windSpeedMS)} m/s` : ''}`)
      );
      if (actFmt.hasWaypoint) {
        const wpRow = el('div', '');
        wpRow.style.display = 'flex';
        wpRow.style.alignItems = 'center';
        wpRow.style.justifyContent = 'space-between';
        wpRow.style.gap = '6px';
        const clearWpBtn = el('button', 'btn', '×');
        clearWpBtn.style.padding = '1px 6px';
        clearWpBtn.style.fontSize = '10px';
        clearWpBtn.dataset.testid = 'surface-clear-waypoint';
        clearWpBtn.title = 'Cancel surface waypoint';
        clearWpBtn.addEventListener('click', () => callbacks.onClearSurfaceWaypoint?.());
        wpRow.append(surfActivityLine, clearWpBtn);
        stats.append(wpRow);
      } else {
        stats.append(surfActivityLine);
      }
      leftPanel.append(stats);

      if (surfaceState?.geology?.minerals?.length) {
        const mCard = el('div', 'ws-card');
        mCard.append(el('h3', '', 'Local SPH Mineral Matrix'));
        const tec = formatTectonicsSummaryLine(surfaceState.geology);
        const tecLine = el('div', 'item-sub', tec.text);
        tecLine.title = tec.title;
        mCard.append(tecLine);
        const mGrid = el('div', 'elem-grid');
        for (const m of surfaceState.geology.minerals.slice(0, 4)) {
          const chip = el('div', 'elem-chip');
          chip.title = `${m.name}${m.formula ? ` (${m.formula})` : ''} · ${Math.round(m.fraction * 100)}%`;
          chip.append(el('span', '', m.name.split(' ')[0]), el('span', '', `${Math.round(m.fraction * 100)}%`));
          mGrid.append(chip);
        }
        mCard.append(mGrid);
        leftPanel.append(mCard);
      }

      if (surfaceState?.outcrops?.length) {
        leftPanel.append(el('h3', '', 'Nearby Mineral Outcrops'));
        const ocList = el('div', 'list-scroll');
        ocList.style.maxHeight = '80px';
        for (const oc of surfaceState.outcrops) {
          const isAp = surfaceState.autopilotOutcropId === oc.id;
          const isActive = surfaceState.activeOutcrop?.id === oc.id;
          const oBtn = el('button', `list-item${(isAp || isActive) ? ' selected' : ''}`);
          oBtn.dataset.testid = `outcrop-${oc.id}`;
          oBtn.style.padding = '3px 6px';
          const top = el('div', 'item-top');
          top.append(el('span', '', oc.shortLabel), el('span', '', `${Math.round(oc.distM || 0)} m`));
          oBtn.append(top, el('div', 'item-sub', isActive ? '3.5× drill rate · Active' : (isAp ? 'Autopilot cruising...' : 'Click to autopilot')));
          oBtn.addEventListener('click', () => callbacks.onApproachOutcrop?.(oc.id));
          ocList.append(oBtn);
        }
        leftPanel.append(ocList);
      }

      const row1 = el('div', 'btn-row');
      const drillBtn = el('button', `btn ${(surfaceState?.drillActive || surfaceState?.drillRequested) ? 'warn' : 'primary'}`, surfaceState?.drillActive ? 'Stop Drill (H)' : (surfaceState?.drillRequested ? 'Drill Armed...' : 'Core Drill (H)'));
      drillBtn.dataset.testid = 'surface-drill';
      drillBtn.addEventListener('click', () => callbacks.onToggleSurfaceDrill?.());
      const tdBtn = el('button', 'btn', surfaceState?.landed ? 'Hover (L)' : 'Touchdown (L)');
      tdBtn.dataset.testid = 'surface-touchdown';
      tdBtn.addEventListener('click', () => callbacks.onToggleSurfaceTouchdown?.());
      row1.append(drillBtn, tdBtn);
      leftPanel.append(row1);

      const beaconRow = el('div', 'field-row');
      beaconRow.style.gridTemplateColumns = '1fr auto';
      const beaconInput = document.createElement('input');
      beaconInput.type = 'text';
      beaconInput.ariaLabel = 'Outpost name';
      beaconInput.placeholder = 'Outpost name...';
      beaconInput.maxLength = 36;
      beaconInput.dataset.testid = 'surface-beacon-name';
      const beaconBtn = el('button', 'btn', 'Deploy Beacon');
      beaconBtn.dataset.testid = 'deploy-surface-beacon';
      beaconBtn.style.padding = '4px 8px';
      beaconBtn.style.fontSize = '10.5px';
      const doDeployBeacon = () => {
        const customName = beaconInput.value.trim() || null;
        beaconInput.value = '';
        callbacks.onDeploySurfaceBeacon?.(customName);
      };
      beaconBtn.addEventListener('click', doDeployBeacon);
      beaconInput.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') doDeployBeacon();
      });
      beaconRow.append(beaconInput, beaconBtn);

      const row3 = el('div', 'btn-row');
      const assayBtn = el('button', 'btn', 'Core Sample');
      assayBtn.dataset.testid = 'surface-core-sample';
      assayBtn.addEventListener('click', () => callbacks.onTakeCoreSample?.());

      const lowTwr = propulsionBudget?.twr != null && propulsionBudget.twr < 1.25;
      const lowDv = Boolean(surfaceLaunchBudget && surfaceLaunchBudget.twrOk && !surfaceLaunchBudget.canReachOrbit);
      const launchLabel = lowTwr ? '↑ Launch (Low TWR)' : (lowDv ? '↑ Launch (Low Δv)' : '↑ Launch to Orbit');
      const launchBtn = el('button', `btn${(lowTwr || lowDv) ? ' warn' : ''}`, launchLabel);
      if (launchTooltip) launchBtn.title = launchTooltip;
      else if (lowTwr) launchBtn.title = `Low thrust-to-weight ratio (${propulsionBudget.twr.toFixed(2)}×)`;
      launchBtn.dataset.testid = 'launch-to-orbit';
      launchBtn.addEventListener('click', () => callbacks.onLaunchToOrbit?.());
      row3.append(assayBtn, launchBtn);
      leftPanel.append(beaconRow, row3, makeCommsCard(comms));
    }

    if (rebuildRight) {
      rightPanel.replaceChildren();
      rightPanel.append(el('h2', '', 'Elemental Cargo Bay'));
      const cargoRatio = formatCargoBayRatioLine(inventorySnap);
      const cargoRatioEl = el('div', 'item-sub', cargoRatio.text);
      if (cargoRatio.color) cargoRatioEl.style.color = cargoRatio.color;
      rightPanel.append(cargoRatioEl);
      const track = el('div', 'progress-track');
      const fill = el('div', 'progress-fill');
      fill.style.width = `${cargoRatio.pctClamped.toFixed(1)}%`;
      if (cargoRatio.overCap) fill.style.background = '#fbbf24';
      track.append(fill);
      rightPanel.append(track);
      if (cargoRatio.overCap) {
        const jetBtn = el('button', 'btn warn', `Jettison Excess (${formatMassKg(inventorySnap.totalMassKg - inventorySnap.maxCapacityKg)})`);
        jetBtn.dataset.testid = 'jettison-excess-cargo';
        jetBtn.addEventListener('click', () => callbacks.onJettisonExcessCargo?.());
        rightPanel.append(jetBtn);
      }

      const entries = Object.entries(inventorySnap.elementsKg || {}).sort((a, b) => b[1] - a[1]);
      if (entries.length === 0) {
        rightPanel.append(el('p', 'muted', 'Land and activate Core Drill (H) to harvest enriched surface minerals at 2.5× rate!'));
      } else {
        const grid = el('div', 'elem-grid');
        for (const [sym, kg] of entries.slice(0, 14)) {
          const chip = el('div', 'elem-chip');
          chip.append(el('span', '', sym), el('span', '', formatMassKg(kg)));
          grid.append(chip);
        }
        rightPanel.append(grid);
        appendIsotopeLine(rightPanel, inventorySnap);
      }

      const wsBtn = el('button', 'btn primary', 'Open Field Workshop');
      wsBtn.dataset.testid = 'open-workshop';
      wsBtn.addEventListener('click', () => callbacks.onOpenWorkshop?.());
      rightPanel.append(wsBtn);

      const assays = discoveredAssays.length > 0 ? discoveredAssays : (surfaceState?.coreAssays || []);
      if (assays.length > 0) {
        const aCard = el('div', 'ws-card');
        aCard.dataset.testid = 'surface-assay-card';
        aCard.append(el('h3', '', `Core Sample Assays (${assays.length})`));
        for (const a of assays.slice(0, 3)) {
          const entry = el('div', '');
          entry.style.borderTop = '1px solid rgba(130, 178, 255, 0.12)';
          entry.style.paddingTop = '4px';
          entry.append(
            el('div', 'item-top', a.mineralName),
            el('div', 'item-sub', `${a.formula} · ${a.biome}`),
            el('div', 'item-sub', `Mat: ${(a.workshopMaterials || []).slice(0, 4).join(', ')} · ${a.coordsLabel}`)
          );
          aCard.append(entry);
        }
        rightPanel.append(aCard);
      }
    }
  }

  function update(ctx) {
    const {
      phase,
      scaleChart,
      cosmicAgeGyr,
      cmbTempK,
      netSnap,
      cosmologyState,
      nebularState,
      forceRebuild = false
    } = ctx;

    phaseBadge.textContent = phase.replace(/_/g, ' ');
    document.getElementById('md-metric-age').textContent = `${cosmicAgeGyr.toFixed(2)} Gyr`;
    document.getElementById('md-metric-cmb').textContent = cmbTempK >= 100 ? `${Math.round(cmbTempK)} K` : `${cmbTempK.toFixed(2)} K`;
    document.getElementById('md-metric-scale').textContent = formatSiLengthM(scaleChart.workingScaleM);
    document.getElementById('md-metric-regime').textContent = scaleChart.regimeLabel;

    lastNetSnap = netSnap;
    const online = netSnap.transportMode === 'p2p-mesh' || netSnap.transportMode === 'relay-online' || netSnap.transportMode === 'local-broadcast';
    netDot.className = `net-dot${online ? ' online' : ''}`;
    netText.textContent = `${netSnap.activePeerCount} online${online ? '' : ' · connecting'}`;
    netText.ariaLabel = `Sync ${netSnap.transportMode} · ${netSnap.activePeerCount} online`;
    const nowWallMs = Date.now();
    const netTooltipSig = `${netSnap.transportMode}|${netSnap.activePeerCount}|${netSnap.syncCount || 0}`;
    if (netTooltipSig !== lastNetTooltipSig || (nowWallMs - lastNetTooltipUpdateMs) >= 1000) {
      lastNetTooltipSig = netTooltipSig;
      lastNetTooltipUpdateMs = nowWallMs;
      netText.title = formatPeerSyncTooltip(netSnap, nowWallMs);
    }
    if (!meshPopover.classList.contains('hidden')) {
      meshMetaEl.textContent = `${netSnap.transportMode} · ${netSnap.activePeerCount} online · Sync #${netSnap.syncCount || 0}`;
    }

    // Update 40-OOM Scale Ladder active pill & enablement
    const ls = Number(scaleChart.log10ScaleM) || 0;
    const activeStop = ls < 2.8 ? 'probe' : (ls < 10.2 ? 'planet' : (ls < 16.5 ? 'system' : (ls < 22.8 ? 'galaxy' : 'web')));
    const canSys = phase === GAME_PHASES.SYSTEM_PREVIEW || phase === GAME_PHASES.PROBE_PLAY || phase === GAME_PHASES.PLANET_SURFACE || phase === GAME_PHASES.WORKSHOP_BUILD;
    const canProbe = phase === GAME_PHASES.PROBE_PLAY || phase === GAME_PHASES.PLANET_SURFACE || phase === GAME_PHASES.WORKSHOP_BUILD;
    const canGal = phase !== GAME_PHASES.BIG_BANG;
    for (const [id, btn] of Object.entries(ladderBtns)) {
      btn.classList.toggle('active', id === activeStop);
      btn.ariaPressed = String(id === activeStop);
      btn.disabled = id === 'probe' ? !canProbe : (id === 'planet' || id === 'system' ? !canSys : !canGal);
    }

    if (ctx.mission) {
      const m = ctx.mission;
      const kSig = ctx.colony ? `${ctx.colony.kardashevIndex}|${ctx.colony.tierLabel}` : '';
      const mSig = `${m.completedCount}|${m.totalCount}|${m.currentStep?.id || 'done'}|${kSig}`;
      if (mSig !== lastMissionSig) {
        lastMissionSig = mSig;
        missionBadge.textContent = `${m.completedCount}/${m.totalCount}`;
        missionText.textContent = m.allComplete ? 'All Objectives Complete' : (m.currentStep?.title || '');
        missionPopover.replaceChildren();
        missionPopover.append(el('div', 'item-top', `Explorer Objectives (${m.completedCount}/${m.totalCount})`));
        for (const step of m.steps || []) {
          const marker = step.done ? '✓' : (step.active ? '▸' : '○');
          const row = el('div', `mission-row${step.done ? ' done' : (step.active ? ' active' : '')}`);
          row.title = step.hint || '';
          row.append(el('span', '', marker), el('span', '', step.title));
          missionPopover.append(row);
          if (step.active) missionPopover.append(el('p', 'mission-hint muted', step.hint));
        }
        if (ctx.colony) {
          const kRow = el('div', 'item-sub', `K-${ctx.colony.kardashevIndex.toFixed(3)} · ${ctx.colony.tierLabel}`);
          kRow.style.marginTop = '4px';
          kRow.style.borderTop = '1px solid rgba(130, 178, 255, 0.18)';
          kRow.style.paddingTop = '4px';
          missionPopover.append(kRow);
        }
      }
    }

    bigBangCard.classList.toggle('hidden', phase !== GAME_PHASES.BIG_BANG);
    nebularCard.classList.toggle('hidden', phase !== GAME_PHASES.NEBULAR_GENESIS);
    flightPad.update(phase === GAME_PHASES.PROBE_PLAY || phase === GAME_PHASES.PLANET_SURFACE,
      phase === GAME_PHASES.PLANET_SURFACE ? ctx.surfaceState : null);
    leftPanel.classList.toggle('hidden', phase === GAME_PHASES.BIG_BANG || phase === GAME_PHASES.NEBULAR_GENESIS || phase === GAME_PHASES.WORKSHOP_BUILD);
    rightPanel.classList.toggle('hidden', phase === GAME_PHASES.BIG_BANG || phase === GAME_PHASES.NEBULAR_GENESIS);
    rightPanel.classList.toggle('wide', phase === GAME_PHASES.WORKSHOP_BUILD);

    rootEl.dataset.phase = phase;
    const tabSpec = getMobilePanelTabSpec(phase);
    if (phase !== lastMobilePhase) {
      leftPanel.scrollTop = rightPanel.scrollTop = 0;
      setMissionPopoverVisible(false);
      setMeshPopoverVisible(false);
      mobileTab = tabSpec.defaultTab;
      lastMobilePhase = phase;
    }
    mobileTabsBar.classList.toggle('hidden', !tabSpec.showTabs);
    mobileTabLeft.classList.toggle('hidden', !tabSpec.leftLabel);
    mobileTabLeft.textContent = tabSpec.leftLabel || '';
    mobileTabRight.classList.toggle('hidden', !tabSpec.rightLabel);
    mobileTabRight.textContent = tabSpec.rightLabel || '';
    applyMobileTabUi();

    if (phase === GAME_PHASES.BIG_BANG && cosmologyState) {
      bbClock.textContent = `${cosmologyState.ageGyr.toFixed(3)} Gyr`;
      const hNum = Number(cosmologyState.hubbleKmSMpc);
      const hStr = Number.isFinite(hNum) ? (hNum >= 1000 ? `${Math.round(hNum).toLocaleString()}` : hNum.toFixed(1)) : '—';
      const qNum = Number(cosmologyState.decelerationQ);
      const qStr = Number.isFinite(qNum) ? qNum.toFixed(2) : '—';
      const aNum = Number(cosmologyState.scaleFactorA);
      const aStr = Number.isFinite(aNum) ? aNum.toFixed(aNum < 0.1 ? 4 : 3) : '—';
      bbSub.textContent = `z = ${cosmologyState.redshiftZ.toFixed(cosmologyState.redshiftZ > 10 ? 0 : 2)} · H = ${hStr} km/s/Mpc · T_CMB = ${Math.round(cosmologyState.cmbTempK)} K · ${cosmologyState.eraId}`;
      bbSub.title = `Flat ΛCDM Friedmann · a = ${aStr} · H(z) = ${hStr} km/s/Mpc · q = ${qStr} (${cosmologyState.expansionRegime || '—'}) · ${cosmologyState.particleCount} TreePM parcels`;
      bbFill.style.width = `${(cosmologyState.progress * 100).toFixed(1)}%`;
      hint.textContent = 'Expanding to 16 billion years';
    } else if (phase === GAME_PHASES.NEBULAR_GENESIS && nebularState) {
      nebTitle.textContent = ctx.selectedStarName || 'Star System';
      nebStage.textContent = formatNebularStageLine(nebularState);
      nebFill.style.width = `${(nebularState.progress * 100).toFixed(1)}%`;
      nebStats.textContent = formatNebularStatsLine(nebularState);
      nebStats.title = formatNebularStatsTooltip(nebularState);
      for (const [m, node] of Object.entries(nebSpeedBtns)) {
        node.classList.toggle('primary', Math.abs(Number(m) - nebularState.timeScale) < 0.05);
      }
      hint.textContent = 'Drag to orbit · Scroll to zoom · Adjust time below';
    } else if (phase === GAME_PHASES.GALAXY_SELECT) {
      hint.textContent = 'Drag to orbit · Scroll to zoom · Double-click a star to dive';
    } else if (phase === GAME_PHASES.SYSTEM_PREVIEW) {
      hint.textContent = 'Select a planet to inspect it · F to focus · G to return';
    } else if (phase === GAME_PHASES.PROBE_PLAY) {
      hint.textContent = 'WASD fly · Space/C altitude · X brake · H harvest · B workshop';
    } else if (phase === GAME_PHASES.PLANET_SURFACE) {
      hint.textContent = 'W/S fly · A/D turn · Space/C altitude · L land · H drill';
    } else if (phase === GAME_PHASES.WORKSHOP_BUILD) {
      hint.textContent = 'Select a part · Ctrl+Z/Y undo/redo · Delete recycle';
    }

    const nowHudMs = performance.now();
    const selKey = `${phase}|${ctx.activeGalaxy?.id || ''}|${ctx.selectedStarId || ''}|${ctx.selectedBodyId || ''}|${ctx.selectedLandingSiteId || ''}|${ctx.sphXrayMode ? 1 : 0}|${ctx.inspectionState?.replaying ? 1 : 0}|${ctx.galaxySettle?.settled ? 1 : 0}|${ctx.galaxySettle?.frozen ? 1 : 0}|${Math.floor((ctx.galaxySettle?.progress || 0) * 10)}|${ctx.probeState?.miningActive ? 1 : 0}|${ctx.probeState?.autopilotApproach ? 1 : 0}|${ctx.probeState?.freeOrbit ? 1 : 0}|${ctx.orbitalTelemetry?.regime || ''}|${ctx.capabilities?.partCount || 0}|${ctx.surfaceState?.landed ? 1 : 0}|${ctx.surfaceState?.drillActive ? 1 : 0}|${ctx.surfaceState?.drillRequested ? 1 : 0}|${ctx.surfaceState?.autopilotOutcropId || ''}|${ctx.surfaceState?.customWaypoint ? 1 : 0}|${ctx.surfaceState?.coreAssays?.length || 0}|${ctx.discoveredAssays?.length || 0}|${Object.keys(netSnap.assays || {}).length}|${ctx.surfaceState?.deployedBeacons?.length || 0}|${ctx.surfaceState?.activeOutcrop?.id || ''}|${Math.floor((ctx.coolingProgress || 0) * 10)}|${netSnap.activePeerCount}|${(netSnap.comms || []).length}|${ctx.planetFocusMode ? 1 : 0}|${ctx.followProbeCamera ? 1 : 0}|${ctx.inspectionState?.status || ''}|${ctx.fleetSummary?.count || 0}|${ctx.fleetSummary?.activeMiners || 0}|${ctx.systemExploredCount || 0}`;
    const cargoKey = `${phase}|${Math.floor((ctx.inventorySnap?.totalMassKg || 0) / 100)}`;
    const leftChanged = forceRebuild || phase !== lastRenderedPhase || (phase !== GAME_PHASES.WORKSHOP_BUILD && selKey !== lastSelectionKey);
    const rightChanged = forceRebuild || phase !== lastRenderedPhase || (phase === GAME_PHASES.PLANET_SURFACE && cargoKey !== lastRightCargoKey && (nowHudMs - lastLeftRebuildMs > 220)) || (phase === GAME_PHASES.PROBE_PLAY && cargoKey !== lastRightCargoKey && (nowHudMs - lastLeftRebuildMs > 260));
    if (leftChanged || rightChanged) {
      // Rebuilding a panel on incoming mesh data must preserve typing and
      // keyboard position, including the cursor in a partially edited draft.
      const samePhase = lastRenderedPhase === phase;
      const focused = samePhase && middle.contains(document.activeElement) ? document.activeElement : null;
      const drafts = samePhase && leftChanged ? [...leftPanel.querySelectorAll('input[data-testid]')] : [];
      lastRenderedPhase = phase;
      if (leftChanged) lastSelectionKey = selKey;
      if (rightChanged) {
        lastRightCargoKey = cargoKey;
        lastLeftRebuildMs = nowHudMs;
      }
      if (phase === GAME_PHASES.GALAXY_SELECT && leftChanged) {
        renderGalaxyPanels({
          galaxies: ctx.galaxies || [],
          activeGalaxy: ctx.activeGalaxy,
          starSystems: ctx.starSystems || [],
          selectedStarId: ctx.selectedStarId,
          countsByGalaxy: netSnap.countsByGalaxy,
          countsBySystem: netSnap.countsBySystem,
          galaxySettle: ctx.galaxySettle,
          colony: ctx.colony,
          assays: netSnap.assays
        });
      } else if (phase === GAME_PHASES.SYSTEM_PREVIEW && leftChanged) {
        renderSystemPreviewPanels({
          systemSummary: ctx.systemSummary,
          bodies: ctx.bodies || [],
          selectedBodyId: ctx.selectedBodyId,
          coolingProgress: ctx.coolingProgress ?? 1,
          claims: netSnap.claims,
          planetFocusMode: ctx.planetFocusMode,
          inspectionState: ctx.inspectionState,
          selectedLandingSiteId: ctx.selectedLandingSiteId,
          sphXrayMode: ctx.sphXrayMode,
          systemExploredCount: ctx.systemExploredCount || 0,
          systemWorldCount: ctx.systemWorldCount || 0
        });
      } else if (phase === GAME_PHASES.PLANET_SURFACE) {
        const bodySpec = (ctx.bodies || []).find((b) => b.id === ctx.selectedBodyId);
        renderSurfacePanels({
          surfaceState: ctx.surfaceState,
          inventorySnap: ctx.inventorySnap,
          bodySpec,
          comms: netSnap.comms || [],
          discoveredAssays: ctx.discoveredAssays || [],
          propulsionBudget: ctx.propulsionBudget || null,
          surfaceAtmoProfile: ctx.surfaceAtmoProfile || null,
          surfaceLaunchBudget: ctx.surfaceLaunchBudget || null,
          rebuildLeft: leftChanged,
          rebuildRight: rightChanged || leftChanged
        });
      } else if (phase === GAME_PHASES.PROBE_PLAY && (leftChanged || rightChanged)) {
        const remotePeers = Object.values(netSnap.presence || {}).filter((p) => p.peerId !== ctx.selfPeerId);
        renderProbePanels({
          bodies: ctx.bodies || [],
          selectedBodyId: ctx.selectedBodyId,
          probeState: ctx.probeState,
          capabilities: ctx.capabilities,
          inventorySnap: ctx.inventorySnap,
          structures: netSnap.structures,
          systemId: ctx.systemSummary?.systemId,
          peerCount: (netSnap.countsBySystem?.[ctx.systemSummary?.systemId] || 1),
          remotePeers,
          fleetSummary: ctx.fleetSummary,
          followProbeCamera: ctx.followProbeCamera,
          comms: netSnap.comms || [],
          targetRangeLabel: ctx.targetRangeLabel || '',
          orbitalTelemetry: ctx.orbitalTelemetry || null,
          localSolarFluxWM2: ctx.localSolarFluxWM2 || 0,
          probeThermal: ctx.probeThermal || null,
          propulsionBudget: ctx.propulsionBudget || null,
          hohmannTransfer: ctx.hohmannTransfer || null,
          solarRadiationAccel: ctx.solarRadiationAccel || null,
          eclipse: ctx.eclipse || null,
          orbitEclipse: ctx.orbitEclipse || null,
          rebuildLeft: leftChanged,
          rebuildRight: rightChanged || leftChanged
        });
      } else if (phase === GAME_PHASES.WORKSHOP_BUILD && leftChanged) {
        if (workshopMountEl.parentNode !== rightPanel) rightPanel.replaceChildren(workshopMountEl);
      }
      for (const old of drafts) {
        const input = leftPanel.querySelector(`input[data-testid="${CSS.escape(old.dataset.testid)}"]`);
        if (input && input !== old) {
          input.value = old.value;
          input.setSelectionRange(old.selectionStart, old.selectionEnd);
        }
      }
      if (focused?.dataset.testid && !focused.isConnected) {
        middle.querySelector(`[data-testid="${CSS.escape(focused.dataset.testid)}"]`)?.focus({ preventScroll: true });
      }
    }

    // In-place 60 fps telemetry streaming (zero DOM teardown!)
    if (phase === GAME_PHASES.PLANET_SURFACE && ctx.surfaceState) {
      const sEl = document.getElementById('md-surf-live-status');
      if (sEl) {
        sEl.textContent = formatSurfaceStatusLine(ctx.surfaceState);
      }
      const gEl = document.getElementById('md-surf-live-grav');
      const launchTip = formatSurfaceLaunchTooltip(ctx.surfaceLaunchBudget, ctx.propulsionBudget);
      if (gEl) {
        const ss = ctx.surfaceState;
        const twrStr = (ctx.propulsionBudget?.twr != null && Number.isFinite(ctx.propulsionBudget.twr))
          ? ` · TWR ${ctx.propulsionBudget.twr >= 100 ? Math.round(ctx.propulsionBudget.twr) : ctx.propulsionBudget.twr.toFixed(1)}×`
          : '';
        gEl.textContent = `g = ${(ss.gravityMS2 || 9.81).toFixed(2)} m/s² · T = ${Math.round(ss.tempK || 288)} K${twrStr}`;
        if (launchTip) gEl.title = launchTip;
      }
      const lBtn = document.querySelector('[data-testid="launch-to-orbit"]');
      if (lBtn && launchTip) lBtn.title = launchTip;
      const siteEl = document.getElementById('md-surf-live-site');
      if (siteEl) {
        const sf = formatSurfaceSiteLine(ctx.surfaceState);
        siteEl.textContent = sf.text;
        siteEl.style.color = sf.color;
      }
      const actEl = document.getElementById('md-surf-live-activity');
      if (actEl) {
        const af = formatSurfaceActivityLine(ctx.surfaceState);
        actEl.textContent = af.text;
        actEl.style.color = af.color;
      }
    } else if (phase === GAME_PHASES.PROBE_PLAY) {
      const mEl = document.getElementById('md-probe-live-mass');
      if (mEl && ctx.capabilities) {
        const dvStr = ctx.propulsionBudget ? ` · Δv ${(ctx.propulsionBudget.deltaVMS / 1000).toFixed(1)} km/s` : '';
        mEl.textContent = `${formatMassKg(ctx.capabilities.totalMassKg || 0)} · ${((ctx.capabilities.thrustN || 0) / 1000).toFixed(0)} kN${dvStr}`;
      }
      const pEl = document.getElementById('md-probe-live-power');
      if (pEl && ctx.capabilities) {
        pEl.textContent = formatProbePowerLine(ctx.capabilities, ctx.probeState);
      }
      const tEl = document.getElementById('md-probe-live-thermal');
      if (tEl) {
        const td = formatProbeThermalDisplay(ctx.localSolarFluxWM2, ctx.probeThermal, ctx.solarRadiationAccel, ctx.eclipse);
        tEl.textContent = td.text;
        tEl.title = td.title;
        tEl.style.color = td.color;
      }
      const tgEl = document.getElementById('md-probe-live-target');
      if (tgEl && ctx.targetRangeLabel) {
        const selBody = (ctx.bodies || []).find((b) => b.id === (ctx.probeState?.targetBodyId || ctx.selectedBodyId));
        if (selBody) {
          tgEl.textContent = formatProbeTargetLine(selBody, ctx.targetRangeLabel, ctx.hohmannTransfer, ctx.probeState);
          tgEl.title = formatProbeTargetTooltip(ctx.hohmannTransfer);
        }
      }
      const flEl = document.getElementById('md-probe-live-fleet');
      if (flEl) {
        flEl.textContent = formatFleetReadout(ctx.fleetSummary);
        flEl.title = formatFleetTooltip(ctx.fleetSummary, ctx.bodies || []);
      }
      const oEl = document.getElementById('md-probe-live-orbit');
      if (oEl && ctx.orbitalTelemetry) {
        const disp = formatOrbitalDisplay(ctx.orbitalTelemetry, ctx.probeState, ctx.hohmannTransfer, ctx.orbitEclipse);
        oEl.textContent = disp.text;
        oEl.title = disp.title;
        oEl.style.color = disp.color || '';
      }
      const apBtn = document.getElementById('btn-probe-approach');
      if (apBtn) {
        const transferring = Boolean(ctx.probeState?.autopilotApproach);
        apBtn.classList.toggle('success', !transferring && Boolean(ctx.hohmannTransfer?.launchWindowOpen));
        apBtn.title = formatProbeTargetTooltip(ctx.hohmannTransfer);
      }
    }
  }

  return Object.freeze({
    update,
    showToast,
    clearToast,
    toggleHelpModal,
    setHelpVisible,
    setMeshPopoverVisible,
    setMissionPopoverVisible,
    clearTouches: flightPad.clear,
    revealWorkshopPart: () => {
      mobileTab = 'right';
      applyMobileTabUi();
      const panel = rightPanel.querySelector('[data-testid="ws-selected-inspector"]');
      if (panel) rightPanel.scrollTop += panel.getBoundingClientRect().top - rightPanel.getBoundingClientRect().top - 56;
    },
    isOverlayOpen: () => !helpBackdrop.classList.contains('hidden') || !meshPopover.classList.contains('hidden') || !missionPopover.classList.contains('hidden')
  });
}
