// The "claim this route" banner: payment options plus every per-claim choice the rules give the player
// (substitute cards, City Markers & Alvin, Passengers, Tourist tokens, Festival cards, Terrain doubling,
// Team Asia cardholder). Choices are only shown when they actually apply to this route.

import React, { useState } from 'react';
import type {
  CardColor,
  ClaimRouteOptions,
  GameState,
  MapRulesConfig,
  PassengerColor,
  PlayerState,
  RouteDef,
} from '@/game/types';
import {
  ALL_CARD_COLORS,
  getClaimPaymentColor,
  paymentContextFor,
  routeAllowsSubstitutes,
  terrainTypeForColor,
  type ClaimPaymentOption,
} from '@/game/engine';
import { CARD_LABELS } from './GamePieces';
import { Icon, ROUTE_COLOR_HEX } from './svgArt';

type Variant = MapRulesConfig['variants'][number];
type CardCounts = Partial<Record<CardColor, number>>;

interface ClaimPanelProps {
  game: GameState;
  map: MapRulesConfig;
  variant: Variant;
  route: RouteDef;
  player: PlayerState;
  options: ClaimPaymentOption[];
  onClaim: (cardsUsed: CardCounts, extras: ClaimRouteOptions) => void;
  onCancel: () => void;
}

/** Lets the player pick exactly which cards to pay with on routes that accept "any N cards" substitutes. */
const SubstitutePaymentPicker: React.FC<{
  game: GameState;
  map: MapRulesConfig;
  route: RouteDef;
  player: PlayerState;
  hand: Record<CardColor, number>;
  onClaim: (cardsUsed: CardCounts) => void;
}> = ({ game, map, route, player, hand, onClaim }) => {
  const [cards, setCards] = useState<CardCounts>({});
  const colors = ALL_CARD_COLORS.filter((c) => (hand[c] ?? 0) > 0);
  const total = colors.reduce((sum, c) => sum + (cards[c] ?? 0), 0);
  const valid = total > 0 && getClaimPaymentColor(map, route, cards, paymentContextFor(game, player, route)) !== null;
  const step = (c: CardColor, delta: number) =>
    setCards((prev) => ({ ...prev, [c]: Math.max(0, Math.min(hand[c] ?? 0, (prev[c] ?? 0) + delta)) }));
  const hint = route.fourForOne
    ? 'Any 4 cards can replace 1 card of your color.'
    : map.fourCardsPerLocomotive
      ? `Any ${player.technologies.includes('booster') ? 3 : 4} cards can be played as a Locomotive.`
      : map.ferryPairPerLoco
        ? 'A pair of same-colored cards can replace each required Locomotive.'
        : 'Any 3 cards can replace 1 Locomotive.';

  return (
    <div className="substitute-picker">
      <span className="muted-sub">{hint} Pick your own cards:</span>
      <div className="substitute-row">
        {colors.map((c) => (
          <div key={c} className="substitute-stepper">
            <button className="btn btn-secondary btn-sm" onClick={() => step(c, -1)} disabled={!cards[c]} aria-label={`One less ${CARD_LABELS[c]}`}>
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

/** A small labelled set of radio-like chips. */
function ChoiceRow<T extends string>({
  label,
  value,
  choices,
  onChange,
}: {
  label: React.ReactNode;
  value: T | '';
  choices: { value: T; label: React.ReactNode; swatch?: string }[];
  onChange: (v: T | '') => void;
}) {
  return (
    <div className="claim-choice">
      <span className="claim-choice-label">{label}</span>
      <div className="claim-choice-chips">
        {choices.map((c) => (
          <button
            key={c.value}
            className={`choice-chip ${value === c.value ? 'active' : ''}`}
            onClick={() => onChange(value === c.value ? '' : c.value)}
          >
            {c.swatch && <span className="choice-swatch" style={{ background: c.swatch }} />}
            {c.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export const ClaimPanel: React.FC<ClaimPanelProps> = ({ game, map, variant, route, player, options, onClaim, onCancel }) => {
  const cityName = (id: string) => map.cities.find((c) => c.id === id)?.name ?? id;
  const ends = [route.from, route.to];
  const team = player.teamId !== undefined ? game.teams.find((t) => t.id === player.teamId) : undefined;
  const hand: Record<CardColor, number> = { ...player.hand };
  if (team) for (const c of ALL_CARD_COLORS) hand[c] = (hand[c] ?? 0) + (team.sharedHand[c] ?? 0);

  // --- Old West: City Marker on an endpoint, and where Alvin goes if captured
  const markerCities = variant.oldWestRules && player.cityMarkersPlaced.length < 3
    ? ends.filter((c) => c !== 'roswell' && !game.cityMarkers[c])
    : [];
  const [markerCity, setMarkerCity] = useState<string>('');
  const [markerPay, setMarkerPay] = useState<string>('');
  const capturesAlvin = Boolean(variant.oldWestRules && game.alvinCity && ends.includes(game.alvinCity) && game.alvinOwnerId !== player.id);
  const controlled = [...new Set([...player.cityMarkersPlaced, ...(markerCity ? [markerCity] : [])])];
  const [alvinTo, setAlvinTo] = useState<string>('');

  // --- Germany: which Passenger to take from each endpoint
  const passengerEnds = variant.germanyPassengerRules
    ? ends.filter((c) => new Set(game.cityPassengers[c] ?? []).size > 1)
    : [];
  const [passengerPicks, setPassengerPicks] = useState<Record<string, PassengerColor>>({});

  // --- San Francisco: which Tourist token when both endpoints offer a new symbol
  const touristEnds = variant.sanFranciscoTouristBonus
    ? ends.filter((c) => {
        const sym = game.sfStackSymbols?.[c];
        return Boolean(sym && (game.sfTouristStacks[c] ?? 0) > 0 && !player.touristTokens.includes(sym));
      })
    : [];
  const [touristCity, setTouristCity] = useState<string>('');

  // --- Iberia: which Festival pile when both endpoints have cards
  const festivalKeys = variant.iberiaFestivalRules
    ? [...new Set(
        ends
          .map((c) => map.cities.find((x) => x.id === c))
          .filter((c) => c?.isFestivalCity)
          .map((c) => c!.sharedFestivalGroup ?? c!.id)
          .filter((k) => (game.cityFestivals[k] ?? 0) > 0),
      )]
    : [];
  const [festivalKey, setFestivalKey] = useState<string>('');

  // --- Heart of Africa: Terrain doubling (Locomotives can stand in as wild Terrain)
  const terrain = variant.africaTerrainRules ? terrainTypeForColor(route.color) : null;
  const terrainReq = route.length <= 3 ? 1 : 2;
  const haveTerrain = terrain ? (player.terrainCards[terrain] ?? 0) : 0;
  const maxOpp = terrain
    ? Math.max(0, ...game.players.filter((p) => p.id !== player.id).map((p) => p.terrainCards[terrain] ?? 0))
    : 0;
  const wildForTerrain = Math.max(terrainReq - Math.min(haveTerrain, terrainReq), maxOpp - haveTerrain, 0);
  const [terrainDouble, setTerrainDouble] = useState(false);

  // --- Team Asia: spend from the team cardholder first
  const [teamFirst, setTeamFirst] = useState(false);

  const extras = (cardsUsed: CardCounts): ClaimRouteOptions => {
    const out: ClaimRouteOptions = {};
    if (game.warehousesAndDepots && player.depotsRemaining > 0) {
      const depots = ends.filter((c) => Boolean(game.cityDepots[c]));
      if (depots.length > 0) out.claimDepotCityIds = depots;
    }
    if (markerCity) {
      out.placeCityMarkerOn = markerCity;
      if (markerPay === 'loco2') out.cityMarkerCards = { locomotive: 2 };
      else if (markerPay.endsWith('+loco')) out.cityMarkerCards = { [markerPay.replace('+loco', '')]: 1, locomotive: 1 };
      else if (markerPay) out.cityMarkerCards = { [markerPay]: 2 };
    }
    if (capturesAlvin && alvinTo) out.moveAlvinTo = alvinTo;
    if (Object.keys(passengerPicks).length > 0) out.passengerPicks = passengerPicks;
    if (touristCity) out.collectTouristCityId = touristCity;
    if (festivalKey) out.collectFestivalCityId = festivalKey;
    if (terrainDouble) out.useTerrainDouble = true;
    if (team && teamFirst) {
      out.teamCardsUsed = Object.fromEntries(
        ALL_CARD_COLORS.map((c) => [c, Math.min(cardsUsed[c] ?? 0, team.sharedHand[c] ?? 0)]),
      );
    }
    return out;
  };

  const claim = (opt: { cardsUsed: CardCounts; shipCardsUsed?: ClaimRouteOptions['shipCardsUsed']; ferryCardsUsed?: number }) =>
    onClaim(opt.cardsUsed, { ...extras(opt.cardsUsed), shipCardsUsed: opt.shipCardsUsed, ferryCardsUsed: opt.ferryCardsUsed });

  const markerPayChoices = map.deckColors
    .filter((c) => (hand[c] ?? 0) >= 1)
    .flatMap((c) => [
      ...((hand[c] ?? 0) >= 2 ? [{ value: c as string, label: `2 ${CARD_LABELS[c]}`, swatch: ROUTE_COLOR_HEX[c].fill }] : []),
      ...((hand.locomotive ?? 0) >= 1 ? [{ value: `${c}+loco`, label: `${CARD_LABELS[c]} + Loco`, swatch: ROUTE_COLOR_HEX[c].fill }] : []),
    ]);
  if ((hand.locomotive ?? 0) >= 2) markerPayChoices.push({ value: 'loco2', label: '2 Locos', swatch: '#24211d' });

  return (
    <div className="action-banner claim-banner">
      <div className="claim-head">
        <strong>
          <Icon name={route.routeType === 'ship' ? 'ship' : 'route'} size={16} className="banner-icon" /> Claim{' '}
          {cityName(route.from)} – {cityName(route.to)} ({route.length} {route.color}
          {route.routeType === 'ship' ? ' sea route' : ''})
        </strong>
        <span className="muted-sub">Choose any options below, then pick how to pay.</span>
      </div>

      {(markerCities.length > 0 || capturesAlvin || passengerEnds.length > 0 || touristEnds.length > 1 || festivalKeys.length > 1 || terrain || team) && (
        <div className="claim-choices">
          {markerCities.length > 0 && (
            <ChoiceRow
              label={<><Icon name="flag" size={13} /> City Marker (pair of cards):</>}
              value={markerCity}
              choices={markerCities.map((c) => ({ value: c, label: cityName(c) }))}
              onChange={(v) => setMarkerCity(v)}
            />
          )}
          {markerCity && markerPayChoices.length > 0 && (
            <ChoiceRow
              label="Pay the marker with:"
              value={markerPay}
              choices={markerPayChoices}
              onChange={(v) => setMarkerPay(v)}
            />
          )}
          {capturesAlvin && controlled.length > 0 && (
            <ChoiceRow
              label={<><Icon name="star" size={13} /> Captured Alvin moves to:</>}
              value={alvinTo}
              choices={controlled.map((c) => ({ value: c, label: cityName(c) }))}
              onChange={(v) => setAlvinTo(v)}
            />
          )}
          {passengerEnds.map((c) => (
            <ChoiceRow
              key={c}
              label={<><Icon name="meeple" size={13} /> Passenger from {cityName(c)}:</>}
              value={passengerPicks[c] ?? ''}
              choices={[...new Set(game.cityPassengers[c] ?? [])].map((col) => ({
                value: col,
                label: col[0]!.toUpperCase() + col.slice(1),
                swatch: ROUTE_COLOR_HEX[col].fill,
              }))}
              onChange={(v) =>
                setPassengerPicks((prev) => {
                  const next = { ...prev };
                  if (v) next[c] = v;
                  else delete next[c];
                  return next;
                })
              }
            />
          ))}
          {touristEnds.length > 1 && (
            <ChoiceRow
              label={<><Icon name="medal" size={13} /> Take the Tourist token from:</>}
              value={touristCity}
              choices={touristEnds.map((c) => ({ value: c, label: cityName(c) }))}
              onChange={(v) => setTouristCity(v)}
            />
          )}
          {festivalKeys.length > 1 && (
            <ChoiceRow
              label={<><Icon name="flag" size={13} /> Collect Festival cards from:</>}
              value={festivalKey}
              choices={festivalKeys.map((k) => ({
                value: k,
                label: `${map.cities.find((c) => (c.sharedFestivalGroup ?? c.id) === k)?.name ?? k} (${game.cityFestivals[k]})`,
              }))}
              onChange={(v) => setFestivalKey(v)}
            />
          )}
          {terrain && (
            <label className="checkbox-row claim-check">
              <input type="checkbox" checked={terrainDouble} onChange={(e) => setTerrainDouble(e.target.checked)} />
              <span>
                Double this route&apos;s points with {terrainReq} {terrain} Terrain card{terrainReq > 1 ? 's' : ''} (you have{' '}
                {haveTerrain}, top opponent {maxOpp})
                {wildForTerrain > 0 ? ` — also plays ${wildForTerrain} Locomotive${wildForTerrain > 1 ? 's' : ''} as wild Terrain` : ''}
              </span>
            </label>
          )}
          {team && (
            <label className="checkbox-row claim-check">
              <input type="checkbox" checked={teamFirst} onChange={(e) => setTeamFirst(e.target.checked)} />
              <span>Pay from the team cardholder first (keep your own cards)</span>
            </label>
          )}
        </div>
      )}

      <div className="banner-actions">
        {options.map((opt, i) => (
          <button key={i} className="btn btn-primary btn-sm" onClick={() => claim(opt)}>
            {opt.label}
          </button>
        ))}
        <button className="btn btn-secondary btn-sm" onClick={onCancel}>
          Cancel
        </button>
      </div>

      {routeAllowsSubstitutes(map, route) && (
        <SubstitutePaymentPicker
          key={route.id}
          game={game}
          map={map}
          route={route}
          player={player}
          hand={hand}
          onClaim={(cards) => claim({ cardsUsed: cards })}
        />
      )}
    </div>
  );
};
