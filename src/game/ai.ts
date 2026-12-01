import type { Action, CardColor, GameState, RouteDef, TicketDef, TrainColor } from './types';
import { getMapConfig } from './maps';
import { UK_TECHNOLOGIES } from './maps/uk';
import {
  drawableTicketCount,
  getAvailableTrackBedsToBuild,
  getClaimPaymentOptions,
  isRouteAvailableForPlayer,
  terrainTypeForColor,
} from './engine';
import { evaluateTicket, getPlayerOwnedRoutes } from './graph';

export function aiPlayerToAct(state: GameState): string | null {
  if (state.phase === 'game-over') return null;

  if (state.phase === 'setup-tickets' || state.phase === 'iberia-draft-keep') {
    const aiPending = state.players.find((p) => p.isAI && (p.pendingTickets || p.germanyMixPending));
    return aiPending ? aiPending.id : null;
  }

  if (state.phase === 'iberia-draft') {
    const draft = state.iberiaDraft;
    const idx = state.players.findIndex((p, i) => p.isAI && draft && !draft.picked[i]);
    return idx >= 0 ? state.players[idx]!.id : null;
  }

  if (
    state.phase === 'setup-depots' ||
    state.phase === 'setup-old-west-city' ||
    state.phase === 'setup-tourist-stacks'
  ) {
    const idx = state.setupDepotPlayerIndex ?? 0;
    const p = state.players[idx];
    return p && p.isAI ? p.id : null;
  }

  const active = state.players[state.currentPlayerIndex];
  if (!active || !active.isAI) return null;
  return active.id;
}

function shortestPathUnclaimedRoutes(
  state: GameState,
  playerId: string,
  from: string,
  to: string,
): { cost: number; routeIds: string[] } | null {
  const map = getMapConfig(state.mapId);
  const adj = new Map<string, { to: string; weight: number; routeId: string | null }[]>();

  for (const r of map.routes) {
    const owner = state.claimedRoutes[r.id];
    let weight: number | null = null;
    let routeId: string | null = null;
    if (owner === playerId || state.claimedBulletRoutes.includes(r.id)) {
      weight = 0;
    } else if (!owner) {
      weight = r.length;
      routeId = r.id;
    }
    if (weight === null) continue;

    let a = adj.get(r.from);
    if (!a) {
      a = [];
      adj.set(r.from, a);
    }
    a.push({ to: r.to, weight, routeId });

    let b = adj.get(r.to);
    if (!b) {
      b = [];
      adj.set(r.to, b);
    }
    b.push({ to: r.from, weight, routeId });
  }

  const dist = new Map<string, number>([[from, 0]]);
  const prev = new Map<string, { city: string; routeId: string | null }>();
  const visited = new Set<string>();

  while (true) {
    let bestCity: string | null = null;
    let bestD = Infinity;
    for (const [c, d] of dist.entries()) {
      if (!visited.has(c) && d < bestD) {
        bestD = d;
        bestCity = c;
      }
    }
    if (!bestCity) break;
    if (bestCity === to) break;
    visited.add(bestCity);

    for (const edge of adj.get(bestCity) ?? []) {
      const nd = bestD + edge.weight;
      if (nd < (dist.get(edge.to) ?? Infinity)) {
        dist.set(edge.to, nd);
        prev.set(edge.to, { city: bestCity, routeId: edge.routeId });
      }
    }
  }

  const totalCost = dist.get(to);
  if (totalCost === undefined || totalCost === Infinity) return null;

  const routeIds: string[] = [];
  let cur = to;
  while (cur !== from) {
    const step = prev.get(cur);
    if (!step) break;
    if (step.routeId) routeIds.push(step.routeId);
    cur = step.city;
  }
  return { cost: totalCost, routeIds };
}

/** Rough value of a ticket for `playerId`: completed ones are great, distant ones poor. */
function scoreTickets(state: GameState, playerId: string, tickets: TicketDef[]): { id: string; score: number }[] {
  const map = getMapConfig(state.mapId);
  const ownRoutes = getPlayerOwnedRoutes(map, state, playerId, true);
  return tickets
    .map((t) => {
      const evalRes = evaluateTicket(t, ownRoutes, map);
      if (evalRes.completed) return { id: t.id, score: 100 + evalRes.points };
      const sp = shortestPathUnclaimedRoutes(state, playerId, t.from, t.to);
      const cost = sp ? sp.cost : 99;
      return { id: t.id, score: t.points - cost * 1.4 };
    })
    .sort((a, b) => b.score - a.score);
}

export function chooseAction(state: GameState, playerId: string): Action | null {
  const map = getMapConfig(state.mapId);
  const variant = map.variants.find((v) => v.id === state.variantId) ?? map.variants[0]!;
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return null;

  // Germany setup: announce the starting ticket mix
  if (player.germanyMixPending) {
    return { type: 'chooseTicketMix', playerId, shortCount: 2 };
  }

  // Iberia draft: take the most promising ticket from the packet
  if (state.phase === 'iberia-draft' && state.iberiaDraft) {
    const idx = state.players.findIndex((p) => p.id === playerId);
    const packet = state.iberiaDraft.packets[idx] ?? [];
    if (state.iberiaDraft.picked[idx] || packet.length === 0) return null;
    const best = scoreTickets(state, playerId, packet)[0]!;
    return { type: 'draftPick', playerId, ticketId: best.id };
  }

  // 1. Pending Ticket Selection
  if (player.pendingTickets) {
    const pending = player.pendingTickets;
    const scoredRegular = scoreTickets(state, playerId, pending.tickets);
    if (pending.maxKeep !== undefined) {
      return {
        type: 'keepTickets',
        playerId,
        keptTicketIds: scoredRegular.slice(0, pending.maxKeep).map((t) => t.id),
      };
    }

    const keptIds: string[] = [];
    if (pending.longTickets && pending.longTickets.length > 0) {
      const bestLong = pending.longTickets.slice().sort((a, b) => b.points - a.points)[0]!;
      keptIds.push(bestLong.id);
    }

    const minTotal = pending.minKeep;
    const minRegNeeded =
      pending.maxLongKeep !== undefined
        ? keptIds.length > 0
          ? 2
          : 3
        : Math.max(0, minTotal - keptIds.length);

    for (let i = 0; i < scoredRegular.length; i++) {
      const item = scoredRegular[i]!;
      if (keptIds.length < minTotal || i < minRegNeeded || item.score > 12) {
        keptIds.push(item.id);
      }
    }

    return {
      type: 'keepTickets',
      playerId,
      keptTicketIds: keptIds,
    };
  }

  // 2. Old West Starting City Selection
  if (state.phase === 'setup-old-west-city') {
    const ticketCities = new Set<string>();
    for (const t of player.tickets) {
      if (t.from !== 'roswell') ticketCities.add(t.from);
      if (t.to !== 'roswell') ticketCities.add(t.to);
    }
    const candidates = map.cities.filter(
      (c) => c.id !== 'roswell' && !state.cityMarkers[c.id],
    );
    const preferred = candidates.find((c) => ticketCities.has(c.id)) ?? candidates[0];
    if (!preferred) return null;
    return {
      type: 'placeStartingCity',
      playerId,
      cityId: preferred.id,
    };
  }

  // San Francisco setup: place a set-aside Tourist stack near our own tickets
  if (state.phase === 'setup-tourist-stacks') {
    const symbol = state.sfPendingStacks?.[0];
    if (!symbol) return null;
    const ticketCities = new Set(player.tickets.flatMap((t) => [t.from, t.to]));
    const free = map.cities.filter((c) => !state.sfStackSymbols?.[c.id]);
    const target = free.find((c) => ticketCities.has(c.id)) ?? free[0];
    return target ? { type: 'placeTouristStack', playerId, cityId: target.id, symbol } : null;
  }

  // 3. Setup Depots
  if (state.phase === 'setup-depots') {
    const emptyCities = map.cities.filter(
      (c) => !state.cityDepots[c.id] && !state.cityStations[c.id],
    );
    if (emptyCities.length === 0) return null;
    const target = emptyCities[state.turnNumber % emptyCities.length] ?? emptyCities[0]!;
    return {
      type: 'placeDepot',
      playerId,
      cityId: target.id,
    };
  }

  // 4. France Track Bed placement after drawing cards
  if (state.phase === 'france-Place-track') {
    const availBeds = getAvailableTrackBedsToBuild(state);
    if (availBeds.length === 0) return null;
    // Pick the color we hold the most of in hand
    const bestColor: TrainColor =
      map.deckColors
        .slice()
        .sort((a, b) => (player.hand[b] ?? 0) - (player.hand[a] ?? 0))[0] ?? 'blue';
    return {
      type: 'buildTrackBed',
      playerId,
      routeId: availBeds[0]!.id,
      color: bestColor,
    };
  }

  // 5. Pending Tunnel Resolution
  if (state.phase === 'tunnel-resolve' && state.pendingTunnel?.playerId === playerId) {
    const pt = state.pendingTunnel;
    const extraNeeded = pt.extraCountRequired;
    const extraCards: Partial<Record<CardColor, number>> = {};
    let rem = extraNeeded;

    if (pt.playedColor !== 'locomotive') {
      const initColor = pt.initialCards[pt.playedColor] ?? 0;
      const availColor = Math.max(0, (player.hand[pt.playedColor] ?? 0) - initColor);
      const useColor = Math.min(rem, availColor);
      if (useColor > 0) {
        extraCards[pt.playedColor] = useColor;
        rem -= useColor;
      }
    }

    if (rem > 0) {
      const initLoco = pt.initialCards.locomotive ?? 0;
      const availLoco = Math.max(0, (player.hand.locomotive ?? 0) - initLoco);
      const useLoco = Math.min(rem, availLoco);
      if (useLoco > 0) {
        extraCards.locomotive = useLoco;
        rem -= useLoco;
      }
    }

    if (rem === 0) {
      return { type: 'resolveTunnel', playerId, accept: true, extraCards };
    }
    return { type: 'resolveTunnel', playerId, accept: false };
  }

  // 6. Pending Paris Flag Choice
  if (state.phase === 'paris-flag-prompt' && state.pendingParisFlag?.playerId === playerId) {
    return { type: 'resolveParisFlag', playerId, keepCard: true };
  }

  if (state.phase !== 'playing') return null;

  // 7. United Kingdom: consider buying a helpful Technology Card at the start of turn
  if (
    variant.ukTechnologyRules &&
    state.drawsTakenThisTurn === 0 &&
    !player.ukBoughtTechThisTurn &&
    (player.hand.locomotive ?? 0) >= 1
  ) {
    const priorityTechs = [
      'mechanical_stoker',
      'scotland_concession',
      'wales_concession',
      'ireland_france_concession',
      'superheated_boiler',
      'propellers',
      'boiler_lagging',
    ] as const;
    for (const tid of priorityTechs) {
      if (player.technologies.includes(tid)) continue;
      const def = UK_TECHNOLOGIES.find((t) => t.id === tid);
      const copiesLeft = def ? def.copies - state.players.filter((p) => p.technologies.includes(tid)).length : 0;
      if (def && copiesLeft > 0 && (player.hand.locomotive ?? 0) >= def.costLocomotives) {
        return {
          type: 'buyTechnology',
          playerId,
          techId: tid,
          cardsUsed: { locomotive: def.costLocomotives },
        };
      }
    }
  }

  const ownRoutes = getPlayerOwnedRoutes(map, state, playerId, true);
  const neededRouteIds = new Set<string>();
  const neededColors = new Set<CardColor>();

  for (const t of player.tickets) {
    const res = evaluateTicket(t, ownRoutes, map);
    if (!res.completed) {
      const target =
        t.countryPoints && t.countryPoints.length > 0 ? t.countryPoints[0]!.countryId : t.to;
      const sp = shortestPathUnclaimedRoutes(state, playerId, t.from, target);
      if (sp) {
        for (const rId of sp.routeIds) {
          neededRouteIds.add(rId);
          const r = map.routes.find((x) => x.id === rId);
          if (r && r.color !== 'gray') neededColors.add(r.color);
        }
      }
    }
  }

  // UK Thermocompressor 2nd claim / Right of Way co-claim: claim if possible, otherwise end the turn
  const holdsRightOfWay = player.technologies.includes('right_of_way');
  if (player.ukSecondClaimPending || holdsRightOfWay) {
    for (const r of map.routes) {
      if (holdsRightOfWay && !state.claimedRoutes[r.id]) continue;
      const opts = getClaimPaymentOptions(state, playerId, r.id);
      if (opts.length > 0) {
        return { type: 'claimRoute', playerId, routeId: r.id, cardsUsed: opts[0]!.cardsUsed };
      }
    }
    return { type: 'endTurn', playerId };
  }

  // UK Water Tenders: a 3rd card may only be a blind draw
  if (state.drawsTakenThisTurn >= 2) {
    return state.trainDeck.length + state.trainDiscard.length > 0
      ? { type: 'drawDeckCard', playerId }
      : { type: 'endTurn', playerId };
  }

  // If already mid-draw, finish drawing
  if (state.drawsTakenThisTurn > 0 || state.warehouseCardPlacedThisTurn) {
    for (let i = 0; i < state.faceUpCards.length; i++) {
      const c = state.faceUpCards[i]!;
      if (c === 'locomotive' && map.faceUpLocoCostsTwoDraws && state.drawsTakenThisTurn > 0) {
        continue;
      }
      if (c === 'locomotive' || neededColors.has(c) || (player.hand[c] ?? 0) >= 2) {
        return { type: 'drawFaceUpCard', playerId, slotIndex: i };
      }
    }
    if (variant.railsAndSailsRules && state.shipDeck.length + state.shipDiscard.length > 0 && player.shipsRemaining > player.trainsRemaining) {
      return { type: 'drawShipDeckCard', playerId };
    }
    if (state.trainDeck.length + state.trainDiscard.length > 0) {
      return { type: 'drawDeckCard', playerId };
    }
    for (let i = 0; i < state.faceUpCards.length; i++) {
      const c = state.faceUpCards[i]!;
      if (c === 'locomotive' && map.faceUpLocoCostsTwoDraws && state.drawsTakenThisTurn > 0) {
        continue;
      }
      return { type: 'drawFaceUpCard', playerId, slotIndex: i };
    }
    if (variant.railsAndSailsRules && state.faceUpShipCards.length > 0) {
      return { type: 'drawFaceUpShipCard', playerId, slotIndex: 0 };
    }
  }

  // Check if we can claim a needed route or high-scoring route
  let bestClaim: {
    route: RouteDef;
    opt: ReturnType<typeof getClaimPaymentOptions>[number];
    priority: number;
  } | null = null;

  for (const r of map.routes) {
    const opts = getClaimPaymentOptions(state, playerId, r.id);
    if (opts.length === 0) continue;
    const sortedOpts = opts
      .slice()
      .sort((a, b) => (a.cardsUsed.locomotive ?? 0) - (b.cardsUsed.locomotive ?? 0));
    const chosenOpt = sortedOpts[0]!;
    const isNeeded = neededRouteIds.has(r.id);
    const pts = map.routeScoring[r.length] ?? r.length;
    const locoPenalty = (chosenOpt.cardsUsed.locomotive ?? 0) * 1.5;
    const priority = (isNeeded ? 25 : 0) + pts * 2 - locoPenalty;

    if (isNeeded || r.length >= 2 || player.trainsRemaining <= 10 || variant.oldWestRules) {
      if (!bestClaim || priority > bestClaim.priority) {
        bestClaim = { route: r, opt: chosenOpt, priority };
      }
    }
  }

  if (bestClaim) {
    let useTerrainDouble = false;
    if (variant.africaTerrainRules) {
      const tType = terrainTypeForColor(bestClaim.route.color);
      const reqT = bestClaim.route.length <= 3 ? 1 : 2;
      const maxOpp = Math.max(
        0,
        ...state.players.filter((p) => p.id !== playerId).map((p) => p.terrainCards[tType] ?? 0),
      );
      if ((player.terrainCards[tType] ?? 0) >= reqT && (player.terrainCards[tType] ?? 0) >= maxOpp) {
        useTerrainDouble = true;
      }
    }

    // Warehouses & Depots: collect any Warehouse whose Depot sits on this route
    const depotCities = state.warehousesAndDepots
      ? [bestClaim.route.from, bestClaim.route.to].filter((cid) => {
          const owner = state.players.find((p) => p.id === state.cityDepots[cid]);
          return Boolean(owner && owner.warehouseCards.length > 0);
        }).slice(0, player.depotsRemaining)
      : [];

    return {
      type: 'claimRoute',
      playerId,
      routeId: bestClaim.route.id,
      cardsUsed: bestClaim.opt.cardsUsed,
      shipCardsUsed: bestClaim.opt.shipCardsUsed,
      ferryCardsUsed: bestClaim.opt.ferryCardsUsed,
      useTerrainDouble,
      claimDepotCityIds: depotCities.length > 0 ? depotCities : undefined,
    };
  }

  // Otherwise draw cards
  if (
    state.warehousesAndDepots &&
    !state.warehouseCardPlacedThisTurn &&
    state.trainDeck.length + state.trainDiscard.length > 0
  ) {
    return { type: 'placeWarehouseCard', playerId, targetPlayerId: playerId };
  }

  if (variant.railsAndSailsRules && state.faceUpShipCards.length > 0 && (state.turnNumber % 2 === 0)) {
    return { type: 'drawFaceUpShipCard', playerId, slotIndex: 0 };
  }

  for (let i = 0; i < state.faceUpCards.length; i++) {
    const c = state.faceUpCards[i]!;
    if (neededColors.has(c) || c === 'locomotive') {
      return { type: 'drawFaceUpCard', playerId, slotIndex: i };
    }
  }

  if (state.trainDeck.length + state.trainDiscard.length > 0) {
    return { type: 'drawDeckCard', playerId };
  }
  if (state.faceUpCards.length > 0) {
    return { type: 'drawFaceUpCard', playerId, slotIndex: 0 };
  }
  if (variant.railsAndSailsRules && state.shipDeck.length + state.shipDiscard.length > 0) {
    return { type: 'drawShipDeckCard', playerId };
  }

  for (const r of map.routes) {
    const opts = getClaimPaymentOptions(state, playerId, r.id);
    if (opts.length > 0) {
      return {
        type: 'claimRoute',
        playerId,
        routeId: r.id,
        cardsUsed: opts[0]!.cardsUsed,
        shipCardsUsed: opts[0]!.shipCardsUsed,
        ferryCardsUsed: opts[0]!.ferryCardsUsed,
      };
    }
  }

  const ticketsBlocked = variant.iberiaFestivalRules && state.iberiaDraftsCompleted < 2;
  if (!ticketsBlocked && drawableTicketCount(state) > 0) {
    return { type: 'drawTickets', playerId };
  }

  return null;
}
