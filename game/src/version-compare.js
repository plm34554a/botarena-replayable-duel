// version-compare.js — compare two versions of a bot fairly: version X and
// version Y each face the same three opponents on the same seeds, and
// compareBotVersions() reports the score difference plus every order whose
// result changed between the two versions.

import { runDuel, allRounds } from './duel-engine.js';

/** Default comparison: same opponents, same seeds for both versions. */
export const COMPARE_SEEDS = ['compare-1', 'compare-2', 'compare-3'];

/** Who won a round, from the compared bot's point of view. */
function outcomeFor(round, botId) {
  if (round.winnerBot === botId) return 'won';
  if (round.winnerBot === null) return 'nobody';
  return 'lost';
}

/** Points the compared bot earned in a round (it sits in A or B). */
function earnedBy(round, half, botId) {
  return half.seatA.botId === botId ? round.earnedA : round.earnedB;
}

/**
 * Run botX and botY against each opponent on each seed. Returns per-match
 * rows, totals, and `changedOrders`: orders where the compared bot's
 * outcome or earnings differ between version X's duel and version Y's.
 */
export function compareBotVersions(botX, botY, opponents, seeds = COMPARE_SEEDS) {
  const rows = [];
  const changedOrders = [];
  let totalX = 0;
  let totalY = 0;
  let winsX = 0;
  let winsY = 0;
  for (const opponent of opponents) {
    for (const seed of seeds) {
      const logX = runDuel(seed, botX, opponent);
      const logY = runDuel(seed, botY, opponent);
      totalX += logX.totalX;
      totalY += logY.totalX;
      if (logX.totalX > logX.totalY) winsX += 1;
      if (logY.totalX > logY.totalY) winsY += 1;
      rows.push({
        opponent, seed,
        scoreX: logX.totalX, againstX: logX.totalY,
        scoreY: logY.totalX, againstY: logY.totalY,
        diff: logY.totalX - logX.totalX,
        hashX: logX.hash, hashY: logY.hash,
      });
      const roundsX = allRounds(logX);
      const roundsY = allRounds(logY);
      for (let k = 0; k < roundsX.length; k++) {
        const rx = roundsX[k];
        const ry = roundsY[k];
        const halfX = logX.halves[rx.half - 1];
        const halfY = logY.halves[ry.half - 1];
        const outX = outcomeFor(rx, botX.id);
        const outY = outcomeFor(ry, botY.id);
        const earnX = earnedBy(rx, halfX, botX.id);
        const earnY = earnedBy(ry, halfY, botY.id);
        if (outX !== outY || earnX !== earnY) {
          changedOrders.push({
            opponent: opponent.name,
            seed,
            half: rx.half,
            index: rx.index,
            size: rx.size,
            ceiling: rx.ceiling,
            outcomeX: outX,
            outcomeY: outY,
            earnedX: earnX,
            earnedY: earnY,
            bidX: halfX.seatA.botId === botX.id ? rx.bidA : rx.bidB,
            bidY: halfY.seatA.botId === botY.id ? ry.bidA : ry.bidB,
          });
        }
      }
    }
  }
  return {
    botX, botY, opponents, seeds, rows, changedOrders,
    totalX, totalY, diff: totalY - totalX, winsX, winsY,
    duels: rows.length,
  };
}
