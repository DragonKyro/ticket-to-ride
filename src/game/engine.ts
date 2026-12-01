import type {
  Action,
  CardColor,
  CreateGameOptions,
  GameState,
  MapRulesConfig,
  PassengerColor,
  PlayerState,
  RouteColor,
  RouteDef,
  TerrainType,
  TicketDef,
  TrainColor,
} from './types';
import { getMapConfig } from './maps';
import { NORTHERN_LIGHTS_BONUS_CARDS } from './maps/northernLights';
import { UK_TECHNOLOGIES } from './maps/uk';
import { nextRng, shuffleWithRng } from './rng';
import {
  PASSENGER_COLORS,
  areCitiesConnected,
  computeFinalScores,
  getPlayerOwnedRoutes,
} from './graph';

export const ALL_CARD_COLORS: CardColor[] = [
  'purple',
  'blue',
  'orange',
  'white',
  'green',
  'yellow',
  'black',
  'red',
  'locomotive',
];

export const ALL_TRAIN_COLORS: TrainColor[] = [
  'purple',
  'blue',
  'orange',
  'white',
  'green',
  'yellow',
  'black',
  'red',
];

export function emptyHand(): Record<CardColor, number> {
  return {
    purple: 0,
    blue: 0,
    orange: 0,
    white: 0,
    green: 0,
    yellow: 0,
    black: 0,
    red: 0,
    locomotive: 0,
  };
}

export function emptyShipHand(): Record<TrainColor, { single: number; double: number }> {
  return {
    purple: { single: 0, double: 0 },
    blue: { single: 0, double: 0 },
    orange: { single: 0, double: 0 },
    white: { single: 0, double: 0 },
    green: { single: 0, double: 0 },
    yellow: { single: 0, double: 0 },
    black: { single: 0, double: 0 },
    red: { single: 0, double: 0 },
  };
}

export function emptyPassengers(): Record<PassengerColor, number> {
  return { red: 0, black: 0, green: 0, yellow: 0, blue: 0, white: 0 };
}

export function handTotal(hand: Record<CardColor, number>): number {
  let sum = 0;
  for (const c of ALL_CARD_COLORS) sum += hand[c] ?? 0;
  return sum;
}

export function shipHandTotal(
  shipHand: Record<TrainColor, { single: number; double: number }>,
): number {
  let sum = 0;
  for (const c of ALL_TRAIN_COLORS) {
    const entry = shipHand[c];
    if (entry) sum += entry.single + entry.double;
  }
  return sum;
}

export function terrainTypeForColor(color: RouteColor): TerrainType {
  if (color === 'yellow' || color === 'orange' || color === 'red') return 'desert';
  if (color === 'purple' || color === 'blue' || color === 'green') return 'jungle';
  return 'mountain'; // white, gray, black
}

function drawCardsFromDeck<T>(
  deck: T[],
  discard: T[],
  count: number,
  rngState: number,
): { drawn: T[]; deck: T[]; discard: T[]; rngState: number } {
  let d = deck.slice();
  let disc = discard.slice();
  let s = rngState;
  const drawn: T[] = [];

  for (let i = 0; i < count; i++) {
    if (d.length === 0 && disc.length > 0) {
      const shuf = shuffleWithRng(disc, s);
      d = shuf.items;
      s = shuf.rngState;
      disc = [];
    }
    if (d.length === 0) break;
    drawn.push(d.shift()!);
  }

  return { drawn, deck: d, discard: disc, rngState: s };
}

function refillAndCheckFaceUp(
  faceUp: CardColor[],
  deck: CardColor[],
  discard: CardColor[],
  wipeOnThreeLocos: boolean,
  rngState: number,
  targetCount = 5,
): {
  faceUp: CardColor[];
  deck: CardColor[];
  discard: CardColor[];
  rngState: number;
  wipedCount: number;
} {
  let fu = faceUp.slice();
  let d = deck.slice();
  let disc = discard.slice();
  let s = rngState;
  let wipedCount = 0;

  const fillToTarget = () => {
    const needed = targetCount - fu.length;
    if (needed > 0) {
      const res = drawCardsFromDeck(d, disc, needed, s);
      fu.push(...res.drawn);
      d = res.deck;
      disc = res.discard;
      s = res.rngState;
    }
  };

  fillToTarget();

  if (wipeOnThreeLocos) {
    for (let safety = 0; safety < 10; safety++) {
      const locoInFu = fu.filter((c) => c === 'locomotive').length;
      if (locoInFu < 3) break;
      const allPool = [...fu, ...d, ...disc];
      const nonLocoCount = allPool.filter((c) => c !== 'locomotive').length;
      if (nonLocoCount < 3) break;
      disc.push(...fu);
      fu = [];
      wipedCount++;
      fillToTarget();
    }
  }

  return { faceUp: fu, deck: d, discard: disc, rngState: s, wipedCount };
}

function filterTicketsForVariant(
  map: MapRulesConfig,
  variantId: string,
): {
  regularTickets: TicketDef[];
  longTickets: TicketDef[];
} {
  const longTickets: TicketDef[] = [];
  const regularTickets: TicketDef[] = [];

  for (const t of map.tickets) {
    if (map.id === 'usa') {
      const sets = t.sets ?? ['base'];
      if (variantId === 'standard' && !sets.includes('base') && !sets.includes('mystery')) continue;
      if (variantId === '1910' && !sets.includes('1910')) continue;
      if (variantId === 'big-cities' && !sets.includes('big-cities')) continue;
      regularTickets.push(t);
    } else if (map.id === 'europe') {
      const sets = t.sets ?? ['base'];
      if (t.isLong) {
        if (variantId === 'standard' || variantId === 'expanded-1912') {
          if (sets.includes('base')) longTickets.push(t);
        } else if (variantId === 'mega-1912') {
          longTickets.push(t);
        }
      } else {
        if (variantId === 'standard' && !sets.includes('base')) continue;
        // Europe Expanded: the original deck plus only the new 1912 regular routes (no new Big City tickets)
        if (variantId === 'expanded-1912' && !sets.includes('base') && sets.includes('big-cities-1912')) continue;
        if (variantId === 'big-cities-1912' && !sets.includes('big-cities-1912')) continue;
        regularTickets.push(t);
      }
    } else {
      if (t.isLong) longTickets.push(t);
      else regularTickets.push(t);
    }
  }

  return { regularTickets, longTickets };
}

export function createGame(options: CreateGameOptions): GameState {
  const map = getMapConfig(options.mapId);
  const variant = map.variants.find((v) => v.id === options.variantId) ?? map.variants[0]!;
  const playerCount = options.playerNames.length;
  if (playerCount < map.minPlayers || playerCount > map.maxPlayers) {
    throw new Error(
      `${map.name} supports ${map.minPlayers}–${map.maxPlayers} players (got ${playerCount}).`,
    );
  }
  if (variant.teamAsiaRules && playerCount !== 4 && playerCount !== 6) {
    throw new Error('Team Asia requires 4 or 6 players (in 2-player teams).');
  }

  let rngState = options.seed ?? 123456789;

  // Build train deck
  const rawTrainDeck: CardColor[] = [];
  for (const color of map.deckColors) {
    const count = map.id === 'paris' && color === 'white' ? 8 : map.cardsPerColor;
    for (let i = 0; i < count; i++) rawTrainDeck.push(color);
  }
  const initialLocoDeckCount = map.extraStartingLocomotive
    ? map.locomotiveCount - playerCount
    : map.locomotiveCount;
  for (let i = 0; i < initialLocoDeckCount; i++) {
    rawTrainDeck.push('locomotive');
  }

  const shufTrain = shuffleWithRng(rawTrainDeck, rngState);
  let trainDeck = shufTrain.items;
  rngState = shufTrain.rngState;

  // Build Rails & Sails Ship deck if applicable (4 single-ship and 6 double-ship per color)
  let shipDeck: string[] = [];
  let faceUpShipCards: string[] = [];
  if (variant.railsAndSailsRules) {
    const rawShips: string[] = [];
    for (const color of map.deckColors) {
      for (let i = 0; i < 4; i++) rawShips.push(`${color}:1`);
      for (let i = 0; i < 6; i++) rawShips.push(`${color}:2`);
    }
    const shufShips = shuffleWithRng(rawShips, rngState);
    shipDeck = shufShips.items;
    rngState = shufShips.rngState;
  }

  // Build Heart of Africa Terrain deck if applicable (15 desert, 15 jungle, 15 mountain)
  let terrainDeck: TerrainType[] = [];
  let faceUpTerrainCards: TerrainType[] = [];
  if (variant.africaTerrainRules) {
    const rawTerrains: TerrainType[] = [];
    for (let i = 0; i < 15; i++) {
      rawTerrains.push('desert', 'jungle', 'mountain');
    }
    const shufT = shuffleWithRng(rawTerrains, rngState);
    terrainDeck = shufT.items;
    rngState = shufT.rngState;
  }

  // Build ticket decks
  const { regularTickets, longTickets } = filterTicketsForVariant(map, variant.id);
  const shufReg = shuffleWithRng(regularTickets, rngState);
  const ticketDeck = shufReg.items;
  rngState = shufReg.rngState;

  const shufLong = shuffleWithRng(longTickets, rngState);
  const longTicketDeck = shufLong.items;
  rngState = shufLong.rngState;

  const warehousesAndDepots = Boolean(options.warehousesAndDepots);

  // Deal players' starting hands and initial tickets
  const players: PlayerState[] = options.playerNames.map((name, idx) => {
    const hand = emptyHand();
    for (let c = 0; c < map.initialHandSize; c++) {
      const card = trainDeck.shift();
      if (card) hand[card]++;
    }
    if (map.extraStartingLocomotive) {
      hand.locomotive++;
    }

    const shipHand = emptyShipHand();
    if (variant.railsAndSailsRules && map.initialShipHandSize) {
      for (let s = 0; s < map.initialShipHandSize; s++) {
        const sc = shipDeck.shift();
        if (sc) {
          const [col, val] = sc.split(':') as [TrainColor, string];
          if (val === '2') shipHand[col].double++;
          else shipHand[col].single++;
        }
      }
    }

    const terrainCards: Record<TerrainType, number> = { desert: 0, jungle: 0, mountain: 0 };
    if (variant.africaTerrainRules) {
      const tc = terrainDeck.shift();
      if (tc) terrainCards[tc]++;
    }

    // Germany deals from Short + Long ticket decks (default 2 Short + 2 Long at setup)
    let dealtRegular: TicketDef[];
    let dealtLong: TicketDef[] | undefined;
    if (variant.germanyPassengerRules || variant.iberiaFestivalRules) {
      // Germany: each player first announces a Short/Long mix; Iberia: starting tickets are drafted
      dealtRegular = [];
    } else {
      dealtRegular = ticketDeck.splice(0, variant.initialTicketsDeal);
      dealtLong =
        variant.initialLongTicketsDeal && variant.initialLongTicketsDeal > 0
          ? longTicketDeck.splice(0, variant.initialLongTicketsDeal)
          : undefined;
    }

    return {
      id: `p${idx}`,
      name: name || `Player ${idx + 1}`,
      color: options.playerColors[idx] ?? 'red',
      isAI: options.playerTypes[idx] === 'ai',
      trainsRemaining: map.trainsPerPlayer,
      subwaysRemaining: map.subwaysPerPlayer ?? 0,
      shipsRemaining: map.shipsPerPlayer ?? 0,
      stationsRemaining: map.stationsPerPlayer,
      harborsRemaining: map.harborsPerPlayer ?? 0,
      harborsBuilt: [],
      score: variant.nederlandTollRules ? idx : 0, // Staggered starting score in Nederland
      hand,
      shipHand,
      tickets: [],
      // A short ticket deck (e.g. 5 players on Great Lakes) can leave a player with fewer cards than usual
      pendingTickets:
        dealtRegular.length + (dealtLong?.length ?? 0) > 0
          ? {
              tickets: dealtRegular,
              longTickets: dealtLong,
              minKeep: Math.min(
                variant.initialTicketsKeepMin,
                dealtRegular.length + (dealtLong?.length ?? 0),
              ),
              maxLongKeep: variant.initialLongTicketsKeepMax,
              isInitial: true,
            }
          : null,
      stationsBuilt: [],
      mountainTrainsDiscarded: 0,
      mountainRoutesClaimed: 0,
      parisFlagCards: [],
      parisFlagsCompleted: 0,
      depotsRemaining: warehousesAndDepots ? 5 : 0,
      warehouseCards: [],
      merchandiseCards: 0,
      touristTokens: [],
      terrainCards,
      polandCountryCards: [],
      ferryCards: 0,
      passengers: emptyPassengers(),
      bridgeTokens: variant.nederlandTollRules ? 30 : 0,
      loans: 0,
      technologies: [],
      startingCity: null,
      cityMarkersPlaced: [],
      bulletTrainTrack: 0,
      festivalCards: {},
      teamId: variant.teamAsiaRules ? Math.floor(idx / 2) : undefined,
      germanyMixPending: variant.germanyPassengerRules ? true : undefined,
      harborTrainCards: variant.railsAndSailsRules ? emptyShipCount() : undefined,
    };
  });

  if (variant.africaTerrainRules) {
    faceUpTerrainCards = terrainDeck.splice(0, 2);
  }

  // Flip face-up cards (3 Train + 3 Ship in Rails & Sails; 5 Train in all other maps)
  const targetFaceUp = variant.railsAndSailsRules ? 3 : 5;
  const faceUpRes = refillAndCheckFaceUp(
    [],
    trainDeck,
    [],
    map.wipeOnThreeLocomotives,
    rngState,
    targetFaceUp,
  );
  trainDeck = faceUpRes.deck;
  const trainDiscard = faceUpRes.discard;
  rngState = faceUpRes.rngState;

  if (variant.railsAndSailsRules) {
    faceUpShipCards = shipDeck.splice(0, 3);
  }

  // San Francisco Tourist Token stacks
  const sfTouristStacks: Record<string, number> = {};
  const sfStackSymbols: Record<string, string> = {};
  if (variant.sanFranciscoTouristBonus) {
    const stackSize = playerCount >= 4 ? 3 : 2;
    for (const c of map.cities) {
      if (c.touristTokenId) {
        sfTouristStacks[c.id] = stackSize;
        sfStackSymbols[c.id] = c.touristTokenId;
      }
    }
  }

  // Poland Country stacks
  const polandCountryStacks: Record<string, number[]> = {};
  if (map.polandCountryStacks) {
    for (const [k, v] of Object.entries(map.polandCountryStacks)) {
      polandCountryStacks[k] = v.slice();
    }
  }

  // Germany 60 Passenger Meeples placement
  const cityPassengers: Record<string, PassengerColor[]> = {};
  if (variant.germanyPassengerRules) {
    const rawBag: PassengerColor[] = [];
    for (const col of PASSENGER_COLORS) {
      for (let i = 0; i < 10; i++) rawBag.push(col);
    }
    const shufBag = shuffleWithRng(rawBag, rngState);
    const bag = shufBag.items;
    rngState = shufBag.rngState;
    for (const c of map.cities) {
      const slots = c.passengerSlots ?? 1;
      cityPassengers[c.id] = bag.splice(0, slots);
    }
  }

  // Northern Lights 4 random Bonus Cards out of 11
  let activeNorthernLightsBonuses: string[] = [];
  if (variant.northernLightsRules) {
    const shufBonuses = shuffleWithRng(
      NORTHERN_LIGHTS_BONUS_CARDS.map((b) => b.id),
      rngState,
    );
    activeNorthernLightsBonuses = shufBonuses.items.slice(0, 4);
    rngState = shufBonuses.rngState;
  }

  // Iberia initial Festival cards on Festival cities
  // Iberia: Festival cards start shuffled in the Train deck (none on the board)
  const cityFestivals: Record<string, number> = {};

  // Team Asia teams
  const teams = variant.teamAsiaRules
    ? Array.from({ length: Math.floor(playerCount / 2) }, (_, idx) => ({
        id: idx,
        name: `Team ${idx + 1} (${players[idx * 2]!.name} & ${players[idx * 2 + 1]!.name})`,
        sharedHand: emptyHand(),
        sharedTickets: [],
      }))
    : [];

  const created: GameState = {
    mapId: map.id,
    variantId: variant.id,
    warehousesAndDepots,
    seed: options.seed ?? 123456789,
    rngState,
    phase: 'setup-tickets',
    players,
    currentPlayerIndex: 0,
    drawsTakenThisTurn: 0,
    warehouseCardPlacedThisTurn: false,
    trainDeck,
    trainDiscard,
    faceUpCards: faceUpRes.faceUp,
    shipDeck,
    shipDiscard: [],
    faceUpShipCards,
    ticketDeck,
    longTicketDeck,
    claimedRoutes: {},
    secondClaimedRoutes: {},
    claimedBulletRoutes: [],
    cityStations: {},
    cityDepots: {},
    cityHarbors: {},
    sfTouristStacks,
    terrainDeck,
    terrainDiscard: [],
    faceUpTerrainCards,
    polandCountryStacks,
    italyFerryDeckCount: variant.italyRegionRules ? 10 : 0,
    merchandiseDeckCount: variant.amsterdamMerchandiseBonus ? 16 : undefined,
    cityPassengers,
    activeNorthernLightsBonuses,
    builtTracks: {},
    cityMarkers: {},
    alvinCity: variant.oldWestRules ? 'roswell' : null,
    alvinOwnerId: null,
    bulletTrainsRemaining: variant.japanBulletTrainRules ? 16 : 0,
    cityFestivals,
    iberiaDraftsCompleted: 0,
    sfStackSymbols: variant.sanFranciscoTouristBonus ? sfStackSymbols : undefined,
    sfPendingStacks: variant.sanFranciscoTouristBonus ? [...(map.touristSetAsideSymbols ?? [])] : undefined,
    teams,
    pendingTunnel: null,
    pendingParisFlag: null,
    finalRoundTriggeredBy: null,
    finalTurnsRemaining: null,
    turnNumber: 1,
    log: [`Game started on ${map.name} (${variant.name}). Each player is choosing starting tickets.`],
    finalScores: null,
    winnerIds: [],
  };
  return finishCreateGame(created);
}

/** Map-specific setup that needs the assembled state (harbor-symbol cards, Iberia deck & draft). */
function finishCreateGame(state: GameState): GameState {
  const map = getMapConfig(state.mapId);
  const variant = map.variants.find((v) => v.id === state.variantId) ?? map.variants[0]!;
  let st = state;
  if (variant.railsAndSailsRules) {
    // Decide which starting hand and face-up Train cards carry the harbor symbol (4 per color)
    // One batch over every card already out of the deck keeps the odds exact
    const pool = Object.fromEntries(map.deckColors.map((c) => [c, HARBOR_CARDS_PER_COLOR])) as Record<TrainColor, number>;
    const handCards = st.players.map((p) => {
      const cards: CardColor[] = [];
      for (const c of map.deckColors) for (let i = 0; i < (p.hand[c] ?? 0); i++) cards.push(c);
      return cards;
    });
    const samp = sampleHarborFlags([...handCards.flat(), ...st.faceUpCards], st.trainDeck, [], pool, st.rngState);
    let offset = 0;
    const players = st.players.map((p, i) => {
      const cards = handCards[i]!;
      const next = addHarborCards(p, cards, samp.flags.slice(offset, offset + cards.length));
      offset += cards.length;
      return next;
    });
    st = { ...st, players, harborTrainPool: samp.pool, faceUpHarbor: samp.flags.slice(offset), rngState: samp.rngState };
  }
  if (variant.iberiaFestivalRules && map.festivalCardCounts) {
    // The Ticket Draft card sits ~1/2 (2p), 2/3 (3p) or 3/4 (4–5p) of the way down the Train + Festival deck
    const festivalTotal = Object.values(map.festivalCardCounts).reduce((a, b) => a + b, 0);
    const n = st.players.length;
    const fraction = n === 2 ? 1 / 2 : n === 3 ? 2 / 3 : 3 / 4;
    st = {
      ...st,
      festivalDeck: { ...map.festivalCardCounts },
      iberiaDeckDrawn: 0,
      iberiaDraftCardAt: Math.round((st.trainDeck.length + festivalTotal) * fraction),
    };
    st = startIberiaDraft(st, false);
  }
  return st;
}

/** Check if a route is open and legal for `playerId` to claim (ignoring hand cards). */
export function isRouteAvailableForPlayer(
  state: GameState,
  playerId: string,
  route: RouteDef,
): { ok: boolean; reason?: string } {
  const map = getMapConfig(state.mapId);
  const variant = map.variants.find((v) => v.id === state.variantId) ?? map.variants[0]!;
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return { ok: false, reason: 'Unknown player.' };

  const owner1 = state.claimedRoutes[route.id];
  const owner2 = state.secondClaimedRoutes?.[route.id];

  if (owner1) {
    // United Kingdom Right of Way allows claiming an already-claimed route!
    if (
      variant.ukTechnologyRules &&
      player.technologies.includes('right_of_way') &&
      owner1 !== playerId &&
      !owner2
    ) {
      // Allowed via Right of Way
    } else {
      return { ok: false, reason: 'Route is already claimed.' };
    }
  }

  // France Track Bed rules: Track Beds must be built before they can be claimed, and crossing routes lock each other
  if (variant.franceTrackBedRules && route.isTrackBed) {
    if (!state.builtTracks[route.id]) {
      return { ok: false, reason: 'Track Bed must be built with a colored Track Piece before claiming.' };
    }
  }

  // United Kingdom Technology & Concession restrictions
  if (variant.ukTechnologyRules && !route.noTechRequired) {
    const cFrom = map.cities.find((c) => c.id === route.from);
    const cTo = map.cities.find((c) => c.id === route.to);
    for (const c of [cFrom, cTo]) {
      if (!c) continue;
      if (c.concession === 'wales' && !player.technologies.includes('wales_concession')) {
        return { ok: false, reason: 'Requires Wales Concession technology card.' };
      }
      if (c.concession === 'scotland' && !player.technologies.includes('scotland_concession')) {
        return { ok: false, reason: 'Requires Scotland Concession technology card.' };
      }
      if (
        (c.concession === 'ireland' || c.concession === 'france') &&
        !player.technologies.includes('ireland_france_concession')
      ) {
        return { ok: false, reason: 'Requires Ireland / France Concession technology card.' };
      }
    }
    if ((route.ferryLocomotives ?? 0) > 0 && !player.technologies.includes('propellers')) {
      return { ok: false, reason: 'Requires Propellers technology card to claim Ferry routes.' };
    }
    if (route.length === 3 && !player.technologies.includes('mechanical_stoker')) {
      return { ok: false, reason: 'Requires Mechanical Stoker technology card for 3-space routes.' };
    }
    if (route.length >= 4 && !player.technologies.includes('superheated_boiler')) {
      return {
        ok: false,
        reason: 'Requires Superheated Steam Boiler technology card for 4–6 space routes.',
      };
    }
  }

  // Old West Connected Network Rule: every claimed route must connect to startingCity or existing network
  if (variant.oldWestRules && player.startingCity) {
    const ownRoutes = getPlayerOwnedRoutes(map, state, playerId, false);
    const connectedCities = new Set<string>([player.startingCity]);
    for (const r of ownRoutes) {
      connectedCities.add(r.from);
      connectedCities.add(r.to);
    }
    if (!connectedCities.has(route.from) && !connectedCities.has(route.to)) {
      return {
        ok: false,
        reason: `In Old West, every route you claim must connect to your network (starting from ${player.startingCity}).`,
      };
    }
  }

  // Piece supply check (Berlin Subways, Rails & Sails Ships, Japan Bullet Trains, or Standard Trains)
  if (route.isSubway) {
    if (player.subwaysRemaining < 1) {
      return { ok: false, reason: 'No Subway Cars remaining in your supply.' };
    }
  } else if (route.routeType === 'ship') {
    if (player.shipsRemaining < route.length) {
      return {
        ok: false,
        reason: `Need ${route.length} ships (only ${player.shipsRemaining} left).`,
      };
    }
  } else if (route.isBulletTrain && state.bulletTrainsRemaining > 0) {
    // Uses shared white Bullet Train miniature!
  } else {
    const requiredTrains = route.length + (route.mountainX ?? 0);
    if (player.trainsRemaining < requiredTrains) {
      return {
        ok: false,
        reason: `Need ${requiredTrains} ${map.pieceName.toLowerCase()} (only ${player.trainsRemaining} left).`,
      };
    }
  }

  // Double / Triple route rules
  if (route.doubleGroup && !owner1) {
    const siblings = map.routes.filter((r) => r.doubleGroup === route.doubleGroup);
    let claimedSiblingsCount = 0;
    for (const sib of siblings) {
      const sibOwner = state.claimedRoutes[sib.id];
      if (!sibOwner) continue;
      claimedSiblingsCount++;
      if (sibOwner === playerId) {
        return {
          ok: false,
          reason: 'You cannot claim more than one track of a double/triple route.',
        };
      }
    }
    if (!route.alwaysOpenDouble && claimedSiblingsCount > 0) {
      if (siblings.length === 3) {
        // Triple route: in Northern Lights 2p -> 1 track, 3p -> 2 tracks, 4-5p -> 3 tracks; in Team Asia 4p -> 2 tracks
        const maxTracks =
          state.mapId === 'team-asia' && state.players.length === 4
            ? 2
            : state.mapId === 'northern-lights' && state.players.length === 3
              ? 2
              : state.players.length < (map.tripleRouteMinPlayers ?? map.doubleRouteMinPlayers)
                ? 1
                : 3;
        if (claimedSiblingsCount >= maxTracks) {
          return {
            ok: false,
            reason: `Only ${maxTracks} track(s) of this triple route can be claimed at ${state.players.length} players.`,
          };
        }
      } else if (state.players.length < map.doubleRouteMinPlayers) {
        return {
          ok: false,
          reason: `In a ${state.players.length}-player game, only 1 track of a double route can be claimed.`,
        };
      }
    }
  }

  return { ok: true };
}

export interface ClaimPaymentOption {
  label: string;
  baseColor: CardColor;
  cardsUsed: Partial<Record<CardColor, number>>;
  ferryCardsUsed?: number;
  shipCardsUsed?: { color: TrainColor; single: number; double: number; wilds?: number };
}

/** Combine a player's hand with their Team Asia shared cardholder if applicable. */
function effectiveTrainHand(state: GameState, player: PlayerState): Record<CardColor, number> {
  if (player.teamId === undefined) return player.hand;
  const team = state.teams.find((t) => t.id === player.teamId);
  if (!team) return player.hand;
  const combined = emptyHand();
  for (const c of ALL_CARD_COLORS) {
    combined[c] = (player.hand[c] ?? 0) + (team.sharedHand[c] ?? 0);
  }
  return combined;
}

export function getClaimPaymentOptions(
  state: GameState,
  playerId: string,
  routeId: string,
): ClaimPaymentOption[] {
  const map = getMapConfig(state.mapId);
  const route = map.routes.find((r) => r.id === routeId);
  if (!route) return [];
  const avail = isRouteAvailableForPlayer(state, playerId, route);
  if (!avail.ok) return [];

  const player = state.players.find((p) => p.id === playerId);
  if (!player) return [];
  const hand = effectiveTrainHand(state, player);

  // Rails & Sails Ship Route payment options
  if (route.routeType === 'ship') {
    const candidateColors: TrainColor[] =
      route.color === 'gray' ? map.deckColors : [route.color];
    const shipOptions: ClaimPaymentOption[] = [];
    const haveWild = hand.locomotive ?? 0;

    for (const color of candidateColors) {
      const sh = player.shipHand[color] ?? { single: 0, double: 0 };
      for (let dUsed = Math.min(sh.double, Math.ceil(route.length / 2)); dUsed >= 0; dUsed--) {
        const remAfterDouble = Math.max(0, route.length - dUsed * 2);
        for (let sUsed = Math.min(sh.single, remAfterDouble); sUsed >= 0; sUsed--) {
          const wildsNeeded = remAfterDouble - sUsed;
          if (wildsNeeded <= haveWild) {
            const parts: string[] = [];
            if (dUsed > 0) parts.push(`${dUsed}×2-ship ${color}`);
            if (sUsed > 0) parts.push(`${sUsed}×1-ship ${color}`);
            if (wildsNeeded > 0) parts.push(`${wildsNeeded} wild`);
            shipOptions.push({
              baseColor: color,
              cardsUsed: wildsNeeded > 0 ? { locomotive: wildsNeeded } : {},
              shipCardsUsed: { color, single: sUsed, double: dUsed, wilds: wildsNeeded },
              label: parts.join(' + '),
            });
          }
        }
      }
    }
    return shipOptions;
  }

  const isFerry = (route.ferryLocomotives ?? 0) > 0;
  const isTunnel = Boolean(route.isTunnel);

  const canUseLocos =
    map.locomotiveUsage === 'all' ||
    (map.locomotiveUsage === 'tunnels-only' && isTunnel) ||
    (map.locomotiveUsage === 'ferries-and-tunnels-only' && (isFerry || isTunnel));

  // France Track Bed uses the built color from `state.builtTracks[route.id]`
  const effectiveRouteColor: RouteColor =
    route.isTrackBed && state.builtTracks[route.id]
      ? state.builtTracks[route.id]!
      : route.color;

  const candidateColors: TrainColor[] =
    effectiveRouteColor === 'gray' ? map.deckColors : [effectiveRouteColor];

  const options: ClaimPaymentOption[] = [];
  const seenKeys = new Set<string>();

  const addOption = (
    baseColor: CardColor,
    cardsUsed: Partial<Record<CardColor, number>>,
    label: string,
    ferryCardsUsed?: number,
  ) => {
    const clean: Partial<Record<CardColor, number>> = {};
    for (const c of ALL_CARD_COLORS) {
      const n = cardsUsed[c] ?? 0;
      if (n > 0) clean[c] = n;
    }
    const key =
      ALL_CARD_COLORS.map((c) => `${c}:${clean[c] ?? 0}`).join('|') +
      `|f:${ferryCardsUsed ?? 0}`;
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      options.push({ baseColor, cardsUsed: clean, label, ferryCardsUsed });
    }
  };

  // UK Diesel Power reduces required cards by 1 (min 1; Ferry locomotives still required)
  const effectiveLength =
    player.technologies.includes('diesel_power') && route.length > 1
      ? Math.max(route.ferryLocomotives ?? 1, route.length - 1)
      : route.length;

  const minLocos = route.ferryLocomotives ?? 0;

  // Italy Ferry cards: each Ferry card covers up to 2 Wave (ferryLocomotives) spaces!
  const maxFerryCardsUsable = isFerry ? Math.min(player.ferryCards, Math.ceil(minLocos / 2)) : 0;

  for (let fUsed = 0; fUsed <= maxFerryCardsUsable; fUsed++) {
    const wavesCoveredByFerryCard = Math.min(minLocos, fUsed * 2);
    const remainingMinLocos = minLocos - wavesCoveredByFerryCard;
    const colorSlots = effectiveLength - wavesCoveredByFerryCard - remainingMinLocos;

    for (const color of candidateColors) {
      const haveColor = hand[color] ?? 0;
      const haveLoco = canUseLocos ? (hand.locomotive ?? 0) : 0;

      for (let colorUsed = Math.min(haveColor, colorSlots); colorUsed >= 0; colorUsed--) {
        const locosForColorSlots = colorSlots - colorUsed;
        const totalLocosNeeded = remainingMinLocos + locosForColorSlots;
        if (totalLocosNeeded > 0 && !canUseLocos) continue;

        if (haveLoco >= totalLocosNeeded) {
          const baseColor: CardColor = colorUsed === 0 ? 'locomotive' : color;
          const used: Partial<Record<CardColor, number>> = {};
          if (colorUsed > 0) used[color] = colorUsed;
          if (totalLocosNeeded > 0) used.locomotive = totalLocosNeeded;
          const parts: string[] = [];
          if (colorUsed > 0) parts.push(`${colorUsed} ${color}`);
          if (totalLocosNeeded > 0)
            parts.push(`${totalLocosNeeded} locomotive${totalLocosNeeded > 1 ? 's' : ''}`);
          if (fUsed > 0) parts.push(`${fUsed} Ferry card${fUsed > 1 ? 's' : ''}`);
          addOption(baseColor, used, parts.join(' + '), fUsed > 0 ? fUsed : undefined);
        } else if (
          (map.ferryThreeCardsPerLoco && isFerry) ||
          map.fourCardsPerLocomotive
        ) {
          // Nordic 3-for-1 on Ferries OR UK 4-for-1 (3-for-1 with Booster) anywhere!
          const subRate =
            map.ferryThreeCardsPerLoco || player.technologies.includes('booster') ? 3 : 4;
          const missingLocos = totalLocosNeeded - haveLoco;
          const spareCardsNeeded = missingLocos * subRate;
          const sparePool: CardColor[] = [];
          for (const c of map.deckColors) {
            const left = c === color ? haveColor - colorUsed : (hand[c] ?? 0);
            for (let k = 0; k < left; k++) sparePool.push(c);
          }
          if (sparePool.length >= spareCardsNeeded) {
            const used: Partial<Record<CardColor, number>> = {};
            if (colorUsed > 0) used[color] = colorUsed;
            if (haveLoco > 0) used.locomotive = haveLoco;
            for (let k = 0; k < spareCardsNeeded; k++) {
              const sc = sparePool[k]!;
              used[sc] = (used[sc] ?? 0) + 1;
            }
            addOption(
              colorUsed > 0 ? color : 'locomotive',
              used,
              `${colorUsed} ${color}${haveLoco > 0 ? ` + ${haveLoco} loco` : ''} + ${spareCardsNeeded} substitute cards`,
              fUsed > 0 ? fUsed : undefined,
            );
          }
        } else if (map.ferryPairPerLoco && isFerry) {
          // Northern Lights Ferry rule: any pair of same-color cards can substitute for 1 Locomotive!
          const missingLocos = totalLocosNeeded - haveLoco;
          const pairColors: TrainColor[] = [];
          for (const c of map.deckColors) {
            const left = c === color ? haveColor - colorUsed : (hand[c] ?? 0);
            const pairs = Math.floor(left / 2);
            for (let p = 0; p < pairs; p++) pairColors.push(c);
          }
          if (pairColors.length >= missingLocos) {
            const used: Partial<Record<CardColor, number>> = {};
            if (colorUsed > 0) used[color] = colorUsed;
            if (haveLoco > 0) used.locomotive = haveLoco;
            for (let p = 0; p < missingLocos; p++) {
              const pc = pairColors[p]!;
              used[pc] = (used[pc] ?? 0) + 2;
            }
            addOption(
              colorUsed > 0 ? color : 'locomotive',
              used,
              `${colorUsed} ${color}${haveLoco > 0 ? ` + ${haveLoco} loco` : ''} + ${missingLocos} pair(s)`,
            );
          }
        }
      }

      if (route.fourForOne && haveColor > 0 && haveColor < effectiveLength) {
        const missingSlots = effectiveLength - haveColor;
        const spareNeeded = missingSlots * 4;
        const sparePool: CardColor[] = [];
        for (const c of ALL_CARD_COLORS) {
          if (c === color) continue;
          const cnt = hand[c] ?? 0;
          for (let k = 0; k < cnt; k++) sparePool.push(c);
        }
        if (sparePool.length >= spareNeeded) {
          const used: Partial<Record<CardColor, number>> = { [color]: haveColor };
          for (let k = 0; k < spareNeeded; k++) {
            const sc = sparePool[k]!;
            used[sc] = (used[sc] ?? 0) + 1;
          }
          addOption(
            color,
            used,
            `${haveColor} ${color} + ${spareNeeded} cards (${missingSlots}×4 substitute)`,
          );
        }
      }
    }
  }

  // Suggestions must be legal payments (the enumeration above can over-generate substitutes)
  const ctxFor = (ferryCardsUsed?: number) => paymentContextFor(state, player, route, ferryCardsUsed);
  return options.filter((o) => getClaimPaymentColor(map, route, o.cardsUsed, ctxFor(o.ferryCardsUsed)) !== null);
}

/**
 * Whether a land route lets players choose which "any N cards" stand in for Locomotives (UK anywhere,
 * Nordic and Northern Lights Ferries) or for colored cards (Nordic Murmansk–Lieksa).
 */
export function routeAllowsSubstitutes(map: MapRulesConfig, route: RouteDef): boolean {
  if (route.routeType === 'ship') return false;
  const isFerry = (route.ferryLocomotives ?? 0) > 0;
  return (
    Boolean(route.fourForOne) ||
    Boolean(map.fourCardsPerLocomotive) ||
    (Boolean(map.ferryThreeCardsPerLoco) && isFerry) ||
    (Boolean(map.ferryPairPerLoco) && isFerry)
  );
}

/** Player-specific modifiers that change what a route costs. */
export interface PaymentContext {
  /** France: color of the Track Piece built on this Track Bed */
  builtColor?: TrainColor;
  /** UK Booster: 3 cards per Locomotive instead of 4 */
  booster?: boolean;
  /** UK Diesel Power: one card fewer */
  diesel?: boolean;
  /** Italy: Ferry cards played (each covers up to 2 wave spaces) */
  ferryCardsUsed?: number;
}

export function paymentContextFor(
  state: GameState,
  player: PlayerState,
  route: RouteDef,
  ferryCardsUsed?: number,
): PaymentContext {
  return {
    builtColor: route.isTrackBed ? state.builtTracks[route.id] : undefined,
    booster: player.technologies.includes('booster'),
    diesel: player.technologies.includes('diesel_power'),
    ferryCardsUsed,
  };
}

/**
 * Check an arbitrary set of Train cards against the claiming rules for a land route (hand contents are not
 * checked). Returns the color the payment counts as — the route color used, or 'locomotive' when no colored
 * card fills a space — which drives Tunnel matches; returns null if the payment is illegal.
 */
export function getClaimPaymentColor(
  map: MapRulesConfig,
  route: RouteDef,
  cardsUsed: Partial<Record<CardColor, number>>,
  ctx: PaymentContext = {},
): CardColor | null {
  let total = 0;
  for (const c of ALL_CARD_COLORS) {
    const n = cardsUsed[c] ?? 0;
    if (!Number.isInteger(n) || n < 0) return null;
    total += n;
  }
  const locos = cardsUsed.locomotive ?? 0;
  const isFerry = (route.ferryLocomotives ?? 0) > 0;
  const isTunnel = Boolean(route.isTunnel);
  const canUseLocos =
    map.locomotiveUsage === 'all' ||
    (map.locomotiveUsage === 'tunnels-only' && isTunnel) ||
    (map.locomotiveUsage === 'ferries-and-tunnels-only' && (isFerry || isTunnel));
  const minLocos = route.ferryLocomotives ?? 0;
  const effLength =
    ctx.diesel && route.length > 1 ? Math.max(route.ferryLocomotives ?? 1, route.length - 1) : route.length;
  // Italy: each Ferry card covers up to 2 wave spaces
  const ferryCards = ctx.ferryCardsUsed ?? 0;
  if (!Number.isInteger(ferryCards) || ferryCards < 0) return null;
  if (ferryCards > 0 && (!isFerry || ferryCards > Math.ceil(minLocos / 2))) return null;
  const covered = Math.min(minLocos, ferryCards * 2);
  const iconSlots = minLocos - covered; // spaces that need a Locomotive (or its substitute)
  const slots = effLength - covered; // spaces paid with Train cards
  const colorSlots = slots - iconSlots;
  const effColor = ctx.builtColor ?? route.color;
  const candidates: TrainColor[] = effColor === 'gray' ? map.deckColors : [effColor];
  const groupSize = map.fourCardsPerLocomotive
    ? ctx.booster
      ? 3
      : 4
    : map.ferryThreeCardsPerLoco && isFerry
      ? 3
      : 0;
  const pairsForIcons = Boolean(map.ferryPairPerLoco) && isFerry;

  for (const color of candidates) {
    const colorCards = cardsUsed[color] ?? 0;
    const paidColor: CardColor = colorCards > 0 ? color : 'locomotive';

    // One card per space: `color` cards plus Locomotives, with enough Locomotives for the icon spaces
    if (
      colorCards + locos === total &&
      total === slots &&
      colorCards <= colorSlots &&
      (locos === 0 || canUseLocos)
    ) {
      return paidColor;
    }

    // "Any N cards = 1 Locomotive" (UK anywhere, Nordic Ferries): leftover cards form complete groups
    if (groupSize > 0) {
      const maxDirectLocos = canUseLocos ? locos : 0;
      for (let direct = 0; direct <= Math.min(colorCards, colorSlots); direct++) {
        for (let dl = 0; dl <= maxDirectLocos; dl++) {
          const pool = total - direct - dl;
          if (pool % groupSize !== 0) continue;
          const groups = pool / groupSize;
          if (direct + dl + groups === slots && dl + groups >= iconSlots) return paidColor;
        }
      }
    }

    // Northern Lights Ferries: a pair of same-colored cards may replace each required Locomotive
    if (pairsForIcons) {
      for (let direct = 0; direct <= Math.min(colorCards, colorSlots); direct++) {
        const locosOnIcons = locos - (colorSlots - direct);
        if (locosOnIcons < 0) continue;
        let pairs = 0;
        let even = true;
        for (const c of map.deckColors) {
          const left = (cardsUsed[c] ?? 0) - (c === color ? direct : 0);
          if (left % 2 !== 0) {
            even = false;
            break;
          }
          pairs += left / 2;
        }
        if (even && locosOnIcons + pairs === iconSlots) return paidColor;
      }
    }

    // Nordic Murmansk–Lieksa: any 4 cards may replace each card of the route's color
    if (route.fourForOne) {
      for (let direct = 0; direct <= Math.min(colorCards, slots); direct++) {
        const pool = total - direct;
        if (pool % 4 === 0 && direct + pool / 4 === slots) return paidColor;
      }
    }
  }
  return null;
}

export function getStationPaymentOptions(
  state: GameState,
  playerId: string,
): ClaimPaymentOption[] {
  const map = getMapConfig(state.mapId);
  if (map.stationsPerPlayer <= 0) return [];
  const player = state.players.find((p) => p.id === playerId);
  if (!player || player.stationsRemaining <= 0) return [];

  const cost = player.stationsBuilt.length + 1;
  const hand = player.hand;
  const haveLoco = hand.locomotive ?? 0;
  const options: ClaimPaymentOption[] = [];
  const seen = new Set<string>();

  for (const color of map.deckColors) {
    const have = hand[color] ?? 0;
    for (let cUsed = Math.min(have, cost); cUsed >= 0; cUsed--) {
      const lUsed = cost - cUsed;
      if (lUsed <= haveLoco) {
        const key = `${cUsed > 0 ? color : 'loco'}:${cUsed}:${lUsed}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const used: Partial<Record<CardColor, number>> = {};
        if (cUsed > 0) used[color] = cUsed;
        if (lUsed > 0) used.locomotive = lUsed;
        const parts: string[] = [];
        if (cUsed > 0) parts.push(`${cUsed} ${color}`);
        if (lUsed > 0) parts.push(`${lUsed} locomotive${lUsed > 1 ? 's' : ''}`);
        options.push({
          baseColor: cUsed > 0 ? color : 'locomotive',
          cardsUsed: used,
          label: parts.join(' + '),
        });
      }
    }
  }

  return options;
}

/** Check if a player triggers the end of the game at the end of their turn. */
function checkEndGameTrigger(state: GameState, player: PlayerState): boolean {
  const map = getMapConfig(state.mapId);
  const variant = map.variants.find((v) => v.id === state.variantId) ?? map.variants[0]!;

  if (variant.berlinSubways) {
    return player.trainsRemaining + player.subwaysRemaining <= map.endGameTrainThreshold;
  }
  if (variant.railsAndSailsRules) {
    return player.trainsRemaining + player.shipsRemaining <= map.endGameTrainThreshold;
  }
  if (variant.japanBulletTrainRules) {
    return (
      player.trainsRemaining <= map.endGameTrainThreshold &&
      state.bulletTrainsRemaining <= 2
    );
  }
  if (variant.teamAsiaRules && player.teamId !== undefined) {
    const teamTrains = state.players
      .filter((p) => p.teamId === player.teamId)
      .reduce((s, p) => s + p.trainsRemaining, 0);
    return teamTrains <= map.endGameTrainThreshold;
  }
  return player.trainsRemaining <= map.endGameTrainThreshold;
}

function finishPlayerTurn(state: GameState): GameState {
  const map = getMapConfig(state.mapId);
  const currentPlayer = state.players[state.currentPlayerIndex]!;

  let finalRoundTriggeredBy = state.finalRoundTriggeredBy;
  let finalTurnsRemaining = state.finalTurnsRemaining;
  const log = state.log.slice(-60);

  if (finalTurnsRemaining !== null) {
    finalTurnsRemaining -= 1;
    if (finalTurnsRemaining <= 0) {
      const nextState: GameState = {
        ...state,
        drawsTakenThisTurn: 0,
        warehouseCardPlacedThisTurn: false,
        pendingTunnel: null,
        pendingParisFlag: null,
        finalTurnsRemaining: 0,
        phase: 'game-over',
        log: [...log, 'Game Over! Final scores calculated.'],
      };
      const { breakdowns, winnerIds } = computeFinalScores(nextState);
      return {
        ...nextState,
        finalScores: breakdowns,
        winnerIds,
      };
    }
  } else if (checkEndGameTrigger(state, currentPlayer)) {
    finalRoundTriggeredBy = currentPlayer.id;
    const roundsMultiplier = map.finalRoundsCount ?? 1;
    finalTurnsRemaining = state.players.length * roundsMultiplier;
    log.push(
      `${currentPlayer.name} triggered the final ${roundsMultiplier > 1 ? `${roundsMultiplier} rounds` : 'round'}!`,
    );
  }

  // Clear per-turn UK flags; Right of Way and Thermocompressor go back to the table
  const cleanedPlayers = state.players.map((p, i) =>
    i === state.currentPlayerIndex
      ? {
          ...p,
          ukBoughtTechThisTurn: false,
          ukExtraRouteClaimAvailable: false,
          ukSecondClaimPending: false,
          technologies: p.technologies.filter((t) => t !== 'right_of_way' && t !== 'thermocompressor'),
        }
      : p,
  );

  const nextIdx = (state.currentPlayerIndex + 1) % state.players.length;
  if (state.iberiaDraftPending) {
    return startIberiaDraft(
      {
        ...state,
        players: cleanedPlayers,
        currentPlayerIndex: nextIdx,
        drawsTakenThisTurn: 0,
        warehouseCardPlacedThisTurn: false,
        teamFirstDrawToRack: false,
        faceUpDrawnThisTurn: false,
        pendingTunnel: null,
        pendingParisFlag: null,
        finalRoundTriggeredBy,
        finalTurnsRemaining,
        turnNumber: state.turnNumber + 1,
        log,
      },
      true,
    );
  }
  return {
    ...state,
    players: cleanedPlayers,
    currentPlayerIndex: nextIdx,
    drawsTakenThisTurn: 0,
    warehouseCardPlacedThisTurn: false,
    teamFirstDrawToRack: false,
    faceUpDrawnThisTurn: false,
    pendingTunnel: null,
    pendingParisFlag: null,
    finalRoundTriggeredBy,
    finalTurnsRemaining,
    turnNumber: state.turnNumber + 1,
    log,
  };
}

/** Subtract cards from player's hand (and Team Asia shared hand if needed). */
function deductTrainCards(
  state: GameState,
  playerIdx: number,
  cardsUsed: Partial<Record<CardColor, number>>,
  teamCardsUsed?: Partial<Record<CardColor, number>>,
): { players: PlayerState[]; teams: GameState['teams']; discarded: CardColor[] } {
  const player = state.players[playerIdx]!;
  const newHand = { ...player.hand };
  let teams = state.teams.slice();
  const teamIdx =
    player.teamId !== undefined ? teams.findIndex((t) => t.id === player.teamId) : -1;
  const newShared = teamIdx >= 0 ? { ...teams[teamIdx]!.sharedHand } : null;
  const discarded: CardColor[] = [];

  for (const c of ALL_CARD_COLORS) {
    const n = cardsUsed[c] ?? 0;
    if (n <= 0) continue;
    // Team Asia: take the requested number from the team cardholder, otherwise private cards first
    const wantFromTeam = newShared && teamCardsUsed ? Math.min(n, teamCardsUsed[c] ?? 0) : undefined;
    const fromPrivate = wantFromTeam !== undefined ? n - wantFromTeam : Math.min(newHand[c] ?? 0, n);
    if (fromPrivate > (newHand[c] ?? 0)) throw new Error(`Not enough ${c} cards in hand.`);
    newHand[c] -= fromPrivate;
    const rem = n - fromPrivate;
    if (rem > 0) {
      if (!newShared || (newShared[c] ?? 0) < rem) {
        throw new Error(`Not enough ${c} cards in hand.`);
      }
      newShared[c] -= rem;
    }
    for (let i = 0; i < n; i++) discarded.push(c);
  }

  if (teamIdx >= 0 && newShared) {
    teams[teamIdx] = { ...teams[teamIdx]!, sharedHand: newShared };
  }
  const players = state.players.map((p, i) => (i === playerIdx ? { ...p, hand: newHand } : p));
  return { players, teams, discarded };
}

function executeRouteClaim(
  state: GameState,
  playerIdx: number,
  route: RouteDef,
  cardsUsed: Partial<Record<CardColor, number>>,
  extraDiscard: CardColor[],
  actionOpts?: {
    claimDepotCityIds?: string[];
    shipCardsUsed?: { color: TrainColor; single: number; double: number; wilds?: number };
    ferryCardsUsed?: number;
    useTerrainDouble?: boolean;
    placeCityMarkerOn?: string;
    moveAlvinTo?: string;
    collectFestivalCityId?: string;
    passengerPicks?: Record<string, PassengerColor>;
    collectTouristCityId?: string;
    cityMarkerCards?: Partial<Record<CardColor, number>>;
    teamCardsUsed?: Partial<Record<CardColor, number>>;
  },
): GameState {
  const map = getMapConfig(state.mapId);
  const variant = map.variants.find((v) => v.id === state.variantId) ?? map.variants[0]!;
  const initialPlayer = state.players[playerIdx]!;

  // Countries connected before this route (for Poland Country cards check)
  const preRoutes = getPlayerOwnedRoutes(map, state, initialPlayer.id, false);

  const deductRes = deductTrainCards(state, playerIdx, cardsUsed, actionOpts?.teamCardsUsed);
  let players = deductRes.players;
  let harborTrainPool = state.harborTrainPool;
  if (variant.railsAndSailsRules && harborTrainPool) {
    let pl = players[playerIdx]!;
    for (const c of map.deckColors) {
      const n = cardsUsed[c] ?? 0;
      if (n <= 0) continue;
      const res = spendHarborAware(pl, harborTrainPool, c, n, initialPlayer.hand[c] ?? 0);
      pl = res.player;
      harborTrainPool = res.pool;
    }
    players = players.map((p, i) => (i === playerIdx ? pl : p));
  }
  const teams = deductRes.teams;
  const discarded = [...extraDiscard, ...deductRes.discarded];
  let shipDiscard = state.shipDiscard.slice();

  let player = players[playerIdx]!;

  // Deduct Ship cards if claiming a Ship route in Rails & Sails
  if (route.routeType === 'ship' && actionOpts?.shipCardsUsed) {
    const su = actionOpts.shipCardsUsed;
    const curSh = player.shipHand[su.color];
    if (curSh.single < su.single || curSh.double < su.double) {
      throw new Error('Not enough Ship cards in hand.');
    }
    const nextShipHand = {
      ...player.shipHand,
      [su.color]: {
        single: curSh.single - su.single,
        double: curSh.double - su.double,
      },
    };
    for (let i = 0; i < su.single; i++) shipDiscard.push(`${su.color}:1`);
    for (let i = 0; i < su.double; i++) shipDiscard.push(`${su.color}:2`);
    player = { ...player, shipHand: nextShipHand };
  }

  // Deduct Italy Ferry cards if used
  if (actionOpts?.ferryCardsUsed && actionOpts.ferryCardsUsed > 0) {
    if (player.ferryCards < actionOpts.ferryCardsUsed) {
      throw new Error('Not enough Ferry cards in hand.');
    }
    player = { ...player, ferryCards: player.ferryCards - actionOpts.ferryCardsUsed };
  }

  // Base route points (Berlin Subway vs normal route vs Japan Bullet Train)
  const isJapanSharedBullet = Boolean(route.isBulletTrain && state.bulletTrainsRemaining > 0);
  let routePts = isJapanSharedBullet
    ? 0
    : route.isSubway && map.subwayRouteScoring
      ? (map.subwayRouteScoring[route.length] ?? map.routeScoring[route.length] ?? 0)
      : (map.routeScoring[route.length] ?? 0);

  // Heart of Africa Terrain Card Route Doubling!
  let terrainDiscard = state.terrainDiscard.slice();
  if (variant.africaTerrainRules && actionOpts?.useTerrainDouble) {
    const tType = terrainTypeForColor(route.color);
    const reqTerrain = route.length <= 3 ? 1 : 2;
    const maxOpponentTerrain = Math.max(
      0,
      ...players.filter((_, i) => i !== playerIdx).map((p) => p.terrainCards[tType] ?? 0),
    );
    const haveTerrain = player.terrainCards[tType] ?? 0;
    const spendTerrain = Math.min(haveTerrain, reqTerrain);
    // Locomotives played as wild Terrain make up the required cards and also count toward the majority
    const wildLocosForTerrain = Math.max(reqTerrain - spendTerrain, maxOpponentTerrain - haveTerrain, 0);
    if ((player.hand.locomotive ?? 0) < wildLocosForTerrain) {
      throw new Error(
        `Doubling this route needs ${wildLocosForTerrain} more Locomotive(s) to play as wild ${tType} Terrain.`,
      );
    }
    {
      const nextHand = {
        ...player.hand,
        locomotive: player.hand.locomotive - wildLocosForTerrain,
      };
      for (let i = 0; i < wildLocosForTerrain; i++) discarded.push('locomotive');
      for (let i = 0; i < spendTerrain; i++) terrainDiscard.push(tType);
      player = {
        ...player,
        hand: nextHand,
        terrainCards: { ...player.terrainCards, [tType]: haveTerrain - spendTerrain },
      };
      routePts *= 2;
    }
  }

  // United Kingdom Boiler Lagging (+1 pt per route) & Steam Turbines (+2 pts per Ferry route)
  if (variant.ukTechnologyRules) {
    if (player.technologies.includes('boiler_lagging')) routePts += 1;
    if (player.technologies.includes('steam_turbines') && (route.ferryLocomotives ?? 0) > 0) {
      routePts += 2;
    }
  }

  const mtnTrains = route.mountainX ?? 0;
  const mtnPts = mtnTrains * 2;
  const gainsMerchandise =
    Boolean(variant.amsterdamMerchandiseBonus && route.hasMerchandiseCart) &&
    (state.merchandiseDeckCount ?? 16) > 0;
  const merchandiseDeckCount =
    state.merchandiseDeckCount !== undefined && gainsMerchandise
      ? state.merchandiseDeckCount - 1
      : state.merchandiseDeckCount;

  // Deduct pieces from appropriate supply
  const nextTrains =
    route.isSubway || route.routeType === 'ship' || isJapanSharedBullet
      ? player.trainsRemaining
      : player.trainsRemaining - route.length - mtnTrains;
  const nextSubways = route.isSubway ? player.subwaysRemaining - 1 : player.subwaysRemaining;
  const nextShips =
    route.routeType === 'ship' ? player.shipsRemaining - route.length : player.shipsRemaining;

  player = {
    ...player,
    trainsRemaining: nextTrains,
    subwaysRemaining: nextSubways,
    shipsRemaining: nextShips,
    mountainTrainsDiscarded: player.mountainTrainsDiscarded + mtnTrains,
    mountainRoutesClaimed: player.mountainRoutesClaimed + (mtnTrains > 0 ? 1 : 0),
    bulletTrainTrack: isJapanSharedBullet
      ? player.bulletTrainTrack + route.length
      : player.bulletTrainTrack,
    merchandiseCards: gainsMerchandise ? player.merchandiseCards + 1 : player.merchandiseCards,
  };

  players[playerIdx] = player;
  const log = state.log.slice(-60);
  const fromCity = map.cities.find((c) => c.id === route.from)?.name ?? route.from;
  const toCity = map.cities.find((c) => c.id === route.to)?.name ?? route.to;

  // Old West City Marker route scoring: if one or both endpoints have City Markers, the marker owner(s) score the route points!
  let cityMarkers = { ...state.cityMarkers };
  if (variant.oldWestRules) {
    const ownerFrom = cityMarkers[route.from];
    const ownerTo = cityMarkers[route.to];
    if (!ownerFrom && !ownerTo) {
      players[playerIdx] = { ...players[playerIdx]!, score: players[playerIdx]!.score + routePts };
    } else {
      if (ownerFrom) {
        const idx = players.findIndex((p) => p.id === ownerFrom);
        if (idx >= 0) players[idx] = { ...players[idx]!, score: players[idx]!.score + routePts };
      }
      if (ownerTo) {
        const idx = players.findIndex((p) => p.id === ownerTo);
        if (idx >= 0) players[idx] = { ...players[idx]!, score: players[idx]!.score + routePts };
      }
    }

    // Optional placement of a new City Marker on one of the route endpoints for a pair of same-color cards
    const markerCity = actionOpts?.placeCityMarkerOn;
    if (markerCity) {
      if (markerCity !== route.from && markerCity !== route.to) {
        throw new Error('A City Marker must go on one of the claimed route\'s two cities.');
      }
      if (markerCity === 'roswell') throw new Error('No City Marker can be placed in Roswell.');
      if (cityMarkers[markerCity]) throw new Error('That city already has a City Marker.');
      if (players[playerIdx]!.cityMarkersPlaced.length >= 3) throw new Error('You have no City Markers left.');
      const pCur = players[playerIdx]!;
      // A pair of same-colored cards; Locomotives may replace one or both
      const pay =
        actionOpts.cityMarkerCards ??
        (() => {
          const pairColor = map.deckColors.find((c) => (pCur.hand[c] ?? 0) >= 2);
          if (pairColor) return { [pairColor]: 2 };
          const single = map.deckColors.find((c) => (pCur.hand[c] ?? 0) >= 1);
          if (single && (pCur.hand.locomotive ?? 0) >= 1) return { [single]: 1, locomotive: 1 };
          return { locomotive: 2 };
        })();
      const colorsUsed = map.deckColors.filter((c) => (pay[c] ?? 0) > 0);
      const payTotal = ALL_CARD_COLORS.reduce((s, c) => s + (pay[c] ?? 0), 0);
      if (payTotal !== 2 || colorsUsed.length > 1) {
        throw new Error('A City Marker costs a pair of same-colored cards (Locomotives may replace either).');
      }
      const nextHand = { ...pCur.hand };
      for (const c of ALL_CARD_COLORS) {
        const n = pay[c] ?? 0;
        if (n > (nextHand[c] ?? 0)) throw new Error('Not enough cards left to pay for the City Marker.');
        nextHand[c] -= n;
        for (let i = 0; i < n; i++) discarded.push(c);
      }
      cityMarkers[markerCity] = pCur.id;
      players[playerIdx] = {
        ...pCur,
        hand: nextHand,
        cityMarkersPlaced: [...pCur.cityMarkersPlaced, markerCity],
      };
      log.push(`${pCur.name} placed a City Marker on ${markerCity}.`);
    }
  } else {
    players[playerIdx] = {
      ...players[playerIdx]!,
      score: players[playerIdx]!.score + routePts + mtnPts,
    };
  }

  log.push(
    `${player.name} claimed ${fromCity} – ${toCity} (${route.length} ${route.color}${isJapanSharedBullet ? ', Bullet Train' : `, +${routePts} pts`}).`,
  );

  // Old West: Alvin the Alien capture in Roswell / current city (+10 pts immediately!)
  let alvinCity = state.alvinCity;
  let alvinOwnerId = state.alvinOwnerId;
  if (
    variant.oldWestRules &&
    alvinCity &&
    (route.from === alvinCity || route.to === alvinCity) &&
    alvinOwnerId !== player.id
  ) {
    alvinOwnerId = player.id;
    const pCur = players[playerIdx]!;
    const destCity =
      actionOpts?.moveAlvinTo && pCur.cityMarkersPlaced.includes(actionOpts.moveAlvinTo)
        ? actionOpts.moveAlvinTo
        : (pCur.startingCity ?? pCur.cityMarkersPlaced[0] ?? alvinCity);
    alvinCity = destCity;
    players[playerIdx] = { ...pCur, score: pCur.score + 10 };
    log.push(`${pCur.name} captured Alvin the Alien (+10 pts) and moved Alvin to ${destCity}!`);
  }

  // San Francisco Tourist Token collection
  const sfTouristStacks = { ...state.sfTouristStacks };
  if (variant.sanFranciscoTouristBonus) {
    const preferred = actionOpts?.collectTouristCityId;
    const order =
      preferred === route.to ? [route.to, route.from] : [route.from, route.to];
    for (const cid of order) {
      const cDef = map.cities.find((c) => c.id === cid);
      const tokId = state.sfStackSymbols?.[cid] ?? cDef?.touristTokenId;
      const pCur = players[playerIdx]!;
      if (
        tokId &&
        (sfTouristStacks[cid] ?? 0) > 0 &&
        !pCur.touristTokens.includes(tokId)
      ) {
        sfTouristStacks[cid] -= 1;
        players[playerIdx] = {
          ...pCur,
          touristTokens: [...pCur.touristTokens, tokId],
        };
        log.push(`${pCur.name} collected the ${cDef!.name} Tourist Token!`);
        break; // At most 1 token per claimed route per rulebook
      }
    }
  }

  // Germany Passenger Meeple collection (1 from each endpoint city if available)
  const cityPassengers = { ...state.cityPassengers };
  if (variant.germanyPassengerRules) {
    const pCur = players[playerIdx]!;
    const nextPass = { ...pCur.passengers };
    for (const cid of [route.from, route.to]) {
      const list = cityPassengers[cid] ? cityPassengers[cid]!.slice() : [];
      if (list.length > 0) {
        const want = actionOpts?.passengerPicks?.[cid];
        const at = want ? list.indexOf(want) : -1;
        const [picked] = list.splice(at >= 0 ? at : 0, 1);
        cityPassengers[cid] = list;
        nextPass[picked!] = (nextPass[picked!] ?? 0) + 1;
      }
    }
    players[playerIdx] = { ...pCur, passengers: nextPass };
  }

  // Nederland Bridge Toll payment or Loan
  if (variant.nederlandTollRules && (route.tollCost ?? 0) > 0) {
    const toll = route.tollCost!;
    const pCur = players[playerIdx]!;
    const sibOwnerId = route.doubleGroup
      ? map.routes
          .filter((r) => r.doubleGroup === route.doubleGroup && r.id !== route.id)
          .map((r) => state.claimedRoutes[r.id])
          .find(Boolean)
      : undefined;

    if (pCur.bridgeTokens >= toll) {
      players[playerIdx] = { ...pCur, bridgeTokens: pCur.bridgeTokens - toll };
      if (sibOwnerId && sibOwnerId !== pCur.id) {
        const sibIdx = players.findIndex((p) => p.id === sibOwnerId);
        if (sibIdx >= 0) {
          players[sibIdx] = {
            ...players[sibIdx]!,
            bridgeTokens: players[sibIdx]!.bridgeTokens + toll,
          };
        }
      }
    } else {
      // Forced to take a Loan card (-5 pts at game end, keeps tokens)
      players[playerIdx] = { ...pCur, loans: pCur.loans + 1 };
      if (sibOwnerId && sibOwnerId !== pCur.id) {
        const sibIdx = players.findIndex((p) => p.id === sibOwnerId);
        if (sibIdx >= 0) {
          players[sibIdx] = {
            ...players[sibIdx]!,
            bridgeTokens: players[sibIdx]!.bridgeTokens + toll,
          };
        }
      }
      log.push(`${pCur.name} took a Loan card to cross ${fromCity} – ${toCity}.`);
    }
  }

  // Iberia Festival card collection from an endpoint city
  const cityFestivals = { ...state.cityFestivals };
  if (variant.iberiaFestivalRules) {
    const cFrom = map.cities.find((c) => c.id === route.from);
    const cTo = map.cities.find((c) => c.id === route.to);
    const keyFrom = cFrom?.isFestivalCity ? (cFrom.sharedFestivalGroup ?? cFrom.id) : null;
    const keyTo = cTo?.isFestivalCity ? (cTo.sharedFestivalGroup ?? cTo.id) : null;
    const chosenKey =
      actionOpts?.collectFestivalCityId &&
      (actionOpts.collectFestivalCityId === keyFrom || actionOpts.collectFestivalCityId === keyTo)
        ? actionOpts.collectFestivalCityId
        : (keyFrom && (cityFestivals[keyFrom] ?? 0) > 0 ? keyFrom : keyTo);

    if (chosenKey && (cityFestivals[chosenKey] ?? 0) > 0) {
      const taken = cityFestivals[chosenKey]!;
      cityFestivals[chosenKey] = 0;
      const pCur = players[playerIdx]!;
      players[playerIdx] = {
        ...pCur,
        festivalCards: {
          ...pCur.festivalCards,
          [chosenKey]: (pCur.festivalCards[chosenKey] ?? 0) + taken,
        },
      };
      log.push(`${pCur.name} collected ${taken} Festival card(s) from ${chosenKey}!`);
    }
  }

  // Northern Lights +X bonus card draw
  let trainDeck = state.trainDeck.slice();
  let trainDiscard = [...state.trainDiscard, ...discarded];
  let rngState = state.rngState;
  if (variant.northernLightsRules && (route.drawBonusCards ?? 0) > 0) {
    const drawRes = drawCardsFromDeck(trainDeck, trainDiscard, route.drawBonusCards!, rngState);
    trainDeck = drawRes.deck;
    trainDiscard = drawRes.discard;
    rngState = drawRes.rngState;
    const pCur = players[playerIdx]!;
    const nextHand = { ...pCur.hand };
    for (const c of drawRes.drawn) nextHand[c]++;
    players[playerIdx] = { ...pCur, hand: nextHand };
    log.push(`${pCur.name} drew +${drawRes.drawn.length} bonus Train card(s)!`);
  }

  // Update claimedRoutes / secondClaimedRoutes / claimedBulletRoutes / France supply
  const alreadyClaimed = Boolean(state.claimedRoutes[route.id]);
  const claimedRoutes = alreadyClaimed
    ? state.claimedRoutes
    : { ...state.claimedRoutes, [route.id]: player.id };
  const secondClaimedRoutes = alreadyClaimed
    ? { ...state.secondClaimedRoutes, [route.id]: player.id }
    : state.secondClaimedRoutes;
  const claimedBulletRoutes = isJapanSharedBullet
    ? [...state.claimedBulletRoutes, route.id]
    : state.claimedBulletRoutes;
  const bulletTrainsRemaining = isJapanSharedBullet
    ? state.bulletTrainsRemaining - 1
    : state.bulletTrainsRemaining;

  // Return Right of Way if used
  if (alreadyClaimed && players[playerIdx]!.technologies.includes('right_of_way')) {
    players[playerIdx] = {
      ...players[playerIdx]!,
      technologies: players[playerIdx]!.technologies.filter((t) => t !== 'right_of_way'),
    };
  }

  // Poland Neighboring Country Cards check
  const polandCountryStacks = { ...state.polandCountryStacks };
  if (variant.polandCountryRules) {
    const postRoutes = [...preRoutes, route];
    const countryIds = map.cities.filter((c) => c.isCountry).map((c) => c.id);
    // Rulebook: cards are earned only when the claimed route reaches a neighboring country that wasn't
    // already part of this network (merging two networks without a new country earns nothing)
    const reachedNewCountry = [route.from, route.to].find((cid) => {
      const other = cid === route.from ? route.to : route.from;
      return countryIds.includes(cid) && !areCitiesConnected(preRoutes, cid, other, map);
    });
    for (const cid of reachedNewCountry ? [reachedNewCountry] : []) {
      const newlyConnectedCountries = countryIds.filter((cntId) =>
        areCitiesConnected(postRoutes, cid, cntId, map),
      );
      if (newlyConnectedCountries.length >= 2) {
        {
          const pCur = players[playerIdx]!;
          const earned = [...pCur.polandCountryCards];
          for (const cntId of newlyConnectedCountries) {
            const stack = polandCountryStacks[cntId] ? polandCountryStacks[cntId]!.slice() : [];
            if (stack.length > 0) {
              const pts = stack.shift()!;
              polandCountryStacks[cntId] = stack;
              earned.push({ countryId: cntId, points: pts });
            }
          }
          players[playerIdx] = { ...pCur, polandCountryCards: earned };
          log.push(
            `${pCur.name} linked ${newlyConnectedCountries.length} countries and collected Country bonus cards!`,
          );
          break;
        }
      }
    }
  }

  // Europa 1912 Warehouses & Depots cash-in
  const claimDepotCityIds = actionOpts?.claimDepotCityIds;
  if (state.warehousesAndDepots && claimDepotCityIds && claimDepotCityIds.length > 0) {
    for (const depCityId of claimDepotCityIds) {
      if (depCityId !== route.from && depCityId !== route.to) continue;
      const depotOwnerId = state.cityDepots[depCityId];
      if (!depotOwnerId) continue;
      const ownerIdx = players.findIndex((p) => p.id === depotOwnerId);
      const claimer = players[playerIdx]!;
      if (ownerIdx >= 0 && claimer.depotsRemaining > 0) {
        const owner = players[ownerIdx]!;
        const loot = owner.warehouseCards;
        if (loot.length > 0) {
          const nextHand = { ...claimer.hand };
          for (const card of loot) nextHand[card]++;
          players = players.map((p, idx) => {
            if (idx === playerIdx && idx === ownerIdx) {
              return {
                ...p,
                hand: nextHand,
                depotsRemaining: p.depotsRemaining - 1,
                warehouseCards: [],
              };
            }
            if (idx === playerIdx) {
              return { ...p, hand: nextHand, depotsRemaining: p.depotsRemaining - 1 };
            }
            if (idx === ownerIdx) {
              return { ...p, warehouseCards: [] };
            }
            return p;
          });
          log.push(
            `${claimer.name} discarded 1 Depot to collect ${loot.length} card(s) from ${owner.name}'s Warehouse!`,
          );
        }
      }
    }
  }

  // Paris French Flag prompt
  if (
    variant.parisFlagsBonus &&
    (route.color === 'blue' || route.color === 'white' || route.color === 'red')
  ) {
    const flagColor = route.color;
    const nonWildPlayed = cardsUsed[flagColor] ?? 0;
    const pNow = players[playerIdx]!;
    if (nonWildPlayed > 0 && !pNow.parisFlagCards.includes(flagColor)) {
      return {
        ...state,
        players,
        teams,
        claimedRoutes,
        secondClaimedRoutes,
        claimedBulletRoutes,
        bulletTrainsRemaining,
        trainDeck,
        trainDiscard,
        shipDiscard,
        terrainDiscard,
        sfTouristStacks,
        cityPassengers,
        cityFestivals,
        polandCountryStacks,
        cityMarkers,
        alvinCity,
        alvinOwnerId,
        rngState,
        merchandiseDeckCount,
        harborTrainPool,
        phase: 'paris-flag-prompt',
        pendingParisFlag: { playerId: player.id, color: flagColor },
        log,
      };
    }
  }

  const nextState: GameState = {
    ...state,
    players,
    teams,
    claimedRoutes,
    secondClaimedRoutes,
    claimedBulletRoutes,
    bulletTrainsRemaining,
    trainDeck,
    trainDiscard,
    shipDiscard,
    terrainDiscard,
    sfTouristStacks,
    cityPassengers,
    cityFestivals,
    polandCountryStacks,
    cityMarkers,
    alvinCity,
    alvinOwnerId,
    rngState,
    merchandiseDeckCount,
    harborTrainPool,
    phase: 'playing',
    log,
  };

  // UK Thermocompressor: claim 2 routes this turn — the next action must be the 2nd claim (or end turn)
  if (players[playerIdx]!.ukExtraRouteClaimAvailable) {
    const pUpdated = { ...players[playerIdx]!, ukExtraRouteClaimAvailable: false, ukSecondClaimPending: true };
    const nextPlayers = nextState.players.map((p, i) => (i === playerIdx ? pUpdated : p));
    return { ...nextState, players: nextPlayers };
  }

  return finishPlayerTurn(nextState);
}

/** Check if France has any unbuilt Track Beds that are not permanently crossed/blocked. */
export function getAvailableTrackBedsToBuild(state: GameState): RouteDef[] {
  const map = getMapConfig(state.mapId);
  const variant = map.variants.find((v) => v.id === state.variantId) ?? map.variants[0]!;
  if (!variant.franceTrackBedRules) return [];

  return map.routes.filter((r) => {
    if (!r.isTrackBed) return false;
    if (state.builtTracks[r.id] || state.claimedRoutes[r.id]) return false;
    // Check 2-3p double/triple route lock on already built/claimed sibling
    if (r.doubleGroup && state.players.length < map.doubleRouteMinPlayers) {
      const siblingTaken = map.routes.some(
        (sib) =>
          sib.doubleGroup === r.doubleGroup &&
          Boolean(state.builtTracks[sib.id] || state.claimedRoutes[sib.id]),
      );
      if (siblingTaken) return false;
    }
    // Check crossing routes
    if (r.crossesRouteIds) {
      const crossedBuilt = r.crossesRouteIds.some((cid) =>
        Boolean(state.builtTracks[cid] || state.claimedRoutes[cid]),
      );
      if (crossedBuilt) return false;
    }
    return true;
  });
}

function afterCardDrawTurnCheck(state: GameState, totalDraws: number, maxDraws = 2): GameState {
  const map = getMapConfig(state.mapId);
  const variant = map.variants.find((v) => v.id === state.variantId) ?? map.variants[0]!;
  const anyMoreCardsPossible =
    state.trainDeck.length + state.trainDiscard.length > 0 ||
    state.shipDeck.length + state.shipDiscard.length > 0 ||
    state.terrainDeck.length + state.terrainDiscard.length > 0 ||
    state.faceUpCards.some((c) => !map.faceUpLocoCostsTwoDraws || c !== 'locomotive') ||
    state.faceUpShipCards.length > 0 ||
    state.faceUpTerrainCards.length > 0;

  if (totalDraws >= maxDraws || !anyMoreCardsPossible) {
    // In France, after finishing drawing Train Car cards, the player MUST build a Track Bed if any are available!
    if (variant.franceTrackBedRules && getAvailableTrackBedsToBuild(state).length > 0) {
      return {
        ...state,
        phase: 'france-Place-track',
      };
    }
    return finishPlayerTurn(state);
  }
  return state;
}


/** Number of face-up Train cards on display. */
function faceUpTarget(state: GameState): number {
  const map = getMapConfig(state.mapId);
  const variant = map.variants.find((v) => v.id === state.variantId) ?? map.variants[0]!;
  return variant.railsAndSailsRules ? 3 : 5;
}

/**
 * Europa 1912 Warehouses & Depots: if the Train Car deck and discard pile are both empty and at least one
 * player has run out of Depots, every Warehouse is emptied and its cards are shuffled into a new draw pile.
 */
function emptyWarehousesIfDeckExhausted(state: GameState): GameState {
  if (!state.warehousesAndDepots || state.phase === 'game-over') return state;
  if (state.trainDeck.length > 0 || state.trainDiscard.length > 0) return state;
  if (!state.players.some((p) => p.depotsRemaining === 0)) return state;
  const stored = state.players.flatMap((p) => p.warehouseCards);
  if (stored.length === 0) return state;

  const map = getMapConfig(state.mapId);
  const shuf = shuffleWithRng(stored, state.rngState);
  const refilled = refillAndCheckFaceUp(
    state.faceUpCards,
    shuf.items,
    [],
    map.wipeOnThreeLocomotives,
    shuf.rngState,
    faceUpTarget(state),
  );
  return {
    ...state,
    players: state.players.map((p) => (p.warehouseCards.length > 0 ? { ...p, warehouseCards: [] } : p)),
    trainDeck: refilled.deck,
    trainDiscard: refilled.discard,
    faceUpCards: refilled.faceUp,
    rngState: refilled.rngState,
    log: [
      ...state.log.slice(-60),
      'The Train Car deck ran out: all Warehouses were emptied and shuffled into a new deck.',
    ],
  };
}

/** The Train discard only grows by appending, except when it is shuffled into a new deck. */
function trainDiscardWasReshuffled(before: GameState, after: GameState): boolean {
  const prev = before.trainDiscard;
  if (prev.length === 0) return false;
  if (after.trainDiscard.length < prev.length) return true;
  return prev.some((c, i) => after.trainDiscard[i] !== c);
}

export function applyAction(state: GameState, action: Action): GameState {
  let next = emptyWarehousesIfDeckExhausted(applyActionToState(state, action));
  if (!next.trainDeckReshuffled && trainDiscardWasReshuffled(state, next)) {
    next = { ...next, trainDeckReshuffled: true };
  }
  return passPlayersWithoutMoves(next);
}

/**
 * Tickets a draw can actually deal: only Germany draws from its Long deck mid-game (elsewhere that pile
 * holds Long tickets set aside at setup).
 */
export function drawableTicketCount(state: GameState): number {
  const map = getMapConfig(state.mapId);
  const variant = map.variants.find((v) => v.id === state.variantId) ?? map.variants[0]!;
  return state.ticketDeck.length + (variant.germanyPassengerRules ? state.longTicketDeck.length : 0);
}

/** Whether `player` has any turn action that moves the game forward (drawing, tickets, claiming, building). */
export function hasLegalTurnAction(state: GameState, player: PlayerState): boolean {
  const map = getMapConfig(state.mapId);
  const variant = map.variants.find((v) => v.id === state.variantId) ?? map.variants[0]!;
  if (state.trainDeck.length + state.trainDiscard.length > 0 || state.faceUpCards.length > 0) return true;
  if (variant.railsAndSailsRules && state.shipDeck.length + state.shipDiscard.length + state.faceUpShipCards.length > 0) return true;
  if (variant.africaTerrainRules && state.terrainDeck.length + state.terrainDiscard.length + state.faceUpTerrainCards.length > 0) return true;
  if (variant.italyRegionRules && player.ferryCards < 2 && state.italyFerryDeckCount > 0) return true;
  const ticketsBlocked = variant.iberiaFestivalRules && state.iberiaDraftsCompleted < 2;
  if (!ticketsBlocked && drawableTicketCount(state) > 0) return true;
  if (variant.teamAsiaRules && player.tickets.length > 0) return true;
  if (map.stationsPerPlayer > 0 && getStationPaymentOptions(state, player.id).length > 0) return true;
  return map.routes.some((r) => getClaimPaymentOptions(state, player.id, r.id).length > 0);
}

/**
 * A player with no legal move passes; if nobody can move (every route taken or closed, no cards or
 * tickets left), the game ends and is scored instead of waiting forever.
 */
function passPlayersWithoutMoves(state: GameState): GameState {
  let st = state;
  for (let guard = 0; guard <= st.players.length; guard++) {
    if (st.phase !== 'playing' || st.drawsTakenThisTurn > 0 || st.warehouseCardPlacedThisTurn) return st;
    const current = st.players[st.currentPlayerIndex]!;
    if (current.pendingTickets || current.ukSecondClaimPending || hasLegalTurnAction(st, current)) return st;
    if (st.players.every((p) => !hasLegalTurnAction(st, p))) {
      const ended: GameState = {
        ...st,
        phase: 'game-over',
        finalTurnsRemaining: 0,
        log: [...st.log.slice(-60), 'No player has a legal move left — the game ends.'],
      };
      const { breakdowns, winnerIds } = computeFinalScores(ended);
      return { ...ended, finalScores: breakdowns, winnerIds };
    }
    st = finishPlayerTurn({
      ...st,
      log: [...st.log.slice(-60), `${current.name} has no legal move and passes.`],
    });
  }
  return st;
}

function applyActionToState(state: GameState, action: Action): GameState {
  if (state.phase === 'game-over') {
    throw new Error('The game is already over.');
  }

  const map = getMapConfig(state.mapId);
  const variant = map.variants.find((v) => v.id === state.variantId) ?? map.variants[0]!;

  // 1. Keep Tickets
  if (action.type === 'keepTickets') {
    const pIdx = state.players.findIndex((p) => p.id === action.playerId);
    if (pIdx < 0) throw new Error('Unknown player.');
    const player = state.players[pIdx]!;
    const pending = player.pendingTickets;
    if (!pending) throw new Error('No pending tickets to choose from.');

    const simultaneous = state.phase === 'setup-tickets' || state.phase === 'iberia-draft-keep';
    if (!simultaneous && pIdx !== state.currentPlayerIndex) {
      throw new Error('It is not your turn.');
    }

    const allOffered = [...pending.tickets, ...(pending.longTickets ?? [])];
    const keptSet = new Set(action.keptTicketIds);
    let kept = allOffered.filter((t) => keptSet.has(t.id));
    const discardedAll = pending.tickets.filter((t) => !keptSet.has(t.id));
    // Germany keeps Short and Long tickets in separate decks
    const discardedLong = variant.germanyPassengerRules ? discardedAll.filter((t) => t.isLong) : [];
    const discardedRegular = variant.germanyPassengerRules
      ? discardedAll.filter((t) => !t.isLong)
      : discardedAll;

    if (kept.length < pending.minKeep) {
      throw new Error(`You must keep at least ${pending.minKeep} ticket(s).`);
    }
    if (pending.maxKeep !== undefined && kept.length > pending.maxKeep) {
      throw new Error(`You must keep exactly ${pending.maxKeep} tickets.`);
    }
    if (pending.maxLongKeep !== undefined && pending.longTickets) {
      const keptLongCount = pending.longTickets.filter((t) => keptSet.has(t.id)).length;
      if (keptLongCount > pending.maxLongKeep) {
        throw new Error(`You may keep at most ${pending.maxLongKeep} Long Route ticket.`);
      }
      const keptRegCount = pending.tickets.filter((t) => keptSet.has(t.id)).length;
      const reqReg = keptLongCount > 0 ? 2 : 3;
      if (keptRegCount < reqReg) {
        throw new Error(`You must keep at least ${reqReg} regular tickets.`);
      }
    }

    // Team Asia: 1 of the newly kept tickets is placed onto the shared Team Ticket rack!
    let teams = state.teams.slice();
    if (variant.teamAsiaRules && player.teamId !== undefined && kept.length > 0) {
      const sharedId =
        action.sharedTicketId && kept.some((t) => t.id === action.sharedTicketId)
          ? action.sharedTicketId
          : kept[0]!.id;
      const sharedTicket = kept.find((t) => t.id === sharedId)!;
      kept = kept.filter((t) => t.id !== sharedId);
      const tIdx = teams.findIndex((t) => t.id === player.teamId);
      if (tIdx >= 0) {
        teams[tIdx] = {
          ...teams[tIdx]!,
          sharedTickets: [...teams[tIdx]!.sharedTickets, sharedTicket],
        };
      }
    }

    let updatedPlayer: PlayerState = {
      ...player,
      tickets: [...player.tickets, ...kept],
      pendingTickets: null,
    };
    // Rails & Sails: after choosing starting tickets, each player picks their mix of trains and ships
    if (variant.railsAndSailsRules && pending.isInitial && action.pieceSplit) {
      const total = map.trainsPerPlayer + (map.shipsPerPlayer ?? 0);
      const trains = action.pieceSplit.trains;
      const maxTrains = map.maxTrainsInBox ?? total;
      const maxShips = map.maxShipsInBox ?? total;
      if (!Number.isInteger(trains) || trains < total - maxShips || trains > maxTrains) {
        throw new Error(`Choose between ${total - maxShips} and ${maxTrains} trains (the rest of the ${total} pieces are ships).`);
      }
      updatedPlayer = { ...updatedPlayer, trainsRemaining: trains, shipsRemaining: total - trains };
    }
    const players = state.players.map((p, i) => (i === pIdx ? updatedPlayer : p));

    let ticketDeck = state.ticketDeck.slice();
    let longTicketDeck = state.longTicketDeck.slice();
    let setupReturnedTickets = state.setupReturnedTickets ?? [];
    const removeDiscarded =
      Boolean(variant.discardedTicketsRemoved) ||
      (pending.isInitial && (map.id === 'europe' || map.id === 'legendary-asia'));
    if (!removeDiscarded) {
      if (state.phase === 'setup-tickets' || state.phase === 'iberia-draft-keep') {
        setupReturnedTickets = [...setupReturnedTickets, ...discardedRegular, ...discardedLong];
      } else {
        ticketDeck = [...ticketDeck, ...discardedRegular];
        longTicketDeck = [...longTicketDeck, ...discardedLong];
      }
    }

    const log = [
      ...state.log.slice(-60),
      `${player.name} kept ${action.keptTicketIds.length} Destination Ticket${action.keptTicketIds.length > 1 ? 's' : ''}.`,
    ];

    if (state.phase === 'iberia-draft-keep') {
      const allKept = players.every((p) => !p.pendingTickets);
      if (!allKept) return { ...state, players, setupReturnedTickets, log };
      // The leftovers of the 2nd draft are shuffled together onto the bottom of the deck
      const shuf = shuffleWithRng(setupReturnedTickets, state.rngState);
      return {
        ...state,
        players,
        ticketDeck: [...ticketDeck, ...shuf.items],
        setupReturnedTickets: undefined,
        rngState: shuf.rngState,
        iberiaDraftsCompleted: 2,
        phase: 'playing',
        log: [...log, `Draft complete. ${state.players[state.currentPlayerIndex]!.name}'s turn.`],
      };
    }

    if (state.phase === 'setup-tickets') {
      const allDone = players.every((p) => !p.pendingTickets && !p.germanyMixPending);
      if (!allDone) {
        return { ...state, players, teams, ticketDeck, longTicketDeck, setupReturnedTickets, log };
      }
      // Rulebook: returned starting tickets are shuffled together onto the bottom of the deck
      // (Germany: back into their own decks, which are then reshuffled)
      let rngState = state.rngState;
      if (variant.germanyPassengerRules) {
        const shortShuf = shuffleWithRng([...ticketDeck, ...setupReturnedTickets.filter((t) => !t.isLong)], rngState);
        const longShuf = shuffleWithRng(
          [...longTicketDeck, ...setupReturnedTickets.filter((t) => t.isLong)],
          shortShuf.rngState,
        );
        ticketDeck = shortShuf.items;
        longTicketDeck = longShuf.items;
        rngState = longShuf.rngState;
      } else if (variant.iberiaFestivalRules) {
        // Iberia: the draft leftovers are combined with the undealt tickets and the deck is reshuffled
        const shuf = shuffleWithRng([...ticketDeck, ...setupReturnedTickets], rngState);
        ticketDeck = shuf.items;
        rngState = shuf.rngState;
      } else {
        const shuf = shuffleWithRng(setupReturnedTickets, rngState);
        ticketDeck = [...ticketDeck, ...shuf.items];
        rngState = shuf.rngState;
      }
      return nextSetupPhase(
        {
          ...state,
          players,
          teams,
          ticketDeck,
          longTicketDeck,
          rngState,
          setupReturnedTickets: undefined,
          iberiaDraftsCompleted: variant.iberiaFestivalRules ? 1 : state.iberiaDraftsCompleted,
          log,
        },
        'tickets',
      );
    }

    return finishPlayerTurn({
      ...state,
      players,
      teams,
      ticketDeck,
      longTicketDeck,
      log,
    });
  }

  // 2. Old West: Place Starting City
  if (action.type === 'placeStartingCity') {
    if (state.phase !== 'setup-old-west-city') {
      throw new Error('Not in Old West starting city selection phase.');
    }
    const pIdx = state.players.findIndex((p) => p.id === action.playerId);
    if (pIdx < 0 || pIdx !== state.setupDepotPlayerIndex) {
      throw new Error('Wait for your turn to choose your Starting City.');
    }
    if (action.cityId === 'roswell') {
      throw new Error('No player can start the game in Roswell.');
    }
    if (!map.cities.some((c) => c.id === action.cityId)) {
      throw new Error('Invalid city.');
    }
    if (state.cityMarkers[action.cityId]) {
      throw new Error('Another player already controls that city.');
    }

    const player = state.players[pIdx]!;
    const updatedPlayer: PlayerState = {
      ...player,
      startingCity: action.cityId,
      cityMarkersPlaced: [action.cityId],
    };
    const players = state.players.map((p, i) => (i === pIdx ? updatedPlayer : p));
    const cityMarkers = { ...state.cityMarkers, [action.cityId]: player.id };
    const cityName = map.cities.find((c) => c.id === action.cityId)?.name ?? action.cityId;
    const log = [...state.log.slice(-60), `${player.name} chose ${cityName} as their Starting City.`];

    const nextIdx = pIdx - 1;
    if (nextIdx < 0) {
      return nextSetupPhase({ ...state, players, cityMarkers, log }, 'old-west');
    }
    return {
      ...state,
      players,
      cityMarkers,
      setupDepotPlayerIndex: nextIdx,
      log,
    };
  }

  // Germany setup: announce the Short/Long mix of the 4 starting tickets, then receive them
  if (action.type === 'chooseTicketMix') {
    if (state.phase !== 'setup-tickets' || !variant.germanyPassengerRules) {
      throw new Error('Ticket mixes are only chosen during Germany setup.');
    }
    const pIdx = state.players.findIndex((p) => p.id === action.playerId);
    const player = state.players[pIdx];
    if (!player || !player.germanyMixPending) throw new Error('You have already chosen your starting tickets.');
    const total = variant.initialTicketsDeal;
    const shortCount = action.shortCount;
    if (!Number.isInteger(shortCount) || shortCount < 0 || shortCount > total) {
      throw new Error(`Choose between 0 and ${total} Short tickets.`);
    }
    const ticketDeck = state.ticketDeck.slice();
    const longTicketDeck = state.longTicketDeck.slice();
    const dealt = [...ticketDeck.splice(0, shortCount), ...longTicketDeck.splice(0, total - shortCount)];
    const players = state.players.map((p, i) =>
      i === pIdx
        ? {
            ...p,
            germanyMixPending: false,
            pendingTickets: {
              tickets: dealt,
              minKeep: Math.min(variant.initialTicketsKeepMin, dealt.length),
              isInitial: true,
            },
          }
        : p,
    );
    return {
      ...state,
      players,
      ticketDeck,
      longTicketDeck,
      log: [...state.log.slice(-60), `${player.name} takes ${shortCount} Short + ${total - shortCount} Long tickets.`],
    };
  }

  // San Francisco setup: place a set-aside Tourist token stack
  if (action.type === 'placeTouristStack') {
    if (state.phase !== 'setup-tourist-stacks') throw new Error('Tourist stacks are placed during setup.');
    const pIdx = state.players.findIndex((p) => p.id === action.playerId);
    if (pIdx < 0 || pIdx !== state.setupDepotPlayerIndex) throw new Error('Wait for your turn to place a stack.');
    const pending = state.sfPendingStacks ?? [];
    if (!pending.includes(action.symbol)) throw new Error('That stack is not waiting to be placed.');
    if (!map.cities.some((c) => c.id === action.cityId)) throw new Error('Invalid location.');
    if (state.sfStackSymbols?.[action.cityId]) throw new Error('That location already has a stack.');
    const n = state.players.length;
    const size = n === 2 ? 1 : n >= 4 ? 3 : 2;
    const left = pending.filter((s, i) => i !== pending.indexOf(action.symbol));
    const cityName = map.cities.find((c) => c.id === action.cityId)?.name ?? action.cityId;
    const next: GameState = {
      ...state,
      sfPendingStacks: left,
      sfStackSymbols: { ...state.sfStackSymbols, [action.cityId]: action.symbol },
      sfTouristStacks: { ...state.sfTouristStacks, [action.cityId]: size },
      // 3–4 players: the second to last player places the final stack; 2 players: the same player places both
      setupDepotPlayerIndex: n === 2 ? pIdx : pIdx - 1,
      log: [...state.log.slice(-60), `${state.players[pIdx]!.name} placed a Tourist token stack on ${cityName}.`],
    };
    return left.length > 0 ? next : nextSetupPhase(next, 'tourist');
  }

  // Iberia: pick a ticket from your packet; once everyone has picked, packets pass on
  if (action.type === 'draftPick') {
    const draft = state.iberiaDraft;
    if (state.phase !== 'iberia-draft' || !draft) throw new Error('No ticket draft is in progress.');
    const pIdx = state.players.findIndex((p) => p.id === action.playerId);
    if (pIdx < 0) throw new Error('Unknown player.');
    if (draft.picked[pIdx]) throw new Error('You already picked a ticket this round.');
    if (!draft.packets[pIdx]!.some((t) => t.id === action.ticketId)) throw new Error('That ticket is not in your packet.');
    const picked = draft.picked.map((v, i) => (i === pIdx ? action.ticketId : v));
    if (picked.some((v) => !v)) return { ...state, iberiaDraft: { ...draft, picked } };

    const n = state.players.length;
    const drafted = draft.drafted.map((d, i) => [...d, draft.packets[i]!.find((t) => t.id === picked[i])!]);
    const remaining = draft.packets.map((pk, i) => pk.filter((t) => t.id !== picked[i]));
    const packets = remaining.map((_, i) => remaining[(i - draft.direction + n) % n]!);
    if (packets.every((pk) => pk.length === 0)) {
      // Everyone has their drafted tickets: keep exactly 4 of them
      const players = state.players.map((p, i) => ({
        ...p,
        pendingTickets: {
          tickets: drafted[i]!,
          minKeep: Math.min(4, drafted[i]!.length),
          maxKeep: Math.min(4, drafted[i]!.length),
          isInitial: !draft.second,
        },
      }));
      return {
        ...state,
        players,
        iberiaDraft: null,
        phase: draft.second ? 'iberia-draft-keep' : 'setup-tickets',
        log: [...state.log.slice(-60), 'Draft finished — each player keeps exactly 4 of their drafted tickets.'],
      };
    }
    return { ...state, iberiaDraft: { ...draft, packets, drafted, picked: state.players.map(() => null) } };
  }

  // 3. Place Depot (setup-depots or free action during playing phase)
  if (action.type === 'placeDepot') {
    if (!state.warehousesAndDepots) {
      throw new Error('Warehouses & Depots expansion is not enabled.');
    }
    const pIdx = state.players.findIndex((p) => p.id === action.playerId);
    if (pIdx < 0) throw new Error('Unknown player.');
    const player = state.players[pIdx]!;
    if (player.depotsRemaining <= 0) {
      throw new Error('No Depots remaining.');
    }
    if (!map.cities.some((c) => c.id === action.cityId)) {
      throw new Error('Invalid city.');
    }
    if (state.cityDepots[action.cityId] || state.cityStations[action.cityId]) {
      throw new Error('That city already has a Depot or Station.');
    }

    const cityName = map.cities.find((c) => c.id === action.cityId)?.name ?? action.cityId;
    const updatedPlayer: PlayerState = {
      ...player,
      depotsRemaining: player.depotsRemaining - 1,
    };
    const players = state.players.map((p, i) => (i === pIdx ? updatedPlayer : p));
    const cityDepots = { ...state.cityDepots, [action.cityId]: player.id };
    const log = [...state.log.slice(-60), `${player.name} placed a Train Depot in ${cityName}.`];

    if (state.phase === 'setup-depots') {
      if (pIdx !== state.setupDepotPlayerIndex) {
        throw new Error('Wait for your turn to place your starting Depot.');
      }
      const nextSetupIdx = pIdx - 1;
      if (nextSetupIdx < 0) {
        return nextSetupPhase({ ...state, players, cityDepots, log: [...log, 'All starting Depots placed.'] }, 'depots');
      }
      return {
        ...state,
        players,
        cityDepots,
        setupDepotPlayerIndex: nextSetupIdx,
        log,
      };
    }

    if (state.phase !== 'playing' || pIdx !== state.currentPlayerIndex) {
      throw new Error('You can only place a Depot on your turn.');
    }
    return { ...state, players, cityDepots, log };
  }

  // All remaining actions must be performed by the active player
  const activePlayer = state.players[state.currentPlayerIndex]!;
  if (action.playerId !== activePlayer.id) {
    throw new Error('It is not your turn.');
  }

  // 4. France: Build Track Bed after drawing cards
  if (action.type === 'buildTrackBed') {
    if (state.phase !== 'france-Place-track') {
      throw new Error('You can only build a Track Bed immediately after drawing Train Car cards.');
    }
    const availBeds = getAvailableTrackBedsToBuild(state);
    if (!availBeds.some((r) => r.id === action.routeId)) {
      throw new Error('That Track Bed cannot be built.');
    }
    if (!map.deckColors.includes(action.color)) {
      throw new Error('Invalid Track Piece color.');
    }
    const route = map.routes.find((r) => r.id === action.routeId)!;
    const fromName = map.cities.find((c) => c.id === route.from)?.name ?? route.from;
    const toName = map.cities.find((c) => c.id === route.to)?.name ?? route.to;
    const builtTracks = { ...state.builtTracks, [action.routeId]: action.color };

    return finishPlayerTurn({
      ...state,
      builtTracks,
      phase: 'playing',
      log: [
        ...state.log.slice(-60),
        `${activePlayer.name} built a ${action.color} Track Bed on ${fromName} – ${toName}.`,
      ],
    });
  }

  // 5. Resolve Tunnel
  if (action.type === 'resolveTunnel') {
    if (state.phase !== 'tunnel-resolve' || !state.pendingTunnel) {
      throw new Error('No tunnel claim is pending.');
    }
    const pending = state.pendingTunnel;
    const route = map.routes.find((r) => r.id === pending.routeId)!;

    if (!action.accept) {
      const log = [
        ...state.log.slice(-60),
        `${activePlayer.name} declined the extra ${pending.extraCountRequired} tunnel card(s) for ${route.from} – ${route.to}.`,
      ];
      return finishPlayerTurn({
        ...state,
        trainDiscard: [...state.trainDiscard, ...pending.revealedCards],
        phase: 'playing',
        pendingTunnel: null,
        log,
      });
    }

    const extra = action.extraCards ?? {};
    let totalExtra = 0;
    const combinedCards: Partial<Record<CardColor, number>> = { ...pending.initialCards };
    const effHand = effectiveTrainHand(state, activePlayer);

    for (const c of ALL_CARD_COLORS) {
      const n = extra[c] ?? 0;
      if (n <= 0) continue;
      if (pending.playedColor === 'locomotive') {
        if (c !== 'locomotive') {
          throw new Error(
            'Tunnel claimed exclusively with locomotives can only pay extra with locomotives.',
          );
        }
      } else {
        if (c !== pending.playedColor && c !== 'locomotive') {
          throw new Error(`Extra tunnel cards must be ${pending.playedColor} or locomotives.`);
        }
      }
      totalExtra += n;
      combinedCards[c] = (combinedCards[c] ?? 0) + n;
      if ((effHand[c] ?? 0) < (combinedCards[c] ?? 0)) {
        throw new Error(`Not enough ${c} cards in hand to pay for tunnel.`);
      }
    }

    if (totalExtra !== pending.extraCountRequired) {
      throw new Error(`Must pay exactly ${pending.extraCountRequired} extra card(s).`);
    }

    return executeRouteClaim(
      { ...state, pendingTunnel: null },
      state.currentPlayerIndex,
      route,
      combinedCards,
      pending.revealedCards,
      pending.claimOptions,
    );
  }

  // 6. Resolve Paris Flag prompt
  if (action.type === 'resolveParisFlag') {
    if (state.phase !== 'paris-flag-prompt' || !state.pendingParisFlag) {
      throw new Error('No Paris Flag choice is pending.');
    }
    const { color } = state.pendingParisFlag;
    const players = state.players.slice();
    const trainDiscard = state.trainDiscard.slice();
    const log = state.log.slice(-60);

    if (action.keepCard) {
      const discIdx = trainDiscard.lastIndexOf(color);
      if (discIdx >= 0) trainDiscard.splice(discIdx, 1);

      const nextFlags = [...activePlayer.parisFlagCards, color];
      if (
        nextFlags.includes('blue') &&
        nextFlags.includes('white') &&
        nextFlags.includes('red')
      ) {
        trainDiscard.push('blue', 'white', 'red');
        players[state.currentPlayerIndex] = {
          ...activePlayer,
          parisFlagCards: [],
          parisFlagsCompleted: activePlayer.parisFlagsCompleted + 1,
          score: activePlayer.score + 4,
        };
        log.push(`${activePlayer.name} completed a French Flag (Blue + White + Red) for +4 points!`);
      } else {
        players[state.currentPlayerIndex] = {
          ...activePlayer,
          parisFlagCards: nextFlags,
        };
        log.push(`${activePlayer.name} kept a ${color} card toward a French Flag.`);
      }
    }

    return finishPlayerTurn({
      ...state,
      players,
      trainDiscard,
      phase: 'playing',
      pendingParisFlag: null,
      log,
    });
  }

  if (state.phase !== 'playing') {
    throw new Error(`Cannot perform ${action.type} during ${state.phase} phase.`);
  }
  if (activePlayer.pendingTickets) {
    throw new Error('You must finish choosing your Destination Tickets first.');
  }

  // UK one-shot Technologies: Right of Way must be used right away; Thermocompressor's 2nd action is a claim
  const holdsRightOfWay = activePlayer.technologies.includes('right_of_way');
  if ((activePlayer.ukSecondClaimPending || holdsRightOfWay) && action.type !== 'claimRoute' && action.type !== 'endTurn') {
    throw new Error(
      activePlayer.ukSecondClaimPending
        ? 'Thermocompressor: claim a second route, or end your turn.'
        : 'Right of Way: claim a route another player already owns, or end your turn.',
    );
  }

  // End the turn early where the rules allow it
  if (action.type === 'endTurn') {
    const waterTendersStop =
      activePlayer.technologies.includes('water_tenders') &&
      state.drawsTakenThisTurn === 2 &&
      !state.faceUpDrawnThisTurn;
    if (!waterTendersStop && !activePlayer.ukSecondClaimPending && !holdsRightOfWay) {
      throw new Error('You cannot end your turn yet.');
    }
    return finishPlayerTurn({
      ...state,
      log: [...state.log.slice(-60), `${activePlayer.name} ended their turn.`],
    });
  }

  // 7. United Kingdom: Buy Technology Card (at the beginning of turn before regular action)
  if (action.type === 'buyTechnology') {
    if (!variant.ukTechnologyRules) {
      throw new Error('Technology cards are only used on the United Kingdom map.');
    }
    if (state.drawsTakenThisTurn > 0 || activePlayer.ukBoughtTechThisTurn) {
      throw new Error('You can only buy 1 Technology card at the beginning of your turn.');
    }
    if (activePlayer.technologies.includes(action.techId)) {
      throw new Error('You already own that Technology card.');
    }
    const techDef = UK_TECHNOLOGIES.find((t) => t.id === action.techId);
    if (!techDef) throw new Error('Unknown Technology card.');
    if (techDef.isAdvanced && !variant.ukAdvancedTechnologies) {
      throw new Error(`${techDef.name} is an Advanced Technology (not used in this game).`);
    }
    const ownedCopies = state.players.filter((p) => p.technologies.includes(techDef.id)).length;
    if (ownedCopies >= techDef.copies) throw new Error(`No ${techDef.name} cards are left.`);
    if (techDef.beforeReshuffleOnly && state.trainDeckReshuffled) {
      throw new Error(`${techDef.name} can't be bought after the Train cards have been reshuffled.`);
    }

    // Verify payment: each locomotive required can be paid with 1 'locomotive' OR 4 cards (3 with Booster)
    const subRate = activePlayer.technologies.includes('booster') ? 3 : 4;
    const locosPaid = action.cardsUsed.locomotive ?? 0;
    let otherCardsPaid = 0;
    for (const c of map.deckColors) {
      otherCardsPaid += action.cardsUsed[c] ?? 0;
    }
    const effectiveLocos = locosPaid + Math.floor(otherCardsPaid / subRate);
    if (effectiveLocos < techDef.costLocomotives) {
      throw new Error(
        `${techDef.name} costs ${techDef.costLocomotives} Locomotive(s) (or ${subRate} cards per Locomotive).`,
      );
    }

    const deductRes = deductTrainCards(state, state.currentPlayerIndex, action.cardsUsed);
    const pUpd: PlayerState = {
      ...deductRes.players[state.currentPlayerIndex]!,
      technologies: [...activePlayer.technologies, techDef.id],
      ukBoughtTechThisTurn: true,
      ukExtraRouteClaimAvailable:
        techDef.id === 'thermocompressor' ? true : activePlayer.ukExtraRouteClaimAvailable,
    };
    const players = deductRes.players.map((p, i) =>
      i === state.currentPlayerIndex ? pUpd : p,
    );

    return {
      ...state,
      players,
      trainDiscard: [...state.trainDiscard, ...deductRes.discarded],
      log: [
        ...state.log.slice(-60),
        `${activePlayer.name} bought Technology: ${techDef.name}!`,
      ],
    };
  }

  // 8. Place Warehouse Card
  if (action.type === 'placeWarehouseCard') {
    if (!state.warehousesAndDepots) {
      throw new Error('Warehouses & Depots is not enabled.');
    }
    if (state.drawsTakenThisTurn > 0 || state.warehouseCardPlacedThisTurn) {
      throw new Error('Warehouse card already placed this turn.');
    }
    const targetIdx = state.players.findIndex((p) => p.id === action.targetPlayerId);
    if (targetIdx < 0) throw new Error('Invalid Warehouse target player.');

    const drawRes = drawCardsFromDeck(state.trainDeck, state.trainDiscard, 1, state.rngState);
    if (drawRes.drawn.length === 0) {
      return { ...state, warehouseCardPlacedThisTurn: true };
    }
    const secretCard = drawRes.drawn[0]!;
    const targetPlayer = state.players[targetIdx]!;
    const players = state.players.map((p, i) =>
      i === targetIdx ? { ...p, warehouseCards: [...p.warehouseCards, secretCard] } : p,
    );

    const placed = emptyWarehousesIfDeckExhausted({
      ...state,
      players,
      trainDeck: drawRes.deck,
      trainDiscard: drawRes.discard,
      rngState: drawRes.rngState,
      warehouseCardPlacedThisTurn: true,
      log: [
        ...state.log.slice(-60),
        `${activePlayer.name} placed a card into ${targetPlayer.name}'s Warehouse.`,
      ],
    });
    // That was the last card: nothing is left to draw, so the turn is over
    if (placed.trainDeck.length + placed.trainDiscard.length === 0 && placed.faceUpCards.length === 0) {
      return finishPlayerTurn(placed);
    }
    return placed;
  }

  // 9. Draw Face-Up Train Card
  if (action.type === 'drawFaceUpCard') {
    if (
      state.warehousesAndDepots &&
      state.drawsTakenThisTurn === 0 &&
      !state.warehouseCardPlacedThisTurn &&
      state.trainDeck.length + state.trainDiscard.length > 0
    ) {
      throw new Error('Place 1 card from the deck into a Warehouse first.');
    }
    const idx = action.slotIndex;
    if (idx < 0 || idx >= state.faceUpCards.length) {
      throw new Error('Invalid face-up card slot.');
    }
    const chosen = state.faceUpCards[idx]!;
    if (chosen === 'locomotive' && map.faceUpLocoCostsTwoDraws && state.drawsTakenThisTurn > 0) {
      throw new Error('You cannot take a face-up Locomotive as your second card.');
    }
    if (state.drawsTakenThisTurn >= 2) {
      throw new Error('Water Tenders: a 3rd card must be drawn blind from the deck.');
    }

    let players = state.players.slice();
    const teams = state.teams.slice();

    // Team Asia: 1 card goes to private hand, 1 goes to shared Team Cardholder (a face-up Locomotive must go to Team Cardholder)
    const putOnTeamRack =
      variant.teamAsiaRules &&
      activePlayer.teamId !== undefined &&
      ((chosen === 'locomotive' && map.faceUpLocoCostsTwoDraws) ||
        (state.drawsTakenThisTurn === 0 ? Boolean(action.toTeamRack) : !state.teamFirstDrawToRack));

    if (putOnTeamRack && activePlayer.teamId !== undefined) {
      const tIdx = teams.findIndex((t) => t.id === activePlayer.teamId);
      if (tIdx >= 0) {
        teams[tIdx] = {
          ...teams[tIdx]!,
          sharedHand: {
            ...teams[tIdx]!.sharedHand,
            [chosen]: (teams[tIdx]!.sharedHand[chosen] ?? 0) + 1,
          },
        };
      }
    } else {
      const newHand = { ...activePlayer.hand, [chosen]: (activePlayer.hand[chosen] ?? 0) + 1 };
      players = state.players.map((p, i) =>
        i === state.currentPlayerIndex ? { ...p, hand: newHand } : p,
      );
    }

    const drawCost = chosen === 'locomotive' && map.faceUpLocoCostsTwoDraws ? 2 : 1;
    const totalDraws = state.drawsTakenThisTurn + drawCost;
    const log = [
      ...state.log.slice(-60),
      `${activePlayer.name} drew a face-up ${chosen} card.`,
    ];

    let refillState: GameState;
    if (variant.railsAndSailsRules) {
      // Rails & Sails: the taken card's harbor symbol goes with it; refill from the deck of the player's choice
      const tookHarbor = Boolean(state.faceUpHarbor?.[idx]);
      players = players.map((p, i) => (i === state.currentPlayerIndex ? addHarborCards(p, [chosen], [tookHarbor]) : p));
      refillState = refillRailsAndSailsDisplay(
        {
          ...state,
          players,
          faceUpCards: state.faceUpCards.filter((_, i) => i !== idx),
          faceUpHarbor: (state.faceUpHarbor ?? []).filter((_, i) => i !== idx),
          log,
        },
        action.refillFrom ?? 'train',
      );
    } else {
      const refilled = refillAndCheckFaceUp(
        state.faceUpCards.filter((_, i) => i !== idx),
        state.trainDeck,
        state.trainDiscard,
        map.wipeOnThreeLocomotives,
        state.rngState,
        5,
      );
      refillState = {
        ...state,
        players,
        faceUpCards: refilled.faceUp,
        trainDeck: refilled.deck,
        trainDiscard: refilled.discard,
        rngState: refilled.rngState,
        log,
      };
      // Iberia: Festival cards may turn up before each replacement Train card
      if (variant.iberiaFestivalRules) {
        const drawnFromDeck = Math.max(0, state.trainDeck.length - refilled.deck.length);
        refillState = revealIberiaCardsBeforeDraws(refillState, drawnFromDeck, state.trainDeck.length);
      }
    }

    const updated: GameState = {
      ...refillState,
      teams,
      drawsTakenThisTurn: totalDraws,
      teamFirstDrawToRack: state.drawsTakenThisTurn === 0 ? Boolean(putOnTeamRack) : state.teamFirstDrawToRack,
      faceUpDrawnThisTurn: true,
    };

    return afterCardDrawTurnCheck(emptyWarehousesIfDeckExhausted(updated), totalDraws);
  }

  // 10. Draw Blind Train Card from Deck
  if (action.type === 'drawDeckCard') {
    if (
      state.warehousesAndDepots &&
      state.drawsTakenThisTurn === 0 &&
      !state.warehouseCardPlacedThisTurn &&
      state.trainDeck.length + state.trainDiscard.length > 0
    ) {
      throw new Error('Place 1 card from the deck into a Warehouse first.');
    }

    // UK Water Tenders: draw 3 blind cards instead of 2 (only if every card this turn is blind)
    const maxDraws =
      activePlayer.technologies.includes('water_tenders') && !state.faceUpDrawnThisTurn ? 3 : 2;

    // Iberia: Festival cards (and the Ticket Draft card) may turn up before the Train card
    const base = variant.iberiaFestivalRules
      ? revealIberiaCardsBeforeDraws(state, 1, state.trainDeck.length)
      : state;
    const drawRes = drawCardsFromDeck(base.trainDeck, base.trainDiscard, 1, base.rngState);
    if (drawRes.drawn.length === 0) {
      throw new Error('No cards left in the Train Car deck or discard pile.');
    }
    const card = drawRes.drawn[0]!;
    let players = state.players.slice();
    const teams = state.teams.slice();
    let harborPool = base.harborTrainPool;
    let drawRng = drawRes.rngState;
    let harborFlags: boolean[] = [false];
    if (variant.railsAndSailsRules) {
      const samp = sampleHarborFlags(drawRes.drawn, drawRes.deck, drawRes.discard, harborPool ?? emptyShipCount(), drawRng);
      harborPool = samp.pool;
      drawRng = samp.rngState;
      harborFlags = samp.flags;
    }

    const putOnTeamRack =
      variant.teamAsiaRules &&
      activePlayer.teamId !== undefined &&
      (state.drawsTakenThisTurn === 0 ? Boolean(action.toTeamRack) : !state.teamFirstDrawToRack);

    if (putOnTeamRack && activePlayer.teamId !== undefined) {
      const tIdx = teams.findIndex((t) => t.id === activePlayer.teamId);
      if (tIdx >= 0) {
        teams[tIdx] = {
          ...teams[tIdx]!,
          sharedHand: {
            ...teams[tIdx]!.sharedHand,
            [card]: (teams[tIdx]!.sharedHand[card] ?? 0) + 1,
          },
        };
      }
    } else {
      const newHand = { ...activePlayer.hand, [card]: (activePlayer.hand[card] ?? 0) + 1 };
      players = state.players.map((p, i) =>
        i === state.currentPlayerIndex
          ? variant.railsAndSailsRules
            ? addHarborCards({ ...p, hand: newHand }, [card], harborFlags)
            : { ...p, hand: newHand }
          : p,
      );
    }

    const totalDraws = state.drawsTakenThisTurn + 1;
    const log = [...base.log.slice(-60), `${activePlayer.name} drew a card from the Train deck.`];

    const updated: GameState = {
      ...base,
      players,
      teams,
      trainDeck: drawRes.deck,
      trainDiscard: drawRes.discard,
      rngState: drawRng,
      harborTrainPool: harborPool,
      drawsTakenThisTurn: totalDraws,
      teamFirstDrawToRack: state.drawsTakenThisTurn === 0 ? Boolean(putOnTeamRack) : state.teamFirstDrawToRack,
      log,
    };

    return afterCardDrawTurnCheck(emptyWarehousesIfDeckExhausted(updated), totalDraws, maxDraws);
  }

  // 11. Rails & Sails: Draw Face-Up Ship Card
  if (action.type === 'drawFaceUpShipCard') {
    if (!variant.railsAndSailsRules) {
      throw new Error('Ship cards are only used in Rails & Sails.');
    }
    const idx = action.slotIndex;
    if (idx < 0 || idx >= state.faceUpShipCards.length) {
      throw new Error('Invalid face-up Ship card slot.');
    }
    const chosen = state.faceUpShipCards[idx]!;
    const [col, val] = chosen.split(':') as [TrainColor, string];
    const curSh = activePlayer.shipHand[col];
    const nextShipHand = {
      ...activePlayer.shipHand,
      [col]: {
        single: curSh.single + (val === '1' ? 1 : 0),
        double: curSh.double + (val === '2' ? 1 : 0),
      },
    };
    const players = state.players.map((p, i) =>
      i === state.currentPlayerIndex ? { ...p, shipHand: nextShipHand } : p,
    );

    const totalDraws = state.drawsTakenThisTurn + 1;
    const refilled = refillRailsAndSailsDisplay(
      { ...state, players, faceUpShipCards: state.faceUpShipCards.filter((_, i) => i !== idx) },
      action.refillFrom ?? 'ship',
    );

    const updated: GameState = {
      ...refilled,
      drawsTakenThisTurn: totalDraws,
      log: [
        ...refilled.log.slice(-60),
        `${activePlayer.name} drew a face-up ${val === '2' ? 'Double-' : ''}Ship ${col} card.`,
      ],
    };

    return afterCardDrawTurnCheck(updated, totalDraws);
  }

  // 12. Rails & Sails: Draw Blind Ship Card from Ship Deck
  if (action.type === 'drawShipDeckCard') {
    if (!variant.railsAndSailsRules) {
      throw new Error('Ship cards are only used in Rails & Sails.');
    }
    const drawRes = drawCardsFromDeck(state.shipDeck, state.shipDiscard, 1, state.rngState);
    if (drawRes.drawn.length === 0) {
      throw new Error('No cards left in the Ship deck or discard pile.');
    }
    const chosen = drawRes.drawn[0]!;
    const [col, val] = chosen.split(':') as [TrainColor, string];
    const curSh = activePlayer.shipHand[col];
    const nextShipHand = {
      ...activePlayer.shipHand,
      [col]: {
        single: curSh.single + (val === '1' ? 1 : 0),
        double: curSh.double + (val === '2' ? 1 : 0),
      },
    };
    const players = state.players.map((p, i) =>
      i === state.currentPlayerIndex ? { ...p, shipHand: nextShipHand } : p,
    );
    const totalDraws = state.drawsTakenThisTurn + 1;

    const updated: GameState = {
      ...state,
      players,
      shipDeck: drawRes.deck,
      shipDiscard: drawRes.discard,
      rngState: drawRes.rngState,
      drawsTakenThisTurn: totalDraws,
      log: [...state.log.slice(-60), `${activePlayer.name} drew a card from the Ship deck.`],
    };

    return afterCardDrawTurnCheck(updated, totalDraws);
  }

  // 13. Heart of Africa: Draw Terrain Card (face-up or blind)
  if (action.type === 'drawTerrainCard') {
    if (!variant.africaTerrainRules) {
      throw new Error('Terrain cards are only used in The Heart of Africa.');
    }
    let chosen: TerrainType;
    let terrainDeck = state.terrainDeck.slice();
    let terrainDiscard = state.terrainDiscard.slice();
    let faceUpTerrainCards = state.faceUpTerrainCards.slice();
    let rngState = state.rngState;

    if (action.slotIndex !== undefined) {
      if (action.slotIndex < 0 || action.slotIndex >= faceUpTerrainCards.length) {
        throw new Error('Invalid face-up Terrain card slot.');
      }
      chosen = faceUpTerrainCards[action.slotIndex]!;
      faceUpTerrainCards.splice(action.slotIndex, 1);
      const rep = drawCardsFromDeck(terrainDeck, terrainDiscard, 1, rngState);
      faceUpTerrainCards.push(...rep.drawn);
      terrainDeck = rep.deck;
      terrainDiscard = rep.discard;
      rngState = rep.rngState;
    } else {
      const rep = drawCardsFromDeck(terrainDeck, terrainDiscard, 1, rngState);
      if (rep.drawn.length === 0) {
        throw new Error('No Terrain cards left to draw.');
      }
      chosen = rep.drawn[0]!;
      terrainDeck = rep.deck;
      terrainDiscard = rep.discard;
      rngState = rep.rngState;
    }

    const nextTerrain = {
      ...activePlayer.terrainCards,
      [chosen]: (activePlayer.terrainCards[chosen] ?? 0) + 1,
    };
    const players = state.players.map((p, i) =>
      i === state.currentPlayerIndex ? { ...p, terrainCards: nextTerrain } : p,
    );
    const totalDraws = state.drawsTakenThisTurn + 1;

    const updated: GameState = {
      ...state,
      players,
      terrainDeck,
      terrainDiscard,
      faceUpTerrainCards,
      rngState,
      drawsTakenThisTurn: totalDraws,
      log: [...state.log.slice(-60), `${activePlayer.name} drew a ${chosen} Terrain card.`],
    };

    return afterCardDrawTurnCheck(updated, totalDraws);
  }

  // Cannot take another action mid-draw
  if (state.drawsTakenThisTurn > 0 || state.warehouseCardPlacedThisTurn) {
    throw new Error('You already started drawing cards this turn.');
  }

  // 14. Italy: Draw 1 Ferry Card (4th turn action; max 2 Ferry cards in hand)
  if (action.type === 'drawFerryCard') {
    if (!variant.italyRegionRules) {
      throw new Error('Ferry Cards are only used on the Italy map.');
    }
    if (activePlayer.ferryCards >= 2) {
      throw new Error('You cannot hold more than 2 Ferry Cards in your hand.');
    }
    if (state.italyFerryDeckCount <= 0) {
      throw new Error('No Ferry Cards remaining in the stack.');
    }
    const players = state.players.map((p, i) =>
      i === state.currentPlayerIndex ? { ...p, ferryCards: p.ferryCards + 1 } : p,
    );
    return finishPlayerTurn({
      ...state,
      players,
      italyFerryDeckCount: state.italyFerryDeckCount - 1,
      log: [...state.log.slice(-60), `${activePlayer.name} drew 1 Ferry Card.`],
    });
  }

  // 15. Draw Destination Tickets
  if (action.type === 'drawTickets') {
    if (variant.iberiaFestivalRules && state.iberiaDraftsCompleted < 2) {
      throw new Error('Destination Tickets can only be drawn after the second Ticket Draft.');
    }
    if (drawableTicketCount(state) === 0) {
      throw new Error('No Destination Tickets left in the deck.');
    }

    let drawn: TicketDef[] = [];
    let remainingDeck = state.ticketDeck.slice();
    let remainingLongDeck = state.longTicketDeck.slice();

    if (variant.germanyPassengerRules) {
      const shortCount = action.shortCount ?? 2;
      if (!Number.isInteger(shortCount) || shortCount < 0 || shortCount > variant.midGameTicketsDraw) {
        throw new Error(`Choose between 0 and ${variant.midGameTicketsDraw} Short tickets.`);
      }
      const wantShort = Math.min(
        shortCount,
        remainingDeck.length,
        variant.midGameTicketsDraw,
      );
      const wantLong = Math.min(
        variant.midGameTicketsDraw - wantShort,
        remainingLongDeck.length,
      );
      drawn = [
        ...remainingDeck.splice(0, wantShort),
        ...remainingLongDeck.splice(0, wantLong),
      ];
      if (drawn.length < variant.midGameTicketsDraw && remainingDeck.length > 0) {
        drawn.push(...remainingDeck.splice(0, variant.midGameTicketsDraw - drawn.length));
      }
    } else {
      const drawCount = Math.min(variant.midGameTicketsDraw, remainingDeck.length);
      drawn = remainingDeck.splice(0, drawCount);
    }

    const updatedPlayer: PlayerState = {
      ...activePlayer,
      pendingTickets: {
        tickets: drawn,
        minKeep: Math.min(variant.midGameTicketsKeepMin, drawn.length),
        isInitial: false,
      },
    };
    const players = state.players.map((p, i) =>
      i === state.currentPlayerIndex ? updatedPlayer : p,
    );

    return {
      ...state,
      players,
      ticketDeck: remainingDeck,
      longTicketDeck: remainingLongDeck,
      log: [
        ...state.log.slice(-60),
        `${activePlayer.name} drew ${drawn.length} Destination Ticket(s).`,
      ],
    };
  }

  // 16. Team Asia: Share up to 2 private Destination Tickets with teammate
  if (action.type === 'shareTeamTickets') {
    if (!variant.teamAsiaRules || activePlayer.teamId === undefined) {
      throw new Error('Sharing tickets is only used in Team Asia.');
    }
    if (action.ticketIds.length === 0 || action.ticketIds.length > 2) {
      throw new Error('You may share 1 or 2 Destination Tickets.');
    }
    const shareSet = new Set(action.ticketIds);
    const toShare = activePlayer.tickets.filter((t) => shareSet.has(t.id));
    if (toShare.length !== action.ticketIds.length) {
      throw new Error('Ticket not found in your hand.');
    }
    const remainingPrivate = activePlayer.tickets.filter((t) => !shareSet.has(t.id));
    const players = state.players.map((p, i) =>
      i === state.currentPlayerIndex ? { ...p, tickets: remainingPrivate } : p,
    );
    const teams = state.teams.map((t) =>
      t.id === activePlayer.teamId
        ? { ...t, sharedTickets: [...t.sharedTickets, ...toShare] }
        : t,
    );
    return finishPlayerTurn({
      ...state,
      players,
      teams,
      log: [
        ...state.log.slice(-60),
        `${activePlayer.name} shared ${toShare.length} Destination Ticket(s) with their team.`,
      ],
    });
  }

  // 17. Rails & Sails: Build a Harbor (2 Train cards + 2 Single-Ship cards of same color; wilds allowed)
  if (action.type === 'buildHarbor') {
    if (!variant.railsAndSailsRules) {
      throw new Error('Harbors are only used in Rails & Sails.');
    }
    if (activePlayer.harborsRemaining <= 0) {
      throw new Error('You have already built all 3 of your Harbors.');
    }
    const city = map.cities.find((c) => c.id === action.cityId);
    if (!city || !city.isPort) {
      throw new Error('Harbors can only be built in port cities.');
    }
    if (state.cityHarbors[action.cityId]) {
      throw new Error('That port city already has a Harbor.');
    }
    const ownRoutes = getPlayerOwnedRoutes(map, state, activePlayer.id, false);
    if (!ownRoutes.some((r) => r.from === action.cityId || r.to === action.cityId)) {
      throw new Error('You must have at least one claimed route into a port city to build a Harbor there.');
    }

    const col = action.color;
    if (!map.deckColors.includes(col)) throw new Error('Invalid Harbor color.');
    // Only Train cards with the harbor symbol count (4 per color)
    const haveTrain = Math.min(activePlayer.hand[col] ?? 0, activePlayer.harborTrainCards?.[col] ?? 0);
    const haveShip = activePlayer.shipHand[col]?.single ?? 0;
    // Wilds the player chose to spend replace the Train cards first, then the Ship cards
    const chosenWilds = action.wildsUsed;
    const useTrain =
      chosenWilds !== undefined ? 2 - Math.min(2, chosenWilds) : Math.min(2, haveTrain);
    const useShip =
      chosenWilds !== undefined ? 2 - Math.max(0, Math.min(2, chosenWilds - 2)) : Math.min(2, haveShip);
    if (useTrain > haveTrain || useShip > haveShip) {
      throw new Error('Need 2 Train cards and 2 Single-Ship cards of the same color (or Wilds) to build a Harbor.');
    }
    const wildsNeeded = 2 - useTrain + (2 - useShip);
    if ((activePlayer.hand.locomotive ?? 0) < wildsNeeded) {
      throw new Error('Need 2 Train cards and 2 Single-Ship cards of the same color (or Wilds) to build a Harbor.');
    }

    const nextHand = {
      ...activePlayer.hand,
      [col]: haveTrain - useTrain,
      locomotive: activePlayer.hand.locomotive - wildsNeeded,
    };
    const nextShipHand = {
      ...activePlayer.shipHand,
      [col]: {
        ...activePlayer.shipHand[col],
        single: haveShip - useShip,
      },
    };
    const trainDiscard = [...state.trainDiscard];
    for (let i = 0; i < useTrain; i++) trainDiscard.push(col);
    for (let i = 0; i < wildsNeeded; i++) trainDiscard.push('locomotive');
    const shipDiscard = [...state.shipDiscard];
    for (let i = 0; i < useShip; i++) shipDiscard.push(`${col}:1`);

    const spent = spendHarborAware(
      activePlayer,
      state.harborTrainPool ?? emptyShipCount(),
      col,
      useTrain,
      activePlayer.hand[col] ?? 0,
      true,
    );
    const players = state.players.map((p, i) =>
      i === state.currentPlayerIndex
        ? {
            ...p,
            hand: nextHand,
            shipHand: nextShipHand,
            harborTrainCards: spent.player.harborTrainCards,
            harborsRemaining: p.harborsRemaining - 1,
            harborsBuilt: [...p.harborsBuilt, action.cityId],
          }
        : p,
    );

    return finishPlayerTurn({
      ...state,
      players,
      harborTrainPool: spent.pool,
      trainDiscard,
      shipDiscard,
      cityHarbors: { ...state.cityHarbors, [action.cityId]: activePlayer.id },
      log: [...state.log.slice(-60), `${activePlayer.name} built a Harbor in ${city.name}!`],
    });
  }

  // 18. Rails & Sails: Exchange Pieces (-1 point per piece exchanged)
  if (action.type === 'exchangePieces') {
    if (!variant.railsAndSailsRules) {
      throw new Error('Piece exchanges are only used in Rails & Sails.');
    }
    const count = action.count;
    if (!Number.isInteger(count) || count <= 0) throw new Error('Must exchange at least 1 piece.');
    let nextTrains = activePlayer.trainsRemaining;
    let nextShips = activePlayer.shipsRemaining;
    // Pieces can only come from the box: each player's set has a fixed number of trains and ships
    const onBoard = (kind: 'train' | 'ship') =>
      getPlayerOwnedRoutes(map, state, activePlayer.id, false)
        .filter((r) => (r.routeType === 'ship') === (kind === 'ship'))
        .reduce((s, r) => s + r.length, 0);
    const trainsInBox = (map.maxTrainsInBox ?? Infinity) - nextTrains - onBoard('train');
    const shipsInBox = (map.maxShipsInBox ?? Infinity) - nextShips - onBoard('ship');
    if (action.direction === 'trains-to-ships' && shipsInBox < count) {
      throw new Error(`Only ${Math.max(0, shipsInBox)} Ship(s) left in the box.`);
    }
    if (action.direction === 'ships-to-trains' && trainsInBox < count) {
      throw new Error(`Only ${Math.max(0, trainsInBox)} Train(s) left in the box.`);
    }
    if (action.direction === 'trains-to-ships') {
      if (nextTrains < count) throw new Error('Not enough Trains in supply to exchange.');
      nextTrains -= count;
      nextShips += count;
    } else {
      if (nextShips < count) throw new Error('Not enough Ships in supply to exchange.');
      nextShips -= count;
      nextTrains += count;
    }
    const players = state.players.map((p, i) =>
      i === state.currentPlayerIndex
        ? {
            ...p,
            trainsRemaining: nextTrains,
            shipsRemaining: nextShips,
            score: p.score - count,
          }
        : p,
    );
    return finishPlayerTurn({
      ...state,
      players,
      log: [
        ...state.log.slice(-60),
        `${activePlayer.name} exchanged ${count} piece(s) (−${count} pts).`,
      ],
    });
  }

  // 19. Claim Route
  if (action.type === 'claimRoute') {
    const route = map.routes.find((r) => r.id === action.routeId);
    if (!route) throw new Error('Unknown route.');
    const avail = isRouteAvailableForPlayer(state, activePlayer.id, route);
    if (!avail.ok) throw new Error(avail.reason ?? 'Route not available.');
    if (holdsRightOfWay && !state.claimedRoutes[route.id]) {
      throw new Error('Right of Way: claim a route that another player already owns.');
    }

    let cardsUsed: Partial<Record<CardColor, number>> = {};
    let playedColor: CardColor;
    if (route.routeType === 'ship') {
      const matchingOption = getClaimPaymentOptions(state, activePlayer.id, route.id).find(
        (opt) =>
          Boolean(action.shipCardsUsed && opt.shipCardsUsed) &&
          opt.shipCardsUsed!.color === action.shipCardsUsed!.color &&
          opt.shipCardsUsed!.single === action.shipCardsUsed!.single &&
          opt.shipCardsUsed!.double === action.shipCardsUsed!.double &&
          (opt.shipCardsUsed!.wilds ?? 0) === (action.shipCardsUsed!.wilds ?? 0),
      );
      if (!matchingOption) throw new Error('Invalid card combination for claiming this route.');
      cardsUsed = matchingOption.cardsUsed;
      playedColor = matchingOption.baseColor;
    } else {
      // Any legal payment is accepted, so players choose their own substitute cards
      const effHand = effectiveTrainHand(state, activePlayer);
      for (const c of ALL_CARD_COLORS) {
        const n = action.cardsUsed[c] ?? 0;
        if (n > (effHand[c] ?? 0)) throw new Error(`Not enough ${c} cards in hand.`);
        if (n > 0) cardsUsed[c] = n;
      }
      const ferryCardsUsed = action.ferryCardsUsed ?? 0;
      if (ferryCardsUsed > activePlayer.ferryCards) throw new Error('Not enough Ferry cards in hand.');
      const color = getClaimPaymentColor(
        map,
        route,
        cardsUsed,
        paymentContextFor(state, activePlayer, route, ferryCardsUsed),
      );
      if (!color) throw new Error('Invalid card combination for claiming this route.');
      playedColor = color;
    }
    const { type: _type, playerId: _playerId, routeId: _routeId, cardsUsed: _cardsUsed, ...claimOptions } = action;

    // Tunnel check (3 cards standard, or 4..6 in Team Asia Himalayas!)
    if (route.isTunnel) {
      const revealCount = route.tunnelDrawCount ?? 3;
      const revealRes = drawCardsFromDeck(
        state.trainDeck,
        state.trainDiscard,
        revealCount,
        state.rngState,
      );
      const revealed = revealRes.drawn;

      let extraCount = 0;
      for (const rc of revealed) {
        if (playedColor === 'locomotive') {
          if (rc === 'locomotive') extraCount++;
        } else {
          if (rc === playedColor || rc === 'locomotive') extraCount++;
        }
      }

      const nextBaseState: GameState = {
        ...state,
        trainDeck: revealRes.deck,
        trainDiscard: revealRes.discard,
        rngState: revealRes.rngState,
      };

      if (extraCount === 0) {
        return executeRouteClaim(
          nextBaseState,
          state.currentPlayerIndex,
          route,
          cardsUsed,
          revealed,
          claimOptions,
        );
      }

      const effHand = effectiveTrainHand(state, activePlayer);
      const initColorUsed = playedColor === 'locomotive' ? 0 : (cardsUsed[playedColor] ?? 0);
      const initLocoUsed = cardsUsed.locomotive ?? 0;
      const remColor =
        playedColor === 'locomotive' ? 0 : (effHand[playedColor] ?? 0) - initColorUsed;
      const remLoco = (effHand.locomotive ?? 0) - initLocoUsed;
      const maxExtraPayable = playedColor === 'locomotive' ? remLoco : remColor + remLoco;

      if (maxExtraPayable < extraCount) {
        const fromCity = map.cities.find((c) => c.id === route.from)?.name ?? route.from;
        const toCity = map.cities.find((c) => c.id === route.to)?.name ?? route.to;
        const log = [
          ...state.log.slice(-60),
          `${activePlayer.name} attempted tunnel ${fromCity} – ${toCity}: revealed [${revealed.join(', ')}] (+${extraCount} required, insufficient cards in hand — turn ends).`,
        ];
        return finishPlayerTurn({
          ...nextBaseState,
          trainDiscard: [...nextBaseState.trainDiscard, ...revealed],
          log,
        });
      }

      const fullInit: Record<CardColor, number> = emptyHand();
      for (const c of ALL_CARD_COLORS) fullInit[c] = cardsUsed[c] ?? 0;

      return {
        ...nextBaseState,
        phase: 'tunnel-resolve',
        pendingTunnel: {
          playerId: activePlayer.id,
          routeId: route.id,
          playedColor,
          initialCards: fullInit,
          revealedCards: revealed,
          extraCountRequired: extraCount,
          claimOptions,
        },
        log: [
          ...state.log.slice(-60),
          `${activePlayer.name} attempting tunnel ${route.from} – ${route.to}: revealed [${revealed.join(', ')}] (+${extraCount} extra card${extraCount > 1 ? 's' : ''} required).`,
        ],
      };
    }

    return executeRouteClaim(state, state.currentPlayerIndex, route, cardsUsed, [], claimOptions);
  }

  // 20. Build Station (Europe)
  if (action.type === 'buildStation') {
    if (map.stationsPerPlayer <= 0) {
      throw new Error('Stations are not used on this map.');
    }
    if (activePlayer.stationsRemaining <= 0) {
      throw new Error('You have already built all 3 of your Stations.');
    }
    if (!map.cities.some((c) => c.id === action.cityId)) {
      throw new Error('Invalid city.');
    }
    if (state.cityStations[action.cityId] || state.cityDepots[action.cityId]) {
      throw new Error('That city already has a Station or Depot.');
    }

    const stationOptions = getStationPaymentOptions(state, activePlayer.id);
    const validOpt = stationOptions.find((opt) =>
      ALL_CARD_COLORS.every((c) => (opt.cardsUsed[c] ?? 0) === (action.cardsUsed[c] ?? 0)),
    );
    if (!validOpt) {
      throw new Error('Invalid card payment for building a Station.');
    }

    const newHand = { ...activePlayer.hand };
    const discarded: CardColor[] = [];
    for (const c of ALL_CARD_COLORS) {
      const n = validOpt.cardsUsed[c] ?? 0;
      if (n > 0) {
        newHand[c] -= n;
        for (let i = 0; i < n; i++) discarded.push(c);
      }
    }

    const updatedPlayer: PlayerState = {
      ...activePlayer,
      hand: newHand,
      stationsRemaining: activePlayer.stationsRemaining - 1,
      stationsBuilt: [...activePlayer.stationsBuilt, action.cityId],
    };
    const players = state.players.map((p, i) =>
      i === state.currentPlayerIndex ? updatedPlayer : p,
    );
    const cityName = map.cities.find((c) => c.id === action.cityId)?.name ?? action.cityId;

    return finishPlayerTurn({
      ...state,
      players,
      cityStations: { ...state.cityStations, [action.cityId]: activePlayer.id },
      trainDiscard: [...state.trainDiscard, ...discarded],
      log: [...state.log.slice(-60), `${activePlayer.name} built a Station in ${cityName}.`],
    });
  }

  throw new Error('Unknown action.');
}

/** How many tracks of a double/triple route may be claimed at this player count. */
function maxOpenTracks(state: GameState, map: MapRulesConfig, trackCount: number): number {
  if (trackCount === 3) {
    // Triple routes: Northern Lights 2p -> 1, 3p -> 2, 4-5p -> 3; Team Asia 4p -> 2
    if (state.mapId === 'team-asia' && state.players.length === 4) return 2;
    if (state.mapId === 'northern-lights' && state.players.length === 3) return 2;
    return state.players.length < (map.tripleRouteMinPlayers ?? map.doubleRouteMinPlayers) ? 1 : 3;
  }
  return state.players.length < map.doubleRouteMinPlayers ? 1 : trackCount;
}

/** Whether an unclaimed track is closed to everyone because enough of its parallel tracks are taken. */
export function isRouteClosedByDoubleRule(state: GameState, route: RouteDef): boolean {
  if (!route.doubleGroup || route.alwaysOpenDouble || state.claimedRoutes[route.id]) return false;
  const map = getMapConfig(state.mapId);
  const siblings = map.routes.filter((r) => r.doubleGroup === route.doubleGroup);
  const claimed = siblings.filter((r) => state.claimedRoutes[r.id]).length;
  return claimed > 0 && claimed >= maxOpenTracks(state, map, siblings.length);
}


/* ------------------------------------------------------------------ */
/* Setup sequencing                                                    */
/* ------------------------------------------------------------------ */

type SetupStep = 'tickets' | 'old-west' | 'tourist' | 'depots';

/** Move to the next setup step that applies to this game (Old West → SF stacks → Depots → play). */
function nextSetupPhase(state: GameState, done: SetupStep): GameState {
  const map = getMapConfig(state.mapId);
  const variant = map.variants.find((v) => v.id === state.variantId) ?? map.variants[0]!;
  const order: SetupStep[] = ['tickets', 'old-west', 'tourist', 'depots'];
  const n = state.players.length;
  for (const step of order.slice(order.indexOf(done) + 1)) {
    if (step === 'old-west' && variant.oldWestRules) {
      return {
        ...state,
        phase: 'setup-old-west-city',
        setupDepotPlayerIndex: n - 1,
        log: [...state.log, 'Old West: Each player chooses their Starting City (counter-clockwise from last player).'],
      };
    }
    if (step === 'tourist' && (state.sfPendingStacks?.length ?? 0) > 0) {
      // 3–4 players: the last player places a stack, then the second to last; 2 players: the 2nd player places both
      return {
        ...state,
        phase: 'setup-tourist-stacks',
        setupDepotPlayerIndex: n === 2 ? 1 : n - 1,
        log: [...state.log, 'Place the two set-aside Tourist token stacks on locations without a stack.'],
      };
    }
    if (step === 'depots' && state.warehousesAndDepots) {
      return {
        ...state,
        phase: 'setup-depots',
        setupDepotPlayerIndex: n - 1,
        log: [...state.log, 'Place initial Train Depots (counter-clockwise starting from last player).'],
      };
    }
  }
  return {
    ...state,
    phase: 'playing',
    setupDepotPlayerIndex: undefined,
    log: [...state.log, `${state.players[0]!.name}'s turn.`],
  };
}

/* ------------------------------------------------------------------ */
/* Rails & Sails: harbor-symbol Train cards and the 6-card display      */
/* ------------------------------------------------------------------ */

const HARBOR_CARDS_PER_COLOR = 4;

/**
 * Decide which freshly drawn Train cards carry the harbor symbol. Cards of one color are otherwise identical,
 * so sampling the symbol at draw time (from the symbol cards still in deck + discard) is equivalent to
 * printing it on shuffled cards.
 */
function sampleHarborFlags(
  drawn: CardColor[],
  deckAfter: CardColor[],
  discardAfter: CardColor[],
  pool: Record<TrainColor, number>,
  rngState: number,
): { flags: boolean[]; pool: Record<TrainColor, number>; rngState: number } {
  const nextPool = { ...pool };
  const flags: boolean[] = [];
  let s = rngState;
  drawn.forEach((card, i) => {
    if (card === 'locomotive') {
      flags.push(false);
      return;
    }
    const stillOut =
      deckAfter.filter((c) => c === card).length +
      discardAfter.filter((c) => c === card).length +
      drawn.slice(i).filter((c) => c === card).length;
    const r = nextRng(s);
    s = r.nextState;
    const isHarbor = stillOut > 0 && r.value < (nextPool[card] ?? 0) / stillOut;
    if (isHarbor) nextPool[card] -= 1;
    flags.push(isHarbor);
  });
  return { flags, pool: nextPool, rngState: s };
}

/** Rails & Sails: a player's hand gains harbor-symbol cards. */
function addHarborCards(player: PlayerState, cards: CardColor[], flags: boolean[]): PlayerState {
  const harbor = { ...(player.harborTrainCards ?? emptyShipCount()) };
  cards.forEach((c, i) => {
    if (flags[i] && c !== 'locomotive') harbor[c] += 1;
  });
  return { ...player, harborTrainCards: harbor };
}

function emptyShipCount(): Record<TrainColor, number> {
  return { purple: 0, blue: 0, orange: 0, white: 0, green: 0, yellow: 0, black: 0, red: 0 };
}

/**
 * Spend `n` Train cards of `color` (plain cards first, keeping harbor-symbol cards for Harbors unless
 * `harborFirst`); spent harbor cards return to the deck + discard pool.
 */
function spendHarborAware(
  player: PlayerState,
  pool: Record<TrainColor, number>,
  color: TrainColor,
  n: number,
  heldBefore: number,
  harborFirst = false,
): { player: PlayerState; pool: Record<TrainColor, number> } {
  const harbor = { ...(player.harborTrainCards ?? emptyShipCount()) };
  const plainHeld = heldBefore - harbor[color];
  const spentHarbor = harborFirst ? Math.min(n, harbor[color]) : Math.max(0, n - plainHeld);
  harbor[color] -= spentHarbor;
  return { player: { ...player, harborTrainCards: harbor }, pool: { ...pool, [color]: (pool[color] ?? 0) + spentHarbor } };
}

/**
 * Rails & Sails display: 6 face-up Travel cards from either deck. The taken slot is refilled from the deck
 * of the player's choice; if 3 face-up cards are Wilds, all 6 are discarded and 3 are flipped from each deck.
 */
function refillRailsAndSailsDisplay(state: GameState, refillFrom: 'train' | 'ship'): GameState {
  let st = state;
  const drawTrain = (n: number) => {
    const res = drawCardsFromDeck(st.trainDeck, st.trainDiscard, n, st.rngState);
    const samp = sampleHarborFlags(res.drawn, res.deck, res.discard, st.harborTrainPool ?? emptyShipCount(), res.rngState);
    st = {
      ...st,
      trainDeck: res.deck,
      trainDiscard: res.discard,
      rngState: samp.rngState,
      harborTrainPool: samp.pool,
      faceUpCards: [...st.faceUpCards, ...res.drawn],
      faceUpHarbor: [...(st.faceUpHarbor ?? []), ...samp.flags],
    };
    return res.drawn.length;
  };
  const drawShip = (n: number) => {
    const res = drawCardsFromDeck(st.shipDeck, st.shipDiscard, n, st.rngState);
    st = { ...st, shipDeck: res.deck, shipDiscard: res.discard, rngState: res.rngState, faceUpShipCards: [...st.faceUpShipCards, ...res.drawn] };
    return res.drawn.length;
  };
  // Refill the empty slot from the chosen deck, falling back to the other one if it is empty
  if ((refillFrom === 'train' ? drawTrain(1) : drawShip(1)) === 0) {
    if (refillFrom === 'train') drawShip(1);
    else drawTrain(1);
  }
  for (let safety = 0; safety < 6; safety++) {
    if (st.faceUpCards.filter((c) => c === 'locomotive').length < 3) break;
    const pool = { ...(st.harborTrainPool ?? emptyShipCount()) };
    st.faceUpCards.forEach((c, i) => {
      if (st.faceUpHarbor?.[i] && c !== 'locomotive') pool[c] += 1;
    });
    st = {
      ...st,
      harborTrainPool: pool,
      trainDiscard: [...st.trainDiscard, ...st.faceUpCards],
      shipDiscard: [...st.shipDiscard, ...st.faceUpShipCards],
      faceUpCards: [],
      faceUpHarbor: [],
      faceUpShipCards: [],
      log: [...st.log.slice(-60), 'Three Wild cards face up — all six face-up cards were replaced.'],
    };
    drawTrain(3);
    drawShip(3);
  }
  return st;
}

/* ------------------------------------------------------------------ */
/* Iberia: Festival cards and the Ticket Draft card in the Train deck   */
/* ------------------------------------------------------------------ */

/**
 * Before each Train card comes off the original Train deck, Festival cards (and the Ticket Draft card)
 * shuffled into it may turn up first. Revealed Festival cards go to their city; drawing continues.
 */
function revealIberiaCardsBeforeDraws(state: GameState, trainCardsDrawn: number, deckBefore: number): GameState {
  if (!state.festivalDeck) return state;
  let st = state;
  const festivalLeft = () => Object.values(st.festivalDeck ?? {}).reduce((s, n) => s + n, 0);
  const revealOne = () => {
    const deck = { ...st.festivalDeck! };
    const r = nextRng(st.rngState);
    let pick = Math.floor(r.value * festivalLeft());
    let group = '';
    for (const [g, n] of Object.entries(deck)) {
      if (pick < n) {
        group = g;
        break;
      }
      pick -= n;
    }
    deck[group] = (deck[group] ?? 0) - 1;
    const drawnCount = (st.iberiaDeckDrawn ?? 0) + 1;
    const map = getMapConfig(st.mapId);
    const name = map.cities.find((c) => (c.sharedFestivalGroup ?? c.id) === group)?.name ?? group;
    st = {
      ...st,
      rngState: r.nextState,
      festivalDeck: deck,
      iberiaDeckDrawn: drawnCount,
      cityFestivals: { ...st.cityFestivals, [group]: (st.cityFestivals[group] ?? 0) + 1 },
      log: [...st.log.slice(-60), `A Festival card for ${name} was revealed.`],
    };
    checkDraftCard();
  };
  const checkDraftCard = () => {
    if (st.iberiaDraftCardAt !== undefined && (st.iberiaDeckDrawn ?? 0) >= st.iberiaDraftCardAt) {
      st = {
        ...st,
        iberiaDraftCardAt: undefined,
        iberiaDraftPending: true,
        log: [...st.log.slice(-60), 'The Ticket Draft card was drawn — a second ticket draft follows this turn.'],
      };
    }
  };
  for (let k = 0; k < trainCardsDrawn; k++) {
    const trainLeft = Math.max(0, deckBefore - k);
    // Festival cards that precede the next Train card (all of them once the Train cards run out)
    for (let safety = 0; safety < 60 && festivalLeft() > 0; safety++) {
      const r = nextRng(st.rngState);
      st = { ...st, rngState: r.nextState };
      if (trainLeft > 0 && r.value >= festivalLeft() / (festivalLeft() + trainLeft)) break;
      revealOne();
    }
    if (trainLeft > 0) {
      st = { ...st, iberiaDeckDrawn: (st.iberiaDeckDrawn ?? 0) + 1 };
      checkDraftCard();
    }
  }
  return st;
}

/** Deal an Iberia draft: 6 tickets to each player, picked one at a time and passed. */
function startIberiaDraft(state: GameState, second: boolean): GameState {
  const deck = state.ticketDeck.slice();
  const n = state.players.length;
  const per = Math.min(6, Math.floor(deck.length / n));
  const packets = state.players.map(() => deck.splice(0, per));
  return {
    ...state,
    ticketDeck: deck,
    phase: 'iberia-draft',
    iberiaDraft: { packets, drafted: state.players.map(() => []), picked: state.players.map(() => null), direction: second ? -1 : 1, second },
    iberiaDraftPending: false,
    log: [
      ...state.log.slice(-60),
      second
        ? 'Second Destination Ticket draft: pick 1 ticket and pass the rest to the right.'
        : 'Destination Ticket draft: pick 1 ticket and pass the rest to the left.',
    ],
  };
}
