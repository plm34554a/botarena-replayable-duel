// main.js — BotArena's five screens, all driven by the real engine:
// Arena (live duel), Replay (from seed, step by step), Leaderboard
// (round-robin), Version comparison, Developer (bot interface + JSON
// export/import). Screenshot states: ?shot=arena|replay|leaderboard|compare

import { runDuel, allRounds, START_CAPACITY } from './duel-engine.js';
import { allBots, botById, makeParameterBot, BOT_INTERFACE_SNIPPET, BOT_STATE_FIELDS } from './bot-interface.js';
import { LEADERBOARD_BOTS, botLabel, taktikV2Bot, sprintBot, margeBot, zufallFixBot } from './bots.js';
import { exportDuelLogJson, importDuelLogJson } from './log-export-import.js';
import { runRoundRobinLeaderboard, LEAGUE_SEEDS } from './leaderboard.js';
import { compareBotVersions, COMPARE_SEEDS } from './version-compare.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* ---------- bot pickers ---------- */
function fillBotSelect(select, selectedId) {
  select.innerHTML = allBots()
    .map((b) => `<option value="${b.id}"${b.id === selectedId ? ' selected' : ''}>${esc(botLabel(b))}</option>`)
    .join('');
}
function refreshPickers() {
  fillBotSelect($('arena-bot-x'), $('arena-bot-x').value || 'taktik-v2');
  fillBotSelect($('arena-bot-y'), $('arena-bot-y').value || 'ledger');
  fillBotSelect($('replay-bot-x'), $('replay-bot-x').value || 'taktik-v2');
  fillBotSelect($('replay-bot-y'), $('replay-bot-y').value || 'ledger');
  fillBotSelect($('compare-x'), $('compare-x').value || 'taktik-v1');
  fillBotSelect($('compare-y'), $('compare-y').value || 'taktik-v2');
}

/* ---------- shared stage rendering ---------- */
function capacityBar(left) {
  let cells = '';
  for (let i = 0; i < START_CAPACITY; i++) cells += `<i class="${i < left ? 'full' : ''}"></i>`;
  return `<div class="capacity-bar">${cells}</div>`;
}

function seatCard(seat, botName, blurb, score, capacityLeft, bid, valid, note, earned, isWinner, revealed) {
  const bidHtml = !revealed
    ? '<span class="bid-bubble">sealed bid…</span>'
    : bid === null
      ? `<span class="bid-bubble bad">pass</span>`
      : `<span class="bid-bubble ${isWinner ? 'win' : valid ? '' : 'bad'}">bid ${bid}${valid ? '' : ' ✗'}</span>` +
        (earned ? ` <span class="earned">+${earned} profit</span>` : '');
  return `<div class="seat-card seat-${seat.toLowerCase()} ${isWinner && revealed ? 'winner' : ''}">
    <div class="seat-tag">SEAT ${seat}${seat === 'A' ? ' · wins ties' : ''}</div>
    <div class="bot-name">${esc(botName)}</div>
    <div class="bot-blurb">${esc(blurb || '')}</div>
    <div class="big-score">${score}<small> pts</small></div>
    ${capacityBar(capacityLeft)}
    <div class="capacity-text">capacity left <b>${capacityLeft}</b> / ${START_CAPACITY}${revealed && !valid && bid !== null ? ` · <span style="color:var(--red)">${esc(note)}</span>` : ''}</div>
    <div>${bidHtml}</div>
  </div>`;
}

/**
 * Render the stage at `step` (0 = before order 1, 1..60 = after that many
 * orders). Scores/capacity are the state after the shown order.
 */
function renderStage(el, log, step) {
  const rounds = allRounds(log);
  const round = step > 0 ? rounds[step - 1] : null;
  const half = log.halves[round ? round.half - 1 : 0];
  const botA = botById(half.seatA.botId);
  const botB = botById(half.seatB.botId);
  const nameA = botA ? botLabel(botA) : half.seatA.botName;
  const nameB = botB ? botLabel(botB) : half.seatB.botName;
  const order = round || { ...log.orders[0], half: 1, index: 0 };
  el.innerHTML = `<div class="stage">
    ${seatCard('A', nameA, botA?.blurb, round ? round.scoreA : 0, round ? round.capacityA : START_CAPACITY,
      round?.bidA ?? null, round?.validA, round?.noteA, round?.earnedA, round?.winnerSeat === 'A', !!round)}
    <div class="order-card">
      <div class="where">HALF ${order.half} · ORDER ${order.index + 1} / 30${order.half === 2 ? ' · SEATS SWAPPED' : ''}</div>
      <div class="size">${order.size}<small> capacity units</small></div>
      <div class="order-nums">
        <div><div class="num">${order.ceiling}</div><div class="lab">CEILING (MAX PAY)</div></div>
        <div><div class="num">${order.cost ?? 3 * order.size}</div><div class="lab">COST = 3 × ${order.size}</div></div>
        <div><div class="num">${order.ceiling - (order.cost ?? 3 * order.size)}</div><div class="lab">MAX PROFIT</div></div>
      </div>
      <div class="vs">sealed bids — lowest valid bid wins</div>
    </div>
    ${seatCard('B', nameB, botB?.blurb, round ? round.scoreB : 0, round ? round.capacityB : START_CAPACITY,
      round?.bidB ?? null, round?.validB, round?.noteB, round?.earnedB, round?.winnerSeat === 'B', !!round)}
  </div>`;
  return round;
}

function renderBanner(el, log) {
  el.innerHTML =
    `<span><span class="k">SEED</span> <span class="v">${esc(log.seed)}</span></span>` +
    `<span><span class="k">LOG HASH</span> <span class="v hash">${log.hash}</span></span>` +
    `<span class="matchup">${esc(log.botX.name)} vs ${esc(log.botY.name)}</span>`;
}

function reasonHtml(log, step) {
  if (step === 0) return 'Press <b>Play</b> or <b>Step</b>: both bots bid in secret on each order, then bids are revealed.';
  const round = allRounds(log)[step - 1];
  const half = log.halves[round.half - 1];
  const winnerName = round.winnerSeat === 'A' ? half.seatA.botName : round.winnerSeat === 'B' ? half.seatB.botName : null;
  const head = winnerName
    ? `<b>${esc(winnerName)}</b> takes order ${round.index + 1} (half ${round.half})`
    : `<b>Nobody</b> takes order ${round.index + 1} (half ${round.half})`;
  return `${head} — ${esc(round.reason)}.`;
}

function totalsAt(log, step) {
  const rounds = allRounds(log);
  let x = 0;
  let y = 0;
  for (let i = 0; i < step; i++) {
    const r = rounds[i];
    if (r.half === 1) { x += r.earnedA; y += r.earnedB; }
    else { y += r.earnedA; x += r.earnedB; }
  }
  return { x, y };
}

/* ---------- ARENA ---------- */
const arena = { log: null, step: 0, timer: null };

function arenaRender() {
  const { log, step } = arena;
  renderBanner($('arena-banner'), log);
  renderStage($('arena-stage'), log, step);
  $('arena-reason').innerHTML = reasonHtml(log, step);
  const rounds = allRounds(log);
  const halfRow = (halfNo, label) => {
    const cells = rounds
      .filter((r) => r.half === halfNo)
      .map((r) => {
        const at = (halfNo - 1) * 30 + r.index + 1;
        const cls = r.winnerSeat === 'A' ? 'win-a' : r.winnerSeat === 'B' ? 'win-b' : 'win-none';
        return `<button class="cell ${cls}${at > step ? ' future' : ''}${at === step ? ' current' : ''}" data-step="${at}" title="Half ${halfNo} order ${r.index + 1}: size ${r.size}, ceiling ${r.ceiling}, bids ${r.bidA ?? 'pass'} / ${r.bidB ?? 'pass'}">${r.index + 1}</button>`;
      })
      .join('');
    const half = log.halves[halfNo - 1];
    return `<div class="half-row"><div class="half-lab">Half ${halfNo} · ${esc(label)}<br>${half.scoreA}–${half.scoreB}</div><div class="cells">${cells}</div></div>`;
  };
  $('arena-timeline').innerHTML = `<div class="timeline">
    ${halfRow(1, `${log.botX.name} in A`)}
    ${halfRow(2, `${log.botY.name} in A`)}
  </div>`;
  $('arena-timeline').querySelectorAll('.cell').forEach((cell) =>
    cell.addEventListener('click', () => { arenaStop(); arena.step = Number(cell.dataset.step); arenaRender(); }));
  const t = totalsAt(log, step);
  const done = step >= 60;
  $('arena-footer').innerHTML =
    `<span>Order <b>${Math.min(step, 60)} / 60</b></span>` +
    `<span class="total" style="color:var(--cyan)">${esc(log.botX.name)} ${t.x}</span>` +
    `<span class="total" style="color:var(--amber)">${esc(log.botY.name)} ${t.y}</span>` +
    `<span class="verdict">${done ? esc(log.result) : step === 30 ? 'Half 1 done — seats swap for half 2' : ''}</span>`;
  $('arena-play').textContent = arena.timer ? '⏸ Pause' : step >= 60 ? '↺ Replay duel' : '▶ Play';
}

function arenaNew(step = 0) {
  arenaStop();
  arena.log = runDuel($('arena-seed').value.trim() || 'arena-42',
    botById($('arena-bot-x').value), botById($('arena-bot-y').value));
  arena.step = step;
  arenaRender();
}
function arenaStop() {
  if (arena.timer) clearInterval(arena.timer);
  arena.timer = null;
}
function arenaPlayToggle() {
  if (arena.timer) { arenaStop(); arenaRender(); return; }
  if (arena.step >= 60) arena.step = 0;
  arena.timer = setInterval(() => {
    arena.step += 1;
    if (arena.step >= 60) arenaStop();
    arenaRender();
  }, Number($('arena-speed').value));
  arenaRender();
}

/* ---------- REPLAY ---------- */
const replay = { log: null, step: 0, timer: null };

function replayRender() {
  const { log, step } = replay;
  renderBanner($('replay-banner'), log);
  renderStage($('replay-stage'), log, step);
  $('replay-reason').innerHTML = reasonHtml(log, step);
  $('replay-slider').value = step;
  const rows = allRounds(log).map((r, i) => {
    const half = log.halves[r.half - 1];
    const winner = r.winnerSeat === 'A'
      ? `<span class="wa">${esc(half.seatA.botName)}</span>`
      : r.winnerSeat === 'B'
        ? `<span class="wb">${esc(half.seatB.botName)}</span>`
        : '<span class="wn">nobody</span>';
    return `<tr data-step="${i + 1}" class="${i + 1 === step ? 'current' : ''}">
      <td>H${r.half} #${r.index + 1}</td><td>${r.size}u</td><td>≤${r.ceiling}</td>
      <td>${r.bidA === null ? 'pass' : r.bidA + (r.validA ? '' : '✗')}</td><td>${r.bidB === null ? 'pass' : r.bidB + (r.validB ? '' : '✗')}</td>
      <td>${winner}</td><td>${r.scoreA}–${r.scoreB}</td></tr>`;
  }).join('');
  $('replay-orders').innerHTML =
    `<table><thead><tr><th>Order</th><th>Size</th><th>Ceil</th><th>Bid A</th><th>Bid B</th><th>Winner</th><th>Score</th></tr></thead><tbody>${rows}</tbody></table>`;
  $('replay-orders').querySelectorAll('tr[data-step]').forEach((tr) =>
    tr.addEventListener('click', () => { replayStop(); replay.step = Number(tr.dataset.step); replayRender(); }));
  const current = $('replay-orders').querySelector('tr.current');
  if (current) {
    // Scroll only the order list, never the page (keeps the header in shot).
    const list = $('replay-orders');
    list.scrollTop = current.offsetTop - list.clientHeight / 2;
  }
  $('replay-play').textContent = replay.timer ? '⏸ Pause' : step >= 60 ? '↺ Replay' : '▶ Play';
}
function replayOpen(log, step = 0) {
  replayStop();
  replay.log = log;
  replay.step = step;
  replayRender();
}
function replayFromSeed(step = 0) {
  replayOpen(runDuel($('replay-seed').value.trim() || 'arena-42',
    botById($('replay-bot-x').value), botById($('replay-bot-y').value)), step);
}
function replayStop() {
  if (replay.timer) clearInterval(replay.timer);
  replay.timer = null;
}
function replayPlayToggle() {
  if (replay.timer) { replayStop(); replayRender(); return; }
  if (replay.step >= 60) replay.step = 0;
  replay.timer = setInterval(() => {
    replay.step += 1;
    if (replay.step >= 60) replayStop();
    replayRender();
  }, 700);
  replayRender();
}

/* ---------- LEADERBOARD ---------- */
function renderLeaderboard() {
  const { rows, matches } = runRoundRobinLeaderboard(LEADERBOARD_BOTS, LEAGUE_SEEDS);
  $('league-note').textContent =
    `Every pair duels in both seat orders on seeds ${LEAGUE_SEEDS.join(', ')} — ${matches.length} duels. ` +
    'League points: 3 per win, 1 per draw. Each duel plays its 30 orders twice with seats swapped.';
  $('league-table').innerHTML = `<table class="data"><thead><tr>
    <th>#</th><th>Bot</th><th>Played</th><th>W</th><th>D</th><th>L</th>
    <th>League pts</th><th>Avg score</th><th>Orders won</th></tr></thead><tbody>
    ${rows.map((r, i) => `<tr class="${i === 0 ? 'champion' : ''}">
      <td class="rank">${i === 0 ? '🏆' : i + 1}</td>
      <td class="bot-cell">${esc(botLabel(r.bot))}<small>${esc(r.bot.blurb)}</small></td>
      <td>${r.played}</td><td>${r.wins}</td><td>${r.draws}</td><td>${r.losses}</td>
      <td class="pts">${r.leaguePoints}</td><td>${r.averageScore.toFixed(1)}</td><td>${r.ordersWon}</td>
    </tr>`).join('')}
    </tbody></table>`;
  $('league-matches').innerHTML = `<div class="matches">${matches.map((m) =>
    `<span class="match-chip"><b>${esc(m.botX.name)}</b> ${m.totalX}–${m.totalY} <b>${esc(m.botY.name)}</b> · ${esc(m.seed)}</span>`).join('')}</div>`;
}

/* ---------- VERSION COMPARISON ---------- */
function renderCompare() {
  const botX = botById($('compare-x').value);
  const botY = botById($('compare-y').value);
  const opponents = [sprintBot, margeBot, zufallFixBot].filter((o) => o.id !== botX.id && o.id !== botY.id);
  const cmp = compareBotVersions(botX, botY, opponents, COMPARE_SEEDS);
  $('compare-note').textContent =
    `Both versions face ${opponents.map((o) => o.name).join(', ')} on seeds ${COMPARE_SEEDS.join(', ')} — identical tasks.`;
  const better = cmp.diff > 0 ? 'y' : cmp.diff < 0 ? 'x' : '';
  $('compare-summary').innerHTML = `<div class="compare-summary">
    <div class="version-card ${better === 'x' ? 'better' : ''}">
      <div class="vname">${esc(botLabel(botX))} <small style="color:var(--muted)">version X</small></div>
      <div class="vtotal">${cmp.totalX}</div>
      <div class="vsub">total points · won ${cmp.winsX} of ${cmp.duels} duels</div>
    </div>
    <div class="diff-badge"><div class="d">${cmp.diff >= 0 ? '+' : ''}${cmp.diff}</div>
      <div>points for ${esc(botLabel(botY))}<br>${cmp.changedOrders.length} orders changed</div></div>
    <div class="version-card ${better === 'y' ? 'better' : ''}">
      <div class="vname">${esc(botLabel(botY))} <small style="color:var(--muted)">version Y</small></div>
      <div class="vtotal">${cmp.totalY}</div>
      <div class="vsub">total points · won ${cmp.winsY} of ${cmp.duels} duels</div>
    </div>
  </div>`;
  $('compare-table').innerHTML = `<table class="data"><thead><tr>
    <th>Opponent</th><th>Seed</th><th>${esc(botLabel(botX))}</th><th>${esc(botLabel(botY))}</th><th>Diff</th></tr></thead><tbody>
    ${cmp.rows.map((r) => `<tr>
      <td class="bot-cell">${esc(r.opponent.name)}</td><td>${esc(r.seed)}</td>
      <td>${r.scoreX} <small style="color:var(--muted)">(vs ${r.againstX})</small></td>
      <td>${r.scoreY} <small style="color:var(--muted)">(vs ${r.againstY})</small></td>
      <td style="color:${r.diff >= 0 ? 'var(--green)' : 'var(--red)'};font-weight:800">${r.diff >= 0 ? '+' : ''}${r.diff}</td>
    </tr>`).join('')}
    </tbody></table>`;
  $('compare-changed').innerHTML = cmp.changedOrders.slice(0, 60).map((c) => {
    const delta = c.earnedY - c.earnedX;
    return `<div class="chg">vs <b>${esc(c.opponent)}</b> · ${esc(c.seed)} · half ${c.half} order ${c.index + 1}
      (${c.size}u, ceiling ${c.ceiling}): ${esc(botLabel(botX))} bid ${c.bidX ?? 'pass'} → ${c.outcomeX}, +${c.earnedX};
      ${esc(botLabel(botY))} bid ${c.bidY ?? 'pass'} → ${c.outcomeY}, +${c.earnedY}
      <span class="${delta >= 0 ? 'up' : 'down'}">(${delta >= 0 ? '+' : ''}${delta})</span></div>`;
  }).join('') || '<div class="chg">No order changed — the versions bid identically here.</div>';
  $('compare-dev-strip').innerHTML =
    `Developer: a bot is <code>defineBot({ id, name, bid(state) })</code> returning a bid or <code>null</code> — ` +
    `see the Developer tab for the full interface, a slider-built custom bot, and JSON export/import of any duel log ` +
    `(e.g. this comparison's logs hash to <code>${cmp.rows[0]?.hashX}</code> / <code>${cmp.rows[0]?.hashY}</code>).`;
}

/* ---------- DEVELOPER ---------- */
function renderDeveloper() {
  $('dev-snippet').textContent = BOT_INTERFACE_SNIPPET;
  $('dev-fields').innerHTML = BOT_STATE_FIELDS
    .map(([field, desc]) => `<tr><td>${esc(field)}</td><td>${esc(desc)}</td></tr>`).join('');
  $('dev-export').value = exportDuelLogJson(arena.log);
}
function wireDeveloper() {
  const sync = () => {
    $('custom-margin-out').textContent = `${$('custom-margin').value}%`;
    $('custom-minprofit-out').textContent = $('custom-minprofit').value;
    $('custom-reserve-out').textContent = $('custom-reserve').value;
  };
  ['custom-margin', 'custom-minprofit', 'custom-reserve'].forEach((id) =>
    $(id).addEventListener('input', sync));
  sync();
  $('custom-add').addEventListener('click', () => {
    const bot = makeParameterBot({
      id: 'custom',
      name: 'Custom',
      marginShare: Number($('custom-margin').value) / 100,
      minProfitPerUnit: Number($('custom-minprofit').value),
      reserve: Number($('custom-reserve').value),
    });
    refreshPickers();
    $('arena-bot-x').value = bot.id;
    $('arena-bot-y').value = taktikV2Bot.id;
    $('custom-status').textContent = `Registered: ${bot.blurb} Now duelling Taktik v2 in the Arena.`;
    showScreen('arena');
    arenaNew(0);
  });
  $('dev-export-btn').addEventListener('click', () => {
    $('dev-export').value = exportDuelLogJson(arena.log);
  });
  $('dev-download').addEventListener('click', () => {
    const blob = new Blob([exportDuelLogJson(arena.log)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `botarena-${arena.log.seed}-${arena.log.hash}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  });
  $('dev-import-btn').addEventListener('click', () => {
    try {
      const log = importDuelLogJson($('dev-import').value);
      $('dev-import-status').textContent = `Imported ✓ seed ${log.seed}, hash ${log.hash} verified.`;
      showScreen('replay');
      replayOpen(log, 0);
    } catch (err) {
      $('dev-import-status').textContent = `✗ ${err.message}`;
    }
  });
}

/* ---------- tabs + wiring ---------- */
function showScreen(name) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === `screen-${name}`));
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.screen === name));
  if (name !== 'arena') arenaStop();
  if (name !== 'replay') replayStop();
}

function init() {
  refreshPickers();
  document.querySelectorAll('.tab').forEach((t) =>
    t.addEventListener('click', () => showScreen(t.dataset.screen)));
  $('arena-new').addEventListener('click', () => arenaNew(0));
  $('arena-play').addEventListener('click', arenaPlayToggle);
  $('arena-fwd').addEventListener('click', () => { arenaStop(); arena.step = Math.min(60, arena.step + 1); arenaRender(); });
  $('arena-back').addEventListener('click', () => { arenaStop(); arena.step = Math.max(0, arena.step - 1); arenaRender(); });
  $('arena-swap').addEventListener('click', () => {
    const x = $('arena-bot-x').value;
    $('arena-bot-x').value = $('arena-bot-y').value;
    $('arena-bot-y').value = x;
    arenaNew(0);
  });
  ['arena-bot-x', 'arena-bot-y'].forEach((id) => $(id).addEventListener('change', () => arenaNew(0)));
  $('replay-open').addEventListener('click', () => replayFromSeed(0));
  $('replay-play').addEventListener('click', replayPlayToggle);
  $('replay-fwd').addEventListener('click', () => { replayStop(); replay.step = Math.min(60, replay.step + 1); replayRender(); });
  $('replay-back').addEventListener('click', () => { replayStop(); replay.step = Math.max(0, replay.step - 1); replayRender(); });
  $('replay-slider').addEventListener('input', (e) => { replayStop(); replay.step = Number(e.target.value); replayRender(); });
  $('compare-run').addEventListener('click', renderCompare);
  ['compare-x', 'compare-y'].forEach((id) => $(id).addEventListener('change', renderCompare));

  arenaNew(0);
  replayFromSeed(0);
  renderLeaderboard();
  renderCompare();
  renderDeveloper();
  wireDeveloper();

  // Screenshot states (also handy deep links): ?shot=arena|replay|leaderboard|compare|developer
  const shot = new URLSearchParams(location.search).get('shot');
  if (shot === 'arena') { showScreen('arena'); arena.step = 41; arenaRender(); }
  else if (shot === 'replay') { showScreen('replay'); replay.step = 47; replayRender(); }
  else if (shot === 'leaderboard') showScreen('leaderboard');
  else if (shot === 'compare') showScreen('compare');
  else if (shot === 'developer') showScreen('developer');
}

init();
