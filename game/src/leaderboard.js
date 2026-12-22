// leaderboard.js — the round-robin leaderboard: every pair of built-in
// bots duels in both seat orders on fixed seeds, scored 3 league points
// for a win and 1 for a draw, with average score per duel.
// runRoundRobinLeaderboard(bots, seeds) returns ranked rows + every match.

import { runDuel } from './duel-engine.js';

/** Fixed league seeds, so the table is identical on every load. */
export const LEAGUE_SEEDS = ['league-1', 'league-2', 'league-3'];

/**
 * Round-robin: for each pair (X, Y) and each seed, play duel(X, Y) and
 * duel(Y, X) — both seat orders. (Each duel itself already plays its 30
 * orders twice with seats swapped.) Rows sort by league points, then
 * average score, then name.
 */
export function runRoundRobinLeaderboard(bots, seeds = LEAGUE_SEEDS) {
  const rows = new Map(
    bots.map((bot) => [
      bot.id,
      {
        bot, played: 0, wins: 0, draws: 0, losses: 0,
        leaguePoints: 0, scoreFor: 0, scoreAgainst: 0, ordersWon: 0,
      },
    ]),
  );
  const matches = [];
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      for (const seed of seeds) {
        for (const [x, y] of [[bots[i], bots[j]], [bots[j], bots[i]]]) {
          const log = runDuel(seed, x, y);
          const rowX = rows.get(x.id);
          const rowY = rows.get(y.id);
          rowX.played += 1;
          rowY.played += 1;
          rowX.scoreFor += log.totalX;
          rowX.scoreAgainst += log.totalY;
          rowY.scoreFor += log.totalY;
          rowY.scoreAgainst += log.totalX;
          rowX.ordersWon += log.halves[0].ordersWonA + log.halves[1].ordersWonB;
          rowY.ordersWon += log.halves[0].ordersWonB + log.halves[1].ordersWonA;
          if (log.totalX > log.totalY) {
            rowX.wins += 1; rowX.leaguePoints += 3; rowY.losses += 1;
          } else if (log.totalY > log.totalX) {
            rowY.wins += 1; rowY.leaguePoints += 3; rowX.losses += 1;
          } else {
            rowX.draws += 1; rowY.draws += 1;
            rowX.leaguePoints += 1; rowY.leaguePoints += 1;
          }
          matches.push({
            seed, botX: x, botY: y,
            totalX: log.totalX, totalY: log.totalY, hash: log.hash,
          });
        }
      }
    }
  }
  const ranked = [...rows.values()]
    .map((row) => ({ ...row, averageScore: row.scoreFor / row.played }))
    .sort((a, b) =>
      b.leaguePoints - a.leaguePoints ||
      b.averageScore - a.averageScore ||
      a.bot.name.localeCompare(b.bot.name));
  return { rows: ranked, matches, seeds };
}
