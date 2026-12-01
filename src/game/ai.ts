import type { Action, CardColor, GameState, RouteDef } from './types';
import { getMapConfig } from './maps';
import {
  ALL_CARD_COLORS,
  getClaimPaymentOptions,
  isRouteAvailableForPlayer,
} from './engine';
import { evaluateTicket } from './graph';

/** Return the playerId of an AI that currently needs to act, or null if none. */
export function aiPlayerToAct(state: GameState): string | null {
  if (state.phase === 'game-over') return null;

  if (state.phase === 'setup-tickets') {
    const aiPending = state.players.find((p) => p.isAI && p.pendingTickets);
    return aiPending ? aiPending.id : null;
  }

  if (state.phase === 'setup-depots') {
    const idx = state.setupDepotPlayerIndex ?? 0;
    const p = state.players[idx];
    return p && p.isAI ? p.id : null;
  }

  const active = state.players[state.currentPlayerIndex];
  if (!active || !active.isAI) return null;
  return active.id;
}

/** Find shortest-path routes needed to connect `from` and `to` for `playerId`. */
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
    if (owner === playerId) {
      weight = 0;
    } else if (!owner && isRouteAvailableForPlayer(state, playerId, r).ok) {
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

export function chooseAction(state: GameState, playerId: string): Action | null {
  const map = getMapConfig(state.mapId);
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return null;

  // 1. Pending Ticket Selection
  if (player.pendingTickets) {
    const pending = player.pendingTickets;
    const ownRoutes: RouteDef[] = map.routes.filter((r) => state.claimedRoutes[r.id] === playerId);

    // Score each offered ticket by whether it's already completed or shortest-path efficiency
    const scoredRegular = pending.tickets
      .map((t) => {
        const evalRes = evaluateTicket(t, ownRoutes);
        if (evalRes.completed) return { id: t.id, score: 100 + evalRes.points };
        const sp = shortestPathUnclaimedRoutes(state, playerId, t.from, t.to);
        const cost = sp ? sp.cost : 99;
        return { id: t.id, score: t.points - cost * 1.4 };
      })
      .sort((a, b) => b.score - a.score);

    const keptIds: string[] = [];
    if (pending.longTickets && pending.longTickets.length > 0) {
      // Keep 1 long ticket if its points are good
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
      if (keptIds.length < minTotal || i < minRegNeeded || item.score > 10) {
        keptIds.push(item.id);
      }
    }

    return {
      type: 'keepTickets',
      playerId,
      keptTicketIds: keptIds,
    };
  }

  // 2. Setup Depots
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

  // 3. Pending Tunnel Resolution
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

  // 4. Pending Paris Flag Choice
  if (state.phase === 'paris-flag-prompt' && state.pendingParisFlag?.playerId === playerId) {
    return { type: 'resolveParisFlag', playerId, keepCard: true };
  }

  // 5. Playing phase
  if (state.phase !== 'playing') return null;

  // Find which unclaimed routes are on shortest paths for incomplete tickets
  const ownRoutes = map.routes.filter((r) => state.claimedRoutes[r.id] === playerId);
  const neededRouteIds = new Set<string>();
  const neededColors = new Set<CardColor>();

  for (const t of player.tickets) {
    const res = evaluateTicket(t, ownRoutes);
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
    if (state.trainDeck.length + state.trainDiscard.length > 0) {
      return { type: 'drawDeckCard', playerId };
    }
    // Fallback to any legal face-up card
    for (let i = 0; i < state.faceUpCards.length; i++) {
      const c = state.faceUpCards[i]!;
      if (c === 'locomotive' && map.faceUpLocoCostsTwoDraws && state.drawsTakenThisTurn > 0) {
        continue;
      }
      return { type: 'drawFaceUpCard', playerId, slotIndex: i };
    }
  }

  // Check if we can claim a needed route (or a high-scoring route)
  let bestClaim: {
    route: RouteDef;
    cardsUsed: Partial<Record<CardColor, number>>;
    priority: number;
  } | null = null;

  for (const r of map.routes) {
    const opts = getClaimPaymentOptions(state, playerId, r.id);
    if (opts.length === 0) continue;
    // Prefer options that spend fewer locomotives
    const sortedOpts = opts.slice().sort((a, b) => (a.cardsUsed.locomotive ?? 0) - (b.cardsUsed.locomotive ?? 0));
    const chosenOpt = sortedOpts[0]!;
    const isNeeded = neededRouteIds.has(r.id);
    const pts = map.routeScoring[r.length] ?? r.length;
    const locoPenalty = (chosenOpt.cardsUsed.locomotive ?? 0) * 1.5;
    const priority = (isNeeded ? 25 : 0) + pts * 2 - locoPenalty;

    if (isNeeded || r.length >= 3 || player.trainsRemaining <= 8) {
      if (!bestClaim || priority > bestClaim.priority) {
        bestClaim = { route: r, cardsUsed: chosenOpt.cardsUsed, priority };
      }
    }
  }

  if (bestClaim) {
    const claimDepotCityIds: string[] = [];
    if (state.warehousesAndDepots && player.depotsRemaining > 0) {
      for (const cid of [bestClaim.route.from, bestClaim.route.to]) {
        const depOwner = state.cityDepots[cid];
        if (depOwner) {
          const ownerP = state.players.find((p) => p.id === depOwner);
          if (ownerP && ownerP.warehouseCards.length >= 2) {
            claimDepotCityIds.push(cid);
          }
        }
      }
    }
    return {
      type: 'claimRoute',
      playerId,
      routeId: bestClaim.route.id,
      cardsUsed: bestClaim.cardsUsed,
      claimDepotCityIds: claimDepotCityIds.length > 0 ? claimDepotCityIds : undefined,
    };
  }

  // If all tickets are completed and plenty of trains remain, draw tickets
  const allCompleted =
    player.tickets.length > 0 &&
    player.tickets.every((t) => evaluateTicket(t, ownRoutes).completed);
  if (allCompleted && player.trainsRemaining >= 12 && state.ticketDeck.length > 0) {
    return { type: 'drawTickets', playerId };
  }

  // Otherwise draw Train Car cards (first placing Warehouse card if Warehouses & Depots is on)
  const canDrawCards =
    state.trainDeck.length + state.trainDiscard.length > 0 || state.faceUpCards.length > 0;
  if (canDrawCards) {
    if (
      state.warehousesAndDepots &&
      !state.warehouseCardPlacedThisTurn &&
      state.trainDeck.length + state.trainDiscard.length > 0
    ) {
      return { type: 'placeWarehouseCard', playerId, targetPlayerId: playerId };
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
  }

  // Fallback: claim any affordable route or draw tickets
  for (const r of map.routes) {
    const opts = getClaimPaymentOptions(state, playerId, r.id);
    if (opts.length > 0) {
      return {
        type: 'claimRoute',
        playerId,
        routeId: r.id,
        cardsUsed: opts[0]!.cardsUsed,
      };
    }
  }

  if (state.ticketDeck.length > 0) {
    return { type: 'drawTickets', playerId };
  }

  return null;
}
