import React from 'react';
import type {
  CityDef,
  GameState,
  MapRulesConfig,
  PassengerColor,
  PlayerColor,
  RouteDef,
  TrainColor,
} from '@/game/types';
import {
  getAvailableTrackBedsToBuild,
  getClaimPaymentOptions,
  isRouteAvailableForPlayer,
  isRouteClosedByDoubleRule,
} from '@/game/engine';
import { CompassRose, PLAYER_COLOR_HEX, ROUTE_COLOR_HEX } from './svgArt';

// Re-exported for existing imports
export { PLAYER_COLOR_HEX, ROUTE_COLOR_HEX } from './svgArt';

export type CitySelectMode = 'none' | 'station' | 'depot' | 'old-west-start' | 'harbor' | 'tourist-stack';

const W = 1000;
const H = 700;
const SERIF = "Georgia, 'Iowan Old Style', 'Palatino Linotype', 'Times New Roman', serif";
const SEG_THICK = 9;
const TRACK_GAP = 10; // distance between parallel tracks

// Map data uses a 1000×700 space; project it into a safe area inside the frame
// so cities on the edge of the data never sit on the border art.
const SAFE_X = 36;
const SAFE_Y = 36;
const SX = (W - 2 * SAFE_X) / W;
const SY = (H - 2 * SAFE_Y) / H;
const WRAP_LEFT = 26;
const WRAP_RIGHT = W - 26;

interface Pt {
  x: number;
  y: number;
}

interface BoardMapProps {
  map: MapRulesConfig;
  game: GameState;
  activePlayerId: string;
  /** Whether this screen controls the active player (never true for bots or other online seats) */
  interactive: boolean;
  highlightedCities: Set<string>;
  highlightedRoutes: Set<string>;
  citySelectMode: CitySelectMode;
  onSelectRoute: (route: RouteDef) => void;
  onSelectCity: (city: CityDef) => void;
}

/* ------------------------------------------------------------------ */
/* Layout (computed once per map)                                       */
/* ------------------------------------------------------------------ */

interface CityLayout {
  city: CityDef;
  x: number;
  y: number;
  labelX: number;
  labelY: number;
  labelW: number;
}

interface CarSlot {
  x: number;
  y: number;
  angle: number;
}

interface RouteGeom {
  route: RouteDef;
  /** One or two polylines (two for routes that wrap around the board edge) */
  pieces: Pt[][];
  /** SVG path data for glow / shadow / hit area */
  d: string;
  cars: CarSlot[];
  segLen: number;
  /** Badge anchor beside the middle of the route */
  badge: Pt;
  /** Board-edge points where a wrap-around route continues */
  wrapEnds: CarSlot[];
  label: string;
}

interface BoardLayout {
  cities: CityLayout[];
  cityPos: Map<string, Pt>;
  routes: RouteGeom[];
}

const labelWidth = (name: string) => name.length * 6.3 + 12;

function distToSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function distToPolyline(p: Pt, pts: Pt[]): number {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) best = Math.min(best, distToSegment(p, pts[i - 1]!, pts[i]!));
  return best;
}

function quadPoints(a: Pt, c: Pt, b: Pt, n = 18): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    out.push({ x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y });
  }
  return out;
}

/** Shift a polyline sideways by `off` along its local normal. */
function offsetPolyline(pts: Pt[], off: number): Pt[] {
  if (off === 0) return pts;
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)]!;
    const b = pts[Math.min(pts.length - 1, i + 1)]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    return { x: p.x + (-dy / len) * off, y: p.y + (dx / len) * off };
  });
}

function polylineLength(pts: Pt[]): number {
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.y - pts[i - 1]!.y);
  return len;
}

/** Point and heading at distance `d` along a polyline. */
function pointAt(pts: Pt[], d: number): CarSlot {
  let remaining = d;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const seg = Math.hypot(b.x - a.x, b.y - a.y);
    if (remaining <= seg || i === pts.length - 1) {
      const t = seg === 0 ? 0 : Math.min(1, remaining / seg);
      return {
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        angle: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI,
      };
    }
    remaining -= seg;
  }
  const a = pts[0]!;
  return { x: a.x, y: a.y, angle: 0 };
}

/** Evenly place `n` cars along a polyline, keeping `padStart`/`padEnd` clear. */
function placeCars(pts: Pt[], n: number, padStart: number, padEnd: number): { cars: CarSlot[]; usable: number } {
  const len = polylineLength(pts);
  const usable = Math.max(12, len - padStart - padEnd);
  const cars: CarSlot[] = [];
  for (let i = 0; i < n; i++) cars.push(pointAt(pts, padStart + ((i + 0.5) / n) * usable));
  return { cars, usable };
}

const pathD = (pieces: Pt[][]) =>
  pieces
    .map((pts) => pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' '))
    .join(' ');

function placeLabels(cities: { city: CityDef; x: number; y: number }[]): CityLayout[] {
  // Big cities claim their preferred spot first
  const order = [...cities].sort((a, b) => Number(Boolean(b.city.isBigCity)) - Number(Boolean(a.city.isBigCity)));
  const placed: { x: number; y: number; w: number }[] = [];
  const dots = cities.map((c) => ({ x: c.x, y: c.y }));
  const result = new Map<string, CityLayout>();
  for (const c of order) {
    const w = labelWidth(c.city.name);
    const candidates: Pt[] = [
      { x: c.x, y: c.y - 14 },
      { x: c.x, y: c.y + 19 },
      { x: c.x + w / 2 + 11, y: c.y + 3 },
      { x: c.x - w / 2 - 11, y: c.y + 3 },
      { x: c.x, y: c.y - 27 },
      { x: c.x, y: c.y + 32 },
    ];
    const fits = (p: Pt) =>
      p.y > 26 &&
      p.y < H - 22 &&
      p.x - w / 2 > 26 &&
      p.x + w / 2 < W - 26 &&
      placed.every((o) => Math.abs(o.x - p.x) >= (o.w + w) / 2 + 2 || Math.abs(o.y - p.y) >= 15) &&
      dots.every((d) => (d.x === c.x && d.y === c.y) || Math.abs(d.x - p.x) > w / 2 + 6 || Math.abs(d.y - p.y) > 13);
    const spot = candidates.find(fits) ?? candidates[c.y < 60 ? 1 : 0]!;
    placed.push({ x: spot.x, y: spot.y, w });
    result.set(c.city.id, { city: c.city, x: c.x, y: c.y, labelX: spot.x, labelY: spot.y, labelW: w });
  }
  return cities.map((c) => result.get(c.city.id)!);
}

function buildLayout(map: MapRulesConfig): BoardLayout {
  const projected = map.cities.map((city) => ({ city, x: SAFE_X + city.x * SX, y: SAFE_Y + city.y * SY }));
  const cityPos = new Map(projected.map((c) => [c.city.id, { x: c.x, y: c.y }]));
  const cityName = new Map(map.cities.map((c) => [c.id, c.name]));

  // Group parallel routes by city pair; each group shares a center line
  const groups = new Map<string, RouteDef[]>();
  for (const r of map.routes) {
    const key = [r.from, r.to].sort().join('|');
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }

  const routes: RouteGeom[] = [];
  for (const members of groups.values()) {
    const first = members[0]!;
    const a = cityPos.get(first.from);
    const b = cityPos.get(first.to);
    if (!a || !b) continue;
    const others = projected.filter((c) => c.city.id !== first.from && c.city.id !== first.to);

    // Center line: wrap-around, straight, or bowed around cities it would otherwise cross
    let center: Pt[][];
    const wraps = Boolean(first.wrapsAround);
    if (wraps) {
      const [west, east] = a.x <= b.x ? [a, b] : [b, a];
      const span = WRAP_RIGHT - WRAP_LEFT;
      const eastShifted = { x: east.x - span, y: east.y };
      const t = (west.x - WRAP_LEFT) / Math.max(1, west.x - eastShifted.x);
      const yEdge = west.y + (eastShifted.y - west.y) * t;
      center = [
        [west, { x: WRAP_LEFT, y: yEdge }],
        [{ x: WRAP_RIGHT, y: yEdge }, east],
      ];
      // keep pieces in from→to order for the first route
      if (a.x > b.x) center = [center[1]!.slice().reverse(), center[0]!.slice().reverse()];
    } else {
      center = [[a, b]];
      const blocked = (pts: Pt[]) => others.some((c) => distToPolyline(c, pts) < 11);
      if (blocked(center[0]!)) {
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        const nx = -(b.y - a.y) / len;
        const ny = (b.x - a.x) / len;
        let best: Pt[] = center[0]!;
        for (const bend of [22, -22, 34, -34, 48, -48]) {
          const pts = quadPoints(a, { x: mid.x + nx * bend * 2, y: mid.y + ny * bend * 2 }, b);
          best = pts;
          if (!blocked(pts)) break;
        }
        center = [best];
      }
    }

    // Spread parallel tracks evenly around the center line (ordered by their data track index)
    const ordered = [...members].sort((r1, r2) => (r1.trackIndex ?? 0) - (r2.trackIndex ?? 0) || r1.id.localeCompare(r2.id));
    ordered.forEach((route, i) => {
      const off = (i - (ordered.length - 1) / 2) * TRACK_GAP;
      // Reverse geometry for routes listed in the opposite direction, so offsets stay on one side
      const forward = route.from === first.from;
      let pieces = center.map((pts) => offsetPolyline(pts, off));
      if (!forward) pieces = pieces.slice().reverse().map((pts) => pts.slice().reverse());

      let cars: CarSlot[] = [];
      let usable = 0;
      if (pieces.length === 1) {
        const res = placeCars(pieces[0]!, route.length, 14, 14);
        cars = res.cars;
        usable = res.usable;
      } else {
        const l1 = polylineLength(pieces[0]!);
        const l2 = polylineLength(pieces[1]!);
        const n1 = Math.max(1, Math.min(route.length - 1, Math.round((route.length * l1) / (l1 + l2))));
        const r1 = placeCars(pieces[0]!, n1, 14, 6);
        const r2 = placeCars(pieces[1]!, route.length - n1, 6, 14);
        cars = [...r1.cars, ...r2.cars];
        usable = Math.min(r1.usable / n1, r2.usable / (route.length - n1)) * route.length;
      }
      const segLen = Math.max(5, Math.min(26, usable / route.length - 2.5));
      const longest = pieces.reduce((p, q) => (polylineLength(q) > polylineLength(p) ? q : p));
      const midSlot = pointAt(longest, polylineLength(longest) / 2);
      const rad = (midSlot.angle * Math.PI) / 180;
      const badge = { x: midSlot.x - Math.sin(rad) * 11, y: midSlot.y + Math.cos(rad) * 11 };
      const wrapEnds: CarSlot[] = wraps
        ? [pointAt(pieces[0]!, polylineLength(pieces[0]!)), { ...pointAt(pieces[1]!, 0) }]
        : [];

      const extras = [
        route.routeType === 'ship' ? 'Sea route (ships)' : '',
        route.isTunnel ? 'Tunnel' : '',
        route.isSubway ? 'Subway (1 car)' : '',
        route.isBulletTrain ? 'Bullet Train (shared)' : '',
        route.isTrackBed ? 'Track Bed' : '',
        route.ferryLocomotives ? `Ferry: ${route.ferryLocomotives}` : '',
        route.mountainX ? `Mountain: ${route.mountainX}X` : '',
        route.tollCost ? `Toll: ${route.tollCost}` : '',
        route.drawBonusCards ? `Bonus: +${route.drawBonusCards} card` : '',
        route.hasMerchandiseCart ? '+1 Merchandise' : '',
        route.wrapsAround ? 'wraps around the map' : '',
      ]
        .filter(Boolean)
        .join(', ');
      routes.push({
        route,
        pieces,
        d: pathD(pieces),
        cars,
        segLen,
        badge,
        wrapEnds,
        label: `${cityName.get(route.from)} ↔ ${cityName.get(route.to)} (${route.length} ${route.color}${extras ? `, ${extras}` : ''})`,
      });
    });
  }

  return { cities: placeLabels(projected), cityPos, routes };
}

/** Pick the emptiest board corners for the title cartouche and compass rose. */
function pickCorners(cities: Pt[]): { title: Pt; compass: Pt } {
  const candidates = [
    { x: 150, y: 62 },
    { x: W - 150, y: 62 },
    { x: 150, y: H - 52 },
    { x: W - 150, y: H - 52 },
  ];
  const clearance = (p: Pt) => Math.min(...cities.map((c) => Math.hypot((c.x - p.x) / 1.6, c.y - p.y)));
  const ranked = candidates
    .map((p) => ({ p, d: clearance(p) }))
    .sort((a, b) => b.d - a.d)
    .map((r) => r.p);
  const c = ranked[1]!;
  return { title: ranked[0]!, compass: { x: c.x < W / 2 ? 62 : W - 62, y: c.y < H / 2 ? 78 : H - 78 } };
}

/* ------------------------------------------------------------------ */
/* Static board art — rendered once per map on its own layer            */
/* ------------------------------------------------------------------ */

const BoardArt: React.FC<{ map: MapRulesConfig; cities: CityLayout[] }> = React.memo(({ map, cities }) => {
  const { title, compass } = pickCorners(cities);
  const graticuleX = [125, 250, 375, 500, 625, 750, 875];
  const graticuleY = [140, 280, 420, 560];
  const long = map.name.length > 16;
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
        <path d="M-112 -20 H112 L122 0 L112 20 H-112 L-122 0 Z" fill="#f6ecd3" fillOpacity="0.72" stroke="#6b5233" strokeWidth="1.4" />
        <path d="M-104 -14 H104 L111 0 L104 14 H-104 L-111 0 Z" fill="none" stroke="#6b5233" strokeOpacity="0.45" strokeWidth="0.8" />
        <text
          y="5.5"
          textAnchor="middle"
          fontSize={long ? 12.5 : 15}
          fontWeight="700"
          letterSpacing={long ? 1.6 : 2.5}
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
  /** UK Right of Way: a second player sharing the route */
  secondOwnerColor?: PlayerColor;
  secondOwnerName?: string;
  /** Japan: claimed as a shared Bullet Train route */
  sharedBullet: boolean;
  /** France: color of the Track Piece built on this Track Bed */
  builtColor?: TrainColor;
  claimable: boolean;
  /** France: this Track Bed can be built right now */
  buildable: boolean;
  locked: boolean;
  highlighted: boolean;
  onSelect: (route: RouteDef) => void;
}

const RouteView: React.FC<RouteViewProps> = React.memo(
  ({
    geom,
    ownerColor,
    ownerName,
    secondOwnerColor,
    secondOwnerName,
    sharedBullet,
    builtColor,
    claimable,
    buildable,
    locked,
    highlighted,
    onSelect,
  }) => {
    const { route, d, cars, segLen, badge, wrapEnds, label } = geom;
    const claimed = Boolean(ownerColor) || sharedBullet;
    // Only animate claims that happen while the board is on screen (not on reload / new game)
    const claimKey = `${ownerColor ?? ''}|${secondOwnerColor ?? ''}|${sharedBullet}`;
    const claimAtMount = React.useRef(claimKey);
    const animateClaim = claimed && claimKey !== claimAtMount.current;
    const isShip = route.routeType === 'ship';
    const unbuiltBed = Boolean(route.isTrackBed && !builtColor && !claimed);
    const theme = ROUTE_COLOR_HEX[builtColor ?? route.color];
    const half = segLen / 2;
    const carRx = isShip ? SEG_THICK / 2 : 2;

    const status = sharedBullet
      ? ' — Shared Bullet Train'
      : ownerName
        ? ` — Claimed by ${ownerName}${secondOwnerName ? ` & ${secondOwnerName}` : ''}`
        : locked
          ? ' — Closed (double route)'
          : buildable
            ? ' — Click to build a Track Piece'
            : claimable
              ? ' — Click to claim!'
              : '';

    return (
      <g
        className={`route-group ${claimable || buildable ? 'route-claimable' : ''} ${claimed ? 'route-claimed' : ''} ${locked ? 'route-locked' : ''} ${isShip ? 'route-ship' : ''}`}
        onClick={() => {
          if (!locked) onSelect(route);
        }}
      >
        <title>{label + status}</title>

        {/* Glow under claimable / highlighted routes (static — no looping animation) */}
        {(highlighted || ((claimable || buildable) && !claimed)) && (
          <path
            d={d}
            className={highlighted ? 'route-glow route-glow-strong' : buildable ? 'route-glow route-glow-build' : 'route-glow'}
            strokeLinecap="round"
          />
        )}

        {/* Sea lanes get a faint water wake; bullet lines a thin steel rail */}
        {isShip && <path d={d} className="route-sea-lane" />}
        {route.isBulletTrain && <path d={d} className="route-bullet-rail" />}

        {/* Soft ink shadow beneath the cars */}
        <path
          d={d}
          transform="translate(0.8 1.8)"
          fill="none"
          stroke="#3a2c1d"
          strokeOpacity={locked ? 0.06 : 0.16}
          strokeWidth={SEG_THICK + 1}
          strokeLinecap="round"
        />
        {/* Wider transparent hit area so thin routes are easy to click */}
        <path d={d} fill="none" stroke="transparent" strokeWidth={11} />

        {cars.map((s, idx) => {
          const isFerrySlot = (route.ferryLocomotives ?? 0) > idx;
          const isMountainSlot = (route.mountainX ?? 0) > idx;
          return (
            <g key={idx} transform={`translate(${s.x.toFixed(1)} ${s.y.toFixed(1)}) rotate(${s.angle.toFixed(1)})`}>
              {claimed ? (
                <g
                  className={animateClaim ? 'car-drop' : undefined}
                  style={animateClaim ? { animationDelay: `${idx * 55}ms` } : undefined}
                >
                  <rect
                    x={-half}
                    y={-SEG_THICK / 2 - 1}
                    width={segLen}
                    height={SEG_THICK + 2}
                    rx={isShip ? (SEG_THICK + 2) / 2 : 3}
                    fill={sharedBullet ? '#f6f2e7' : PLAYER_COLOR_HEX[ownerColor!].main}
                    stroke={sharedBullet ? '#2f6fd6' : '#f6ecd3'}
                    strokeWidth={sharedBullet ? 1.8 : 1.4}
                  />
                  <rect
                    x={-half + 2.5}
                    y={-2.6}
                    width={Math.max(1, segLen - 5)}
                    height={2.4}
                    rx={1}
                    fill={
                      sharedBullet
                        ? '#2f6fd6'
                        : secondOwnerColor
                          ? PLAYER_COLOR_HEX[secondOwnerColor].main
                          : PLAYER_COLOR_HEX[ownerColor!].light
                    }
                    opacity={0.9}
                  />
                </g>
              ) : (
                <g opacity={locked ? 0.22 : 1}>
                  {(route.isTunnel || route.isSubway) && (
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
                    rx={carRx}
                    fill={unbuiltBed ? '#f3e7cc' : theme.fill}
                    fillOpacity={unbuiltBed ? 0.7 : 1}
                    stroke={claimable || buildable ? '#fff4cc' : unbuiltBed ? '#8a7350' : theme.stroke}
                    strokeWidth={claimable || buildable ? 1.8 : 1.1}
                    strokeDasharray={unbuiltBed ? '2.5 1.8' : undefined}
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

        {/* Wrap-around routes continue off one edge and back in from the other */}
        {wrapEnds.map((e, i) => (
          <g key={`w${i}`} transform={`translate(${e.x.toFixed(1)} ${e.y.toFixed(1)}) rotate(${e.angle.toFixed(1)})`}>
            <path
              d={i === 0 ? 'M-2 -5 L4 0 L-2 5' : 'M-4 -5 L2 0 L-4 5'}
              fill="none"
              stroke="#2c5f93"
              strokeWidth={1.8}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        ))}

        {/* Route perks printed beside the track */}
        {route.drawBonusCards ? (
          <g transform={`translate(${badge.x.toFixed(1)} ${badge.y.toFixed(1)})`} className="route-badge">
            <rect x="-8" y="-6" width="16" height="12" rx="2.5" fill="#24211d" stroke="#f0c674" strokeWidth="1" />
            <text y="3.2" textAnchor="middle" fontSize="8" fontWeight="800" fill="#f0c674">
              +{route.drawBonusCards}
            </text>
          </g>
        ) : null}
        {route.hasMerchandiseCart && (
          <g transform={`translate(${badge.x.toFixed(1)} ${badge.y.toFixed(1)})`} className="route-badge">
            <rect x="-5.5" y="-4.5" width="11" height="9" rx="1.5" fill="#b07a3a" stroke="#3a2c1d" strokeWidth="1" />
            <path d="M-5.5 -0.5 H5.5 M-2 -4.5 V4.5 M2 -4.5 V4.5" stroke="#3a2c1d" strokeWidth="0.8" />
          </g>
        )}
      </g>
    );
  },
);
RouteView.displayName = 'RouteView';

/* ------------------------------------------------------------------ */
/* Cities                                                               */
/* ------------------------------------------------------------------ */

const CONCESSION_RING: Record<string, string> = {
  wales: '#3d8a4a',
  scotland: '#2f6fd6',
  ireland: '#1f9a6f',
  france: '#6a4fc0',
};

interface CityViewProps {
  layout: CityLayout;
  highlighted: boolean;
  selectable: boolean;
  stationColor?: PlayerColor;
  stationOwnerName?: string;
  depotColor?: PlayerColor;
  depotOwnerName?: string;
  harborColor?: PlayerColor;
  harborOwnerName?: string;
  /** Old West: city marker owner */
  markerColor?: PlayerColor;
  hasAlvin: boolean;
  /** Germany: passengers waiting here, as a comma-joined color list (keeps memo stable) */
  passengers: string;
  /** Iberia: Festival cards on this city */
  festivals: number;
  /** San Francisco: Tourist tokens left on this city */
  touristTokens: number;
  /** Poland: next Country card value and cards left */
  countryTop?: number;
  countryLeft: number;
  onSelect: (city: CityDef) => void;
}

const CityView: React.FC<CityViewProps> = React.memo(
  ({
    layout,
    highlighted,
    selectable,
    stationColor,
    stationOwnerName,
    depotColor,
    depotOwnerName,
    harborColor,
    harborOwnerName,
    markerColor,
    hasAlvin,
    passengers,
    festivals,
    touristTokens,
    countryTop,
    countryLeft,
    onSelect,
  }) => {
    const { city, x, y, labelX, labelY, labelW } = layout;
    const isCountry = city.isCountry || city.isDeadEndCountry;
    const concessionRing = city.concession ? CONCESSION_RING[city.concession] : undefined;
    const fill = markerColor
      ? PLAYER_COLOR_HEX[markerColor].main
      : city.isBigCity
        ? '#8c2f22'
        : city.isPort
          ? '#2c5f93'
          : '#2a2118';
    const passengerList = passengers ? (passengers.split(',') as PassengerColor[]) : [];
    const tokens: React.ReactNode[] = [];
    if (passengerList.length > 0) {
      tokens.push(
        <g key="pax">
          <title>{`Passengers: ${passengerList.join(', ')}`}</title>
          {passengerList.map((col, i) => (
            <g key={i} transform={`translate(${i * 6.5} 0)`}>
              <circle r="2.9" cy="-2.6" fill={ROUTE_COLOR_HEX[col].fill} stroke="#2a2118" strokeWidth="0.8" />
              <path d="M-3 3.5 Q0 -1 3 3.5 Z" fill={ROUTE_COLOR_HEX[col].fill} stroke="#2a2118" strokeWidth="0.8" />
            </g>
          ))}
        </g>,
      );
    }
    if (festivals > 0) {
      tokens.push(
        <g key="fest">
          <title>{`${festivals} Festival card${festivals === 1 ? '' : 's'}`}</title>
          <path d="M-4 -5 L4 -5 L4 3 L0 1 L-4 3 Z" fill="#c9443a" stroke="#2a2118" strokeWidth="0.8" />
          <text y="0.6" textAnchor="middle" fontSize="6" fontWeight="800" fill="#f6ecd3">
            {festivals}
          </text>
        </g>,
      );
    }
    if (touristTokens > 0) {
      tokens.push(
        <g key="tour">
          <title>{`${touristTokens} Tourist token${touristTokens === 1 ? '' : 's'} left`}</title>
          <circle r="5" fill="#f0c674" stroke="#5b4630" strokeWidth="1" />
          <text y="2.4" textAnchor="middle" fontSize="6.5" fontWeight="800" fill="#3a2c1d">
            {touristTokens}
          </text>
        </g>,
      );
    }
    if (countryTop !== undefined) {
      tokens.push(
        <g key="ctry">
          <title>{`Country card stack: next card ${countryTop} pts (${countryLeft} left)`}</title>
          <rect x="-7" y="-6" width="14" height="11" rx="2" fill="#f6ecd3" stroke="#5b4630" strokeWidth="1" />
          <text y="2.3" textAnchor="middle" fontSize="7" fontWeight="800" fill="#5b4630">
            {countryTop}
          </text>
        </g>,
      );
    }

    return (
      <g
        transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}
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

        {isCountry ? (
          <g>
            <path d="M-27 -9 H27 L22 0 L27 9 H-27 L-22 0 Z" fill="#3a2c1d" fillOpacity="0.25" transform="translate(1 2)" />
            <path d="M-27 -9 H27 L22 0 L27 9 H-27 L-22 0 Z" fill="#8c2f22" stroke="#f6ecd3" strokeWidth="1.8" />
          </g>
        ) : (
          <g>
            <circle r={city.isBigCity ? 9 : 7} cx="0.8" cy="1.6" fill="#3a2c1d" fillOpacity="0.3" />
            {(city.isBigCity || concessionRing) && (
              <circle
                r="11.5"
                fill="none"
                stroke={concessionRing ?? '#2a2118'}
                strokeWidth={concessionRing ? 2 : 1.1}
              >
                {concessionRing && <title>{`${city.concession} concession`}</title>}
              </circle>
            )}
            <circle r={city.isBigCity || city.isPort ? 8.5 : 6.5} fill={fill} stroke="#f6ecd3" strokeWidth="2.2" />
            {city.isPort && !markerColor ? (
              <path d="M0 -4 V3.5 M-2.5 -1.5 H2.5 M-3.5 1.5 Q0 5.5 3.5 1.5" fill="none" stroke="#f6ecd3" strokeWidth="1.1" strokeLinecap="round" />
            ) : (
              !city.touristAttraction &&
              city.district === undefined && <circle r={city.isBigCity ? 2.6 : 2} fill="#f6ecd3" />
            )}
          </g>
        )}

        {/* Tourist attraction star (New York) */}
        {city.touristAttraction && (
          <path d="m0 -5 1.5 3 3.3.5-2.4 2.3.6 3.3L0 2.5l-3 1.6.6-3.3L-4.8-1.5l3.3-.5z" fill="#f0c674" stroke="#5b4630" strokeWidth="0.5" />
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
            <path d="M-7 -1 L0 -8 L7 -1 V7 H-7 Z" fill={PLAYER_COLOR_HEX[stationColor].main} stroke="#f6ecd3" strokeWidth="1.6" strokeLinejoin="round" />
            <rect x="-2" y="2" width="4" height="5" fill="#f6ecd3" opacity="0.85" />
          </g>
        )}

        {/* Harbor (Rails & Sails): anchor disc in the owner's color */}
        {harborColor && (
          <g transform={`translate(${stationColor ? 11 : 12} ${stationColor ? 6 : -11})`}>
            <title>{`${harborOwnerName}'s Harbor`}</title>
            <circle r="7" fill={PLAYER_COLOR_HEX[harborColor].main} stroke="#f0c674" strokeWidth="1.6" />
            <path d="M0 -3.8 V3.6 M-2.4 -1.6 H2.4 M-3.6 1.4 Q0 5.6 3.6 1.4" fill="none" stroke="#f6ecd3" strokeWidth="1.1" strokeLinecap="round" />
          </g>
        )}

        {/* Depot (Europa 1912): shed in the owner's color with a brass outline */}
        {depotColor && (
          <g transform="translate(-12 -10)">
            <title>{`${depotOwnerName}'s Depot`}</title>
            <path d="M-7 -2 L0 -7 L7 -2 V7 H-7 Z" fill={PLAYER_COLOR_HEX[depotColor].main} stroke="#f0c674" strokeWidth="1.6" strokeLinejoin="round" />
            <path d="M-3.5 7 V2 H3.5 V7" fill="none" stroke="#f0c674" strokeWidth="1.1" />
          </g>
        )}

        {/* Alvin the alien (Old West) */}
        {hasAlvin && (
          <g transform="translate(-13 -11)" className="alvin">
            <title>Alvin the Alien</title>
            <ellipse rx="6" ry="7" fill="#7fc36b" stroke="#2a2118" strokeWidth="1" />
            <ellipse cx="-2.3" cy="-1" rx="1.8" ry="2.6" fill="#1b242a" transform="rotate(-20 -2.3 -1)" />
            <ellipse cx="2.3" cy="-1" rx="1.8" ry="2.6" fill="#1b242a" transform="rotate(20 2.3 -1)" />
          </g>
        )}

        {/* Expansion tokens sitting on the city (passengers, festivals, tourists, country cards) */}
        {tokens.length > 0 && (
          <g transform={`translate(${isCountry ? 32 : 12} ${isCountry ? 0 : 10})`} className="city-tokens">
            {tokens.map((t, i) => (
              <g key={i} transform={`translate(${i * 14} 0)`}>
                {t}
              </g>
            ))}
          </g>
        )}

        {/* City label */}
        <g transform={`translate(${(labelX - x).toFixed(1)} ${(labelY - y).toFixed(1)})`} className="city-label">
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
          <text x="0" y="2.6" textAnchor="middle" fontSize="9.5" fontWeight="700" fill={highlighted ? '#8c2f22' : '#2a2118'} fontFamily={SERIF}>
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
  const layout = React.useMemo(() => buildLayout(map), [map]);
  const playerById = React.useMemo(() => new Map(game.players.map((p) => [p.id, p])), [game.players]);

  // Stable click handlers so memoized routes/cities don't re-render when the parent does
  const latest = React.useRef({ onSelectRoute, onSelectCity, citySelectMode, interactive });
  latest.current = { onSelectRoute, onSelectCity, citySelectMode, interactive };
  const handleRoute = React.useCallback((route: RouteDef) => {
    if (latest.current.interactive && latest.current.citySelectMode === 'none') latest.current.onSelectRoute(route);
  }, []);
  const handleCity = React.useCallback((city: CityDef) => latest.current.onSelectCity(city), []);

  // Which routes the active player can claim or build right now, and which are closed for everyone.
  // Depends only on game state, so hovering tickets never recomputes it.
  const { claimable, buildable, locked } = React.useMemo(() => {
    const claimableSet = new Set<string>();
    const buildableSet = new Set<string>();
    const lockedSet = new Set<string>();
    if (interactive && game.phase === 'france-Place-track') {
      for (const r of getAvailableTrackBedsToBuild(game)) buildableSet.add(r.id);
    }
    const canAct =
      interactive &&
      game.phase === 'playing' &&
      game.drawsTakenThisTurn === 0 &&
      !game.warehouseCardPlacedThisTurn &&
      !game.players[game.currentPlayerIndex]?.pendingTickets;
    for (const r of map.routes) {
      if (!game.claimedRoutes[r.id] && isRouteClosedByDoubleRule(game, r)) {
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
    return { claimable: claimableSet, buildable: buildableSet, locked: lockedSet };
  }, [game, activePlayerId, map, interactive]);

  const bulletSet = React.useMemo(() => new Set(game.claimedBulletRoutes ?? []), [game.claimedBulletRoutes]);

  return (
    <div className="board-container">
      <div className="board-frame">
        <BoardArt map={map} cities={layout.cities} />
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className={`board-svg board-live board-theme-${map.id} ${citySelectMode !== 'none' ? 'selecting-city' : ''} ${interactive ? '' : 'board-readonly'}`}
          role="img"
          aria-label={`${map.name} Board`}
        >
          <g className="routes-layer">
            {layout.routes.map((g) => {
              const id = g.route.id;
              const owner = playerById.get(game.claimedRoutes[id] ?? '');
              const second = playerById.get(game.secondClaimedRoutes?.[id] ?? '');
              return (
                <RouteView
                  key={id}
                  geom={g}
                  ownerColor={owner?.color}
                  ownerName={owner?.name}
                  secondOwnerColor={second?.color}
                  secondOwnerName={second?.name}
                  sharedBullet={bulletSet.has(id)}
                  builtColor={g.route.isTrackBed ? game.builtTracks?.[id] : undefined}
                  claimable={claimable.has(id)}
                  buildable={buildable.has(id)}
                  locked={locked.has(id)}
                  highlighted={highlightedRoutes.has(id)}
                  onSelect={handleRoute}
                />
              );
            })}
          </g>

          <g className="cities-layer">
            {layout.cities.map((cl) => {
              const id = cl.city.id;
              const stationOwner = playerById.get(game.cityStations[id] ?? '');
              const depotOwner = playerById.get(game.cityDepots[id] ?? '');
              const harborOwner = playerById.get(game.cityHarbors?.[id] ?? '');
              const markerOwner = playerById.get(game.cityMarkers?.[id] ?? '');
              const festivalKey = cl.city.sharedFestivalGroup ?? id;
              const countryStack = game.polandCountryStacks?.[id];
              const occupiedForPiece =
                ((citySelectMode === 'station' || citySelectMode === 'depot') && Boolean(stationOwner || depotOwner)) ||
                (citySelectMode === 'tourist-stack' && Boolean(game.sfStackSymbols?.[id])) ||
                (citySelectMode === 'harbor' && (!cl.city.isPort || Boolean(harborOwner)));
              return (
                <CityView
                  key={id}
                  layout={cl}
                  highlighted={highlightedCities.has(id)}
                  selectable={citySelectMode !== 'none' && !occupiedForPiece}
                  stationColor={stationOwner?.color}
                  stationOwnerName={stationOwner?.name}
                  depotColor={depotOwner?.color}
                  depotOwnerName={depotOwner?.name}
                  harborColor={harborOwner?.color}
                  harborOwnerName={harborOwner?.name}
                  markerColor={markerOwner?.color}
                  hasAlvin={game.alvinCity === id}
                  passengers={(game.cityPassengers?.[id] ?? []).join(',')}
                  festivals={game.cityFestivals?.[festivalKey] ?? 0}
                  touristTokens={game.sfTouristStacks?.[id] ?? 0}
                  countryTop={countryStack && countryStack.length > 0 ? countryStack[0] : undefined}
                  countryLeft={countryStack?.length ?? 0}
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
