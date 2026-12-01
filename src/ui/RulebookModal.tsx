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
    id: 'usa',
    title: 'USA (Base Game & 1910)',
    pdfFile: 'base rules.pdf / usa 1910 rules.pdf',
    summary:
      '2–5 players compete to connect North American cities. Includes Base Game, Standard 1910, Mega Game (69 tickets), and Big Cities.',
    bullets: [
      'On your turn, perform 1 of 3 actions: Draw Train Car Cards, Claim 1 Route, or Draw Destination Tickets.',
      'Taking a face-up Locomotive costs your entire turn (must be your 1st draw). If 3+ of the 5 face-up cards are Locomotives, all 5 are discarded and replaced.',
      'Route Scoring: 1 = 1 pt, 2 = 2 pts, 3 = 4 pts, 4 = 7 pts, 5 = 10 pts, 6 = 15 pts.',
      'USA 1910 adds the 15-point Globetrotter bonus, Mega Game (deal 5 keep ≥3; draw 4 keep ≥1; both Longest Path +10 and Globetrotter +15), and Big Cities.',
    ],
  },
  {
    id: 'europe',
    title: 'Europe & Europa 1912',
    pdfFile: 'europe rules.pdf / europe 1912 rules.pdf',
    summary:
      '2–5 players across Europe with Ferries, Tunnels, Stations, Long Routes, and Europa 1912 Warehouses & Depots.',
    bullets: [
      'Ferries require 1 Locomotive per Locomotive symbol plus a single-color set for remaining spaces.',
      'Tunnels reveal the top 3 cards of the Train deck; each card matching the played color (or Locomotive) requires 1 extra card.',
      'Stations (up to 3 per player, costing 1/2/3 matching cards): worth +4 pts each if unused, or borrow 1 opponent route into that city for tickets.',
      'Europa 1912 Warehouses & Depots: place 1 card into a Warehouse before drawing; discard an unused Depot when claiming into a Depot city to take that Warehouse’s cards (+10 pts for most unused Depots).',
    ],
  },
  {
    id: 'nordic',
    title: 'Nordic Countries',
    pdfFile: 'nordic countries rules.pdf',
    summary:
      '2–3 players, 40 trains per player, Ferries, Tunnels, and the 9-space Murmansk–Lieksa route (27 pts).',
    bullets: [
      'You may draw 2 face-up Locomotives on a turn, and 3 face-up Locomotives do NOT wipe the display.',
      'Locomotives may ONLY be used on Ferries and Tunnels. Any 3 cards can substitute for 1 Locomotive on a Ferry; any 4 cards can substitute for 1 color card on Murmansk–Lieksa.',
    ],
  },
  {
    id: 'switzerland',
    title: 'Switzerland',
    pdfFile: 'switzerland rules.pdf',
    summary:
      '2–3 players, 40 trains per player, Tunnels-only Locomotives, and multi-value Country Tickets.',
    bullets: [
      'Face-up Locomotives count as 1 normal draw, and Locomotives can ONLY be played on Tunnel routes.',
      'City-to-Country and Country-to-Country tickets score the highest connected country value, or deduct the lowest value if none connected.',
    ],
  },
  {
    id: 'india',
    title: 'India (1911) — Mandala',
    pdfFile: 'india rules.pdf',
    summary:
      '2–4 players, 45 trains per player, Ferries, and the Grand Tour of India (Mandala) bonus.',
    bullets: [
      'Completed tickets connected via at least 2 distinct continuous paths sharing no claimed routes earn the Mandala bonus: 1 = +5, 2 = +10, 3 = +20, 4 = +30, 5+ = +40 points!',
    ],
  },
  {
    id: 'legendary-asia',
    title: 'Legendary Asia & Team Asia',
    pdfFile: 'legendary asia rules.pdf / team asia rules.pdf',
    summary:
      'Legendary Asia features Mountain Routes (+2 pts per discarded train) & Asian Explorer (+10 pts). Team Asia features 2v2 / 2v2v2 team play with shared cardholders and 4–6 card Himalayan Tunnels.',
    bullets: [
      'Legendary Asia: Mountain routes with ✕ symbols require discarding 1 extra plastic train per ✕ to the Mountain Crossing area for +2 points each.',
      'Team Asia: 27 trains per teammate. When drawing 2 cards, 1 goes to your hand and 1 goes to your Team Cardholder. When keeping tickets, 1 goes to your Team Ticket rack.',
    ],
  },
  {
    id: 'heart-of-africa',
    title: 'The Heart of Africa',
    pdfFile: 'heart of africa rules.pdf',
    summary:
      '2–5 players, 45 Terrain Cards (Desert/Savanna, Jungle/Forest, Mountain/Cliff) that double route points!',
    bullets: [
      'Desert/Savanna matches Yellow/Orange/Red; Jungle/Forest matches Purple/Blue/Green; Mountain/Cliff matches White/Gray/Black.',
      'When claiming a route, if you have at least as many Terrain cards of that type as any opponent, spend 1 Terrain card (length 1–3) or 2 Terrain cards (length 4–6) to DOUBLE the route points!',
    ],
  },
  {
    id: 'nederland',
    title: 'Nederland',
    pdfFile: 'nederland rules.pdf',
    summary:
      '2–5 players, 40 trains, Bridge Toll Tokens (30 per player), always-open Double Routes, and Loans.',
    bullets: [
      'All double routes are open at all player counts. Claiming the 1st track pays the Bridge Toll to the Bank; claiming the 2nd track pays the Bridge Toll to the owner of the 1st track!',
      'If unable to pay a toll, you must take a Loan card (−5 pts and disqualifies you from the 55 / 35 / 20 / 10 pt Bridge Toll Bonus).',
    ],
  },
  {
    id: 'united-kingdom',
    title: 'United Kingdom',
    pdfFile: 'united kingdom rules.pdf',
    summary:
      '2–4 players, 35 trains, 16 Technology Cards, Regional Concessions, and the 40-pt Southampton–New York route.',
    bullets: [
      'Start with 4 cards + 1 Locomotive (any 4 cards—or 3 with Booster—can substitute for 1 Locomotive).',
      'Without Technology, you can only claim 1–2 space land routes in England (plus Southampton–New York). Buy Concessions (Wales, Scotland, Ireland/France), Mechanical Stoker (3-space), Superheated Boiler (4–6 space), Propellers (Ferries), Boiler Lagging, Steam Turbines, Double Heading, Right of Way, and Advanced Technologies at the start of your turn!',
    ],
  },
  {
    id: 'france',
    title: 'France',
    pdfFile: 'france rules.pdf',
    summary:
      '2–5 players, 40 trains, start with 8 Train cards, unbuilt Track Beds, and crossing routes.',
    bullets: [
      'Whenever you take the Draw Train Car Cards action, after drawing you MUST also build 1 Track Bed by placing a colored Track Piece on an unbuilt Track Bed.',
      'Building a Track Bed permanently blocks any crossing Track Beds!',
    ],
  },
  {
    id: 'old-west',
    title: 'Old West',
    pdfFile: 'old west rules.pdf',
    summary:
      '2–6 players, 40 trains, 3 City Markers per player, contiguous network building, and Alvin the Alien in Roswell.',
    bullets: [
      'Each player places 1 Starting City Marker (never Roswell). Every route you claim MUST connect to your Starting City or existing network!',
      'Spend a pair of same-color cards when claiming a route to place a City Marker on an endpoint. City Marker owners score the points of ANY route claimed into their controlled cities!',
      'Claiming a route into Alvin’s city captures Alvin (+10 pts immediately, +10 pts at game end).',
    ],
  },
  {
    id: 'poland',
    title: 'Poland (Polska)',
    pdfFile: 'poland rules.pdf',
    summary:
      '2–4 players, 35 trains, and 7 Neighboring Country bonus card stacks.',
    bullets: [
      'Whenever you claim a route that connects a neighboring country into a network with at least one other country, take the top bonus card from EVERY country in that connected network!',
    ],
  },
  {
    id: 'italy',
    title: 'Italy (Italia)',
    pdfFile: 'italy rules.pdf',
    summary:
      '2–5 players, 45 trains, Ferry Cards (covering 2 Wave symbols), and the 17 Regions network bonus.',
    bullets: [
      '4th action: Draw 1 Ferry Card (max 2 in hand). Each Ferry Card covers up to 2 Wave symbols on Ferry routes.',
      'Score up to 56 bonus points based on how many of Italy’s 17 Regions you connect in each network (Sardegna, Sicilia, and Puglia count as 2 Regions if all their cities are connected).',
    ],
  },
  {
    id: 'japan',
    title: 'Japan (Nippon)',
    pdfFile: 'japan rules.pdf',
    summary:
      '2–5 players, 20 trains per player, 16 shared Bullet Train miniatures, and Tokyo/Kyushu sub-networks.',
    bullets: [
      'Claiming a Bullet Train route places a shared white Bullet Train (usable by ALL players for Tickets!) and advances your Bullet Train Track marker by the route length.',
      'At game end, players win or lose up to +25 / −20 points based on their Bullet Train Track ranking.',
    ],
  },
  {
    id: 'iberia',
    title: 'Iberia',
    pdfFile: 'iberia rules.pdf',
    summary:
      '2–5 players, 35 trains, Ticket Drafting (keep 4 of 6), and 54 Festival Cards.',
    bullets: [
      'Festival cards are placed on Festival Cities as cards are drawn. Claiming a route into a Festival City collects all Festival cards on that city (worth 1 / 3 / 6 / 10 / 15 / 22 pts per city set).',
    ],
  },
  {
    id: 'germany',
    title: 'Germany (Deutschland)',
    pdfFile: 'germany rules.pdf',
    summary:
      '2–5 players, 45 trains, Short & Long Ticket decks, and 60 Passenger Meeples.',
    bullets: [
      'Claiming a route lets you collect 1 Passenger Meeple from each endpoint city.',
      'At game end, each of the 6 Passenger colors awards 20 points for 1st place and 10 points for 2nd place, plus the 15-point Globetrotter bonus.',
    ],
  },
  {
    id: 'northern-lights',
    title: 'Northern Lights',
    pdfFile: 'northern lights rules.pdf',
    summary:
      '2–5 players, 40 trains, pair-as-locomotive Ferries, +X draw bonus routes, and 4 random End-Game Bonus Cards.',
    bullets: [
      'On Ferry routes, each Locomotive symbol can be paid with a Locomotive OR a pair of same-color cards.',
      'Claiming a route with a +1 or +2 icon immediately draws that many blind Train cards. 4 random Bonus Cards out of 11 are scored at game end.',
    ],
  },
  {
    id: 'rails-and-sails-world',
    title: 'Rails & Sails (World & Great Lakes)',
    pdfFile: 'rails and sails world rules.pdf / rails and sails great lakes rules.pdf',
    summary:
      '2–5 players, separate Train & Ship decks, Double-Ship cards, Harbors, Piece Exchanges, and Tour Tickets.',
    bullets: [
      'World starts with 20 Trains + 40 Ships (Harbors score +20/+30/+40); Great Lakes starts with 27 Trains + 23 Ships (Harbors score +10/+20/+30; −4 per unbuilt Harbor).',
      'Build a Harbor in a connected port city by playing 2 Train cards + 2 Single-Ship cards of the same color (Wilds allowed). Exchange pieces for −1 pt per piece.',
    ],
  },
  {
    id: 'city-series',
    title: 'City Series (NY, London, Amsterdam, SF, Berlin, Paris)',
    pdfFile: 'new york / london / amsterdam / san francisco / berlin / paris rules.pdf',
    summary:
      'All 6 standalone 10–15 minute City Series games for 2–4 players!',
    bullets: [
      'New York (15 Taxis): +1 pt per connected Tourist Attraction (★).',
      'London (17 Buses): +1 to +5 pts per completed District (1–5).',
      'Amsterdam (16 Carts): Claim cart-symbol routes for Merchandise Bonus cards (+8/+6/+4/+2 majority bonus).',
      'San Francisco (20 Cable Cars): Collect up to 7 unique Tourist Tokens for 0 / 1 / 2 / 4 / 6 / 9 / 12 bonus points.',
      'Berlin (11 Streetcars + 5 Subway Cars): Subway routes place 1 Subway Car regardless of length; game ends at ≤1 total pieces left.',
      'Paris (15 Buses): Keep played Blue, White, and Red non-wild cards to complete French Flags (+4 pts each).',
    ],
  },
];

interface RulebookModalProps {
  onClose: () => void;
  initialTopicId?: string;
}

export const RulebookModal: React.FC<RulebookModalProps> = ({ onClose, initialTopicId }) => {
  const [search, setSearch] = useState('');
  const [activeId, setActiveId] = useState(initialTopicId ?? 'usa');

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
            <p className="muted-sub">Exact rules transcribed from all 29 official Days of Wonder rulebooks in docs/</p>
          </div>
          <button className="btn btn-secondary" onClick={onClose}>
            Close
          </button>
        </div>

        <div className="rulebook-search-row">
          <input
            type="text"
            className="input-field"
            placeholder="Search rules (e.g., tunnel, ferry, station, mandala, terrain, toll, harbor, subway, bullet train)..."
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
