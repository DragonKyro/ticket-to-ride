export type TrainColor =
  | 'purple'
  | 'blue'
  | 'orange'
  | 'white'
  | 'green'
  | 'yellow'
  | 'black'
  | 'red';

export type CardColor = TrainColor | 'locomotive';
export type RouteColor = TrainColor | 'gray';

export type PlayerColor = 'red' | 'blue' | 'green' | 'yellow' | 'black' | 'purple';

export type MapId =
  | 'usa'
  | 'europe'
  | 'nordic'
  | 'switzerland'
  | 'india'
  | 'legendary-asia'
  | 'new-york'
  | 'london'
  | 'paris';

export type VariantId =
  | 'standard'
  | '1910'
  | 'mega'
  | 'big-cities'
  | 'expanded-1912'
  | 'mega-1912'
  | 'big-cities-1912';

export interface CityDef {
  id: string;
  name: string;
  x: number; // 0..1000 normalized board coordinate
  y: number; // 0..700 normalized board coordinate
  isBigCity?: boolean;
  isCountry?: boolean; // Switzerland / neighbouring country node
  touristAttraction?: boolean; // New York
  district?: number; // London (1..5)
}

export interface RouteDef {
  id: string;
  from: string;
  to: string;
  length: number;
  color: RouteColor;
  /** Group ID shared by parallel double/triple tracks between the same cities */
  doubleGroup?: string;
  /** Minimum number of locomotives required (Ferries) */
  ferryLocomotives?: number;
  /** Whether this route is a Tunnel (Europe, Switzerland, Nordic) */
  isTunnel?: boolean;
  /** Number of extra plastic trains discarded to Mountain Crossing (Legendary Asia) */
  mountainX?: number;
  /** Special Murmansk-Lieksa 4-for-1 substitution route (Nordic Countries) */
  fourForOne?: boolean;
  /** Parallel track offset index (-1, 0, +1) for visual curve separation */
  trackIndex?: number;
}

export interface TicketDef {
  id: string;
  from: string;
  to: string;
  points: number;
  isLong?: boolean;
  /** Which ticket set(s) include this ticket */
  sets?: ('base' | '1910' | 'mystery' | 'big-cities' | '1912' | 'big-cities-1912')[];
  /** Switzerland country multi-destination tickets: highest connected country scored, lowest deducted if none */
  countryPoints?: { countryId: string; points: number }[];
}

export interface MapRulesConfig {
  id: MapId;
  name: string;
  subtitle: string;
  rulebookFile: string;
  minPlayers: number;
  maxPlayers: number;
  trainsPerPlayer: number;
  pieceName: string; // "Trains", "Taxis", "Buses"
  initialHandSize: number;
  /** Minimum player count where both tracks of a double route can be claimed */
  doubleRouteMinPlayers: number;
  /** Deck composition: cards per color + locomotive count */
  deckColors: TrainColor[];
  cardsPerColor: number;
  locomotiveCount: number;
  /** Whether 3+ face-up locomotives trigger a 5-card discard & replace */
  wipeOnThreeLocomotives: boolean;
  /** Whether a face-up locomotive costs 2 draws (true in standard, false in Switzerland & Nordic) */
  faceUpLocoCostsTwoDraws: boolean;
  /** Where locomotives may be used when claiming routes */
  locomotiveUsage: 'all' | 'tunnels-only' | 'ferries-and-tunnels-only';
  /** Whether any 3 cards can substitute for a required locomotive on a Ferry (Nordic Countries) */
  ferryThreeCardsPerLoco?: boolean;
  /** Stations per player (Europe = 3, others = 0) */
  stationsPerPlayer: number;
  /** Route length -> points table */
  routeScoring: Record<number, number>;
  /**
   * Final tiebreaker after most completed tickets. 'longest-path-card' (default): a tied player holding
   * the Longest Path bonus wins, otherwise the tie is shared. 'none': tied players share the victory.
   */
  tiebreaker?: 'longest-path-card' | 'longest-path-length' | 'mountain-routes' | 'none';
  /** End-game trigger threshold (default 2 trains left) */
  endGameTrainThreshold: number;
  /** Available variants for this map */
  variants: {
    id: VariantId;
    name: string;
    description: string;
    initialTicketsDeal: number;
    initialTicketsKeepMin: number;
    initialLongTicketsDeal?: number;
    initialLongTicketsKeepMax?: number;
    midGameTicketsDraw: number;
    midGameTicketsKeepMin: number;
    discardedTicketsRemoved?: boolean;
    longestPathBonus: number; // 0 if not in play
    globetrotterBonus: number; // 0 if not in play
    asianExplorerBonus?: number; // +10 for largest connected city network
    mandalaBonus?: boolean; // India Grand Tour bonus
    newYorkTouristBonus?: boolean; // +1 per connected tourist attraction
    londonDistrictsBonus?: boolean; // London districts scoring
    parisFlagsBonus?: boolean; // Paris French Flags (+4 per Blue+White+Red flag)
  }[];
  cities: CityDef[];
  routes: RouteDef[];
  tickets: TicketDef[];
  /** London Districts definitions */
  districts?: { id: number; name: string; points: number; cityIds: string[] }[];
}

export interface PlayerState {
  id: string;
  name: string;
  color: PlayerColor;
  isAI: boolean;
  trainsRemaining: number;
  stationsRemaining: number;
  score: number; // Live route + mountain + flag score
  hand: Record<CardColor, number>;
  tickets: TicketDef[];
  /** Pending ticket offer the player must choose from */
  pendingTickets?: {
    tickets: TicketDef[];
    longTickets?: TicketDef[];
    minKeep: number;
    maxLongKeep?: number;
    isInitial: boolean;
  } | null;
  /** Built stations: cityId[] */
  stationsBuilt: string[];
  /** Legendary Asia: number of trains placed on Mountain Crossings */
  mountainTrainsDiscarded: number;
  /**Legendary Asia: count of mountain routes claimed (tiebreaker) */
  mountainRoutesClaimed: number;
  /** Paris: cards currently held face-up toward a French Flag (blue, white, red) */
  parisFlagCards: ('blue' | 'white' | 'red')[];
  parisFlagsCompleted: number;
  /** Europa 1912 Warehouses & Depots */
  depotsRemaining: number;
  warehouseCards: CardColor[]; // secret until collected
}

export interface PendingTunnelClaim {
  playerId: string;
  routeId: string;
  playedColor: CardColor; // color used for the base cards ('locomotive' if exclusively locomotives)
  initialCards: Record<CardColor, number>;
  revealedCards: CardColor[];
  extraCountRequired: number;
  /** Depot cities the player chose to cash in once the tunnel is paid for (Warehouses & Depots) */
  claimDepotCityIds?: string[];
}

export interface PendingParisFlagChoice {
  playerId: string;
  color: 'blue' | 'white' | 'red';
}

export interface ScoreBreakdown {
  playerId: string;
  playerName: string;
  playerColor: PlayerColor;
  routePoints: number;
  completedTickets: { ticket: TicketDef; points: number }[];
  incompleteTickets: { ticket: TicketDef; points: number }[];
  ticketPointsNet: number;
  stationUnusedPoints: number;
  stationAssignments: { cityId: string; routeId: string }[];
  longestPathLength: number;
  longestPathRouteIds: string[];
  longestPathBonus: number;
  completedTicketCount: number;
  globetrotterBonus: number;
  connectedCitiesCount: number;
  asianExplorerBonus: number;
  mandalaCount: number;
  mandalaTicketIds: string[];
  mandalaBonus: number;
  touristBonus: number;
  districtBonus: number;
  completedDistrictIds: number[];
  parisFlagBonus: number;
  mountainCrossingPoints: number;
  depotBonus: number;
  totalScore: number;
}

export type GamePhase =
  | 'setup-tickets'
  | 'setup-depots'
  | 'playing'
  | 'tunnel-resolve'
  | 'paris-flag-prompt'
  | 'game-over';

export interface GameState {
  mapId: MapId;
  variantId: VariantId;
  warehousesAndDepots: boolean;
  seed: number;
  rngState: number;
  phase: GamePhase;
  players: PlayerState[];
  currentPlayerIndex: number;
  /** Counter-clockwise index during setup-depots */
  setupDepotPlayerIndex?: number;
  /** Number of card draws taken so far in the current turn (0 or 1) */
  drawsTakenThisTurn: number;
  /** Whether the player has already placed the mandatory Warehouse card before drawing this turn */
  warehouseCardPlacedThisTurn?: boolean;
  trainDeck: CardColor[];
  trainDiscard: CardColor[];
  faceUpCards: CardColor[];
  ticketDeck: TicketDef[];
  /** Starting tickets returned during setup; shuffled together onto the bottom of the deck once everyone has chosen */
  setupReturnedTickets?: TicketDef[];
  /** routeId -> playerId who claimed it */
  claimedRoutes: Record<string, string>;
  /** cityId -> playerId who placed a Station there */
  cityStations: Record<string, string>;
  /** cityId -> playerId who placed a Depot there */
  cityDepots: Record<string, string>;
  /** Pending tunnel resolution state */
  pendingTunnel: PendingTunnelClaim | null;
  /** Pending Paris flag card keep prompt */
  pendingParisFlag: PendingParisFlagChoice | null;
  /** Player ID who triggered the final round (<=2 trains left) */
  finalRoundTriggeredBy: string | null;
  /** Remaining turns in the final round */
  finalTurnsRemaining: number | null;
  /** Turn counter (increments each completed turn) */
  turnNumber: number;
  /** Recent action log lines */
  log: string[];
  /** Final score breakdown when phase === 'game-over' */
  finalScores: ScoreBreakdown[] | null;
  winnerIds: string[];
}

export interface CreateGameOptions {
  mapId: MapId;
  variantId?: VariantId;
  warehousesAndDepots?: boolean;
  playerNames: string[];
  playerColors: PlayerColor[];
  playerTypes: ('human' | 'ai')[];
  seed?: number;
}

export type Action =
  | {
      type: 'keepTickets';
      playerId: string;
      keptTicketIds: string[];
    }
  | {
      type: 'placeDepot';
      playerId: string;
      cityId: string;
    }
  | {
      type: 'placeWarehouseCard';
      playerId: string;
      targetPlayerId: string;
    }
  | {
      type: 'drawFaceUpCard';
      playerId: string;
      slotIndex: number; // 0..4
    }
  | {
      type: 'drawDeckCard';
      playerId: string;
    }
  | {
      type: 'drawTickets';
      playerId: string;
    }
  | {
      type: 'claimRoute';
      playerId: string;
      routeId: string;
      cardsUsed: Partial<Record<CardColor, number>>;
      /** Optional depot cities to cash in when claiming this route (Warehouses & Depots) */
      claimDepotCityIds?: string[];
    }
  | {
      type: 'resolveTunnel';
      playerId: string;
      accept: boolean;
      extraCards?: Partial<Record<CardColor, number>>;
    }
  | {
      type: 'resolveParisFlag';
      playerId: string;
      keepCard: boolean;
    }
  | {
      type: 'buildStation';
      playerId: string;
      cityId: string;
      cardsUsed: Partial<Record<CardColor, number>>;
    };
