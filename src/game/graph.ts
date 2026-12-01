import type {
  GameState,
  MapRulesConfig,
  PassengerColor,
  RouteDef,
  ScoreBreakdown,
  TicketDef,
} from './types';
import { getMapConfig } from './maps';
import { NORTHERN_LIGHTS_BONUS_CARDS } from './maps/northernLights';

export const PASSENGER_COLORS: PassengerColor[] = [
  'red',
  'black',
  'green',
  'yellow',
  'blue',
  'white',
];

/**
 * Check if two cities (or country groups) are connected in `routes`.
 * Respects `isDeadEndCountry` (cannot pass *through* a dead-end country node as an intermediate vertex)
 * and `connectedGroupId` (e.g., Madagascar North & South).
 */
export function areCitiesConnected(
  routes: readonly RouteDef[],
  from: string,
  to: string,
  map?: MapRulesConfig,
): boolean {
  if (from === to) return true;
  const cityById = map ? new Map(map.cities.map((c) => [c.id, c])) : null;
  const targetGroup = cityById?.get(to)?.connectedGroupId;

  const isTarget = (id: string) => {
    if (id === to) return true;
    if (targetGroup && cityById?.get(id)?.connectedGroupId === targetGroup) return true;
    return false;
  };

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

  // Start nodes (include all nodes sharing connectedGroupId with `from` if any)
  const startGroup = cityById?.get(from)?.connectedGroupId;
  const starts = [from];
  if (startGroup && map) {
    for (const c of map.cities) {
      if (c.connectedGroupId === startGroup && c.id !== from) starts.push(c.id);
    }
  }

  const visited = new Set<string>(starts);
  const queue: string[] = [...starts];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (isTarget(cur)) return true;
    // Dead-end country nodes cannot be traversed *through* to reach another node
    if (cur !== from && cityById?.get(cur)?.isDeadEndCountry) {
      continue;
    }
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
 * Whether the player's routes trace one continuous line through `stops` in the listed order, never reusing
 * a route (Rails & Sails Tour tickets score their higher value only when traced this way).
 */
function tourTracedInOrder(stops: readonly string[], routes: readonly RouteDef[]): boolean {
  const adj = new Map<string, { to: string; idx: number }[]>();
  routes.forEach((r, idx) => {
    adj.set(r.from, [...(adj.get(r.from) ?? []), { to: r.to, idx }]);
    adj.set(r.to, [...(adj.get(r.to) ?? []), { to: r.from, idx }]);
  });
  const used = new Uint8Array(routes.length);
  let budget = 200_000; // networks are small; this only guards against pathological inputs
  const walk = (city: string, next: number): boolean => {
    if (--budget < 0) return false;
    if (city === stops[next]) return next === stops.length - 1 || walk(city, next + 1);
    for (const e of adj.get(city) ?? []) {
      if (used[e.idx]) continue;
      used[e.idx] = 1;
      if (walk(e.to, next)) return true;
      used[e.idx] = 0;
    }
    return false;
  };
  return walk(stops[0]!, 1);
}

/**
 * Evaluate a single Destination Ticket (including Switzerland multi-country tickets
 * and Rails & Sails World Tour Tickets).
 */
export function evaluateTicket(
  ticket: TicketDef,
  playerRoutes: readonly RouteDef[],
  map?: MapRulesConfig,
): { completed: boolean; points: number; exactTour?: boolean } {
  if (ticket.countryPoints && ticket.countryPoints.length > 0) {
    let bestConnected = -Infinity;
    let lowestPenalty = Infinity;
    for (const cp of ticket.countryPoints) {
      if (cp.points < lowestPenalty) lowestPenalty = cp.points;
      if (areCitiesConnected(playerRoutes, ticket.from, cp.countryId, map)) {
        if (cp.points > bestConnected) bestConnected = cp.points;
      }
    }
    if (bestConnected > -Infinity) {
      return { completed: true, points: bestConnected };
    }
    return { completed: false, points: lowestPenalty };
  }

  if (ticket.tourStops && ticket.tourStops.length >= 2) {
    const stops = ticket.tourStops;
    const allConnected = stops.every((s) =>
      areCitiesConnected(playerRoutes, stops[0]!, s, map),
    );
    if (!allConnected) {
      return {
        completed: false,
        points: ticket.tourPenaltyPoints ?? ticket.points,
      };
    }
    // Higher value only if one continuous line visits the stops in the printed order
    const exactOrder = tourTracedInOrder(stops, playerRoutes);
    return {
      completed: true,
      points: exactOrder ? (ticket.tourExactPoints ?? ticket.points) : ticket.points,
      exactTour: exactOrder,
    };
  }

  const completed = areCitiesConnected(playerRoutes, ticket.from, ticket.to, map);
  return { completed, points: ticket.points };
}

/** Get all routes owned by `playerId` (or their team in Team Asia), plus shared Bullet Train routes if `includeBulletTrains`. */
export function getPlayerOwnedRoutes(
  map: MapRulesConfig,
  state: GameState,
  playerId: string,
  includeBulletTrains = false,
): RouteDef[] {
  const player = state.players.find((p) => p.id === playerId);
  const teamPartnerIds = new Set<string>([playerId]);
  if (player?.teamId !== undefined) {
    for (const p of state.players) {
      if (p.teamId === player.teamId) teamPartnerIds.add(p.id);
    }
  }
  const bulletSet = new Set(state.claimedBulletRoutes ?? []);
  const res: RouteDef[] = [];
  for (const r of map.routes) {
    const o1 = state.claimedRoutes[r.id];
    const o2 = state.secondClaimedRoutes?.[r.id];
    if ((o1 && teamPartnerIds.has(o1)) || (o2 && teamPartnerIds.has(o2))) {
      res.push(r);
    } else if (includeBulletTrains && bulletSet.has(r.id)) {
      res.push(r);
    }
  }
  return res;
}

export function findOptimalStationAssignments(
  map: MapRulesConfig,
  claimedRoutes: Record<string, string>,
  playerId: string,
  stationsBuilt: readonly string[],
  tickets: readonly TicketDef[],
  extraSharedRoutes: readonly RouteDef[] = [],
): { assignments: { cityId: string; routeId: string }[]; effectiveRoutes: RouteDef[] } {
  const routeById = new Map(map.routes.map((r) => [r.id, r]));
  const ownRoutes: RouteDef[] = [...extraSharedRoutes];
  const ownIds = new Set(extraSharedRoutes.map((r) => r.id));

  for (const [rId, owner] of Object.entries(claimedRoutes)) {
    if (owner === playerId && !ownIds.has(rId)) {
      const r = routeById.get(rId);
      if (r) {
        ownRoutes.push(r);
        ownIds.add(rId);
      }
    }
  }

  if (stationsBuilt.length === 0) {
    return { assignments: [], effectiveRoutes: ownRoutes };
  }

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
      const res = evaluateTicket(t, all, map);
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

export function computeLongestContinuousPath(
  playerRoutes: readonly RouteDef[],
  map?: MapRulesConfig,
): {
  length: number;
  routeIds: string[];
} {
  if (playerRoutes.length === 0) return { length: 0, routeIds: [] };
  // Dead-end zones (France, Germany, Africa, Italy…): separate routes into one zone are not connected
  const deadEnds = new Set(map?.cities.filter((c) => c.isDeadEndCountry).map((c) => c.id) ?? []);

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
    if (curLen > 0 && deadEnds.has(city)) return;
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

/** San Francisco Tourist Token set-collection scoring table: 0-1->0, 2->1, 3->2, 4->4, 5->6, 6->9, 7->12 */
const SF_TOURIST_POINTS = [0, 0, 1, 2, 4, 6, 9, 12];
export function computeSanFranciscoTouristBonus(tokenCount: number): number {
  return SF_TOURIST_POINTS[Math.min(tokenCount, 7)] ?? 0;
}

/** Italy 17 Regions bonus per separate connected network */
const ITALY_REGION_POINTS: Record<number, number> = {
  5: 1,
  6: 2,
  7: 4,
  8: 7,
  9: 11,
  10: 16,
  11: 22,
  12: 29,
  13: 37,
  14: 46,
};

export function computeItalyRegionBonus(
  map: MapRulesConfig,
  playerRoutes: readonly RouteDef[],
): number {
  if (playerRoutes.length === 0) return 0;
  const cityById = new Map(map.cities.map((c) => [c.id, c]));
  const doubleRegions = new Set(['sardegna', 'sicilia', 'puglia']);

  // Count total cities in each double-region on the map
  const regionCityIds = new Map<string, string[]>();
  for (const c of map.cities) {
    if (c.region && doubleRegions.has(c.region)) {
      const list = regionCityIds.get(c.region) ?? [];
      list.push(c.id);
      regionCityIds.set(c.region, list);
    }
  }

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
  let totalBonus = 0;

  for (const start of adj.keys()) {
    if (visited.has(start) || cityById.get(start)?.isDeadEndCountry) continue;
    const compCities = new Set<string>();
    const queue = [start];
    visited.add(start);
    while (queue.length > 0) {
      const u = queue.shift()!;
      compCities.add(u);
      if (cityById.get(u)?.isDeadEndCountry) continue;
      for (const v of adj.get(u) ?? []) {
        if (!visited.has(v)) {
          visited.add(v);
          queue.push(v);
        }
      }
    }

    const regionsInComp = new Set<string>();
    for (const cid of compCities) {
      const reg = cityById.get(cid)?.region;
      if (reg) regionsInComp.add(reg);
    }
    let regCount = regionsInComp.size;
    for (const dReg of doubleRegions) {
      if (regionsInComp.has(dReg)) {
        const allCids = regionCityIds.get(dReg) ?? [];
        if (allCids.length > 0 && allCids.every((id) => compCities.has(id))) {
          regCount += 1; // Counts as 2 regions instead of 1!
        }
      }
    }

    if (regCount >= 15) totalBonus += 56;
    else if (regCount >= 5) totalBonus += ITALY_REGION_POINTS[regCount] ?? 0;
  }

  return totalBonus;
}

/** Iberia Festival Card set-collection scoring: 1->1, 2->3, 3->6, 4->10, 5->15, 6+->22 */
const IBERIA_FESTIVAL_TABLE = [0, 1, 3, 6, 10, 15, 22];
export function computeIberiaFestivalBonus(festivalCards: Record<string, number>): number {
  let total = 0;
  for (const count of Object.values(festivalCards)) {
    if (count > 0) {
      total += IBERIA_FESTIVAL_TABLE[Math.min(count, 6)] ?? 0;
    }
  }
  return total;
}

/** Rails & Sails Harbor bonus (+10/+20/+30 or +20/+30/+40 per built harbor based on completed tickets into it, -4 per unbuilt harbor) */
export function computeRailsHarborBonus(
  map: MapRulesConfig,
  harborsBuilt: readonly string[],
  harborsRemaining: number,
  completedTickets: readonly { ticket: TicketDef; points: number }[],
): number {
  const table = map.harborTicketPoints ?? [10, 20, 30];
  let pts = -4 * harborsRemaining;
  for (const hCity of harborsBuilt) {
    let matches = 0;
    for (const { ticket } of completedTickets) {
      if (ticket.tourStops) {
        if (ticket.tourStops.includes(hCity)) matches++;
      } else if (ticket.from === hCity || ticket.to === hCity) {
        matches++;
      }
    }
    if (matches === 1) pts += table[0];
    else if (matches === 2) pts += table[1];
    else if (matches >= 3) pts += table[2];
  }
  return pts;
}

/** Helper to award ranked bonuses with friendly ties (ties share rank and skip next rank). */
function awardRankedBonus(counts: number[], rankRewards: number[], requirePositive = true): number[] {
  const result = counts.map(() => 0);
  const uniqueSorted = [...new Set(counts)]
    .filter((v) => (requirePositive ? v > 0 : v >= 0))
    .sort((a, b) => b - a);

  let currentRankIdx = 0;
  for (const val of uniqueSorted) {
    if (currentRankIdx >= rankRewards.length) break;
    const reward = rankRewards[currentRankIdx] ?? 0;
    let tiedCount = 0;
    for (let i = 0; i < counts.length; i++) {
      if (counts[i] === val) {
        result[i] = reward;
        tiedCount++;
      }
    }
    currentRankIdx += tiedCount;
  }
  return result;
}

export function computeFinalScores(state: GameState): {
  breakdowns: ScoreBreakdown[];
  winnerIds: string[];
} {
  const map = getMapConfig(state.mapId);
  const variant = map.variants.find((v) => v.id === state.variantId) ?? map.variants[0]!;
  const routeById = new Map(map.routes.map((r) => [r.id, r]));

  const rawBreakdowns = state.players.map((p) => {
    const ownRoutes = getPlayerOwnedRoutes(map, state, p.id, false);
    const sharedTicketRoutes = getPlayerOwnedRoutes(map, state, p.id, true);

    // Note: in Old West, Nederland, UK (Boiler Lagging / Steam Turbines), Paris, Legendary Asia,
    // `p.score` tracks exact live points earned from routes (including doubled Africa routes and Old West city marker points!).
    // For standard maps where route points are purely a function of `ownRoutes`, we use `p.score` minus already-added live bonuses
    // so route doubling (Africa), Boiler Lagging (UK), and City Markers (Old West) are 100% preserved!
    const mountainCrossingPoints = p.mountainTrainsDiscarded * 2;
    const parisFlagBonus = variant.parisFlagsBonus ? p.parisFlagsCompleted * 4 : 0;
    const routePoints = p.score - mountainCrossingPoints - parisFlagBonus;

    // Combine private tickets and Team Asia shared tickets if applicable
    const isTeamLead =
      p.teamId !== undefined && state.players.find((q) => q.teamId === p.teamId)?.id === p.id;
    const teamSharedTickets = isTeamLead
      ? (state.teams.find((t) => t.id === p.teamId)?.sharedTickets ?? [])
      : [];
    const allPlayerTickets = [...p.tickets, ...teamSharedTickets];

    const { assignments: stationAssignments, effectiveRoutes } = findOptimalStationAssignments(
      map,
      state.claimedRoutes,
      p.id,
      p.stationsBuilt,
      allPlayerTickets,
      sharedTicketRoutes,
    );

    const completedTickets: { ticket: TicketDef; points: number }[] = [];
    const incompleteTickets: { ticket: TicketDef; points: number }[] = [];
    let ticketPointsNet = 0;

    for (const t of allPlayerTickets) {
      const res = evaluateTicket(t, effectiveRoutes, map);
      if (res.completed) {
        completedTickets.push({ ticket: t, points: res.points });
        ticketPointsNet += res.points;
      } else {
        incompleteTickets.push({ ticket: t, points: res.points });
        ticketPointsNet -= res.points;
      }
    }

    const stationUnusedPoints = map.stationsPerPlayer > 0 ? p.stationsRemaining * 4 : 0;
    const longest = computeLongestContinuousPath(ownRoutes, map);
    const connectedCitiesCount = computeLargestConnectedCityCount(ownRoutes);
    const mandala = variant.mandalaBonus
      ? computeMandalaBonus(ownRoutes, allPlayerTickets)
      : { count: 0, ticketIds: [], bonus: 0 };
    const touristBonus = variant.newYorkTouristBonus
      ? computeNewYorkTouristPoints(map, ownRoutes)
      : 0;
    const london = variant.londonDistrictsBonus
      ? computeLondonDistrictPoints(map, ownRoutes)
      : { bonus: 0, completedDistrictIds: [] };
    const sfTouristBonus = variant.sanFranciscoTouristBonus
      ? computeSanFranciscoTouristBonus(p.touristTokens.length)
      : 0;
    const polandCountryBonus = variant.polandCountryRules
      ? p.polandCountryCards.reduce((s, c) => s + c.points, 0)
      : 0;
    const italyRegionBonus = variant.italyRegionRules
      ? computeItalyRegionBonus(map, ownRoutes)
      : 0;
    const iberiaFestivalBonus = variant.iberiaFestivalRules
      ? computeIberiaFestivalBonus(p.festivalCards)
      : 0;
    const railsHarborBonus = variant.railsAndSailsRules
      ? computeRailsHarborBonus(map, p.harborsBuilt, p.harborsRemaining, completedTickets)
      : 0;
    const oldWestAlvinBonus =
      variant.oldWestRules && state.alvinOwnerId === p.id ? 10 : 0;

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
      merchandiseBonus: 0,
      sfTouristBonus,
      polandCountryBonus,
      italyRegionBonus,
      germanyPassengerBonus: 0,
      northernLightsBonus: 0,
      northernLightsBonusCards: 0,
      nederlandTollBonus: 0,
      nederlandLoanPenalty: variant.nederlandTollRules ? -5 * p.loans : 0,
      ukTechBonus: 0,
      oldWestAlvinBonus,
      japanBulletBonus: 0,
      iberiaFestivalBonus,
      railsHarborBonus,
      totalScore: 0,
      teamId: undefined as number | undefined,
      teamTotalScore: undefined as number | undefined,
    } satisfies ScoreBreakdown;
  });

  // Scoring units: each player — or in Team Asia each team, which scores together. Unit-level bonuses
  // are recorded on the unit's first member so a team never scores them twice.
  const units: number[][] = [];
  for (let i = 0; i < state.players.length; i++) {
    const teamId = state.players[i]!.teamId;
    const unit = teamId !== undefined ? units.find((u) => state.players[u[0]!]!.teamId === teamId) : undefined;
    if (unit) unit.push(i);
    else units.push([i]);
  }
  const unitPath = (u: number[]) => Math.max(...u.map((i) => rawBreakdowns[i]!.longestPathLength));
  const unitCompleted = (u: number[]) => u.reduce((s, i) => s + rawBreakdowns[i]!.completedTicketCount, 0);

  // 1. Longest Continuous Path bonus (ties: all tied units score it)
  if (variant.longestPathBonus > 0) {
    const maxLen = Math.max(...units.map(unitPath));
    if (maxLen > 0) {
      for (const u of units) {
        if (unitPath(u) === maxLen) rawBreakdowns[u[0]!]!.longestPathBonus = variant.longestPathBonus;
      }
    }
  }

  // 2. Globetrotter bonus (most completed tickets; ties all score it)
  if (variant.globetrotterBonus > 0) {
    const maxCompleted = Math.max(...units.map(unitCompleted));
    if (maxCompleted > 0) {
      for (const u of units) {
        if (unitCompleted(u) === maxCompleted) rawBreakdowns[u[0]!]!.globetrotterBonus = variant.globetrotterBonus;
      }
    }
  }

  // 3. Asian Explorer bonus
  if (variant.asianExplorerBonus && variant.asianExplorerBonus > 0) {
    const maxCities = Math.max(...rawBreakdowns.map((b) => b.connectedCitiesCount));
    if (maxCities > 0) {
      for (const b of rawBreakdowns) {
        if (b.connectedCitiesCount === maxCities) b.asianExplorerBonus = variant.asianExplorerBonus;
      }
    }
  }

  // 4. Warehouses & Depots bonus
  if (state.warehousesAndDepots) {
    const maxDepots = Math.max(...state.players.map((p) => p.depotsRemaining));
    if (maxDepots > 0) {
      for (let i = 0; i < state.players.length; i++) {
        if (state.players[i]!.depotsRemaining === maxDepots) rawBreakdowns[i]!.depotBonus = 10;
      }
    }
  }

  // 5. Amsterdam Merchandise Bonus
  if (variant.amsterdamMerchandiseBonus) {
    const pCount = state.players.length;
    const table = pCount >= 4 ? [8, 6, 4, 2] : pCount === 3 ? [8, 5, 2] : [8, 4];
    const rewards = awardRankedBonus(
      state.players.map((p) => p.merchandiseCards),
      table,
      true,
    );
    rewards.forEach((r, i) => {
      rawBreakdowns[i]!.merchandiseBonus = r;
    });
  }

  // 6. Germany Passenger Meeples Majority Bonus (20 for 1st, 10 for 2nd in each of 6 colors)
  if (variant.germanyPassengerRules) {
    for (const col of PASSENGER_COLORS) {
      const counts = state.players.map((p) => p.passengers[col] ?? 0);
      const rewards = awardRankedBonus(counts, [20, 10], true);
      rewards.forEach((r, i) => {
        rawBreakdowns[i]!.germanyPassengerBonus += r;
      });
    }
  }

  // 7. Nederland Bridge Toll Bonus (disqualified if loans > 0)
  if (variant.nederlandTollRules) {
    const pCount = state.players.length;
    const table =
      pCount >= 5
        ? [55, 35, 20, 10, 0]
        : pCount === 4
          ? [55, 35, 20, 0]
          : pCount === 3
            ? [55, 35, 0]
            : [35, 0];
    // Any Loan disqualifies; everyone else ranks by token value (even 0)
    const eligibleCounts = state.players.map((p) => (p.loans > 0 ? -1 : p.bridgeTokens));
    const rewards = awardRankedBonus(eligibleCounts, table, false);
    rewards.forEach((r, i) => {
      rawBreakdowns[i]!.nederlandTollBonus = r;
    });
  }

  // 8. United Kingdom End-Game Technology Cards (Double Heading, Risky Contracts, Equalising Beam)
  if (variant.ukTechnologyRules) {
    const maxCompleted = Math.max(...rawBreakdowns.map((b) => b.completedTicketCount));
    const maxPath = Math.max(...rawBreakdowns.map((b) => b.longestPathLength));
    state.players.forEach((p, idx) => {
      const b = rawBreakdowns[idx]!;
      let techPts = 0;
      if (p.technologies.includes('double_heading')) {
        techPts += b.completedTicketCount * 2;
      }
      if (p.technologies.includes('risky_contracts')) {
        techPts += b.completedTicketCount === maxCompleted && maxCompleted > 0 ? 20 : -20;
      }
      if (p.technologies.includes('equalising_beam')) {
        techPts += b.longestPathLength === maxPath && maxPath > 0 ? 15 : -15;
      }
      b.ukTechBonus = techPts;
    });
  }

  // 9. Japan Bullet Train Progression Track Bonus
  if (variant.japanBulletTrainRules) {
    const pCount = state.players.length;
    const table =
      pCount >= 5
        ? [25, 15, 5, -5, -10]
        : pCount === 4
          ? [20, 10, 0, -10]
          : pCount === 3
            ? [15, 5, -10]
            : [10, -10];
    const tracks = state.players.map((p) => p.bulletTrainTrack);
    const ranked = awardRankedBonus(tracks, table, true);
    state.players.forEach((p, idx) => {
      rawBreakdowns[idx]!.japanBulletBonus = p.bulletTrainTrack === 0 ? -20 : (ranked[idx] ?? 0);
    });
  }

  // 10. Northern Lights 4 Active Bonus Cards
  if (variant.northernLightsRules && state.activeNorthernLightsBonuses.length > 0) {
    const cityById = new Map(map.cities.map((c) => [c.id, c]));
    const capitals = new Set(['stockholm', 'kobenhavn', 'oslo', 'helsinki']);

    for (const bonusId of state.activeNorthernLightsBonuses) {
      const def = NORTHERN_LIGHTS_BONUS_CARDS.find((d) => d.id === bonusId);
      if (!def) continue;

      const metrics = state.players.map((p, idx) => {
        const b = rawBreakdowns[idx]!;
        const ownRoutes = getPlayerOwnedRoutes(map, state, p.id, false);
        switch (bonusId) {
          case 'call_of_the_wild': {
            let locos = p.hand.locomotive ?? 0;
            for (const c of map.deckColors) locos += Math.floor((p.hand[c] ?? 0) / 2);
            return locos;
          }
          case 'capital_investment':
            return b.completedTickets.filter(
              (t) => capitals.has(t.ticket.from) || capitals.has(t.ticket.to),
            ).length;
          case 'cost_efficiency':
            return p.trainsRemaining;
          case 'the_wild_west':
            return ownRoutes.filter(
              (r) => cityById.get(r.from)?.isNorwegian || cityById.get(r.to)?.isNorwegian,
            ).length;
          case 'small_steps_strategist':
            return ownRoutes.filter((r) => r.length === 1).length;
          case 'nordic_express':
            return b.longestPathLength;
          case 'local_network':
            return b.completedTickets.filter((t) => t.points <= 5).length;
          case 'international_tycoon': {
            const flags = new Set<string>();
            for (const r of ownRoutes) {
              const f1 = cityById.get(r.from)?.countryFlag;
              const f2 = cityById.get(r.to)?.countryFlag;
              if (f1) flags.add(f1);
              if (f2) flags.add(f2);
            }
            return flags.size;
          }
          case 'polar_express':
            return b.completedTickets.filter(
              (t) => cityById.get(t.ticket.from)?.isArctic || cityById.get(t.ticket.to)?.isArctic,
            ).length;
          case 'snowplow_award':
            return ownRoutes.filter(
              (r) => cityById.get(r.from)?.isArctic || cityById.get(r.to)?.isArctic,
            ).length;
          case 'ferry_master':
            return ownRoutes.filter((r) => (r.ferryLocomotives ?? 0) > 0).length;
          default:
            return 0;
        }
      });

      const maxM = Math.max(...metrics);
      if (maxM > 0) {
        metrics.forEach((m, idx) => {
          if (m === maxM) {
            rawBreakdowns[idx]!.northernLightsBonus += def.points;
            rawBreakdowns[idx]!.northernLightsBonusCards += 1;
          }
        });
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
      b.depotBonus +
      b.merchandiseBonus +
      b.sfTouristBonus +
      b.polandCountryBonus +
      b.italyRegionBonus +
      b.germanyPassengerBonus +
      b.northernLightsBonus +
      b.nederlandTollBonus +
      b.nederlandLoanPenalty +
      b.ukTechBonus +
      b.oldWestAlvinBonus +
      b.japanBulletBonus +
      b.iberiaFestivalBonus +
      b.railsHarborBonus;
  }

  const unitTotal = (u: number[]) => u.reduce((s, i) => s + rawBreakdowns[i]!.totalScore, 0);
  if (variant.teamAsiaRules) {
    for (const u of units) {
      const total = unitTotal(u);
      for (const i of u) {
        rawBreakdowns[i]!.teamId = state.players[i]!.teamId;
        rawBreakdowns[i]!.teamTotalScore = total;
      }
    }
  }

  // Winner: highest score, then most completed tickets, then the map's own tiebreaker;
  // anyone still tied shares the victory.
  const sumOf = (u: number[], f: (i: number) => number) => u.reduce((s, i) => s + f(i), 0);
  const keepMax = (list: number[][], f: (u: number[]) => number) => {
    const best = Math.max(...list.map(f));
    return list.filter((u) => f(u) === best);
  };
  let contenders = keepMax(units, unitTotal);
  if (contenders.length > 1) contenders = keepMax(contenders, unitCompleted);
  if (contenders.length > 1) {
    switch (map.tiebreaker ?? 'longest-path-card') {
      case 'mountain-routes':
        contenders = keepMax(contenders, (u) => sumOf(u, (i) => state.players[i]!.mountainRoutesClaimed));
        break;
      case 'longest-path-length':
        contenders = keepMax(contenders, unitPath);
        break;
      case 'most-passengers':
        contenders = keepMax(contenders, (u) =>
          sumOf(u, (i) => PASSENGER_COLORS.reduce((s, c) => s + (state.players[i]!.passengers[c] ?? 0), 0)),
        );
        break;
      case 'ticket-points':
        contenders = keepMax(contenders, (u) =>
          sumOf(u, (i) => rawBreakdowns[i]!.completedTickets.reduce((s, t) => s + t.points, 0)),
        );
        break;
      case 'bonus-cards':
        contenders = keepMax(contenders, (u) => sumOf(u, (i) => rawBreakdowns[i]!.northernLightsBonusCards));
        break;
      case 'longest-path-card': {
        // Only a tied unit holding the Longest Path bonus wins; if none of them holds it, they share
        const holders = contenders.filter((u) => u.some((i) => rawBreakdowns[i]!.longestPathBonus > 0));
        if (holders.length > 0) contenders = holders;
        break;
      }
      case 'none':
        break;
    }
  }

  return {
    breakdowns: rawBreakdowns,
    winnerIds: contenders.flat().map((i) => rawBreakdowns[i]!.playerId),
  };
}
