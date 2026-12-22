// bots.js — the built-in reference bots. All deterministic: the same seed
// always produces the same bids. Sprint bids low for volume, Marge bids for
// margin, Taktik adapts to capacity and orders left (v1 and v2, for the
// version comparison), Zufall-fix is seeded pseudo-random, Ledger prices
// profit per capacity unit, Blitz spends early. Importing this file
// registers every bot with bot-interface.js.

import { defineBot } from './bot-interface.js';

/** Shared guard: no capacity or no possible profit means pass. */
function cannotBid(state) {
  return state.myCapacity < state.size || state.ceiling <= state.cost;
}

export const sprintBot = defineBot({
  id: 'sprint',
  name: 'Sprint',
  blurb: 'Bids cost + 1 to win volume; profit is thin but constant.',
  bid(state) {
    if (cannotBid(state)) return null;
    return state.cost + 1;
  },
});

export const margeBot = defineBot({
  id: 'marge',
  name: 'Marge',
  blurb: 'Bids for margin: 34% of the way from cost to ceiling.',
  bid(state) {
    if (cannotBid(state)) return null;
    const bid = Math.round(state.cost + 0.34 * (state.ceiling - state.cost));
    return Math.min(state.ceiling, Math.max(state.cost + 1, bid));
  },
});

/**
 * Taktik's shared brain. `aggression` shifts every bid down (cheaper =
 * wins more, earns less per win); v2 also prices scarcity better, holding
 * capacity for fat orders early and spending freely at the end.
 */
function taktikBid(state, aggression, smartScarcity) {
  if (cannotBid(state)) return null;
  const headroom = state.ceiling - state.cost;
  const profitPerUnit = headroom / state.size;
  // How scarce is capacity? 24 units over 30 orders averaging 3 units:
  // you can serve roughly a quarter of the orders, so be picky early.
  const capacityShare = state.myCapacity / (state.ordersLeft * 3);
  if (smartScarcity) {
    // Pass on thin orders while capacity is scarce and time remains.
    if (state.ordersLeft > 8 && capacityShare < 0.35 && profitPerUnit < 1.6) return null;
    if (state.ordersLeft > 16 && profitPerUnit < 1.0) return null;
  } else if (state.ordersLeft > 10 && profitPerUnit < 0.8) {
    return null;
  }
  // Late in the half, leftover capacity is worthless: bid to win.
  const late = state.ordersLeft <= 6;
  const share = late ? 0.12 : Math.max(0.14, 0.36 - aggression - capacityShare * 0.2);
  const bid = Math.round(state.cost + share * headroom);
  return Math.min(state.ceiling, Math.max(state.cost + 1, bid));
}

export const taktikV1Bot = defineBot({
  id: 'taktik-v1',
  name: 'Taktik',
  version: 'v1',
  blurb: 'Adapts to remaining capacity and orders left; skips thin orders early.',
  bid: (state) => taktikBid(state, 0.08, false),
});

export const taktikV2Bot = defineBot({
  id: 'taktik-v2',
  name: 'Taktik',
  version: 'v2',
  blurb: 'Taktik, tuned: prices scarcity, holds capacity for fat orders, spends late.',
  bid: (state) => taktikBid(state, -0.04, true),
});

export const zufallFixBot = defineBot({
  id: 'zufall-fix',
  name: 'Zufall-fix',
  blurb: 'Seeded pseudo-random bid between cost + 1 and the ceiling; sometimes passes.',
  bid(state) {
    if (cannotBid(state)) return null;
    if (state.random < 0.15) return null;
    const span = state.ceiling - state.cost;
    return state.cost + 1 + Math.floor(state.random * span);
  },
});

export const ledgerBot = defineBot({
  id: 'ledger',
  name: 'Ledger',
  blurb: 'Only bids when profit per capacity unit is at least 3; bids cost + 3 per unit.',
  bid(state) {
    if (cannotBid(state)) return null;
    if ((state.ceiling - state.cost) / state.size < 3) return null;
    return Math.min(state.ceiling, state.cost + 3 * state.size);
  },
});

export const blitzBot = defineBot({
  id: 'blitz',
  name: 'Blitz',
  blurb: 'Front-loads: bids cost + 2 while capacity is fresh, then coasts on margin.',
  bid(state) {
    if (cannotBid(state)) return null;
    if (state.orderIndex < 12) return Math.min(state.ceiling, state.cost + 2);
    const bid = Math.round(state.cost + 0.30 * (state.ceiling - state.cost));
    return Math.min(state.ceiling, Math.max(state.cost + 1, bid));
  },
});

/** The six bots that contest the round-robin leaderboard. */
export const LEADERBOARD_BOTS = [sprintBot, margeBot, taktikV1Bot, zufallFixBot, ledgerBot, blitzBot];

/** Display name including version, e.g. "Taktik v2". */
export function botLabel(bot) {
  return bot.version ? `${bot.name} ${bot.version}` : bot.name;
}
