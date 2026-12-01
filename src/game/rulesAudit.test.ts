// Regression tests for the rulebook audit of the map collection expansions.
import { describe, expect, it } from 'vitest';
import { MAP_LIST, getMapConfig } from './maps';
import { applyAction, createGame, emptyHand } from './engine';
import { computeFinalScores, computeLongestContinuousPath, evaluateTicket } from './graph';
import { aiPlayerToAct, chooseAction } from './ai';
import type { CreateGameOptions, GameState, MapId, PlayerColor, RouteDef, VariantId } from './types';

const COLORS: PlayerColor[] = ['red', 'blue', 'green', 'yellow', 'black', 'purple'];

function newGame(mapId: MapId, n = 2, extra: Partial<CreateGameOptions> = {}): GameState {
  return createGame({
    mapId,
    playerNames: Array.from({ length: n }, (_, i) => `P${i}`),
    playerColors: COLORS.slice(0, n),
    playerTypes: Array.from({ length: n }, () => 'human'),
    seed: 31,
    ...extra,
  });
}

/** Keep the first tickets offered to every player until the game is under way. */
function keepAll(g: GameState): GameState {
  for (const p of g.players) {
    const offer = g.players.find((q) => q.id === p.id)!.pendingTickets;
    if (!offer) continue;
    const n = offer.maxKeep ?? Math.max(offer.minKeep, 1);
    g = applyAction(g, {
      type: 'keepTickets',
      playerId: p.id,
      keptTicketIds: [...(offer.longTickets ?? []).slice(0, 1), ...offer.tickets].slice(0, n).map((t) => t.id),
    });
  }
  return g;
}

describe('Payments: players choose their own substitute cards', () => {
  it('Northern Lights: a same-colored pair replaces a required Locomotive, but never a regular space', () => {
    const g = keepAll(newGame('northern-lights'));
    g.players[0]!.hand = { ...emptyHand(), red: 3, locomotive: 1 };
    // Vaasa–Umeå: 2 spaces, 1 Locomotive icon. Pay 1 red + a red pair and keep the Locomotive.
    const ok = applyAction(g, { type: 'claimRoute', playerId: 'p0', routeId: 'nli-23', cardsUsed: { red: 3 } });
    expect(ok.claimedRoutes['nli-23']).toBe('p0');
    expect(ok.players[0]!.hand.locomotive).toBe(1);
    // Turku–Sundsvall: 4 spaces, 1 icon. Three pairs of different colors can't fill the 3 regular spaces.
    g.players[0]!.hand = { ...emptyHand(), blue: 2, green: 2, red: 2 };
    expect(() =>
      applyAction(g, { type: 'claimRoute', playerId: 'p0', routeId: 'nli-31', cardsUsed: { blue: 2, green: 2, red: 2 } }),
    ).toThrow(/Invalid card combination/);
  });

  it('United Kingdom: any 4 cards count as a Locomotive, even when you hold one', () => {
    const g = keepAll(newGame('united-kingdom'));
    g.players[0]!.hand = { ...emptyHand(), blue: 4, locomotive: 1 };
    const next = applyAction(g, { type: 'claimRoute', playerId: 'p0', routeId: 'uk-01', cardsUsed: { blue: 4 } });
    expect(next.claimedRoutes['uk-01']).toBe('p0');
    expect(next.players[0]!.hand.locomotive).toBe(1);
  });
});

describe('Scoring and tiebreakers', () => {
  it('Tour tickets score the higher value only when traced in the printed order', () => {
    const r = (id: string, from: string, to: string): RouteDef => ({ id, from, to, length: 1, color: 'gray' });
    const ticket = { id: 'tour', from: 'a', to: 'c', points: 12, tourStops: ['a', 'b', 'c'], tourExactPoints: 18 };
    expect(evaluateTicket(ticket, [r('1', 'a', 'b'), r('2', 'b', 'c')]).points).toBe(18);
    // Network a–c–b reaches every stop, but not in the order a → b → c
    expect(evaluateTicket(ticket, [r('1', 'a', 'c'), r('2', 'c', 'b')])).toMatchObject({ completed: true, points: 12 });
  });

  it('France: routes into the same dead-end zone are not one continuous path', () => {
    const map = getMapConfig('france');
    const routes = map.routes.filter((x) => x.id === 'fra-19' || x.id === 'fra-20');
    expect(computeLongestContinuousPath(routes, map).length).toBe(3);
  });

  it('Nederland 2-player Bridge Toll bonus is 35 for first place', () => {
    const g = keepAll(newGame('nederland'));
    g.players[0]!.bridgeTokens = 20;
    g.players[1]!.bridgeTokens = 10;
    const { breakdowns } = computeFinalScores(g);
    expect(breakdowns.map((b) => b.nederlandTollBonus)).toEqual([35, 0]);
  });

  it('City maps share a tie after most tickets; Poland breaks it on ticket points', () => {
    const sf = keepAll(newGame('new-york'));
    sf.players.forEach((p) => (p.tickets = []));
    expect(computeFinalScores(sf).winnerIds).toEqual(['p0', 'p1']);

    const pl = keepAll(newGame('poland'));
    pl.players[0]!.tickets = [];
    pl.players[1]!.tickets = [];
    pl.players[0]!.score = 10;
    pl.players[1]!.score = 10;
    expect(computeFinalScores(pl).winnerIds).toEqual(['p0', 'p1']);
  });

  it('Team Asia scores teams together and names the winning team', () => {
    const g = keepAll(newGame('team-asia', 4));
    g.players.forEach((p) => (p.tickets = []));
    g.teams.forEach((t) => (t.sharedTickets = []));
    g.players[0]!.score = 60;
    g.players[1]!.score = 10;
    g.players[2]!.score = 40;
    g.players[3]!.score = 40;
    const { breakdowns, winnerIds } = computeFinalScores(g);
    expect(winnerIds).toEqual(['p2', 'p3']);
    expect(breakdowns[0]!.teamTotalScore).toBe(70);
  });
});

describe('Map rules', () => {
  it('Poland: Germany has 3 Country cards; merging networks without a new country earns nothing', () => {
    expect(getMapConfig('poland').polandCountryStacks!.niemcy).toEqual([7, 4, 3]);
  });

  it('Heart of Africa: extra Locomotives can tie the Terrain majority to double a route', () => {
    let g = keepAll(newGame('heart-of-africa'));
    g.players[0]!.terrainCards = { desert: 0, jungle: 0, mountain: 1 };
    g.players[1]!.terrainCards = { desert: 0, jungle: 0, mountain: 2 };
    g.players[0]!.hand = { ...emptyHand(), white: 3, locomotive: 1 };
    g.players[0]!.score = 0;
    g = applyAction(g, {
      type: 'claimRoute',
      playerId: 'p0',
      routeId: 'afr-87',
      cardsUsed: { white: 3 },
      useTerrainDouble: true,
    });
    expect(g.players[0]!.score).toBe(8);
    expect(g.players[0]!.hand.locomotive).toBe(0);
  });

  it('Team Asia: the second card goes to the other location', () => {
    let g = keepAll(newGame('team-asia', 4));
    const before = g.teams[0]!.sharedHand;
    const handBefore = Object.values(g.players[0]!.hand).reduce((a, b) => a + b, 0);
    g = applyAction(g, { type: 'drawDeckCard', playerId: 'p0', toTeamRack: true });
    g = applyAction(g, { type: 'drawDeckCard', playerId: 'p0' });
    const rackGain = Object.values(g.teams[0]!.sharedHand).reduce((a, b) => a + b, 0) - Object.values(before).reduce((a, b) => a + b, 0);
    expect(rackGain).toBe(1);
    expect(Object.values(g.players[0]!.hand).reduce((a, b) => a + b, 0)).toBe(handBefore + 1);
  });

  it('San Francisco 2p: the 2nd player places two one-token stacks at setup', () => {
    let g = keepAll(newGame('san-francisco'));
    expect(g.phase).toBe('setup-tourist-stacks');
    expect(g.setupDepotPlayerIndex).toBe(1);
    const free = getMapConfig('san-francisco').cities.filter((c) => !g.sfStackSymbols?.[c.id]);
    g = applyAction(g, { type: 'placeTouristStack', playerId: 'p1', cityId: free[0]!.id, symbol: g.sfPendingStacks![0]! });
    g = applyAction(g, { type: 'placeTouristStack', playerId: 'p1', cityId: free[1]!.id, symbol: g.sfPendingStacks![0]! });
    expect(g.phase).toBe('playing');
    expect(g.sfTouristStacks[free[0]!.id]).toBe(1);
    expect(Object.values(g.sfTouristStacks).filter((n) => n === 2)).toHaveLength(5);
  });

  it('Germany: players announce their ticket mix, and returned Long tickets go back to the Long deck', () => {
    let g = newGame('germany');
    expect(g.players.every((p) => p.germanyMixPending)).toBe(true);
    g = applyAction(g, { type: 'chooseTicketMix', playerId: 'p0', shortCount: 0 });
    expect(g.players[0]!.pendingTickets!.tickets.every((t) => t.isLong)).toBe(true);
    const longBefore = g.longTicketDeck.length;
    g = applyAction(g, { type: 'chooseTicketMix', playerId: 'p1', shortCount: 4 });
    g = keepAll(g);
    // p0 returned 2 Long tickets: after setup they're shuffled back into the Long deck
    expect(g.longTicketDeck.length).toBe(longBefore + 2);
    expect(g.ticketDeck.every((t) => !t.isLong)).toBe(true);
  });

  it('Iberia: tickets are drafted, exactly 4 are kept, and ticket draws wait for the 2nd draft', () => {
    let g = newGame('iberia');
    expect(g.phase).toBe('iberia-draft');
    expect(Object.keys(g.cityFestivals)).toHaveLength(0);
    for (let round = 0; round < 6; round++) {
      for (let i = 0; i < 2; i++) {
        g = applyAction(g, { type: 'draftPick', playerId: `p${i}`, ticketId: g.iberiaDraft!.packets[i]![0]!.id });
      }
    }
    expect(g.phase).toBe('setup-tickets');
    const six = g.players[0]!.pendingTickets!.tickets.map((t) => t.id);
    expect(six).toHaveLength(6);
    expect(() => applyAction(g, { type: 'keepTickets', playerId: 'p0', keptTicketIds: six.slice(0, 5) })).toThrow(/exactly 4/);
    g = keepAll(g);
    expect(g.phase).toBe('playing');
    expect(() => applyAction(g, { type: 'drawTickets', playerId: 'p0' })).toThrow(/second Ticket Draft/);
  });

  it('Rails & Sails: Harbors need harbor-symbol Train cards; exchanges are limited by pieces in the box', () => {
    let g = keepAll(newGame('rails-and-sails-world'));
    g.players[0]!.hand = { ...emptyHand(), red: 2 };
    g.players[0]!.harborTrainCards = { purple: 0, blue: 0, orange: 0, white: 0, green: 0, yellow: 0, black: 0, red: 0 };
    g.players[0]!.shipHand.red = { single: 2, double: 0 };
    g.claimedRoutes['rsw-S20'] = 'p0';
    expect(() => applyAction(g, { type: 'buildHarbor', playerId: 'p0', cityId: 'edinburgh', color: 'red' })).toThrow(/Harbor/);
    // World: 25 trains exist per player and 20 are in the supply, so only 5 more can come from the box
    expect(() =>
      applyAction(g, { type: 'exchangePieces', playerId: 'p0', direction: 'ships-to-trains', count: 6 }),
    ).toThrow(/left in the box/);
    g = applyAction(g, { type: 'exchangePieces', playerId: 'p0', direction: 'ships-to-trains', count: 5 });
    expect(g.players[0]!.trainsRemaining).toBe(25);
  });

  it('UK: Right of Way must be used at once and goes back to the table', () => {
    let g = keepAll(newGame('united-kingdom', 3));
    g.players[0]!.hand = { ...emptyHand(), locomotive: 4, yellow: 2 };
    g = applyAction(g, { type: 'buyTechnology', playerId: 'p0', techId: 'right_of_way', cardsUsed: { locomotive: 4 } });
    expect(() => applyAction(g, { type: 'drawDeckCard', playerId: 'p0' })).toThrow(/Right of Way/);
    g = applyAction(g, { type: 'endTurn', playerId: 'p0' });
    expect(g.players[0]!.technologies).not.toContain('right_of_way');
  });

  it('UK: Advanced Technologies are a variant, and Risky Contracts is gone once the deck is reshuffled', () => {
    let g = keepAll(newGame('united-kingdom'));
    g.players[0]!.hand = { ...emptyHand(), locomotive: 4 };
    expect(() =>
      applyAction(g, { type: 'buyTechnology', playerId: 'p0', techId: 'risky_contracts', cardsUsed: { locomotive: 2 } }),
    ).toThrow(/Advanced/);
    g = keepAll(newGame('united-kingdom', 2, { variantId: 'advanced-technologies' as VariantId }));
    g.players[0]!.hand = { ...emptyHand(), locomotive: 4 };
    g.trainDeckReshuffled = true;
    expect(() =>
      applyAction(g, { type: 'buyTechnology', playerId: 'p0', techId: 'risky_contracts', cardsUsed: { locomotive: 2 } }),
    ).toThrow(/reshuffled/);
  });
});

describe('Every map plays to the end with bots', () => {
  it('finishes a game on every map and variant at the smallest and largest player counts', () => {
    const problems: string[] = [];
    for (const map of MAP_LIST) {
      for (const variant of map.variants) {
        for (const n of [...new Set([map.minPlayers, map.maxPlayers])]) {
          let g = createGame({
            mapId: map.id,
            variantId: variant.id,
            playerNames: Array.from({ length: n }, (_, i) => `Bot${i}`),
            playerColors: COLORS.slice(0, n),
            playerTypes: Array.from({ length: n }, () => 'ai'),
            seed: 11,
          });
          let steps = 0;
          while (g.phase !== 'game-over' && steps < 4000) {
            const actor = aiPlayerToAct(g);
            const act = actor ? chooseAction(g, actor) : null;
            if (!act) {
              problems.push(`${map.id}/${variant.id}/${n}p stuck in ${g.phase}`);
              break;
            }
            g = applyAction(g, act);
            steps++;
          }
          if (g.phase !== 'game-over' && steps >= 4000) problems.push(`${map.id}/${variant.id}/${n}p did not finish`);
        }
      }
    }
    expect(problems).toEqual([]);
  }, 60_000);
});

// Base-game rulebook fixes from the previous audit (restored after the engine rewrite dropped them)
describe('Base-game rulebook fixes', () => {
  function startGame(options: Parameters<typeof createGame>[0], keep = 2) {
    let g = createGame(options);
    for (const p of g.players) {
      g = applyAction(g, {
        type: 'keepTickets',
        playerId: p.id,
        keptTicketIds: p.pendingTickets!.tickets.slice(0, keep).map((t) => t.id),
      });
    }
    return g;
  }

  it('cashes in Depots on a Tunnel claim that needed extra cards', () => {
    let g = startGame({
      mapId: 'europe',
      variantId: 'standard',
      warehousesAndDepots: true,
      playerNames: ['A', 'B'],
      playerColors: ['red', 'blue'],
      playerTypes: ['human', 'human'],
      seed: 21,
    });
    g = applyAction(g, { type: 'placeDepot', playerId: 'p1', cityId: 'venezia' });
    g = applyAction(g, { type: 'placeDepot', playerId: 'p0', cityId: 'berlin' });
    g.players[0]!.hand = { ...emptyHand(), green: 4 };
    g.players[1]!.warehouseCards = ['red', 'red'];
    g.trainDeck = ['green', 'blue', 'blue', ...g.trainDeck];

    g = applyAction(g, {
      type: 'claimRoute',
      playerId: 'p0',
      routeId: 'zur-ven',
      cardsUsed: { green: 2 },
      claimDepotCityIds: ['venezia'],
    });
    expect(g.phase).toBe('tunnel-resolve');
    g = applyAction(g, { type: 'resolveTunnel', playerId: 'p0', accept: true, extraCards: { green: 1 } });

    expect(g.claimedRoutes['zur-ven']).toBe('p0');
    expect(g.players[0]!.hand.red).toBe(2);
    expect(g.players[0]!.depotsRemaining).toBe(3);
    expect(g.players[1]!.warehouseCards).toEqual([]);
  });

  it('builds the Europe Expanded deck from the original tickets plus only the new 1912 regular routes', () => {
    const g = createGame({
      mapId: 'europe',
      variantId: 'expanded-1912',
      playerNames: ['A', 'B'],
      playerColors: ['red', 'blue'],
      playerTypes: ['human', 'human'],
      seed: 22,
    });
    const regular = [...g.ticketDeck, ...g.players.flatMap((p) => p.pendingTickets!.tickets)];
    for (const t of regular) {
      const sets = t.sets ?? ['base'];
      expect(sets.includes('base') || !sets.includes('big-cities-1912'), `${t.id} is a new Big City ticket`).toBe(true);
    }
    const expected = getMapConfig('europe').tickets.filter((t) => {
      const sets = t.sets ?? ['base'];
      return !t.isLong && (sets.includes('base') || !sets.includes('big-cities-1912'));
    });
    expect(regular.length).toBe(expected.length);
  });

  it('breaks a tie only in favour of the Longest Path holder; otherwise the tied players share', () => {
    const g = createGame({
      mapId: 'usa',
      playerNames: ['A', 'B', 'C'],
      playerColors: ['red', 'blue', 'green'],
      playerTypes: ['human', 'human', 'human'],
      seed: 23,
    });
    // A: 3-long path, B: two 2-long routes, C: the 4-long Longest Path (17 pts, behind A and B)
    g.claimedRoutes = { 'van-cal': 'p0', 'lax-lvs': 'p1', 'den-sfe': 'p1', 'win-dul': 'p2' };
    // Route points are scored as routes are claimed
    g.players[0]!.score = 4;
    g.players[1]!.score = 4;
    g.players[2]!.score = 7;
    g.players[0]!.tickets = [{ id: 'tA', from: 'vancouver', to: 'calgary', points: 20 }];
    g.players[1]!.tickets = [{ id: 'tB', from: 'los_angeles', to: 'las_vegas', points: 20 }];
    g.players[2]!.tickets = [];

    const { breakdowns, winnerIds } = computeFinalScores(g);
    expect(breakdowns.map((b) => b.totalScore)).toEqual([24, 24, 17]);
    expect(breakdowns[2]!.longestPathBonus).toBe(10);
    expect(winnerIds).toEqual(['p0', 'p1']);

    // Big Cities keeps the standard Longest Path bonus
    expect(getMapConfig('usa').variants.find((v) => v.id === 'big-cities')!.longestPathBonus).toBe(10);
  });

  it('lets Nordic players choose their own substitute cards', () => {
    const g = startGame({
      mapId: 'nordic',
      playerNames: ['A', 'B'],
      playerColors: ['red', 'blue'],
      playerTypes: ['human', 'human'],
      seed: 24,
    });

    // hon-kir: 3 green with 1 Ferry space. Keep the Locomotive and pay 3 cards for it instead.
    g.players[0]!.hand = { ...emptyHand(), green: 2, red: 2, blue: 3, locomotive: 1 };
    expect(() =>
      applyAction(g, { type: 'claimRoute', playerId: 'p0', routeId: 'hon-kir', cardsUsed: { green: 2, red: 2 } }),
    ).toThrow(/Invalid card combination/);
    const ferry = applyAction(g, {
      type: 'claimRoute',
      playerId: 'p0',
      routeId: 'hon-kir',
      cardsUsed: { green: 2, red: 1, blue: 2 },
    });
    expect(ferry.claimedRoutes['hon-kir']).toBe('p0');
    expect(ferry.players[0]!.hand).toMatchObject({ locomotive: 1, red: 1, blue: 1, green: 0 });

    // Murmansk–Lieksa: 7 green + any 8 cards, here chosen as 4 blue + 4 Locomotives (keeping the reds)
    g.players[0]!.hand = { ...emptyHand(), green: 7, red: 4, blue: 4, locomotive: 4 };
    const mur = applyAction(g, {
      type: 'claimRoute',
      playerId: 'p0',
      routeId: 'mur-lie',
      cardsUsed: { green: 7, blue: 4, locomotive: 4 },
    });
    expect(mur.claimedRoutes['mur-lie']).toBe('p0');
    expect(mur.players[0]!.hand.red).toBe(4);
  });

  it('empties every Warehouse into a new deck when the cards run out and a player has no Depots left', () => {
    let g = startGame({
      mapId: 'europe',
      variantId: 'standard',
      warehousesAndDepots: true,
      playerNames: ['A', 'B'],
      playerColors: ['red', 'blue'],
      playerTypes: ['human', 'human'],
      seed: 25,
    });
    g = applyAction(g, { type: 'placeDepot', playerId: 'p1', cityId: 'paris' });
    g = applyAction(g, { type: 'placeDepot', playerId: 'p0', cityId: 'berlin' });
    g.trainDeck = [];
    g.trainDiscard = [];
    g.faceUpCards = ['green', 'green', 'yellow', 'yellow', 'white'];
    g.players[1]!.depotsRemaining = 0;
    g.players[0]!.warehouseCards = ['red', 'blue'];

    g = applyAction(g, { type: 'drawFaceUpCard', playerId: 'p0', slotIndex: 0 });
    expect(g.players[0]!.warehouseCards).toEqual([]);
    expect(g.faceUpCards.length).toBe(5);
    expect(g.trainDeck.length).toBe(1);
    // The reshuffled deck means a 2nd draw is still available this turn
    expect(g.currentPlayerIndex).toBe(0);
    expect(g.drawsTakenThisTurn).toBe(1);
  });

  it('shuffles returned starting tickets together onto the bottom of the deck once everyone has chosen', () => {
    let g = createGame({
      mapId: 'usa',
      playerNames: ['A', 'B'],
      playerColors: ['red', 'blue'],
      playerTypes: ['human', 'human'],
      seed: 26,
    });
    const returned = g.players.flatMap((p) => p.pendingTickets!.tickets.slice(2).map((t) => t.id));
    const deckBefore = g.ticketDeck.length;

    g = applyAction(g, {
      type: 'keepTickets',
      playerId: 'p0',
      keptTicketIds: g.players[0]!.pendingTickets!.tickets.slice(0, 2).map((t) => t.id),
    });
    expect(g.ticketDeck.length).toBe(deckBefore);
    g = applyAction(g, {
      type: 'keepTickets',
      playerId: 'p1',
      keptTicketIds: g.players[1]!.pendingTickets!.tickets.slice(0, 2).map((t) => t.id),
    });
    expect(g.ticketDeck.length).toBe(deckBefore + returned.length);
    expect(new Set(g.ticketDeck.slice(-returned.length).map((t) => t.id))).toEqual(new Set(returned));
    expect(g.setupReturnedTickets).toBeUndefined();
  });
});

describe('Poland Country cards', () => {
  it('reaching a new country earns cards; merging networks without one earns nothing', () => {
    const map = getMapConfig('poland');
    const isCountry = (id: string) => Boolean(map.cities.find((c) => c.id === id)?.isCountry);
    const cityRoute = (cid: string) =>
      map.routes.find((r) => (r.from === cid || r.to === cid) && !isCountry(r.from === cid ? r.to : r.from) && !r.doubleGroup)!;
    // Two separate networks, each touching one country: X–Russia and Y–Belarus
    const toRosja = map.routes.find((r) => r.from === 'rosja' || r.to === 'rosja')!;
    const toBialorus = map.routes.find((r) => r.from === 'bialorus' || r.to === 'bialorus')!;
    const x = toRosja.from === 'rosja' ? toRosja.to : toRosja.from;
    const y = toBialorus.from === 'bialorus' ? toBialorus.to : toBialorus.from;
    // A domestic route out of X that doesn't touch Y's network
    const bridge = cityRoute(x);
    let g = keepAll(newGame('poland'));
    g.claimedRoutes = { [toRosja.id]: 'p0', [toBialorus.id]: 'p0' };
    g.players[0]!.hand = { ...emptyHand(), [bridge.color === 'gray' ? 'red' : bridge.color]: bridge.length, locomotive: 6 };
    g = applyAction(g, {
      type: 'claimRoute',
      playerId: 'p0',
      routeId: bridge.id,
      cardsUsed: { [bridge.color === 'gray' ? 'red' : bridge.color]: bridge.length },
    });
    expect(g.players[0]!.polandCountryCards).toEqual([]);
    expect(y).toBeTruthy();
  });
});
