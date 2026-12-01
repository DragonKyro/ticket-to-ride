import React, { useMemo, useState } from 'react';
import type { CardColor, CityDef, MapRulesConfig, PlayerState, RouteDef, TicketDef } from '@/game/types';
import { getMapConfig } from '@/game/maps';
import {
  ALL_CARD_COLORS,
  getClaimPaymentColor,
  getClaimPaymentOptions,
  getStationPaymentOptions,
  handTotal,
  isRouteAvailableForPlayer,
  routeAllowsSubstitutes,
} from '@/game/engine';
import { evaluateTicket, findOptimalStationAssignments } from '@/game/graph';
import { isOnline, useGameStore } from '@/store/gameStore';
import { useNetworkStore } from '@/store/networkStore';
import { BoardMap } from './BoardMap';
import { armCardFlight } from './fx';
import { CARD_LABELS, FaceUpCard, HandCard, PlayerRow, RevealCard, TicketStub } from './GamePieces';
import { RulebookModal } from './RulebookModal';
import { BrandMark, CardBack, Icon, PLAYER_COLOR_HEX } from './svgArt';

/** Lets the player pick exactly which cards to pay with on routes that accept "any N cards" substitutes. */
const SubstitutePaymentPicker: React.FC<{
  map: MapRulesConfig;
  route: RouteDef;
  hand: Record<CardColor, number>;
  onClaim: (cardsUsed: Partial<Record<CardColor, number>>) => void;
}> = ({ map, route, hand, onClaim }) => {
  const [cards, setCards] = useState<Partial<Record<CardColor, number>>>({});
  const colors = ALL_CARD_COLORS.filter((c) => (hand[c] ?? 0) > 0);
  const total = colors.reduce((sum, c) => sum + (cards[c] ?? 0), 0);
  const valid = total > 0 && getClaimPaymentColor(map, route, cards) !== null;
  const step = (c: CardColor, delta: number) =>
    setCards((prev) => ({ ...prev, [c]: Math.max(0, Math.min(hand[c] ?? 0, (prev[c] ?? 0) + delta)) }));

  return (
    <div className="substitute-picker">
      <span className="muted-sub">
        {route.fourForOne
          ? 'Any 4 cards can replace 1 card of your color. Pick your own cards:'
          : 'Any 3 cards can replace 1 Locomotive. Pick your own cards:'}
      </span>
      <div className="substitute-row">
        {colors.map((c) => (
          <div key={c} className="substitute-stepper">
            <button
              className="btn btn-secondary btn-sm"
              onClick={() => step(c, -1)}
              disabled={!cards[c]}
              aria-label={`One less ${CARD_LABELS[c]}`}
            >
              −
            </button>
            <span>
              {CARD_LABELS[c]} {cards[c] ?? 0}/{hand[c]}
            </span>
            <button
              className="btn btn-secondary btn-sm"
              onClick={() => step(c, 1)}
              disabled={(cards[c] ?? 0) >= (hand[c] ?? 0)}
              aria-label={`One more ${CARD_LABELS[c]}`}
            >
              +
            </button>
          </div>
        ))}
      </div>
      <button className="btn btn-primary btn-sm" disabled={!valid} onClick={() => onClaim(cards)}>
        Claim with {total} selected card{total === 1 ? '' : 's'}
      </button>
    </div>
  );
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

  /** Whether this screen may act for `p`: never for bots, and online only for your own seat. */
  const controls = (p: PlayerState) => (online ? p.id === myOnlineSeat?.id : !p.isAI);
  const canControl = controls(activePlayer);

  // Hot-seat setup walks through each human still choosing tickets; online you only see your own seat
  const setupTicketPlayer =
    game.phase === 'setup-tickets' && !online
      ? game.players.find((p) => !p.isAI && p.pendingTickets)
      : undefined;

  const viewingPlayer =
    myOnlineSeat ??
    setupTicketPlayer ??
    (!activePlayer.isAI ? activePlayer : game.players.find((p) => !p.isAI) ?? activePlayer);

  const pendingOffer = controls(viewingPlayer) ? viewingPlayer.pendingTickets : null;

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
    if (game.phase !== 'playing' || !canControl) return;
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
    // Auto-claim when there's only one way to pay, unless the player gets to choose substitute cards
    if (opts.length === 1 && !game.warehousesAndDepots && !routeAllowsSubstitutes(map, route)) {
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

  const claimSelectedRoute = (route: RouteDef, cardsUsed: Partial<Record<CardColor, number>>) => {
    const depotCities =
      game.warehousesAndDepots && activePlayer.depotsRemaining > 0
        ? [route.from, route.to].filter((cid) => Boolean(game.cityDepots[cid]))
        : undefined;
    dispatch({
      type: 'claimRoute',
      playerId: activePlayer.id,
      routeId: route.id,
      cardsUsed,
      claimDepotCityIds: depotCities,
    });
    setSelectedRouteId(null);
  };

  const handleSelectCity = (city: CityDef) => {
    // Starting Depots are placed by clicking the board during setup, without pressing "Place Depot"
    if (game.phase === 'setup-depots') {
      const setupPlayer = game.players[game.setupDepotPlayerIndex ?? 0]!;
      const isMine = online ? setupPlayer.id === myOnlineSeat?.id : !setupPlayer.isAI;
      if (isMine) dispatch({ type: 'placeDepot', playerId: setupPlayer.id, cityId: city.id });
      return;
    }
    if (!canControl) return;
    if (citySelectMode === 'depot') {
      dispatch({ type: 'placeDepot', playerId: activePlayer.id, cityId: city.id });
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

  const setupDepotPlayer =
    game.phase === 'setup-depots' ? game.players[game.setupDepotPlayerIndex ?? 0] : undefined;
  const placingMyDepot = setupDepotPlayer ? controls(setupDepotPlayer) : false;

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
          <span className="brand-pill">
            <BrandMark size={26} /> Ticket to Ride
          </span>
          <span className="map-badge">
            {map.name} · {variant.name}
            {game.warehousesAndDepots ? ' + Warehouses & Depots' : ''}
          </span>
          {online && roomCode && <span className="room-pill">Room: {roomCode}</span>}
        </div>

        <div className="topbar-center">
          {game.finalRoundTriggeredBy && game.phase !== 'game-over' && (
            <span className="final-round-banner">
              <Icon name="warning" size={13} strokeWidth={2.2} /> FINAL ROUND ({game.finalTurnsRemaining} turn
              {game.finalTurnsRemaining === 1 ? '' : 's'} left)
            </span>
          )}
          <span
            key={activePlayer.id}
            className={`turn-indicator ${!activePlayer.isAI && viewingPlayer.id === activePlayer.id ? 'your-turn' : ''}`}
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
              <Icon name="undo" size={14} /> Undo
            </button>
          )}
          <button
            className="btn btn-sm btn-secondary"
            onClick={() => setAiSpeed(aiSpeed === 'normal' ? 'fast' : 'normal')}
          >
            <Icon name={aiSpeed === 'fast' ? 'bolt' : 'bot'} size={14} /> AI:{' '}
            {aiSpeed === 'fast' ? 'Fast' : 'Normal'}
          </button>
          <button className="btn btn-sm btn-secondary" onClick={() => setShowRules(true)}>
            <Icon name="book" size={14} /> Rules
          </button>
          <button
            className="btn btn-sm btn-danger"
            onClick={() => {
              if (online) leaveRoom();
              clearGame();
            }}
          >
            <Icon name="exit" size={14} /> Leave
          </button>
        </div>
      </header>

      {error && (
        <div className="error-toast" onClick={dismissError}>
          <span>
            <Icon name="warning" size={14} /> {error}
          </span>
          <button className="btn-close" aria-label="Dismiss">
            <Icon name="close" size={14} />
          </button>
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
                  <Icon name="ticket" size={16} className="banner-icon" /> {viewingPlayer.name}: Choose
                  Destination Tickets to Keep (minimum{' '}
                  {pendingOffer.minKeep}
                  {pendingOffer.maxLongKeep !== undefined
                    ? `, max ${pendingOffer.maxLongKeep} Long Route`
                    : ''}
                  )
                </strong>
                <span className="muted-sub">Hover any ticket to highlight its cities on the map!</span>
              </div>
              <div className="ticket-offer-list">
                {[...(pendingOffer.longTickets ?? []), ...pendingOffer.tickets].map((t, i) => {
                  const checked = keptTicketIds.includes(t.id);
                  return (
                    <label
                      key={t.id}
                      className={`ticket-choice-card deal-in ${checked ? 'selected' : ''} ${t.isLong ? 'long-ticket' : ''}`}
                      style={{ animationDelay: `${i * 70}ms` }}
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

          {game.phase === 'setup-tickets' && !pendingOffer && (
            <div className="action-banner">
              <strong>
                <Icon name="ticket" size={16} className="banner-icon" /> Waiting for the other players
                to choose their Destination Tickets…
              </strong>
            </div>
          )}

          {game.phase === 'setup-depots' && (
            <div className="action-banner">
              <strong>
                <Icon name="depot" size={16} className="banner-icon" />{' '}
                {placingMyDepot
                  ? `${setupDepotPlayer?.name}: Click any empty city on the map to place your starting Train Depot!`
                  : `Waiting for ${setupDepotPlayer?.name} to place their starting Train Depot…`}
              </strong>
            </div>
          )}

          {citySelectMode !== 'none' && canControl && (
            <div className="action-banner">
              <strong>
                <Icon name={citySelectMode === 'station' ? 'station' : 'depot'} size={16} className="banner-icon" />{' '}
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
                <strong className="tunnel-title">
                  <Icon name="tunnel" size={16} className="banner-icon" /> Tunnel Claim (
                  {(() => {
                    const tr = map.routes.find((r) => r.id === game.pendingTunnel!.routeId);
                    return tr
                      ? `${cityById.get(tr.from)?.name ?? tr.from} – ${cityById.get(tr.to)?.name ?? tr.to}`
                      : game.pendingTunnel.routeId;
                  })()}
                  ): Revealed {game.pendingTunnel.revealedCards.length} cards:
                  <span className="reveal-row">
                    {game.pendingTunnel.revealedCards.map((c, i) => (
                      <RevealCard key={i} color={c} index={i} />
                    ))}
                  </span>
                </strong>
                <p>
                  You must play <strong>{game.pendingTunnel.extraCountRequired}</strong> extra{' '}
                  {game.pendingTunnel.playedColor === 'locomotive'
                    ? 'Locomotive'
                    : `${CARD_LABELS[game.pendingTunnel.playedColor]} or Locomotive`}{' '}
                  card(s) to claim this tunnel, or abandon and keep your cards.
                </p>
              </div>
              {canControl ? (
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
              ) : (
                <span className="muted-sub">Waiting for {activePlayer.name} to decide…</span>
              )}
            </div>
          )}

          {game.phase === 'paris-flag-prompt' && game.pendingParisFlag && (
            <div className="action-banner">
              <strong>
                <Icon name="flag" size={16} className="banner-icon" /> Paris French Flag: Keep 1 played{' '}
                {CARD_LABELS[game.pendingParisFlag.color]} card toward your French Flag (+4 pts for
                Blue + White + Red)?
              </strong>
              {canControl ? (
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
              ) : (
                <span className="muted-sub">Waiting for {activePlayer.name} to decide…</span>
              )}
            </div>
          )}

          {selectedRoute && canControl && routePaymentOptions.length > 0 && (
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
                    onClick={() => claimSelectedRoute(selectedRoute, opt.cardsUsed)}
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
              {routeAllowsSubstitutes(map, selectedRoute) && (
                <SubstitutePaymentPicker
                  key={selectedRoute.id}
                  map={map}
                  route={selectedRoute}
                  hand={activePlayer.hand}
                  onClaim={(cards) => claimSelectedRoute(selectedRoute, cards)}
                />
              )}
            </div>
          )}

          {selectedStationCityId && canControl && stationPaymentOptions.length > 0 && (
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
            interactive={canControl}
            highlightedCities={highlightedCities}
            highlightedRoutes={highlightedRoutes}
            citySelectMode={
              game.phase === 'setup-depots'
                ? placingMyDepot
                  ? 'depot'
                  : 'none'
                : canControl
                  ? citySelectMode
                  : 'none'
            }
            onSelectRoute={handleSelectRoute}
            onSelectCity={handleSelectCity}
          />

          {/* Bottom Player Hand & Destination Tickets */}
          <div className="player-bottom-bar">
            <div className="hand-section">
              <div className="section-label">
                <span>
                  <Icon name="cards" size={14} /> {viewingPlayer.name}&apos;s Hand (
                  {handTotal(viewingPlayer.hand)} cards)
                </span>
                {map.locomotiveUsage !== 'all' && (
                  <span className="rule-hint-pill">
                    Locos: {map.locomotiveUsage === 'tunnels-only' ? 'Tunnels only' : 'Ferries & Tunnels only'}
                  </span>
                )}
              </div>
              {/* Keyed by player so hot-seat handovers don't pulse every card */}
              <div className="hand-cards-row" key={viewingPlayer.id}>
                {ALL_CARD_COLORS.map((c) => {
                  if (c !== 'locomotive' && !map.deckColors.includes(c)) return null;
                  return <HandCard key={c} color={c} count={viewingPlayer.hand[c] ?? 0} />;
                })}
              </div>
            </div>

            <div className="tickets-section">
              <div className="section-label">
                <span>
                  <Icon name="ticket" size={14} /> Destination Tickets ({viewingPlayer.tickets.length})
                </span>
                <span className="muted-sub">Hover to locate on map</span>
              </div>
              <div className="tickets-row" key={viewingPlayer.id}>
                {viewingPlayer.tickets.map((t) => {
                  const evalRes = evaluateTicket(t, viewingEffectiveRoutes);
                  return (
                    <TicketStub
                      key={t.id}
                      name={formatTicketName(t)}
                      points={evalRes.points}
                      completed={evalRes.completed}
                      onHover={(hovering) => setHoveredTicket(hovering ? t : null)}
                    />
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

            {needsWarehousePlacementFirst && canControl && (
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
                      <Icon name="warehouse" size={12} /> {p.name} ({p.warehouseCards.length})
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
                  !canControl ||
                  game.phase !== 'playing' ||
                  Boolean(activePlayer.pendingTickets) ||
                  blockedSecondLoco ||
                  needsWarehousePlacementFirst;

                return (
                  <FaceUpCard
                    key={idx}
                    color={c}
                    disabled={disabled}
                    showTwoDrawBadge={isLoco && map.faceUpLocoCostsTwoDraws}
                    onDraw={(el) => {
                      armCardFlight(el);
                      dispatch({
                        type: 'drawFaceUpCard',
                        playerId: activePlayer.id,
                        slotIndex: idx,
                      });
                    }}
                  />
                );
              })}
            </div>

            <div className="deck-actions-grid">
              <button
                className="btn btn-primary deck-draw-btn"
                disabled={
                  !canControl ||
                  game.phase !== 'playing' ||
                  Boolean(activePlayer.pendingTickets) ||
                  needsWarehousePlacementFirst ||
                  game.trainDeck.length + game.trainDiscard.length === 0
                }
                onClick={(e) => {
                  armCardFlight(e.currentTarget.querySelector('.deck-stack'));
                  dispatch({
                    type: 'drawDeckCard',
                    playerId: activePlayer.id,
                  });
                }}
              >
                <span className="deck-stack" aria-hidden>
                  <CardBack className="deck-back-under" />
                  <CardBack />
                </span>
                Blind Draw ({game.trainDeck.length} deck / {game.trainDiscard.length} disc)
              </button>

              <button
                className="btn btn-secondary"
                disabled={
                  !canControl ||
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
                <Icon name="ticket" size={15} /> Draw Tickets ({game.ticketDeck.length} left)
              </button>

              {map.stationsPerPlayer > 0 && (
                <button
                  className="btn btn-secondary"
                  disabled={
                    !canControl ||
                    game.phase !== 'playing' ||
                    game.drawsTakenThisTurn > 0 ||
                    activePlayer.stationsRemaining <= 0 ||
                    getStationPaymentOptions(game, activePlayer.id).length === 0
                  }
                  onClick={() =>
                    setCitySelectMode(citySelectMode === 'station' ? 'none' : 'station')
                  }
                >
                  <Icon name="station" size={15} /> Build Station ({activePlayer.stationsRemaining} left)
                </button>
              )}

              {game.warehousesAndDepots && (
                <button
                  className="btn btn-secondary"
                  disabled={
                    !canControl || game.phase !== 'playing' || activePlayer.depotsRemaining <= 0
                  }
                  onClick={() =>
                    setCitySelectMode(citySelectMode === 'depot' ? 'none' : 'depot')
                  }
                >
                  <Icon name="depot" size={15} /> Place Depot (Free · {activePlayer.depotsRemaining} left)
                </button>
              )}
            </div>
          </div>

          {/* Players Standings Panel */}
          <div className="sidebar-panel">
            <div className="panel-title">Players</div>
            <div className="players-list">
              {game.players.map((p, idx) => (
                <PlayerRow
                  key={p.id}
                  player={p}
                  isTurn={idx === game.currentPlayerIndex}
                  handCount={handTotal(p.hand)}
                  pieceName={map.pieceName}
                >
                  {map.stationsPerPlayer > 0 && (
                    <span title="Stations left">
                      <Icon name="station" size={13} /> {p.stationsRemaining}
                    </span>
                  )}
                  {map.id === 'legendary-asia' && p.mountainTrainsDiscarded > 0 && (
                    <span title="Trains on Mountain Crossings">
                      <Icon name="mountain" size={13} /> {p.mountainTrainsDiscarded}X
                    </span>
                  )}
                  {map.id === 'paris' && (
                    <span title="French Flags completed (cards held)">
                      <Icon name="flag" size={13} /> {p.parisFlagsCompleted} ({p.parisFlagCards.join('/') || '—'})
                    </span>
                  )}
                  {game.warehousesAndDepots && (
                    <span title="Depots left · Warehouse cards">
                      <Icon name="depot" size={13} /> {p.depotsRemaining} · <Icon name="warehouse" size={13} />{' '}
                      {p.warehouseCards.length}
                    </span>
                  )}
                </PlayerRow>
              ))}
            </div>
          </div>

          {/* Route Scoring Reference Table */}
          <div className="sidebar-panel compact-panel">
            <div className="panel-title">Route Scoring Table</div>
            <div className="scoring-mini-table">
              {Object.entries(map.routeScoring).map(([len, pts]) => (
                <div key={len} className="score-cell">
                  <div className="score-len">
                    {len} <Icon name="train" size={11} />
                  </div>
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
                <h2>
                  <Icon name="trophy" size={22} className="title-icon" /> Game Over — Final Score Breakdown
                </h2>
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
                  <Icon name="eye" size={15} /> Inspect Board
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
                          <strong>{b.playerName}</strong>{' '}
                          {isWinner && <Icon name="crown" size={15} className="winner-crown" title="Winner" />}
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
                            {b.longestPathLength} <Icon name="train" size={12} />{' '}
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
            <Icon name="trophy" size={16} /> Show Final Scoreboard
          </button>
        </div>
      )}

      {showRules && (
        <RulebookModal onClose={() => setShowRules(false)} initialTopicId={map.id} />
      )}
    </div>
  );
};
