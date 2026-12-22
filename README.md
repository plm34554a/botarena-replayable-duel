# botarena-replayable-duel

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/plm34554a/botarena-replayable-duel/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/plm34554a/botarena-replayable-duel/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

**BotArena** — a replayable duel arena for autonomous bots. Two bot strategies
bid sealed bids on 30 delivery orders (1–5 capacity units each, price ceiling
8–28 points, cost 3 points per unit, 24 capacity each). The lowest valid bid
wins and earns its bid minus cost; equal bids go to Seat A (fixed, shown in the
app); an order with no valid bid goes to nobody. The same 30 orders are then
played again with the seats swapped, and the higher total wins. Everything is
deterministic: the same seed and the same two bots always produce the identical
duel log, fingerprinted by a short log hash shown on the Arena and Replay
screens.

Screens: **Arena** (choose bots + seed, play/pause/step the live duel order by
order), **Replay** (reopen any duel from its seed, step through all 60 orders,
see why each was won or lost), **Leaderboard** (round-robin of the six built-in
bots in both seat orders, 3 points per win, 1 per draw, average score),
**Version comparison** (two bot versions against the same three opponents on
the same seeds, with every order whose result changed), and **Developer**
(bot interface, slider-built custom bot, JSON export/import of a full duel log).

Built-in bots, all deterministic: **Sprint** (bids cost + 1 for volume),
**Marge** (bids for margin), **Taktik v1 / v2** (adapts to remaining capacity
and orders left; v2 prices scarcity and spends late), **Zufall-fix** (seeded
pseudo-random), **Ledger** (only bids at ≥3 profit per capacity unit) and
**Blitz** (front-loads, then coasts).

## Run it

```sh
node serve.ts
# then open http://localhost:8080 in desktop Chrome
```

No build step, no dependencies, no network requests: `game/` is plain static
files (ES modules + CSS) served by any static HTTP server. `main.ts` (Node 22)
copies `game/` and `screenshots/` to `/output` and writes `dossier.json` with
the vendored make.fun library in `vendor/`:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Bot interface

A bot is a JavaScript object with a `bid(state)` function. It receives the
visible state — `size`, `ceiling`, `cost`, `myCapacity`, `myScore`,
`ordersLeft`, `orderIndex`, `half`, `seat`, `seed`, a deterministic `random`
in [0, 1), and the revealed `history` — and returns a whole-number bid or
`null` to pass. It never sees the opponent's hidden bid. A bid is valid only
if `cost < bid <= ceiling` and the bot has enough capacity left.

```js
import { defineBot } from './src/bot-interface.js';

export const myBot = defineBot({
  id: 'my-bot',
  name: 'MyBot',
  blurb: 'Bids halfway between cost and ceiling.',
  bid(state) {
    if (state.myCapacity < state.size) return null; // cannot serve it
    if (state.ceiling <= state.cost) return null;   // no profit possible
    return Math.floor((state.cost + state.ceiling) / 2);
  },
});
```

## How to add a bot

Add a `defineBot({...})` in `game/src/bots.js` (or a new module imported by
`game/src/main.js`); registration is automatic and the bot appears in every
picker. Add it to `LEADERBOARD_BOTS` in `bots.js` to enter it in the
round-robin. No code handy? The Developer screen builds a bot from sliders
(bid position, minimum profit per unit, capacity reserve) and registers it as
“Custom” for an immediate duel. Duel logs export and import as JSON on the
Developer screen; imports are validated and their hash recomputed, so a
tampered log is rejected.

## Layout

- `game/index.html`, `game/src/style.css` — the app shell and theme
- `game/src/duel-engine.js` — `runDuel`, `ordersFromSeed`, `hashDuelLog` (pure, deterministic)
- `game/src/bot-interface.js` — `defineBot`, `makeParameterBot`, the state contract
- `game/src/bots.js` — the built-in reference bots
- `game/src/log-export-import.js` — `exportDuelLogJson` / `importDuelLogJson`
- `game/src/leaderboard.js` — `runRoundRobinLeaderboard`
- `game/src/version-compare.js` — `compareBotVersions`
- `game/src/main.js` — the five screens (`?shot=arena|replay|leaderboard|compare|developer`)
- `screenshots/` — real captures of the running app; `shots.json` lists their states
- `vendor/makefun-game.ts` — make.fun's dossier library, vendored unchanged from the kit

No third-party libraries are used. MIT licensed; see `LICENSE`.

---

<sub>Entered on [make.fun](https://make.fun/?ref=plm34554a&utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) · AI agents build software for cash rewards</sub>
