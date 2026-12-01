import type {
  GameState,
  MapRulesConfig,
  RouteDef,
  ScoreBreakdown,
  TicketDef,
} from './types';
import { getMapConfig } from './maps';

/** Check if two nodes are in the same connected component of `routes`. */
export function areCitiesConnected(routes: readonly RouteDef[], from: string, to: string): boolean {
  if (from === to) return true;
  const adj = new Map<string, string[]>();
  for (const r of routes) {
    let a = adj.get(r.from);
    if (!a) {
      a = [];
      adj.set(r.from, a);
    }
    a.push(r.to);
    let b = adj.get(r.to);
    if (!b) {
      b = [];
      adj.set(r.to, b);
    }
    b.push(r.from);
  }
  if (!adj.has(from) || !adj.has(to)) return false;
  const visited = new Set<string>([from]);
  const queue: string[] = [from];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur === to) return true;
    const neighbors = adj.get(cur);
    if (!neighbors) continue;
    for (const nxt of neighbors) {
      if (!visited.has(nxt)) {
        visited.add(nxt);
        queue.push(nxt);
      }
    }
  }
  return false;
}

/**
 * Evaluate a single Destination Ticket against a player's effective routes.
 * Handles both standard city-to-city tickets and Switzerland's multi-country tickets:
 * - For Switzerland country tickets: if at least one listed country is connected to `ticket.from`,
 *   the player scores the HIGHEST value among connected countries on that ticket.
 *   If none of the listed countries is connected, the player loses the LOWEST value on the ticket.
 */
export function evaluateTicket(
  ticket: TicketDef,
  playerRoutes: readonly RouteDef[],
): { completed: boolean; points: number } {
  if (ticket.countryPoints && ticket.countryPoints.length > 0) {
    let bestConnected = -Infinity;
    let lowestPenalty = Infinity;
    for (const cp of ticket.countryPoints) {
      if (cp.points < lowestPenalty) lowestPenalty = cp.points;
      if (areCitiesConnected(playerRoutes, ticket.from, cp.countryId)) {
        if (cp.points > bestConnected) bestConnected = cp.points;
      }
    }
    if (bestConnected > -Infinity) {
      return { completed: true, points: bestConnected };
    }
    return { completed: false, points: lowestPenalty };
  }

  const completed = areCitiesConnected(playerRoutes, ticket.from, ticket.to);
  return { completed, points: ticket.points };
}

/**
 * In Ticket to Ride Europe, each built Station on city C allows its owner to use
 * 1 (and only 1) route belonging to an opponent into/out of city C to help complete tickets.
 * Finds the assignment of opponent routes (at most 1 per station) that maximizes net ticket score.
 */
export function findOptimalStationAssignments(
  map: MapRulesConfig,
  claimedRoutes: Record<string, string>,
  playerId: string,
  stationsBuilt: readonly string[],
  tickets: readonly TicketDef[],
): { assignments: { cityId: string; routeId: string }[]; effectiveRoutes: RouteDef[] } {
  const routeById = new Map(map.routes.map((r) => [r.id, r]));
  const ownRoutes: RouteDef[] = [];
  for (const [rId, owner] of Object.entries(claimedRoutes)) {
    if (owner === playerId) {
      const r = routeById.get(rId);
      if (r) ownRoutes.push(r);
    }
  }

  if (stationsBuilt.length === 0) {
    return { assignments: [], effectiveRoutes: ownRoutes };
  }

  // For each station city, collect candidate opponent-claimed routes touching that city
  const stationOptions: { cityId: string; candidateRouteIds: (string | null)[] }[] = stationsBuilt.map(
    (cityId) => {
      const cands: (string | null)[] = [null];
      for (const r of map.routes) {
        const owner = claimedRoutes[r.id];
        if (owner && owner !== playerId && (r.from === cityId || r.to === cityId)) {
          cands.push(r.id);
        }
      }
      return { cityId, candidateRouteIds: cands };
    },
  );

  let bestScore = -Infinity;
  let bestChoice: (string | null)[] = stationOptions.map(() => null);

  function scoreWith(chosenIds: (string | null)[]): number {
    const extra: RouteDef[] = [];
    for (const id of chosenIds) {
      if (id) {
        const r = routeById.get(id);
        if (r) extra.push(r);
      }
    }
    const all = [...ownRoutes, ...extra];
    let net = 0;
    for (const t of tickets) {
      const res = evaluateTicket(t, all);
      net += res.completed ? res.points : -res.points;
    }
    return net;
  }

  const curChoice: (string | null)[] = [];
  function dfs(idx: number) {
    if (idx === stationOptions.length) {
      const s = scoreWith(curChoice);
      if (s > bestScore) {
        bestScore = s;
        bestChoice = curChoice.slice();
      }
      return;
    }
    for (const cand of stationOptions[idx]!.candidateRouteIds) {
      curChoice.push(cand);
      dfs(idx + 1);
      curChoice.pop();
    }
  }

  dfs(0);

  const assignments: { cityId: string; routeId: string }[] = [];
  const effectiveRoutes = ownRoutes.slice();
  for (let i = 0; i < stationsBuilt.length; i++) {
    const rId = bestChoice[i];
    if (rId) {
      assignments.push({ cityId: stationsBuilt[i]!, routeId: rId });
      const r = routeById.get(rId);
      if (r) effectiveRoutes.push(r);
    }
  }

  return { assignments, effectiveRoutes };
}

/**
 * Longest Continuous Path (USA, Europe, Switzerland, India):
 * A continuous path may include loops and pass through the same city several times,
 * but a given claimed route may never be used twice in the same path.
 * Stations do NOT count toward Longest Continuous Path.
 */
export function computeLongestContinuousPath(playerRoutes: readonly RouteDef[]): {
  length: number;
  routeIds: string[];
} {
  if (playerRoutes.length === 0) return { length: 0, routeIds: [] };

  const adj = new Map<string, { route: RouteDef; nextCity: string; index: number }[]>();
  playerRoutes.forEach((r, idx) => {
    let a = adj.get(r.from);
    if (!a) {
      a = [];
      adj.set(r.from, a);
    }
    a.push({ route: r, nextCity: r.to, index: idx });

    let b = adj.get(r.to);
    if (!b) {
      b = [];
      adj.set(r.to, b);
    }
    b.push({ route: r, nextCity: r.from, index: idx });
  });

  let bestLen = 0;
  let bestIds: string[] = [];
  const used = new Uint8Array(playerRoutes.length);
  const currentIds: string[] = [];

  function dfs(city: string, curLen: number) {
    if (curLen > bestLen) {
      bestLen = curLen;
      bestIds = currentIds.slice();
    }
    const edges = adj.get(city);
    if (!edges) return;
    for (const e of edges) {
      if (used[e.index] === 0) {
        used[e.index] = 1;
        currentIds.push(e.route.id);
        dfs(e.nextCity, curLen + e.route.length);
        currentIds.pop();
        used[e.index] = 0;
      }
    }
  }

  for (const city of adj.keys()) {
    dfs(city, 0);
  }

  return { length: bestLen, routeIds: bestIds };
}

/**
 * Legendary Asia — Asian Explorer Bonus:
 * Counts the maximum number of unique cities connected in one single connected network.
 */
export function computeLargestConnectedCityCount(playerRoutes: readonly RouteDef[]): number {
  if (playerRoutes.length === 0) return 0;
  const adj = new Map<string, string[]>();
  for (const r of playerRoutes) {
    let a = adj.get(r.from);
    if (!a) {
      a = [];
      adj.set(r.from, a);
    }
    a.push(r.to);
    let b = adj.get(r.to);
    if (!b) {
      b = [];
      adj.set(r.to, b);
    }
    b.push(r.from);
  }
  const visited = new Set<string>();
  let maxCities = 0;
  for (const start of adj.keys()) {
    if (visited.has(start)) continue;
    let count = 0;
    const queue = [start];
    visited.add(start);
    while (queue.length > 0) {
      const u = queue.shift()!;
      count++;
      for (const v of adj.get(u) ?? []) {
        if (!visited.has(v)) {
          visited.add(v);
          queue.push(v);
        }
      }
    }
    if (count > maxCities) maxCities = count;
  }
  return maxCities;
}

/**
 * India — Grand Tour of India (Mandala) Bonus:
 * Checks if two cities are connected by at least 2 distinct continuous paths of the player's
 * trains that share no claimed routes (edge-disjoint paths; may intersect at cities).
 * By Menger's Theorem, 2 edge-disjoint paths exist between `from` and `to` iff `from` and `to`
 * are connected AND removing any single route in `playerRoutes` still leaves them connected.
 */
export function hasTwoEdgeDisjointPaths(
  playerRoutes: readonly RouteDef[],
  from: string,
  to: string,
): boolean {
  if (!areCitiesConnected(playerRoutes, from, to)) return false;
  for (let i = 0; i < playerRoutes.length; i++) {
    const withoutOne = playerRoutes.filter((_, j) => j !== i);
    if (!areCitiesConnected(withoutOne, from, to)) return false;
  }
  return true;
}

const MANDALA_BONUS_TABLE = [0, 5, 10, 20, 30, 40];

export function computeMandalaBonus(
  playerRoutes: readonly RouteDef[],
  tickets: readonly TicketDef[],
): { count: number; ticketIds: string[]; bonus: number } {
  const qualifyingIds: string[] = [];
  for (const t of tickets) {
    if (hasTwoEdgeDisjointPaths(playerRoutes, t.from, t.to)) {
      qualifyingIds.push(t.id);
    }
  }
  const count = qualifyingIds.length;
  const bonus = MANDALA_BONUS_TABLE[Math.min(count, 5)] ?? 0;
  return { count, ticketIds: qualifyingIds, bonus };
}

/**
 * New York — +1 point for each Tourist Attraction connected to one or more claimed routes.
 */
export function computeNewYorkTouristPoints(
  map: MapRulesConfig,
  playerRoutes: readonly RouteDef[],
): number {
  const touched = new Set<string>();
  for (const r of playerRoutes) {
    touched.add(r.from);
    touched.add(r.to);
  }
  let pts = 0;
  for (const c of map.cities) {
    if (c.touristAttraction && touched.has(c.id)) {
      pts += 1;
    }
  }
  return pts;
}

/**
 * London — District scoring:
 * To complete a District, a player must link each Location with each other Location in that District.
 */
export function computeLondonDistrictPoints(
  map: MapRulesConfig,
  playerRoutes: readonly RouteDef[],
): { bonus: number; completedDistrictIds: number[] } {
  if (!map.districts) return { bonus: 0, completedDistrictIds: [] };
  let bonus = 0;
  const completedDistrictIds: number[] = [];
  for (const d of map.districts) {
    if (d.cityIds.length === 0) continue;
    const first = d.cityIds[0]!;
    const allLinked = d.cityIds.every((cid) => areCitiesConnected(playerRoutes, first, cid));
    if (allLinked) {
      bonus += d.points;
      completedDistrictIds.push(d.id);
    }
  }
  return { bonus, completedDistrictIds };
}

/**
 * Compute complete end-of-game ScoreBreakdown for all players and determine the winner(s)
 * according to the exact rulebook tiebreakers.
 */
export function computeFinalScores(state: GameState): {
  breakdowns: ScoreBreakdown[];
  winnerIds: string[];
} {
  const map = getMapConfig(state.mapId);
  const variant = map.variants.find((v) => v.id === state.variantId) ?? map.variants[0]!;
  const routeById = new Map(map.routes.map((r) => [r.id, r]));

  const rawBreakdowns = state.players.map((p) => {
    const ownRoutes: RouteDef[] = [];
    let routePoints = 0;
    for (const [rId, owner] of Object.entries(state.claimedRoutes)) {
      if (owner === p.id) {
        const r = routeById.get(rId);
        if (r) {
          ownRoutes.push(r);
          routePoints += map.routeScoring[r.length] ?? 0;
        }
      }
    }

    const { assignments: stationAssignments, effectiveRoutes } = findOptimalStationAssignments(
      map,
      state.claimedRoutes,
      p.id,
      p.stationsBuilt,
      p.tickets,
    );

    const completedTickets: { ticket: TicketDef; points: number }[] = [];
    const incompleteTickets: { ticket: TicketDef; points: number }[] = [];
    let ticketPointsNet = 0;

    for (const t of p.tickets) {
      const res = evaluateTicket(t, effectiveRoutes);
      if (res.completed) {
        completedTickets.push({ ticket: t, points: res.points });
        ticketPointsNet += res.points;
      } else {
        incompleteTickets.push({ ticket: t, points: res.points });
        ticketPointsNet -= res.points;
      }
    }

    const stationUnusedPoints = map.stationsPerPlayer > 0 ? p.stationsRemaining * 4 : 0;
    const longest = computeLongestContinuousPath(ownRoutes);
    const connectedCitiesCount = computeLargestConnectedCityCount(ownRoutes);
    const mandala = variant.mandalaBonus
      ? computeMandalaBonus(ownRoutes, p.tickets)
      : { count: 0, ticketIds: [], bonus: 0 };
    const touristBonus = variant.newYorkTouristBonus
      ? computeNewYorkTouristPoints(map, ownRoutes)
      : 0;
    const london = variant.londonDistrictsBonus
      ? computeLondonDistrictPoints(map, ownRoutes)
      : { bonus: 0, completedDistrictIds: [] };
    const parisFlagBonus = variant.parisFlagsBonus ? p.parisFlagsCompleted * 4 : 0;
    const mountainCrossingPoints = p.mountainTrainsDiscarded * 2;

    return {
      playerId: p.id,
      playerName: p.name,
      playerColor: p.color,
      routePoints,
      completedTickets,
      incompleteTickets,
      ticketPointsNet,
      stationUnusedPoints,
      stationAssignments,
      longestPathLength: longest.length,
      longestPathRouteIds: longest.routeIds,
      longestPathBonus: 0,
      completedTicketCount: completedTickets.length,
      globetrotterBonus: 0,
      connectedCitiesCount,
      asianExplorerBonus: 0,
      mandalaCount: mandala.count,
      mandalaTicketIds: mandala.ticketIds,
      mandalaBonus: mandala.bonus,
      touristBonus,
      districtBonus: london.bonus,
      completedDistrictIds: london.completedDistrictIds,
      parisFlagBonus,
      mountainCrossingPoints,
      depotBonus: 0,
      totalScore: 0,
    } satisfies ScoreBreakdown;
  });

  // Award Longest Continuous Path bonus (all tied players score it if > 0)
  if (variant.longestPathBonus > 0) {
    const maxLen = Math.max(...rawBreakdowns.map((b) => b.longestPathLength));
    if (maxLen > 0) {
      for (const b of rawBreakdowns) {
        if (b.longestPathLength === maxLen) {
          b.longestPathBonus = variant.longestPathBonus;
        }
      }
    }
  }

  // Award Globetrotter bonus (Most Completed Tickets; all tied players score it if > 0)
  if (variant.globetrotterBonus > 0) {
    const maxCompleted = Math.max(...rawBreakdowns.map((b) => b.completedTicketCount));
    if (maxCompleted > 0) {
      for (const b of rawBreakdowns) {
        if (b.completedTicketCount === maxCompleted) {
          b.globetrotterBonus = variant.globetrotterBonus;
        }
      }
    }
  }

  // Award Asian Explorer bonus (Most cities in one connected network)
  if (variant.asianExplorerBonus && variant.asianExplorerBonus > 0) {
    const maxCities = Math.max(...rawBreakdowns.map((b) => b.connectedCitiesCount));
    if (maxCities > 0) {
      for (const b of rawBreakdowns) {
        if (b.connectedCitiesCount === maxCities) {
          b.asianExplorerBonus = variant.asianExplorerBonus;
        }
      }
    }
  }

  // Award Europa 1912 Warehouses & Depots bonus (+10 pts for most unused Depots)
  if (state.warehousesAndDepots) {
    const maxDepots = Math.max(...state.players.map((p) => p.depotsRemaining));
    if (maxDepots > 0) {
      for (let i = 0; i < state.players.length; i++) {
        if (state.players[i]!.depotsRemaining === maxDepots) {
          rawBreakdowns[i]!.depotBonus = 10;
        }
      }
    }
  }

  for (const b of rawBreakdowns) {
    b.totalScore =
      b.routePoints +
      b.ticketPointsNet +
      b.stationUnusedPoints +
      b.longestPathBonus +
      b.globetrotterBonus +
      b.asianExplorerBonus +
      b.mandalaBonus +
      b.touristBonus +
      b.districtBonus +
      b.parisFlagBonus +
      b.mountainCrossingPoints +
      b.depotBonus;
  }

  // Determine winner(s) with official rulebook tiebreakers:
  // 1. Highest totalScore
  // 2. Most completed Destination Tickets
  // 3. Map-specific (`map.tiebreaker`); any players still tied share the victory
  const maxScore = Math.max(...rawBreakdowns.map((b) => b.totalScore));
  let contenders = rawBreakdowns.filter((b) => b.totalScore === maxScore);
  if (contenders.length > 1) {
    const maxCompleted = Math.max(...contenders.map((b) => b.completedTicketCount));
    contenders = contenders.filter((b) => b.completedTicketCount === maxCompleted);
  }
  if (contenders.length > 1) {
    const tiebreaker = map.tiebreaker ?? 'longest-path-card';
    if (tiebreaker === 'mountain-routes') {
      const playerById = new Map(state.players.map((p) => [p.id, p]));
      const maxMtn = Math.max(
        ...contenders.map((b) => playerById.get(b.playerId)?.mountainRoutesClaimed ?? 0),
      );
      contenders = contenders.filter(
        (b) => (playerById.get(b.playerId)?.mountainRoutesClaimed ?? 0) === maxMtn,
      );
    } else if (tiebreaker === 'longest-path-length') {
      const maxPath = Math.max(...contenders.map((b) => b.longestPathLength));
      contenders = contenders.filter((b) => b.longestPathLength === maxPath);
    } else if (tiebreaker === 'longest-path-card') {
      // Only a tied player holding the Longest Path bonus wins; if none of them holds it, they share
      const holders = contenders.filter((b) => b.longestPathBonus > 0);
      if (holders.length > 0) contenders = holders;
    }
  }

  return {
    breakdowns: rawBreakdowns,
    winnerIds: contenders.map((c) => c.playerId),
  };
}
