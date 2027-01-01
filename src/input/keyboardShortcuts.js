// Pure keyboard shortcut dispatcher extracted from src/main.js.
// Handles flight/surface/system hotkeys, 4-tier context-aware Escape precedence,
// and Workshop CAD Undo/Redo/Recycle bindings without touching DOM globals directly.
import { GAME_PHASES } from '../core/gameStateMachine.js';

export function createKeyboardShortcutHandler(actions = {}) {
  return function handleKeydown(e) {
    if (!e) return;
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    actions.keys?.add(e.code);

    const curPhase = actions.getPhase?.();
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
    } else if (e.key === '?' || (e.code === 'Slash' && e.shiftKey)) {
      actions.onToggleHelp?.();
    } else if (e.code === 'Escape') {
      if (actions.isOverlayOpen?.()) {
        actions.onCloseOverlays?.();
      } else if (curPhase === GAME_PHASES.WORKSHOP_BUILD && (actions.getSelectedWorkshopPartIndex?.() ?? -1) >= 0) {
        actions.onDeselectWorkshopPart?.();
      } else if (curPhase === GAME_PHASES.PLANET_SURFACE && actions.hasActiveSurfaceWaypoint?.()) {
        actions.onCancelSurfaceWaypoint?.();
      } else if (curPhase === GAME_PHASES.PROBE_PLAY && actions.isSpaceTransferActive?.()) {
        actions.onCancelSpaceTransfer?.();
      }
    } else if (curPhase === GAME_PHASES.WORKSHOP_BUILD) {
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ' && !e.shiftKey) {
        e.preventDefault?.();
        actions.onWorkshopUndo?.();
      } else if ((e.ctrlKey || e.metaKey) && (e.code === 'KeyY' || (e.code === 'KeyZ' && e.shiftKey))) {
        e.preventDefault?.();
        actions.onWorkshopRedo?.();
      } else if ((e.code === 'Delete' || e.code === 'Backspace') && (actions.getSelectedWorkshopPartIndex?.() ?? -1) >= 0) {
        e.preventDefault?.();
        actions.onWorkshopDeleteSelectedPart?.();
      }
    }
  };
}
