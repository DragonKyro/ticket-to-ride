import React, { useMemo, useState } from 'react';
import type { CardColor, CityDef, GameState, PlayerState, RouteDef, TicketDef, TrainColor } from '@/game/types';
import { getMapConfig } from '@/game/maps';
import { NORTHERN_LIGHTS_BONUS_CARDS } from '@/game/maps/northernLights';
import {
  ALL_CARD_COLORS,
  drawableTicketCount,
  getClaimPaymentOptions,
  getStationPaymentOptions,
  handTotal,
  isRouteAvailableForPlayer,
  routeAllowsSubstitutes,
  shipHandTotal,
} from '@/game/engine';
import { evaluateTicket, findOptimalStationAssignments, getPlayerOwnedRoutes } from '@/game/graph';
import { isOnline, useGameStore } from '@/store/gameStore';
import { useNetworkStore } from '@/store/networkStore';
import { BoardMap, type CitySelectMode } from './BoardMap';
import { ClaimPanel } from './ClaimPanel';
import { armCardFlight } from './fx';
import { GameOverModal, UkTechModal } from './GameModals';
import {
  CARD_LABELS,
  FaceUpCard,
  FaceUpShipCard,
  HandCard,
  PlayerRow,
  RevealCard,
  ShipHandCard,
  TerrainCard,
  TicketStub,
} from './GamePieces';
import { RulebookModal } from './RulebookModal';
import { BrandMark, CardBack, Icon, PLAYER_COLOR_HEX, ROUTE_COLOR_HEX, trainCardStyle, TrainCardArt } from './svgArt';

type ScreenMode = 'none' | 'station' | 'depot' | 'harbor';

export const GameScreen: React.FC = () => {
  const game = useGameStore((s) => s.game);
  // All hooks live in GameView so they always run in the same order
  return game ? <GameView game={game} /> : null;
};

const GameView: React.FC<{ game: GameState }> = ({ game }) => {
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
  const [citySelectMode, setCitySelectMode] = useState<ScreenMode>('none');
  const [selectedStationCityId, setSelectedStationCityId] = useState<string | null>(null);
  const [harborCityId, setHarborCityId] = useState<string | null>(null);
  const [franceTrackColor, setFranceTrackColor] = useState<TrainColor>('blue');
  const [showUkTechModal, setShowUkTechModal] = useState(false);
  const [hoveredTicket, setHoveredTicket] = useState<TicketDef | null>(null);
  const [keptTicketIds, setKeptTicketIds] = useState<string[]>([]);
  const [sharedTicketId, setSharedTicketId] = useState<string>('');
  const [pieceTrains, setPieceTrains] = useState<number | null>(null);
  const [refillFrom, setRefillFrom] = useState<'train' | 'ship'>('train');
  const [toTeamRack, setToTeamRack] = useState(false);
  const [germanyShort, setGermanyShort] = useState(2);
  const [exchangeCount, setExchangeCount] = useState(1);
  const [touristSymbol, setTouristSymbol] = useState<string>('');
  const [shareIds, setShareIds] = useState<string[] | null>(null);
  const [showRules, setShowRules] = useState(false);
  const [inspectBoardAfterGame, setInspectBoardAfterGame] = useState(false);
  const [chatText, setChatText] = useState('');

  const map = getMapConfig(game.mapId);
  const variant = map.variants.find((v) => v.id === game.variantId) ?? map.variants[0]!;
  const cityById = useMemo(() => new Map(map.cities.map((c) => [c.id, c])), [map]);
  const cityName = (id: string) => cityById.get(id)?.name ?? id;

  const activePlayer = game.players[game.currentPlayerIndex]!;
  const myOnlineSeat = online ? game.players.find((p) => uuidForPlayer(p.id) === myUuid) : undefined;

  /** Whether this screen may act for `p`: never for bots, and online only for your own seat. */
  const controls = (p: PlayerState | undefined) => Boolean(p && (online ? p.id === myOnlineSeat?.id : !p.isAI));
  const canControl = controls(activePlayer);

  // Hot-seat setup walks through each human with something to decide; online you only see your own seat
  const firstHuman = (pred: (p: PlayerState, i: number) => boolean) =>
    online ? (myOnlineSeat && pred(myOnlineSeat, game.players.indexOf(myOnlineSeat)) ? myOnlineSeat : undefined) : game.players.find((p, i) => !p.isAI && pred(p, i));
  const simultaneousPhase = game.phase === 'setup-tickets' || game.phase === 'iberia-draft-keep';
  const ticketChooser = simultaneousPhase ? firstHuman((p) => Boolean(p.pendingTickets)) : undefined;
  const mixChooser = game.phase === 'setup-tickets' ? firstHuman((p) => Boolean(p.germanyMixPending)) : undefined;
  const draft = game.phase === 'iberia-draft' ? game.iberiaDraft : null;
  const drafter = draft ? firstHuman((_, i) => !draft.picked[i]) : undefined;

  const viewingPlayer =
    myOnlineSeat ??
    ticketChooser ??
    mixChooser ??
    drafter ??
    (!activePlayer.isAI ? activePlayer : game.players.find((p) => !p.isAI) ?? activePlayer);
  const pendingOffer = controls(viewingPlayer) ? viewingPlayer.pendingTickets : null;
  const viewingTeam = viewingPlayer.teamId !== undefined ? game.teams.find((t) => t.id === viewingPlayer.teamId) : undefined;

  const offerKey = pendingOffer ? [...(pendingOffer.longTickets ?? []), ...pendingOffer.tickets].map((t) => t.id).join(',') : '';
  React.useEffect(() => {
    if (pendingOffer) {
      const ids = [
        ...(pendingOffer.longTickets?.slice(0, 1).map((t) => t.id) ?? []),
        ...pendingOffer.tickets.map((t) => t.id),
      ];
      setKeptTicketIds(pendingOffer.maxKeep !== undefined ? ids.slice(0, pendingOffer.maxKeep) : ids);
      setSharedTicketId('');
    } else {
      setKeptTicketIds([]);
    }
    // re-sync only when a different offer appears
  }, [viewingPlayer.id, offerKey]);

  const viewingEffectiveRoutes = useMemo(() => {
    const shared = getPlayerOwnedRoutes(map, game, viewingPlayer.id, true);
    return findOptimalStationAssignments(map, game.claimedRoutes, viewingPlayer.id, viewingPlayer.stationsBuilt, viewingPlayer.tickets, shared)
      .effectiveRoutes;
  }, [map, game, viewingPlayer]);

  const highlightedCities = useMemo(() => {
    const set = new Set<string>();
    if (hoveredTicket) {
      set.add(hoveredTicket.from);
      if (hoveredTicket.countryPoints) for (const cp of hoveredTicket.countryPoints) set.add(cp.countryId);
      else if (hoveredTicket.tourStops) for (const st of hoveredTicket.tourStops) set.add(st);
      else set.add(hoveredTicket.to);
    }
    const r = selectedRouteId ? map.routes.find((x) => x.id === selectedRouteId) : undefined;
    if (r) {
      set.add(r.from);
      set.add(r.to);
    }
    return set;
  }, [hoveredTicket, selectedRouteId, map.routes]);

  const highlightedRoutes = useMemo(() => {
    const set = new Set<string>();
    if (selectedRouteId) set.add(selectedRouteId);
    if (game.phase === 'game-over' && game.finalScores) {
      for (const b of game.finalScores) if (b.longestPathBonus > 0) for (const rId of b.longestPathRouteIds) set.add(rId);
    }
    return set;
  }, [selectedRouteId, game.phase, game.finalScores]);

  const selectedRoute = selectedRouteId ? (map.routes.find((r) => r.id === selectedRouteId) ?? null) : null;
  const routePaymentOptions = selectedRoute ? getClaimPaymentOptions(game, activePlayer.id, selectedRoute.id) : [];
  const stationPaymentOptions =
    selectedStationCityId && map.stationsPerPlayer > 0 ? getStationPaymentOptions(game, activePlayer.id) : [];

  // Setup steps taken in turn order (Old West cities, SF stacks, Depots)
  const setupActor =
    game.phase === 'setup-old-west-city' || game.phase === 'setup-depots' || game.phase === 'setup-tourist-stacks'
      ? game.players[game.setupDepotPlayerIndex ?? 0]
      : undefined;
  const placingMine = controls(setupActor);

  const playing = game.phase === 'playing';
  const midDraw = game.drawsTakenThisTurn > 0 || Boolean(game.warehouseCardPlacedThisTurn);
  const ukPending = Boolean(activePlayer.ukSecondClaimPending) || activePlayer.technologies.includes('right_of_way');
  const waterTendersOpen =
    activePlayer.technologies.includes('water_tenders') && game.drawsTakenThisTurn === 2 && !game.faceUpDrawnThisTurn;
  const canStartAction = canControl && playing && !midDraw && !activePlayer.pendingTickets && !ukPending;
  const ticketsBlocked = Boolean(variant.iberiaFestivalRules && game.iberiaDraftsCompleted < 2);
  const needsWarehousePlacementFirst =
    game.warehousesAndDepots &&
    playing &&
    game.drawsTakenThisTurn === 0 &&
    !game.warehouseCardPlacedThisTurn &&
    game.trainDeck.length + game.trainDiscard.length > 0;
  const canDraw = canControl && playing && !activePlayer.pendingTickets && !ukPending && !needsWarehousePlacementFirst;

  const boardMode: CitySelectMode =
    game.phase === 'setup-old-west-city'
      ? placingMine
        ? 'old-west-start'
        : 'none'
      : game.phase === 'setup-depots'
        ? placingMine
          ? 'depot'
          : 'none'
        : game.phase === 'setup-tourist-stacks'
          ? placingMine && touristSymbol
            ? 'tourist-stack'
            : 'none'
          : canControl
            ? citySelectMode
            : 'none';

  const handleSelectRoute = (route: RouteDef) => {
    if (game.phase === 'france-Place-track') {
      if (canControl) dispatch({ type: 'buildTrackBed', playerId: activePlayer.id, routeId: route.id, color: franceTrackColor });
      return;
    }
    if (!playing || !canControl) return;
    const avail = isRouteAvailableForPlayer(game, activePlayer.id, route);
    if (!avail.ok) {
      useGameStore.setState({ error: avail.reason ?? 'Route cannot be claimed.' });
      return;
    }
    const opts = getClaimPaymentOptions(game, activePlayer.id, route.id);
    if (opts.length === 0 && !routeAllowsSubstitutes(map, route)) {
      useGameStore.setState({ error: `You don't have the cards to claim ${cityName(route.from)} – ${cityName(route.to)}.` });
      return;
    }
    setSelectedRouteId(route.id);
  };

  const handleSelectCity = (city: CityDef) => {
    if (game.phase === 'setup-old-west-city') {
      if (placingMine) dispatch({ type: 'placeStartingCity', playerId: setupActor!.id, cityId: city.id });
      return;
    }
    if (game.phase === 'setup-depots') {
      if (placingMine) dispatch({ type: 'placeDepot', playerId: setupActor!.id, cityId: city.id });
      return;
    }
    if (game.phase === 'setup-tourist-stacks') {
      if (placingMine && touristSymbol) {
        dispatch({ type: 'placeTouristStack', playerId: setupActor!.id, cityId: city.id, symbol: touristSymbol });
        setTouristSymbol('');
      }
      return;
    }
    if (!canControl) return;
    if (citySelectMode === 'depot') {
      dispatch({ type: 'placeDepot', playerId: activePlayer.id, cityId: city.id });
    } else if (citySelectMode === 'harbor') {
      setHarborCityId(city.id);
    } else if (citySelectMode === 'station') {
      const opts = getStationPaymentOptions(game, activePlayer.id);
      if (opts.length === 1) {
        dispatch({ type: 'buildStation', playerId: activePlayer.id, cityId: city.id, cardsUsed: opts[0]!.cardsUsed });
      } else if (opts.length > 1) {
        setSelectedStationCityId(city.id);
      } else {
        useGameStore.setState({ error: 'Not enough matching cards to build a Station.' });
      }
    }
    setCitySelectMode('none');
  };

  const formatTicketName = (t: TicketDef) => {
    if (t.tourStops && t.tourStops.length > 0) return `Tour: ${t.tourStops.map(cityName).join(' → ')}`;
    if (t.countryPoints && t.countryPoints.length > 0) {
      return `${cityName(t.from)} → ${t.countryPoints.map((cp) => `${cityName(cp.countryId)} (${cp.points})`).join(' / ')}`;
    }
    return `${cityName(t.from)} → ${cityName(t.to)}`;
  };

  const effectiveHand = (p: PlayerState) => {
    const team = p.teamId !== undefined ? game.teams.find((t) => t.id === p.teamId) : undefined;
    const h = { ...p.hand };
    if (team) for (const c of ALL_CARD_COLORS) h[c] = (h[c] ?? 0) + (team.sharedHand[c] ?? 0);
    return h;
  };

  const rsTotalPieces = map.trainsPerPlayer + (map.shipsPerPlayer ?? 0);
  const rsMinTrains = rsTotalPieces - (map.maxShipsInBox ?? rsTotalPieces);
  const rsMaxTrains = map.maxTrainsInBox ?? rsTotalPieces;

  return (
    <div className="game-layout">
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
            className={`turn-indicator ${canControl && viewingPlayer.id === activePlayer.id ? 'your-turn' : ''}`}
            style={{ borderColor: PLAYER_COLOR_HEX[activePlayer.color].main }}
          >
            <span className="color-dot" style={{ background: PLAYER_COLOR_HEX[activePlayer.color].main }} />
            Turn {game.turnNumber}: <strong>{activePlayer.name}</strong>
            {game.drawsTakenThisTurn > 0 ? ' (drawing…)' : ''}
          </span>
        </div>

        <div className="topbar-right">
          {!online && (
            <button className="btn btn-sm btn-secondary" disabled={undoStack.length === 0} onClick={undo} title="Undo last move">
              <Icon name="undo" size={14} /> Undo
            </button>
          )}
          <button className="btn btn-sm btn-secondary" onClick={() => setAiSpeed(aiSpeed === 'normal' ? 'fast' : 'normal')}>
            <Icon name={aiSpeed === 'fast' ? 'bolt' : 'bot'} size={14} /> AI: {aiSpeed === 'fast' ? 'Fast' : 'Normal'}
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

      <div className="game-main">
        <div className="board-column">
          {/* Germany setup: announce the Short/Long mix */}
          {mixChooser && (
            <div className="action-banner">
              <strong>
                <Icon name="ticket" size={16} className="banner-icon" /> {mixChooser.name}: how many of your{' '}
                {variant.initialTicketsDeal} starting tickets come from the Short deck? (the rest are Long)
              </strong>
              <div className="banner-actions">
                {Array.from({ length: variant.initialTicketsDeal + 1 }, (_, n) => (
                  <button
                    key={n}
                    className="btn btn-sm btn-primary"
                    onClick={() => dispatch({ type: 'chooseTicketMix', playerId: mixChooser.id, shortCount: n })}
                  >
                    {n} Short + {variant.initialTicketsDeal - n} Long
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Iberia: ticket draft */}
          {draft && (
            <div className="action-banner ticket-offer-banner">
              {drafter ? (
                <>
                  <div className="banner-header">
                    <strong>
                      <Icon name="ticket" size={16} className="banner-icon" /> {drafter.name}: pick 1 ticket, then pass the rest to the{' '}
                      {draft.direction === 1 ? 'left' : 'right'} ({draft.drafted[game.players.indexOf(drafter)]!.length}/6 drafted)
                    </strong>
                    <span className="muted-sub">Hover a ticket to see its cities.</span>
                  </div>
                  <div className="ticket-offer-list">
                    {draft.packets[game.players.indexOf(drafter)]!.map((t, i) => (
                      <button
                        key={t.id}
                        className="ticket-choice-card deal-in"
                        style={{ animationDelay: `${i * 60}ms` }}
                        onMouseEnter={() => setHoveredTicket(t)}
                        onMouseLeave={() => setHoveredTicket(null)}
                        onClick={() => dispatch({ type: 'draftPick', playerId: drafter.id, ticketId: t.id })}
                      >
                        <span className="ticket-route-text">{formatTicketName(t)}</span>
                        <span className="ticket-pts-badge">{t.points} pts</span>
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <strong>
                  <Icon name="ticket" size={16} className="banner-icon" /> Ticket draft: waiting for the other players to pick…
                </strong>
              )}
            </div>
          )}

          {/* Destination ticket offer */}
          {pendingOffer && (
            <div className="action-banner ticket-offer-banner">
              <div className="banner-header">
                <strong>
                  <Icon name="ticket" size={16} className="banner-icon" /> {viewingPlayer.name}:{' '}
                  {pendingOffer.maxKeep !== undefined
                    ? `keep exactly ${pendingOffer.maxKeep} Destination Tickets`
                    : `choose Destination Tickets to keep (minimum ${pendingOffer.minKeep}${pendingOffer.maxLongKeep !== undefined ? `, max ${pendingOffer.maxLongKeep} Long Route` : ''})`}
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
                        onChange={() =>
                          setKeptTicketIds((prev) => (prev.includes(t.id) ? prev.filter((x) => x !== t.id) : [...prev, t.id]))
                        }
                      />
                      <span className="ticket-route-text">{formatTicketName(t)}</span>
                      <span className="ticket-pts-badge">
                        {t.isLong ? 'LONG · ' : ''}
                        {t.tourExactPoints ? `${t.points}/${t.tourExactPoints}` : t.points} pts
                      </span>
                    </label>
                  );
                })}
              </div>
              {variant.teamAsiaRules && keptTicketIds.length > 0 && (
                <div className="claim-choice">
                  <span className="claim-choice-label">Put on the team ticket rack:</span>
                  <div className="claim-choice-chips">
                    {keptTicketIds.map((id) => {
                      const t = [...(pendingOffer.longTickets ?? []), ...pendingOffer.tickets].find((x) => x.id === id);
                      if (!t) return null;
                      const active = (sharedTicketId || keptTicketIds[0]) === id;
                      return (
                        <button key={id} className={`choice-chip ${active ? 'active' : ''}`} onClick={() => setSharedTicketId(id)}>
                          {formatTicketName(t)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
              {variant.railsAndSailsRules && pendingOffer.isInitial && (
                <label className="piece-split">
                  <span>
                    <Icon name="train" size={14} /> {pieceTrains ?? map.trainsPerPlayer} trains ·{' '}
                    <Icon name="ship" size={14} /> {rsTotalPieces - (pieceTrains ?? map.trainsPerPlayer)} ships
                  </span>
                  <input
                    type="range"
                    min={rsMinTrains}
                    max={rsMaxTrains}
                    value={pieceTrains ?? map.trainsPerPlayer}
                    onChange={(e) => setPieceTrains(Number(e.target.value))}
                  />
                </label>
              )}
              <button
                className="btn btn-primary"
                disabled={
                  keptTicketIds.length < pendingOffer.minKeep ||
                  (pendingOffer.maxKeep !== undefined && keptTicketIds.length !== pendingOffer.maxKeep)
                }
                onClick={() =>
                  dispatch({
                    type: 'keepTickets',
                    playerId: viewingPlayer.id,
                    keptTicketIds,
                    sharedTicketId: variant.teamAsiaRules ? sharedTicketId || keptTicketIds[0] : undefined,
                    pieceSplit:
                      variant.railsAndSailsRules && pendingOffer.isInitial && pieceTrains !== null
                        ? { trains: pieceTrains }
                        : undefined,
                  })
                }
              >
                Keep {keptTicketIds.length} Ticket{keptTicketIds.length === 1 ? '' : 's'}
              </button>
            </div>
          )}

          {simultaneousPhase && !pendingOffer && !mixChooser && (
            <div className="action-banner">
              <strong>
                <Icon name="ticket" size={16} className="banner-icon" /> Waiting for the other players to choose their Destination
                Tickets…
              </strong>
            </div>
          )}

          {game.phase === 'setup-old-west-city' && (
            <div className="action-banner">
              <strong>
                <Icon name="flag" size={16} className="banner-icon" />{' '}
                {placingMine
                  ? `${setupActor?.name}: click any city (except Roswell) for your Starting City Marker.`
                  : `Waiting for ${setupActor?.name} to choose a Starting City…`}
              </strong>
            </div>
          )}

          {game.phase === 'setup-tourist-stacks' && (
            <div className="action-banner">
              <strong>
                <Icon name="medal" size={16} className="banner-icon" />{' '}
                {placingMine
                  ? `${setupActor?.name}: choose a Tourist token stack, then click a location without a stack.`
                  : `Waiting for ${setupActor?.name} to place a Tourist token stack…`}
              </strong>
              {placingMine && (
                <div className="banner-actions">
                  {(game.sfPendingStacks ?? []).map((sym) => (
                    <button
                      key={sym}
                      className={`btn btn-sm ${touristSymbol === sym ? 'btn-primary' : 'btn-secondary'}`}
                      onClick={() => setTouristSymbol(sym)}
                    >
                      <Icon name="medal" size={13} /> {sym.replace(/_/g, ' ')}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {game.phase === 'setup-depots' && (
            <div className="action-banner">
              <strong>
                <Icon name="depot" size={16} className="banner-icon" />{' '}
                {placingMine
                  ? `${setupActor?.name}: click any empty city to place your starting Train Depot.`
                  : `Waiting for ${setupActor?.name} to place their starting Train Depot…`}
              </strong>
            </div>
          )}

          {game.phase === 'france-Place-track' && (
            <div className="action-banner">
              <strong>
                <Icon name="route" size={16} className="banner-icon" />{' '}
                {canControl
                  ? 'Build a Track Piece: choose its color, then click a dashed Track Bed on the map.'
                  : `Waiting for ${activePlayer.name} to build a Track Piece…`}
              </strong>
              {canControl && (
                <div className="banner-actions track-colors">
                  {map.deckColors.map((col) => (
                    <button
                      key={col}
                      className={`tcard tcard-mini track-color ${franceTrackColor === col ? 'selected' : ''}`}
                      style={trainCardStyle(col)}
                      onClick={() => setFranceTrackColor(col)}
                    >
                      <TrainCardArt color={col} iconSize={13} />
                      <span className="mini-label">{CARD_LABELS[col]}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* UK one-shot Technologies and Water Tenders */}
          {canControl && playing && (ukPending || waterTendersOpen) && (
            <div className="action-banner">
              <strong>
                <Icon name="gear" size={16} className="banner-icon" />{' '}
                {activePlayer.ukSecondClaimPending
                  ? 'Thermocompressor: claim a second route this turn, or end your turn.'
                  : ukPending
                    ? 'Right of Way: claim a route another player already owns, or end your turn.'
                    : 'Water Tenders: draw a 3rd blind card, or end your turn.'}
              </strong>
              <button className="btn btn-sm btn-secondary" onClick={() => dispatch({ type: 'endTurn', playerId: activePlayer.id })}>
                <Icon name="stop" size={13} /> End Turn
              </button>
            </div>
          )}

          {citySelectMode !== 'none' && canControl && (
            <div className="action-banner">
              <strong>
                <Icon
                  name={citySelectMode === 'station' ? 'station' : citySelectMode === 'harbor' ? 'ferry' : 'depot'}
                  size={16}
                  className="banner-icon"
                />{' '}
                Click {citySelectMode === 'harbor' ? 'a port city you have a route into' : 'an unoccupied city'} for your{' '}
                {citySelectMode === 'station' ? 'Train Station' : citySelectMode === 'harbor' ? 'Harbor' : 'Train Depot'}.
              </strong>
              <button className="btn btn-sm btn-secondary" onClick={() => setCitySelectMode('none')}>
                Cancel
              </button>
            </div>
          )}

          {/* Rails & Sails: Harbor payment */}
          {harborCityId && canControl && (
            <div className="action-banner">
              <strong>
                <Icon name="ferry" size={16} className="banner-icon" /> Build a Harbor in {cityName(harborCityId)}: 2 Train cards with
                the harbor symbol + 2 Single-Ship cards of one color (Wilds replace any)
              </strong>
              <div className="banner-actions">
                {map.deckColors.flatMap((col) => {
                  const trains = Math.min(activePlayer.hand[col] ?? 0, activePlayer.harborTrainCards?.[col] ?? 0);
                  const ships = activePlayer.shipHand[col]?.single ?? 0;
                  const wilds = activePlayer.hand.locomotive ?? 0;
                  return [0, 1, 2, 3, 4]
                    .filter((w) => w <= wilds && 2 - Math.min(2, w) <= trains && 2 - Math.max(0, Math.min(2, w - 2)) <= ships)
                    .map((w) => (
                      <button
                        key={`${col}-${w}`}
                        className="btn btn-sm btn-primary"
                        onClick={() => {
                          dispatch({ type: 'buildHarbor', playerId: activePlayer.id, cityId: harborCityId, color: col, wildsUsed: w });
                          setHarborCityId(null);
                        }}
                      >
                        <span className="choice-swatch" style={{ background: ROUTE_COLOR_HEX[col].fill }} />
                        {CARD_LABELS[col]}
                        {w > 0 ? ` + ${w} Wild` : ''}
                      </button>
                    ));
                })}
                <button className="btn btn-sm btn-secondary" onClick={() => setHarborCityId(null)}>
                  Cancel
                </button>
              </div>
            </div>
          )}

          {game.phase === 'tunnel-resolve' && game.pendingTunnel && (
            <div className="action-banner tunnel-banner">
              <div>
                <strong className="tunnel-title">
                  <Icon name="tunnel" size={16} className="banner-icon" /> Tunnel{' '}
                  {(() => {
                    const tr = map.routes.find((r) => r.id === game.pendingTunnel!.routeId);
                    return tr ? `${cityName(tr.from)} – ${cityName(tr.to)}` : game.pendingTunnel.routeId;
                  })()}
                  : revealed
                  <span className="reveal-row">
                    {game.pendingTunnel.revealedCards.map((c, i) => (
                      <RevealCard key={i} color={c} index={i} />
                    ))}
                  </span>
                </strong>
                <p>
                  {canControl ? 'You' : activePlayer.name} must play <strong>{game.pendingTunnel.extraCountRequired}</strong> extra{' '}
                  {game.pendingTunnel.playedColor === 'locomotive' ? 'Locomotive' : `${CARD_LABELS[game.pendingTunnel.playedColor]} or Locomotive`}{' '}
                  card(s), or give up and keep the cards.
                </p>
              </div>
              {canControl ? (
                <div className="banner-actions">
                  {(() => {
                    const pt = game.pendingTunnel!;
                    const req = pt.extraCountRequired;
                    const hand = effectiveHand(activePlayer);
                    const remColor =
                      pt.playedColor === 'locomotive' ? 0 : Math.max(0, (hand[pt.playedColor] ?? 0) - (pt.initialCards[pt.playedColor] ?? 0));
                    const remLoco = Math.max(0, (hand.locomotive ?? 0) - (pt.initialCards.locomotive ?? 0));
                    const combos: { label: string; extra: Partial<Record<CardColor, number>> }[] = [];
                    for (let cUsed = Math.min(remColor, req); cUsed >= 0; cUsed--) {
                      const lUsed = req - cUsed;
                      if (lUsed > remLoco) continue;
                      const extra: Partial<Record<CardColor, number>> = {};
                      if (cUsed > 0 && pt.playedColor !== 'locomotive') extra[pt.playedColor] = cUsed;
                      if (lUsed > 0) extra.locomotive = lUsed;
                      combos.push({
                        label: `Pay ${[cUsed > 0 ? `${cUsed} ${CARD_LABELS[pt.playedColor]}` : '', lUsed > 0 ? `${lUsed} Loco` : ''].filter(Boolean).join(' + ')}`,
                        extra,
                      });
                    }
                    return combos.map((cb, idx) => (
                      <button
                        key={idx}
                        className="btn btn-primary"
                        onClick={() => dispatch({ type: 'resolveTunnel', playerId: activePlayer.id, accept: true, extraCards: cb.extra })}
                      >
                        {cb.label}
                      </button>
                    ));
                  })()}
                  <button className="btn btn-secondary" onClick={() => dispatch({ type: 'resolveTunnel', playerId: activePlayer.id, accept: false })}>
                    Give Up (Keep Cards)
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
                <Icon name="flag" size={16} className="banner-icon" /> French Flag: keep 1 played {CARD_LABELS[game.pendingParisFlag.color]} card
                toward a flag (Blue + White + Red = +4)?
              </strong>
              {canControl ? (
                <div className="banner-actions">
                  <button className="btn btn-primary" onClick={() => dispatch({ type: 'resolveParisFlag', playerId: activePlayer.id, keepCard: true })}>
                    Keep {CARD_LABELS[game.pendingParisFlag.color]} Card
                  </button>
                  <button className="btn btn-secondary" onClick={() => dispatch({ type: 'resolveParisFlag', playerId: activePlayer.id, keepCard: false })}>
                    Discard Normally
                  </button>
                </div>
              ) : (
                <span className="muted-sub">Waiting for {activePlayer.name} to decide…</span>
              )}
            </div>
          )}

          {selectedRoute && canControl && playing && (
            <ClaimPanel
              key={selectedRoute.id}
              game={game}
              map={map}
              variant={variant}
              route={selectedRoute}
              player={activePlayer}
              options={routePaymentOptions}
              onClaim={(cardsUsed, extras) => {
                dispatch({ type: 'claimRoute', playerId: activePlayer.id, routeId: selectedRoute.id, cardsUsed, ...extras });
                setSelectedRouteId(null);
              }}
              onCancel={() => setSelectedRouteId(null)}
            />
          )}

          {selectedStationCityId && canControl && stationPaymentOptions.length > 0 && (
            <div className="action-banner">
              <strong>
                <Icon name="station" size={16} className="banner-icon" /> Build a Station in {cityName(selectedStationCityId)}: choose cards
              </strong>
              <div className="banner-actions">
                {stationPaymentOptions.map((opt, i) => (
                  <button
                    key={i}
                    className="btn btn-primary btn-sm"
                    onClick={() => {
                      dispatch({ type: 'buildStation', playerId: activePlayer.id, cityId: selectedStationCityId, cardsUsed: opt.cardsUsed });
                      setSelectedStationCityId(null);
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
                <button className="btn btn-secondary btn-sm" onClick={() => setSelectedStationCityId(null)}>
                  Cancel
                </button>
              </div>
            </div>
          )}

          <BoardMap
            map={map}
            game={game}
            activePlayerId={activePlayer.id}
            interactive={canControl}
            highlightedCities={highlightedCities}
            highlightedRoutes={highlightedRoutes}
            citySelectMode={boardMode}
            onSelectRoute={handleSelectRoute}
            onSelectCity={handleSelectCity}
          />

          <div className="player-bottom-bar">
            <div className="hand-section">
              <div className="section-label">
                <span>
                  <Icon name="cards" size={14} /> {viewingPlayer.name}&apos;s Hand ({handTotal(viewingPlayer.hand)} cards
                  {variant.railsAndSailsRules ? ` + ${shipHandTotal(viewingPlayer.shipHand)} ship cards` : ''})
                </span>
                {map.locomotiveUsage !== 'all' && (
                  <span className="rule-hint-pill">
                    Locos: {map.locomotiveUsage === 'tunnels-only' ? 'Tunnels only' : 'Ferries & Tunnels only'}
                  </span>
                )}
              </div>
              {/* Keyed by player so hot-seat handovers don't pulse every card */}
              <div className="hand-cards-row" key={viewingPlayer.id}>
                {ALL_CARD_COLORS.map((c) =>
                  c !== 'locomotive' && !map.deckColors.includes(c) ? null : (
                    <HandCard
                      key={c}
                      color={c}
                      count={viewingPlayer.hand[c] ?? 0}
                      harbor={c !== 'locomotive' ? viewingPlayer.harborTrainCards?.[c] : undefined}
                    />
                  ),
                )}
              </div>
              {variant.railsAndSailsRules && (
                <div className="hand-cards-row ship-row" key={`${viewingPlayer.id}-ships`}>
                  {map.deckColors.map((c) => (
                    <ShipHandCard key={c} color={c} single={viewingPlayer.shipHand[c]?.single ?? 0} double={viewingPlayer.shipHand[c]?.double ?? 0} />
                  ))}
                </div>
              )}
              {(variant.italyRegionRules || variant.africaTerrainRules || viewingTeam) && (
                <div className="hand-extras">
                  {variant.italyRegionRules && (
                    <span className="extra-pill">
                      <Icon name="ferry" size={13} /> {viewingPlayer.ferryCards}/2 Ferry cards
                    </span>
                  )}
                  {variant.africaTerrainRules && (
                    <span className="extra-pill">
                      <Icon name="sun" size={13} /> {viewingPlayer.terrainCards.desert} · <Icon name="palm" size={13} />{' '}
                      {viewingPlayer.terrainCards.jungle} · <Icon name="mountain" size={13} /> {viewingPlayer.terrainCards.mountain} Terrain
                    </span>
                  )}
                  {viewingTeam && (
                    <span className="extra-pill team-rack" title="Team cardholder (usable by both teammates)">
                      <Icon name="cards" size={13} /> Team cardholder:{' '}
                      {ALL_CARD_COLORS.filter((c) => (viewingTeam.sharedHand[c] ?? 0) > 0)
                        .map((c) => `${viewingTeam.sharedHand[c]} ${CARD_LABELS[c]}`)
                        .join(', ') || 'empty'}
                    </span>
                  )}
                </div>
              )}
            </div>

            <div className="tickets-section">
              <div className="section-label">
                <span>
                  <Icon name="ticket" size={14} /> Destination Tickets ({viewingPlayer.tickets.length}
                  {viewingTeam ? ` + ${viewingTeam.sharedTickets.length} team` : ''})
                </span>
                {variant.teamAsiaRules && canStartAction && viewingPlayer.id === activePlayer.id && viewingPlayer.tickets.length > 0 ? (
                  shareIds ? (
                    <span className="banner-actions">
                      <button
                        className="btn btn-xs btn-primary"
                        disabled={shareIds.length === 0}
                        onClick={() => {
                          dispatch({ type: 'shareTeamTickets', playerId: activePlayer.id, ticketIds: shareIds });
                          setShareIds(null);
                        }}
                      >
                        Share {shareIds.length}
                      </button>
                      <button className="btn btn-xs btn-secondary" onClick={() => setShareIds(null)}>
                        Cancel
                      </button>
                    </span>
                  ) : (
                    <button className="btn btn-xs btn-secondary" onClick={() => setShareIds([])} title="Uses your turn">
                      Share with team…
                    </button>
                  )
                ) : (
                  <span className="muted-sub">Hover to locate on map</span>
                )}
              </div>
              <div className="tickets-row" key={viewingPlayer.id}>
                {viewingPlayer.tickets.map((t) => {
                  const evalRes = evaluateTicket(t, viewingEffectiveRoutes, map);
                  const picked = shareIds?.includes(t.id);
                  return (
                    <div
                      key={t.id}
                      className={shareIds ? `share-pick ${picked ? 'picked' : ''}` : undefined}
                      onClick={
                        shareIds
                          ? () =>
                              setShareIds((prev) =>
                                prev!.includes(t.id) ? prev!.filter((x) => x !== t.id) : prev!.length < 2 ? [...prev!, t.id] : prev,
                              )
                          : undefined
                      }
                    >
                      <TicketStub
                        name={formatTicketName(t)}
                        points={evalRes.points}
                        completed={evalRes.completed}
                        onHover={(h) => setHoveredTicket(h ? t : null)}
                      />
                    </div>
                  );
                })}
                {viewingTeam?.sharedTickets.map((t) => {
                  const evalRes = evaluateTicket(t, viewingEffectiveRoutes, map);
                  return (
                    <div key={t.id} className="team-ticket" title="Team ticket">
                      <TicketStub
                        name={`Team · ${formatTicketName(t)}`}
                        points={evalRes.points}
                        completed={evalRes.completed}
                        onHover={(h) => setHoveredTicket(h ? t : null)}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        <aside className="game-sidebar">
          <div className="sidebar-panel">
            <div className="panel-title">Card Market &amp; Actions</div>

            {needsWarehousePlacementFirst && canControl && (
              <div className="warehouse-prompt">
                <div className="small-bold">Warehouses &amp; Depots: put the top deck card into a Warehouse before drawing:</div>
                <div className="warehouse-btns">
                  {game.players.map((p) => (
                    <button
                      key={p.id}
                      className="btn btn-xs btn-secondary"
                      onClick={() => dispatch({ type: 'placeWarehouseCard', playerId: activePlayer.id, targetPlayerId: p.id })}
                    >
                      <Icon name="warehouse" size={12} /> {p.name} ({p.warehouseCards.length})
                    </button>
                  ))}
                </div>
              </div>
            )}

            {variant.teamAsiaRules && canDraw && game.drawsTakenThisTurn === 0 && (
              <div className="market-toggle">
                <span>First card goes to:</span>
                <button className={`choice-chip ${!toTeamRack ? 'active' : ''}`} onClick={() => setToTeamRack(false)}>
                  Your hand
                </button>
                <button className={`choice-chip ${toTeamRack ? 'active' : ''}`} onClick={() => setToTeamRack(true)}>
                  Team cardholder
                </button>
              </div>
            )}

            <div className={`faceup-grid ${variant.railsAndSailsRules ? 'faceup-grid-6' : ''}`}>
              {game.faceUpCards.map((c, idx) => {
                const isLoco = c === 'locomotive';
                const blockedSecondLoco = isLoco && map.faceUpLocoCostsTwoDraws && game.drawsTakenThisTurn > 0;
                return (
                  <FaceUpCard
                    key={`t${idx}`}
                    color={c}
                    disabled={!canDraw || blockedSecondLoco || game.drawsTakenThisTurn >= 2}
                    showTwoDrawBadge={isLoco && map.faceUpLocoCostsTwoDraws}
                    onDraw={(el) => {
                      armCardFlight(el);
                      dispatch({
                        type: 'drawFaceUpCard',
                        playerId: activePlayer.id,
                        slotIndex: idx,
                        toTeamRack: variant.teamAsiaRules && game.drawsTakenThisTurn === 0 ? toTeamRack : undefined,
                        refillFrom: variant.railsAndSailsRules ? refillFrom : undefined,
                      });
                    }}
                  />
                );
              })}
              {variant.railsAndSailsRules &&
                game.faceUpShipCards.map((sc, idx) => {
                  const [col, val] = sc.split(':') as [TrainColor, string];
                  return (
                    <FaceUpShipCard
                      key={`s${idx}`}
                      color={col}
                      double={val === '2'}
                      disabled={!canDraw || game.drawsTakenThisTurn >= 2}
                      onDraw={() =>
                        dispatch({ type: 'drawFaceUpShipCard', playerId: activePlayer.id, slotIndex: idx, refillFrom })
                      }
                    />
                  );
                })}
            </div>

            {variant.railsAndSailsRules && (
              <div className="market-toggle">
                <span>Refill a taken card from:</span>
                <button className={`choice-chip ${refillFrom === 'train' ? 'active' : ''}`} onClick={() => setRefillFrom('train')}>
                  <Icon name="train" size={12} /> Train deck
                </button>
                <button className={`choice-chip ${refillFrom === 'ship' ? 'active' : ''}`} onClick={() => setRefillFrom('ship')}>
                  <Icon name="ship" size={12} /> Ship deck
                </button>
              </div>
            )}

            {variant.africaTerrainRules && (
              <div className="faceup-grid faceup-grid-3">
                {game.faceUpTerrainCards.map((tc, idx) => (
                  <TerrainCard
                    key={idx}
                    terrain={tc}
                    disabled={!canDraw || game.drawsTakenThisTurn >= 2}
                    onDraw={() => dispatch({ type: 'drawTerrainCard', playerId: activePlayer.id, slotIndex: idx })}
                  />
                ))}
                <TerrainCard
                  count={game.terrainDeck.length}
                  disabled={!canDraw || game.drawsTakenThisTurn >= 2 || game.terrainDeck.length + game.terrainDiscard.length === 0}
                  onDraw={() => dispatch({ type: 'drawTerrainCard', playerId: activePlayer.id })}
                />
              </div>
            )}

            <div className="deck-actions-grid">
              <button
                className="btn btn-primary deck-draw-btn"
                disabled={!canDraw || game.trainDeck.length + game.trainDiscard.length === 0}
                onClick={(e) => {
                  armCardFlight(e.currentTarget.querySelector('.deck-stack'));
                  dispatch({
                    type: 'drawDeckCard',
                    playerId: activePlayer.id,
                    toTeamRack: variant.teamAsiaRules && game.drawsTakenThisTurn === 0 ? toTeamRack : undefined,
                  });
                }}
              >
                <span className="deck-stack" aria-hidden>
                  <CardBack className="deck-back-under" />
                  <CardBack />
                </span>
                Blind Draw ({game.trainDeck.length} deck / {game.trainDiscard.length} disc)
              </button>

              {variant.railsAndSailsRules && (
                <button
                  className="btn btn-primary deck-draw-btn"
                  disabled={!canDraw || game.drawsTakenThisTurn >= 2 || game.shipDeck.length + game.shipDiscard.length === 0}
                  onClick={() => dispatch({ type: 'drawShipDeckCard', playerId: activePlayer.id })}
                >
                  <span className="deck-stack" aria-hidden>
                    <CardBack className="deck-back-under" />
                    <CardBack />
                  </span>
                  <Icon name="ship" size={14} /> Blind Ship Draw ({game.shipDeck.length})
                </button>
              )}

              <div className="btn-row">
                <button
                  className="btn btn-secondary"
                  style={{ flex: 1 }}
                  disabled={!canStartAction || ticketsBlocked || drawableTicketCount(game) === 0}
                  title={ticketsBlocked ? 'Available after the second Ticket Draft' : undefined}
                  onClick={() =>
                    dispatch({
                      type: 'drawTickets',
                      playerId: activePlayer.id,
                      shortCount: variant.germanyPassengerRules ? germanyShort : undefined,
                    })
                  }
                >
                  <Icon name="ticket" size={15} /> Draw Tickets ({drawableTicketCount(game)} left)
                </button>
                {variant.germanyPassengerRules && (
                  <select
                    className="input-field input-sm ticket-mix-select"
                    value={germanyShort}
                    onChange={(e) => setGermanyShort(Number(e.target.value))}
                    title="How many Short tickets (the rest are Long)"
                  >
                    {Array.from({ length: variant.midGameTicketsDraw + 1 }, (_, n) => (
                      <option key={n} value={n}>
                        {n} Short / {variant.midGameTicketsDraw - n} Long
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {variant.italyRegionRules && (
                <button
                  className="btn btn-secondary"
                  disabled={!canStartAction || activePlayer.ferryCards >= 2 || game.italyFerryDeckCount <= 0}
                  onClick={() => dispatch({ type: 'drawFerryCard', playerId: activePlayer.id })}
                >
                  <Icon name="ferry" size={15} /> Draw 1 Ferry Card ({game.italyFerryDeckCount} left)
                </button>
              )}

              {variant.ukTechnologyRules && (
                <button
                  className="btn btn-secondary"
                  disabled={!canStartAction || Boolean(activePlayer.ukBoughtTechThisTurn)}
                  onClick={() => setShowUkTechModal(true)}
                >
                  <Icon name="gear" size={15} /> Buy Technology ({activePlayer.technologies.length} owned)
                </button>
              )}

              {variant.railsAndSailsRules && (
                <>
                  <button
                    className="btn btn-secondary"
                    disabled={!canStartAction || activePlayer.harborsRemaining <= 0}
                    onClick={() => setCitySelectMode(citySelectMode === 'harbor' ? 'none' : 'harbor')}
                  >
                    <Icon name="ferry" size={15} /> Build Harbor ({activePlayer.harborsRemaining} left)
                  </button>
                  <div className="btn-row exchange-row">
                    <input
                      type="number"
                      className="input-field input-sm"
                      min={1}
                      max={60}
                      value={exchangeCount}
                      onChange={(e) => setExchangeCount(Math.max(1, Number(e.target.value) || 1))}
                      aria-label="Pieces to exchange"
                    />
                    <button
                      className="btn btn-xs btn-secondary"
                      disabled={!canStartAction || activePlayer.trainsRemaining < exchangeCount}
                      onClick={() => dispatch({ type: 'exchangePieces', playerId: activePlayer.id, direction: 'trains-to-ships', count: exchangeCount })}
                    >
                      <Icon name="train" size={12} /> <Icon name="swap" size={12} /> <Icon name="ship" size={12} />
                    </button>
                    <button
                      className="btn btn-xs btn-secondary"
                      disabled={!canStartAction || activePlayer.shipsRemaining < exchangeCount}
                      onClick={() => dispatch({ type: 'exchangePieces', playerId: activePlayer.id, direction: 'ships-to-trains', count: exchangeCount })}
                    >
                      <Icon name="ship" size={12} /> <Icon name="swap" size={12} /> <Icon name="train" size={12} />
                    </button>
                    <span className="muted-sub">−1 pt each</span>
                  </div>
                </>
              )}

              {map.stationsPerPlayer > 0 && (
                <button
                  className="btn btn-secondary"
                  disabled={!canStartAction || activePlayer.stationsRemaining <= 0 || getStationPaymentOptions(game, activePlayer.id).length === 0}
                  onClick={() => setCitySelectMode(citySelectMode === 'station' ? 'none' : 'station')}
                >
                  <Icon name="station" size={15} /> Build Station ({activePlayer.stationsRemaining} left)
                </button>
              )}

              {game.warehousesAndDepots && (
                <button
                  className="btn btn-secondary"
                  disabled={!canControl || !playing || activePlayer.depotsRemaining <= 0}
                  onClick={() => setCitySelectMode(citySelectMode === 'depot' ? 'none' : 'depot')}
                >
                  <Icon name="depot" size={15} /> Place Depot (Free · {activePlayer.depotsRemaining} left)
                </button>
              )}
            </div>
          </div>

          <div className="sidebar-panel">
            <div className="panel-title">
              Players
              {variant.japanBulletTrainRules ? ` · ${game.bulletTrainsRemaining} Bullet Trains left` : ''}
            </div>
            <div className="players-list">
              {game.players.map((p, idx) => {
                const seeSecret = controls(p) || game.phase === 'game-over';
                return (
                  <PlayerRow
                    key={p.id}
                    player={p}
                    isTurn={idx === game.currentPlayerIndex}
                    handCount={handTotal(p.hand)}
                    pieceName={variant.railsAndSailsRules ? 'Trains' : map.pieceName}
                  >
                    {p.teamId !== undefined && <span>Team {p.teamId + 1}</span>}
                    {map.stationsPerPlayer > 0 && (
                      <span title="Stations left">
                        <Icon name="station" size={13} /> {p.stationsRemaining}
                      </span>
                    )}
                    {variant.berlinSubways && (
                      <span title="Subway cars left">
                        <Icon name="subway" size={13} /> {p.subwaysRemaining}
                      </span>
                    )}
                    {variant.railsAndSailsRules && (
                      <span title="Ships left · Harbors built">
                        <Icon name="ship" size={13} /> {p.shipsRemaining} · <Icon name="ferry" size={13} /> {p.harborsBuilt.length}/
                        {map.harborsPerPlayer ?? 3}
                      </span>
                    )}
                    {map.id === 'legendary-asia' && p.mountainTrainsDiscarded > 0 && (
                      <span title="Trains on Mountain Crossings">
                        <Icon name="mountain" size={13} /> {p.mountainTrainsDiscarded}X
                      </span>
                    )}
                    {variant.parisFlagsBonus && (
                      <span title="French Flags (cards held)">
                        <Icon name="flag" size={13} /> {p.parisFlagsCompleted} ({p.parisFlagCards.join('/') || '—'})
                      </span>
                    )}
                    {variant.amsterdamMerchandiseBonus && (
                      <span title="Merchandise cards">
                        <Icon name="cart" size={13} /> {p.merchandiseCards}
                      </span>
                    )}
                    {variant.sanFranciscoTouristBonus && (
                      <span title="Tourist tokens">
                        <Icon name="medal" size={13} /> {p.touristTokens.length}/7
                      </span>
                    )}
                    {variant.africaTerrainRules && (
                      <span title="Terrain cards (desert · jungle · mountain)">
                        <Icon name="sun" size={12} />
                        {p.terrainCards.desert} <Icon name="palm" size={12} />
                        {p.terrainCards.jungle} <Icon name="mountain" size={12} />
                        {p.terrainCards.mountain}
                      </span>
                    )}
                    {variant.germanyPassengerRules && (
                      <span title="Passengers collected">
                        <Icon name="meeple" size={13} /> {Object.values(p.passengers).reduce((s, n) => s + n, 0)}
                      </span>
                    )}
                    {variant.polandCountryRules && (
                      <span title="Country cards">
                        <Icon name="flag" size={13} /> {p.polandCountryCards.reduce((s, c) => s + c.points, 0)}
                      </span>
                    )}
                    {variant.iberiaFestivalRules && (
                      <span title="Festival cards">
                        <Icon name="flag" size={13} /> {Object.values(p.festivalCards).reduce((s, n) => s + n, 0)}
                      </span>
                    )}
                    {variant.nederlandTollRules && (
                      <span title="Bridge Toll tokens (secret)">
                        <Icon name="coin" size={13} /> {seeSecret ? p.bridgeTokens : '?'}
                        {p.loans > 0 ? ` · ${p.loans} Loan${p.loans > 1 ? 's' : ''}` : ''}
                      </span>
                    )}
                    {variant.japanBulletTrainRules && (
                      <span title="Bullet Train track">
                        <Icon name="bullet" size={13} /> {p.bulletTrainTrack}
                      </span>
                    )}
                    {variant.ukTechnologyRules && (
                      <span title={p.technologies.join(', ') || 'No Technologies yet'}>
                        <Icon name="gear" size={13} /> {p.technologies.length}
                      </span>
                    )}
                    {game.warehousesAndDepots && (
                      <span title="Depots left · Warehouse cards">
                        <Icon name="depot" size={13} /> {p.depotsRemaining} · <Icon name="warehouse" size={13} /> {p.warehouseCards.length}
                      </span>
                    )}
                  </PlayerRow>
                );
              })}
            </div>
          </div>

          {variant.northernLightsRules && game.activeNorthernLightsBonuses.length > 0 && (
            <div className="sidebar-panel compact-panel">
              <div className="panel-title">Bonus Cards in Play</div>
              <div className="bonus-list">
                {game.activeNorthernLightsBonuses.map((bid) => {
                  const def = NORTHERN_LIGHTS_BONUS_CARDS.find((d) => d.id === bid);
                  if (!def) return null;
                  return (
                    <div key={bid} className="bonus-item">
                      <span className="bonus-points">+{def.points}</span>
                      <span>
                        <strong>{def.name}</strong> <span className="muted-sub">{def.description}</span>
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="sidebar-panel compact-panel">
            <div className="panel-title">Route Scoring</div>
            <div className="scoring-mini-table">
              {Object.entries(map.routeScoring).map(([len, pts]) => (
                <div key={len} className="score-cell">
                  <div className="score-len">
                    {len} <Icon name="train" size={11} />
                  </div>
                  <div className="score-pts">{pts}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="sidebar-panel log-panel">
            <div className="panel-title">Game Log</div>
            {/* Newest first in the DOM + column-reverse keeps the panel scrolled to the latest line */}
            <div className="log-scroll">
              {game.log
                .slice(-20)
                .reverse()
                .map((entry, idx) => (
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
                  <input type="text" className="input-field input-sm" placeholder="Chat..." value={chatText} onChange={(e) => setChatText(e.target.value)} />
                  <button type="submit" className="btn btn-sm btn-primary">
                    Send
                  </button>
                </form>
              </div>
            )}
          </div>
        </aside>
      </div>

      {showUkTechModal && canStartAction && (
        <UkTechModal
          game={game}
          variant={variant}
          player={activePlayer}
          onBuy={(techId, cardsUsed) => {
            dispatch({ type: 'buyTechnology', playerId: activePlayer.id, techId, cardsUsed });
            setShowUkTechModal(false);
          }}
          onClose={() => setShowUkTechModal(false)}
        />
      )}

      {game.phase === 'game-over' && game.finalScores && !inspectBoardAfterGame && (
        <GameOverModal
          game={game}
          map={map}
          variant={variant}
          canPlayAgain={!online}
          onInspect={() => setInspectBoardAfterGame(true)}
          onPlayAgain={playAgainLocal}
        />
      )}

      {game.phase === 'game-over' && inspectBoardAfterGame && (
        <div className="floating-scoreboard-btn">
          <button className="btn btn-primary" onClick={() => setInspectBoardAfterGame(false)}>
            <Icon name="trophy" size={16} /> Show Final Scoreboard
          </button>
        </div>
      )}

      {showRules && <RulebookModal onClose={() => setShowRules(false)} initialTopicId={map.id} />}
    </div>
  );
};
