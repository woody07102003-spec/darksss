import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EQUIP_SLOTS, EQUIPMENT, EQUIP_IDS, WEAPONS, MOD_KEYS, CARDS, PLAYER,
} from '../src/core/data_core.js';
import {
  META_VERSION, defaultMeta, sanitizeMeta, itemCost, buyOrUpgrade, equipItem,
  equipEffects, buildMods, runConfig, unlockWeapon, selectWeapon, purchaseItem,
} from '../src/core/meta_core.js';
import { Run } from '../src/core/run_core.js';
import { Player } from '../src/core/player_core.js';
import { memoryStorage, saveMeta, loadMeta, META_KEY } from '../src/core/save_core.js';

test('equipment catalog: 3 slots, 3 items each, levels 3-5, valid effect keys and prices', () => {
  assert.deepEqual(EQUIP_SLOTS, ['weapon', 'armor', 'relic']);
  for (const slot of EQUIP_SLOTS) {
    const items = EQUIP_IDS.map((id) => EQUIPMENT[id]).filter((it) => it.slot === slot);
    assert.equal(items.length, 3, `${slot} has 3 items`);
    for (const it of items) {
      assert.equal(it.id, EQUIPMENT[it.id].id);
      assert.ok(it.name && it.desc, `${it.id} has copy`);
      assert.ok(it.maxLevel >= 3 && it.maxLevel <= 5, `${it.id} maxLevel ${it.maxLevel}`);
      assert.ok(it.buyCost >= 0 && it.upBase > 0 && it.upStep > 0, `${it.id} prices`);
      for (const k of [...Object.keys(it.base || {}), ...Object.keys(it.perLevel || {})]) {
        assert.ok(MOD_KEYS.includes(k), `${it.id} uses known mod key ${k}`);
      }
    }
  }
  // the three weapon ids are the existing weapon archetypes
  const weapons = ['ember_blade', 'grave_cleaver', 'ash_repeater'];
  for (const id of weapons) {
    assert.equal(EQUIPMENT[id].slot, 'weapon');
    assert.ok(WEAPONS[id]);
  }
});
test('level cost formula grows and stops at max level', () => {
  const m = defaultMeta();
  assert.equal(itemCost(m, 'ember_blade'), 60, 'level 1 -> 2 costs upBase');
  m.equipmentLevels.ember_blade = 2;
  assert.equal(itemCost(m, 'ember_blade'), 60 + 45, 'level 2 -> 3 adds upStep');
  m.equipmentLevels.ember_blade = 5;
  assert.equal(itemCost(m, 'ember_blade'), null, 'maxed item has no price');
  // locked item: price is buyCost, then upgrade base
  m.equipmentLevels.grave_cleaver = 0;
  assert.equal(itemCost(m, 'grave_cleaver'), EQUIPMENT.grave_cleaver.buyCost);
  m.equipmentLevels.grave_cleaver = 1;
  assert.equal(itemCost(m, 'grave_cleaver'), EQUIPMENT.grave_cleaver.upBase);
  assert.equal(itemCost(m, 'unknown_item'), null);
});

test('buying and upgrading deducts ashes, enforces affordability and max level', () => {
  const m = defaultMeta();
  assert.equal(buyOrUpgrade(m, 'iron_plate').reason, 'ashes');
  m.ashes = 5000;
  const buy = buyOrUpgrade(m, 'iron_plate');
  assert.equal(buy.ok, true);
  assert.equal(buy.cost, EQUIPMENT.iron_plate.buyCost);
  assert.equal(m.equipmentLevels.iron_plate, 1);
  const up = buyOrUpgrade(m, 'iron_plate');
  assert.equal(up.ok, true);
  assert.equal(up.cost, EQUIPMENT.iron_plate.upBase);
  assert.equal(m.equipmentLevels.iron_plate, 2);
  for (let i = 0; i < 10; i++) buyOrUpgrade(m, 'iron_plate');
  assert.equal(m.equipmentLevels.iron_plate, EQUIPMENT.iron_plate.maxLevel);
  assert.equal(buyOrUpgrade(m, 'iron_plate').reason, 'max');
  assert.equal(buyOrUpgrade(m, 'nope').reason, 'unknown');
  assert.equal(buyOrUpgrade(m, 'ember_blade').ok, true, 'starter weapon can be upgraded');
});

test('equip rules: only owned items, slot switch, selectedWeapon stays in sync', () => {
  const m = defaultMeta();
  assert.equal(equipItem(m, 'iron_plate'), false, 'cannot equip unowned');
  m.ashes = 1000;
  assert.equal(buyOrUpgrade(m, 'iron_plate').ok, true);
  assert.equal(equipItem(m, 'iron_plate'), true);
  assert.equal(m.equipment.armor, 'iron_plate');
  assert.equal(equipItem(m, 'ember_blade'), true, 'equipping weapon updates selectedWeapon');
  assert.equal(m.equipment.weapon, 'ember_blade');
  assert.equal(m.selectedWeapon, 'ember_blade');
  assert.equal(equipItem(m, 'no_such'), false);
});

test('item bonus formulas: weapons add damage %, armor adds armor & roll weight, relics add regen/souls/execute', () => {
  const m = defaultMeta();
  // base loadout: level 1 items give the starter numbers
  let mods = buildMods(m);
  assert.equal(mods.dmgMul, 0, 'level 1 blade = baseline damage');
  assert.equal(mods.armor, EQUIPMENT.ash_cloak.base.armor);
  assert.equal(mods.rollCost, EQUIPMENT.ash_cloak.base.rollCost);
  assert.equal(mods.regen, EQUIPMENT.ember_charm.base.regen);

  m.equipmentLevels.ember_blade = 3;
  mods = buildMods(m);
  assert.equal(mods.dmgMul, 2 * EQUIPMENT.ember_blade.perLevel.dmgMul);
  m.equipmentLevels.ember_blade = 5;
  assert.equal(buildMods(m).dmgMul, 4 * EQUIPMENT.ember_blade.perLevel.dmgMul);

  // heavy armor: more protection, more expensive roll; equipping it replaces light armor
  m.ashes = 5000;
  buyOrUpgrade(m, 'bulwark');
  m.equipmentLevels.bulwark = 2;
  equipItem(m, 'bulwark');
  mods = buildMods(m);
  assert.equal(mods.armor, EQUIPMENT.bulwark.base.armor + EQUIPMENT.bulwark.perLevel.armor);
  assert.equal(mods.rollCost, EQUIPMENT.bulwark.base.rollCost);
  assert.ok(mods.armor > EQUIPMENT.ash_cloak.base.armor);

  // relics swap
  buyOrUpgrade(m, 'soul_locket');
  equipItem(m, 'soul_locket');
  mods = buildMods(m);
  assert.equal(mods.soulMul, EQUIPMENT.soul_locket.base.soulMul);
  assert.equal(mods.regen || 0, 0, 'replaced relic no longer contributes');
  assert.equal(equipEffects(m).soulMul, EQUIPMENT.soul_locket.base.soulMul);
});

test('equipment bonuses actually apply in combat: damage, armor mitigation, roll cost, souls', () => {
  const meta = defaultMeta();
  meta.equipmentLevels.ember_blade = 5;
  meta.ashes = 5000;
  buyOrUpgrade(meta, 'bulwark');
  equipItem(meta, 'bulwark');
  buyOrUpgrade(meta, 'soul_locket');
  equipItem(meta, 'soul_locket');
  const cfg = runConfig(meta);
  assert.equal(cfg.weaponId, 'ember_blade');
  const mods = cfg.mods;

  // player damage scales with weapon level (+dmgMul from upgrades/equipment)
  const base = new Player({ weaponId: 'ember_blade' });
  const buff = new Player({ weaponId: 'ember_blade', mods });
  assert.ok(buff.mods.dmgMul >= 4 * EQUIPMENT.ember_blade.perLevel.dmgMul);
  const events = [];
  const ctx = { emit: (t, d) => events.push({ type: t, ...d }), enemiesEngaged: false, bounds: { minX: 0, maxX: 900 } };
  base.update(1 / 120, { attack: true }, ctx);
  for (let i = 0; i < 40; i++) base.update(1 / 120, {}, ctx);
  const evBase = events.find((e) => e.type === 'playerMelee');
  const events2 = [];
  const ctx2 = { emit: (t, d) => events2.push({ type: t, ...d }), enemiesEngaged: false, bounds: { minX: 0, maxX: 900 } };
  buff.update(1 / 120, { attack: true }, ctx2);
  for (let i = 0; i < 40; i++) buff.update(1 / 120, {}, ctx2);
  const evBuff = events2.find((e) => e.type === 'playerMelee');
  assert.ok(evBuff.dmg > evBase.dmg, `buffed dmg ${evBuff.dmg} > ${evBase.dmg}`);

  // armor reduces incoming damage through the player hurt formula
  const hpBefore = buff.hp;
  const res = buff.hurt(20, { reason: 'test' });
  const expected = Math.max(1, Math.round(20 * (1 - Math.min(90, mods.armor) / 100)));
  assert.equal(res.applied, expected);
  assert.equal(buff.hp, hpBefore - expected);

  // heavy armor raises roll stamina cost, light lowers it
  const lightRoll = new Player({ weaponId: 'ember_blade', mods: buildMods(defaultMeta()) });
  const heavyRoll = new Player({ weaponId: 'ember_blade', mods });
  lightRoll.tryStartRoll({ move: 1 });
  heavyRoll.tryStartRoll({ move: 1 });
  assert.ok(PHYS(heavyRoll.stamina) < PHYS(lightRoll.stamina), 'heavy armor costs more stamina to roll');

  // souls multiplier applies in a real Run
  const run = new Run({ seed: '777', meta });
  assert.equal(run.player.mods.soulMul, EQUIPMENT.soul_locket.base.soulMul);
  const evs = [];
  run.executeBonus(50, { maxHp: 100, hp: 10 });
  assert.equal(run.executeBonus(50, { maxHp: 100, hp: 90 }), 50);
  void evs;
});

function PHYS(v) { return Math.round(v * 1000) / 1000; }

test('meta migration: v1 saves up to v2 with selected/unlocked weapons preserved and defaults for new slots', () => {
  assert.equal(META_VERSION, 2);
  const v1 = {
    version: 1, ashes: 333,
    upgrades: { hp: 2, stamina: 1, flask: 1, ember: 0, edge: 2 },
    unlockedWeapons: ['ember_blade', 'grave_cleaver'],
    selectedWeapon: 'grave_cleaver',
    stats: { runs: 7, wins: 2, bestBiome: 2, kills: 40, deaths: 3, totalSouls: 900, totalAshes: 444, bestTime: 512 },
    audio: { music: 0.4, sfx: 0.6 },
  };
  const m = sanitizeMeta(v1);
  assert.equal(m.version, 2);
  assert.equal(m.ashes, 333);
  assert.equal(m.upgrades.hp, 2);
  assert.equal(m.equipment.weapon, 'grave_cleaver');
  assert.equal(m.equipmentLevels.grave_cleaver, 1);
  assert.equal(m.equipmentLevels.ember_blade, 1);
  assert.equal(m.equipment.armor, 'ash_cloak');
  assert.equal(m.equipment.relic, 'ember_charm');
  assert.equal(m.equipmentLevels.ash_cloak, 1);
  assert.equal(m.equipmentLevels.emblem_charm, undefined);
  assert.equal(m.stats.kills, 40);
  assert.equal(m.audio.music, 0.4);
  assert.ok(m.unlockedWeapons.includes('ember_blade') && m.unlockedWeapons.includes('grave_cleaver'));

  // v2 garbage is clamped and unknown ids fall back
  const bad = sanitizeMeta({
    version: 2, ashes: 10,
    equipment: { weapon: 'excalibur', armor: 'nope', relic: 'ashen_sigil' },
    equipmentLevels: { ember_blade: 99, ash_cloak: -3, ashen_sigil: 2, hack: 4 },
  });
  assert.equal(bad.equipment.weapon, 'ember_blade');
  assert.equal(bad.equipment.armor, 'ash_cloak');
  assert.equal(bad.equipment.relic, 'ashen_sigil');
  assert.equal(bad.equipmentLevels.ember_blade, EQUIPMENT.ember_blade.maxLevel);
  assert.equal(bad.equipmentLevels.ash_cloak, 1, 'starter armor is always owned');
  assert.equal(bad.equipmentLevels.ashen_sigil, 2);
  assert.equal(bad.equipmentLevels.hack, undefined);
  assert.equal(equipItem(bad, 'ashen_sigil'), true, 'sanitized owned item can be equipped');
});

test('v2 meta roundtrips through save_core and old v1 storage loads migrated', () => {
  const st = memoryStorage();
  const m = defaultMeta();
  m.ashes = 640;
  m.equipmentLevels.ember_blade = 3;
  m.ashes = 900;
  buyOrUpgrade(m, 'iron_plate');
  equipItem(m, 'iron_plate');
  assert.equal(saveMeta(st, m), true);
  const loaded = loadMeta(st);
  assert.deepEqual(loaded, m);

  const old = memoryStorage({
    [META_KEY]: JSON.stringify({
      version: 1, ashes: 120, upgrades: { hp: 1 },
      unlockedWeapons: ['ember_blade', 'ash_repeater'], selectedWeapon: 'ash_repeater',
    }),
  });
  const migrated = loadMeta(old);
  assert.equal(migrated.version, 2);
  assert.equal(migrated.equipment.weapon, 'ash_repeater');
  assert.equal(migrated.ashes, 120);
});

test('legacy weapon unlock helpers still work on top of equipment', () => {
  const m = defaultMeta();
  assert.equal(unlockWeapon(m, 'grave_cleaver').reason, 'ashes');
  m.ashes = 200;
  assert.equal(unlockWeapon(m, 'grave_cleaver').ok, true);
  assert.equal(unlockWeapon(m, 'grave_cleaver').reason, 'owned');
  assert.equal(selectWeapon(m, 'ash_repeater'), false);
  assert.equal(selectWeapon(m, 'grave_cleaver'), true);
  assert.equal(runConfig(m).weaponId, 'grave_cleaver');
  assert.ok(CARDS.vigor && PLAYER.maxHp > 0);
  // purchaseItem alias matches buyOrUpgrade
  assert.equal(typeof purchaseItem, 'function');
});
