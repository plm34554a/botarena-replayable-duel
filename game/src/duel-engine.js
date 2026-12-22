// duel-engine.js — the sealed-bid duel engine. Pure and deterministic:
// runDuel(seed, botX, botY) always returns the identical duel log, and
// hashDuelLog(log) fingerprints it. No DOM, no network, no Math.random.
//
// The rules, exactly as the brief states them:
//   * a duel is 30 delivery orders; each needs 1..5 capacity units and
//     pays at most (its price ceiling) 8..28 points;
//   * each bot starts each playing with 24 capacity units;
//   * on every order both bots see the size, the ceiling and their own
//     remaining capacity, and each hands in one hidden integer bid or passes;
//   * a bid is valid only if it is above the bot's cost (3 points per
//     capacity unit), not above the ceiling, and the bot has the capacity;
//   * the lowest valid bid wins; on equal bids Seat A has priority
//     (fixed, and shown in the app); an order with no valid bid goes to nobody;
//   * the winner spends the capacity and earns its own bid minus its cost;
//   * the same 30 orders are played twice with the seats swapped; the
//     higher total score wins the duel, equal totals are a draw.

export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const TIE_PRIORITY_SEAT = 'A'; // fixed: Seat A wins equal bids

/** Hash any seed (number or string) to a uint32. */
export function hashSeed(seed) {
  const text = String(seed);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  return h >>> 0;
}

/** mulberry32: a tiny deterministic PRNG stream from a uint32 seed. */
export function seededRandom(seed) {
  let a = hashSeed(seed);
  return function nextRandom() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The 30 orders a seed deals: size 1..5 units, ceiling 8..28 points. */
export function ordersFromSeed(seed) {
  const next = seededRandom(`orders:${seed}`);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i++) {
    orders.push({
      index: i,
      size: 1 + Math.floor(next() * 5),
      ceiling: 8 + Math.floor(next() * 21),
    });
  }
  return orders;
}

/** Why a bid counts or not. Returns { valid, reason }. */
export function judgeBid(bid, order, capacityLeft) {
  const cost = COST_PER_UNIT * order.size;
  if (bid === null || bid === undefined) return { valid: false, reason: 'passed' };
  if (!Number.isInteger(bid)) return { valid: false, reason: 'not a whole number' };
  if (capacityLeft < order.size)
    return { valid: false, reason: `only ${capacityLeft} capacity left, order needs ${order.size}` };
  if (bid <= cost) return { valid: false, reason: `bid ${bid} is not above cost ${cost}` };
  if (bid > order.ceiling)
    return { valid: false, reason: `bid ${bid} is above the ceiling ${order.ceiling}` };
  return { valid: true, reason: 'valid' };
}

/**
 * Play one half: `orders` once, botSeatA in Seat A against botSeatB in Seat B.
 * Each bot is { id, name, bid(state) } — see bot-interface.js for `state`.
 * Both bids are collected before either is revealed (sealed bids).
 */
export function playHalf(seed, halfNumber, orders, botSeatA, botSeatB) {
  const seats = [
    { seat: 'A', bot: botSeatA, capacity: START_CAPACITY, score: 0, ordersWon: 0 },
    { seat: 'B', bot: botSeatB, capacity: START_CAPACITY, score: 0, ordersWon: 0 },
  ];
  const rounds = [];
  const history = [];
  for (const order of orders) {
    const cost = COST_PER_UNIT * order.size;
    // Collect both hidden bids first; neither bot sees the other's bid.
    const bids = seats.map((s) => {
      const state = {
        seed: String(seed),
        half: halfNumber,
        seat: s.seat,
        orderIndex: order.index,
        ordersLeft: ORDERS_PER_DUEL - order.index,
        size: order.size,
        ceiling: order.ceiling,
        cost,
        myCapacity: s.capacity,
        myScore: s.score,
        startCapacity: START_CAPACITY,
        costPerUnit: COST_PER_UNIT,
        // A deterministic random in [0,1) for this bot on this order, so a
        // "random" bot replays identically. Keyed by bot id, not seat, so a
        // bot keeps its luck when the seats swap.
        random: seededRandom(`${seed}:${halfNumber}:${order.index}:${s.bot.id}`)(),
        history: history.slice(),
      };
      let bid;
      try {
        bid = s.bot.bid(state);
      } catch {
        bid = null; // a crashing bot passes; the duel still completes
      }
      return bid === undefined ? null : bid;
    });
    const judged = seats.map((s, i) => judgeBid(bids[i], order, s.capacity));
    let winner = -1;
    let reason;
    if (judged[0].valid && judged[1].valid) {
      if (bids[0] < bids[1]) {
        winner = 0;
        reason = `Seat A bid ${bids[0]} < Seat B bid ${bids[1]} — lowest valid bid wins`;
      } else if (bids[1] < bids[0]) {
        winner = 1;
        reason = `Seat B bid ${bids[1]} < Seat A bid ${bids[0]} — lowest valid bid wins`;
      } else {
        winner = 0; // TIE_PRIORITY_SEAT
        reason = `equal bids ${bids[0]} — fixed seat priority: Seat A wins ties`;
      }
    } else if (judged[0].valid || judged[1].valid) {
      winner = judged[0].valid ? 0 : 1;
      const loser = 1 - winner;
      reason = `only Seat ${seats[winner].seat} bid validly (Seat ${seats[loser].seat}: ${judged[loser].reason})`;
    } else {
      reason = `no valid bid (A: ${judged[0].reason}; B: ${judged[1].reason}) — order goes to nobody`;
    }
    const earned = [0, 0];
    if (winner >= 0) {
      earned[winner] = bids[winner] - cost;
      seats[winner].capacity -= order.size;
      seats[winner].score += earned[winner];
      seats[winner].ordersWon += 1;
    }
    const round = {
      half: halfNumber,
      index: order.index,
      size: order.size,
      ceiling: order.ceiling,
      cost,
      bidA: bids[0],
      bidB: bids[1],
      validA: judged[0].valid,
      validB: judged[1].valid,
      noteA: judged[0].reason,
      noteB: judged[1].reason,
      winnerSeat: winner >= 0 ? seats[winner].seat : null,
      winnerBot: winner >= 0 ? seats[winner].bot.id : null,
      earnedA: earned[0],
      earnedB: earned[1],
      capacityA: seats[0].capacity,
      capacityB: seats[1].capacity,
      scoreA: seats[0].score,
      scoreB: seats[1].score,
      reason,
    };
    rounds.push(round);
    history.push({
      index: order.index, size: order.size, ceiling: order.ceiling,
      bidA: bids[0], bidB: bids[1], winnerSeat: round.winnerSeat,
    });
  }
  return {
    half: halfNumber,
    seatA: { botId: botSeatA.id, botName: botSeatA.name },
    seatB: { botId: botSeatB.id, botName: botSeatB.name },
    rounds,
    scoreA: seats[0].score,
    scoreB: seats[1].score,
    capacityLeftA: seats[0].capacity,
    capacityLeftB: seats[1].capacity,
    ordersWonA: seats[0].ordersWon,
    ordersWonB: seats[1].ordersWon,
  };
}

/**
 * A full duel: the seed's 30 orders played twice, seats swapped, each bot
 * starting each half again with 24 capacity. Returns the complete duel log.
 */
export function runDuel(seed, botX, botY) {
  const orders = ordersFromSeed(seed);
  const half1 = playHalf(seed, 1, orders, botX, botY); // X in Seat A
  const half2 = playHalf(seed, 2, orders, botY, botX); // seats swapped
  const totalX = half1.scoreA + half2.scoreB;
  const totalY = half1.scoreB + half2.scoreA;
  const log = {
    format: 'botarena-duel-log',
    version: 1,
    seed: String(seed),
    rules: {
      orders: ORDERS_PER_DUEL,
      startCapacity: START_CAPACITY,
      costPerUnit: COST_PER_UNIT,
      tiePrioritySeat: TIE_PRIORITY_SEAT,
    },
    botX: { id: botX.id, name: botX.name },
    botY: { id: botY.id, name: botY.name },
    orders,
    halves: [half1, half2],
    totalX,
    totalY,
    winnerBot: totalX > totalY ? botX.id : totalY > totalX ? botY.id : null,
    result:
      totalX > totalY
        ? `${botX.name} wins ${totalX}–${totalY}`
        : totalY > totalX
          ? `${botY.name} wins ${totalY}–${totalX}`
          : `draw ${totalX}–${totalY}`,
  };
  log.hash = hashDuelLog(log);
  return log;
}

/** Short fingerprint of a duel log (FNV-1a over its canonical JSON). */
export function hashDuelLog(log) {
  const { hash, ...rest } = log;
  const text = JSON.stringify(rest);
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    h1 ^= text.charCodeAt(i);
    h1 = Math.imul(h1, 0x01000193);
    h2 = Math.imul(h2 ^ text.charCodeAt(i), 0x85ebca6b);
  }
  return (
    (h1 >>> 0).toString(16).padStart(8, '0') +
    (h2 >>> 0).toString(16).padStart(8, '0')
  ).slice(0, 12);
}

/** Flat list of all 60 rounds (half 1 then half 2), for stepping/replay. */
export function allRounds(log) {
  return [...log.halves[0].rounds, ...log.halves[1].rounds];
}
