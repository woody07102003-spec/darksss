
import test from 'node:test';
import assert from 'node:assert/strict';
import { Run } from '../src/core/run_core.js';
import { Bot } from '../src/core/bot_core.js';
import { defaultMeta, addRunRewards, buildMods } from '../src/core/meta_core.js';
import { autoSpend } from '../src/core/bot_core.js';

function play(seed, meta, maxSeconds = 1800) {
  const run = new Run({ seed: String(seed), meta });
  const bot = new Bot();
  const dt = 1 / 60;
  let steps = 0;
  let cardPicks = 0;
  while (steps * dt < maxSeconds) {
    if (run.phase === 'card') { run.chooseCard(bot.chooseCard(run)); cardPicks++; continue; }
    if (run.phase === 'runOver' || run.phase === 'victory') break;
    run.step(dt, bot.think(run, dt));
    steps++;
  }
  return { run, cardPicks };
}

test('bot fights, kills and clears at least the first arena without stalling (seed sweep)', () => {
  let cleared = 0;
  let progress = 0;
  for (let i = 0; i < 6; i++) {
    const { run } = play(String(2000 + i * 37), defaultMeta(), 1500);
    if (run.arenaIndex >= 1 || run.deaths > 0 || run.phase === 'runOver') progress++;
    if (run.kills >= 2 && run.damageDealt > 0) cleared++;
    assert.ok(run.time > 1, 'run advanced');
    assert.ok(run.phase === 'runOver' || run.phase === 'victory', `run ended (phase=${run.phase}, t=${run.time})`);
  }
  assert.ok(cleared >= 4, `bot kills enemies in most seeds: ${cleared}/6`);
  assert.equal(progress, 6);
});

test('bot simulation is deterministic: same seed twice gives identical metrics', () => {
  const a = play('4242', defaultMeta(), 600);
  const b = play('4242', defaultMeta(), 600);
  assert.equal(a.run.time, b.run.time);
  assert.equal(a.run.kills, b.run.kills);
  assert.equal(a.run.damageDealt, b.run.damageDealt);
  assert.equal(a.run.damageTaken, b.run.damageTaken);
  assert.equal(a.run.earnedAshes, b.run.earnedAshes);
  assert.equal(a.run.arenaIndex, b.run.arenaIndex);
  assert.equal(a.run.phase, b.run.phase);
  assert.deepEqual(a.run.cardsTaken, b.run.cardsTaken);
  assert.equal(a.cardPicks, b.cardPicks);
});

test('bot takes cards after arena clears and its choices are real card ids', () => {
  const { run, cardPicks } = play('1001', defaultMeta(), 1200);
  assert.ok(cardPicks >= 1, 'at least one card picked');
  assert.equal(cardPicks, run.cardsTaken.length);
  for (const c of run.cardsTaken) assert.ok(c, 'card id recorded');
  assert.ok(run.kills > 0);
  assert.ok(run.damageTaken > 0, 'bot is not invulnerable');
});

test('meta upgrades measurably help the bot (more starting resources)', () => {
  const base = play('31337', defaultMeta(), 300);
  const meta = defaultMeta();
  meta.upgrades = { hp: 5, stamina: 5, flask: 2, ember: 1, edge: 3 };
  meta.ashes = 0;
  const buff = play('31337', meta, 300);
  const mods = buildMods(meta);
  assert.equal(mods.maxHp, 75);
  assert.ok(buff.run.player.maxHp > base.run.player.maxHp);
  assert.ok(buff.run.embersLeft + buff.run.deaths >= 3, 'extra ember granted');
});

test('campaign: ashes are banked and can be spent between runs', () => {
  const meta = defaultMeta();
  const { run } = play('555', meta, 600);
  const before = meta.ashes;
  const r = addRunRewards(meta, {
    ashes: run.earnedAshes, victory: run.victory, biomeReached: run.biomeIndex,
    kills: run.kills, deaths: run.deaths, souls: run.soulsCollected, time: run.time,
  });
  assert.equal(r.ashes, run.earnedAshes);
  assert.ok(meta.ashes === before + run.earnedAshes);
  assert.equal(meta.stats.runs, 1);
  if (run.earnedAshes > 0) assert.ok(meta.stats.totalAshes === run.earnedAshes);
});

test('campaign autoSpend buys and equips forge gear with banked ashes', () => {
  const meta = defaultMeta();
  meta.ashes = 600;
  const before = buildMods(meta);
  const bought = autoSpend(meta);
  assert.ok(bought.some((b) => b.startsWith('equip:iron_plate')), `bought iron_plate: ${bought.join(' ')}`);
  assert.equal(meta.equipmentLevels.iron_plate >= 1, true);
  assert.equal(meta.equipment.armor, 'iron_plate', 'best owned armour is equipped');
  const after = buildMods(meta);
  assert.ok(after.armor > before.armor, 'equipped armour raises mitigation');
  assert.ok(meta.ashes < 600, 'ashes were spent');
});
