import { create } from 'zustand';
import type { Action, CreateGameOptions, GameState } from '@/game/types';
import { applyAction, createGame } from '@/game/engine';

export interface GameSnapshot {
  game: GameState | null;
}

let broadcastHandler: ((action: Action, before: GameSnapshot, at: number) => void) | null = null;
export function registerBroadcastHandler(
  fn: ((action: Action, before: GameSnapshot, at: number) => void) | null,
): void {
  broadcastHandler = fn;
}

/** Where an action came from: a person using this screen, or the AI driver playing a bot seat. */
export interface DispatchOrigin {
  byBot?: boolean;
}

let dispatchGuard: ((action: Action, origin: DispatchOrigin) => string | null) | null = null;
export function registerDispatchGuard(
  fn: ((action: Action, origin: DispatchOrigin) => string | null) | null,
): void {
  dispatchGuard = fn;
}

/**
 * People only act for human seats; bot seats are played exclusively by the AI driver.
 * (Turn order and setup rules are enforced by the engine itself.)
 */
export function seatProblem(game: GameState, action: Action, origin: DispatchOrigin): string | null {
  const actor = game.players.find((p) => p.id === action.playerId);
  if (!actor) return null; // the engine reports unknown players
  if (origin.byBot) return actor.isAI ? null : `${actor.name} isn't a bot.`;
  return actor.isAI ? `${actor.name} is a bot and plays its own turns.` : null;
}

let isOnlinePredicate: () => boolean = () => false;
export function registerOnlinePredicate(fn: () => boolean): void {
  isOnlinePredicate = fn;
}
export function isOnline(): boolean {
  return isOnlinePredicate();
}

interface AppGameStore {
  game: GameState | null;
  undoStack: GameSnapshot[];
  lastStart: CreateGameOptions | null;
  error: string | null;
  startedAt: number | null;
  aiSpeed: 'normal' | 'fast';

  setGameState: (state: GameState, startedAt?: number) => void;
  startLocalGame: (options: CreateGameOptions) => void;
  playAgainLocal: () => void;
  clearGame: () => void;
  dispatch: (action: Action, origin?: DispatchOrigin) => void;
  applyLocal: (action: Action, at?: number) => boolean;
  undo: () => void;
  setAiSpeed: (speed: 'normal' | 'fast') => void;
  takeSnapshot: () => GameSnapshot | null;
  restoreSnapshot: (snap: GameSnapshot) => void;
  dismissError: () => void;
}

export const useGameStore = create<AppGameStore>((set, get) => ({
  game: null,
  undoStack: [],
  lastStart: null,
  error: null,
  startedAt: null,
  aiSpeed: 'normal',

  setGameState: (state, startedAt) =>
    set({
      game: state,
      undoStack: [],
      error: null,
      startedAt: startedAt ?? Date.now(),
    }),

  startLocalGame: (options) => {
    try {
      const state = createGame(options);
      set({
        game: state,
        undoStack: [],
        lastStart: options,
        error: null,
        startedAt: Date.now(),
      });
    } catch (e) {
      set({ error: (e as Error).message });
    }
  },

  playAgainLocal: () => {
    const last = get().lastStart;
    if (!last) return;
    const seed = Math.floor(Math.random() * 0xffffffff);
    get().startLocalGame({ ...last, seed });
  },

  clearGame: () =>
    set({
      game: null,
      undoStack: [],
      startedAt: null,
      error: null,
    }),

  dispatch: (action, origin = {}) => {
    const s = get();
    if (!s.game) return;
    const refused = seatProblem(s.game, action, origin) ?? dispatchGuard?.(action, origin);
    if (refused) {
      set({ error: refused });
      return;
    }
    const before: GameSnapshot = { game: s.game };
    const at = Date.now();
    try {
      const next = applyAction(s.game, action);
      const nextUndo = isOnline() ? [] : [...s.undoStack.slice(-24), before];
      set({ game: next, undoStack: nextUndo, error: null });
      broadcastHandler?.(action, before, at);
    } catch (e) {
      set({ error: (e as Error).message });
    }
  },

  applyLocal: (action) => {
    const s = get();
    if (!s.game) return false;
    try {
      const next = applyAction(s.game, action);
      set({ game: next });
      return true;
    } catch (e) {
      console.warn('[gameStore] applyLocal rejected action:', (e as Error).message);
      return false;
    }
  },

  undo: () => {
    if (isOnline()) return;
    const stack = get().undoStack;
    if (stack.length === 0) return;
    const prev = stack[stack.length - 1]!;
    set({ game: prev.game, undoStack: stack.slice(0, -1), error: null });
  },

  setAiSpeed: (aiSpeed) => set({ aiSpeed }),

  takeSnapshot: () => {
    const g = get().game;
    return g ? { game: g } : null;
  },

  restoreSnapshot: (snap) => set({ game: snap.game }),

  dismissError: () => set({ error: null }),
}));
