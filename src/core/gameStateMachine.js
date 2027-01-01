// Immutable game phase state machine driving the full Manifest Destiny loop:
// BIG_BANG -> GALAXY_SELECT -> NEBULAR_GENESIS -> SYSTEM_PREVIEW
//   (can back out to GALAXY_SELECT and simulate another star system anytime)
//   -> PROBE_PLAY <-> WORKSHOP_BUILD (resource-gated manufacturing inside 40-OOM Workshop)

export const GAME_PHASES = Object.freeze({
  BIG_BANG: 'BIG_BANG',
  GALAXY_SELECT: 'GALAXY_SELECT',
  NEBULAR_GENESIS: 'NEBULAR_GENESIS',
  SYSTEM_PREVIEW: 'SYSTEM_PREVIEW',
  PROBE_PLAY: 'PROBE_PLAY',
  PLANET_SURFACE: 'PLANET_SURFACE',
  WORKSHOP_BUILD: 'WORKSHOP_BUILD'
});

export const LEGAL_TRANSITIONS = Object.freeze({
  [GAME_PHASES.BIG_BANG]: Object.freeze([GAME_PHASES.GALAXY_SELECT]),
  [GAME_PHASES.GALAXY_SELECT]: Object.freeze([
    GAME_PHASES.NEBULAR_GENESIS,
    GAME_PHASES.BIG_BANG
  ]),
  [GAME_PHASES.NEBULAR_GENESIS]: Object.freeze([
    GAME_PHASES.SYSTEM_PREVIEW,
    GAME_PHASES.GALAXY_SELECT
  ]),
  [GAME_PHASES.SYSTEM_PREVIEW]: Object.freeze([
    GAME_PHASES.PROBE_PLAY,
    GAME_PHASES.PLANET_SURFACE,
    GAME_PHASES.GALAXY_SELECT,
    GAME_PHASES.NEBULAR_GENESIS
  ]),
  [GAME_PHASES.PROBE_PLAY]: Object.freeze([
    GAME_PHASES.WORKSHOP_BUILD,
    GAME_PHASES.PLANET_SURFACE,
    GAME_PHASES.SYSTEM_PREVIEW,
    GAME_PHASES.GALAXY_SELECT
  ]),
  [GAME_PHASES.PLANET_SURFACE]: Object.freeze([
    GAME_PHASES.PROBE_PLAY,
    GAME_PHASES.WORKSHOP_BUILD,
    GAME_PHASES.GALAXY_SELECT
  ]),
  [GAME_PHASES.WORKSHOP_BUILD]: Object.freeze([
    GAME_PHASES.PROBE_PLAY,
    GAME_PHASES.PLANET_SURFACE
  ])
});

export function createGameStateMachine(initialState = {}) {
  let state = Object.freeze({
    phase: GAME_PHASES.BIG_BANG,
    previousPhase: null,
    selectedGalaxyId: null,
    selectedSystemId: null,
    selectedBodyId: null,
    nebularSeedBump: 0,
    transitionCount: 0,
    ...initialState
  });

  const listeners = new Set();

  function emit() {
    for (const fn of listeners) {
      fn(state);
    }
  }

  function canTransition(nextPhase) {
    const allowed = LEGAL_TRANSITIONS[state.phase];
    return Boolean(allowed && allowed.includes(nextPhase));
  }

  function transition(nextPhase, patch = {}) {
    if (!canTransition(nextPhase)) {
      throw new Error(`Illegal game phase transition: ${state.phase} -> ${nextPhase}`);
    }
    const nextGalaxyId = patch.selectedGalaxyId !== undefined ? patch.selectedGalaxyId : state.selectedGalaxyId;
    const nextSystemId = patch.selectedSystemId !== undefined ? patch.selectedSystemId : state.selectedSystemId;
    const nextBodyId = patch.selectedBodyId !== undefined ? patch.selectedBodyId : state.selectedBodyId;

    if (nextPhase === GAME_PHASES.NEBULAR_GENESIS && !nextSystemId) {
      throw new Error('Transition to NEBULAR_GENESIS requires selectedSystemId');
    }
    if (nextPhase === GAME_PHASES.PROBE_PLAY && !nextSystemId) {
      throw new Error('Transition to PROBE_PLAY requires selectedSystemId');
    }
    if (nextPhase === GAME_PHASES.PLANET_SURFACE && !nextSystemId) {
      throw new Error('Transition to PLANET_SURFACE requires selectedSystemId');
    }

    state = Object.freeze({
      phase: nextPhase,
      previousPhase: state.phase,
      selectedGalaxyId: nextGalaxyId,
      selectedSystemId: nextSystemId,
      selectedBodyId: nextPhase === GAME_PHASES.GALAXY_SELECT ? null : nextBodyId,
      nebularSeedBump: patch.nebularSeedBump !== undefined ? patch.nebularSeedBump : state.nebularSeedBump,
      transitionCount: state.transitionCount + 1
    });
    emit();
    return state;
  }

  function updateSelection(patch = {}) {
    const next = Object.freeze({
      ...state,
      ...(patch.selectedGalaxyId !== undefined ? { selectedGalaxyId: patch.selectedGalaxyId } : {}),
      ...(patch.selectedSystemId !== undefined ? { selectedSystemId: patch.selectedSystemId } : {}),
      ...(patch.selectedBodyId !== undefined ? { selectedBodyId: patch.selectedBodyId } : {})
    });
    state = next;
    emit();
    return state;
  }

  return Object.freeze({
    getState: () => state,
    canTransition,
    transition,
    updateSelection,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }
  });
}
