import React, { useState } from 'react';

interface RuleTopic {
  id: string;
  title: string;
  pdfFile: string;
  summary: string;
  bullets: string[];
}

const RULE_TOPICS: RuleTopic[] = [
  {
    id: 'base',
    title: 'USA (Base Game)',
    pdfFile: 'base rules.pdf',
    summary:
      '2–5 players compete to connect North American cities. Each player starts with 45 plastic trains, 4 Train Car cards, and 4 Destination Tickets (keep at least 2).',
    bullets: [
      'On your turn, perform exactly ONE of 3 actions: Draw Train Car Cards, Claim 1 Route, or Draw Destination Tickets.',
      'Draw Train Cards: Draw up to 2 cards from the 5 face-up cards or the top of the deck. Taking a face-up Locomotive costs your entire turn (must be your 1st draw). A blind-drawn Locomotive from the deck counts as only 1 card.',
      'If at any time 3 or more of the 5 face-up cards are Locomotives, all 5 are immediately discarded and replaced with 5 new cards.',
      'Claim a Route: Play a set of cards of the matching color equal to the route length (Locomotives are wild). In 2–3 player games, only 1 track of a Double Route can be claimed.',
      'Route Scoring: Length 1 = 1 pt, 2 = 2 pts, 3 = 4 pts, 4 = 7 pts, 5 = 10 pts, 6 = 15 pts.',
      'Draw Tickets: Draw 3 Destination Tickets and keep at least 1.',
      'Game End: When a player has 0, 1, or 2 trains left at the end of their turn, every player (including that player) gets 1 final turn.',
      'Longest Continuous Path: +10 bonus points (all tied players receive 10 pts).',
    ],
  },
  {
    id: '1910',
    title: 'USA 1910 Expansion',
    pdfFile: 'usa 1910 rules.pdf',
    summary:
      'Adds 35 new 1910 Destination Tickets, 4 Mystery Train tickets, and the 15-point Globetrotter bonus card for Most Completed Tickets.',
    bullets: [
      'Standard 1910: Uses only the 35 new 1910 tickets and replaces Longest Path with the 15-point Globetrotter bonus card.',
      'The Mega Game: Uses all 69 tickets and BOTH Longest Path (+10) and Globetrotter (+15). Deal 5 tickets at start (keep at least 3); draw 4 during game (keep at least 1).',
      'Big Cities: Uses the 35 tickets featuring at least one Big City (Chicago, Dallas, Houston, Los Angeles, Miami, New York, Seattle). Deal 4 (keep at least 2); draw 4 (keep at least 1). Longest Continuous Path (+10) stays in play.',
    ],
  },
  {
    id: 'europe',
    title: 'Ticket to Ride: Europe',
    pdfFile: 'europe rules.pdf',
    summary:
      '2–5 players across turn-of-the-century Europe. Introduces Ferries, Tunnels, Train Stations, Long Routes, and an 8-space tunnel route worth 21 points.',
    bullets: [
      'Setup: Deal 1 Long Ticket and 3 Regular Tickets to each player; keep at least 2 (discarded tickets and unused Long Tickets are removed from the game).',
      'Ferries: Gray routes across water with 1 or 2 Locomotive icons. You must play a Locomotive card for each icon, plus a single-color set for the remaining spaces.',
      'Tunnels: Play the required cards first, then reveal the top 3 cards of the Train deck. Each revealed card matching the color played (or Locomotive) requires 1 extra card. If claimed exclusively with Locomotives, only revealed Locomotives trigger extra cards! If you cannot or choose not to pay, take your cards back and your turn ends.',
      'Build a Station (4th turn action): Build up to 3 Stations on unoccupied cities. 1st costs 1 card, 2nd costs 2 of same color, 3rd costs 3 of same color. Each unused Station is worth +4 points at game end; each built Station lets you use 1 opponent-claimed route into that city to help complete your Tickets.',
    ],
  },
  {
    id: 'europe-1912',
    title: 'Europa 1912 (Warehouses & Depots)',
    pdfFile: 'europe 1912 rules.pdf',
    summary:
      'Adds 55 new European tickets (Expanded, Mega Europe, Big Cities of Europe) plus the modular Warehouses & Depots rules playable on any map!',
    bullets: [
      'Each player starts with 1 Warehouse and 5 Depots. Before play begins (after keeping starting tickets), in counter-clockwise order from the last player, each player places 1 Depot on any empty city.',
      'Whenever you take the Draw Train Cards action, you must FIRST draw the top card of the Train deck without looking at it and place it into any player’s Warehouse.',
      'When you claim a route into a city containing a player’s Depot, you may discard 1 of your unused Depots to take all Train cards from that player’s Warehouse!',
      'At game end, the player(s) with the most unused Depots score +10 bonus points.',
    ],
  },
  {
    id: 'nordic',
    title: 'Nordic Countries',
    pdfFile: 'nordic countries rules.pdf',
    summary:
      '2–3 players across Denmark, Finland, Norway, and Sweden with 40 trains per player and unique Locomotive & Ferry rules.',
    bullets: [
      'Double Routes: Both tracks are open in 3-player games; only 1 track can be claimed in 2-player games.',
      'Locomotives: You CAN draw 2 face-up Locomotives on a turn, and 3 face-up Locomotives do NOT wipe the display! However, Locomotives can ONLY be played on Ferry and Tunnel routes (never regular routes).',
      'Ferries: Any 3 cards from your hand can substitute for 1 required Locomotive card.',
      'Murmansk – Lieksa (9 spaces = 27 pts): Any 4 cards can substitute for 1 card of the color you are playing.',
      'Globetrotter Bonus: +10 points to the player(s) with the most completed Destination Tickets.',
    ],
  },
  {
    id: 'switzerland',
    title: 'Switzerland',
    pdfFile: 'switzerland rules.pdf',
    summary:
      '2–3 players, 40 trains per player, heavy alpine Tunnels, and Neighboring Country tickets (France, Germany, Italy, Austria).',
    bullets: [
      'Double Routes: Both tracks are open in 3-player games; only 1 track in 2-player games.',
      'Locomotives: Face-up Locomotives count as 1 normal draw (you can draw 2 face-up Locomotives!), and Locomotives can ONLY be played on Tunnel routes.',
      'Tickets: Deal 5 at start (keep at least 2); draw 3 during game (keep at least 1). Discarded tickets are removed from the game.',
      'Country Tickets: Score the highest value among connected countries on that ticket, or deduct the lowest value if none of the listed countries is connected.',
    ],
  },
  {
    id: 'india',
    title: 'India (1911) — Mandala',
    pdfFile: 'india rules.pdf',
    summary:
      '2–4 players, 45 trains per player. Features the Grand Tour of India (Mandala) bonus for connecting ticket cities via 2 distinct paths!',
    bullets: [
      'Double Routes: Open only in 4-player games (closed after 1st claimed in 2- and 3-player games).',
      'Grand Tour of India (Mandala) Bonus: Any completed Destination Ticket whose two cities are linked by at least 2 distinct continuous paths of your trains (sharing no claimed routes) counts toward your Mandala bonus: 1 ticket = +5, 2 = +10, 3 = +20, 4 = +30, 5+ = +40 points!',
      'Indian Express Bonus: +10 points for Longest Continuous Path.',
    ],
  },
  {
    id: 'legendary-asia',
    title: 'Legendary Asia',
    pdfFile: 'legendary asia rules.pdf',
    summary:
      '2–5 players, 45 trains per player. Features Mountain Routes that wear down trains for immediate bonus points and the Asian Explorer bonus.',
    bullets: [
      'Setup: Deal 1 Long Ticket and 3 Regular Tickets (keep at least 2).',
      'Mountain Routes (marked with ✕): Claiming a Mountain Route requires discarding 1 extra plastic train from your supply per ✕ onto the Mountain Crossing area, immediately scoring +2 points per discarded train!',
      'Asian Explorer Bonus: +10 points to the player(s) who connect the most cities in a single continuous network of their trains.',
    ],
  },
  {
    id: 'city-series',
    title: 'City Series (New York, London, Paris)',
    pdfFile: 'new york rules.pdf',
    summary:
      'Fast 10–15 minute standalone games for 2–4 players (15–17 pieces per player, start with 2 cards & 2 tickets keep at least 1; draw 2 tickets keep at least 1).',
    bullets: [
      'New York (15 Taxis): Score +1 point at game end for each Tourist Attraction (★) connected to one or more of your claimed routes.',
      'London (17 Buses): Score bonus points (+1 to +5) for each numbered District where you have connected all of that District’s Locations together.',
      'Paris (15 Buses): Whenever you claim a Blue, White, or Red route using at least 1 non-wild card of that color, you may keep 1 card of that color face-up in front of you. Completing a French Flag (Blue + White + Red) immediately scores +4 points!',
    ],
  },
];

interface RulebookModalProps {
  onClose: () => void;
  initialTopicId?: string;
}

export const RulebookModal: React.FC<RulebookModalProps> = ({ onClose, initialTopicId }) => {
  const [search, setSearch] = useState('');
  const [activeId, setActiveId] = useState(initialTopicId ?? 'base');

  const filtered = RULE_TOPICS.filter(
    (t) =>
      t.title.toLowerCase().includes(search.toLowerCase()) ||
      t.summary.toLowerCase().includes(search.toLowerCase()) ||
      t.bullets.some((b) => b.toLowerCase().includes(search.toLowerCase())),
  );

  const current = filtered.find((t) => t.id === activeId) ?? filtered[0] ?? RULE_TOPICS[0]!;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card rulebook-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>Ticket to Ride — Official Rulebook Reference</h2>
            <p className="muted-sub">Exact rules transcribed from the official Days of Wonder rulebooks in docs/</p>
          </div>
          <button className="btn btn-secondary" onClick={onClose}>
            Close
          </button>
        </div>

        <div className="rulebook-search-row">
          <input
            type="text"
            className="input-field"
            placeholder="Search rules (e.g., tunnel, ferry, station, mandala, locomotive, depot)..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div className="rulebook-body">
          <div className="rulebook-tabs">
            {filtered.map((t) => (
              <button
                key={t.id}
                className={`rulebook-tab ${current.id === t.id ? 'active' : ''}`}
                onClick={() => setActiveId(t.id)}
              >
                <div className="tab-title">{t.title}</div>
                <div className="tab-file">docs/{t.pdfFile}</div>
              </button>
            ))}
          </div>

          <div className="rulebook-content">
            <h3>{current.title}</h3>
            <div className="rule-file-badge">Source PDF: docs/{current.pdfFile}</div>
            <p className="rule-summary">{current.summary}</p>
            <ul className="rule-list">
              {current.bullets.map((b, i) => (
                <li key={i}>{b}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};
