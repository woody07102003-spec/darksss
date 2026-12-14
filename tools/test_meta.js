import test from 'node:test';
import assert from 'node:assert/strict';
import {
  defaultMeta, sanitizeMeta, buildMods, upgradeCost, buyUpgrade, unlockWeapon, selectWeapon,
  runConfig, addRunRewards, UPGRADES,
} from '../src/core/meta_core.js';
import {
  META_KEY, RUN_KEY, serializeRun, validateRunSnapshot, restoreRun, loadMeta, saveMeta,
  loadRunSnapshot, saveRunSnapshot, clearRunSnapshot, memoryStorage,
} from '../src/core/save_core.js';
import { Run } from '../src/core/run_core.js';
import { PLAYER, BIOMES } from '../src/core/data_core.js';

test('default meta has the expected shape', () => {
  const m = defaultMeta();
  assert.equal(m.version, 2);
  assert.equal(m.ashes, 0);
  assert.deepEqual(m.upgrades, { hp: 0, stamina: 0, flask: 0, ember: 0, edge: 0 });
  assert.deepEqual(m.unlockedWeapons, ['ember_blade']);
  assert.equal(m.selectedWeapon, 'ember_blade');
  assert.deepEqual(m.equipment, { weapon: 'ember_blade', armor: 'ash_cloak', relic: 'ember_charm' });
  assert.equal(m.equipmentLevels.ember_blade, 1);
  assert.equal(m.equipmentLevels.iron_plate, 0);
  assert.equal(m.stats.runs, 0);
  assert.ok(m.audio.music >= 0 && m.audio.music <= 1);
});

test('sanitizeMeta survives garbage and clamps out-of-range values', () => {
  const a = sanitizeMeta(null);
  assert.deepEqual(a, defaultMeta());
  const b = sanitizeMeta('not an object');
  assert.deepEqual(b, defaultMeta());
  const c = sanitizeMeta({
    ashes: -50, upgrades: { hp: 99, stamina: -3, flask: 'x' }, unlockedWeapons: ['ember_blade', 'grave_cleaver', 'hacked'],
    selectedWeapon: 'ash_repeater', stats: { runs: 4, wins: 1, bestBiome: 77, kills: -1 }, audio: { music: 5, sfx: -1 },
  });
  assert.equal(c.ashes, 0);
  assert.equal(c.upgrades.hp, 5);
  assert.equal(c.upgrades.stamina, 0);
  assert.equal(c.upgrades.flask, 0);
  assert.deepEqual(c.unlockedWeapons, ['ember_blade', 'grave_cleaver']);
  assert.equal(c.selectedWeapon, 'ember_blade', 'locked weapon falls back to starter');
  assert.equal(c.stats.bestBiome, BIOMES.length - 1);
  assert.equal(c.stats.kills, 0);
  assert.equal(c.audio.music, 1);
  assert.equal(c.audio.sfx, 0);
});

test('buildMods aggregates purchased upgrade levels and runConfig reflects them', () => {
  const m = defaultMeta();
  m.upgrades.hp = 2;
  m.upgrades.stamina = 1;
  m.upgrades.flask = 1;
  m.upgrades.ember = 1;
  m.upgrades.edge = 3;
  const mods = buildMods(m);
  assert.equal(mods.maxHp, 30);
  assert.equal(mods.maxStamina, 12);
  assert.equal(mods.flasks, 1);
  assert.equal(mods.embers, 1);
  assert.equal(mods.dmgMul, 24);
  const cfg = runConfig(m);
  assert.equal(cfg.weaponId, 'ember_blade');
  assert.equal(cfg.embers, PLAYER.embers + 1);
  assert.equal(cfg.mods.maxHp, 30);
});

test('buyUpgrade: costs grow, ashes are deducted, max level and insufficient ashes are rejected', () => {
  const m = defaultMeta();
  assert.equal(upgradeCost(m, 'hp'), 80);
  assert.equal(buyUpgrade(m, 'hp').reason, 'ashes');
  m.ashes = 2000;
  const r1 = buyUpgrade(m, 'hp');
  assert.equal(r1.ok, true);
  assert.equal(r1.cost, 80);
  assert.equal(m.upgrades.hp, 1);
  assert.equal(m.ashes, 1920);
  assert.equal(upgradeCost(m, 'hp'), 120);
  for (let i = 0; i < 4; i++) assert.equal(buyUpgrade(m, 'hp').ok, true);
  assert.equal(m.upgrades.hp, 5);
  assert.equal(upgradeCost(m, 'hp'), null);
  assert.equal(buyUpgrade(m, 'hp').reason, 'max');
  assert.equal(buyUpgrade(m, 'nope').reason, 'unknown');
  assert.equal(UPGRADES.every((u) => typeof u.cost(0) === 'number' && u.cost(0) > 0), true);
});

test('weapon unlock and selection rules', () => {
  const m = defaultMeta();
  assert.equal(unlockWeapon(m, 'ash_repeater').reason, 'ashes');
  m.ashes = 200;
  assert.equal(unlockWeapon(m, 'ash_repeater').ok, true);
  assert.equal(m.ashes, 20);
  assert.equal(unlockWeapon(m, 'ash_repeater').reason, 'owned');
  assert.equal(unlockWeapon(m, 'nope').reason, 'unknown');
  assert.equal(selectWeapon(m, 'grave_cleaver'), false, 'cannot select locked weapon');
  assert.equal(selectWeapon(m, 'ash_repeater'), true);
  assert.equal(m.selectedWeapon, 'ash_repeater');
  assert.equal(runConfig(m).weaponId, 'ash_repeater');
});

test('addRunRewards banks ashes and updates lifetime stats', () => {
  const m = defaultMeta();
  const r = addRunRewards(m, { ashes: 130, victory: false, biomeReached: 1, kills: 12, deaths: 2, souls: 370, time: 300 });
  assert.equal(r.ashes, 130);
  assert.equal(m.ashes, 130);
  assert.equal(m.stats.runs, 1);
  assert.equal(m.stats.wins, 0);
  assert.equal(m.stats.bestBiome, 1);
  assert.equal(m.stats.kills, 12);
  assert.equal(m.stats.deaths, 2);
  assert.equal(m.stats.totalAshes, 130);
  assert.equal(m.stats.bestTime, 300);
  addRunRewards(m, { ashes: 400, victory: true, biomeReached: 2, kills: 30, deaths: 0, souls: 900, time: 500 });
  assert.equal(m.stats.runs, 2);
  assert.equal(m.stats.wins, 1);
  assert.equal(m.stats.bestBiome, 2);
  assert.equal(m.stats.bestTime, 300, 'keeps the fastest run');
  assert.equal(m.ashes, 530);
});

test('meta save/load roundtrip; corrupted storage falls back to defaults', () => {
  const st = memoryStorage();
  const m = defaultMeta();
  m.ashes = 321;
  m.upgrades.hp = 3;
  m.equipmentLevels.grave_cleaver = 2;
  m.unlockedWeapons.push('grave_cleaver');
  m.equipment.weapon = 'grave_cleaver';
  m.selectedWeapon = 'grave_cleaver';
  m.audio = { music: 0.2, sfx: 0.4 };
  assert.equal(saveMeta(st, m), true);
  const loaded = loadMeta(st);
  assert.deepEqual(loaded, m);
  st.setItem(META_KEY, '{broken json');
  assert.deepEqual(loadMeta(st), defaultMeta());
  assert.deepEqual(loadMeta(memoryStorage()), defaultMeta());
});

test('run snapshot roundtrip: continue from the checkpoint with cards, souls and stain', () => {
  const meta = defaultMeta();
  const run = new Run({ seed: '777', meta });
  const step = (r, sec, input = {}) => { for (let i = 0; i < Math.round(sec * 60); i++) r.step(1 / 60, input); };
  step(run, 0.7); // rest -> checkpoint 0:0
  run.player.x = run.arena.triggerX + 2;
  step(run, 0.05);
  for (const e of run.enemies) e.takeHit({ dmg: 99999, poise: 9999, kb: 0, heavy: true, fromX: run.player.x });
  step(run, 0.1);
  run.chooseCard(0);
  run.player.x = run.arena.width - 2;
  step(run, 0.05); // arena 1
  step(run, 0.7); // rest at arena 1 bonfire
  assert.equal(run.arenaIndex, 1);
  run.player.hp = 55;
  run.player.flasks = 1;
  run.souls = 25;
  const snap = serializeRun(run);
  assert.equal(validateRunSnapshot(snap), true);
  const st = memoryStorage();
  assert.equal(saveRunSnapshot(st, snap), true);
  const loadedSnap = loadRunSnapshot(st);
  assert.deepEqual(loadedSnap, snap);
  const restored = restoreRun(loadedSnap, meta, Run);
  assert.ok(restored);
  assert.equal(restored.seed, '777');
  assert.equal(restored.arenaIndex, 1);
  assert.equal(restored.biomeIndex, 0);
  assert.equal(restored.player.hp, 55);
  assert.equal(restored.player.flasks, 1);
  assert.equal(restored.souls, 25);
  assert.deepEqual(restored.player.cards, run.player.cards);
  assert.deepEqual(restored.cardsTaken, run.cardsTaken);
  assert.equal(JSON.stringify(restored.biome.arenas[1]), JSON.stringify(run.biome.arenas[1]), 'same seeded arena');
  assert.equal(restored.player.x, restored.arena.spawnX);
  // clearing the save removes "Continue"
  clearRunSnapshot(st);
  assert.equal(loadRunSnapshot(st), null);
});

test('invalid run snapshots are rejected (version, range, cards, weapons, dead state)', () => {
  assert.equal(validateRunSnapshot(null), false);
  assert.equal(validateRunSnapshot({}), false);
  const good = {
    version: 1, seed: '777', biome: 0, arena: 0, hp: 50, stamina: 80, flasks: 1, weaponId: 'ember_blade',
    cardsTaken: [], cardKeys: [], souls: 0, soulsCollected: 0, embersLeft: 2, stain: null, time: 1,
    kills: 0, deaths: 0, damageDealt: 0, damageTaken: 0, biomesCleared: 0,
  };
  assert.equal(validateRunSnapshot(good), true);
  assert.equal(validateRunSnapshot({ ...good, version: 99 }), false);
  assert.equal(validateRunSnapshot({ ...good, biome: 5 }), false);
  assert.equal(validateRunSnapshot({ ...good, hp: 0 }), false);
  assert.equal(validateRunSnapshot({ ...good, weaponId: 'excalibur' }), false);
  assert.equal(validateRunSnapshot({ ...good, cardsTaken: ['fake_card'] }), false);
  assert.equal(validateRunSnapshot({ ...good, stain: { arena: 0, biome: 0, x: 100, amount: 20 } }), true);
  assert.equal(validateRunSnapshot({ ...good, stain: { arena: 'x' } }), false);
  assert.equal(restoreRun({ ...good, version: 2 }, defaultMeta(), Run), null);

  // corrupted storage is ignored
  const st = memoryStorage({ [RUN_KEY]: '<<<not json' });
  assert.equal(loadRunSnapshot(st), null);
  // a dead player cannot be saved as a continue-able run
  const run = new Run({ seed: '777', meta: defaultMeta() });
  run.player.hp = 0;
  assert.equal(validateRunSnapshot(run.snapshot()), false);
  assert.equal(saveRunSnapshot(memoryStorage(), run.snapshot()), false);
});

test('storage failures do not throw (private mode / quota)', () => {
  const broken = {
    getItem: () => { throw new Error('denied'); },
    setItem: () => { throw new Error('quota'); },
    removeItem: () => { throw new Error('denied'); },
  };
  assert.deepEqual(loadMeta(broken), defaultMeta());
  assert.equal(saveMeta(broken, defaultMeta()), false);
  assert.equal(loadRunSnapshot(broken), null);
  assert.equal(saveRunSnapshot(broken, { version: 1, seed: '1', biome: 0, arena: 0, hp: 1, embersLeft: 1 }), false);
  assert.equal(clearRunSnapshot(broken), false);
});
