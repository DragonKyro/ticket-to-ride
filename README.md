# Ticket to Ride — All Maps & Expansions

A web-based implementation of **Ticket to Ride** and its map expansions, built for solo play against heuristic bots, pass-and-play hot-seat, and online multiplayer with friends.

**🚂 Play it:** https://dragonkyro.github.io/ticket-to-ride/

## Tech Stack

- **TypeScript** + **Vite** + **React** + **Zustand** + **Vitest**
- **SVG** interactive board renderer with dynamic double-track offsets, ferry icons, tunnel borders, mountain crossings, stations, and depots
- **Firebase Realtime Database** + anonymous Auth for online multiplayer (shared project `github-games-e7c7d`, namespaced under `/ticket-to-ride` and `localStorage` keys prefixed with `ticket-to-ride.*`)
- **GitHub Pages** static hosting via `.github/workflows/deploy.yml`

## Local Development

```bash
npm install          # install dependencies (run npm run fix-lock if behind mirror)
npm run dev          # http://localhost:5173/ticket-to-ride/
npm run test:run     # run Vitest suite
npm run typecheck    # TypeScript typecheck
npm run build        # production build to dist/
npm run deploy:rules # merge & deploy /ticket-to-ride Firebase RTDB rules
```

## Checklist / Roadmap

### 1. Core Architecture & Multiplayer

- [x] Project scaffold (Vite, React 19, TypeScript, Vitest, GitHub Pages deploy workflow)
- [x] Pure deterministic game engine (`createGame`, `applyAction`, seeded PRNG, replayable action log, solo undo)
- [x] Graph & scoring engine (BFS ticket verification, exact backtracking DFS Longest Continuous Path, connected city network count, Menger edge-disjoint paths for Mandala, optimal Station opponent-route assignment)
- [x] Heuristic AI opponent (shortest-path ticket planning, route claiming, card drawing, tunnel resolution, station/depot placement)
- [x] Firebase Realtime Database online multiplayer (namespaced under `/ticket-to-ride`, 4-letter room codes, `?room=CODE` invite links, `ActionSync` rollback/replay, presence, chat, stale room cleanup, `scripts/merge-db-rules.mjs`)
- [x] Interactive SVG board & UI (hover ticket to highlight endpoint cities, payment combination selector, tunnel reveal modal, final score breakdown table, searchable in-app Rulebook modal)
- [x] All 29 official rulebook PDFs in `docs/` renamed to concise, meaningful names (`base rules.pdf`, `europe rules.pdf`, etc.)

### 2. Base Game & Core Map Expansions (Playable Today)

- [x] **Ticket to Ride (USA Base Game)** (`docs/base rules.pdf`) — 2–5 players, 45 trains, 36 cities, 100 routes, 110 Train Car cards, 3-locomotive face-up wipe, 2-draw face-up locomotive rule, 2–3p double-route lock, 10-pt Longest Continuous Path bonus
- [x] **USA 1910 Expansion** (`docs/usa 1910 rules.pdf`) — all 69 Destination Tickets and all 3 official modes:
  - [x] *1910 Standard* (35 new 1910 tickets + 15-pt Globetrotter bonus)
  - [x] *The Mega Game* (all 69 tickets, deal 5 keep ≥3, draw 4 keep ≥1, both Longest Path +10 and Globetrotter +15)
  - [x] *Big Cities* (35 tickets featuring Chicago, Dallas, Houston, Los Angeles, Miami, New York, or Seattle; deal 4 keep ≥2, draw 4 keep ≥1)
- [x] **Ticket to Ride: Europe** (`docs/europe rules.pdf`) — 2–5 players, 47 cities, Ferries (1–2 locomotive icons), Tunnels (top-3 card reveal & extra payment/abandon), 8-space Stockholm–Petrograd tunnel (21 pts), 3 Train Stations per player (+4 pts per unused station or borrow 1 opponent route per built station for tickets), 6 Long Routes + 40 Regular Routes
- [x] **Europa 1912 Expansion** (`docs/europe 1912 rules.pdf`):
  - [x] *Europe Expanded* (adds 1912 regular tickets to original Europe deck)
  - [x] *Mega Europe* (12 Long Routes — deal 2 keep ≤1, plus 5 regular/big city tickets — keep ≥2 with Long Route or ≥3 without)
  - [x] *Big Cities of Europe* (Big City tickets, deal 5 keep ≥2, draw 4 keep ≥1)
  - [x] *Warehouses & Depots* (modular rule playable on any map: 1 Warehouse & 5 Depots per player, reverse-order setup depot, mandatory Warehouse card draw before drawing train cards, discard Depot when claiming route into Depot city to claim Warehouse cards, +10 pts for most unused Depots)
- [x] **Ticket to Ride: Nordic Countries** (`docs/nordic countries rules.pdf`) — 2–3 players, 40 trains, double routes open at 3p, 2 face-up locomotives allowed per turn, no 3-locomotive wipe, locomotives restricted to Ferries & Tunnels, 3-for-1 card substitute for locomotives on Ferries, 4-for-1 card substitute on the 9-space Murmansk–Lieksa route (27 pts), 10-pt Globetrotter bonus
- [x] **Ticket to Ride: Switzerland** (`docs/switzerland rules.pdf`) — 2–3 players, 40 trains, double routes open at 3p, 2 face-up locomotives allowed per turn, locomotives restricted to Tunnels only, discarded tickets removed from game, 34 city-to-city tickets + 12 City-to-Country / Country-to-Country multi-value tickets (France, Germany, Italy, Austria)
- [x] **Ticket to Ride: India (1911)** (`docs/india rules.pdf`) — 2–4 players, 45 trains, double routes open at 4p only, Ferries, Grand Tour of India (*Mandala*) bonus (+5 / +10 / +20 / +30 / +40 pts for completed tickets connected via 2 distinct continuous paths sharing no trains) + 10-pt Indian Express bonus
- [x] **Ticket to Ride: Legendary Asia** (`docs/legendary asia rules.pdf`) — 2–5 players, 45 trains, 6 Long + 30 Regular tickets, Ferries, Mountain Routes (`✕` spaces discard extra plastic trains to Mountain Crossing for +2 pts each), 10-pt Asian Explorer bonus (most cities in one connected network)

### 3. City Series Standalone Maps (Playable Today)

- [x] **Ticket to Ride: New York** (`docs/new york rules.pdf`) — 2–4 players, 15 Taxis, 44 Transportation cards, 18 Destination Tickets, +1 pt per connected Tourist Attraction (`★`)
- [x] **Ticket to Ride: London** (`docs/london rules.pdf`) — 2–4 players, 17 Double-Decker Buses, 44 Transportation cards, 20 Destination Tickets, Districts 1–5 completion bonus (+1 to +5 pts)
- [x] **Ticket to Ride: Paris** (`docs/paris rules.pdf`) — 2–4 players, 15 Buses, 46 Transportation cards (8 White), 20 Destination Tickets, French Flag construction (keep 1 played Blue, White, or Red non-wild card to form flags worth +4 pts each)

### 4. Additional Layered Expansions (Todo)

- [ ] **City Series: Amsterdam** (`docs/amsterdam rules.pdf`) — 16 Carts, Merchandise Bonus cards on cart-symbol routes & majority ranking bonus
- [ ] **City Series: San Francisco** (`docs/san francisco rules.pdf`) — 20 Cable Cars, Ferry cards, and 7 Tourist Tokens set collection
- [ ] **City Series: Berlin** (`docs/berlin rules.pdf`) — 11 Streetcars + 5 Subway Cars (dual piece supply; Subway routes place 1 Subway Car)
- [ ] **Heart of Africa** (`docs/heart of africa rules.pdf`) — 45 Terrain Cards (Desert/Savanna, Jungle/Forest, Mountain/Cliff) to double route points
- [ ] **Poland** (`docs/poland rules.pdf`) — 35 trains, Neighboring Country card stacks awarded when linking countries into a network
- [ ] **Italy** (`docs/italy rules.pdf`) — Ferry Cards (Wave symbols) & 17 Regions network scoring bonus
- [ ] **Germany** (`docs/germany rules.pdf`) — Short & Long ticket decks + 60 Passenger Meeples majority scoring
- [ ] **Northern Lights** (`docs/northern lights rules.pdf`) — 40 trains, `+X` draw bonus routes, 4 random End-Game Bonus Cards from 11
- [ ] **Nederland** (`docs/nederland rules.pdf`) — Bridge Toll Tokens, double routes always open, Loans, end-game Toll Token ranking bonus
- [ ] **United Kingdom** (`docs/united kingdom rules.pdf`) — 35 trains, Technology Cards & Regional Concessions (Wales, Scotland, Ireland, France)
- [ ] **France** (`docs/france rules.pdf`) — 40 trains, Track Beds (place colored Track Pieces when drawing cards before claiming)
- [ ] **Old West** (`docs/old west rules.pdf`) — 40 trains, 3 City Markers per player, contiguous network building from starting city, Alvin the Alien in Roswell
- [ ] **Japan** (`docs/japan rules.pdf`) — 20 trains, shared Bullet Train routes & progression track, Tokyo & Kyushu inset zoom maps
- [ ] **Iberia** (`docs/iberia rules.pdf`) — 35 trains, Destination Ticket drafting, 54 Festival Cards placed on cities
- [ ] **Team Asia** (`docs/team asia rules.pdf`) — 4 or 6 players in 2-player teams, 27 trains per teammate, shared cardholders & ticket holders
- [ ] **Rails & Sails: World & Great Lakes** (`docs/rails and sails world rules.pdf`, `docs/rails and sails great lakes rules.pdf`) — separate Train & Ship decks, Double-Ship cards, Harbors, Tour Tickets, piece exchanges
- [ ] **Legacy: Legends of the West** (`docs/legacy legends of the west rules.pdf`) — 12-game frontier campaign
