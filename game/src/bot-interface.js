// bot-interface.js — the BotArena bot interface: what a bot is, what state
// it sees, and how to register your own bot. A bot is a plain object with a
// bid(state) function; defineBot() validates and registers one, and
// makeParameterBot() builds a bot from tunable numbers (no eval anywhere).

/**
 * The visible state handed to bid(state) on every order. A bot sees the
 * order, its own remaining capacity and score, and the revealed history of
 * earlier orders — never the opponent's hidden bid for the current order.
 */
export const BOT_STATE_FIELDS = [
  ['state.size', 'capacity units this order needs (1–5)'],
  ['state.ceiling', 'price ceiling: the most this order can pay (8–28)'],
  ['state.cost', 'your cost for this order: 3 × size'],
  ['state.myCapacity', 'your remaining capacity (you start each half with 24)'],
  ['state.myScore', 'your running score in this half'],
  ['state.ordersLeft', 'orders remaining in this half, including this one'],
  ['state.orderIndex', '0–29 within the half'],
  ['state.half', '1 or 2 (the same 30 orders, seats swapped)'],
  ['state.seat', '"A" or "B" — Seat A wins equal bids'],
  ['state.seed', 'the duel seed, as a string'],
  ['state.random', 'a deterministic random in [0,1) for you on this order'],
  ['state.history', 'revealed earlier orders: size, ceiling, both bids, winner'],
];

/** The contract, in one snippet (also shown on the Developer screen). */
export const BOT_INTERFACE_SNIPPET = `// A BotArena bot: return a whole-number bid, or null to pass.
// Valid only if cost < bid <= ceiling and you have the capacity.
// Lowest valid bid wins; equal bids go to Seat A. Profit = bid - cost.
export const myBot = defineBot({
  id: 'my-bot',
  name: 'MyBot',
  blurb: 'Bids halfway between cost and ceiling.',
  bid(state) {
    if (state.myCapacity < state.size) return null; // cannot serve it
    if (state.ceiling <= state.cost) return null;   // no profit possible
    return Math.floor((state.cost + state.ceiling) / 2);
  },
});`;

const registry = new Map();

/** Validate and register a bot. Returns the bot, frozen. */
export function defineBot(bot) {
  if (!bot || typeof bot.id !== 'string' || !bot.id)
    throw new Error('a bot needs a string id');
  if (typeof bot.name !== 'string' || !bot.name)
    throw new Error(`bot ${bot.id} needs a name`);
  if (typeof bot.bid !== 'function')
    throw new Error(`bot ${bot.id} needs a bid(state) function`);
  const frozen = Object.freeze({ blurb: '', version: '', ...bot });
  registry.set(frozen.id, frozen);
  return frozen;
}

/** Every registered bot, in registration order. */
export function allBots() {
  return [...registry.values()];
}

/** Look a bot up by id (undefined if unknown). */
export function botById(id) {
  return registry.get(id);
}

/**
 * Build a bot from numbers instead of code — the Developer screen's sliders.
 * marginShare: where between cost and ceiling to bid (0 = just above cost,
 * 1 = at the ceiling). minProfitPerUnit: pass unless the ceiling allows at
 * least this profit per capacity unit. reserve: capacity kept back until
 * the last `reserveUntil` orders.
 */
export function makeParameterBot({ id, name, marginShare = 0.4, minProfitPerUnit = 0, reserve = 0, reserveUntil = 6 }) {
  return defineBot({
    id,
    name,
    blurb: `Custom: bids ${Math.round(marginShare * 100)}% of the way from cost to ceiling` +
      (minProfitPerUnit ? `, needs ≥${minProfitPerUnit} profit/unit` : '') +
      (reserve ? `, reserves ${reserve} capacity until ${reserveUntil} orders left` : '') + '.',
    bid(state) {
      if (state.myCapacity < state.size) return null;
      if (state.ceiling <= state.cost) return null;
      if ((state.ceiling - state.cost) / state.size < minProfitPerUnit) return null;
      if (state.ordersLeft > reserveUntil && state.myCapacity - state.size < reserve) return null;
      const bid = Math.round(state.cost + marginShare * (state.ceiling - state.cost));
      return Math.min(state.ceiling, Math.max(state.cost + 1, bid));
    },
  });
}
