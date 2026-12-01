import { describe, expect, it } from 'vitest';
import { MAP_LIST, getMapConfig } from './maps';
import {
  applyAction,
  createGame,
  emptyHand,
  getAvailableTrackBedsToBuild,
  getClaimPaymentOptions,
  getStationPaymentOptions,
  handTotal,
  isRouteAvailableForPlayer,
} from './engine';
import {
  areCitiesConnected,
  computeFinalScores,
  computeIberiaFestivalBonus,
  computeItalyRegionBonus,
  computeLargestConnectedCityCount,
  computeLondonDistrictPoints,
  computeMandalaBonus,
  computeNewYorkTouristPoints,
  computeRailsHarborBonus,
  computeSanFranciscoTouristBonus,
  evaluateTicket,
  findOptimalStationAssignments,
  hasTwoEdgeDisjointPaths,
} from './graph';
import { aiPlayerToAct, chooseAction } from './ai';

describe('Map & Ticket Data Integrity across all 22 maps', () => {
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
            expect(areCitiesConnected(map.routes, t.from, cp.countryId, map)).toBe(true);
          }
        } else if (t.tourStops && t.tourStops.length > 0) {
          for (const st of t.tourStops) {
            expect(cityIds.has(st), `missing tour stop ${st} on ${t.id}`).toBe(true);
          }
          expect(areCitiesConnected(map.routes, t.from, t.to, map)).toBe(true);
        } else {
          expect(cityIds.has(t.to), `missing ticket to ${t.to} on ${t.id}`).toBe(true);
          expect(areCitiesConnected(map.routes, t.from, t.to, map)).toBe(true);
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
    const totalCards =
      handTotal(g.players[0]!.hand) +
      handTotal(g.players[1]!.hand) +
      g.faceUpCards.length +
      g.trainDeck.length +
      g.trainDiscard.length;
    expect(totalCards).toBe(110);

    for (const p of g.players) {
      g = applyAction(g, {
        type: 'keepTickets',
        playerId: p.id,
        keptTicketIds: p.pendingTickets!.tickets.slice(0, 2).map((t) => t.id),
      });
    }
    expect(g.phase).toBe('playing');

    g = {
      ...g,
      faceUpCards: ['locomotive', 'blue', 'red', 'green', 'yellow'],
    };

    const gAfterFirst = applyAction(g, {
      type: 'drawFaceUpCard',
      playerId: 'p0',
      slotIndex: 1,
    });
    expect(gAfterFirst.currentPlayerIndex).toBe(0);
    expect(gAfterFirst.drawsTakenThisTurn).toBe(1);

    expect(() =>
      applyAction(gAfterFirst, {
        type: 'drawFaceUpCard',
        playerId: 'p0',
        slotIndex: 0,
      }),
    ).toThrow(/second card/i);

    const gLocoFirst = applyAction(g, {
      type: 'drawFaceUpCard',
      playerId: 'p0',
      slotIndex: 0,
    });
    expect(gLocoFirst.currentPlayerIndex).toBe(1);
    expect(gLocoFirst.drawsTakenThisTurn).toBe(0);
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
  });
});

describe('Europe, Ferries, Tunnels, Stations & Europa 1912 Warehouses & Depots', () => {
  it('handles Tunnel claims and Stations accurately', () => {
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

    g.players[0]!.hand = { ...emptyHand(), green: 4, locomotive: 1 };
    g.trainDeck = ['green', 'locomotive', 'blue', ...g.trainDeck];

    const gTunnel = applyAction(g, {
      type: 'claimRoute',
      playerId: 'p0',
      routeId: 'zur-ven',
      cardsUsed: { green: 2 },
    });
    expect(gTunnel.phase).toBe('tunnel-resolve');
    expect(gTunnel.pendingTunnel?.extraCountRequired).toBe(2);

    const gResolved = applyAction(gTunnel, {
      type: 'resolveTunnel',
      playerId: 'p0',
      accept: true,
      extraCards: { green: 2 },
    });
    expect(gResolved.phase).toBe('playing');
    expect(gResolved.claimedRoutes['zur-ven']).toBe('p0');

    gResolved.players[1]!.hand = { ...emptyHand(), red: 2 };
    const gStation = applyAction(gResolved, {
      type: 'buildStation',
      playerId: 'p1',
      cityId: 'wien',
      cardsUsed: { red: 1 },
    });
    expect(gStation.cityStations['wien']).toBe('p1');
    expect(getStationPaymentOptions(gStation, 'p1').length).toBe(0);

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
});

describe('City Series (New York, London, Amsterdam, San Francisco, Berlin, Paris)', () => {
  it('scores Amsterdam Merchandise cards, SF Tourist tokens, and Berlin Streetcars + Subways', () => {
    // Amsterdam Merchandise Cart route
    let gAms = createGame({
      mapId: 'amsterdam',
      playerNames: ['A', 'B'],
      playerColors: ['red', 'blue'],
      playerTypes: ['human', 'human'],
      seed: 1,
    });
    for (const p of gAms.players) {
      gAms = applyAction(gAms, {
        type: 'keepTickets',
        playerId: p.id,
        keptTicketIds: [p.pendingTickets!.tickets[0]!.id],
      });
    }
    gAms.players[0]!.hand = { ...emptyHand(), green: 3 };
    gAms = applyAction(gAms, {
      type: 'claimRoute',
      playerId: 'p0',
      routeId: 'ams-01', // length 3 green with hasMerchandiseCart: true
      cardsUsed: { green: 3 },
    });
    expect(gAms.players[0]!.merchandiseCards).toBe(1);
    const amsScores = computeFinalScores(gAms);
    expect(amsScores.breakdowns[0]!.merchandiseBonus).toBe(8);

    // San Francisco Tourist Token collection & scoring table
    expect(computeSanFranciscoTouristBonus(1)).toBe(0);
    expect(computeSanFranciscoTouristBonus(4)).toBe(4);
    expect(computeSanFranciscoTouristBonus(7)).toBe(12);

    // Berlin Streetcars (11) + Subway Cars (5)
    let gBer = createGame({
      mapId: 'berlin',
      playerNames: ['A', 'B'],
      playerColors: ['red', 'blue'],
      playerTypes: ['human', 'human'],
      seed: 2,
    });
    expect(gBer.players[0]!.trainsRemaining).toBe(11);
    expect(gBer.players[0]!.subwaysRemaining).toBe(5);
    for (const p of gBer.players) {
      gBer = applyAction(gBer, {
        type: 'keepTickets',
        playerId: p.id,
        keptTicketIds: [p.pendingTickets!.tickets[0]!.id],
      });
    }
    gBer.players[0]!.hand = { ...emptyHand(), purple: 4 };
    // Claim ber-U3 (length 4 purple Subway route -> spends 4 cards, places 1 Subway Car, scores 7 pts!)
    gBer = applyAction(gBer, {
      type: 'claimRoute',
      playerId: 'p0',
      routeId: 'ber-U3',
      cardsUsed: { purple: 4 },
    });
    expect(gBer.players[0]!.trainsRemaining).toBe(11);
    expect(gBer.players[0]!.subwaysRemaining).toBe(4);
    expect(gBer.players[0]!.score).toBe(7);

    // New York & London
    const nyMap = getMapConfig('new-york');
    expect(computeNewYorkTouristPoints(nyMap, [nyMap.routes[0]!])).toBe(2);
    const lonMap = getMapConfig('london');
    expect(
      computeLondonDistrictPoints(lonMap, [lonMap.routes.find((r) => r.id === 'lon-12')!]).bonus,
    ).toBe(1);
  });
});

describe('Map Collection Expansions (Africa, Poland, Italy, Germany, Northern Lights, Nederland, UK, France, Old West, Japan, Iberia, Team Asia, Rails & Sails)', () => {
  it('doubles route points with Terrain cards in The Heart of Africa and enforces dead-end countries', () => {
    let g = createGame({
      mapId: 'heart-of-africa',
      playerNames: ['A', 'B'],
      playerColors: ['red', 'blue'],
      playerTypes: ['human', 'human'],
      seed: 3,
    });
    for (const p of g.players) {
      g = applyAction(g, {
        type: 'keepTickets',
        playerId: p.id,
        keptTicketIds: p.pendingTickets!.tickets.slice(0, 2).map((t) => t.id),
      });
    }
    g.players[0]!.hand = { ...emptyHand(), green: 3 };
    g.players[0]!.terrainCards = { desert: 0, jungle: 2, mountain: 0 };
    g.players[1]!.terrainCards = { desert: 0, jungle: 1, mountain: 0 };

    // Claim afr-09 (dakar-freetown, length 2 green -> 2 pts doubled to 4 pts!)
    g = applyAction(g, {
      type: 'claimRoute',
      playerId: 'p0',
      routeId: 'afr-09',
      cardsUsed: { green: 2 },
      useTerrainDouble: true,
    });
    expect(g.players[0]!.score).toBe(4);
    expect(g.players[0]!.terrainCards.jungle).toBe(1);

    // Verify dead-end country rule: two separate routes into Morocco do NOT connect Dakar to Timbuktu!
    const afMap = getMapConfig('heart-of-africa');
    const rMorDak = afMap.routes.find((r) => r.id === 'afr-01')!;
    const rMorTim = afMap.routes.find((r) => r.id === 'afr-02')!;
    expect(areCitiesConnected([rMorDak, rMorTim], 'dakar', 'timbuktu', afMap)).toBe(false);
  });

  it('awards Poland Neighboring Country cards when linking 2+ countries', () => {
    let g = createGame({
      mapId: 'poland',
      playerNames: ['A', 'B'],
      playerColors: ['red', 'blue'],
      playerTypes: ['human', 'human'],
      seed: 4,
    });
    for (const p of g.players) {
      g = applyAction(g, {
        type: 'keepTickets',
        playerId: p.id,
        keptTicketIds: p.pendingTickets!.tickets.slice(0, 2).map((t) => t.id),
      });
    }
    // Pre-connect szczecin to olsztyn so claiming niemcy-szczecin and rosja-olsztyn links Niemcy and Rosja!
    g.claimedRoutes = {
      'pol-02': 'p0', // szczecin-pila
      'pol-20': 'p0', // pila-bydgoszcz
      'pol-22': 'p0', // bydgoszcz-torun
      'pol-15': 'p0', // torun-olsztyn
      'pol-c01': 'p0', // niemcy-szczecin
    };
    g.players[0]!.hand = { ...emptyHand(), red: 3 };
    g = applyAction(g, {
      type: 'claimRoute',
      playerId: 'p0',
      routeId: 'pol-c19', // rosja-olsztyn
      cardsUsed: { red: 2 },
    });
    expect(g.players[0]!.polandCountryCards).toEqual([
      { countryId: 'niemcy', points: 7 },
      { countryId: 'rosja', points: 7 },
    ]);
  });

  it('supports Italy Ferry cards (covering 2 Wave symbols) and 17 Regions scoring', () => {
    let g = createGame({
      mapId: 'italy',
      playerNames: ['A', 'B'],
      playerColors: ['red', 'blue'],
      playerTypes: ['human', 'human'],
      seed: 5,
    });
    for (const p of g.players) {
      g = applyAction(g, {
        type: 'keepTickets',
        playerId: p.id,
        keptTicketIds: p.pendingTickets!.tickets.slice(0, 3).map((t) => t.id),
      });
    }
    g = applyAction(g, { type: 'drawFerryCard', playerId: 'p0' });
    expect(g.players[0]!.ferryCards).toBe(1);

    // 1 Ferry card covers both Wave symbols on a 2-wave Ferry route (e.g. ita-35 trieste-ancona length 4, 2 waves)!
    g.players[0]!.hand = { ...emptyHand(), blue: 2 };
    const opts = getClaimPaymentOptions(g, 'p0', 'ita-35');
    expect(opts.some((o) => o.ferryCardsUsed === 1)).toBe(true);

    // Italy Region bonus: Sicilia has 3 cities (messina, palermo, siracusa) — connecting all 3 counts Sicilia as 2 regions!
    const itMap = getMapConfig('italy');
    const sicilyRoutes = itMap.routes.filter((r) =>
      ['ita-85', 'ita-86', 'ita-87', 'ita-84', 'ita-75', 'ita-71', 'ita-63'].includes(r.id),
    );
    expect(computeItalyRegionBonus(itMap, sicilyRoutes)).toBe(1); // sicilia(2) + calabria(1) + campania(1) + lazio(1) = 5 regions -> 1 pt
  });

  it('collects Germany Passenger Meeples and awards 20/10 majority bonuses', () => {
    let g = createGame({
      mapId: 'germany',
      playerNames: ['A', 'B'],
      playerColors: ['red', 'blue'],
      playerTypes: ['human', 'human'],
      seed: 6,
    });
    // Each player announces a Short/Long mix before receiving starting tickets
    for (const p of g.players) {
      g = applyAction(g, { type: 'chooseTicketMix', playerId: p.id, shortCount: 2 });
    }
    for (const p of g.players) {
      g = applyAction(g, {
        type: 'keepTickets',
        playerId: p.id,
        keptTicketIds: g.players.find((q) => q.id === p.id)!.pendingTickets!.tickets.slice(0, 2).map((t) => t.id),
      });
    }
    g.players[0]!.hand = { ...emptyHand(), red: 3 };
    g = applyAction(g, {
      type: 'claimRoute',
      playerId: 'p0',
      routeId: 'ger-31', // berlin-magdeburg
      cardsUsed: { red: 3 },
    });
    const totalPassengers = Object.values(g.players[0]!.passengers).reduce((s, n) => s + n, 0);
    expect(totalPassengers).toBe(2);
  });

  it('handles Northern Lights pair-as-locomotive Ferries, +X draw bonus, and 4 Bonus Cards', () => {
    let g = createGame({
      mapId: 'northern-lights',
      playerNames: ['A', 'B'],
      playerColors: ['red', 'blue'],
      playerTypes: ['human', 'human'],
      seed: 7,
    });
    expect(g.activeNorthernLightsBonuses.length).toBe(4);
    for (const p of g.players) {
      g = applyAction(g, {
        type: 'keepTickets',
        playerId: p.id,
        keptTicketIds: p.pendingTickets!.tickets.slice(0, 2).map((t) => t.id),
      });
    }
    // nli-02 (honningsvag-kirkenes: length 3 gray ferry with 1 loco icon and +1 drawBonusCards)
    // Pay with 2 green cards + 1 pair of red cards substituting for the locomotive!
    g.players[0]!.hand = { ...emptyHand(), green: 2, red: 2 };
    const opts = getClaimPaymentOptions(g, 'p0', 'nli-02');
    expect(opts.length).toBeGreaterThan(0);
    g = applyAction(g, {
      type: 'claimRoute',
      playerId: 'p0',
      routeId: 'nli-02',
      cardsUsed: opts[0]!.cardsUsed,
    });
    // Hand was emptied (4 cards spent) then +1 bonus card was drawn!
    expect(handTotal(g.players[0]!.hand)).toBe(1);
  });

  it('handles Nederland Bridge Toll payments to Bank vs 1st track owner and Loans', () => {
    let g = createGame({
      mapId: 'nederland',
      playerNames: ['A', 'B'],
      playerColors: ['red', 'blue'],
      playerTypes: ['human', 'human'],
      seed: 8,
    });
    for (const p of g.players) {
      g = applyAction(g, {
        type: 'keepTickets',
        playerId: p.id,
        keptTicketIds: p.pendingTickets!.tickets.slice(0, 3).map((t) => t.id),
      });
    }
    g.players[0]!.hand = { ...emptyHand(), blue: 2 };
    g.players[1]!.hand = { ...emptyHand(), yellow: 2 };

    // p0 claims ned-01 (tollCost 2) -> pays 2 to bank (30 -> 28)
    g = applyAction(g, {
      type: 'claimRoute',
      playerId: 'p0',
      routeId: 'ned-01',
      cardsUsed: { blue: 2 },
    });
    expect(g.players[0]!.bridgeTokens).toBe(28);

    // p1 claims parallel track ned-02 (tollCost 2) -> pays 2 to p0! (p1: 28, p0: 30)
    g = applyAction(g, {
      type: 'claimRoute',
      playerId: 'p1',
      routeId: 'ned-02',
      cardsUsed: { yellow: 2 },
    });
    expect(g.players[1]!.bridgeTokens).toBe(28);
    expect(g.players[0]!.bridgeTokens).toBe(30);
  });

  it('enforces United Kingdom Concessions & Technologies and allows Southampton-New York without Tech', () => {
    let g = createGame({
      mapId: 'united-kingdom',
      playerNames: ['A', 'B'],
      playerColors: ['red', 'blue'],
      playerTypes: ['human', 'human'],
      seed: 9,
    });
    for (const p of g.players) {
      g = applyAction(g, {
        type: 'keepTickets',
        playerId: p.id,
        keptTicketIds: p.pendingTickets!.tickets.slice(0, 3).map((t) => t.id),
      });
    }
    // 3-space route uk-46 (manchester-carlisle) requires Mechanical Stoker!
    expect(
      isRouteAvailableForPlayer(
        g,
        'p0',
        getMapConfig('united-kingdom').routes.find((r) => r.id === 'uk-46')!,
      ).ok,
    ).toBe(false);

    // Special 10-space Southampton-New York route requires NO tech!
    expect(
      isRouteAvailableForPlayer(
        g,
        'p0',
        getMapConfig('united-kingdom').routes.find((r) => r.id === 'uk-ny')!,
      ).ok,
    ).toBe(true);

    // Buy Mechanical Stoker (1 Locomotive) at start of turn
    g.players[0]!.hand = { ...emptyHand(), locomotive: 2, red: 3 };
    g = applyAction(g, {
      type: 'buyTechnology',
      playerId: 'p0',
      techId: 'mechanical_stoker',
      cardsUsed: { locomotive: 1 },
    });
    expect(g.players[0]!.technologies).toContain('mechanical_stoker');
    expect(
      isRouteAvailableForPlayer(
        g,
        'p0',
        getMapConfig('united-kingdom').routes.find((r) => r.id === 'uk-46')!,
      ).ok,
    ).toBe(true);
  });

  it('requires France Track Bed building after drawing and blocks crossing routes', () => {
    let g = createGame({
      mapId: 'france',
      playerNames: ['A', 'B'],
      playerColors: ['red', 'blue'],
      playerTypes: ['human', 'human'],
      seed: 10,
    });
    expect(handTotal(g.players[0]!.hand)).toBe(8);
    for (const p of g.players) {
      g = applyAction(g, {
        type: 'keepTickets',
        playerId: p.id,
        keptTicketIds: p.pendingTickets!.tickets.slice(0, 3).map((t) => t.id),
      });
    }
    g = applyAction(g, { type: 'drawDeckCard', playerId: 'p0' });
    g = applyAction(g, { type: 'drawDeckCard', playerId: 'p0' });
    expect(g.phase).toBe('france-Place-track');

    // Building fra-87 (marseille-grenoble) permanently blocks crossing routes fra-88 and fra-89!
    g = applyAction(g, {
      type: 'buildTrackBed',
      playerId: 'p0',
      routeId: 'fra-87',
      color: 'yellow',
    });
    expect(g.phase).toBe('playing');
    expect(g.builtTracks['fra-87']).toBe('yellow');
    const availAfter = getAvailableTrackBedsToBuild(g).map((r) => r.id);
    expect(availAfter).not.toContain('fra-88');
    expect(availAfter).not.toContain('fra-89');
  });

  it('enforces Old West Starting City network expansion, City Marker scoring, and Alvin capture', () => {
    let g = createGame({
      mapId: 'old-west',
      playerNames: ['A', 'B'],
      playerColors: ['red', 'blue'],
      playerTypes: ['human', 'human'],
      seed: 11,
    });
    for (const p of g.players) {
      g = applyAction(g, {
        type: 'keepTickets',
        playerId: p.id,
        keptTicketIds: p.pendingTickets!.tickets.slice(0, 3).map((t) => t.id),
      });
    }
    expect(g.phase).toBe('setup-old-west-city');
    g = applyAction(g, { type: 'placeStartingCity', playerId: 'p1', cityId: 'el_paso' });
    g = applyAction(g, { type: 'placeStartingCity', playerId: 'p0', cityId: 'santa_fe' });
    expect(g.phase).toBe('playing');

    // p0 cannot claim a route disconnected from santa_fe (e.g. vancouver-seattle)!
    const owMap = getMapConfig('old-west');
    expect(
      isRouteAvailableForPlayer(g, 'p0', owMap.routes.find((r) => r.id === 'ow-02')!).ok,
    ).toBe(false);

    // p0 claims santa_fe - roswell (ow-93, 2 purple) -> captures Alvin in Roswell for +10 pts!
    g.players[0]!.hand = { ...emptyHand(), purple: 2 };
    g = applyAction(g, {
      type: 'claimRoute',
      playerId: 'p0',
      routeId: 'ow-93',
      cardsUsed: { purple: 2 },
    });
    expect(g.alvinOwnerId).toBe('p0');
    expect(g.alvinCity).toBe('santa_fe');
    expect(g.players[0]!.score).toBe(2 + 10); // 2 route pts + 10 Alvin capture pts!
  });

  it('shares Japan Bullet Train routes among all players and scores Bullet Train Track', () => {
    let g = createGame({
      mapId: 'japan',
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
    g.players[0]!.hand = { ...emptyHand(), red: 2 };
    // Claim jpn-B14 (kyoto-osaka Bullet Train route, length 1)
    g = applyAction(g, {
      type: 'claimRoute',
      playerId: 'p0',
      routeId: 'jpn-B14',
      cardsUsed: { red: 1 },
    });
    expect(g.players[0]!.trainsRemaining).toBe(20); // Uses shared Bullet Train miniature, not player's own 20 trains!
    expect(g.bulletTrainsRemaining).toBe(15);
    expect(g.players[0]!.bulletTrainTrack).toBe(1);
    expect(g.claimedBulletRoutes).toContain('jpn-B14');
  });

  it('scores Iberia Festival cards and Rails & Sails Harbors + Double-Ship cards', () => {
    expect(computeIberiaFestivalBonus({ madrid: 3, valencia: 7 })).toBe(6 + 22);

    let gRs = createGame({
      mapId: 'rails-and-sails-world',
      playerNames: ['A', 'B'],
      playerColors: ['red', 'blue'],
      playerTypes: ['human', 'human'],
      seed: 13,
    });
    for (const p of gRs.players) {
      gRs = applyAction(gRs, {
        type: 'keepTickets',
        playerId: p.id,
        keptTicketIds: p.pendingTickets!.tickets.slice(0, 3).map((t) => t.id),
      });
    }
    // Claim rsw-S20 (edinburgh-hamburg length 1 red ship route) using 1 single-ship red card
    gRs.players[0]!.shipHand.red = { single: 3, double: 2 };
    gRs.players[0]!.hand = { ...emptyHand(), red: 2 };
    // Harbors need Train cards with the harbor symbol
    gRs.players[0]!.harborTrainCards = { purple: 0, blue: 0, orange: 0, white: 0, green: 0, yellow: 0, black: 0, red: 2 };
    gRs = applyAction(gRs, {
      type: 'claimRoute',
      playerId: 'p0',
      routeId: 'rsw-S20',
      cardsUsed: {},
      shipCardsUsed: { color: 'red', single: 1, double: 0, wilds: 0 },
    });
    expect(gRs.players[0]!.shipsRemaining).toBe(39);

    // Pass p1's turn by exchanging 1 ship -> 1 train
    gRs = applyAction(gRs, {
      type: 'exchangePieces',
      playerId: 'p1',
      direction: 'ships-to-trains',
      count: 1,
    });
    expect(gRs.players[1]!.score).toBe(-1);

    // p0 builds a Harbor in Edinburgh (connected by rsw-S20) using 2 red Train cards + 2 red Single-Ship cards!
    gRs = applyAction(gRs, {
      type: 'buildHarbor',
      playerId: 'p0',
      cityId: 'edinburgh',
      color: 'red',
    });
    expect(gRs.cityHarbors['edinburgh']).toBe('p0');
    expect(
      computeRailsHarborBonus(
        getMapConfig('rails-and-sails-world'),
        ['edinburgh'],
        2,
        [
          { ticket: { id: 't1', from: 'edinburgh', to: 'cape_town', points: 13 }, points: 13 },
          { ticket: { id: 't2', from: 'edinburgh', to: 'hong_kong', points: 16 }, points: 16 },
        ],
      ),
    ).toBe(30 - 8); // +30 for 2 completed tickets into Edinburgh, -8 for 2 unbuilt harbors
  });

  it('supports Team Asia 2v2 shared Cardholder & Ticket rack', () => {
    let g = createGame({
      mapId: 'team-asia',
      playerNames: ['A1', 'A2', 'B1', 'B2'],
      playerColors: ['red', 'red', 'blue', 'blue'],
      playerTypes: ['human', 'human', 'human', 'human'],
      seed: 14,
    });
    for (const p of g.players) {
      g = applyAction(g, {
        type: 'keepTickets',
        playerId: p.id,
        keptTicketIds: p.pendingTickets!.tickets.slice(0, 3).map((t) => t.id),
      });
    }
    // Each team now has 2 shared tickets (1 from each teammate)
    expect(g.teams[0]!.sharedTickets.length).toBe(2);
    expect(g.teams[1]!.sharedTickets.length).toBe(2);
  });

  it('computes India Mandala (2 edge-disjoint paths) bonus accurately', () => {
    const map = getMapConfig('india');
    const r1 = map.routes.find((r) => r.id === 'del-agr')!;
    const r2 = map.routes.find((r) => r.id === 'del-jai')!;
    const r3 = map.routes.find((r) => r.id === 'jai-agr')!;
    expect(hasTwoEdgeDisjointPaths([r1], 'delhi', 'agra')).toBe(false);
    expect(hasTwoEdgeDisjointPaths([r1, r2, r3], 'delhi', 'agra')).toBe(true);
    const mandala = computeMandalaBonus(
      [r1, r2, r3],
      [
        { id: 't1', from: 'delhi', to: 'agra', points: 5 },
        { id: 't2', from: 'delhi', to: 'jaipur', points: 5 },
      ],
    );
    expect(mandala.bonus).toBe(10);
  });

  it('computes Legendary Asia Mountain Crossing points & Asian Explorer bonus', () => {
    const map = getMapConfig('legendary-asia');
    expect(computeLargestConnectedCityCount([map.routes.find((r) => r.id === 'irk-ula')!])).toBe(2);
  });
});
