// Full-screen dialogs: the UK Technology shop and the end-of-game scoreboard.

import React, { useState } from 'react';
import type { CardColor, GameState, MapRulesConfig, PlayerState, ScoreBreakdown, UkTechId } from '@/game/types';
import { ALL_CARD_COLORS } from '@/game/engine';
import { UK_TECHNOLOGIES } from '@/game/maps/uk';
import { CARD_LABELS } from './GamePieces';
import { Icon, PLAYER_COLOR_HEX } from './svgArt';

type Variant = MapRulesConfig['variants'][number];

/* ------------------------------------------------------------------ */
/* United Kingdom: Technology shop                                     */
/* ------------------------------------------------------------------ */

export const UkTechModal: React.FC<{
  game: GameState;
  variant: Variant;
  player: PlayerState;
  onBuy: (techId: UkTechId, cardsUsed: Partial<Record<CardColor, number>>) => void;
  onClose: () => void;
}> = ({ game, variant, player, onBuy, onClose }) => {
  const [paying, setPaying] = useState<UkTechId | null>(null);
  const [cards, setCards] = useState<Partial<Record<CardColor, number>>>({});
  const rate = player.technologies.includes('booster') ? 3 : 4;
  const techs = UK_TECHNOLOGIES.filter((t) => !t.isAdvanced || variant.ukAdvancedTechnologies);
  const effectiveLocos = (c: Partial<Record<CardColor, number>>) => {
    const others = ALL_CARD_COLORS.filter((k) => k !== 'locomotive').reduce((s, k) => s + (c[k] ?? 0), 0);
    return (c.locomotive ?? 0) + Math.floor(others / rate);
  };
  const handLocos = player.hand.locomotive ?? 0;
  const handTotalCards = ALL_CARD_COLORS.reduce((s, k) => s + (player.hand[k] ?? 0), 0);

  const reasonUnavailable = (id: UkTechId): string | null => {
    const def = UK_TECHNOLOGIES.find((t) => t.id === id)!;
    if (player.technologies.includes(id)) return 'Owned';
    const copiesLeft = def.copies - game.players.filter((p) => p.technologies.includes(id)).length;
    if (copiesLeft <= 0) return 'None left';
    if (def.beforeReshuffleOnly && game.trainDeckReshuffled) return 'Gone (deck reshuffled)';
    if (effectiveLocos(player.hand) < def.costLocomotives) return 'Not enough cards';
    return null;
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card tech-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>
              <Icon name="gear" size={22} className="title-icon" /> United Kingdom — Technology Cards
            </h2>
            <p className="muted-sub">
              Buy one Technology at the start of your turn. Each costs Locomotives; any {rate} cards count as a Locomotive.
            </p>
          </div>
          <button className="btn btn-secondary" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="tech-grid">
          {techs.map((tech) => {
            const reason = reasonUnavailable(tech.id);
            const copiesLeft = tech.copies - game.players.filter((p) => p.technologies.includes(tech.id)).length;
            const owned = player.technologies.includes(tech.id);
            return (
              <div key={tech.id} className={`tech-card ${owned ? 'owned' : ''} ${tech.isAdvanced ? 'advanced' : ''}`}>
                <div className="tech-card-top">
                  <strong>{tech.name}</strong>
                  <span className="map-players-badge">
                    {tech.costLocomotives} <Icon name="loco" size={11} />
                  </span>
                </div>
                <p className="map-card-sub">{tech.description}</p>
                <div className="tech-card-foot">
                  <span className="muted-sub">
                    {tech.copies < 4 ? `${Math.max(0, copiesLeft)}/${tech.copies} left` : `${tech.copies} copies`}
                    {tech.isAdvanced ? ' · Advanced' : ''}
                  </span>
                  {owned ? (
                    <span className="rule-file-badge">
                      <Icon name="check" size={11} /> Owned
                    </span>
                  ) : (
                    <button
                      className="btn btn-xs btn-primary"
                      disabled={Boolean(reason)}
                      title={reason ?? undefined}
                      onClick={() => {
                        if (handLocos >= tech.costLocomotives) {
                          onBuy(tech.id, { locomotive: tech.costLocomotives });
                        } else {
                          setPaying(tech.id);
                          setCards({ locomotive: handLocos });
                        }
                      }}
                    >
                      {reason ?? (handLocos >= tech.costLocomotives ? `Buy (${tech.costLocomotives} Loco)` : 'Buy…')}
                    </button>
                  )}
                </div>
                {paying === tech.id && (
                  <div className="substitute-picker">
                    <span className="muted-sub">
                      Choose cards: worth {effectiveLocos(cards)}/{tech.costLocomotives} Locomotives ({handTotalCards} cards in hand)
                    </span>
                    <div className="substitute-row">
                      {ALL_CARD_COLORS.filter((c) => (player.hand[c] ?? 0) > 0).map((c) => (
                        <div key={c} className="substitute-stepper">
                          <button
                            className="btn btn-secondary btn-sm"
                            disabled={!cards[c]}
                            onClick={() => setCards((p) => ({ ...p, [c]: Math.max(0, (p[c] ?? 0) - 1) }))}
                          >
                            −
                          </button>
                          <span>
                            {CARD_LABELS[c]} {cards[c] ?? 0}/{player.hand[c]}
                          </span>
                          <button
                            className="btn btn-secondary btn-sm"
                            disabled={(cards[c] ?? 0) >= (player.hand[c] ?? 0)}
                            onClick={() => setCards((p) => ({ ...p, [c]: Math.min(player.hand[c] ?? 0, (p[c] ?? 0) + 1) }))}
                          >
                            +
                          </button>
                        </div>
                      ))}
                    </div>
                    <div className="banner-actions">
                      <button
                        className="btn btn-primary btn-sm"
                        disabled={effectiveLocos(cards) < tech.costLocomotives}
                        onClick={() => onBuy(tech.id, cards)}
                      >
                        Buy {tech.name}
                      </button>
                      <button className="btn btn-secondary btn-sm" onClick={() => setPaying(null)}>
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* End-of-game scoreboard                                              */
/* ------------------------------------------------------------------ */

const EXPANSION_PARTS: { key: keyof ScoreBreakdown; label: string }[] = [
  { key: 'asianExplorerBonus', label: 'Asian Explorer' },
  { key: 'mandalaBonus', label: 'Mandala' },
  { key: 'touristBonus', label: 'Tourist Attractions' },
  { key: 'districtBonus', label: 'Districts' },
  { key: 'parisFlagBonus', label: 'French Flags' },
  { key: 'mountainCrossingPoints', label: 'Mountain Crossings' },
  { key: 'merchandiseBonus', label: 'Merchandise' },
  { key: 'sfTouristBonus', label: 'Tourist tokens' },
  { key: 'polandCountryBonus', label: 'Country cards' },
  { key: 'italyRegionBonus', label: 'Regions' },
  { key: 'germanyPassengerBonus', label: 'Passengers' },
  { key: 'northernLightsBonus', label: 'Bonus cards' },
  { key: 'nederlandTollBonus', label: 'Bridge Tolls' },
  { key: 'nederlandLoanPenalty', label: 'Loans' },
  { key: 'ukTechBonus', label: 'Technologies' },
  { key: 'oldWestAlvinBonus', label: 'Alvin' },
  { key: 'japanBulletBonus', label: 'Bullet Train' },
  { key: 'iberiaFestivalBonus', label: 'Festivals' },
  { key: 'railsHarborBonus', label: 'Harbors' },
];

export const GameOverModal: React.FC<{
  game: GameState;
  map: MapRulesConfig;
  variant: Variant;
  canPlayAgain: boolean;
  onInspect: () => void;
  onPlayAgain: () => void;
}> = ({ game, map, variant, canPlayAgain, onInspect, onPlayAgain }) => {
  const scores = game.finalScores ?? [];
  const isTeamGame = scores.some((b) => b.teamId !== undefined);
  const winners = scores.filter((b) => game.winnerIds.includes(b.playerId));
  const winnerText = isTeamGame
    ? `Team ${winners.map((b) => b.playerName).join(' & ')} (${winners[0]?.teamTotalScore ?? 0} pts)`
    : winners.map((b) => `${b.playerName} (${b.totalScore} pts)`).join(', ');
  const usedParts = EXPANSION_PARTS.filter((p) => scores.some((b) => (b[p.key] as number) !== 0));

  return (
    <div className="modal-backdrop">
      <div className="modal-card gameover-modal">
        <div className="modal-header">
          <div>
            <h2>
              <Icon name="trophy" size={22} className="title-icon" /> Game Over — Final Score Breakdown
            </h2>
            <p className="muted-sub">
              Winner{winners.length > 1 && !isTeamGame ? 's' : ''}: <strong>{winnerText}</strong>
            </p>
          </div>
          <div className="banner-actions">
            <button className="btn btn-secondary" onClick={onInspect}>
              <Icon name="eye" size={15} /> Inspect Board
            </button>
            {canPlayAgain && (
              <button className="btn btn-primary" onClick={onPlayAgain}>
                Play Again
              </button>
            )}
          </div>
        </div>

        <div className="score-table-wrap">
          <table className="score-breakdown-table">
            <thead>
              <tr>
                <th>Player</th>
                <th>Routes</th>
                <th>Tickets (+)</th>
                <th>Tickets (−)</th>
                {map.stationsPerPlayer > 0 && <th>Stations</th>}
                {variant.longestPathBonus > 0 && <th>Longest Path</th>}
                {variant.globetrotterBonus > 0 && <th>Globetrotter</th>}
                {usedParts.length > 0 && <th>Map Bonuses</th>}
                {game.warehousesAndDepots && <th>Depots</th>}
                <th>Total</th>
                {isTeamGame && <th>Team</th>}
              </tr>
            </thead>
            <tbody>
              {scores.map((b) => {
                const isWinner = game.winnerIds.includes(b.playerId);
                const posPts = b.completedTickets.reduce((s, x) => s + x.points, 0);
                const negPts = b.incompleteTickets.reduce((s, x) => s + x.points, 0);
                const parts = usedParts.filter((p) => (b[p.key] as number) !== 0);
                const expTotal = parts.reduce((s, p) => s + (b[p.key] as number), 0);
                return (
                  <tr key={b.playerId} className={isWinner ? 'winner-row' : ''}>
                    <td>
                      <span className="color-dot" style={{ background: PLAYER_COLOR_HEX[b.playerColor].main }} />{' '}
                      <strong>{b.playerName}</strong>{' '}
                      {isWinner && <Icon name="crown" size={15} className="winner-crown" title="Winner" />}
                    </td>
                    <td>{b.routePoints}</td>
                    <td className="pos-cell">
                      +{posPts} ({b.completedTicketCount})
                    </td>
                    <td className="neg-cell">{negPts > 0 ? `−${negPts} (${b.incompleteTickets.length})` : '0'}</td>
                    {map.stationsPerPlayer > 0 && <td>+{b.stationUnusedPoints}</td>}
                    {variant.longestPathBonus > 0 && (
                      <td>
                        {b.longestPathLength} <Icon name="train" size={12} />{' '}
                        {b.longestPathBonus > 0 ? `(+${b.longestPathBonus})` : ''}
                      </td>
                    )}
                    {variant.globetrotterBonus > 0 && <td>{b.globetrotterBonus > 0 ? `+${b.globetrotterBonus}` : '—'}</td>}
                    {usedParts.length > 0 && (
                      <td title={parts.map((p) => `${p.label}: ${b[p.key]}`).join('\n') || undefined}>
                        {expTotal >= 0 ? `+${expTotal}` : `−${-expTotal}`}
                        {parts.length > 0 && (
                          <span className="bonus-parts">{parts.map((p) => `${p.label} ${b[p.key]}`).join(' · ')}</span>
                        )}
                      </td>
                    )}
                    {game.warehousesAndDepots && <td>{b.depotBonus > 0 ? `+${b.depotBonus}` : '0'}</td>}
                    <td className="total-cell">
                      <strong>{b.totalScore}</strong>
                    </td>
                    {isTeamGame && <td className="total-cell">{b.teamTotalScore}</td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
