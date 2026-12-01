import type {
  Action,
  CardColor,
  CreateGameOptions,
  GameState,
  MapRulesConfig,
  PlayerState,
  RouteDef,
  TicketDef,
  TrainColor,
} from './types';
import { getMapConfig } from './maps';
import { shuffleWithRng } from './rng';
import { computeFinalScores } from './graph';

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

export function handTotal(hand: Record<CardColor, number>): number {
  let sum = 0;
  for (const c of ALL_CARD_COLORS) sum += hand[c] ?? 0;
  return sum;
}

/** Draw `count` cards from `trainDeck`, reshuffling `trainDiscard` if needed. */
function drawCardsFromDeck(
  deck: CardColor[],
  discard: CardColor[],
  count: number,
  rngState: number,
): { drawn: CardColor[]; deck: CardColor[]; discard: CardColor[]; rngState: number } {
  let d = deck.slice();
  let disc = discard.slice();
  let s = rngState;
  const drawn: CardColor[] = [];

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

/**
 * Refill `faceUpCards` to 5 cards and enforce the 3-locomotive wipe rule
 * (unless the map disables it, like Nordic Countries, or there aren't enough non-locomotive
 * cards in existence to avoid 3 locomotives).
 */
function refillAndCheckFaceUp(
  faceUp: CardColor[],
  deck: CardColor[],
  discard: CardColor[],
  wipeOnThreeLocos: boolean,
  rngState: number,
): { faceUp: CardColor[]; deck: CardColor[]; discard: CardColor[]; rngState: number; wipedCount: number } {
  let fu = faceUp.slice();
  let d = deck.slice();
  let disc = discard.slice();
  let s = rngState;
  let wipedCount = 0;

  const fillToFive = () => {
    const needed = 5 - fu.length;
    if (needed > 0) {
      const res = drawCardsFromDeck(d, disc, needed, s);
      fu.push(...res.drawn);
      d = res.deck;
      disc = res.discard;
      s = res.rngState;
    }
  };

  fillToFive();

  if (wipeOnThreeLocos) {
    // Guard against infinite loops when total non-locomotives in fu+d+disc < 3
    for (let safety = 0; safety < 10; safety++) {
      const locoInFu = fu.filter((c) => c === 'locomotive').length;
      if (locoInFu < 3) break;
      const allPool = [...fu, ...d, ...disc];
      const nonLocoCount = allPool.filter((c) => c !== 'locomotive').length;
      if (nonLocoCount < 3) break;
      disc.push(...fu);
      fu = [];
      wipedCount++;
      fillToFive();
    }
  }

  return { faceUp: fu, deck: d, discard: disc, rngState: s, wipedCount };
}

/** Select the ticket pool for the chosen map and variant. */
function filterTicketsForVariant(map: MapRulesConfig, variantId: string): {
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
      // 'mega' uses all 69 tickets
      regularTickets.push(t);
    } else if (map.id === 'europe') {
      const sets = t.sets ?? ['base'];
      if (t.isLong) {
        if (variantId === 'standard' || variantId === 'expanded-1912') {
          if (sets.includes('base')) longTickets.push(t);
        } else if (variantId === 'mega-1912') {
          longTickets.push(t);
        }
        // 'big-cities-1912' uses no long tickets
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
  const variant =
    map.variants.find((v) => v.id === options.variantId) ?? map.variants[0]!;
  const playerCount = options.playerNames.length;
  if (playerCount < map.minPlayers || playerCount > map.maxPlayers) {
    throw new Error(
      `${map.name} supports ${map.minPlayers}–${map.maxPlayers} players (got ${playerCount}).`,
    );
  }

  let rngState = options.seed ?? 123456789;

  // Build train deck
  const rawTrainDeck: CardColor[] = [];
  for (const color of map.deckColors) {
    // Paris has 8 white cards and 6 of each other color per rulebook
    const count = map.id === 'paris' && color === 'white' ? 8 : map.cardsPerColor;
    for (let i = 0; i < count; i++) rawTrainDeck.push(color);
  }
  for (let i = 0; i < map.locomotiveCount; i++) {
    rawTrainDeck.push('locomotive');
  }

  const shufTrain = shuffleWithRng(rawTrainDeck, rngState);
  let trainDeck = shufTrain.items;
  rngState = shufTrain.rngState;

  // Build ticket decks
  const { regularTickets, longTickets } = filterTicketsForVariant(map, variant.id);
  const shufReg = shuffleWithRng(regularTickets, rngState);
  let ticketDeck = shufReg.items;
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

    const dealtRegular = ticketDeck.splice(0, variant.initialTicketsDeal);
    const dealtLong =
      variant.initialLongTicketsDeal && variant.initialLongTicketsDeal > 0
        ? longTicketDeck.splice(0, variant.initialLongTicketsDeal)
        : undefined;

    return {
      id: `p${idx}`,
      name: name || `Player ${idx + 1}`,
      color: options.playerColors[idx] ?? 'red',
      isAI: options.playerTypes[idx] === 'ai',
      trainsRemaining: map.trainsPerPlayer,
      stationsRemaining: map.stationsPerPlayer,
      score: 0,
      hand,
      tickets: [],
      pendingTickets: {
        tickets: dealtRegular,
        longTickets: dealtLong,
        minKeep: variant.initialTicketsKeepMin,
        maxLongKeep: variant.initialLongTicketsKeepMax,
        isInitial: true,
      },
      stationsBuilt: [],
      mountainTrainsDiscarded: 0,
      mountainRoutesClaimed: 0,
      parisFlagCards: [],
      parisFlagsCompleted: 0,
      depotsRemaining: warehousesAndDepots ? 5 : 0,
      warehouseCards: [],
    };
  });

  // Flip 5 face-up cards
  const faceUpRes = refillAndCheckFaceUp([], trainDeck, [], map.wipeOnThreeLocomotives, rngState);
  trainDeck = faceUpRes.deck;
  const trainDiscard = faceUpRes.discard;
  rngState = faceUpRes.rngState;

  return {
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
    ticketDeck,
    claimedRoutes: {},
    cityStations: {},
    cityDepots: {},
    pendingTunnel: null,
    pendingParisFlag: null,
    finalRoundTriggeredBy: null,
    finalTurnsRemaining: null,
    turnNumber: 1,
    log: [`Game started on ${map.name} (${variant.name}). Each player is choosing starting tickets.`],
    finalScores: null,
    winnerIds: [],
  };
}

/**
 * Check if a route is open and legal for `playerId` to claim (ignoring hand cards).
 */
export function isRouteAvailableForPlayer(
  state: GameState,
  playerId: string,
  route: RouteDef,
): { ok: boolean; reason?: string } {
  if (state.claimedRoutes[route.id]) {
    return { ok: false, reason: 'Route is already claimed.' };
  }
  const map = getMapConfig(state.mapId);
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return { ok: false, reason: 'Unknown player.' };

  const requiredTrains = route.length + (route.mountainX ?? 0);
  if (player.trainsRemaining < requiredTrains) {
    return {
      ok: false,
      reason: `Need ${requiredTrains} ${map.pieceName.toLowerCase()} (only ${player.trainsRemaining} left).`,
    };
  }

  // Check double-route rules
  if (route.doubleGroup) {
    const siblings = map.routes.filter((r) => r.doubleGroup === route.doubleGroup);
    for (const sib of siblings) {
      const owner = state.claimedRoutes[sib.id];
      if (!owner) continue;
      if (owner === playerId) {
        return {
          ok: false,
          reason: 'You cannot claim both tracks of a double route.',
        };
      }
      if (state.players.length < map.doubleRouteMinPlayers) {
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
}

/**
 * Enumerate valid card payment combinations from `player.hand` to claim `route`.
 * Accurately implements:
 * - Colored vs Gray routes
 * - Ferries (`ferryLocomotives` minimum locomotives)
 * - Switzerland `tunnels-only` locomotive restriction
 * - Nordic Countries `ferries-and-tunnels-only` locomotive restriction
 * - Nordic Countries `ferryThreeCardsPerLoco` (any 3 cards substitute for 1 locomotive on a Ferry)
 * - Nordic Countries `fourForOne` on Murmansk-Lieksa (any 4 cards substitute for 1 color card)
 */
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
  const hand = player.hand;

  const isFerry = (route.ferryLocomotives ?? 0) > 0;
  const isTunnel = Boolean(route.isTunnel);

  const canUseLocos =
    map.locomotiveUsage === 'all' ||
    (map.locomotiveUsage === 'tunnels-only' && isTunnel) ||
    (map.locomotiveUsage === 'ferries-and-tunnels-only' && (isFerry || isTunnel));

  const candidateColors: TrainColor[] =
    route.color === 'gray' ? map.deckColors : [route.color];

  const options: ClaimPaymentOption[] = [];
  const seenKeys = new Set<string>();

  const addOption = (baseColor: CardColor, cardsUsed: Partial<Record<CardColor, number>>, label: string) => {
    const clean: Partial<Record<CardColor, number>> = {};
    for (const c of ALL_CARD_COLORS) {
      const n = cardsUsed[c] ?? 0;
      if (n > 0) clean[c] = n;
    }
    const key = ALL_CARD_COLORS.map((c) => `${c}:${clean[c] ?? 0}`).join('|');
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      options.push({ baseColor, cardsUsed: clean, label });
    }
  };

  const minLocos = route.ferryLocomotives ?? 0;
  const colorSlots = route.length - minLocos;

  for (const color of candidateColors) {
    const haveColor = hand[color] ?? 0;
    const haveLoco = canUseLocos ? (hand.locomotive ?? 0) : 0;

    // Standard payment using `color` + `locomotive`
    for (let colorUsed = Math.min(haveColor, colorSlots); colorUsed >= 0; colorUsed--) {
      const locosForColorSlots = colorSlots - colorUsed;
      const totalLocosNeeded = minLocos + locosForColorSlots;
      if (totalLocosNeeded > 0 && !canUseLocos) continue;

      if (haveLoco >= totalLocosNeeded) {
        // Don't add all-locomotive multiple times across gray candidate colors
        const baseColor: CardColor = colorUsed === 0 ? 'locomotive' : color;
        const used: Partial<Record<CardColor, number>> = {};
        if (colorUsed > 0) used[color] = colorUsed;
        if (totalLocosNeeded > 0) used.locomotive = totalLocosNeeded;
        const parts: string[] = [];
        if (colorUsed > 0) parts.push(`${colorUsed} ${color}`);
        if (totalLocosNeeded > 0) parts.push(`${totalLocosNeeded} locomotive${totalLocosNeeded > 1 ? 's' : ''}`);
        addOption(baseColor, used, parts.join(' + '));
      } else if (map.ferryThreeCardsPerLoco && isFerry && colorUsed === Math.min(haveColor, colorSlots)) {
        // Nordic Countries Ferry rule: any 3 cards can substitute for 1 missing Locomotive
        const missingLocos = totalLocosNeeded - haveLoco;
        const spareCardsNeeded = missingLocos * 3;
        // Count spare cards left in hand after taking `colorUsed` and `haveLoco`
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
          );
        }
      }
    }

    // Nordic Countries Murmansk-Lieksa 4-for-1 rule
    if (route.fourForOne && haveColor > 0 && haveColor < route.length) {
      const missingSlots = route.length - haveColor;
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

  return options;
}

/**
 * Whether `route` accepts "any N cards" substitutes, so the player picks which cards to give up
 * (Nordic Countries Ferries and Murmansk–Lieksa).
 */
export function routeAllowsSubstitutes(map: MapRulesConfig, route: RouteDef): boolean {
  return Boolean(route.fourForOne) || (Boolean(map.ferryThreeCardsPerLoco) && (route.ferryLocomotives ?? 0) > 0);
}

/**
 * Check an arbitrary set of cards against the claiming rules for `route` (hand contents not checked).
 * Returns the color the payment counts as — the route color used, or 'locomotive' when no colored
 * card fills a space — which drives Tunnel matches; returns null if the payment is illegal.
 */
export function getClaimPaymentColor(
  map: MapRulesConfig,
  route: RouteDef,
  cardsUsed: Partial<Record<CardColor, number>>,
): CardColor | null {
  let total = 0;
  for (const c of ALL_CARD_COLORS) {
    const n = cardsUsed[c] ?? 0;
    if (!Number.isInteger(n) || n < 0) return null;
    total += n;
  }
  const locos = cardsUsed.locomotive ?? 0;
  const isFerry = (route.ferryLocomotives ?? 0) > 0;
  const canUseLocos =
    map.locomotiveUsage === 'all' ||
    (map.locomotiveUsage === 'tunnels-only' && Boolean(route.isTunnel)) ||
    (map.locomotiveUsage === 'ferries-and-tunnels-only' && (isFerry || Boolean(route.isTunnel)));
  const minLocos = route.ferryLocomotives ?? 0;
  const colorSlots = route.length - minLocos;
  const groupSize = route.fourForOne ? 4 : map.ferryThreeCardsPerLoco && isFerry ? 3 : 0;
  const candidateColors: TrainColor[] = route.color === 'gray' ? map.deckColors : [route.color];

  for (const color of candidateColors) {
    const colorCards = cardsUsed[color] ?? 0;
    const paidColor: CardColor = colorCards > 0 ? color : 'locomotive';

    // One card per space: `color` cards plus locomotives, with enough locomotives for the Ferry spaces
    if (
      colorCards + locos === total &&
      total === route.length &&
      colorCards <= colorSlots &&
      (locos === 0 || canUseLocos)
    ) {
      return paidColor;
    }

    // Substitutes: some cards fill spaces directly and every other card belongs to a complete group
    if (groupSize === 0) continue;
    const maxDirectColor = Math.min(colorCards, route.fourForOne ? route.length : colorSlots);
    const maxDirectLocos = canUseLocos ? locos : 0;
    for (let direct = 0; direct <= maxDirectColor; direct++) {
      for (let directLocos = 0; directLocos <= maxDirectLocos; directLocos++) {
        const pool = total - direct - directLocos;
        if (pool % groupSize !== 0) continue;
        const groups = pool / groupSize;
        if (direct + directLocos + groups !== route.length) continue;
        // Nordic Ferries: each group of 3 stands in for a Locomotive, so locos + groups must cover the Ferry spaces
        if (!route.fourForOne && directLocos + groups < minLocos) continue;
        return paidColor;
      }
    }
  }
  return null;
}

/**
 * Enumerate valid card payment combinations to build a Station (Europe).
 * 1st station costs 1 card; 2nd costs 2 of same color; 3rd costs 3 of same color (locomotives wild).
 */
export function getStationPaymentOptions(
  state: GameState,
  playerId: string,
): ClaimPaymentOption[] {
  const map = getMapConfig(state.mapId);
  if (map.stationsPerPlayer <= 0) return [];
  const player = state.players.find((p) => p.id === playerId);
  if (!player || player.stationsRemaining <= 0) return [];

  const cost = player.stationsBuilt.length + 1; // 1, 2, or 3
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

/** Whether any card is still available as a 2nd draw (a face-up Locomotive can't be taken as the 2nd card). */
function canDrawSecondCard(state: GameState, map: MapRulesConfig): boolean {
  return (
    state.trainDeck.length + state.trainDiscard.length > 0 ||
    state.faceUpCards.some((c) => !map.faceUpLocoCostsTwoDraws || c !== 'locomotive')
  );
}

/** Advance turn to the next player, checking end-game trigger and final round completion. */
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
  } else if (currentPlayer.trainsRemaining <= map.endGameTrainThreshold) {
    finalRoundTriggeredBy = currentPlayer.id;
    // Rulebook: "each player, including that player, gets 1 final turn."
    finalTurnsRemaining = state.players.length;
    log.push(
      `${currentPlayer.name} has ${currentPlayer.trainsRemaining} ${map.pieceName.toLowerCase()} left! Final round triggered — everyone gets 1 last turn.`,
    );
  }

  const nextIdx = (state.currentPlayerIndex + 1) % state.players.length;
  return {
    ...state,
    currentPlayerIndex: nextIdx,
    drawsTakenThisTurn: 0,
    warehouseCardPlacedThisTurn: false,
    pendingTunnel: null,
    pendingParisFlag: null,
    finalRoundTriggeredBy,
    finalTurnsRemaining,
    turnNumber: state.turnNumber + 1,
    log,
  };
}

/** Complete a route claim (after any tunnel check succeeds). */
function executeRouteClaim(
  state: GameState,
  playerIdx: number,
  route: RouteDef,
  cardsUsed: Partial<Record<CardColor, number>>,
  extraDiscard: CardColor[],
  claimDepotCityIds?: string[],
): GameState {
  const map = getMapConfig(state.mapId);
  const variant = map.variants.find((v) => v.id === state.variantId) ?? map.variants[0]!;
  const player = state.players[playerIdx]!;

  const newHand = { ...player.hand };
  const discarded: CardColor[] = [...extraDiscard];
  for (const c of ALL_CARD_COLORS) {
    const n = cardsUsed[c] ?? 0;
    if (n > 0) {
      if ((newHand[c] ?? 0) < n) {
        throw new Error(`Not enough ${c} cards in hand.`);
      }
      newHand[c] -= n;
      for (let i = 0; i < n; i++) discarded.push(c);
    }
  }

  const routePts = map.routeScoring[route.length] ?? 0;
  const mtnTrains = route.mountainX ?? 0;
  const mtnPts = mtnTrains * 2;

  let updatedPlayer: PlayerState = {
    ...player,
    hand: newHand,
    trainsRemaining: player.trainsRemaining - route.length - mtnTrains,
    score: player.score + routePts + mtnPts,
    mountainTrainsDiscarded: player.mountainTrainsDiscarded + mtnTrains,
    mountainRoutesClaimed: player.mountainRoutesClaimed + (mtnTrains > 0 ? 1 : 0),
  };

  let players = state.players.map((p, i) => (i === playerIdx ? updatedPlayer : p));
  const log = state.log.slice(-60);
  const fromCity = map.cities.find((c) => c.id === route.from)?.name ?? route.from;
  const toCity = map.cities.find((c) => c.id === route.to)?.name ?? route.to;
  log.push(
    `${player.name} claimed ${fromCity} – ${toCity} (${route.length} ${route.color}, +${routePts}${mtnPts > 0 ? ` +${mtnPts} mountain` : ''} pts).`,
  );

  // Europa 1912 Warehouses & Depots: cashing in a depot when claiming a route into a city with a Depot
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

  const claimedRoutes = { ...state.claimedRoutes, [route.id]: player.id };

  // Paris French Flag rule: when claiming a Blue, White, or Red route with at least 1 non-wild card of that color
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
        claimedRoutes,
        trainDiscard: [...state.trainDiscard, ...discarded],
        phase: 'paris-flag-prompt',
        pendingParisFlag: { playerId: player.id, color: flagColor },
        log,
      };
    }
  }

  const nextState: GameState = {
    ...state,
    players,
    claimedRoutes,
    trainDiscard: [...state.trainDiscard, ...discarded],
    phase: 'playing',
    log,
  };

  return finishPlayerTurn(nextState);
}

export function applyAction(state: GameState, action: Action): GameState {
  return emptyWarehousesIfDeckExhausted(applyActionToState(state, action));
}

function applyActionToState(state: GameState, action: Action): GameState {
  if (state.phase === 'game-over') {
    throw new Error('The game is already over.');
  }

  const map = getMapConfig(state.mapId);
  const variant = map.variants.find((v) => v.id === state.variantId) ?? map.variants[0]!;

  // 1. Keep Tickets (either during initial setup or mid-game drawTickets)
  if (action.type === 'keepTickets') {
    const pIdx = state.players.findIndex((p) => p.id === action.playerId);
    if (pIdx < 0) throw new Error('Unknown player.');
    const player = state.players[pIdx]!;
    const pending = player.pendingTickets;
    if (!pending) throw new Error('No pending tickets to choose from.');

    if ( state.phase !== 'setup-tickets' && pIdx !== state.currentPlayerIndex) {
      throw new Error('It is not your turn.');
    }

    const allOffered = [...pending.tickets, ...(pending.longTickets ?? [])];
    const keptSet = new Set(action.keptTicketIds);
    const kept = allOffered.filter((t) => keptSet.has(t.id));
    const discardedRegular = pending.tickets.filter((t) => !keptSet.has(t.id));

    if (kept.length < pending.minKeep) {
      throw new Error(`You must keep at least ${pending.minKeep} ticket(s).`);
    }
    if (pending.maxLongKeep !== undefined && pending.longTickets) {
      const keptLongCount = pending.longTickets.filter((t) => keptSet.has(t.id)).length;
      if (keptLongCount > pending.maxLongKeep) {
        throw new Error(`You may keep at most ${pending.maxLongKeep} Long Route ticket.`);
      }
      // Mega Europe rule: if kept 1 long route -> min 2 regular; if kept 0 long routes -> min 3 regular
      const keptRegCount = pending.tickets.filter((t) => keptSet.has(t.id)).length;
      const reqReg = keptLongCount > 0 ? 2 : 3;
      if (keptRegCount < reqReg) {
        throw new Error(`You must keep at least ${reqReg} regular tickets.`);
      }
    }

    const updatedPlayer: PlayerState = {
      ...player,
      tickets: [...player.tickets, ...kept],
      pendingTickets: null,
    };
    const players = state.players.map((p, i) => (i === pIdx ? updatedPlayer : p));

    // Where do rejected tickets go?
    // Europe initial setup / Legendary Asia initial setup / Switzerland / Nordic: removed from game.
    // Standard / mid-game: bottom of ticketDeck.
    let ticketDeck = state.ticketDeck.slice();
    let setupReturnedTickets = state.setupReturnedTickets ?? [];
    const removeDiscarded =
      Boolean(variant.discardedTicketsRemoved) ||
      (pending.isInitial && (map.id === 'europe' || map.id === 'legendary-asia'));
    if (!removeDiscarded && discardedRegular.length > 0) {
      if (state.phase === 'setup-tickets') {
        setupReturnedTickets = [...setupReturnedTickets, ...discardedRegular];
      } else {
        ticketDeck = [...ticketDeck, ...discardedRegular];
      }
    }

    const log = [
      ...state.log.slice(-60),
      `${player.name} kept ${kept.length} Destination Ticket${kept.length > 1 ? 's' : ''}.`,
    ];

    if (state.phase === 'setup-tickets') {
      const allDone = players.every((p) => !p.pendingTickets);
      if (!allDone) {
        return { ...state, players, ticketDeck, setupReturnedTickets, log };
      }
      // Rulebook: returned starting tickets are shuffled together and placed at the bottom of the deck
      const shufReturned = shuffleWithRng(setupReturnedTickets, state.rngState);
      ticketDeck = [...ticketDeck, ...shufReturned.items];
      const setupDone: GameState = {
        ...state,
        rngState: shufReturned.rngState,
        setupReturnedTickets: undefined,
      };
      if (state.warehousesAndDepots) {
        return {
          ...setupDone,
          players,
          ticketDeck,
          phase: 'setup-depots',
          setupDepotPlayerIndex: players.length - 1,
          log: [...log, 'Place initial Train Depots (counter-clockwise starting from last player).'],
        };
      }
      return {
        ...setupDone,
        players,
        ticketDeck,
        phase: 'playing',
        log: [...log, `${players[0]!.name}'s turn.`],
      };
    }

    return finishPlayerTurn({
      ...state,
      players,
      ticketDeck,
      log,
    });
  }

  // 2. Place Depot (setup-depots or free action during playing phase)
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
        return {
          ...state,
          players,
          cityDepots,
          phase: 'playing',
          setupDepotPlayerIndex: undefined,
          log: [...log, `All starting Depots placed. ${players[0]!.name}'s turn.`],
        };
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

  // 3. Resolve Tunnel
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

    for (const c of ALL_CARD_COLORS) {
      const n = extra[c] ?? 0;
      if (n <= 0) continue;
      if (pending.playedColor === 'locomotive') {
        if (c !== 'locomotive') {
          throw new Error('Tunnel claimed exclusively with locomotives can only pay extra with locomotives.');
        }
      } else {
        if (c !== pending.playedColor && c !== 'locomotive') {
          throw new Error(`Extra tunnel cards must be ${pending.playedColor} or locomotives.`);
        }
      }
      totalExtra += n;
      combinedCards[c] = (combinedCards[c] ?? 0) + n;
      if ((activePlayer.hand[c] ?? 0) < (combinedCards[c] ?? 0)) {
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
      pending.claimDepotCityIds,
    );
  }

  // 4. Resolve Paris Flag prompt
  if (action.type === 'resolveParisFlag') {
    if (state.phase !== 'paris-flag-prompt' || !state.pendingParisFlag) {
      throw new Error('No Paris Flag choice is pending.');
    }
    const { color } = state.pendingParisFlag;
    let players = state.players.slice();
    let trainDiscard = state.trainDiscard.slice();
    const log = state.log.slice(-60);

    if (action.keepCard) {
      // Remove 1 copy of `color` from discard pile (it was just placed there by executeRouteClaim)
      const discIdx = trainDiscard.lastIndexOf(color);
      if (discIdx >= 0) trainDiscard.splice(discIdx, 1);

      const nextFlags = [...activePlayer.parisFlagCards, color];
      if (
        nextFlags.includes('blue') &&
        nextFlags.includes('white') &&
        nextFlags.includes('red')
      ) {
        trainDiscard.push('blue', 'white', 'red');
        const pUpd: PlayerState = {
          ...activePlayer,
          parisFlagCards: [],
          parisFlagsCompleted: activePlayer.parisFlagsCompleted + 1,
          score: activePlayer.score + 4,
        };
        players[state.currentPlayerIndex] = pUpd;
        log.push(`${activePlayer.name} completed a French Flag (Blue + White + Red) for +4 points!`);
      } else {
        const pUpd: PlayerState = {
          ...activePlayer,
          parisFlagCards: nextFlags,
        };
        players[state.currentPlayerIndex] = pUpd;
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

  // 5. Place Warehouse Card (before drawing train cards when Warehouses & Depots is enabled)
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

    return {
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
    };
  }

  // 6. Draw Face-Up Train Card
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

    const newHand = { ...activePlayer.hand, [chosen]: (activePlayer.hand[chosen] ?? 0) + 1 };
    const players = state.players.map((p, i) =>
      i === state.currentPlayerIndex ? { ...p, hand: newHand } : p,
    );

    const remainingFaceUp = state.faceUpCards.filter((_, i) => i !== idx);
    const refilled = refillAndCheckFaceUp(
      remainingFaceUp,
      state.trainDeck,
      state.trainDiscard,
      map.wipeOnThreeLocomotives,
      state.rngState,
    );

    const drawCost = chosen === 'locomotive' && map.faceUpLocoCostsTwoDraws ? 2 : 1;
    const totalDraws = state.drawsTakenThisTurn + drawCost;

    const log = [
      ...state.log.slice(-60),
      `${activePlayer.name} drew a face-up ${chosen} card.${refilled.wipedCount > 0 ? ' (3+ Locomotives appeared — face-up display replaced!)' : ''}`,
    ];

    const updated = emptyWarehousesIfDeckExhausted({
      ...state,
      players,
      faceUpCards: refilled.faceUp,
      trainDeck: refilled.deck,
      trainDiscard: refilled.discard,
      rngState: refilled.rngState,
      drawsTakenThisTurn: totalDraws,
      log,
    });

    if (totalDraws >= 2 || !canDrawSecondCard(updated, map)) {
      return finishPlayerTurn(updated);
    }
    return updated;
  }

  // 7. Draw Blind Train Card from Deck
  if (action.type === 'drawDeckCard') {
    if (
      state.warehousesAndDepots &&
      state.drawsTakenThisTurn === 0 &&
      !state.warehouseCardPlacedThisTurn &&
      state.trainDeck.length + state.trainDiscard.length > 0
    ) {
      throw new Error('Place 1 card from the deck into a Warehouse first.');
    }

    const drawRes = drawCardsFromDeck(state.trainDeck, state.trainDiscard, 1, state.rngState);
    if (drawRes.drawn.length === 0) {
      throw new Error('No cards left in the Train Car deck or discard pile.');
    }
    const card = drawRes.drawn[0]!;
    const newHand = { ...activePlayer.hand, [card]: (activePlayer.hand[card] ?? 0) + 1 };
    const players = state.players.map((p, i) =>
      i === state.currentPlayerIndex ? { ...p, hand: newHand } : p,
    );

    const totalDraws = state.drawsTakenThisTurn + 1;
    const log = [...state.log.slice(-60), `${activePlayer.name} drew a card from the deck.`];

    const updated = emptyWarehousesIfDeckExhausted({
      ...state,
      players,
      trainDeck: drawRes.deck,
      trainDiscard: drawRes.discard,
      rngState: drawRes.rngState,
      drawsTakenThisTurn: totalDraws,
      log,
    });

    if (totalDraws >= 2 || !canDrawSecondCard(updated, map)) {
      return finishPlayerTurn(updated);
    }
    return updated;
  }

  // Cannot take another action mid-draw
  if (state.drawsTakenThisTurn > 0 || state.warehouseCardPlacedThisTurn) {
    throw new Error('You already started drawing Train Car cards this turn.');
  }

  // 8. Draw Destination Tickets
  if (action.type === 'drawTickets') {
    if (state.ticketDeck.length === 0) {
      throw new Error('No Destination Tickets left in the deck.');
    }
    const drawCount = Math.min(variant.midGameTicketsDraw, state.ticketDeck.length);
    const drawn = state.ticketDeck.slice(0, drawCount);
    const remainingDeck = state.ticketDeck.slice(drawCount);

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
      log: [
        ...state.log.slice(-60),
        `${activePlayer.name} drew ${drawn.length} Destination Ticket(s).`,
      ],
    };
  }

  // 9. Claim Route
  if (action.type === 'claimRoute') {
    const route = map.routes.find((r) => r.id === action.routeId);
    if (!route) throw new Error('Unknown route.');
    const avail = isRouteAvailableForPlayer(state, activePlayer.id, route);
    if (!avail.ok) throw new Error(avail.reason ?? 'Route not available.');

    const cardsUsed: Partial<Record<CardColor, number>> = {};
    for (const c of ALL_CARD_COLORS) {
      const n = action.cardsUsed[c] ?? 0;
      if (n > (activePlayer.hand[c] ?? 0)) throw new Error(`Not enough ${c} cards in hand.`);
      if (n > 0) cardsUsed[c] = n;
    }
    const playedColor = getClaimPaymentColor(map, route, cardsUsed);
    if (!playedColor) {
      throw new Error('Invalid card combination for claiming this route.');
    }

    // Check if this route is a Tunnel!
    if (route.isTunnel) {
      const revealRes = drawCardsFromDeck(state.trainDeck, state.trainDiscard, 3, state.rngState);
      const revealed = revealRes.drawn;

      // Count extra cards triggered by the 3 revealed tunnel cards:
      // Rulebook: if claimed exclusively with locomotives, only revealed locomotives trigger a match.
      // Otherwise, revealed cards matching `playedColor` OR revealed locomotives trigger a match.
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
        // Tunnel succeeded with 0 extra cards!
        return executeRouteClaim(
          nextBaseState,
          state.currentPlayerIndex,
          route,
          cardsUsed,
          revealed,
          action.claimDepotCityIds,
        );
      }

      // Check if player even has enough extra cards in hand to possibly pay
      const initColorUsed =
        playedColor === 'locomotive' ? 0 : (cardsUsed[playedColor] ?? 0);
      const initLocoUsed = cardsUsed.locomotive ?? 0;
      const remColor =
        playedColor === 'locomotive' ? 0 : (activePlayer.hand[playedColor] ?? 0) - initColorUsed;
      const remLoco = (activePlayer.hand.locomotive ?? 0) - initLocoUsed;
      const maxExtraPayable = playedColor === 'locomotive' ? remLoco : remColor + remLoco;

      if (maxExtraPayable < extraCount) {
        // Cannot pay — tunnel attempt fails automatically, cards kept in hand, turn ends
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
          ...(action.claimDepotCityIds?.length ? { claimDepotCityIds: action.claimDepotCityIds } : {}),
        },
        log: [
          ...state.log.slice(-60),
          `${activePlayer.name} attempting tunnel ${route.from} – ${route.to}: revealed [${revealed.join(', ')}] (+${extraCount} extra card${extraCount > 1 ? 's' : ''} required).`,
        ],
      };
    }

    return executeRouteClaim(
      state,
      state.currentPlayerIndex,
      route,
      cardsUsed,
      [],
      action.claimDepotCityIds,
    );
  }

  // 10. Build Station (Europe)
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
