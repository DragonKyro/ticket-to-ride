import { describe, expect, it } from 'vitest';
import { useGameStore } from './gameStore';

function startHumanVsBot() {
  useGameStore.getState().startLocalGame({
    mapId: 'usa',
    playerNames: ['Me', 'Bot'],
    playerColors: ['red', 'blue'],
    playerTypes: ['human', 'ai'],
    seed: 5,
  });
  return useGameStore.getState();
}

const keepFirstTwo = (playerId: string) => ({
  type: 'keepTickets' as const,
  playerId,
  keptTicketIds: useGameStore
    .getState()
    .game!.players.find((p) => p.id === playerId)!
    .pendingTickets!.tickets.slice(0, 2)
    .map((t) => t.id),
});

describe('Seat control: nobody acts for another player', () => {
  it("refuses a person's actions for a bot seat, but lets the AI driver play it", () => {
    const store = startHumanVsBot();

    store.dispatch(keepFirstTwo('p1'));
    expect(useGameStore.getState().error).toMatch(/bot/i);
    expect(useGameStore.getState().game!.players[1]!.pendingTickets).not.toBeNull();

    store.dispatch(keepFirstTwo('p1'), { byBot: true });
    expect(useGameStore.getState().game!.players[1]!.pendingTickets).toBeNull();
  });

  it("refuses the AI driver acting for a human seat", () => {
    const store = startHumanVsBot();
    store.dispatch(keepFirstTwo('p0'), { byBot: true });
    expect(useGameStore.getState().error).toMatch(/isn't a bot/);
    expect(useGameStore.getState().game!.players[0]!.pendingTickets).not.toBeNull();
  });

  it("refuses drawing cards for a bot on the bot's turn", () => {
    const store = startHumanVsBot();
    store.dispatch(keepFirstTwo('p0'));
    store.dispatch(keepFirstTwo('p1'), { byBot: true });
    // My turn: two blind draws pass the turn to the bot
    store.dispatch({ type: 'drawDeckCard', playerId: 'p0' });
    store.dispatch({ type: 'drawDeckCard', playerId: 'p0' });
    const before = useGameStore.getState().game!;
    expect(before.currentPlayerIndex).toBe(1);

    store.dispatch({ type: 'drawDeckCard', playerId: 'p1' });
    expect(useGameStore.getState().error).toMatch(/bot/i);
    expect(useGameStore.getState().game).toBe(before);
  });
});
