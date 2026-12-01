import { describe, expect, it } from 'vitest';
import { MAP_LIST, getMapConfig } from './maps';
import {
  applyAction,
  createGame,
  emptyHand,
  getClaimPaymentOptions,
  getStationPaymentOptions,
  handTotal,
} from './engine';
import {
  areCitiesConnected,
  computeFinalScores,
  computeLargestConnectedCityCount,
  computeLondonDistrictPoints,
  computeLongestContinuousPath,
  computeMandalaBonus,
  computeNewYorkTouristPoints,
  evaluateTicket,
  findOptimalStationAssignments,
  hasTwoEdgeDisjointPaths,
} from './graph';
import { aiPlayerToAct, chooseAction } from './ai';

describe('Map & Ticket Data Integrity across all maps', () => {
  for (const map of MAP_LIST) {
    it(`${map.name} (${map.id}) has valid cities, routes, and connected tickets`, () => {
      const cityIds = new Set(map.cities.map((c) => c.id));
      expect(cityIds.size).toBe(map.cities.length);

      const routeIds = new Set<string>();
      for (const r of map.routes) {
        expect(routeIds.has(r.id), `duplicate route id ${r.id}`).toBe(false);
        routeIds.add(r.id);
        expect(cityIds.has(r.from), `missing from city ${r.from} on ${r.id}`).toBe(true);
        expect(cityIds.has(r.to), `missing to city ${r.to} on ${r.id}`).toBe(true);
        expect(map.routeScoring[r.length], `missing score for length ${r.length} on ${map.id}`).toBeGreaterThan(0);
      }

      const ticketIds = new Set<string>();
      for (const t of map.tickets) {
        expect(ticketIds.has(t.id), `duplicate ticket id ${t.id}`).toBe(false);
        ticketIds.add(t.id);
        expect(cityIds.has(t.from), `missing ticket from ${t.from} on ${t.id}`).toBe(true);
        if (t.countryPoints && t.countryPoints.length > 0) {
          for (const cp of t.countryPoints) {
            expect(cityIds.has(cp.countryId), `missing country ${cp.countryId} on ${t.id}`).toBe(true);
            expect(areCitiesConnected(map.routes, t.from, cp.countryId)).toBe(true);
          }
        } else {
          expect(cityIds.has(t.to), `missing ticket to ${t.to} on ${t.id}`).toBe(true);
          expect(areCitiesConnected(map.routes, t.from, t.to)).toBe(true);
        }
      }
    });
  }
});

describe('Base Game (USA) & USA 1910 Rules', () => {
  it('sets up 110 train cards, 45 trains per player, and enforces 2-draw face-up locomotive rule', () => {
    let g = createGame({
      mapId: 'usa',
      variantId: 'standard',
      playerNames: ['Alice', 'Bob'],
      playerColors: ['red', 'blue'],
      playerTypes: ['human', 'human'],
      seed: 42,
    });

    expect(g.players[0]!.trainsRemaining).toBe(45);
    expect(handTotal(g.players[0]!.hand)).toBe(4);
    expect(g.faceUpCards.length).toBe(5);
    // 110 total train cards = 2*4 in hands + 5 face-up + deck + discard
    const totalCards =
      handTotal(g.players[0]!.hand) +
      handTotal(g.players[1]!.hand) +
      g.faceUpCards.length +
      g.trainDeck.length +
      g.trainDiscard.length;
    expect(totalCards).toBe(110);

    // Complete initial ticket selection
    for (const p of g.players) {
      g = applyAction(g, {
        type: 'keepTickets',
        playerId: p.id,
        keptTicketIds: p.pendingTickets!.tickets.slice(0, 2).map((t) => t.id),
      });
    }
    expect(g.phase).toBe('playing');

    // Force a locomotive into slot 0 and non-locomotive into slot 1
    g = {
      ...g,
      faceUpCards: ['locomotive', 'blue', 'red', 'green', 'yellow'],
    };

    // Drawing a non-locomotive first leaves the player on the same turn with drawsTakenThisTurn = 1
    const gAfterFirst = applyAction(g, {
      type: 'drawFaceUpCard',
      playerId: 'p0',
      slotIndex: 1,
    });
    expect(gAfterFirst.currentPlayerIndex).toBe(0);
    expect(gAfterFirst.drawsTakenThisTurn).toBe(1);

    // Cannot draw face-up locomotive as second card!
    expect(() =>
      applyAction(gAfterFirst, {
        type: 'drawFaceUpCard',
        playerId: 'p0',
        slotIndex: 0,
      }),
    ).toThrow(/second card/i);

    // Drawing face-up locomotive as FIRST card immediately ends the turn!
    const gLocoFirst = applyAction(g, {
      type: 'drawFaceUpCard',
      playerId: 'p0',
      slotIndex: 0,
    });
    expect(gLocoFirst.currentPlayerIndex).toBe(1);
    expect(gLocoFirst.drawsTakenThisTurn).toBe(0);
  });

  it('enforces double-route rules in 2-3p vs 4-5p on USA', () => {
    let g2 = createGame({
      mapId: 'usa',
      variantId: 'standard',
      playerNames: ['A', 'B'],
      playerColors: ['red', 'blue'],
      playerTypes: ['human', 'human'],
      seed: 1,
    });
    for (const p of g2.players) {
      g2 = applyAction(g2, {
        type: 'keepTickets',
        playerId: p.id,
        keptTicketIds: p.pendingTickets!.tickets.slice(0, 2).map((t) => t.id),
      });
    }
    g2.players[0]!.hand = { ...emptyHand(), yellow: 5 };
    g2.players[1]!.hand = { ...emptyHand(), red: 5 };

    // Player 0 claims bos-nyc-1 (length 2 yellow)
    g2 = applyAction(g2, {
      type: 'claimRoute',
      playerId: 'p0',
      routeId: 'bos-nyc-1',
      cardsUsed: { yellow: 2 },
    });
    expect(g2.players[0]!.score).toBe(2);

    // In 2-player game, Player 1 cannot claim bos-nyc-2!
    expect(() =>
      applyAction(g2, {
        type: 'claimRoute',
        playerId: 'p1',
        routeId: 'bos-nyc-2',
        cardsUsed: { red: 2 },
      }),
    ).toThrow(/only 1 track/i);
  });

  it('supports USA 1910 Mega Game (deal 5 keep >=3, draw 4 keep >=1, both Longest Path & Globetrotter)', () => {
    const g = createGame({
      mapId: 'usa',
      variantId: 'mega',
      playerNames: ['A', 'B', 'C'],
      playerColors: ['red', 'blue', 'green'],
      playerTypes: ['human', 'human', 'human'],
      seed: 99,
    });
    expect(g.players[0]!.pendingTickets!.tickets.length).toBe(5);
    expect(g.players[0]!.pendingTickets!.minKeep).toBe(3);
    // Keeping only 2 must fail in Mega Game
    expect(() =>
      applyAction(g, {
        type: 'keepTickets',
        playerId: 'p0',
        keptTicketIds: g.players[0]!.pendingTickets!.tickets.slice(0, 2).map((t) => t.id),
      }),
    ).toThrow(/at least 3/i);
  });
});

describe('Europe, Ferries, Tunnels, Stations & Europa 1912 Warehouses & Depots', () => {
  it('handles Tunnel claims (extra cards required vs all-locomotive claim) and Stations', () => {
    let g = createGame({
      mapId: 'europe',
      variantId: 'standard',
      playerNames: ['A', 'B'],
      playerColors: ['red', 'blue'],
      playerTypes: ['human', 'human'],
      seed: 10,
    });
    for (const p of g.players) {
      g = applyAction(g, {
        type: 'keepTickets',
        playerId: p.id,
        keptTicketIds: p.pendingTickets!.tickets.slice(0, 2).map((t) => t.id),
      });
    }

    // Give Player 0 green cards and put 1 green + 1 locomotive + 1 blue on top of trainDeck
    g.players[0]!.hand = { ...emptyHand(), green: 4, locomotive: 1 };
    g.trainDeck = ['green', 'locomotive', 'blue', ...g.trainDeck];

    // Claiming zur-ven (length 2 green tunnel) with 2 green cards -> reveals green, locomotive, blue -> 2 extra required!
    const gTunnel = applyAction(g, {
      type: 'claimRoute',
      playerId: 'p0',
      routeId: 'zur-ven',
      cardsUsed: { green: 2 },
    });
    expect(gTunnel.phase).toBe('tunnel-resolve');
    expect(gTunnel.pendingTunnel?.extraCountRequired).toBe(2);

    // Resolve tunnel by paying 2 extra green cards
    const gResolved = applyAction(gTunnel, {
      type: 'resolveTunnel',
      playerId: 'p0',
      accept: true,
      extraCards: { green: 2 },
    });
    expect(gResolved.phase).toBe('playing');
    expect(gResolved.claimedRoutes['zur-ven']).toBe('p0');
    expect(gResolved.players[0]!.hand.green).toBe(0);

    // Player 1 builds their 1st Station in Wien (cost 1 card)
    gResolved.players[1]!.hand = { ...emptyHand(), red: 2 };
    const gStation = applyAction(gResolved, {
      type: 'buildStation',
      playerId: 'p1',
      cityId: 'wien',
      cardsUsed: { red: 1 },
    });
    expect(gStation.cityStations['wien']).toBe('p1');
    expect(gStation.players[1]!.stationsRemaining).toBe(2);
    // 2nd station for Player 1 now requires 2 cards of same color
    const p1StationOpts = getStationPaymentOptions(gStation, 'p1');
    expect(p1StationOpts.length).toBe(0); // Only 1 red card left in hand

    // Verify Station optimal route assignment for tickets
    const map = getMapConfig('europe');
    const assign = findOptimalStationAssignments(
      map,
      { 'zur-ven': 'p0' },
      'p1',
      ['zurich'],
      [{ id: 'test-t', from: 'zurich', to: 'venezia', points: 6 }],
    );
    expect(assign.assignments).toEqual([{ cityId: 'zurich', routeId: 'zur-ven' }]);
  });

  it('implements Europa 1912 Warehouses & Depots rules accurately', () => {
    let g = createGame({
      mapId: 'europe',
      variantId: 'expanded-1912',
      warehousesAndDepots: true,
      playerNames: ['A', 'B'],
      playerColors: ['red', 'blue'],
      playerTypes: ['human', 'human'],
      seed: 12,
    });
    for (const p of g.players) {
      g = applyAction(g, {
        type: 'keepTickets',
        playerId: p.id,
        keptTicketIds: p.pendingTickets!.tickets.slice(0, 2).map((t) => t.id),
      });
    }
    expect(g.phase).toBe('setup-depots');
    expect(g.setupDepotPlayerIndex).toBe(1); // Counter-clockwise starting from last player

    g = applyAction(g, { type: 'placeDepot', playerId: 'p1', cityId: 'paris' });
    g = applyAction(g, { type: 'placeDepot', playerId: 'p0', cityId: 'berlin' });
    expect(g.phase).toBe('playing');
    expect(g.players[0]!.depotsRemaining).toBe(4);
    expect(g.players[1]!.depotsRemaining).toBe(4);

    // Must place Warehouse card before drawing train cards!
    expect(() =>
      applyAction(g, { type: 'drawDeckCard', playerId: 'p0' }),
    ).toThrow(/Warehouse first/i);

    g = applyAction(g, {
      type: 'placeWarehouseCard',
      playerId: 'p0',
      targetPlayerId: 'p1',
    });
    expect(g.players[1]!.warehouseCards.length).toBe(1);

    // Claiming a route into Paris lets p0 discard 1 Depot to take p1's Warehouse cards
    g = {
      ...g,
      drawsTakenThisTurn: 0,
      warehouseCardPlacedThisTurn: false,
    };
    g.players[0]!.hand = { ...emptyHand(), purple: 2 };
    g = applyAction(g, {
      type: 'claimRoute',
      playerId: 'p0',
      routeId: 'die-par',
      cardsUsed: { purple: 1 },
      claimDepotCityIds: ['paris'],
    });
    expect(g.players[1]!.warehouseCards.length).toBe(0);
    expect(g.players[0]!.depotsRemaining).toBe(3);
  });
});

describe('Nordic Countries, Switzerland, India, Legendary Asia & City Series Rules', () => {
  it('enforces Nordic Countries locomotive restrictions, 3-for-1 ferry loco, and 4-for-1 Murmansk-Lieksa', () => {
    const g = createGame({
      mapId: 'nordic',
      playerNames: ['A', 'B'],
      playerColors: ['red', 'blue'],
      playerTypes: ['human', 'human'],
      seed: 7,
    });
    expect(g.players[0]!.trainsRemaining).toBe(40);

    // Regular route (kir-mur: 3 white) cannot use locomotives in Nordic Countries!
    g.players[0]!.hand = { ...emptyHand(), white: 2, locomotive: 2 };
    expect(getClaimPaymentOptions(g, 'p0', 'kir-mur').length).toBe(0);

    // Ferry route (hon-kir: 3 green, 1 ferry loco) can substitute 3 other cards for the missing locomotive!
    g.players[0]!.hand = { ...emptyHand(), green: 2, red: 2, blue: 1 };
    const ferryOpts = getClaimPaymentOptions(g, 'p0', 'hon-kir');
    expect(ferryOpts.length).toBeGreaterThan(0);

    // Murmansk-Lieksa (9 gray, fourForOne) can use 7 green + 8 other cards (2×4 substitute)
    g.players[0]!.hand = { ...emptyHand(), green: 7, red: 4, blue: 4 };
    const murOpts = getClaimPaymentOptions(g, 'p0', 'mur-lie');
    expect(murOpts.length).toBe(1);
  });

  it('evaluates Switzerland tunnels-only locomotives and multi-country tickets', () => {
    const g = createGame({
      mapId: 'switzerland',
      playerNames: ['A', 'B'],
      playerColors: ['red', 'blue'],
      playerTypes: ['human', 'human'],
      seed: 15,
    });
    g.players[0]!.hand = { ...emptyHand(), yellow: 0, locomotive: 2 };
    // Non-tunnel route fra-gen (1 yellow) cannot be claimed with locomotives in Switzerland!
    expect(getClaimPaymentOptions(g, 'p0', 'fra-gen').length).toBe(0);
    // Tunnel route fra-lau (2 red tunnel) CAN be claimed with locomotives!
    expect(getClaimPaymentOptions(g, 'p0', 'fra-lau').length).toBeGreaterThan(0);

    // Multi-country ticket evaluation: highest connected country scored, lowest deducted if none
    const map = getMapConfig('switzerland');
    const countryTicket = map.tickets.find((t) => t.id === 'swi-C01')!; // Basel -> France(1)/Deutschland(1)/Osterreich(7)/Italia(10)
    const noConn = evaluateTicket(countryTicket, []);
    expect(noConn).toEqual({ completed: false, points: 1 });

    const deuRoute = map.routes.find((r) => r.id === 'deu-bas-1')!;
    const withDeu = evaluateTicket(countryTicket, [deuRoute]);
    expect(withDeu).toEqual({ completed: true, points: 1 });
  });

  it('computes India Mandala (2 edge-disjoint paths) bonus accurately', () => {
    const map = getMapConfig('india');
    const r1 = map.routes.find((r) => r.id === 'del-agr')!; // delhi-agra
    const r2 = map.routes.find((r) => r.id === 'del-jai')!; // delhi-jaipur
    const r3 = map.routes.find((r) => r.id === 'jai-agr')!; // jaipur-agra

    // Only 1 path between delhi and agra -> not a Mandala
    expect(hasTwoEdgeDisjointPaths([r1], 'delhi', 'agra')).toBe(false);
    // 2 distinct paths (delhi-agra and delhi-jaipur-agra) -> Mandala!
    expect(hasTwoEdgeDisjointPaths([r1, r2, r3], 'delhi', 'agra')).toBe(true);

    const mandala = computeMandalaBonus(
      [r1, r2, r3],
      [
        { id: 't1', from: 'delhi', to: 'agra', points: 5 },
        { id: 't2', from: 'delhi', to: 'jaipur', points: 5 },
      ],
    );
    expect(mandala.count).toBe(2);
    expect(mandala.bonus).toBe(10); // 2 Mandala tickets = +10 pts
  });

  it('computes Legendary Asia Mountain Crossing points & Asian Explorer bonus', () => {
    let g = createGame({
      mapId: 'legendary-asia',
      playerNames: ['A', 'B'],
      playerColors: ['red', 'blue'],
      playerTypes: ['human', 'human'],
      seed: 21,
    });
    for (const p of g.players) {
      g = applyAction(g, {
        type: 'keepTickets',
        playerId: p.id,
        keptTicketIds: p.pendingTickets!.tickets.slice(0, 2).map((t) => t.id),
      });
    }
    // irk-ula is length 1 green with mountainX = 1 -> costs 2 trains from supply, scores 1 + 2 = 3 pts
    g.players[0]!.hand = { ...emptyHand(), green: 2 };
    g = applyAction(g, {
      type: 'claimRoute',
      playerId: 'p0',
      routeId: 'irk-ula',
      cardsUsed: { green: 1 },
    });
    expect(g.players[0]!.trainsRemaining).toBe(43); // 45 - 1 - 1
    expect(g.players[0]!.mountainTrainsDiscarded).toBe(1);
    expect(g.players[0]!.score).toBe(3);

    const map = getMapConfig('legendary-asia');
    expect(computeLargestConnectedCityCount([map.routes.find((r) => r.id === 'irk-ula')!])).toBe(2);
  });

  it('computes New York Tourist Attractions, London Districts, and Paris French Flags', () => {
    // New York
    const nyMap = getMapConfig('new-york');
    const nyRoute = nyMap.routes.find((r) => r.id === 'ny-01')!; // lincoln_center - central_park (both tourist attractions)
    expect(computeNewYorkTouristPoints(nyMap, [nyRoute])).toBe(2);

    // London District 1 (british_museum - covent_garden)
    const lonMap = getMapConfig('london');
    const lonRoute = lonMap.routes.find((r) => r.id === 'lon-12')!;
    expect(computeLondonDistrictPoints(lonMap, [lonRoute])).toEqual({
      bonus: 1,
      completedDistrictIds: [1],
    });

    // Paris French Flag (+4 pts on completing Blue + White + Red)
    let gp = createGame({
      mapId: 'paris',
      playerNames: ['A', 'B'],
      playerColors: ['red', 'blue'],
      playerTypes: ['human', 'human'],
      seed: 5,
    });
    for (const p of gp.players) {
      gp = applyAction(gp, {
        type: 'keepTickets',
        playerId: p.id,
        keptTicketIds: [p.pendingTickets!.tickets[0]!.id],
      });
    }
    gp.players[0]!.parisFlagCards = ['blue', 'white'];
    gp.players[0]!.hand = { ...emptyHand(), red: 3 };
    // Claim par-03 (length 1 red)
    gp = applyAction(gp, {
      type: 'claimRoute',
      playerId: 'p0',
      routeId: 'par-03',
      cardsUsed: { red: 1 },
    });
    expect(gp.phase).toBe('paris-flag-prompt');
    gp = applyAction(gp, {
      type: 'resolveParisFlag',
      playerId: 'p0',
      keepCard: true,
    });
    expect(gp.players[0]!.parisFlagsCompleted).toBe(1);
    expect(gp.players[0]!.parisFlagCards).toEqual([]);
    expect(gp.players[0]!.score).toBe(1 + 4); // 1 route pt + 4 flag pts
  });

  it('runs a full AI self-play game to completion and computes final scores', () => {
    let g = createGame({
      mapId: 'new-york',
      playerNames: ['Bot 1', 'Bot 2'],
      playerColors: ['red', 'blue'],
      playerTypes: ['ai', 'ai'],
      seed: 101,
    });

    let steps = 0;
    while (g.phase !== 'game-over' && steps < 400) {
      const actor = aiPlayerToAct(g);
      expect(actor).not.toBeNull();
      const act = chooseAction(g, actor!);
      expect(act).not.toBeNull();
      g = applyAction(g, act!);
      steps++;
    }

    expect(g.phase).toBe('game-over');
    expect(g.finalScores).not.toBeNull();
    expect(g.winnerIds.length).toBeGreaterThan(0);
  });
});

describe('Rulebook audit fixes', () => {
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
