# AGENTS.md

Context for coding agents working in this repository.

## Overview

Web implementation of **Ticket to Ride** and its expansions, hosted on GitHub Pages (`https://dragonkyro.github.io/ticket-to-ride/`) with online multiplayer powered by the shared Firebase Realtime Database (`github-games-e7c7d`, namespaced under `/ticket-to-ride`).

## Commands

- `npm run dev` — start Vite dev server
- `npm run test:run` — run all Vitest unit & integration tests
- `npm run typecheck` — run `tsc --noEmit`
- `npm run build` — run `tsc && vite build`
- `npm run fix-lock` — rewrite corporate Artifactory mirror URLs in `package-lock.json` to `https://registry.npmjs.org/` (run after any `npm install`)
- `npm run deploy:rules` — merge `/ticket-to-ride` rules into the shared Firebase Realtime Database rules and deploy (`scripts/merge-db-rules.mjs`)

## Architecture

- `src/game/` — pure, deterministic TypeScript game engine (no React/DOM/network imports).
  - `types.ts` — `GameState`, `Action`, `MapRulesConfig`, `RouteDef`, `TicketDef`, `ScoreBreakdown`
  - `rng.ts` — Mulberry32 seeded PRNG threaded through `state.rngState`
  - `maps/` — exact city, route, ticket, and rule definitions per map (`usa.ts`, `europe.ts`, `nordic.ts`, `switzerland.ts`, `india.ts`, `legendaryAsia.ts`, `citySeries.ts`)
  - `graph.ts` — ticket connectivity, optimal Europe Station route assignment, exact DFS Longest Continuous Path, Asian Explorer largest network, India Mandala 2-edge-disjoint paths, New York Tourist Attractions, London Districts, and final scoring with rulebook tiebreakers
  - `engine.ts` — `createGame`, `applyAction`, `getClaimPaymentOptions`, `getStationPaymentOptions`
  - `ai.ts` — heuristic bot player (`aiPlayerToAct`, `chooseAction`)
- `src/net/` — Firebase Realtime Database room transport (`DB_ROOT = 'ticket-to-ride'`), in-memory `fakeTransport.ts` for tests, persistent UUID (`ticket-to-ride.uuid`), and `?room=CODE` URL helpers.
- `src/store/` — Zustand stores (`gameStore.ts`, `networkStore.ts`, `actionSync.ts`).
- `src/ui/` — React components (`App.tsx`, `MenuScreen.tsx`, `LobbyScreen.tsx`, `GameScreen.tsx`, `ClaimPanel.tsx`, `GameModals.tsx`, `BoardMap.tsx`, `RulebookModal.tsx`, `AIDriver.tsx`).
  - Shared art and animation: `svgArt.tsx` (palette, line icons, card faces, brand mark), `GamePieces.tsx` (hand/market cards, ticket stubs, player rows with one-shot pulses), `fx.ts` (Web Animations helpers). Reuse these for new UI instead of emojis or ad-hoc styles.
  - `BoardMap.tsx` memoizes routes and cities and keeps static board art on its own layer; avoid per-element SVG filters and looping animations (animate transform/opacity once).
  - Gate every game control on whether this screen controls the active player (`controls()` in `GameScreen.tsx`); bots act only through `AIDriver` (`dispatch(action, { byBot: true })`).
- `docs/` — official Days of Wonder rulebook PDFs (gitignored, local reference).
