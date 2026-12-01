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
  | 'team-asia'
  | 'heart-of-africa'
  | 'nederland'
  | 'united-kingdom'
  | 'france'
  | 'old-west'
  | 'poland'
  | 'italy'
  | 'japan'
  | 'iberia'
  | 'germany'
  | 'northern-lights'
  | 'rails-and-sails-world'
  | 'rails-and-sails-great-lakes'
  | 'new-york'
  | 'london'
  | 'amsterdam'
  | 'san-francisco'
  | 'berlin'
  | 'paris';

export type VariantId =
  | 'standard'
  | '1910'
  | 'mega'
  | 'big-cities'
  | 'expanded-1912'
  | 'mega-1912'
  | 'big-cities-1912'
  | 'advanced-technologies';

export type TerrainType = 'desert' | 'jungle' | 'mountain';
export type PassengerColor = 'red' | 'black' | 'green' | 'yellow' | 'blue' | 'white';

export type UkTechId =
  | 'wales_concession'
  | 'ireland_france_concession'
  | 'scotland_concession'
  | 'mechanical_stoker'
  | 'superheated_boiler'
  | 'propellers'
  | 'booster'
  | 'boiler_lagging'
  | 'steam_turbines'
  | 'double_heading'
  | 'right_of_way'
  | 'thermocompressor'
  | 'water_tenders'
  | 'risky_contracts'
  | 'equalising_beam'
  | 'diesel_power';

export interface CityDef {
  id: string;
  name: string;
  x: number; // 0..1000 normalized board coordinate
  y: number; // 0..700 normalized board coordinate
  isBigCity?: boolean;
  isCountry?: boolean; // Switzerland / neighbouring country node
  isDeadEndCountry?: boolean; // Heart of Africa / Italy / France / Germany dead-end country node
  connectedGroupId?: string; // e.g., Madagascar North & South share 'madagascar'
  touristAttraction?: boolean; // New York
  district?: number; // London (1..5)
  region?: string; // Italy (17 regions)
  concession?: 'england' | 'wales' | 'scotland' | 'ireland' | 'france'; // United Kingdom
  passengerSlots?: number; // Germany (1..5 meeples placed at setup)
  isFestivalCity?: boolean; // Iberia
  sharedFestivalGroup?: string; // Iberia (Porto & Coimbra share 'porto_coimbra')
  touristTokenId?: string; // San Francisco fixed tourist token location
  isPort?: boolean; // Rails & Sails harbor port city
  countryFlag?: string; // Northern Lights country flag for International Tycoon bonus
  isArctic?: boolean; // Northern Lights Arctic Circle city
  isNorwegian?: boolean; // Northern Lights Norwegian city
}

export interface RouteDef {
  id: string;
  from: string;
  to: string;
  length: number;
  color: RouteColor;
  /** Group ID shared by parallel double/triple tracks between the same cities */
  doubleGroup?: string;
  /** Minimum number of locomotives/ferries/waves required */
  ferryLocomotives?: number;
  /** Whether this route is a Tunnel */
  isTunnel?: boolean;
  /** Custom number of tunnel cards revealed (Team Asia Himalayas: 4..6; default 3) */
  tunnelDrawCount?: number;
  /** Number of extra plastic trains discarded to Mountain Crossing (Legendary Asia) */
  mountainX?: number;
  /** Special Murmansk-Lieksa 4-for-1 substitution route (Nordic Countries) */
  fourForOne?: boolean;
  /** Parallel track offset index (-1, 0, +1) for visual curve separation */
  trackIndex?: number;
  /** Amsterdam: route grants 1 Merchandise Bonus card */
  hasMerchandiseCart?: boolean;
  /** Berlin: Subway route (uses 1 Subway Car instead of Streetcars) */
  isSubway?: boolean;
  /** Northern Lights: +X blind train card draw bonus upon claiming */
  drawBonusCards?: number;
  /** Nederland: Bridge Toll cost (1..4) */
  tollCost?: number;
  /** United Kingdom: special route requiring no technology (Southampton - New York) */
  noTechRequired?: boolean;
  /** France: starts as an unbuilt Track Bed that must have a Track Piece placed before claiming */
  isTrackBed?: boolean;
  /** France: route IDs that geometrically cross this Track Bed and become locked when this is built */
  crossesRouteIds?: string[];
  /** Japan: shared Bullet Train route */
  isBulletTrain?: boolean;
  /** Poland: special border route where all tracks are open at any player count */
  alwaysOpenDouble?: boolean;
  /** Rails & Sails: 'train' (default) or 'ship' sea route */
  routeType?: 'train' | 'ship';
  /** Drawn off one board edge and back in from the opposite edge (Rails & Sails Pacific crossings) */
  wrapsAround?: boolean;
}

export interface TicketDef {
  id: string;
  from: string;
  to: string;
  points: number;
  isLong?: boolean;
  sets?: ('base' | '1910' | 'mystery' | 'big-cities' | '1912' | 'big-cities-1912')[];
  /** Switzerland country multi-destination tickets */
  countryPoints?: { countryId: string; points: number }[];
  /** Rails & Sails World: Tour Ticket ordered itinerary cities */
  tourStops?: string[];
  /** Points if Tour Ticket is connected in exact order */
  tourExactPoints?: number;
  /** Penalty if Tour Ticket is incomplete */
  tourPenaltyPoints?: number;
}

export interface MapRulesConfig {
  id: MapId;
  name: string;
  subtitle: string;
  rulebookFile: string;
  minPlayers: number;
  maxPlayers: number;
  trainsPerPlayer: number;
  pieceName: string; // "Trains", "Taxis", "Buses", "Carts", "Cable Cars", "Streetcars"
  /** Berlin: secondary piece supply (5 Subway Cars) */
  subwaysPerPlayer?: number;
  /** Rails & Sails: default ship supply per player (World = 40 ships + 20 trains, Great Lakes = 23 ships + 27 trains) */
  shipsPerPlayer?: number;
  maxTrainsInBox?: number;
  maxShipsInBox?: number;
  /** Harbors per player (Rails & Sails = 3) */
  harborsPerPlayer?: number;
  /** Harbor points per 1 / 2 / 3+ completed tickets into that city ([20,30,40] World, [10,20,30] Great Lakes) */
  harborTicketPoints?: [number, number, number];
  initialHandSize: number;
  /** Rails & Sails initial ship cards dealt (World = 7, Great Lakes = 2) */
  initialShipHandSize?: number;
  /** Minimum player count where all tracks of a double route can be claimed */
  doubleRouteMinPlayers: number;
  /** Minimum player count where all 3 tracks of a triple route can be claimed */
  tripleRouteMinPlayers?: number;
  deckColors: TrainColor[];
  cardsPerColor: number;
  locomotiveCount: number;
  /** UK: each player gets 1 guaranteed Locomotive in addition to their initial hand */
  extraStartingLocomotive?: boolean;
  /** UK: any 4 cards (or 3 with Booster) can substitute for 1 Locomotive anywhere */
  fourCardsPerLocomotive?: boolean;
  wipeOnThreeLocomotives: boolean;
  faceUpLocoCostsTwoDraws: boolean;
  locomotiveUsage: 'all' | 'tunnels-only' | 'ferries-and-tunnels-only';
  ferryThreeCardsPerLoco?: boolean;
  /** Northern Lights: any pair of same-color cards can substitute for 1 Locomotive on Ferries */
  ferryPairPerLoco?: boolean;
  stationsPerPlayer: number;
  routeScoring: Record<number, number>;
  /** Berlin Subway route scoring table */
  subwayRouteScoring?: Record<number, number>;
  endGameTrainThreshold: number;
  /**
   * Final tiebreaker after most completed tickets (default 'longest-path-card': a tied player holding the
   * Longest Path bonus wins, otherwise the tie is shared). 'none' = tied players share the victory.
   */
  tiebreaker?:
    | 'longest-path-card'
    | 'longest-path-length'
    | 'mountain-routes'
    | 'most-passengers'
    | 'ticket-points'
    | 'bonus-cards'
    | 'none';
  /** Rails & Sails ends with 2 final turns per player when total pieces <= 6 */
  finalRoundsCount?: number;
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
    longestPathBonus: number;
    globetrotterBonus: number;
    asianExplorerBonus?: number;
    mandalaBonus?: boolean;
    newYorkTouristBonus?: boolean;
    londonDistrictsBonus?: boolean;
    parisFlagsBonus?: boolean;
    amsterdamMerchandiseBonus?: boolean;
    sanFranciscoTouristBonus?: boolean;
    berlinSubways?: boolean;
    africaTerrainRules?: boolean;
    polandCountryRules?: boolean;
    italyRegionRules?: boolean;
    germanyPassengerRules?: boolean;
    northernLightsRules?: boolean;
    nederlandTollRules?: boolean;
    ukTechnologyRules?: boolean;
    /** UK variant: Advanced Technologies (limited copies) can also be bought */
    ukAdvancedTechnologies?: boolean;
    franceTrackBedRules?: boolean;
    oldWestRules?: boolean;
    japanBulletTrainRules?: boolean;
    iberiaFestivalRules?: boolean;
    teamAsiaRules?: boolean;
    railsAndSailsRules?: boolean;
  }[];
  cities: CityDef[];
  routes: RouteDef[];
  tickets: TicketDef[];
  districts?: { id: number; name: string; points: number; cityIds: string[] }[];
  /** Poland: initial Country card stacks (highest value first) */
  polandCountryStacks?: Record<string, number[]>;
  /** Iberia: Festival cards per Festival pile (city id or shared group) shuffled into the Train deck */
  festivalCardCounts?: Record<string, number>;
  /** San Francisco: Tourist token symbols set aside at setup and placed by the players */
  touristSetAsideSymbols?: string[];
}

export interface PlayerState {
  id: string;
  name: string;
  color: PlayerColor;
  isAI: boolean;
  trainsRemaining: number;
  /** Berlin: Subway Cars remaining (5 at start) */
  subwaysRemaining: number;
  /** Rails & Sails: Ships remaining */
  shipsRemaining: number;
  stationsRemaining: number;
  /** Rails & Sails: Harbors remaining (3 at start) */
  harborsRemaining: number;
  harborsBuilt: string[];
  score: number;
  hand: Record<CardColor, number>;
  /** Rails & Sails: Ship hand (single-ship & double-ship counts per color) */
  shipHand: Record<TrainColor, { single: number; double: number }>;
  tickets: TicketDef[];
  pendingTickets?: {
    tickets: TicketDef[];
    longTickets?: TicketDef[];
    minKeep: number;
    /** Iberia drafts: keep exactly this many */
    maxKeep?: number;
    maxLongKeep?: number;
    isInitial: boolean;
  } | null;
  /** Germany: still has to announce the Short/Long mix of starting tickets */
  germanyMixPending?: boolean;
  /** Rails & Sails: how many of `hand[color]` carry the harbor symbol */
  harborTrainCards?: Record<TrainColor, number>;
  stationsBuilt: string[];
  mountainTrainsDiscarded: number;
  mountainRoutesClaimed: number;
  parisFlagCards: ('blue' | 'white' | 'red')[];
  parisFlagsCompleted: number;
  depotsRemaining: number;
  warehouseCards: CardColor[];
  /** Amsterdam: Merchandise Bonus cards collected */
  merchandiseCards: number;
  /** San Francisco: Unique Tourist Token symbols collected */
  touristTokens: string[];
  /** Heart of Africa: Face-up Terrain cards in front of player */
  terrainCards: Record<TerrainType, number>;
  /** Poland: Collected Neighboring Country card values */
  polandCountryCards: { countryId: string; points: number }[];
  /** Italy: Ferry cards in hand (0..2) */
  ferryCards: number;
  /** Germany: Collected Passenger Meeples by color */
  passengers: Record<PassengerColor, number>;
  /** Nederland: Bridge Toll Tokens value (starts at 30) and Loans taken */
  bridgeTokens: number;
  loans: number;
  /** United Kingdom: Purchased Technology card IDs */
  technologies: UkTechId[];
  ukBoughtTechThisTurn?: boolean;
  ukExtraRouteClaimAvailable?: boolean; // Thermocompressor
  /** UK Thermocompressor: first route claimed this turn; the next action must be a 2nd claim (or end turn) */
  ukSecondClaimPending?: boolean;
  /** Old West: Starting home city & placed City Markers (up to 3) */
  startingCity: string | null;
  cityMarkersPlaced: string[];
  /** Japan: Bullet Train Progression Track position */
  bulletTrainTrack: number;
  /** Iberia: Collected Festival cards by cityId */
  festivalCards: Record<string, number>;
  /** Team Asia: Team ID (0, 1, or 2) */
  teamId?: number;
}

export interface TeamState {
  id: number;
  name: string;
  sharedHand: Record<CardColor, number>;
  sharedTickets: TicketDef[];
}

export interface PendingTunnelClaim {
  playerId: string;
  routeId: string;
  playedColor: CardColor;
  initialCards: Record<CardColor, number>;
  revealedCards: CardColor[];
  extraCountRequired: number;
  /** The claim's extra choices (depots, terrain doubling, markers, …) applied once the tunnel is paid */
  claimOptions?: ClaimRouteOptions;
}

/** Optional choices that ride along with a claimRoute action. */
export type ClaimRouteOptions = Omit<
  Extract<Action, { type: 'claimRoute' }>,
  'type' | 'playerId' | 'routeId' | 'cardsUsed'
>;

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
  /** Expansion-specific end-game bonuses */
  merchandiseBonus: number;
  sfTouristBonus: number;
  polandCountryBonus: number;
  italyRegionBonus: number;
  germanyPassengerBonus: number;
  northernLightsBonus: number;
  /** Northern Lights: number of bonus cards won (tiebreaker) */
  northernLightsBonusCards: number;
  nederlandTollBonus: number;
  nederlandLoanPenalty: number;
  ukTechBonus: number;
  oldWestAlvinBonus: number;
  japanBulletBonus: number;
  iberiaFestivalBonus: number;
  railsHarborBonus: number;
  expansionBonusLabel?: string;
  totalScore: number;
  /** Team Asia: team this player scores with, and the team's combined score */
  teamId?: number;
  teamTotalScore?: number;
}

export type GamePhase =
  | 'setup-tickets'
  | 'setup-depots'
  | 'setup-old-west-city'
  | 'setup-tourist-stacks'
  | 'iberia-draft'
  | 'iberia-draft-keep'
  | 'playing'
  | 'france-Place-track'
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
  setupDepotPlayerIndex?: number;
  drawsTakenThisTurn: number;
  warehouseCardPlacedThisTurn?: boolean;
  trainDeck: CardColor[];
  trainDiscard: CardColor[];
  faceUpCards: CardColor[];
  /** Rails & Sails: separate Ship deck & discard (encoded as `${color}:1` or `${color}:2`) */
  shipDeck: string[];
  shipDiscard: string[];
  faceUpShipCards: string[];
  ticketDeck: TicketDef[];
  /** Germany: separate Long Ticket deck */
  longTicketDeck: TicketDef[];
  /** Starting tickets returned during setup; shuffled onto the bottom of the deck once everyone has chosen */
  setupReturnedTickets?: TicketDef[];
  /** Whether the Train Car discard has been reshuffled into a new deck (UK Risky Contracts / Equalising Beam) */
  trainDeckReshuffled?: boolean;
  /** Amsterdam: Merchandise Bonus cards left (16 at start) */
  merchandiseDeckCount?: number;
  /** Team Asia: whether this turn's first drawn card went to the team cardholder */
  teamFirstDrawToRack?: boolean;
  /** Whether a face-up Train card was taken this turn (UK Water Tenders allows 3 cards only when all blind) */
  faceUpDrawnThisTurn?: boolean;
  /** San Francisco: Tourist token symbol on each stacked location, and stacks still to be placed at setup */
  sfStackSymbols?: Record<string, string>;
  sfPendingStacks?: string[];
  /** Rails & Sails: harbor-symbol Train cards left in deck + discard per color, and face-up harbor flags */
  harborTrainPool?: Record<TrainColor, number>;
  faceUpHarbor?: boolean[];
  /** Iberia: Festival cards still shuffled in the Train deck, cards drawn from that deck, Ticket Draft card */
  festivalDeck?: Record<string, number>;
  iberiaDeckDrawn?: number;
  iberiaDraftCardAt?: number;
  iberiaDraftPending?: boolean;
  /** Iberia: a Destination Ticket draft in progress (packets pass left the 1st time, right the 2nd) */
  iberiaDraft?: {
    packets: TicketDef[][];
    drafted: TicketDef[][];
    picked: (string | null)[];
    direction: 1 | -1;
    second: boolean;
  } | null;
  claimedRoutes: Record<string, string>;
  /** United Kingdom Right of Way: secondary claimer on a single route */
  secondClaimedRoutes: Record<string, string>;
  /** Japan: routeIds claimed as shared Bullet Train routes */
  claimedBulletRoutes: string[];
  cityStations: Record<string, string>;
  cityDepots: Record<string, string>;
  /** Rails & Sails: cityId -> playerId who built a Harbor there */
  cityHarbors: Record<string, string>;
  /** San Francisco: cityId -> remaining Tourist Tokens in stack */
  sfTouristStacks: Record<string, number>;
  /** Heart of Africa: Terrain deck, discard, and 2 face-up Terrain cards */
  terrainDeck: TerrainType[];
  terrainDiscard: TerrainType[];
  faceUpTerrainCards: TerrainType[];
  /** Poland: remaining Country card stacks (top card is index 0) */
  polandCountryStacks: Record<string, number[]>;
  /** Italy: remaining Ferry cards in deck */
  italyFerryDeckCount: number;
  /** Germany: remaining Passenger Meeples on each city */
  cityPassengers: Record<string, PassengerColor[]>;
  /** Northern Lights: 4 active end-game bonus card IDs */
  activeNorthernLightsBonuses: string[];
  /** France: routeId -> built TrackColor for Track Bed routes */
  builtTracks: Record<string, TrainColor>;
  /** Old West: cityId -> playerId who placed a City Marker there, plus Alvin's current city */
  cityMarkers: Record<string, string>;
  alvinCity: string | null;
  alvinOwnerId: string | null;
  /** Japan: remaining shared white Bullet Train miniatures (starts at 16) */
  bulletTrainsRemaining: number;
  /** Iberia: Festival cards currently sitting on each city */
  cityFestivals: Record<string, number>;
  iberiaDraftsCompleted: number;
  /** Team Asia: shared team states */
  teams: TeamState[];
  pendingTunnel: PendingTunnelClaim | null;
  pendingParisFlag: PendingParisFlagChoice | null;
  finalRoundTriggeredBy: string | null;
  finalTurnsRemaining: number | null;
  turnNumber: number;
  log: string[];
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
      /** Rails & Sails (starting tickets): trains taken for the game; the rest of the 60 / 50 pieces are ships */
      pieceSplit?: { trains: number };
      /** Team Asia: ticketId from the newly kept tickets to place on the shared Team Ticket rack */
      sharedTicketId?: string;
    }
  | {
      type: 'placeDepot';
      playerId: string;
      cityId: string;
    }
  | {
      type: 'placeStartingCity';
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
      toTeamRack?: boolean;
      /** Rails & Sails: which deck refills the empty face-up slot */
      refillFrom?: 'train' | 'ship';
    }
  | {
      type: 'drawDeckCard';
      playerId: string;
      toTeamRack?: boolean;
    }
  | {
      type: 'drawFaceUpShipCard';
      playerId: string;
      slotIndex: number; // 0..2
      /** Which deck refills the empty face-up slot */
      refillFrom?: 'train' | 'ship';
    }
  | {
      /** Germany setup: announce how many of the 4 starting tickets come from the Short deck */
      type: 'chooseTicketMix';
      playerId: string;
      shortCount: number;
    }
  | {
      /** San Francisco setup: place a set-aside Tourist token stack on a location without one */
      type: 'placeTouristStack';
      playerId: string;
      cityId: string;
      symbol: string;
    }
  | {
      /** Iberia: pick one ticket from the packet in front of you */
      type: 'draftPick';
      playerId: string;
      ticketId: string;
    }
  | {
      type: 'drawShipDeckCard';
      playerId: string;
    }
  | {
      type: 'drawTerrainCard';
      playerId: string;
      slotIndex?: number; // 0 or 1 for face-up, undefined for blind deck draw
    }
  | {
      type: 'drawFerryCard';
      playerId: string;
    }
  | {
      type: 'drawTickets';
      playerId: string;
      /** Germany: number of Short tickets (0..4); remaining (4 - shortCount) drawn from Long deck */
      shortCount?: number;
    }
  | {
      type: 'claimRoute';
      playerId: string;
      routeId: string;
      cardsUsed: Partial<Record<CardColor, number>>;
      /** Rails & Sails: ship cards used when claiming a ship route */
      shipCardsUsed?: { color: TrainColor; single: number; double: number; wilds?: number };
      /** Italy: number of Ferry cards used (1 or 2) on a Ferry route */
      ferryCardsUsed?: number;
      /** Heart of Africa: spend matching Terrain card(s) (and optional wild Locomotives) to double route points */
      useTerrainDouble?: boolean;
      /** Old West: spend a pair of same-color cards to place a City Marker on one of the route's endpoints */
      placeCityMarkerOn?: string;
      /** Old West: when capturing Alvin in Roswell/current city, move Alvin to this controlled city */
      moveAlvinTo?: string;
      /** Iberia: if route connects 2 Festival cities that both have cards, which city to collect from */
      collectFestivalCityId?: string;
      claimDepotCityIds?: string[];
      /** Germany: which Passenger color to take from each endpoint city (cityId -> color) */
      passengerPicks?: Record<string, PassengerColor>;
      /** San Francisco: which endpoint's Tourist token to take when both have one you need */
      collectTouristCityId?: string;
      /** Old West: the pair of cards paying for the City Marker (Locomotives may replace one or both) */
      cityMarkerCards?: Partial<Record<CardColor, number>>;
      /** Team Asia: how many of each color come from the team cardholder (the rest from your hand) */
      teamCardsUsed?: Partial<Record<CardColor, number>>;
    }
  | {
      /** End the turn early where the rules allow it (UK Water Tenders, Thermocompressor, Right of Way) */
      type: 'endTurn';
      playerId: string;
    }
  | {
      type: 'buildTrackBed';
      playerId: string;
      routeId: string;
      color: TrainColor;
    }
  | {
      type: 'buyTechnology';
      playerId: string;
      techId: UkTechId;
      cardsUsed: Partial<Record<CardColor, number>>;
    }
  | {
      type: 'shareTeamTickets';
      playerId: string;
      ticketIds: string[];
    }
  | {
      type: 'buildHarbor';
      playerId: string;
      cityId: string;
      color: TrainColor;
      wildsUsed?: number;
    }
  | {
      type: 'exchangePieces';
      playerId: string;
      direction: 'trains-to-ships' | 'ships-to-trains';
      count: number;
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
