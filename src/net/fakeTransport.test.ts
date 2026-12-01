import { beforeEach, describe, expect, it } from 'vitest';
import { createFakeTransport, resetFakeServer } from './fakeTransport';
import type { LobbyState } from './types';
import type { RoomEvents } from './transport';

function emptyEvents(): RoomEvents {
  return {
    lobby: () => {},
    start: () => {},
    action: () => {},
    chat: () => {},
    presence: () => {},
    connected: () => {},
  };
}

describe('FakeTransport & Firebase Room Protocol', () => {
  beforeEach(() => {
    resetFakeServer();
  });

  it('creates a room, joins from a second client, and orders write-once action slots', async () => {
    const t1 = createFakeTransport();
    const t2 = createFakeTransport();

    const initialLobby: LobbyState = {
      hostUuid: 'u-host',
      seats: [{ uuid: 'u-host', name: 'Host', isAI: false, color: 'red' }],
      seed: 123,
      game: { mapId: 'usa', variantId: 'standard' },
    };

    const hostConn = await t1.createRoom(
      'ABCD',
      { hostUuid: 'u-host', createdAt: Date.now(), build: 'test' },
      initialLobby,
      { uuid: 'u-host', name: 'Host' },
      emptyEvents(),
    );
    expect(hostConn).not.toBeNull();

    // Duplicate room code returns null
    const dup = await t1.createRoom(
      'ABCD',
      { hostUuid: 'u-host', createdAt: Date.now(), build: 'test' },
      initialLobby,
      { uuid: 'u-host', name: 'Host' },
      emptyEvents(),
    );
    expect(dup).toBeNull();

    const receivedActions: number[] = [];
    const guestConn = await t2.joinRoom(
      'ABCD',
      { uuid: 'u-guest', name: 'Guest' },
      {
        ...emptyEvents(),
        action: (seq) => receivedActions.push(seq),
      },
    );
    expect(guestConn).not.toBeNull();

    await hostConn!.start({
      options: {
        mapId: 'usa',
        variantId: 'standard',
        playerNames: ['Host', 'Guest'],
        playerColors: ['red', 'blue'],
        playerTypes: ['human', 'human'],
        seed: 123,
      },
      seatUuids: ['u-host', 'u-guest'],
      hostUuid: 'u-host',
      startedAt: Date.now(),
      check: '12345678',
    });

    const ok1 = await hostConn!.appendAction(0, {
      action: { type: 'drawDeckCard', playerId: 'p0' },
      nonce: 'n1',
      at: 1000,
    });
    expect(ok1).toBe(true);

    // Second write to slot 0 must return false (slot already taken)
    const okDup = await guestConn!.appendAction(0, {
      action: { type: 'drawDeckCard', playerId: 'p1' },
      nonce: 'n2',
      at: 1001,
    });
    expect(okDup).toBe(false);
    expect(receivedActions).toEqual([0]);
  });
});
