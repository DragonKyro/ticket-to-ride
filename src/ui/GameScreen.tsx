import React, { useMemo, useState } from 'react';
import type { CardColor, CityDef, RouteDef, TicketDef } from '@/game/types';
import { getMapConfig } from '@/game/maps';
import {
  ALL_CARD_COLORS,
  getClaimPaymentOptions,
  getStationPaymentOptions,
  handTotal,
  isRouteAvailableForPlayer,
} from '@/game/engine';
import { evaluateTicket, findOptimalStationAssignments } from '@/game/graph';
import { isOnline, useGameStore } from '@/store/gameStore';
import { useNetworkStore } from '@/store/networkStore';
import { BoardMap, PLAYER_COLOR_HEX, ROUTE_COLOR_HEX } from './BoardMap';
import { RulebookModal } from './RulebookModal';

const CARD_LABELS: Record<CardColor, string> = {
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

export const GameScreen: React.FC = () => {
  const game = useGameStore((s) => s.game);
  const error = useGameStore((s) => s.error);
  const undoStack = useGameStore((s) => s.undoStack);
  const aiSpeed = useGameStore((s) => s.aiSpeed);
  const dispatch = useGameStore((s) => s.dispatch);
  const undo = useGameStore((s) => s.undo);
  const setAiSpeed = useGameStore((s) => s.setAiSpeed);
  const playAgainLocal = useGameStore((s) => s.playAgainLocal);
  const clearGame = useGameStore((s) => s.clearGame);
  const dismissError = useGameStore((s) => s.dismissError);

  const online = isOnline();
  const myUuid = useNetworkStore((s) => s.myUuid);
  const roomCode = useNetworkStore((s) => s.roomCode);
  const chat = useNetworkStore((s) => s.chat);
  const sendChat = useNetworkStore((s) => s.sendChat);
  const leaveRoom = useNetworkStore((s) => s.leaveRoom);
  const uuidForPlayer = useNetworkStore((s) => s.uuidForPlayer);

  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
  const [citySelectMode, setCitySelectMode] = useState<'none' | 'station' | 'depot'>('none');
  const [selectedStationCityId, setSelectedStationCityId] = useState<string | null>(null);
  const [hoveredTicket, setHoveredTicket] = useState<TicketDef | null>(null);
  const [keptTicketIds, setKeptTicketIds] = useState<string[]>([]);
  const [showRules, setShowRules] = useState(false);
  const [inspectBoardAfterGame, setInspectBoardAfterGame] = useState(false);
  const [chatText, setChatText] = useState('');

  if (!game) return null;

  const map = getMapConfig(game.mapId);
  const variant = map.variants.find((v) => v.id === game.variantId) ?? map.variants[0]!;
  const cityById = new Map(map.cities.map((c) => [c.id, c]));

  // Determine which player's perspective to show in the bottom panel
  const activePlayer = game.players[game.currentPlayerIndex]!;
  const myOnlineSeat = online
    ? game.players.find((p) => uuidForPlayer(p.id) === myUuid)
    : undefined;

  // During setup-tickets, find the human player who still needs to pick tickets
  const setupTicketPlayer =
    game.phase === 'setup-tickets'
      ? myOnlineSeat?.pendingTickets
        ? myOnlineSeat
        : game.players.find((p) => !p.isAI && p.pendingTickets) ?? activePlayer
      : activePlayer;

  const viewingPlayer =
    game.phase === 'setup-tickets'
      ? setupTicketPlayer
      : myOnlineSeat ??
        (!activePlayer.isAI
          ? activePlayer
          : game.players.find((p) => !p.isAI) ?? activePlayer);

  const pendingOffer = viewingPlayer.pendingTickets;

  // Synchronize default checked state when a new ticket offer appears
  React.useEffect(() => {
    if (pendingOffer) {
      const allIds = [
        ...(pendingOffer.longTickets?.slice(0, 1).map((t) => t.id) ?? []),
        ...pendingOffer.tickets.map((t) => t.id),
      ];
      setKeptTicketIds(allIds);
    } else {
      setKeptTicketIds([]);
    }
  }, [viewingPlayer.id, pendingOffer]);

  // Effective routes of viewingPlayer for live ticket completion badges
  const viewingEffectiveRoutes = useMemo(() => {
    const res = findOptimalStationAssignments(
      map,
      game.claimedRoutes,
      viewingPlayer.id,
      viewingPlayer.stationsBuilt,
      viewingPlayer.tickets,
    );
    return res.effectiveRoutes;
  }, [map, game.claimedRoutes, viewingPlayer]);

  // Highlighted cities on the board
  const highlightedCities = useMemo(() => {
    const set = new Set<string>();
    if (hoveredTicket) {
      set.add(hoveredTicket.from);
      if (hoveredTicket.countryPoints) {
        for (const cp of hoveredTicket.countryPoints) set.add(cp.countryId);
      } else {
        set.add(hoveredTicket.to);
      }
    }
    if (selectedRouteId) {
      const r = map.routes.find((x) => x.id === selectedRouteId);
      if (r) {
        set.add(r.from);
        set.add(r.to);
      }
    }
    return set;
  }, [hoveredTicket, selectedRouteId, map.routes]);

  // Highlighted routes on the board (longest path at game over)
  const highlightedRoutes = useMemo(() => {
    const set = new Set<string>();
    if (selectedRouteId) set.add(selectedRouteId);
    if (game.phase === 'game-over' && game.finalScores) {
      for (const b of game.finalScores) {
        if (b.longestPathBonus > 0) {
          for (const rId of b.longestPathRouteIds) set.add(rId);
        }
      }
    }
    return set;
  }, [selectedRouteId, game.phase, game.finalScores]);

  const selectedRoute = selectedRouteId
    ? map.routes.find((r) => r.id === selectedRouteId) ?? null
    : null;
  const routePaymentOptions = selectedRoute
    ? getClaimPaymentOptions(game, activePlayer.id, selectedRoute.id)
    : [];

  const stationPaymentOptions =
    selectedStationCityId && map.stationsPerPlayer > 0
      ? getStationPaymentOptions(game, activePlayer.id)
      : [];

  const handleSelectRoute = (route: RouteDef) => {
    if (game.phase !== 'playing') return;
    const avail = isRouteAvailableForPlayer(game, activePlayer.id, route);
    if (!avail.ok) {
      useGameStore.setState({ error: avail.reason ?? 'Route cannot be claimed.' });
      return;
    }
    const opts = getClaimPaymentOptions(game, activePlayer.id, route.id);
    if (opts.length === 0) {
      useGameStore.setState({
        error: `You don't have the required cards to claim ${cityById.get(route.from)?.name} – ${cityById.get(route.to)?.name}.`,
      });
      return;
    }
    if (opts.length === 1 && !game.warehousesAndDepots) {
      dispatch({
        type: 'claimRoute',
        playerId: activePlayer.id,
        routeId: route.id,
        cardsUsed: opts[0]!.cardsUsed,
      });
      setSelectedRouteId(null);
    } else {
      setSelectedRouteId(route.id);
    }
  };

  const handleSelectCity = (city: CityDef) => {
    if (citySelectMode === 'depot') {
      const actorId =
        game.phase === 'setup-depots'
          ? game.players[game.setupDepotPlayerIndex ?? 0]!.id
          : activePlayer.id;
      dispatch({ type: 'placeDepot', playerId: actorId, cityId: city.id });
      setCitySelectMode('none');
      return;
    }
    if (citySelectMode === 'station') {
      const opts = getStationPaymentOptions(game, activePlayer.id);
      if (opts.length === 0) {
        useGameStore.setState({ error: 'Not enough matching cards to build a Station.' });
        setCitySelectMode('none');
        return;
      }
      if (opts.length === 1) {
        dispatch({
          type: 'buildStation',
          playerId: activePlayer.id,
          cityId: city.id,
          cardsUsed: opts[0]!.cardsUsed,
        });
        setCitySelectMode('none');
      } else {
        setSelectedStationCityId(city.id);
        setCitySelectMode('none');
      }
    }
  };

  const toggleTicketSelection = (id: string) => {
    setKeptTicketIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const formatTicketName = (t: TicketDef) => {
    const fromName = cityById.get(t.from)?.name ?? t.from;
    if (t.countryPoints && t.countryPoints.length > 0) {
      const countries = t.countryPoints
        .map((cp) => `${cityById.get(cp.countryId)?.name ?? cp.countryId} (${cp.points})`)
        .join(' / ');
      return `${fromName} → ${countries}`;
    }
    const toName = cityById.get(t.to)?.name ?? t.to;
    return `${fromName} → ${toName}`;
  };

  const needsWarehousePlacementFirst =
    game.warehousesAndDepots &&
    game.phase === 'playing' &&
    game.drawsTakenThisTurn === 0 &&
    !game.warehouseCardPlacedThisTurn &&
    game.trainDeck.length + game.trainDiscard.length > 0;

  return (
    <div className="game-layout">
      {/* Top Header Bar */}
      <header className="game-topbar">
        <div className="topbar-left">
          <span className="brand-pill">🚂 Ticket to Ride</span>
          <span className="map-badge">
            {map.name} · {variant.name}
            {game.warehousesAndDepots ? ' + Warehouses & Depots' : ''}
          </span>
          {online && roomCode && <span className="room-pill">Room: {roomCode}</span>}
        </div>

        <div className="topbar-center">
          {game.finalRoundTriggeredBy && game.phase !== 'game-over' && (
            <span className="final-round-banner">
              ⚠️ FINAL ROUND ({game.finalTurnsRemaining} turn
              {game.finalTurnsRemaining === 1 ? '' : 's'} left)
            </span>
          )}
          <span
            className="turn-indicator"
            style={{
              borderColor: PLAYER_COLOR_HEX[activePlayer.color].main,
            }}
          >
            <span
              className="color-dot"
              style={{ background: PLAYER_COLOR_HEX[activePlayer.color].main }}
            />
            Turn {game.turnNumber}: <strong>{activePlayer.name}</strong>
            {game.drawsTakenThisTurn === 1 ? ' (Draw 1 more card)' : ''}
          </span>
        </div>

        <div className="topbar-right">
          {!online && (
            <button
              className="btn btn-sm btn-secondary"
              disabled={undoStack.length === 0}
              onClick={undo}
              title="Undo last move"
            >
              ↶ Undo
            </button>
          )}
          <button
            className="btn btn-sm btn-secondary"
            onClick={() => setAiSpeed(aiSpeed === 'normal' ? 'fast' : 'normal')}
          >
            AI: {aiSpeed === 'fast' ? '⚡ Fast' : 'Normal'}
          </button>
          <button className="btn btn-sm btn-secondary" onClick={() => setShowRules(true)}>
            ? Rules
          </button>
          <button
            className="btn btn-sm btn-danger"
            onClick={() => {
              if (online) leaveRoom();
              clearGame();
            }}
          >
            Leave
          </button>
        </div>
      </header>

      {error && (
        <div className="error-toast" onClick={dismissError}>
          <span>⚠️ {error}</span>
          <button className="btn-close">✕</button>
        </div>
      )}

      {/* Main Content Area */}
      <div className="game-main">
        <div className="board-column">
          {/* Contextual Action Prompts above Board */}
          {pendingOffer && (
            <div className="action-banner ticket-offer-banner">
              <div className="banner-header">
                <strong>
                  🎟️ {viewingPlayer.name}: Choose Destination Tickets to Keep (minimum{' '}
                  {pendingOffer.minKeep}
                  {pendingOffer.maxLongKeep !== undefined
                    ? `, max ${pendingOffer.maxLongKeep} Long Route`
                    : ''}
                  )
                </strong>
                <span className="muted-sub">Hover any ticket to highlight its cities on the map!</span>
              </div>
              <div className="ticket-offer-list">
                {[...(pendingOffer.longTickets ?? []), ...pendingOffer.tickets].map((t) => {
                  const checked = keptTicketIds.includes(t.id);
                  return (
                    <label
                      key={t.id}
                      className={`ticket-choice-card ${checked ? 'selected' : ''} ${t.isLong ? 'long-ticket' : ''}`}
                      onMouseEnter={() => setHoveredTicket(t)}
                      onMouseLeave={() => setHoveredTicket(null)}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleTicketSelection(t.id)}
                      />
                      <span className="ticket-route-text">{formatTicketName(t)}</span>
                      <span className="ticket-pts-badge">
                        {t.isLong ? 'LONG · ' : ''}
                        {t.points} pts
                      </span>
                    </label>
                  );
                })}
              </div>
              <button
                className="btn btn-primary"
                disabled={keptTicketIds.length < pendingOffer.minKeep}
                onClick={() => {
                  dispatch({
                    type: 'keepTickets',
                    playerId: viewingPlayer.id,
                    keptTicketIds,
                  });
                }}
              >
                Keep {keptTicketIds.length} Ticket{keptTicketIds.length === 1 ? '' : 's'}
              </button>
            </div>
          )}

          {game.phase === 'setup-depots' && (
            <div className="action-banner">
              <strong>
                🏠 {game.players[game.setupDepotPlayerIndex ?? 0]?.name}: Click any empty city on
                the map to place your starting Train Depot!
              </strong>
            </div>
          )}

          {citySelectMode !== 'none' && (
            <div className="action-banner">
              <strong>
                Click an unoccupied city on the board to place your{' '}
                {citySelectMode === 'station' ? 'Train Station' : 'Train Depot'}.
              </strong>
              <button className="btn btn-sm btn-secondary" onClick={() => setCitySelectMode('none')}>
                Cancel
              </button>
            </div>
          )}

          {game.phase === 'tunnel-resolve' && game.pendingTunnel && (
            <div className="action-banner tunnel-banner">
              <div>
                <strong>
                  ⛰️ Tunnel Claim ({game.pendingTunnel.routeId}): Revealed 3 cards:{' '}
                  {game.pendingTunnel.revealedCards.map((c, i) => (
                    <span
                      key={i}
                      className="inline-card-pill"
                      style={{
                        background:
                          c === 'locomotive' ? '#f59e0b' : ROUTE_COLOR_HEX[c].fill,
                        color: c === 'locomotive' ? '#0f172a' : ROUTE_COLOR_HEX[c].text,
                      }}
                    >
                      {CARD_LABELS[c]}
                    </span>
                  ))}
                </strong>
                <p>
                  You must play <strong>{game.pendingTunnel.extraCountRequired}</strong> extra{' '}
                  {game.pendingTunnel.playedColor === 'locomotive'
                    ? 'Locomotive'
                    : `${CARD_LABELS[game.pendingTunnel.playedColor]} or Locomotive`}{' '}
                  card(s) to claim this tunnel, or abandon and keep your cards.
                </p>
              </div>
              <div className="banner-actions">
                {(() => {
                  const pt = game.pendingTunnel!;
                  const req = pt.extraCountRequired;
                  const p = activePlayer;
                  const initColor =
                    pt.playedColor === 'locomotive' ? 0 : (pt.initialCards[pt.playedColor] ?? 0);
                  const initLoco = pt.initialCards.locomotive ?? 0;
                  const remColor =
                    pt.playedColor === 'locomotive'
                      ? 0
                      : Math.max(0, (p.hand[pt.playedColor] ?? 0) - initColor);
                  const remLoco = Math.max(0, (p.hand.locomotive ?? 0) - initLoco);

                  const combos: { label: string; extra: Partial<Record<CardColor, number>> }[] = [];
                  for (let cUsed = Math.min(remColor, req); cUsed >= 0; cUsed--) {
                    const lUsed = req - cUsed;
                    if (lUsed <= remLoco) {
                      const extra: Partial<Record<CardColor, number>> = {};
                      if (cUsed > 0 && pt.playedColor !== 'locomotive') extra[pt.playedColor] = cUsed;
                      if (lUsed > 0) extra.locomotive = lUsed;
                      combos.push({
                        label: `Pay ${cUsed > 0 ? `${cUsed} ${pt.playedColor}` : ''}${cUsed > 0 && lUsed > 0 ? ' + ' : ''}${lUsed > 0 ? `${lUsed} Loco` : ''}`,
                        extra,
                      });
                    }
                  }
                  return combos.map((cb, idx) => (
                    <button
                      key={idx}
                      className="btn btn-primary"
                      onClick={() =>
                        dispatch({
                          type: 'resolveTunnel',
                          playerId: activePlayer.id,
                          accept: true,
                          extraCards: cb.extra,
                        })
                      }
                    >
                      {cb.label}
                    </button>
                  ));
                })()}
                <button
                  className="btn btn-secondary"
                  onClick={() =>
                    dispatch({
                      type: 'resolveTunnel',
                      playerId: activePlayer.id,
                      accept: false,
                    })
                  }
                >
                  Abandon Tunnel (Keep Cards)
                </button>
              </div>
            </div>
          )}

          {game.phase === 'paris-flag-prompt' && game.pendingParisFlag && (
            <div className="action-banner">
              <strong>
                🇫🇷 Paris French Flag: Keep 1 played{' '}
                {CARD_LABELS[game.pendingParisFlag.color]} card toward your French Flag (+4 pts for
                Blue + White + Red)?
              </strong>
              <div className="banner-actions">
                <button
                  className="btn btn-primary"
                  onClick={() =>
                    dispatch({
                      type: 'resolveParisFlag',
                      playerId: activePlayer.id,
                      keepCard: true,
                    })
                  }
                >
                  Keep {CARD_LABELS[game.pendingParisFlag.color]} Card
                </button>
                <button
                  className="btn btn-secondary"
                  onClick={() =>
                    dispatch({
                      type: 'resolveParisFlag',
                      playerId: activePlayer.id,
                      keepCard: false,
                    })
                  }
                >
                  Discard Normally
                </button>
              </div>
            </div>
          )}

          {selectedRoute && routePaymentOptions.length > 0 && (
            <div className="action-banner">
              <div>
                <strong>
                  Claim {cityById.get(selectedRoute.from)?.name} –{' '}
                  {cityById.get(selectedRoute.to)?.name} ({selectedRoute.length}{' '}
                  {selectedRoute.color}): Choose cards to play
                </strong>
              </div>
              <div className="banner-actions">
                {routePaymentOptions.map((opt, i) => (
                  <button
                    key={i}
                    className="btn btn-primary btn-sm"
                    onClick={() => {
                      const depotCities =
                        game.warehousesAndDepots && activePlayer.depotsRemaining > 0
                          ? [selectedRoute.from, selectedRoute.to].filter(
                              (cid) => Boolean(game.cityDepots[cid]),
                            )
                          : undefined;
                      dispatch({
                        type: 'claimRoute',
                        playerId: activePlayer.id,
                        routeId: selectedRoute.id,
                        cardsUsed: opt.cardsUsed,
                        claimDepotCityIds: depotCities,
                      });
                      setSelectedRouteId(null);
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
                <button
                  className="btn btn-secondary btn-sm"
                  onClick={() => setSelectedRouteId(null)}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {selectedStationCityId && stationPaymentOptions.length > 0 && (
            <div className="action-banner">
              <div>
                <strong>
                  Build Station in {cityById.get(selectedStationCityId)?.name}: Choose cards to
                  discard
                </strong>
              </div>
              <div className="banner-actions">
                {stationPaymentOptions.map((opt, i) => (
                  <button
                    key={i}
                    className="btn btn-primary btn-sm"
                    onClick={() => {
                      dispatch({
                        type: 'buildStation',
                        playerId: activePlayer.id,
                        cityId: selectedStationCityId,
                        cardsUsed: opt.cardsUsed,
                      });
                      setSelectedStationCityId(null);
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
                <button
                  className="btn btn-secondary btn-sm"
                  onClick={() => setSelectedStationCityId(null)}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* SVG Board Map */}
          <BoardMap
            map={map}
            game={game}
            activePlayerId={activePlayer.id}
            highlightedCities={highlightedCities}
            highlightedRoutes={highlightedRoutes}
            citySelectMode={
              game.phase === 'setup-depots' ? 'depot' : citySelectMode
            }
            onSelectRoute={handleSelectRoute}
            onSelectCity={handleSelectCity}
          />

          {/* Bottom Player Hand & Destination Tickets */}
          <div className="player-bottom-bar">
            <div className="hand-section">
              <div className="section-label">
                <span>
                  🃏 {viewingPlayer.name}&apos;s Hand ({handTotal(viewingPlayer.hand)} cards)
                </span>
                {map.locomotiveUsage !== 'all' && (
                  <span className="rule-hint-pill">
                    Locos: {map.locomotiveUsage === 'tunnels-only' ? 'Tunnels only' : 'Ferries & Tunnels only'}
                  </span>
                )}
              </div>
              <div className="hand-cards-row">
                {ALL_CARD_COLORS.map((c) => {
                  const count = viewingPlayer.hand[c] ?? 0;
                  if (c !== 'locomotive' && !map.deckColors.includes(c)) return null;
                  const bg =
                    c === 'locomotive'
                      ? 'linear-gradient(135deg, #ef4444, #f59e0b, #22c55e, #3b82f6, #a855f7)'
                      : ROUTE_COLOR_HEX[c].fill;
                  const fg = c === 'locomotive' ? '#ffffff' : ROUTE_COLOR_HEX[c].text;
                  return (
                    <div
                      key={c}
                      className={`train-card-chip ${count === 0 ? 'empty' : ''}`}
                      style={{ background: bg, color: fg }}
                    >
                      <span className="chip-name">{CARD_LABELS[c]}</span>
                      <span className="chip-count">×{count}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="tickets-section">
              <div className="section-label">
                <span>🎟️ Destination Tickets ({viewingPlayer.tickets.length})</span>
                <span className="muted-sub">Hover to locate on map</span>
              </div>
              <div className="tickets-row">
                {viewingPlayer.tickets.map((t) => {
                  const evalRes = evaluateTicket(t, viewingEffectiveRoutes);
                  return (
                    <div
                      key={t.id}
                      className={`ticket-pill ${evalRes.completed ? 'completed' : 'incomplete'}`}
                      onMouseEnter={() => setHoveredTicket(t)}
                      onMouseLeave={() => setHoveredTicket(null)}
                    >
                      <span className="ticket-status-icon">
                        {evalRes.completed ? '✓' : '○'}
                      </span>
                      <span className="ticket-cities">{formatTicketName(t)}</span>
                      <span className="ticket-points">
                        {evalRes.completed ? `+${evalRes.points}` : `±${evalRes.points}`}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Right Sidebar: Market, Actions, Players, Log */}
        <aside className="game-sidebar">
          {/* Train Card Market & Deck */}
          <div className="sidebar-panel">
            <div className="panel-title">Train Card Market &amp; Actions</div>

            {needsWarehousePlacementFirst && (
              <div className="warehouse-prompt">
                <div className="small-bold">
                  Warehouses &amp; Depots: Place 1 deck card into a Warehouse before drawing:
                </div>
                <div className="warehouse-btns">
                  {game.players.map((p) => (
                    <button
                      key={p.id}
                      className="btn btn-xs btn-secondary"
                      onClick={() =>
                        dispatch({
                          type: 'placeWarehouseCard',
                          playerId: activePlayer.id,
                          targetPlayerId: p.id,
                        })
                      }
                    >
                      → {p.name} ({p.warehouseCards.length})
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="faceup-grid">
              {game.faceUpCards.map((c, idx) => {
                const isLoco = c === 'locomotive';
                const blockedSecondLoco =
                  isLoco && map.faceUpLocoCostsTwoDraws && game.drawsTakenThisTurn > 0;
                const disabled =
                  game.phase !== 'playing' ||
                  Boolean(activePlayer.pendingTickets) ||
                  blockedSecondLoco ||
                  needsWarehousePlacementFirst;
                const bg = isLoco
                  ? 'linear-gradient(135deg, #ef4444, #f59e0b, #22c55e, #3b82f6, #a855f7)'
                  : ROUTE_COLOR_HEX[c].fill;
                const fg = isLoco ? '#ffffff' : ROUTE_COLOR_HEX[c].text;

                return (
                  <button
                    key={idx}
                    className="faceup-card-btn"
                    style={{ background: bg, color: fg }}
                    disabled={disabled}
                    onClick={() =>
                      dispatch({
                        type: 'drawFaceUpCard',
                        playerId: activePlayer.id,
                        slotIndex: idx,
                      })
                    }
                  >
                    <span className="fu-color">{CARD_LABELS[c]}</span>
                    {isLoco && map.faceUpLocoCostsTwoDraws && (
                      <span className="fu-badge">Costs 2 draws</span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="deck-actions-grid">
              <button
                className="btn btn-primary"
                disabled={
                  game.phase !== 'playing' ||
                  Boolean(activePlayer.pendingTickets) ||
                  needsWarehousePlacementFirst ||
                  game.trainDeck.length + game.trainDiscard.length === 0
                }
                onClick={() =>
                  dispatch({
                    type: 'drawDeckCard',
                    playerId: activePlayer.id,
                  })
                }
              >
                🎴 Blind Draw ({game.trainDeck.length} deck / {game.trainDiscard.length} disc)
              </button>

              <button
                className="btn btn-secondary"
                disabled={
                  game.phase !== 'playing' ||
                  game.drawsTakenThisTurn > 0 ||
                  Boolean(game.warehouseCardPlacedThisTurn) ||
                  Boolean(activePlayer.pendingTickets) ||
                  game.ticketDeck.length === 0
                }
                onClick={() =>
                  dispatch({
                    type: 'drawTickets',
                    playerId: activePlayer.id,
                  })
                }
              >
                🎟️ Draw Tickets ({game.ticketDeck.length} left)
              </button>

              {map.stationsPerPlayer > 0 && (
                <button
                  className="btn btn-secondary"
                  disabled={
                    game.phase !== 'playing' ||
                    game.drawsTakenThisTurn > 0 ||
                    activePlayer.stationsRemaining <= 0 ||
                    getStationPaymentOptions(game, activePlayer.id).length === 0
                  }
                  onClick={() =>
                    setCitySelectMode(citySelectMode === 'station' ? 'none' : 'station')
                  }
                >
                  🏛️ Build Station ({activePlayer.stationsRemaining} left)
                </button>
              )}

              {game.warehousesAndDepots && (
                <button
                  className="btn btn-secondary"
                  disabled={
                    game.phase !== 'playing' || activePlayer.depotsRemaining <= 0
                  }
                  onClick={() =>
                    setCitySelectMode(citySelectMode === 'depot' ? 'none' : 'depot')
                  }
                >
                  🏠 Place Depot (Free · {activePlayer.depotsRemaining} left)
                </button>
              )}
            </div>
          </div>

          {/* Players Standings Panel */}
          <div className="sidebar-panel">
            <div className="panel-title">Players</div>
            <div className="players-list">
              {game.players.map((p, idx) => {
                const isTurn = idx === game.currentPlayerIndex;
                const pCol = PLAYER_COLOR_HEX[p.color];
                return (
                  <div
                    key={p.id}
                    className={`player-row ${isTurn ? 'active-turn' : ''}`}
                    style={{ borderLeft: `5px solid ${pCol.main}` }}
                  >
                    <div className="player-row-top">
                      <span className="player-name">
                        {p.name} {p.isAI ? '🤖' : ''}
                      </span>
                      <span className="player-score">{p.score} pts</span>
                    </div>
                    <div className="player-stats-line">
                      <span>🚂 {p.trainsRemaining} {map.pieceName.toLowerCase()}</span>
                      <span>🃏 {handTotal(p.hand)}</span>
                      <span>🎟️ {p.tickets.length}</span>
                      {map.stationsPerPlayer > 0 && <span>🏛️ {p.stationsRemaining}</span>}
                      {map.id === 'legendary-asia' && p.mountainTrainsDiscarded > 0 && (
                        <span>⛰️ {p.mountainTrainsDiscarded}X</span>
                      )}
                      {map.id === 'paris' && (
                        <span>
                          🇫🇷 {p.parisFlagsCompleted} ({p.parisFlagCards.join('/') || '—'})
                        </span>
                      )}
                      {game.warehousesAndDepots && (
                        <span>
                          🏠 {p.depotsRemaining} · 📦 {p.warehouseCards.length}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Route Scoring Reference Table */}
          <div className="sidebar-panel compact-panel">
            <div className="panel-title">Route Scoring Table</div>
            <div className="scoring-mini-table">
              {Object.entries(map.routeScoring).map(([len, pts]) => (
                <div key={len} className="score-cell">
                  <div className="score-len">{len} 🚂</div>
                  <div className="score-pts">{pts} pt{pts === 1 ? '' : 's'}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Game Log & Chat */}
          <div className="sidebar-panel log-panel">
            <div className="panel-title">Game Log</div>
            <div className="log-scroll">
              {game.log.slice(-20).map((entry, idx) => (
                <div key={idx} className="log-line">
                  {entry}
                </div>
              ))}
            </div>
            {online && (
              <div className="chat-box">
                <div className="chat-messages">
                  {chat.slice(-10).map((m) => (
                    <div key={m.id} className={`chat-line ${m.kind}`}>
                      <strong>{m.senderName}:</strong> {m.text}
                    </div>
                  ))}
                </div>
                <form
                  className="chat-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (chatText.trim()) {
                      sendChat(chatText);
                      setChatText('');
                    }
                  }}
                >
                  <input
                    type="text"
                    className="input-field input-sm"
                    placeholder="Chat..."
                    value={chatText}
                    onChange={(e) => setChatText(e.target.value)}
                  />
                  <button type="submit" className="btn btn-sm btn-primary">
                    Send
                  </button>
                </form>
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* End-of-Game Final Score Breakdown Modal */}
      {game.phase === 'game-over' && game.finalScores && !inspectBoardAfterGame && (
        <div className="modal-backdrop">
          <div className="modal-card gameover-modal">
            <div className="modal-header">
              <div>
                <h2>🏆 Game Over — Final Score Breakdown</h2>
                <p className="muted-sub">
                  Winner{game.winnerIds.length > 1 ? 's' : ''}:{' '}
                  <strong>
                    {game.finalScores
                      .filter((b) => game.winnerIds.includes(b.playerId))
                      .map((b) => `${b.playerName} (${b.totalScore} pts)`)
                      .join(', ')}
                  </strong>
                </p>
              </div>
              <div className="banner-actions">
                <button
                  className="btn btn-secondary"
                  onClick={() => setInspectBoardAfterGame(true)}
                >
                  Inspect Board
                </button>
                {!online && (
                  <button className="btn btn-primary" onClick={playAgainLocal}>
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
                    {map.stationsPerPlayer > 0 && <th>Stations (+4)</th>}
                    {variant.longestPathBonus > 0 && <th>Longest Path</th>}
                    {variant.globetrotterBonus > 0 && <th>Globetrotter</th>}
                    {variant.asianExplorerBonus && <th>Asian Explorer</th>}
                    {variant.mandalaBonus && <th>Mandala</th>}
                    {variant.newYorkTouristBonus && <th>Attractions</th>}
                    {variant.londonDistrictsBonus && <th>Districts</th>}
                    {variant.parisFlagsBonus && <th>Flags</th>}
                    {map.id === 'legendary-asia' && <th>Mountains</th>}
                    {game.warehousesAndDepots && <th>Depots</th>}
                    <th>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {game.finalScores.map((b) => {
                    const isWinner = game.winnerIds.includes(b.playerId);
                    const posPts = b.completedTickets.reduce((s, x) => s + x.points, 0);
                    const negPts = b.incompleteTickets.reduce((s, x) => s + x.points, 0);
                    return (
                      <tr key={b.playerId} className={isWinner ? 'winner-row' : ''}>
                        <td>
                          <span
                            className="color-dot"
                            style={{ background: PLAYER_COLOR_HEX[b.playerColor].main }}
                          />{' '}
                          <strong>{b.playerName}</strong> {isWinner ? '👑' : ''}
                        </td>
                        <td>{b.routePoints}</td>
                        <td className="pos-cell">
                          +{posPts} ({b.completedTicketCount})
                        </td>
                        <td className="neg-cell">
                          {negPts > 0 ? `−${negPts} (${b.incompleteTickets.length})` : '0'}
                        </td>
                        {map.stationsPerPlayer > 0 && <td>+{b.stationUnusedPoints}</td>}
                        {variant.longestPathBonus > 0 && (
                          <td>
                            {b.longestPathLength} 🚂{' '}
                            {b.longestPathBonus > 0 ? `(+${b.longestPathBonus})` : ''}
                          </td>
                        )}
                        {variant.globetrotterBonus > 0 && (
                          <td>{b.globetrotterBonus > 0 ? `+${b.globetrotterBonus}` : '—'}</td>
                        )}
                        {variant.asianExplorerBonus && (
                          <td>
                            {b.connectedCitiesCount} cities{' '}
                            {b.asianExplorerBonus > 0 ? `(+${b.asianExplorerBonus})` : ''}
                          </td>
                        )}
                        {variant.mandalaBonus && (
                          <td>
                            {b.mandalaCount} (+{b.mandalaBonus})
                          </td>
                        )}
                        {variant.newYorkTouristBonus && <td>+{b.touristBonus}</td>}
                        {variant.londonDistrictsBonus && <td>+{b.districtBonus}</td>}
                        {variant.parisFlagsBonus && <td>+{b.parisFlagBonus}</td>}
                        {map.id === 'legendary-asia' && <td>+{b.mountainCrossingPoints}</td>}
                        {game.warehousesAndDepots && (
                          <td>{b.depotBonus > 0 ? `+${b.depotBonus}` : '0'}</td>
                        )}
                        <td className="total-cell">
                          <strong>{b.totalScore}</strong>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {game.phase === 'game-over' && inspectBoardAfterGame && (
        <div className="floating-scoreboard-btn">
          <button className="btn btn-primary" onClick={() => setInspectBoardAfterGame(false)}>
            🏆 Show Final Scoreboard
          </button>
        </div>
      )}

      {showRules && (
        <RulebookModal onClose={() => setShowRules(false)} initialTopicId={map.id} />
      )}
    </div>
  );
};
