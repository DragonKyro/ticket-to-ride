# Ticket to Ride — All Maps & Expansions

A web-based implementation of **Ticket to Ride** and all of its map and rule expansions, built for solo play against heuristic bots, pass-and-play hot-seat, and online multiplayer with friends.

**🚂 Play it:** https://dragonkyro.github.io/ticket-to-ride/

## Tech Stack

- **TypeScript** + **Vite** + **React** + **Zustand** + **Vitest**
- **SVG** interactive board renderer with dynamic double/triple-track offsets, ferry icons, tunnel borders, mountain crossings, subways, ship routes, track beds, stations, harbors, city markers, and depots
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
- [x] Graph & scoring engine (BFS ticket verification with dead-end country guards, exact backtracking DFS Longest Continuous Path, connected city network count, Menger edge-disjoint paths for Mandala, optimal Station opponent-route assignment)
- [x] Heuristic AI opponent across all 22 maps (shortest-path ticket planning, route claiming, card drawing, tunnel resolution, station/depot/harbor/track-bed/starting-city placement, UK technology buying)
- [x] Firebase Realtime Database online multiplayer (namespaced under `/ticket-to-ride`, 4-letter room codes, `?room=CODE` invite links, `ActionSync` rollback/replay, presence, chat, stale room cleanup, `scripts/merge-db-rules.mjs`)
- [x] Interactive SVG board & UI (hover ticket to highlight endpoint cities, payment combination selector, tunnel reveal modal, UK technology shop modal, France track-bed builder, final score breakdown table, searchable in-app Rulebook modal)
- [x] All 29 official rulebook PDFs in `docs/` renamed to concise, meaningful names (`base rules.pdf`, `europe rules.pdf`, etc.)

### 2. Base Games & Core Expansions

- [x] **Ticket to Ride (USA Base Game)** (`docs/base rules.pdf`) — 2–5 players, 45 trains, 36 cities, 100 routes, 110 Train Car cards, 3-locomotive face-up wipe, 2-draw face-up locomotive rule, 2–3p double-route lock, 10-pt Longest Continuous Path bonus
- [x] **USA 1910 Expansion** (`docs/usa 1910 rules.pdf`) — all 69 Destination Tickets and all 3 official modes (*Standard 1910* with 15-pt Globetrotter, *The Mega Game*, *Big Cities*)
- [x] **Ticket to Ride: Europe** (`docs/europe rules.pdf`) — 2–5 players, 47 cities, Ferries, Tunnels, 8-space Stockholm–Petrograd tunnel (21 pts), 3 Train Stations per player (+4 pts per unused station or borrow 1 opponent route per built station for tickets), 6 Long Routes + 40 Regular Routes
- [x] **Europa 1912 Expansion** (`docs/europe 1912 rules.pdf`) — *Europe Expanded*, *Mega Europe*, *Big Cities of Europe*, and modular *Warehouses & Depots* (playable on any map)
- [x] **Ticket to Ride: Nordic Countries** (`docs/nordic countries rules.pdf`) — 2–3 players, 40 trains, double routes open at 3p, 2 face-up locomotives allowed per turn, no 3-locomotive wipe, locomotives restricted to Ferries & Tunnels, 3-for-1 card substitute on Ferries, 4-for-1 card substitute on the 9-space Murmansk–Lieksa route (27 pts), 10-pt Globetrotter bonus
- [x] **Ticket to Ride: Germany** (`docs/germany rules.pdf`) — 2–5 players, 45 trains, Short & Long ticket decks, 60 Passenger Meeples (10 each of 6 colors) collected from route endpoints, 20/10 majority bonus per color + 15-pt Globetrotter bonus
- [x] **Ticket to Ride: Northern Lights** (`docs/northern lights rules.pdf`) — 2–5 players, 40 trains, 18 Locomotives (no 3-loco wipe), pair-as-locomotive Ferries, `+1`/`+2` bonus card draw routes, and 4 random End-Game Bonus Cards out of 11
- [x] **Ticket to Ride: Rails & Sails — The World & Great Lakes** (`docs/rails and sails world rules.pdf`, `docs/rails and sails great lakes rules.pdf`) — 2–5 players, separate Train & Ship card decks, Single-Ship & Double-Ship cards, Train & Ship piece supplies with Piece Exchange action (−1 pt/piece), 3 Harbors per player (+20/+30/+40 pts on World, +10/+20/+30 pts on Great Lakes; −4 pts per unbuilt Harbor), and World Tour Tickets

### 3. Map Collection Expansions (1–8)

- [x] **Map Collection 1: Legendary Asia** (`docs/legendary asia rules.pdf`) — 2–5 players, 45 trains, 6 Long + 30 Regular tickets, Ferries, Mountain Routes (`✕` spaces discard extra plastic trains to Mountain Crossing for +2 pts each), 10-pt Asian Explorer bonus
- [x] **Map Collection 1: Team Asia** (`docs/team asia rules.pdf`) — 4 or 6 players in 2-player teams (27 trains per teammate), shared Team Cardholders & Team Ticket racks, `shareTeamTickets` turn action, and 4–6 card Himalayan Tunnels
- [x] **Map Collection 2: India (1911)** (`docs/india rules.pdf`) — 2–4 players, 45 trains, Ferries, Grand Tour of India (*Mandala*) bonus (+5 / +10 / +20 / +30 / +40 pts for completed tickets linked via 2 edge-disjoint paths) + 10-pt Indian Express bonus
- [x] **Map Collection 2: Switzerland** (`docs/switzerland rules.pdf`) — 2–3 players, 40 trains, Tunnels-only Locomotives, 2 face-up Locomotives allowed, discarded tickets removed from game, and 12 City-to-Country / Country-to-Country multi-value tickets
- [x] **Map Collection 3: The Heart of Africa** (`docs/heart of africa rules.pdf`) — 2–5 players, 45 trains, 45 Terrain Cards (Desert/Savanna, Jungle/Forest, Mountain/Cliff) to double route points, Madagascar dual-city group, dead-end border countries, 10-pt Globetrotter bonus
- [x] **Map Collection 4: Nederland** (`docs/nederland rules.pdf`) — 2–5 players, 40 trains, staggered starting scores, 30 Bridge Toll Tokens per player, always-open Double Routes (1st track pays Bank, 2nd track pays 1st track owner), Loans (−5 pts & bonus disqualification), and 55/35/20/10 pt Bridge Toll Bonus
- [x] **Map Collection 5: United Kingdom** (`docs/united kingdom rules.pdf`) — 2–4 players, 35 trains, start with 4 cards + 1 Locomotive, 4-for-1 (or 3-for-1 with Booster) Locomotive substitution, 10-space Southampton–New York route (40 pts), and all 16 Technology & Concession cards
- [x] **Map Collection 6: France** (`docs/france rules.pdf`) — 2–5 players, 40 trains, 8 starting Train cards, unbuilt Track Beds that must be colored when drawing cards, permanently blocked crossing routes, Longest Path (+10) & Globetrotter (+15)
- [x] **Map Collection 6: Old West** (`docs/old west rules.pdf`) — 2–6 players, 40 trains, 3 City Markers per player, contiguous network building from Starting City, City Marker route-point scoring, Alvin the Alien in Roswell (+10 capture / +10 end-game), and 15-pt Globetrotter
- [x] **Map Collection 6½: Poland** (`docs/poland rules.pdf`) — 2–4 players, 35 trains, always-open border double routes, and 7 Neighboring Country bonus card stacks awarded when linking countries into a connected network
- [x] **Map Collection 7: Italy** (`docs/italy rules.pdf`) — 2–5 players, 45 trains, Ferry Cards (covering up to 2 Wave symbols), and 17 Regions network bonus (up to 56 pts per network; Sardegna, Sicilia, and Puglia count double when fully connected)
- [x] **Map Collection 7: Japan** (`docs/japan rules.pdf`) — 2–5 players, 20 trains per player, 16 shared white Bullet Train miniatures, Bullet Train Progression Track (+25 to −20 end-game bonus), and Tokyo & Kyushu sub-networks
- [x] **Map Collection 8: Iberia** (`docs/iberia rules.pdf`) — 2–5 players, 35 trains, keep-4-of-6 Ticket Draft, and 54 Festival Cards placed on Festival Cities and collected for set-collection points (1 / 3 / 6 / 10 / 15 / 22 pts)

### 4. City Series Standalone Games

- [x] **Ticket to Ride: New York** (`docs/new york rules.pdf`) — 2–4 players, 15 Taxis, +1 pt per connected Tourist Attraction (`★`)
- [x] **Ticket to Ride: London** (`docs/london rules.pdf`) — 2–4 players, 17 Double-Decker Buses, Districts 1–5 completion bonus (+1 to +5 pts)
- [x] **Ticket to Ride: Amsterdam** (`docs/amsterdam rules.pdf`) — 2–4 players, 16 Carts, Merchandise Bonus cards on cart-symbol routes & majority ranking bonus (+8 / +6 / +4 / +2)
- [x] **Ticket to Ride: San Francisco** (`docs/san francisco rules.pdf`) — 2–4 players, 20 Cable Cars, Ferries, and 7 unique Tourist Tokens set collection (0 / 1 / 2 / 4 / 6 / 9 / 12 pts)
- [x] **Ticket to Ride: Berlin** (`docs/berlin rules.pdf`) — 2–4 players, 11 Streetcars + 5 Subway Cars (Subway routes place 1 Subway Car; game ends at ≤1 total pieces left)
- [x] **Ticket to Ride: Paris** (`docs/paris rules.pdf`) — 2–4 players, 15 Buses, French Flag construction (+4 pts per Blue + White + Red flag)

### 5. Future / Campaign

- [ ] **Ticket to Ride Legacy: Legends of the West** (`docs/legacy legends of the west rules.pdf`) — 12-game frontier campaign (skipped for now)
- [ ] **Map Collection 5: Pennsylvania** & **Map Collection 8: South Korea** (rulebook PDFs not in `docs/` yet)
