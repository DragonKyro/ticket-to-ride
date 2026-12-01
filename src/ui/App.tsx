import React, { useEffect } from 'react';
import { roomCodeFromUrl } from '@/net';
import { useGameStore } from '@/store/gameStore';
import { useNetworkStore } from '@/store/networkStore';
import { AIDriver } from './AIDriver';
import { GameScreen } from './GameScreen';
import { LobbyScreen } from './LobbyScreen';
import { MenuScreen } from './MenuScreen';

export const App: React.FC = () => {
  const game = useGameStore((s) => s.game);
  const connection = useNetworkStore((s) => s.connection);
  const myDisplayName = useNetworkStore((s) => s.myDisplayName);
  const joinRoom = useNetworkStore((s) => s.joinRoom);

  // Auto-join room from URL parameter (?room=CODE)
  useEffect(() => {
    const code = roomCodeFromUrl();
    if (code && useNetworkStore.getState().connection === 'disconnected') {
      void joinRoom(code, myDisplayName || 'Player');
    }
  }, [joinRoom, myDisplayName]);

  return (
    <>
      <AIDriver />
      {game ? (
        <GameScreen />
      ) : connection === 'lobby' || connection === 'connecting' ? (
        <LobbyScreen />
      ) : (
        <MenuScreen />
      )}
    </>
  );
};
