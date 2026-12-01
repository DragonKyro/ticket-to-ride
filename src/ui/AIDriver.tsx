import { useEffect } from 'react';
import { aiPlayerToAct, chooseAction } from '@/game/ai';
import { useGameStore, isOnline } from '@/store/gameStore';
import { useNetworkStore } from '@/store/networkStore';

export function AIDriver() {
  const game = useGameStore((s) => s.game);
  const aiSpeed = useGameStore((s) => s.aiSpeed);
  const dispatch = useGameStore((s) => s.dispatch);
  const role = useNetworkStore((s) => s.role);

  useEffect(() => {
    if (!game) return;
    if (isOnline() && role !== 'host') return;

    const actorId = aiPlayerToAct(game);
    if (!actorId) return;

    const delay = aiSpeed === 'fast' ? 80 : 320;
    const timer = setTimeout(() => {
      const latest = useGameStore.getState().game;
      if (!latest) return;
      const nowActor = aiPlayerToAct(latest);
      if (!nowActor) return;
      const action = chooseAction(latest, nowActor);
      if (action) {
        dispatch(action, { byBot: true });
      }
    }, delay);

    return () => clearTimeout(timer);
  }, [game, aiSpeed, dispatch, role]);

  return null;
}
