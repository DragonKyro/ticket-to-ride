import React, { useState } from 'react';
import { MAP_LIST, getMapConfig } from '@/game/maps';
import type { MapId, PlayerColor, VariantId } from '@/game/types';
import { roomLink } from '@/net';
import { lobbyStartProblem, useNetworkStore } from '@/store/networkStore';
import { BrandMark, Icon, PLAYER_COLOR_HEX } from './svgArt';

const ALL_COLORS: PlayerColor[] = ['red', 'blue', 'green', 'yellow', 'black', 'purple'];

export const LobbyScreen: React.FC = () => {
  const roomCode = useNetworkStore((s) => s.roomCode);
  const role = useNetworkStore((s) => s.role);
  const myUuid = useNetworkStore((s) => s.myUuid);
  const lobby = useNetworkStore((s) => s.lobby);
  const onlineUuids = useNetworkStore((s) => s.onlineUuids);
  const chat = useNetworkStore((s) => s.chat);
  const leaveRoom = useNetworkStore((s) => s.leaveRoom);
  const hostAddAISeat = useNetworkStore((s) => s.hostAddAISeat);
  const hostRemoveSeat = useNetworkStore((s) => s.hostRemoveSeat);
  const hostSetGame = useNetworkStore((s) => s.hostSetGame);
  const hostStartGame = useNetworkStore((s) => s.hostStartGame);
  const setSeatColor = useNetworkStore((s) => s.setSeatColor);
  const sendChat = useNetworkStore((s) => s.sendChat);

  const [copied, setCopied] = useState(false);
  const [chatText, setChatText] = useState('');

  const isHost = role === 'host';
  const map = getMapConfig(lobby.game.mapId);
  const problem = lobbyStartProblem(lobby);

  const handleCopyInvite = () => {
    if (!roomCode) return;
    navigator.clipboard?.writeText(roomLink(roomCode)).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="menu-container">
      <div className="menu-card lobby-card">
        <div className="lobby-header">
          <div className="menu-title-block">
            <BrandMark size={44} />
            <div>
              <h1>Online Room Lobby</h1>
              <p className="muted-sub">
                Share the room code or invite link with your friends (Firebase Realtime Database synced)
              </p>
            </div>
          </div>
          <div className="room-code-box">
            <span className="code-label">ROOM CODE</span>
            <span className="code-value">{roomCode ?? '----'}</span>
            <button className="btn btn-sm btn-secondary" onClick={handleCopyInvite}>
              <Icon name={copied ? 'check' : 'copy'} size={14} /> {copied ? 'Copied Link' : 'Copy Invite Link'}
            </button>
          </div>
        </div>

        <div className="lobby-columns">
          {/* Left: Game & Map Configuration */}
          <div className="lobby-section">
            <h3>1. Map &amp; Expansion Settings</h3>
            <label className="form-label">Map</label>
            <select
              className="input-field"
              disabled={!isHost}
              value={lobby.game.mapId}
              onChange={(e) => {
                const nextMapId = e.target.value as MapId;
                const nextMap = getMapConfig(nextMapId);
                hostSetGame({
                  ...lobby.game,
                  mapId: nextMapId,
                  variantId: nextMap.variants[0]!.id,
                });
              }}
            >
              {MAP_LIST.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.minPlayers}–{m.maxPlayers}p)
                </option>
              ))}
            </select>

            <label className="form-label">Game Variant / Expansion Mode</label>
            <select
              className="input-field"
              disabled={!isHost}
              value={lobby.game.variantId}
              onChange={(e) =>
                hostSetGame({
                  ...lobby.game,
                  variantId: e.target.value as VariantId,
                })
              }
            >
              {map.variants.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>

            <p className="variant-desc">
              {map.variants.find((v) => v.id === lobby.game.variantId)?.description}
            </p>

            <label className="checkbox-row">
              <input
                type="checkbox"
                disabled={!isHost}
                checked={Boolean(lobby.game.warehousesAndDepots)}
                onChange={(e) =>
                  hostSetGame({
                    ...lobby.game,
                    warehousesAndDepots: e.target.checked,
                  })
                }
              />
              <span>
                <strong>Europa 1912: Warehouses &amp; Depots</strong> (playable on any map)
              </span>
            </label>
          </div>

          {/* Right: Seats & Chat */}
          <div className="lobby-section">
            <div className="seats-header">
              <h3>
                2. Players ({lobby.seats.length} / {map.maxPlayers})
              </h3>
              {isHost && lobby.seats.length < map.maxPlayers && (
                <button className="btn btn-sm btn-secondary" onClick={hostAddAISeat}>
                  + Add AI Bot
                </button>
              )}
            </div>

            <div className="seats-list">
              {lobby.seats.map((seat, idx) => {
                const online = seat.isAI || (seat.uuid ? onlineUuids.has(seat.uuid) : false);
                const canChangeColor = isHost || seat.uuid === myUuid;
                return (
                  <div key={idx} className="seat-row">
                    <span className={`presence-dot ${online ? 'online' : 'offline'}`} />
                    <strong className="seat-name">
                      {seat.name}{' '}
                      {seat.isAI ? <Icon name="bot" size={14} title="Bot" /> : seat.uuid === myUuid ? '(You)' : ''}
                    </strong>
                    <div className="color-swatches">
                      {ALL_COLORS.map((col) => (
                        <button
                          key={col}
                          className={`color-swatch ${seat.color === col ? 'selected' : ''}`}
                          style={{ background: PLAYER_COLOR_HEX[col].main }}
                          disabled={!canChangeColor}
                          onClick={() => setSeatColor(idx, col)}
                          title={col}
                        />
                      ))}
                    </div>
                    {isHost && idx > 0 && (
                      <button
                        className="btn btn-xs btn-danger"
                        onClick={() => hostRemoveSeat(idx)}
                        aria-label={`Remove ${seat.name}`}
                      >
                        <Icon name="close" size={12} strokeWidth={2.4} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="lobby-chat">
              <div className="chat-messages">
                {chat.map((m) => (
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
                  placeholder="Send message to lobby..."
                  value={chatText}
                  onChange={(e) => setChatText(e.target.value)}
                />
                <button type="submit" className="btn btn-sm btn-secondary">
                  Send
                </button>
              </form>
            </div>
          </div>
        </div>

        <div className="lobby-footer">
          <button className="btn btn-secondary" onClick={leaveRoom}>
            Leave Room
          </button>
          {isHost ? (
            <button
              className="btn btn-primary btn-lg"
              disabled={Boolean(problem)}
              onClick={() => void hostStartGame()}
            >
              {problem ? (
                problem
              ) : (
                <>
                  <Icon name="loco" size={18} /> Start Online Game
                </>
              )}
            </button>
          ) : (
            <span className="muted-sub">Waiting for the host to start the game...</span>
          )}
        </div>
      </div>
    </div>
  );
};
