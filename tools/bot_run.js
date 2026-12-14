// Headless balance simulation: node tools/bot_run.js [--runs 20] [--seed 1001] [--campaign] [--json]
// Runs the bot through whole runs without rendering and prints metrics.
import { Run } from '../src/core/run_core.js';
import { Bot, autoSpend } from '../src/core/bot_core.js';
import { defaultMeta, addRunRewards, selectWeapon } from '../src/core/meta_core.js';

const args = process.argv.slice(2);
function arg(name, fallback) {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
}
const RUNS = Number(arg('runs', 10));
const SEED_BASE = Number(arg('seed', 1001));
const CAMPAIGN = args.includes('--campaign');
const JSON_OUT = args.includes('--json');
const MAX_TIME = 20 * 60;

function playRun(seed, meta, { verbose = false } = {}) {
  const run = new Run({ seed: String(seed), meta });
  const bot = new Bot();
  const dt = 1 / 60;
  const stats = {
    seed: String(seed), time: 0, victory: false, over: false, deaths: 0, kills: 0,
    damageDealt: 0, damageTaken: 0, souls: 0, soulsCollected: 0, biomesCleared: 0,
    arenasCleared: 0, cards: [], bossPhasesSeen: 0, embersLeft: 0, weapon: run.player.weaponId,
  };
  let steps = 0;
  while (steps * dt < MAX_TIME) {
    if (run.phase === 'card') {
      const pick = bot.chooseCard(run);
      run.chooseCard(pick);
      stats.cards.push(run.lastChosenCard);
      continue;
    }
    if (run.phase === 'runOver' || run.phase === 'victory') break;
    const input = bot.think(run, dt);
    const events = run.step(dt, input);
    for (const ev of events) {
      if (ev.type === 'arenaCleared') stats.arenasCleared += 1;
      if (ev.type === 'bossPhase2') stats.bossPhasesSeen += 1;
    }
    steps += 1;
  }
  stats.time = Math.round(run.time * 10) / 10;
  stats.victory = run.victory;
  stats.over = run.phase === 'runOver' || run.phase === 'victory';
  stats.deaths = run.deaths;
  stats.kills = run.kills;
  stats.damageDealt = Math.round(run.damageDealt);
  stats.damageTaken = Math.round(run.damageTaken);
  stats.souls = run.souls;
  stats.soulsCollected = run.soulsCollected;
  stats.biomesCleared = run.biomesCleared;
  stats.embersLeft = run.embersLeft;
  stats.ashes = run.earnedAshes;
  stats.damageBy = run.damageBy;
  stats.biomeReached = run.biomeIndex;
  stats.arenaReached = run.arenaIndex;
  stats.ended = run.phase;
  stats.hpLeft = Math.round(run.player.hp);
  stats.cards = stats.cards;
  void verbose;
  return { run, stats };
}

function summarize(list) {
  const n = list.length;
  const wins = list.filter((s) => s.victory).length;
  const times = list.map((s) => s.time).sort((a, b) => a - b);
  const avg = (arr) => arr.reduce((a, b) => a + b, 0) / Math.max(1, arr.length);
  const median = times[Math.floor(times.length / 2)] || 0;
  const biomeHist = [0, 0, 0];
  for (const s of list) biomeHist[Math.min(2, s.biomeReached)] += 1;
  const cardCounts = {};
  for (const s of list) for (const c of s.cards) cardCounts[c] = (cardCounts[c] || 0) + 1;
  return {
    runs: n,
    wins,
    winRate: Number((wins / Math.max(1, n)).toFixed(3)),
    avgTime: Math.round(avg(times)),
    medianTime: Math.round(median),
    avgDamageDealt: Math.round(avg(list.map((s) => s.damageDealt))),
    avgDamageTaken: Math.round(avg(list.map((s) => s.damageTaken))),
    avgDeaths: Number(avg(list.map((s) => s.deaths)).toFixed(2)),
    avgKills: Number(avg(list.map((s) => s.kills)).toFixed(1)),
    avgArenas: Number(avg(list.map((s) => s.arenasCleared)).toFixed(1)),
    avgSouls: Math.round(avg(list.map((s) => s.soulsCollected))),
    avgAshes: Math.round(avg(list.map((s) => s.ashes || 0))),
    biomeReachedHistogram: biomeHist,
    bossPhase2Seen: list.reduce((a, s) => a + s.bossPhasesSeen, 0),
    cardPicks: Object.fromEntries(Object.entries(cardCounts).sort((a, b) => b[1] - a[1])),
  };
}

const results = [];
let meta = defaultMeta();
if (CAMPAIGN) {
  for (let i = 0; i < RUNS; i++) {
    const seed = SEED_BASE + i * 101;
    if (meta.unlockedWeapons.length < 2 && meta.ashes >= 150 && i >= 2) {
      selectWeapon(meta, 'ember_blade');
    }
    const { run, stats } = playRun(seed, meta);
    addRunRewards(meta, {
      ashes: run.earnedAshes, victory: run.victory, biomeReached: run.biomeIndex,
      kills: run.kills, deaths: run.deaths, souls: run.soulsCollected, time: run.time,
    });
    const bought = autoSpend(meta, { weaponGoal: i >= 3 && !meta.unlockedWeapons.includes('ash_repeater') ? 'ash_repeater' : null });
    stats.ashesBefore = meta.ashes - run.earnedAshes;
    stats.bought = bought;
    stats.metaAshesAfter = meta.ashes;
    results.push(stats);
  }
} else {
  for (let i = 0; i < RUNS; i++) {
    const seed = SEED_BASE + i * 101;
    const { stats } = playRun(seed, meta);
    results.push(stats);
  }
}

const summary = summarize(results);
if (JSON_OUT) {
  console.log(JSON.stringify({ summary, results, meta: CAMPAIGN ? meta : undefined }, null, 2));
} else {
  console.log(`DARKSSS bot sim — runs=${RUNS} seedBase=${SEED_BASE}${CAMPAIGN ? ' campaign' : ''}`);
  console.log('seed       time   res    biome arena kills deaths  dmgDealt dmgTaken souls  cards');
  for (const s of results) {
    const res = s.victory ? 'WIN ' : (s.ended === 'runOver' ? 'DEAD' : 'STUCK');
    console.log(
      `${String(s.seed).padEnd(10)} ${String(s.time).padStart(5)}s ${res}  b${s.biomeReached}    a${String(s.arenaReached).padStart(2)}    ` +
      `${String(s.kills).padStart(3)}  ${String(s.deaths).padStart(3)}    ${String(s.damageDealt).padStart(5)}    ${String(s.damageTaken).padStart(5)}  ${String(s.soulsCollected).padStart(5)}  ` +
      `${s.cards.join(',')}${s.bought && s.bought.length ? '  bought=' + s.bought.join(' ') : ''}`,
    );
  }
  console.log('\nSummary:');
  console.log(`  win rate:          ${summary.wins}/${summary.runs} (${(summary.winRate * 100).toFixed(0)}%)`);
  console.log(`  time avg/median:   ${summary.avgTime}s / ${summary.medianTime}s`);
  console.log(`  damage dealt/taken: ${summary.avgDamageDealt} / ${summary.avgDamageTaken} per run`);
  console.log(`  kills / deaths:    ${summary.avgKills} / ${summary.avgDeaths} per run`);
  console.log(`  arenas cleared:    ${summary.avgArenas} per run`);
  console.log(`  souls / ashes:     ${summary.avgSouls} / ${summary.avgAshes} per run`);
  console.log(`  biome reached [0,1,2]: ${summary.biomeReachedHistogram.join(', ')}`);
  console.log(`  boss phase-2 seen: ${summary.bossPhase2Seen}`);
  console.log(`  card picks:        ${JSON.stringify(summary.cardPicks)}`);
  const bySrc = {};
  for (const s of results) for (const [k, v] of Object.entries(s.damageBy || {})) bySrc[k] = (bySrc[k] || 0) + v;
  const totalSrc = Object.values(bySrc).reduce((a, b) => a + b, 0) || 1;
  console.log(`  damage taken by source: ${Object.entries(bySrc).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}=${Math.round(v / results.length)}(${Math.round(v / totalSrc * 100)}%)`).join(' ')}`);
  if (CAMPAIGN) {
    console.log(`  meta after campaign: ashes=${meta.ashes} upgrades=${JSON.stringify(meta.upgrades)} weapons=${meta.unlockedWeapons.join(',')} wins=${meta.stats.wins} runs=${meta.stats.runs}`);
    console.log(`  equipment: ${JSON.stringify(meta.equipment)} levels=${JSON.stringify(meta.equipmentLevels)}`);
  }
}
