import React from 'react';
import type { CityDef, GameState, MapRulesConfig, PlayerColor, RouteDef } from '@/game/types';
import { getClaimPaymentOptions, isRouteAvailableForPlayer } from '@/game/engine';
import { CompassRose, PLAYER_COLOR_HEX, ROUTE_COLOR_HEX } from './svgArt';

// Re-exported for existing imports
export { PLAYER_COLOR_HEX, ROUTE_COLOR_HEX } from './svgArt';

const W = 1000;
const H = 700;
const SERIF = "Georgia, 'Iowan Old Style', 'Palatino Linotype', 'Times New Roman', serif";

interface BoardMapProps {
  map: MapRulesConfig;
  game: GameState;
  activePlayerId: string;
  /** Whether this screen controls the active player (never true for bots or other online seats) */
  interactive: boolean;
  highlightedCities: Set<string>;
  highlightedRoutes: Set<string>;
  citySelectMode: 'none' | 'station' | 'depot';
  onSelectRoute: (route: RouteDef) => void;
  onSelectCity: (city: CityDef) => void;
}

/* ------------------------------------------------------------------ */
/* Geometry (computed once per map)                                     */
/* ------------------------------------------------------------------ */

interface RouteGeom {
  route: RouteDef;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  angle: number;
  segLen: number;
  slots: { x: number; y: number }[];
  label: string;
}

const SEG_THICK = 9;

function buildRouteGeometry(map: MapRulesConfig): RouteGeom[] {
  const cityById = new Map(map.cities.map((c) => [c.id, c]));
  const out: RouteGeom[] = [];
  for (const route of map.routes) {
    const c1 = cityById.get(route.from);
    const c2 = cityById.get(route.to);
    if (!c1 || !c2) continue;
    const dx = c2.x - c1.x;
    const dy = c2.y - c1.y;
    const dist = Math.hypot(dx, dy) || 1;
    const nx = -dy / dist;
    const ny = dx / dist;
    const offset = (route.trackIndex ?? 0) * 7.5;
    const x1 = c1.x + nx * offset;
    const y1 = c1.y + ny * offset;
    const x2 = c2.x + nx * offset;
    const y2 = c2.y + ny * offset;
    const pad = 14;
    const usable = Math.max(16, dist - pad * 2);
    const segLen = Math.max(5, Math.min(26, usable / route.length - 2.5));
    const slots = Array.from({ length: route.length }, (_, idx) => {
      const t = (pad + ((idx + 0.5) / route.length) * usable) / dist;
      return { x: x1 + (x2 - x1) * t, y: y1 + (y2 - y1) * t };
    });
    const extras = [
      route.isTunnel ? 'Tunnel' : '',
      route.ferryLocomotives ? `Ferry: ${route.ferryLocomotives} Loco` : '',
      route.mountainX ? `Mountain: ${route.mountainX}X` : '',
    ]
      .filter(Boolean)
      .join(', ');
    out.push({
      route,
      x1,
      y1,
      x2,
      y2,
      angle: (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI,
      segLen,
      slots,
      label: `${c1.name} ↔ ${c2.name} (${route.length} ${route.color}${extras ? `, ${extras}` : ''})`,
    });
  }
  return out;
}

/** Pick the emptiest board corners for the title cartouche and compass rose. */
function pickCorners(map: MapRulesConfig): { title: { x: number; y: number }; compass: { x: number; y: number } } {
  const candidates = [
    { x: 150, y: 62 },
    { x: W - 150, y: 62 },
    { x: 150, y: H - 52 },
    { x: W - 150, y: H - 52 },
  ];
  const clearance = (p: { x: number; y: number }) =>
    Math.min(...map.cities.map((c) => Math.hypot((c.x - p.x) / 1.6, c.y - p.y)));
  const ranked = candidates
    .map((p) => ({ p, d: clearance(p) }))
    .sort((a, b) => b.d - a.d)
    .map((r) => r.p);
  const title = ranked[0]!;
  // Compass sits in the next-best corner, tucked toward the board edge
  const c = ranked[1]!;
  const compass = { x: c.x < W / 2 ? 62 : W - 62, y: c.y < H / 2 ? 78 : H - 78 };
  return { title, compass };
}

/* ------------------------------------------------------------------ */
/* Static board art — rendered once per map on its own layer            */
/* ------------------------------------------------------------------ */

const BoardArt: React.FC<{ map: MapRulesConfig }> = React.memo(({ map }) => {
  const { title, compass } = pickCorners(map);
  const graticuleX = [125, 250, 375, 500, 625, 750, 875];
  const graticuleY = [140, 280, 420, 560];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="board-svg board-art" aria-hidden>
      <defs>
        <radialGradient id="paper-grad" cx="50%" cy="45%" r="75%">
          <stop offset="0%" stopColor="#f6ecd3" />
          <stop offset="62%" stopColor="#ecdcb6" />
          <stop offset="100%" stopColor="#cfb27a" />
        </radialGradient>
      </defs>

      <rect x="0" y="0" width={W} height={H} rx="16" fill="#3a2c1d" />
      <rect x="8" y="8" width={W - 16} height={H - 16} rx="11" fill="url(#paper-grad)" />

      {/* Graticule: gently bowed lines like an old atlas projection */}
      <g fill="none" stroke="#7a5c38" strokeOpacity="0.13" strokeWidth="1" strokeDasharray="3 7">
        {graticuleX.map((x) => (
          <path key={`x${x}`} d={`M${x} 16 Q${x + (x - 500) * 0.06} ${H / 2} ${x} ${H - 16}`} />
        ))}
        {graticuleY.map((y) => (
          <path key={`y${y}`} d={`M16 ${y} Q${W / 2} ${y - 18} ${W - 16} ${y}`} />
        ))}
      </g>

      {/* Double-rule frame with corner ornaments */}
      <rect x="18" y="18" width={W - 36} height={H - 36} rx="6" fill="none" stroke="#6b5233" strokeWidth="2" />
      <rect x="24" y="24" width={W - 48} height={H - 48} rx="4" fill="none" stroke="#6b5233" strokeOpacity="0.5" strokeWidth="0.8" />
      {[
        [24, 24],
        [W - 24, 24],
        [24, H - 24],
        [W - 24, H - 24],
      ].map(([x, y]) => (
        <g key={`${x}-${y}`} transform={`translate(${x} ${y})`}>
          <path d="M0 -7 L7 0 L0 7 L-7 0 Z" fill="#b99a66" stroke="#6b5233" strokeWidth="1" />
          <circle r="1.6" fill="#6b5233" />
        </g>
      ))}

      {/* Title cartouche */}
      <g transform={`translate(${title.x} ${title.y})`} className="board-cartouche">
        <path
          d="M-112 -20 H112 L122 0 L112 20 H-112 L-122 0 Z"
          fill="#f6ecd3"
          fillOpacity="0.72"
          stroke="#6b5233"
          strokeWidth="1.4"
        />
        <path d="M-104 -14 H104 L111 0 L104 14 H-104 L-111 0 Z" fill="none" stroke="#6b5233" strokeOpacity="0.45" strokeWidth="0.8" />
        <text
          y="5.5"
          textAnchor="middle"
          fontSize={map.name.length > 16 ? 12.5 : 15}
          fontWeight="700"
          letterSpacing={map.name.length > 16 ? 1.6 : 2.5}
          fill="#5b4630"
          fontFamily={SERIF}
        >
          {map.name.toUpperCase()}
        </text>
      </g>

      <g transform={`translate(${compass.x} ${compass.y})`} opacity="0.55">
        <CompassRose r={30} />
      </g>
    </svg>
  );
});
BoardArt.displayName = 'BoardArt';

/* ------------------------------------------------------------------ */
/* Routes                                                               */
/* ------------------------------------------------------------------ */

interface RouteViewProps {
  geom: RouteGeom;
  ownerColor?: PlayerColor;
  ownerName?: string;
  claimable: boolean;
  locked: boolean;
  highlighted: boolean;
  onSelect: (route: RouteDef) => void;
}

const RouteView: React.FC<RouteViewProps> = React.memo(
  ({ geom, ownerColor, ownerName, claimable, locked, highlighted, onSelect }) => {
    const { route, x1, y1, x2, y2, angle, segLen, slots, label } = geom;
    // Only animate claims that happen while the board is on screen (not on reload / new game)
    const ownerAtMount = React.useRef(ownerColor);
    const animateClaim = Boolean(ownerColor) && ownerColor !== ownerAtMount.current;
    const theme = ROUTE_COLOR_HEX[route.color];
    const half = segLen / 2;

    const status = ownerName
      ? ` — Claimed by ${ownerName}`
      : locked
        ? ' — Closed (double route)'
        : claimable
          ? ' — Click to claim!'
          : '';

    return (
      <g
        className={`route-group ${claimable ? 'route-claimable' : ''} ${ownerColor ? 'route-claimed' : ''} ${locked ? 'route-locked' : ''}`}
        onClick={() => {
          if (!ownerColor && !locked) onSelect(route);
        }}
      >
        <title>{label + status}</title>

        {/* Glow under claimable / highlighted routes (static — no looping animation) */}
        {(highlighted || claimable) && !ownerColor && (
          <line
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            className={highlighted ? 'route-glow route-glow-strong' : 'route-glow'}
            strokeLinecap="round"
          />
        )}
        {highlighted && ownerColor && (
          <line x1={x1} y1={y1} x2={x2} y2={y2} className="route-glow route-glow-strong" strokeLinecap="round" />
        )}

        {/* Soft ink shadow beneath the cars */}
        <line
          x1={x1 + 0.8}
          y1={y1 + 1.8}
          x2={x2 + 0.8}
          y2={y2 + 1.8}
          stroke="#3a2c1d"
          strokeOpacity={locked ? 0.06 : 0.16}
          strokeWidth={SEG_THICK + 1}
          strokeLinecap="round"
        />
        {/* Wide transparent hit area so thin routes are easy to click */}
        <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="transparent" strokeWidth={11} />

        {slots.map((s, idx) => {
          const isFerrySlot = (route.ferryLocomotives ?? 0) > idx;
          const isMountainSlot = (route.mountainX ?? 0) > idx;
          return (
            <g key={idx} transform={`translate(${s.x.toFixed(1)} ${s.y.toFixed(1)}) rotate(${angle.toFixed(1)})`}>
              {ownerColor ? (
                <g
                  className={animateClaim ? 'car-drop' : undefined}
                  style={animateClaim ? { animationDelay: `${idx * 55}ms` } : undefined}
                >
                  <rect
                    x={-half}
                    y={-SEG_THICK / 2 - 1}
                    width={segLen}
                    height={SEG_THICK + 2}
                    rx={3}
                    fill={PLAYER_COLOR_HEX[ownerColor].main}
                    stroke="#f6ecd3"
                    strokeWidth={1.4}
                  />
                  <rect
                    x={-half + 2.5}
                    y={-2.6}
                    width={Math.max(1, segLen - 5)}
                    height={2.4}
                    rx={1}
                    fill={PLAYER_COLOR_HEX[ownerColor].light}
                    opacity={0.85}
                  />
                </g>
              ) : (
                <g opacity={locked ? 0.22 : 1}>
                  {route.isTunnel && (
                    <rect
                      x={-half - 2}
                      y={-SEG_THICK / 2 - 2}
                      width={segLen + 4}
                      height={SEG_THICK + 4}
                      rx={3.5}
                      fill="none"
                      stroke="#2a2118"
                      strokeWidth={1.4}
                      strokeDasharray="2.2 1.6"
                    />
                  )}
                  <rect
                    x={-half}
                    y={-SEG_THICK / 2}
                    width={segLen}
                    height={SEG_THICK}
                    rx={2}
                    fill={theme.fill}
                    stroke={claimable ? '#fff4cc' : theme.stroke}
                    strokeWidth={claimable ? 1.8 : 1.1}
                  />
                  {isFerrySlot && (
                    <g>
                      <circle r={3.3} fill="#f6ecd3" stroke="#2a2118" strokeWidth={1} />
                      <circle r={1.2} fill="#2a2118" />
                    </g>
                  )}
                  {isMountainSlot && (
                    <path d="M-2.6 -2.6 L2.6 2.6 M2.6 -2.6 L-2.6 2.6" stroke="#2a2118" strokeWidth={1.6} strokeLinecap="round" />
                  )}
                </g>
              )}
            </g>
          );
        })}
      </g>
    );
  },
);
RouteView.displayName = 'RouteView';

/* ------------------------------------------------------------------ */
/* Cities                                                               */
/* ------------------------------------------------------------------ */

interface CityViewProps {
  city: CityDef;
  highlighted: boolean;
  selectable: boolean;
  stationColor?: PlayerColor;
  stationOwnerName?: string;
  depotColor?: PlayerColor;
  depotOwnerName?: string;
  onSelect: (city: CityDef) => void;
}

const CityView: React.FC<CityViewProps> = React.memo(
  ({ city, highlighted, selectable, stationColor, stationOwnerName, depotColor, depotOwnerName, onSelect }) => {
    const labelW = city.name.length * 6.3 + 12;
    const labelY = city.y < 60 ? 18 : -13;
    return (
      <g
        transform={`translate(${city.x} ${city.y})`}
        className={`city-node ${selectable ? 'city-selectable' : ''}`}
        onClick={() => {
          if (selectable) onSelect(city);
        }}
      >
        {highlighted && (
          <>
            <circle r="15" className="city-highlight-ring" />
            <circle r="15" className="city-ping" />
          </>
        )}
        {selectable && <circle r="13" className="city-select-ring" />}

        {city.isCountry ? (
          <g>
            <path d="M-27 -9 H27 L22 0 L27 9 H-27 L-22 0 Z" fill="#3a2c1d" fillOpacity="0.25" transform="translate(1 2)" />
            <path d="M-27 -9 H27 L22 0 L27 9 H-27 L-22 0 Z" fill="#8c2f22" stroke="#f6ecd3" strokeWidth="1.8" />
          </g>
        ) : (
          <g>
            <circle r={city.isBigCity ? 9 : 7} cx="0.8" cy="1.6" fill="#3a2c1d" fillOpacity="0.3" />
            {city.isBigCity && <circle r="11.5" fill="none" stroke="#2a2118" strokeWidth="1.1" />}
            <circle
              r={city.isBigCity ? 8.5 : 6.5}
              fill={city.isBigCity ? '#8c2f22' : '#2a2118'}
              stroke="#f6ecd3"
              strokeWidth="2.2"
            />
            {!city.touristAttraction && city.district === undefined && (
              <circle r={city.isBigCity ? 2.6 : 2} fill="#f6ecd3" />
            )}
          </g>
        )}

        {/* Tourist attraction star (New York) */}
        {city.touristAttraction && (
          <path
            d="m0 -5 1.5 3 3.3.5-2.4 2.3.6 3.3L0 2.5l-3 1.6.6-3.3L-4.8-1.5l3.3-.5z"
            fill="#f0c674"
            stroke="#5b4630"
            strokeWidth="0.5"
          />
        )}

        {/* District number badge (London) */}
        {city.district !== undefined && (
          <text x="0" y="3" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#f0c674">
            {city.district}
          </text>
        )}

        {/* Station (Europe): small station house in the owner's color */}
        {stationColor && (
          <g transform="translate(11 -11)">
            <title>{`${stationOwnerName}'s Station`}</title>
            <path
              d="M-7 -1 L0 -8 L7 -1 V7 H-7 Z"
              fill={PLAYER_COLOR_HEX[stationColor].main}
              stroke="#f6ecd3"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
            <rect x="-2" y="2" width="4" height="5" fill="#f6ecd3" opacity="0.85" />
          </g>
        )}

        {/* Depot (Europa 1912): shed in the owner's color with a brass outline */}
        {depotColor && (
          <g transform="translate(-12 -10)">
            <title>{`${depotOwnerName}'s Depot`}</title>
            <path
              d="M-7 -2 L0 -7 L7 -2 V7 H-7 Z"
              fill={PLAYER_COLOR_HEX[depotColor].main}
              stroke="#f0c674"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
            <path d="M-3.5 7 V2 H3.5 V7" fill="none" stroke="#f0c674" strokeWidth="1.1" />
          </g>
        )}

        {/* City label */}
        <g transform={`translate(0 ${labelY})`} className="city-label">
          <rect
            x={-labelW / 2}
            y="-8"
            width={labelW}
            height="14"
            rx="3"
            fill="#f6ecd3"
            fillOpacity={highlighted ? 1 : 0.88}
            stroke={highlighted ? '#b5452f' : '#6b5233'}
            strokeOpacity={highlighted ? 1 : 0.55}
            strokeWidth={highlighted ? 1.6 : 0.8}
          />
          <text
            x="0"
            y="2.6"
            textAnchor="middle"
            fontSize="9.5"
            fontWeight="700"
            fill={highlighted ? '#8c2f22' : '#2a2118'}
            fontFamily={SERIF}
          >
            {city.name}
          </text>
        </g>
      </g>
    );
  },
);
CityView.displayName = 'CityView';

/* ------------------------------------------------------------------ */
/* Board                                                                */
/* ------------------------------------------------------------------ */

export const BoardMap: React.FC<BoardMapProps> = ({
  map,
  game,
  activePlayerId,
  interactive,
  highlightedCities,
  highlightedRoutes,
  citySelectMode,
  onSelectRoute,
  onSelectCity,
}) => {
  const geometry = React.useMemo(() => buildRouteGeometry(map), [map]);
  const playerById = React.useMemo(() => new Map(game.players.map((p) => [p.id, p])), [game.players]);

  // Stable click handlers so memoized routes/cities don't re-render when the parent does
  const latest = React.useRef({ onSelectRoute, onSelectCity, citySelectMode, interactive });
  latest.current = { onSelectRoute, onSelectCity, citySelectMode, interactive };
  const handleRoute = React.useCallback((route: RouteDef) => {
    if (latest.current.interactive && latest.current.citySelectMode === 'none') {
      latest.current.onSelectRoute(route);
    }
  }, []);
  const handleCity = React.useCallback((city: CityDef) => latest.current.onSelectCity(city), []);

  // Which open routes the active player can claim right now / which are closed (2–3p double routes).
  // Depends only on game state, so hovering tickets never recomputes it.
  const { claimable, locked } = React.useMemo(() => {
    const claimableSet = new Set<string>();
    const lockedSet = new Set<string>();
    const canAct =
      interactive &&
      game.phase === 'playing' &&
      game.drawsTakenThisTurn === 0 &&
      !game.warehouseCardPlacedThisTurn &&
      !game.players[game.currentPlayerIndex]?.pendingTickets;
    const closedGroups = new Set<string>();
    if (game.players.length < map.doubleRouteMinPlayers) {
      for (const r of map.routes) {
        if (r.doubleGroup && game.claimedRoutes[r.id]) closedGroups.add(r.doubleGroup);
      }
    }
    for (const r of map.routes) {
      if (game.claimedRoutes[r.id]) continue;
      if (r.doubleGroup && closedGroups.has(r.doubleGroup)) {
        lockedSet.add(r.id);
        continue;
      }
      if (
        canAct &&
        isRouteAvailableForPlayer(game, activePlayerId, r).ok &&
        getClaimPaymentOptions(game, activePlayerId, r.id).length > 0
      ) {
        claimableSet.add(r.id);
      }
    }
    return { claimable: claimableSet, locked: lockedSet };
  }, [game, activePlayerId, map, interactive]);

  return (
    <div className="board-container">
      <div className="board-frame">
        <BoardArt map={map} />
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className={`board-svg board-live board-theme-${map.id} ${citySelectMode !== 'none' ? 'selecting-city' : ''} ${interactive ? '' : 'board-readonly'}`}
          role="img"
          aria-label={`${map.name} Board`}
        >
          <g className="routes-layer">
            {geometry.map((g) => {
              const ownerId = game.claimedRoutes[g.route.id];
              const owner = ownerId ? playerById.get(ownerId) : undefined;
              return (
                <RouteView
                  key={g.route.id}
                  geom={g}
                  ownerColor={owner?.color}
                  ownerName={owner?.name}
                  claimable={claimable.has(g.route.id)}
                  locked={locked.has(g.route.id)}
                  highlighted={highlightedRoutes.has(g.route.id)}
                  onSelect={handleRoute}
                />
              );
            })}
          </g>

          <g className="cities-layer">
            {map.cities.map((city) => {
              const stationOwner = playerById.get(game.cityStations[city.id] ?? '');
              const depotOwner = playerById.get(game.cityDepots[city.id] ?? '');
              return (
                <CityView
                  key={city.id}
                  city={city}
                  highlighted={highlightedCities.has(city.id)}
                  selectable={citySelectMode !== 'none' && !stationOwner && !depotOwner}
                  stationColor={stationOwner?.color}
                  stationOwnerName={stationOwner?.name}
                  depotColor={depotOwner?.color}
                  depotOwnerName={depotOwner?.name}
                  onSelect={handleCity}
                />
              );
            })}
          </g>
        </svg>
      </div>
    </div>
  );
};
