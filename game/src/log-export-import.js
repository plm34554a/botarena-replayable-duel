// log-export-import.js — JSON export and import of a full duel log.
// exportDuelLogJson(log) serialises a log; importDuelLogJson(text) parses
// and validates one, recomputing its hash so a tampered log is caught.
// An imported log opens in the Replay screen exactly as it was played.

import { hashDuelLog, ORDERS_PER_DUEL } from './duel-engine.js';

/** Serialise a duel log as pretty JSON (the export format). */
export function exportDuelLogJson(log) {
  return JSON.stringify(log, null, 2);
}

function fail(message) {
  throw new Error(`not a BotArena duel log: ${message}`);
}

function isInt(value) {
  return Number.isInteger(value);
}

/**
 * Parse and validate an exported duel log. Throws with a readable message
 * on anything malformed; returns the log with its hash verified.
 */
export function importDuelLogJson(text) {
  let log;
  try {
    log = JSON.parse(text);
  } catch {
    fail('the text is not JSON');
  }
  if (!log || typeof log !== 'object') fail('top level is not an object');
  if (log.format !== 'botarena-duel-log') fail('missing "format": "botarena-duel-log"');
  if (log.version !== 1) fail(`unsupported version ${log.version}`);
  if (typeof log.seed !== 'string') fail('seed is missing');
  for (const key of ['botX', 'botY']) {
    if (!log[key] || typeof log[key].id !== 'string' || typeof log[key].name !== 'string')
      fail(`${key} needs an id and a name`);
  }
  if (!Array.isArray(log.orders) || log.orders.length !== ORDERS_PER_DUEL)
    fail(`orders must list ${ORDERS_PER_DUEL} orders`);
  for (const [i, order] of log.orders.entries()) {
    if (!isInt(order.size) || order.size < 1 || order.size > 5)
      fail(`order ${i + 1} size is not 1–5`);
    if (!isInt(order.ceiling) || order.ceiling < 8 || order.ceiling > 28)
      fail(`order ${i + 1} ceiling is not 8–28`);
  }
  if (!Array.isArray(log.halves) || log.halves.length !== 2)
    fail('halves must list the two playings (seats swapped)');
  for (const [h, half] of log.halves.entries()) {
    if (!Array.isArray(half.rounds) || half.rounds.length !== ORDERS_PER_DUEL)
      fail(`half ${h + 1} must list ${ORDERS_PER_DUEL} rounds`);
    for (const [i, round] of half.rounds.entries()) {
      if (round.size !== log.orders[i].size || round.ceiling !== log.orders[i].ceiling)
        fail(`half ${h + 1} order ${i + 1} does not match the order list`);
      for (const key of ['bidA', 'bidB']) {
        if (round[key] !== null && !isInt(round[key]))
          fail(`half ${h + 1} order ${i + 1} ${key} is not a whole number or null`);
      }
    }
    // Seats must swap between halves.
    if (h === 1 && (half.seatA.botId !== log.halves[0].seatB.botId ||
                    half.seatB.botId !== log.halves[0].seatA.botId))
      fail('the seats do not swap between halves');
  }
  if (!isInt(log.totalX) || !isInt(log.totalY)) fail('totals are missing');
  if (log.totalX !== log.halves[0].scoreA + log.halves[1].scoreB ||
      log.totalY !== log.halves[0].scoreB + log.halves[1].scoreA)
    fail('totals do not add up from the halves');
  const recomputed = hashDuelLog(log);
  if (log.hash !== recomputed)
    fail(`log hash mismatch (file says ${log.hash}, contents hash to ${recomputed})`);
  return log;
}
