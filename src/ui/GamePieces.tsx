// Small game-screen pieces that own their one-shot animations (pulses, flips, stamps),
// so the big GameScreen tree never re-renders just to animate.

import React from 'react';
import type { CardColor, PlayerState, TerrainType, TrainColor } from '@/game/types';
import { flyArmedCardTo, useChangeAnimation, useValuePulse } from './fx';
import { Icon, PLAYER_COLOR_HEX, TrainCardArt, trainCardStyle } from './svgArt';

/** Short name printed on card faces (the long one doesn't fit on a card). */
const faceLabel = (color: CardColor) => (color === 'locomotive' ? 'Wild' : CARD_LABELS[color]);

export const CARD_LABELS: Record<CardColor, string> = {
  purple: 'Purple',
  blue: 'Blue',
  orange: 'Orange',
  white: 'White',
  green: 'Green',
  yellow: 'Yellow',
  black: 'Black',
  red: 'Red',
  locomotive: 'Wild / Loco',
};

/** A card in the viewing player's hand: pulses when the count changes and catches drawn-card flights. */
export const HandCard: React.FC<{ color: CardColor; count: number; harbor?: number }> = ({ color, count, harbor }) => {
  const ref = useValuePulse<HTMLDivElement>(count);
  const prev = React.useRef(count);
  React.useEffect(() => {
    if (count > prev.current) flyArmedCardTo(ref.current, color);
    prev.current = count;
  }, [count, color, ref]);

  return (
    <div
      ref={ref}
      className={`tcard tcard-hand ${color === 'locomotive' ? 'is-loco' : ''} ${count === 0 ? 'empty' : ''}`}
      style={trainCardStyle(color)}
      title={`${CARD_LABELS[color]} × ${count}`}
    >
      <TrainCardArt color={color} iconSize={20} />
      <span className="chip-name">{faceLabel(color)}</span>
      <span className="chip-count">×{count}</span>
      {harbor ? (
        <span className="tcard-corner" title={`${harbor} with the harbor symbol`}>
          <Icon name="ferry" size={9} strokeWidth={2.4} />
          {harbor}
        </span>
      ) : null}
    </div>
  );
};

/** Rails & Sails: a color's Ship cards in hand (single and double ships). */
export const ShipHandCard: React.FC<{ color: TrainColor; single: number; double: number }> = ({ color, single, double }) => {
  const ref = useValuePulse<HTMLDivElement>(single + double * 10);
  return (
    <div
      ref={ref}
      className={`tcard tcard-hand tcard-ship ${single + double === 0 ? 'empty' : ''}`}
      style={trainCardStyle(color)}
      title={`${CARD_LABELS[color]} ships: ${single} single, ${double} double`}
    >
      <span className="tcard-band" />
      <Icon name="ship" size={18} className="tcard-icon" />
      <span className="chip-name">{CARD_LABELS[color]}</span>
      <span className="chip-count ship-count">
        {single}
        <small>×1</small> {double}
        <small>×2</small>
      </span>
    </div>
  );
};

/** Rails & Sails: a face-up Ship card (flips in when its slot is refilled). */
export const FaceUpShipCard: React.FC<{
  color: TrainColor;
  double: boolean;
  disabled: boolean;
  onDraw: (el: HTMLButtonElement) => void;
}> = ({ color, double, disabled, onDraw }) => {
  const ref = useChangeAnimation<HTMLButtonElement>(`${color}:${double}`, FLIP_IN, 300);
  return (
    <button
      ref={ref}
      className="tcard faceup-card-btn tcard-ship"
      style={trainCardStyle(color)}
      disabled={disabled}
      onClick={(e) => onDraw(e.currentTarget)}
    >
      <span className="tcard-band" />
      <Icon name="ship" size={20} className="tcard-icon" />
      <span className="fu-color">{CARD_LABELS[color]}</span>
      <span className="fu-badge">{double ? '2 Ships' : '1 Ship'}</span>
    </button>
  );
};

const TERRAIN_STYLE: Record<TerrainType, { bg: string; icon: 'sun' | 'palm' | 'mountain'; label: string }> = {
  desert: { bg: '#c9903a', icon: 'sun', label: 'Desert' },
  jungle: { bg: '#3f7d45', icon: 'palm', label: 'Jungle' },
  mountain: { bg: '#6d6a63', icon: 'mountain', label: 'Mountain' },
};

/** Heart of Africa Terrain card (face-up market slot, or the blind deck when `terrain` is omitted). */
export const TerrainCard: React.FC<{
  terrain?: TerrainType;
  count?: number;
  disabled?: boolean;
  onDraw?: () => void;
}> = ({ terrain, count, disabled, onDraw }) => {
  const st = terrain ? TERRAIN_STYLE[terrain] : null;
  const ref = useChangeAnimation<HTMLButtonElement>(terrain ?? 'deck', FLIP_IN, 300);
  const style = { '--card-bg': st?.bg ?? '#1b242a', '--card-ink': st ? '#fff8ea' : '#f0c674' } as React.CSSProperties;
  return (
    <button
      ref={ref}
      className={`tcard faceup-card-btn tcard-terrain ${terrain ? '' : 'tcard-back'}`}
      style={style}
      disabled={disabled}
      onClick={onDraw}
    >
      <Icon name={st?.icon ?? 'map'} size={20} className="tcard-icon" />
      <span className="fu-color">{st?.label ?? 'Terrain deck'}</span>
      {count !== undefined && <span className="fu-badge">{count} left</span>}
    </button>
  );
};

// Transform-only so disabled (dimmed) cards don't flash to full opacity mid-flip
const FLIP_IN: Keyframe[] = [
  { transform: 'perspective(400px) rotateY(80deg) scale(0.92)' },
  { transform: 'perspective(400px) rotateY(0deg) scale(1)' },
];

/** One of the 5 face-up market cards; flips in whenever its slot is refilled with a new color. */
export const FaceUpCard: React.FC<{
  color: CardColor;
  disabled: boolean;
  showTwoDrawBadge: boolean;
  onDraw: (el: HTMLButtonElement) => void;
}> = ({ color, disabled, showTwoDrawBadge, onDraw }) => {
  const ref = useChangeAnimation<HTMLButtonElement>(color, FLIP_IN, 300);
  return (
    <button
      ref={ref}
      className={`tcard faceup-card-btn ${color === 'locomotive' ? 'is-loco' : ''}`}
      style={trainCardStyle(color)}
      disabled={disabled}
      onClick={(e) => onDraw(e.currentTarget)}
    >
      <TrainCardArt color={color} iconSize={22} />
      <span className="fu-color">{faceLabel(color)}</span>
      {showTwoDrawBadge && <span className="fu-badge">Costs 2 draws</span>}
    </button>
  );
};

/** Compact train card used in tunnel reveals (deals in with a staggered flip). */
export const RevealCard: React.FC<{ color: CardColor; index: number }> = ({ color, index }) => (
  <span
    className={`tcard tcard-mini reveal-card ${color === 'locomotive' ? 'is-loco' : ''}`}
    style={{ ...trainCardStyle(color), animationDelay: `${index * 120}ms` }}
    title={CARD_LABELS[color]}
  >
    <TrainCardArt color={color} iconSize={14} />
    <span className="mini-label">{faceLabel(color)}</span>
  </span>
);

/** Destination ticket stub in the bottom bar; stamps its check mark when the ticket becomes complete. */
export const TicketStub: React.FC<{
  name: string;
  points: number;
  completed: boolean;
  onHover: (hovering: boolean) => void;
}> = ({ name, points, completed, onHover }) => {
  const stampRef = useChangeAnimation<HTMLSpanElement>(
    completed,
    [
      { transform: 'scale(1.9) rotate(-18deg)', opacity: 0 },
      { transform: 'scale(0.92) rotate(4deg)', opacity: 1, offset: 0.7 },
      { transform: 'scale(1) rotate(0deg)', opacity: 1 },
    ],
    420,
  );
  return (
    <div
      className={`ticket-pill ${completed ? 'completed' : 'incomplete'}`}
      onMouseEnter={() => onHover(true)}
      onMouseLeave={() => onHover(false)}
    >
      <span ref={stampRef} className="ticket-status-icon">
        {completed ? <Icon name="check" size={12} strokeWidth={2.6} /> : null}
      </span>
      <span className="ticket-cities">{name}</span>
      <span className="ticket-points">{completed ? `+${points}` : `±${points}`}</span>
    </div>
  );
};

/** Player standings row: score and hand size pulse when they change. */
export const PlayerRow: React.FC<{
  player: PlayerState;
  isTurn: boolean;
  handCount: number;
  pieceName: string;
  children?: React.ReactNode;
}> = ({ player, isTurn, handCount, pieceName, children }) => {
  const scoreRef = useValuePulse<HTMLSpanElement>(player.score);
  const handRef = useValuePulse<HTMLSpanElement>(handCount);
  const pCol = PLAYER_COLOR_HEX[player.color];
  return (
    <div
      className={`player-row ${isTurn ? 'active-turn' : ''}`}
      style={{ '--player-color': pCol.main, '--player-light': pCol.light } as React.CSSProperties}
    >
      <div className="player-row-top">
        <span className="player-name">
          {isTurn && <span className="turn-marker" aria-label="Current turn" />}
          {player.name}
          {player.isAI && <Icon name="bot" size={14} className="muted-icon" title="Bot" />}
        </span>
        <span ref={scoreRef} className="player-score">
          {player.score} pts
        </span>
      </div>
      <div className="player-stats-line">
        <span>
          <Icon name="train" size={13} /> {player.trainsRemaining} {pieceName.toLowerCase()}
        </span>
        <span ref={handRef} title="Cards in hand">
          <Icon name="cards" size={13} /> {handCount}
        </span>
        <span title="Destination tickets">
          <Icon name="ticket" size={13} /> {player.tickets.length}
        </span>
        {children}
      </div>
    </div>
  );
};
