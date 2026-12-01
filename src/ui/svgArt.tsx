// Shared art assets: palette, line icons, train card faces, brand mark, compass rose,
// and map thumbnails. Everything is inline SVG/CSS (no image downloads) and uses
// `currentColor` where possible so one asset can be re-tinted anywhere in the UI.

import React from 'react';
import type { CardColor, MapRulesConfig, PlayerColor, RouteColor } from '@/game/types';

/* ------------------------------------------------------------------ */
/* Palette                                                             */
/* ------------------------------------------------------------------ */

/** Route & train card colors: distinct hues, slightly aged to sit on the parchment board. */
export const ROUTE_COLOR_HEX: Record<RouteColor, { fill: string; stroke: string; text: string }> = {
  purple: { fill: '#9a5cc6', stroke: '#4e2470', text: '#ffffff' },
  blue: { fill: '#3a78c9', stroke: '#1b3f73', text: '#ffffff' },
  orange: { fill: '#e57a2c', stroke: '#8a3e10', text: '#ffffff' },
  white: { fill: '#f6f2e7', stroke: '#6f6656', text: '#2a241b' },
  green: { fill: '#4d9e57', stroke: '#22552a', text: '#ffffff' },
  yellow: { fill: '#e8b93a', stroke: '#8a6510', text: '#2a241b' },
  black: { fill: '#2f3337', stroke: '#0d0f11', text: '#ffffff' },
  red: { fill: '#cc4336', stroke: '#741d15', text: '#ffffff' },
  gray: { fill: '#a39f93', stroke: '#5e5a50', text: '#2a241b' },
};

export const PLAYER_COLOR_HEX: Record<PlayerColor, { main: string; border: string; light: string }> = {
  red: { main: '#d63a2e', border: '#7a1a12', light: '#f6a79e' },
  blue: { main: '#2f6fd6', border: '#173a78', light: '#a8c6f5' },
  green: { main: '#2e9a4a', border: '#145226', light: '#9fdcae' },
  yellow: { main: '#d9a313', border: '#6e5106', light: '#f7dc85' },
  black: { main: '#30363c', border: '#0b0d0f', light: '#c9d0d6' },
  purple: { main: '#8f45d1', border: '#4a1f75', light: '#d6b5f2' },
};

/* ------------------------------------------------------------------ */
/* Icons                                                               */
/* ------------------------------------------------------------------ */

export type IconName =
  | 'loco'
  | 'train'
  | 'ticket'
  | 'station'
  | 'depot'
  | 'warehouse'
  | 'cards'
  | 'bot'
  | 'user'
  | 'mountain'
  | 'ferry'
  | 'tunnel'
  | 'star'
  | 'flag'
  | 'trophy'
  | 'crown'
  | 'globe'
  | 'book'
  | 'undo'
  | 'bolt'
  | 'warning'
  | 'check'
  | 'close'
  | 'copy'
  | 'exit'
  | 'chat'
  | 'route'
  | 'map'
  | 'eye'
  | 'ship'
  | 'gear'
  | 'coin'
  | 'meeple'
  | 'cart'
  | 'medal'
  | 'subway'
  | 'bullet'
  | 'sun'
  | 'palm'
  | 'swap'
  | 'stop';

const ICON_PATHS: Record<IconName, React.ReactNode> = {
  loco: (
    <>
      <path d="M3 15v-4.5A1.5 1.5 0 0 1 4.5 9H14v6" />
      <path d="M14 15V6h6v9" />
      <path d="M5.5 9V5.5H8V9" />
      <path d="M2 15h20" />
      <circle cx="6.5" cy="18" r="2" />
      <circle cx="11.5" cy="18" r="2" />
      <circle cx="17.5" cy="18" r="2" />
      <rect x="15.6" y="7.6" width="2.8" height="2.6" fill="currentColor" stroke="none" />
    </>
  ),
  train: (
    <>
      <rect x="3" y="7" width="18" height="9" rx="2" />
      <path d="M6 10h3v2.5H6zM10.5 10h3v2.5h-3zM15 10h3v2.5h-3z" fill="currentColor" stroke="none" />
      <path d="M1.5 13.5H3M21 13.5h1.5" />
      <circle cx="7.5" cy="18.5" r="1.6" />
      <circle cx="16.5" cy="18.5" r="1.6" />
    </>
  ),
  ticket: (
    <>
      <path d="M3 7.5A1.5 1.5 0 0 1 4.5 6h15A1.5 1.5 0 0 1 21 7.5v2a2.5 2.5 0 0 0 0 5v2a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 16.5v-2a2.5 2.5 0 0 0 0-5z" />
      <path d="M9 6.5v11" strokeDasharray="1.5 2" />
    </>
  ),
  station: (
    <>
      <path d="M3 11 12 4l9 7" />
      <path d="M5 10v10h14V10" />
      <path d="M10 20v-5h4v5" />
      <circle cx="12" cy="10.5" r="1.6" />
    </>
  ),
  depot: (
    <>
      <path d="M3 10 12 5l9 5v10H3z" />
      <path d="M7.5 20v-6.5h9V20" />
      <path d="M7.5 16.5h9" />
    </>
  ),
  warehouse: (
    <>
      <path d="M4 8 12 4l8 4v8l-8 4-8-4z" />
      <path d="M4 8l8 4 8-4M12 12v8" />
    </>
  ),
  cards: (
    <>
      <rect x="4" y="6" width="10" height="14" rx="1.5" transform="rotate(-10 9 13)" />
      <rect x="10" y="4" width="10" height="14" rx="1.5" transform="rotate(8 15 11)" />
    </>
  ),
  bot: (
    <>
      <rect x="5" y="8" width="14" height="11" rx="3" />
      <path d="M12 4.8V8" />
      <circle cx="12" cy="4" r="1" />
      <circle cx="9.5" cy="13" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="14.5" cy="13" r="1.3" fill="currentColor" stroke="none" />
      <path d="M9.5 16.3h5" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8.5" r="3.5" />
      <path d="M5 20a7 7 0 0 1 14 0" />
    </>
  ),
  mountain: (
    <>
      <path d="M2.5 19 9 8l3.5 6 2.5-4 6.5 9z" />
      <path d="M7.4 10.8 9 12.5l1.4-1.6" />
    </>
  ),
  ferry: (
    <>
      <circle cx="12" cy="5.5" r="2" />
      <path d="M12 7.5V20M8 11h8" />
      <path d="M4.5 13.5a7.5 7.5 0 0 0 15 0" />
    </>
  ),
  tunnel: (
    <>
      <path d="M3 20v-8a9 9 0 0 1 18 0v8" />
      <path d="M7.5 20v-7a4.5 4.5 0 0 1 9 0v7" />
    </>
  ),
  star: (
    <path d="m12 3.5 2.6 5.3 5.9.9-4.25 4.1 1 5.8L12 16.9l-5.25 2.75 1-5.8L3.5 9.7l5.9-.9z" />
  ),
  flag: (
    <>
      <path d="M5 21V4" />
      <path d="M5 4h13l-2.5 4L18 12H5" />
    </>
  ),
  trophy: (
    <>
      <path d="M8 4h8v5a4 4 0 0 1-8 0z" />
      <path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4" />
      <path d="M12 13v4M8.5 20h7M9.5 17h5" />
    </>
  ),
  crown: (
    <>
      <path d="M4 17 3 7l5 4 4-6 4 6 5-4-1 10z" />
      <path d="M4.5 20h15" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17" />
      <path d="M12 3.5a13 13 0 0 1 0 17 13 13 0 0 1 0-17" />
    </>
  ),
  book: (
    <>
      <path d="M3 5.5c3-1.3 6-1.3 9 .5v14c-3-1.8-6-1.8-9-.5z" />
      <path d="M21 5.5c-3-1.3-6-1.3-9 .5v14c3-1.8 6-1.8 9-.5z" />
    </>
  ),
  undo: (
    <>
      <path d="M9 6.5 4.5 11 9 15.5" />
      <path d="M5 11h8.5a5 5 0 0 1 0 10H11" />
    </>
  ),
  bolt: <path d="M13 3 5 13.5h6L10 21l8-10.5h-6z" />,
  warning: (
    <>
      <path d="M12 4 2.5 20h19z" />
      <path d="M12 10v4.5" />
      <circle cx="12" cy="17.3" r=".9" fill="currentColor" stroke="none" />
    </>
  ),
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  copy: (
    <>
      <rect x="8" y="8" width="11" height="12" rx="2" />
      <path d="M5 16V5.5A1.5 1.5 0 0 1 6.5 4H15" />
    </>
  ),
  exit: (
    <>
      <path d="M14 4h4.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H14" />
      <path d="M10 8l-4 4 4 4M6 12h9" />
    </>
  ),
  chat: (
    <path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 4v-4h-1A.5.5 0 0 1 4 15.5z" />
  ),
  route: (
    <>
      <circle cx="5.5" cy="17.5" r="2" />
      <circle cx="18.5" cy="6.5" r="2" />
      <path d="M7.3 16.3 16.7 7.7" strokeDasharray="2.2 2" />
    </>
  ),
  map: (
    <>
      <path d="M3 6.5 8.5 4l7 2.5L21 4v13.5L15.5 20l-7-2.5L3 20z" />
      <path d="M8.5 4v13.5M15.5 6.5V20" />
    </>
  ),
  eye: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="2.8" />
    </>
  ),
  ship: (
    <>
      <path d="M3 14h18l-2.5 4.5a2 2 0 0 1-1.8 1H7.3a2 2 0 0 1-1.8-1z" />
      <path d="M12 14V4l6 7h-6" />
      <path d="M12 6 7.5 11H12" />
    </>
  ),
  gear: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8" />
    </>
  ),
  coin: (
    <>
      <ellipse cx="12" cy="12" rx="8" ry="8" />
      <ellipse cx="12" cy="12" rx="4.5" ry="4.5" />
    </>
  ),
  meeple: (
    <path d="M12 3.5a3 3 0 0 1 3 3c0 1-.4 1.8-1 2.3 2.8.6 6 1.8 6 3.7 0 1-1 1.5-2.5 1.5H16l2 6h-4l-2-3-2 3H6l2-6H6.5C5 14 4 13.5 4 12.5c0-1.9 3.2-3.1 6-3.7-.6-.5-1-1.3-1-2.3a3 3 0 0 1 3-3z" />
  ),
  cart: (
    <>
      <path d="M4 7h16l-1.5 7.5H5.5z" />
      <path d="M4 7 3 4H1.5M9 7v7.5M14.5 7v7.5" />
      <circle cx="7.5" cy="18.5" r="1.6" />
      <circle cx="16.5" cy="18.5" r="1.6" />
    </>
  ),
  medal: (
    <>
      <path d="M8 3h8l-2 6h-4z" />
      <circle cx="12" cy="15" r="5.5" />
      <path d="m12 12.3.9 1.8 2 .3-1.45 1.4.35 2L12 16.9l-1.8.9.35-2L9.1 14.4l2-.3z" />
    </>
  ),
  subway: (
    <>
      <rect x="5" y="3.5" width="14" height="14" rx="3.5" />
      <path d="M5 11h14M8.5 21 10 17.5M15.5 21 14 17.5" />
      <circle cx="9" cy="14.3" r="1" fill="currentColor" stroke="none" />
      <circle cx="15" cy="14.3" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  bullet: (
    <>
      <path d="M2.5 16h14.5a4.5 4.5 0 0 0 0-9H9C5.5 7 3 10 2.5 16z" />
      <path d="M2.5 19.5h19M12 7v4h7.5" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="10" r="3.6" />
      <path d="M12 2.5V4M12 16v1.5M4.5 10H6M18 10h1.5M6.7 4.7l1 1M16.3 4.7l-1 1" />
      <path d="M2.5 20c3-2.6 6-3.5 9.5-3.5s6.5.9 9.5 3.5" />
    </>
  ),
  palm: (
    <>
      <path d="M12 21c0-5 .5-8.5 2-11" />
      <path d="M14 10c-1.5-3-4.5-4-8-3.5 2.2 1 3.6 2.2 4.4 3.8M14 10c1-3 4-4.5 7.5-4-2.3.8-3.8 2-4.6 3.7M14 10c-3 0-5.5 1.5-7 4.5M14 10c2.8.3 5 2 6.3 4.8" />
    </>
  ),
  swap: (
    <>
      <path d="M4 8h14l-3.5-3.5M20 16H6l3.5 3.5" />
    </>
  ),
  stop: <rect x="6" y="6" width="12" height="12" rx="2" />,
};

export const Icon: React.FC<{
  name: IconName;
  size?: number;
  className?: string;
  title?: string;
  strokeWidth?: number;
}> = React.memo(({ name, size = 16, className, title, strokeWidth = 1.8 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={`icon ${className ?? ''}`}
    aria-hidden={title ? undefined : true}
    role={title ? 'img' : undefined}
  >
    {title && <title>{title}</title>}
    {ICON_PATHS[name]}
  </svg>
));
Icon.displayName = 'Icon';

/* ------------------------------------------------------------------ */
/* Train card face (hand, market, tunnel reveals, deck, flight ghost)  */
/* ------------------------------------------------------------------ */

/** Inline CSS variables that tint a `.tcard` for a given card color. */
export function trainCardStyle(color: CardColor): React.CSSProperties {
  if (color === 'locomotive') {
    return { '--card-bg': '#24211d', '--card-ink': '#f6ecd3' } as React.CSSProperties;
  }
  const c = ROUTE_COLOR_HEX[color];
  return { '--card-bg': c.fill, '--card-ink': c.text } as React.CSSProperties;
}

/** The art inside a train card: carriage (or locomotive) icon with a color band. */
export const TrainCardArt: React.FC<{ color: CardColor; iconSize?: number }> = React.memo(
  ({ color, iconSize = 22 }) => (
    <>
      <span className={`tcard-band ${color === 'locomotive' ? 'loco' : ''}`} />
      <Icon name={color === 'locomotive' ? 'loco' : 'train'} size={iconSize} className="tcard-icon" />
    </>
  ),
);
TrainCardArt.displayName = 'TrainCardArt';

/** Card back used for the draw pile. */
export const CardBack: React.FC<{ className?: string }> = React.memo(({ className }) => (
  <span className={`tcard tcard-back ${className ?? ''}`}>
    <Icon name="loco" size={20} className="tcard-icon" />
  </span>
));
CardBack.displayName = 'CardBack';

/* ------------------------------------------------------------------ */
/* Brand mark & compass rose                                           */
/* ------------------------------------------------------------------ */

/** Brass medallion with a locomotive — used in the menu header, top bar, and favicon. */
export const BrandMark: React.FC<{ size?: number }> = React.memo(({ size = 32 }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" className="brand-mark" aria-hidden>
    <circle cx="32" cy="32" r="30" fill="#1b242a" stroke="#d4a24c" strokeWidth="3" />
    <circle cx="32" cy="32" r="24.5" fill="none" stroke="#d4a24c" strokeOpacity="0.45" strokeWidth="1.2" />
    <g
      transform="translate(12 11) scale(1.68)"
      fill="none"
      stroke="#f0c674"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {ICON_PATHS.loco}
    </g>
  </svg>
));
BrandMark.displayName = 'BrandMark';

/** Engraved compass rose drawn in board units (centered on 0,0). */
export const CompassRose: React.FC<{ r?: number }> = ({ r = 34 }) => {
  const s = r / 34;
  return (
    <g className="compass-rose" transform={`scale(${s})`}>
      <circle r="31" fill="none" stroke="#6b5233" strokeWidth="1.2" />
      <circle r="26" fill="none" stroke="#6b5233" strokeWidth="0.6" strokeDasharray="1.5 2.5" />
      {/* Diagonal points */}
      <g fill="#b99a66" stroke="#6b5233" strokeWidth="0.6">
        {[45, 135, 225, 315].map((a) => (
          <path key={a} d="M0 -20 L4 -4 L0 0 L-4 -4 Z" transform={`rotate(${a})`} />
        ))}
      </g>
      {/* Cardinal points: half shaded for an engraved look */}
      {[0, 90, 180, 270].map((a) => (
        <g key={a} transform={`rotate(${a})`} stroke="#5b4630" strokeWidth="0.7">
          <path d="M0 -30 L5.5 -5 L0 0 Z" fill="#5b4630" />
          <path d="M0 -30 L-5.5 -5 L0 0 Z" fill="#efe2c4" />
        </g>
      ))}
      <circle r="2.6" fill="#efe2c4" stroke="#5b4630" strokeWidth="0.8" />
      <text
        y="-35"
        textAnchor="middle"
        fontSize="10"
        fontWeight="700"
        fill="#5b4630"
        fontFamily="Georgia, 'Times New Roman', serif"
      >
        N
      </text>
    </g>
  );
};

/* ------------------------------------------------------------------ */
/* Map thumbnail (menu map picker) — reuses the real board geometry     */
/* ------------------------------------------------------------------ */

export const MapThumbnail: React.FC<{ map: MapRulesConfig }> = React.memo(({ map }) => {
  const cityById = new Map(map.cities.map((c) => [c.id, c]));
  return (
    <svg viewBox="0 0 1000 700" className="map-thumb" aria-hidden>
      <rect x="0" y="0" width="1000" height="700" rx="40" className="map-thumb-paper" />
      <g strokeLinecap="round" strokeWidth="9" opacity="0.9">
        {map.routes.map((r) => {
          if ((r.trackIndex ?? 0) > 0) return null; // one stroke per city pair is enough at this size
          const a = cityById.get(r.from);
          const b = cityById.get(r.to);
          if (!a || !b) return null;
          return (
            <line
              key={r.id}
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              stroke={ROUTE_COLOR_HEX[r.color].fill}
            />
          );
        })}
      </g>
      <g fill="#2a2118" stroke="#f6ecd3" strokeWidth="4">
        {map.cities.map((c) => (
          <circle key={c.id} cx={c.x} cy={c.y} r={c.isBigCity || c.isCountry ? 15 : 10} />
        ))}
      </g>
    </svg>
  );
});
MapThumbnail.displayName = 'MapThumbnail';
