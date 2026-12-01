import type { Action, CreateGameOptions, MapId, PlayerColor, VariantId } from '@/game/types';

export type AnyAction = Action;

export type ConnectionState =
  | 'disconnected'
  | 'connecting'
  | 'lobby'
  | 'in-game'
  | 'error';
export type LocalRole = 'solo' | 'host' | 'guest' | 'spectator';

export interface LobbySeat {
  uuid: string | null;
  name: string;
  isAI: boolean;
  color: PlayerColor;
}

export interface LobbyGame {
  mapId: MapId;
  variantId: VariantId;
  warehousesAndDepots?: boolean;
}

export interface LobbyState {
  hostUuid: string;
  seats: LobbySeat[];
  seed: number;
  game: LobbyGame;
  started?: boolean;
}

export interface ChatMessage {
  id: string;
  senderUuid: string;
  senderName: string;
  text: string;
  timestamp: number;
  kind: 'user' | 'system';
}

export interface RoomMeta {
  hostUuid: string;
  createdAt: number;
  build: string;
}

export interface StartRecord {
  options: CreateGameOptions;
  seatUuids: (string | null)[];
  hostUuid: string;
  startedAt: number;
  check: string;
}

export interface LoggedAction {
  action: AnyAction;
  nonce: string;
  at: number;
}

export interface Presence {
  uuid: string;
  name: string;
}
