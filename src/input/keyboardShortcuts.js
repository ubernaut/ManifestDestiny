// Pure keyboard shortcut dispatcher extracted from src/main.js.
// Handles flight/surface/system hotkeys, 4-tier context-aware Escape precedence,
// and Workshop CAD Undo/Redo/Recycle bindings without touching DOM globals directly.
import { GAME_PHASES } from '../core/gameStateMachine.js';

export function createKeyboardShortcutHandler(actions = {}) {
  return function handleKeydown(e) {
    if (!e || e.defaultPrevented || e.isComposing) return;
    const tag = e.target?.tagName;
    const overlay = actions.isOverlayOpen?.();
    if (overlay && e.code === 'Escape') {
      if (!e.repeat) actions.onCloseOverlays?.();
      return;
    }
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || e.target?.isContentEditable) return;

    const curPhase = actions.getPhase?.();
    const brakeKey = e.code === 'ControlLeft' || e.code === 'ControlRight';
    if (e.altKey) return;
    if (e.metaKey || (e.ctrlKey && !brakeKey)) {
      if (!overlay && curPhase === GAME_PHASES.WORKSHOP_BUILD && (e.code === 'KeyZ' || e.code === 'KeyY')) {
        e.preventDefault?.();
        if (e.repeat) return;
        if (e.code === 'KeyZ' && !e.shiftKey) actions.onWorkshopUndo?.();
        else actions.onWorkshopRedo?.();
      }
      return;
    }
    if (e.key === '?' || (e.code === 'Slash' && e.shiftKey)) {
      if (!e.repeat) actions.onToggleHelp?.();
      return;
    }
    if (overlay) return;

    const flying = curPhase === GAME_PHASES.PROBE_PLAY || curPhase === GAME_PHASES.PLANET_SURFACE;
    if (flying && (e.code === 'Space' || e.code?.startsWith('Arrow'))) {
      // Let Space activate focused buttons without also firing the thrusters.
      if (e.code === 'Space' && tag === 'BUTTON') return;
      e.preventDefault?.();
    }
    // Movement is held in the key set until keyup. Toggles must fire only once.
    if (e.repeat) return;
    if (flying) actions.keys?.add(e.code);

    if (e.code === 'KeyH' && curPhase === GAME_PHASES.PROBE_PLAY) {
      actions.onToggleSpaceMining?.();
    } else if (e.code === 'KeyH' && curPhase === GAME_PHASES.PLANET_SURFACE) {
      actions.onToggleSurfaceDrill?.();
    } else if (e.code === 'KeyL' && curPhase === GAME_PHASES.PLANET_SURFACE) {
      actions.onToggleSurfaceTouchdown?.();
    } else if (e.code === 'KeyB' && (curPhase === GAME_PHASES.PROBE_PLAY || curPhase === GAME_PHASES.PLANET_SURFACE)) {
      actions.onOpenWorkshop?.();
    } else if (e.code === 'KeyB' && curPhase === GAME_PHASES.WORKSHOP_BUILD) {
      actions.onCloseWorkshop?.();
    } else if (e.code === 'KeyF' && curPhase === GAME_PHASES.SYSTEM_PREVIEW) {
      actions.onToggleSystemFocus?.();
    } else if (e.code === 'KeyF' && curPhase === GAME_PHASES.PROBE_PLAY) {
      actions.onToggleProbeFollow?.();
    } else if (e.code === 'KeyG' && (curPhase === GAME_PHASES.SYSTEM_PREVIEW || curPhase === GAME_PHASES.PROBE_PLAY)) {
      actions.onBackToGalaxy?.();
    } else if (e.code === 'KeyV' && (curPhase === GAME_PHASES.PROBE_PLAY || curPhase === GAME_PHASES.PLANET_SURFACE)) {
      actions.onToggleMouseLook?.();
    } else if (e.code === 'Escape') {
      if (curPhase === GAME_PHASES.WORKSHOP_BUILD && (actions.getSelectedWorkshopPartIndex?.() ?? -1) >= 0) {
        actions.onDeselectWorkshopPart?.();
      } else if (curPhase === GAME_PHASES.PLANET_SURFACE && actions.hasActiveSurfaceWaypoint?.()) {
        actions.onCancelSurfaceWaypoint?.();
      } else if (curPhase === GAME_PHASES.PROBE_PLAY && actions.isSpaceTransferActive?.()) {
        actions.onCancelSpaceTransfer?.();
      }
    } else if (curPhase === GAME_PHASES.WORKSHOP_BUILD
      && (e.code === 'Delete' || e.code === 'Backspace')
      && (actions.getSelectedWorkshopPartIndex?.() ?? -1) >= 0) {
      e.preventDefault?.();
      actions.onWorkshopDeleteSelectedPart?.();
    }
  };
}
