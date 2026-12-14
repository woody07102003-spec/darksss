import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WEAPONS, WEAPON_IDS, WEAPON_UNLOCK_COST, CARDS, CARD_IDS, MOD_KEYS, PLAYER,
} from '../src/core/data_core.js';
import { Player } from '../src/core/player_core.js';

test('three weapon archetypes exist: fast, heavy and ranged', () => {
  const types = WEAPON_IDS.map((id) => WEAPONS[id].archetype).sort();
  assert.deepEqual(types, ['fast', 'heavy', 'ranged']);
  assert.equal(WEAPON_IDS[0], 'ember_blade');
  for (const id of WEAPON_IDS) {
    const w = WEAPONS[id];
    assert.ok(w.name && w.desc);
    assert.ok(['fast', 'heavy', 'ranged'].includes(w.archetype));
  }
});

test('every weapon has 2-3 light steps, a chargeable heavy and sane timings', () => {
  for (const id of WEAPON_IDS) {
    const w = WEAPONS[id];
    assert.ok(w.light.length >= 2 && w.light.length <= 3, `${id} light steps ${w.light.length}`);
    assert.ok(w.comboWindow > 0.2);
    for (const step of w.light) {
      for (const k of ['dmg', 'windup', 'active', 'recovery', 'cost', 'poise', 'kb']) {
        assert.ok(typeof step[k] === 'number' && step[k] > 0, `${id} light.${k}=${step[k]}`);
      }
      assert.ok(step.windup >= 0.08, 'windup readable enough to react');
    }
    const h = w.heavy;
    for (const k of ['dmg', 'chargeBonus', 'windup', 'active', 'recovery', 'cost', 'poise', 'kb']) {
      assert.ok(typeof h[k] === 'number' && h[k] > 0, `${id} heavy.${k}`);
    }
    assert.ok(h.dmg > w.light[0].dmg, 'heavy hits harder than a light opener');
    assert.ok(h.cost >= w.light[0].cost, 'heavy costs at least as much stamina');
    assert.ok(w.heavyReach >= w.reach);
  }
});

test('archetype trade-offs: cleaver is slower/longer/harder, repeater is projectile-based', () => {
  const fast = WEAPONS.ember_blade;
  const heavy = WEAPONS.grave_cleaver;
  const ranged = WEAPONS.ash_repeater;
  assert.ok(heavy.reach > fast.reach + 10, 'cleaver outranges the blade');
  assert.ok(heavy.heavyReach > fast.heavyReach);
  assert.ok(heavy.light[0].dmg > fast.light[0].dmg);
  assert.ok(heavy.light[0].windup > fast.light[0].windup, 'cleaver is slower');
  assert.ok(heavy.light[0].cost > fast.light[0].cost);
  assert.ok(heavy.heavy.cost > fast.heavy.cost);
  assert.equal(ranged.reach, 0);
  for (const step of ranged.light) assert.ok(step.projectile && step.projectile.speed > 0 && step.projectile.range > 0);
  assert.ok(ranged.heavy.projectile && ranged.heavy.projectile.pierce === true);
  for (const step of fast.light) assert.equal(step.projectile, undefined);
  for (const step of heavy.light) assert.equal(step.projectile, undefined);
  assert.equal(fast.heavy.projectile, undefined);
});

test('non-starter weapons have unlock costs in ashes', () => {
  assert.equal(WEAPON_UNLOCK_COST.ember_blade, undefined);
  for (const id of WEAPON_IDS.filter((x) => x !== 'ember_blade')) {
    assert.ok(WEAPON_UNLOCK_COST[id] > 0, `${id} cost`);
  }
});

test('player with cleaver hits harder and further; light combo lengths match data', async () => {
  const events = [];
  const ctx = { emit: (type, data) => events.push({ type, ...data }), enemiesEngaged: false, bounds: { minX: 0, maxX: 5000 } };
  const p = new Player({ weaponId: 'grave_cleaver' });
  p.x = 400;
  p.update(1 / 120, { attack: true }, ctx);
  for (let i = 0; i < 60; i++) p.update(1 / 120, {}, ctx);
  const m = events.find((e) => e.type === 'playerMelee');
  assert.equal(m.dmg, WEAPONS.grave_cleaver.light[0].dmg);
  assert.ok(Math.abs((m.box.x2 - m.box.x1) - WEAPONS.grave_cleaver.reach) < 0.01);
  assert.equal(m.weaponId, 'grave_cleaver');

  // three-step combo returns to step 0 for a 3-step weapon
  const p2 = new Player({ weaponId: 'ember_blade' });
  const steps = [];
  const ev2 = [];
  const ctx2 = { emit: (t, d) => ev2.push({ type: t, ...d }), enemiesEngaged: false, bounds: { minX: 0, maxX: 5000 } };
  for (let k = 0; k < 4; k++) {
    p2.stamina = p2.maxStamina;
    p2.update(1 / 120, { attack: true }, ctx2);
    for (let i = 0; i < 70; i++) p2.update(1 / 120, {}, ctx2);
    steps.push(ev2.filter((e) => e.type === 'playerMelee').pop().step);
    for (let i = 0; i < 5; i++) p2.update(1 / 120, {}, ctx2);
  }
  assert.deepEqual(steps, [0, 1, 2, 0]);
});

test('cards: 12+ unique cards, valid effect keys, and every card changes the player', () => {
  assert.ok(CARD_IDS.length >= 12, `cards=${CARD_IDS.length}`);
  const seenEffects = new Set();
  for (const id of CARD_IDS) {
    const c = CARDS[id];
    assert.equal(c.id, id);
    assert.ok(c.name && c.desc && c.weight > 0);
    assert.ok(Object.keys(c.effects).length >= 1);
    for (const k of Object.keys(c.effects)) {
      assert.ok(MOD_KEYS.includes(k), `card ${id} uses unknown effect ${k}`);
      seenEffects.add(k);
    }
    const p = new Player();
    p.hp = 50;
    assert.equal(p.applyCard(id), true);
    const changed = p.maxHp !== PLAYER.maxHp || p.maxStamina !== PLAYER.maxStamina || p.maxFlasks !== PLAYER.flasks
      || Object.keys(c.effects).some((k) => k !== 'maxHp' && k !== 'maxStamina' && k !== 'flasks' && (p.mods[k] || 0) !== 0);
    assert.ok(changed, `card ${id} had no effect`);
    assert.equal(p.applyCard('definitely-not-a-card'), false);
  }
  assert.ok(seenEffects.has('lightDmgMul') && seenEffects.has('armor') && seenEffects.has('maxHp'));
});
