import React, { useState } from 'react';
import { MAP_LIST, getMapConfig } from '@/game/maps';
import type { MapId, PlayerColor, VariantId } from '@/game/types';
import { useGameStore } from '@/store/gameStore';
import { useNetworkStore, warmUpNetwork } from '@/store/networkStore';
import { RulebookModal } from './RulebookModal';
import { BrandMark, Icon, MapThumbnail, PLAYER_COLOR_HEX } from './svgArt';

const DEFAULT_COLORS: PlayerColor[] = ['red', 'blue', 'green', 'yellow', 'black', 'purple'];

interface LocalSeat {
  name: string;
  type: 'human' | 'ai';
  color: PlayerColor;
}

export const MenuScreen: React.FC = () => {
  const startLocalGame = useGameStore((s) => s.startLocalGame);
  const myDisplayName = useNetworkStore((s) => s.myDisplayName);
  const createRoom = useNetworkStore((s) => s.createRoom);
  const joinRoom = useNetworkStore((s) => s.joinRoom);
  const errorMessage = useNetworkStore((s) => s.errorMessage);
  const clearError = useNetworkStore((s) => s.clearError);

  const [mapId, setMapId] = useState<MapId>('usa');
  const [variantId, setVariantId] = useState<VariantId>('standard');
  const [warehousesAndDepots, setWarehousesAndDepots] = useState(false);
  const [seats, setSeats] = useState<LocalSeat[]>([
    { name: 'Player 1', type: 'human', color: 'red' },
    { name: 'Bot Alice', type: 'ai', color: 'blue' },
    { name: 'Bot Bob', type: 'ai', color: 'green' },
  ]);
  const [onlineName, setOnlineName] = useState(myDisplayName || 'Player');
  const [joinCode, setJoinCode] = useState('');
  const [showRules, setShowRules] = useState(false);

  const selectedMap = getMapConfig(mapId);
  const selectedVariant =
    selectedMap.variants.find((v) => v.id === variantId) ?? selectedMap.variants[0]!;

  const handleSelectMap = (nextId: MapId) => {
    const nextMap = getMapConfig(nextId);
    setMapId(nextId);
    setVariantId(nextMap.variants[0]!.id);
    if (seats.length > nextMap.maxPlayers) {
      setSeats(seats.slice(0, nextMap.maxPlayers));
    }
  };

  const addSeat = () => {
    if (seats.length >= selectedMap.maxPlayers) return;
    const used = new Set(seats.map((s) => s.color));
    const free = DEFAULT_COLORS.find((c) => !used.has(c)) ?? 'yellow';
    setSeats([
      ...seats,
      { name: `Bot ${seats.length}`, type: 'ai', color: free },
    ]);
  };

  const removeSeat = (idx: number) => {
    if (seats.length <= selectedMap.minPlayers) return;
    setSeats(seats.filter((_, i) => i !== idx));
  };

  const handleStartLocal = () => {
    startLocalGame({
      mapId,
      variantId: selectedVariant.id,
      warehousesAndDepots,
      playerNames: seats.map((s) => s.name),
      playerColors: seats.map((s) => s.color),
      playerTypes: seats.map((s) => s.type),
      seed: Math.floor(Math.random() * 0xffffffff),
    });
  };

  return (
    <div className="menu-container">
      <div className="menu-card">
        <header className="menu-header">
          <div className="menu-title-block">
            <BrandMark size={52} />
            <div>
              <h1>Ticket to Ride — All Maps &amp; Expansions</h1>
              <p className="muted-sub">
                Play Solo vs Heuristic Bots, Pass-and-Play Hot-Seat, or Online Multiplayer via Firebase
              </p>
            </div>
          </div>
          <button className="btn btn-secondary" onClick={() => setShowRules(true)}>
            <Icon name="book" size={16} /> Rulebooks (29 Official PDFs)
          </button>
        </header>
        <div className="menu-rail" aria-hidden>
          <div className="menu-rail-track">
            <span className="menu-rail-train">
              <Icon name="loco" size={22} strokeWidth={1.6} />
            </span>
          </div>
        </div>

        {errorMessage && (
          <div className="error-toast" onClick={clearError}>
            <span>
              <Icon name="warning" size={14} /> {errorMessage}
            </span>
            <button className="btn-close" aria-label="Dismiss">
              <Icon name="close" size={14} />
            </button>
          </div>
        )}

        {/* Map Picker Grid */}
        <section className="menu-section">
          <h3>1. Choose Map &amp; Expansion</h3>
          <div className="map-cards-grid">
            {MAP_LIST.map((m) => {
              const active = m.id === mapId;
              return (
                <button
                  key={m.id}
                  className={`map-picker-card ${active ? 'selected' : ''}`}
                  onClick={() => handleSelectMap(m.id)}
                >
                  <MapThumbnail map={m} />
                  <div className="map-card-top">
                    <strong>{m.name}</strong>
                    <span className="map-players-badge">
                      {m.minPlayers}–{m.maxPlayers}p · {m.trainsPerPlayer} {m.pieceName}
                    </span>
                  </div>
                  <div className="map-card-sub">{m.subtitle}</div>
                </button>
              );
            })}
          </div>

          <div className="variant-options-row">
            <div className="variant-select-col">
              <label className="form-label">Game Mode / Expansion Variant</label>
              <div className="variant-pills">
                {selectedMap.variants.map((v) => (
                  <button
                    key={v.id}
                    className={`variant-pill ${selectedVariant.id === v.id ? 'active' : ''}`}
                    onClick={() => setVariantId(v.id)}
                  >
                    {v.name}
                  </button>
                ))}
              </div>
              <p className="variant-desc">{selectedVariant.description}</p>
            </div>

            <div className="modular-Addons-col">
              <label className="form-label">Modular Expansion Add-On</label>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={warehousesAndDepots}
                  onChange={(e) => setWarehousesAndDepots(e.target.checked)}
                />
                <span>
                  <strong>Europa 1912: Warehouses &amp; Depots</strong> — 5 Depots per player,
                  accumulate cards in Warehouses when drawing, collect them by claiming routes into
                  Depot cities (+10 pts for most unused Depots).
                </span>
              </label>
            </div>
          </div>
        </section>

        <div className="menu-two-col">
          {/* Left Column: Local / Solo Play */}
          <section className="menu-section">
            <div className="seats-header">
              <h3>
                2A. Local / Solo vs Bots ({seats.length} / {selectedMap.maxPlayers} Players)
              </h3>
              {seats.length < selectedMap.maxPlayers && (
                <button className="btn btn-sm btn-secondary" onClick={addSeat}>
                  + Add Seat
                </button>
              )}
            </div>

            <div className="seats-list">
              {seats.map((seat, idx) => (
                <div key={idx} className="seat-row">
                  <input
                    type="text"
                    className="input-field input-sm seat-name-input"
                    value={seat.name}
                    onChange={(e) =>
                      setSeats(
                        seats.map((s, i) => (i === idx ? { ...s, name: e.target.value } : s)),
                      )
                    }
                  />
                  <button
                    className={`btn btn-xs ${seat.type === 'human' ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() =>
                      setSeats(
                        seats.map((s, i) =>
                          i === idx ? { ...s, type: s.type === 'human' ? 'ai' : 'human' } : s,
                        ),
                      )
                    }
                  >
                    <Icon name={seat.type === 'human' ? 'user' : 'bot'} size={13} />{' '}
                    {seat.type === 'human' ? 'Human' : 'Bot'}
                  </button>
                  <div className="color-swatches">
                    {DEFAULT_COLORS.map((col) => (
                      <button
                        key={col}
                        className={`color-swatch ${seat.color === col ? 'selected' : ''}`}
                        style={{ background: PLAYER_COLOR_HEX[col].main }}
                        onClick={() =>
                          setSeats(seats.map((s, i) => (i === idx ? { ...s, color: col } : s)))
                        }
                      />
                    ))}
                  </div>
                  {seats.length > selectedMap.minPlayers && (
                    <button
                      className="btn btn-xs btn-danger"
                      onClick={() => removeSeat(idx)}
                      aria-label={`Remove ${seat.name}`}
                    >
                      <Icon name="close" size={12} strokeWidth={2.4} />
                    </button>
                  )}
                </div>
              ))}
            </div>

            <button className="btn btn-primary btn-lg full-width" onClick={handleStartLocal}>
              <Icon name="loco" size={18} /> Start Game on {selectedMap.name}
            </button>
          </section>

          {/* Right Column: Online Multiplayer via Firebase */}
          <section className="menu-section" onMouseEnter={warmUpNetwork}>
            <h3>2B. Online Multiplayer (Firebase Realtime DB)</h3>
            <p className="muted-sub">
              Play across devices with friends — no account required. Shared database namespaced
              under <code>/ticket-to-ride</code>.
            </p>

            <label className="form-label">Your Display Name</label>
            <input
              type="text"
              className="input-field"
              value={onlineName}
              onChange={(e) => setOnlineName(e.target.value)}
              placeholder="Your name"
            />

            <button
              className="btn btn-primary full-width"
              style={{ marginTop: '10px' }}
              onClick={() =>
                void createRoom(onlineName || 'Player', {
                  mapId,
                  variantId: selectedVariant.id,
                  warehousesAndDepots,
                })
              }
            >
              <Icon name="globe" size={16} /> Create Online Room
            </button>

            <div className="join-divider">or join an existing room</div>

            <form
              className="join-row"
              onSubmit={(e) => {
                e.preventDefault();
                if (joinCode.trim().length >= 3) {
                  void joinRoom(joinCode, onlineName || 'Player');
                }
              }}
            >
              <input
                type="text"
                className="input-field code-input"
                placeholder="4-letter code (e.g. ABCD)"
                maxLength={6}
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              />
              <button
                type="submit"
                className="btn btn-secondary"
                disabled={joinCode.trim().length < 3}
              >
                Join Room
              </button>
            </form>
          </section>
        </div>
      </div>

      {showRules && (
        <RulebookModal onClose={() => setShowRules(false)} initialTopicId={mapId} />
      )}
    </div>
  );
};
