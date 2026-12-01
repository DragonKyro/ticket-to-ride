import type { MapRulesConfig } from '../types';
import { LEGENDARY_ASIA_MAP } from './legendaryAsia';

export const TEAM_ASIA_MAP: MapRulesConfig = {
  ...LEGENDARY_ASIA_MAP,
  id: 'team-asia',
  name: 'Team Asia',
  subtitle: 'Map Collection 1 · 4 or 6 Players (2-Player Teams) · Shared Cardholders & Himalayan Tunnels',
  rulebookFile: 'team asia rules.pdf',
  minPlayers: 4,
  maxPlayers: 6,
  trainsPerPlayer: 27, // 27 trains per teammate (54 per team)
  doubleRouteMinPlayers: 5,
  tripleRouteMinPlayers: 5,
  endGameTrainThreshold: 4, // Ends when a team's combined trains <= 4
  tiebreaker: 'longest-path-length', // teams: most completed tickets, then longest continuous path
  variants: [
    {
      id: 'standard',
      name: 'Team Asia (2v2 / 2v2v2 Team Play)',
      description: 'Players pair up into 2-player teams (27 trains per player). When drawing 2 Train cards, 1 goes to your private hand and 1 goes to your shared Team Cardholder (a face-up Locomotive goes to the Team Cardholder). Claim routes using any mix of your hand and Team Cardholder! Share tickets with your teammate, and brave 4–6 card Himalayan Tunnels. Both Asian Express (+10) and Globetrotter (+10) bonuses active!',
      initialTicketsDeal: 5,
      initialTicketsKeepMin: 3,
      midGameTicketsDraw: 4,
      midGameTicketsKeepMin: 1,
      longestPathBonus: 10,
      globetrotterBonus: 10,
      teamAsiaRules: true,
    },
  ],
  routes: LEGENDARY_ASIA_MAP.routes.map((r) =>
    r.mountainX
      ? {
          ...r,
          mountainX: undefined,
          isTunnel: true,
          tunnelDrawCount: r.mountainX === 2 ? 5 : 4,
        }
      : r,
  ),
};
