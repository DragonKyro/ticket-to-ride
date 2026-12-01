import React from 'react';
import type { CityDef, GameState, MapRulesConfig, PlayerColor, RouteColor, RouteDef } from '@/game/types';
import { getClaimPaymentOptions, isRouteAvailableForPlayer } from '@/game/engine';

export const ROUTE_COLOR_HEX: Record<RouteColor, { fill: string; stroke: string; text: string }> = {
  purple: { fill: '#a855f7', stroke: '#6b21a8', text: '#ffffff' },
  blue: { fill: '#3b82f6', stroke: '#1d4ed8', text: '#ffffff' },
  orange: { fill: '#f97316', stroke: '#c2410c', text: '#ffffff' },
  white: { fill: '#f8fafc', stroke: '#64748b', text: '#0f172a' },
  green: { fill: '#22c55e', stroke: '#15803d', text: '#ffffff' },
  yellow: { fill: '#eab308', stroke: '#a16207', text: '#0f172a' },
  black: { fill: '#334155', stroke: '#0f172a', text: '#ffffff' },
  red: { fill: '#ef4444', stroke: '#991b1b', text: '#ffffff' },
  gray: { fill: '#94a3b8', stroke: '#475569', text: '#0f172a' },
};

export const PLAYER_COLOR_HEX: Record<PlayerColor, { main: string; border: string; light: string }> = {
  red: { main: '#dc2626', border: '#7f1d1d', light: '#fca5a5' },
  blue: { main: '#2563eb', border: '#1e3a8a', light: '#93c5fd' },
  green: { main: '#16a34a', border: '#14532d', light: '#86efac' },
  yellow: { main: '#ca8a04', border: '#713f12', light: '#fde047' },
  black: { main: '#1e293b', border: '#020617', light: '#cbd5e1' },
  purple: { main: '#9333ea', border: '#581c87', light: '#d8b4fe' },
};

interface BoardMapProps {
  map: MapRulesConfig;
  game: GameState;
  activePlayerId: string;
  highlightedCities: Set<string>;
  highlightedRoutes: Set<string>;
  citySelectMode: 'none' | 'station' | 'depot';
  onSelectRoute: (route: RouteDef) => void;
  onSelectCity: (city: CityDef) => void;
}

export const BoardMap: React.FC<BoardMapProps> = ({
  map,
  game,
  activePlayerId,
  highlightedCities,
  highlightedRoutes,
  citySelectMode,
  onSelectRoute,
  onSelectCity,
}) => {
  const cityById = React.useMemo(() => new Map(map.cities.map((c) => [c.id, c])), [map.cities]);
  const playerById = React.useMemo(
    () => new Map(game.players.map((p) => [p.id, p])),
    [game.players],
  );

  const canAct =
    game.phase === 'playing' &&
    game.drawsTakenThisTurn === 0 &&
    !game.warehouseCardPlacedThisTurn &&
    !game.players[game.currentPlayerIndex]?.pendingTickets;

  return (
    <div className="board-container">
      <svg
        viewBox="0 0 1000 700"
        className={`board-svg board-theme-${map.id}`}
        role="img"
        aria-label={`${map.name} Board`}
      >
        <defs>
          <radialGradient id="board-bg-grad" cx="50%" cy="50%" r="70%">
            <stop offset="0%" stopColor="#fef3c7" />
            <stop offset="70%" stopColor="#fde68a" />
            <stop offset="100%" stopColor="#f59e0b" stopOpacity="0.35" />
          </radialGradient>
          <filter id="city-shadow" x="-30%" y="-30%" width="160%" height="160%">
            <feDropShadow dx="0" dy="2" stdDeviation="2" floodColor="#000000" floodOpacity="0.45" />
          </filter>
        </defs>

        {/* Map parchment background & border */}
        <rect x="0" y="0" width="1000" height="700" rx="14" fill="#1e293b" />
        <rect
          x="12"
          y="12"
          width="976"
          height="676"
          rx="10"
          fill="url(#board-bg-grad)"
          stroke="#78350f"
          strokeWidth="3"
        />

        {/* Subtle grid lines for geographic feel */}
        {[150, 300, 450, 600, 750, 850].map((gx) => (
          <line
            key={`gx-${gx}`}
            x1={gx}
            y1="14"
            x2={gx}
            y2="686"
            stroke="#92400e"
            strokeOpacity="0.1"
            strokeDasharray="4 6"
          />
        ))}
        {[140, 280, 420, 560].map((gy) => (
          <line
            key={`gy-${gy}`}
            x1="14"
            y1={gy}
            x2="986"
            y2={gy}
            stroke="#92400e"
            strokeOpacity="0.1"
            strokeDasharray="4 6"
          />
        ))}

        {/* Map watermark title */}
        <text
          x="500"
          y="42"
          textAnchor="middle"
          fontSize="18"
          fontWeight="800"
          fill="#78350f"
          opacity="0.4"
          letterSpacing="3"
        >
          TICKET TO RIDE — {map.name.toUpperCase()}
        </text>

        {/* Routes */}
        <g className="routes-layer">
          {map.routes.map((route) => {
            const c1 = cityById.get(route.from);
            const c2 = cityById.get(route.to);
            if (!c1 || !c2) return null;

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

            const ownerId = game.claimedRoutes[route.id];
            const owner = ownerId ? playerById.get(ownerId) : undefined;
            const isHighlighted = highlightedRoutes.has(route.id);

            const avail =
              !ownerId && canAct
                ? isRouteAvailableForPlayer(game, activePlayerId, route).ok &&
                  getClaimPaymentOptions(game, activePlayerId, route.id).length > 0
                : false;

            // Check if locked by 2-3p double route rule
            let lockedByDouble = false;
            if (!ownerId && route.doubleGroup && game.players.length < map.doubleRouteMinPlayers) {
              lockedByDouble = map.routes.some(
                (r) => r.doubleGroup === route.doubleGroup && Boolean(game.claimedRoutes[r.id]),
              );
            }

            const colorTheme = ROUTE_COLOR_HEX[route.color];
            const angleDeg = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;

            // Compute individual car segments along the route
            const pad = 14;
            const usableDist = Math.max(16, dist - pad * 2);
            const segLen = Math.min(26, usableDist / route.length - 2);
            const segThickness = 8.5;

            return (
              <g
                key={route.id}
                className={`route-group ${avail ? 'route-claimable' : ''} ${owner ? 'route-claimed' : ''} ${lockedByDouble ? 'route-locked' : ''}`}
                onClick={() => {
                  if (!ownerId && !lockedByDouble && citySelectMode === 'none') {
                    onSelectRoute(route);
                  }
                }}
              >
                <title>
                  {`${c1.name} ↔ ${c2.name} (${route.length} ${route.color}${route.isTunnel ? ', Tunnel' : ''}${route.ferryLocomotives ? `, Ferry: ${route.ferryLocomotives} Loco` : ''}${route.mountainX ? `, Mountain: ${route.mountainX}X` : ''})${owner ? ` — Claimed by ${owner.name}` : lockedByDouble ? ' — Closed in 2-3p' : avail ? ' — Click to claim!' : ''}`}
                </title>

                {/* Base track bed */}
                <line
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={isHighlighted ? '#facc15' : route.isTunnel ? '#1e293b' : '#475569'}
                  strokeWidth={isHighlighted ? 14 : route.isTunnel ? 12 : 9.5}
                  strokeDasharray={route.isTunnel ? '5 3' : undefined}
                  strokeLinecap="round"
                  opacity={lockedByDouble ? 0.25 : 0.85}
                />

                {/* Individual train spaces */}
                {Array.from({ length: route.length }).map((_, idx) => {
                  const t = (idx + 0.5) / route.length;
                  const sx = x1 + ((x2 - x1) * (pad + t * usableDist)) / dist;
                  const sy = y1 + ((y2 - y1) * (pad + t * usableDist)) / dist;
                  const isFerrySlot = (route.ferryLocomotives ?? 0) > idx;
                  const isMountainSlot = (route.mountainX ?? 0) > idx;

                  if (owner) {
                    const pCol = PLAYER_COLOR_HEX[owner.color];
                    return (
                      <g key={idx} transform={`translate(${sx}, ${sy}) rotate(${angleDeg})`}>
                        <rect
                          x={-segLen / 2}
                          y={-segThickness / 2 - 1}
                          width={segLen}
                          height={segThickness + 2}
                          rx={3}
                          fill={pCol.main}
                          stroke="#ffffff"
                          strokeWidth={1.5}
                        />
                        <line
                          x1={-segLen / 3}
                          y1={0}
                          x2={segLen / 3}
                          y2={0}
                          stroke={pCol.light}
                          strokeWidth={2}
                          strokeLinecap="round"
                        />
                      </g>
                    );
                  }

                  return (
                    <g key={idx} transform={`translate(${sx}, ${sy}) rotate(${angleDeg})`}>
                      <rect
                        x={-segLen / 2}
                        y={-segThickness / 2}
                        width={segLen}
                        height={segThickness}
                        rx={2}
                        fill={colorTheme.fill}
                        stroke={avail ? '#fef08a' : colorTheme.stroke}
                        strokeWidth={avail ? 1.8 : 1.2}
                        opacity={lockedByDouble ? 0.25 : 0.95}
                      />
                      {isFerrySlot && (
                        <circle
                          cx={0}
                          cy={0}
                          r={3.2}
                          fill="#facc15"
                          stroke="#0f172a"
                          strokeWidth={1}
                        />
                      )}
                      {isMountainSlot && (
                        <text
                          x={0}
                          y={3}
                          textAnchor="middle"
                          fontSize="8"
                          fontWeight="900"
                          fill="#ffffff"
                          stroke="#0f172a"
                          strokeWidth="0.5"
                        >
                          ✕
                        </text>
                      )}
                    </g>
                  );
                })}
              </g>
            );
          })}
        </g>

        {/* Cities */}
        <g className="cities-layer">
          {map.cities.map((city) => {
            const isHighlighted = highlightedCities.has(city.id);
            const stationOwnerId = game.cityStations[city.id];
            const stationOwner = stationOwnerId ? playerById.get(stationOwnerId) : undefined;
            const depotOwnerId = game.cityDepots[city.id];
            const depotOwner = depotOwnerId ? playerById.get(depotOwnerId) : undefined;
            const clickableCity =
              citySelectMode !== 'none' && !stationOwnerId && !depotOwnerId;

            return (
              <g
                key={city.id}
                transform={`translate(${city.x}, ${city.y})`}
                className={`city-node ${clickableCity ? 'city-selectable' : ''}`}
                onClick={() => {
                  if (clickableCity) onSelectCity(city);
                }}
              >
                {isHighlighted && (
                  <circle
                    r="16"
                    fill="none"
                    stroke="#ef4444"
                    strokeWidth="3.5"
                    className="city-pulse-ring"
                  />
                )}

                {city.isCountry ? (
                  <rect
                    x="-28"
                    y="-10"
                    width="56"
                    height="20"
                    rx="6"
                    fill="#dc2626"
                    stroke="#ffffff"
                    strokeWidth="2"
                    filter="url(#city-shadow)"
                  />
                ) : (
                  <circle
                    r={city.isBigCity ? 8.5 : 6.5}
                    fill={city.isBigCity ? '#dc2626' : '#1e293b'}
                    stroke="#ffffff"
                    strokeWidth="2.2"
                    filter="url(#city-shadow)"
                  />
                )}

                {/* Tourist attraction star (New York) */}
                {city.touristAttraction && (
                  <text x="0" y="3.5" textAnchor="middle" fontSize="9" fill="#facc15">
                    ★
                  </text>
                )}

                {/* District number badge (London) */}
                {city.district !== undefined && (
                  <text
                    x="0"
                    y="3"
                    textAnchor="middle"
                    fontSize="8.5"
                    fontWeight="800"
                    fill="#facc15"
                  >
                    {city.district}
                  </text>
                )}

                {/* Built Station marker (Europe) */}
                {stationOwner && (
                  <g transform="translate(10, -10)">
                    <polygon
                      points="0,-8 8,0 6,8 -6,8 -8,0"
                      fill={PLAYER_COLOR_HEX[stationOwner.color].main}
                      stroke="#ffffff"
                      strokeWidth="1.8"
                    />
                    <title>{`${stationOwner.name}'s Station`}</title>
                  </g>
                )}

                {/* Built Depot marker (Europa 1912) */}
                {depotOwner && (
                  <g transform="translate(-11, -10)">
                    <rect
                      x="-6"
                      y="-6"
                      width="12"
                      height="12"
                      rx="2"
                      fill={PLAYER_COLOR_HEX[depotOwner.color].main}
                      stroke="#facc15"
                      strokeWidth="1.8"
                    />
                    <title>{`${depotOwner.name}'s Depot`}</title>
                  </g>
                )}

                {/* City label pill */}
                <g transform={`translate(0, ${city.y < 60 ? 17 : -12})`}>
                  <rect
                    x={-city.name.length * 3.4 - 5}
                    y="-8"
                    width={city.name.length * 6.8 + 10}
                    height="14"
                    rx="4"
                    fill="#0f172a"
                    fillOpacity="0.82"
                    stroke={isHighlighted ? '#facc15' : 'none'}
                    strokeWidth="1.5"
                  />
                  <text
                    x="0"
                    y="2.5"
                    textAnchor="middle"
                    fontSize="9.5"
                    fontWeight="700"
                    fill={isHighlighted ? '#fef08a' : '#f8fafc'}
                  >
                    {city.name}
                  </text>
                </g>
              </g>
            );
          })}
        </g>
      </svg>
    </div>
  );
};
