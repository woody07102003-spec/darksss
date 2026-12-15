import test from 'node:test';
import assert from 'node:assert/strict';
import { Player } from '../src/core/player_core.js';
import { PLAYER, WEAPONS } from '../src/core/data_core.js';

function makeCtx(overrides = {}) {
  const events = [];
  return {
    events,
    ctx: {
      emit: (type, data) => events.push({ type, ...(data || {}) }),
      enemiesEngaged: false,
      bounds: { minX: 0, maxX: 5000 },
      ...overrides,
    },
  };
}

function step(player, input, seconds, ctx, dt = 1 / 120) {
  const n = Math.round(seconds / dt);
  for (let i = 0; i < n; i++) player.update(dt, { move: 0, attack: false, attackHeld: false, heavy: false, heavyHeld: false, roll: false, heal: false, ...input }, ctx);
}

test('player starts with base stats and idle state', () => {
  const p = new Player();
  assert.equal(p.maxHp, PLAYER.maxHp);
  assert.equal(p.hp, PLAYER.maxHp);
  assert.equal(p.stamina, PLAYER.maxStamina);
  assert.equal(p.flasks, PLAYER.flasks);
  assert.equal(p.state, 'idle');
  assert.equal(p.weaponId, 'ember_blade');
});

test('movement moves at base speed and sets facing', () => {
  const { ctx } = makeCtx();
  const p = new Player();
  p.x = 500;
  step(p, { move: 1 }, 1, ctx);
  assert.ok(Math.abs(p.x - (500 + PLAYER.speed)) < 2, `x=${p.x}`);
  assert.equal(p.facing, 1);
  assert.equal(p.state, 'move');
  step(p, { move: -1 }, 0.5, ctx);
  assert.equal(p.facing, -1);
  step(p, { move: 0 }, 0.1, ctx);
  assert.equal(p.state, 'idle');
});

test('light attack costs stamina, has windup/active/recovery and hits only during active', () => {
  const { ctx, events } = makeCtx();
  const p = new Player();
  p.x = 500;
  const spec = WEAPONS.ember_blade.light[0];
  p.update(1 / 120, { move: 0, attack: true }, ctx);
  assert.equal(p.state, 'attack');
  assert.equal(p.stamina, PLAYER.maxStamina - spec.cost);
  // mid-windup: no hitbox, no melee event
  step(p, {}, spec.windup * 0.5, ctx);
  assert.equal(p.getActiveHitbox(), null);
  assert.equal(events.filter((e) => e.type === 'playerMelee').length, 0);
  // active phase: hitbox present and exactly one melee event
  step(p, {}, spec.windup * 0.5 + spec.active * 0.5, ctx);
  assert.ok(p.getActiveHitbox(), 'hitbox in active phase');
  assert.equal(events.filter((e) => e.type === 'playerMelee').length, 1);
  const melee = events.find((e) => e.type === 'playerMelee');
  assert.equal(melee.dmg, spec.dmg);
  assert.ok(melee.box.x2 > p.x + 50);
  // recovery: no hitbox, still committed in attack state, stamina does not regen
  const stamAtRecovery = p.stamina;
  step(p, {}, spec.active * 0.5 + spec.recovery * 0.5, ctx);
  assert.equal(p.getActiveHitbox(), null);
  assert.equal(p.state, 'attack');
  assert.equal(p.stamina, stamAtRecovery);
  step(p, {}, spec.recovery * 0.5 + 0.02, ctx);
  assert.equal(p.state, 'idle');
  assert.equal(events.filter((e) => e.type === 'playerMelee').length, 1);
});

test('attack is committed: roll/heal/attack input during attack does not interrupt it', () => {
  const { ctx } = makeCtx();
  const p = new Player();
  p.x = 500;
  const spec = WEAPONS.ember_blade.light[0];
  const total = spec.windup + spec.active + spec.recovery;
  p.update(1 / 120, { attack: true }, ctx);
  step(p, {}, 0.02, ctx);
  // Spam every other input during windup and active
  p.update(1 / 120, { roll: true, move: -1 }, ctx);
  p.update(1 / 120, { heal: true }, ctx);
  p.update(1 / 120, { heavy: true, heavyHeld: true }, ctx);
  p.update(1 / 120, { attack: true }, ctx);
  assert.equal(p.state, 'attack');
  assert.equal(p.flasks, PLAYER.flasks, 'flask not consumed mid-attack');
  assert.ok(Math.abs(p.x - 500) < 30, 'no roll movement mid-attack');
  // remains in attack until full duration elapsed (already elapsed ~0.053s)
  step(p, {}, total - 0.12, ctx);
  assert.equal(p.state, 'attack');
});

test('light combo advances steps 1-2-3 and resets after the combo window', () => {
  const { ctx, events } = makeCtx();
  const p = new Player();
  p.x = 500;
  const w = WEAPONS.ember_blade;
  const steps = [];
  for (let i = 0; i < 3; i++) {
    const spec = w.light[i];
    p.update(1 / 120, { attack: true }, ctx);
    step(p, {}, spec.windup + spec.active + spec.recovery + 0.01, ctx);
    const m = events.filter((e) => e.type === 'playerMelee').pop();
    steps.push(m.step);
    assert.ok(p.stamina > 0, 'enough stamina for combo');
    // top up stamina between hits so cost doesn't block the test
    p.stamina = p.maxStamina;
  }
  assert.deepEqual(steps, [0, 1, 2]);
  assert.deepEqual(events.filter((e) => e.type === 'playerMelee').map((e) => e.dmg), [12, 12, 18]);
  // after the third hit the combo resets
  step(p, {}, 0.6, ctx);
  p.update(1 / 120, { attack: true }, ctx);
  const before = events.filter((e) => e.type === 'playerMelee').length;
  step(p, {}, 0.5, ctx);
  const after = events.filter((e) => e.type === 'playerMelee');
  assert.equal(after.length, before + 1);
  assert.equal(after[after.length - 1].step, 0);
  // combo window expiry resets to step 0
  p.stamina = p.maxStamina;
  step(p, {}, 0.7, ctx);
  p.update(1 / 120, { attack: true }, ctx);
  step(p, {}, 0.5, ctx);
  assert.equal(events.filter((e) => e.type === 'playerMelee').pop().step, 0);
});

test('stamina 0 blocks attacks and rolls; stamina is really consumed', () => {
  const { ctx, events } = makeCtx();
  const p = new Player();
  p.stamina = 0;
  p.update(1 / 120, { attack: true }, ctx);
  assert.equal(p.state, 'idle');
  p.update(1 / 120, { roll: true }, ctx);
  assert.equal(p.state, 'idle');
  p.update(1 / 120, { heavy: true, heavyHeld: true }, ctx);
  assert.equal(p.state, 'idle');
  assert.ok(events.some((e) => e.type === 'noStamina'));
  // 19 stamina is not enough for a 20-cost roll, 20 is
  p.stamina = 19;
  p.update(1 / 120, { roll: true }, ctx);
  assert.equal(p.state, 'idle');
  p.stamina = 20;
  p.update(1 / 120, { roll: true }, ctx);
  assert.equal(p.state, 'roll');
  assert.equal(p.stamina, 0);
});

test('roll: i-frames block damage, after the window damage lands; direction is fixed at start', () => {
  const { ctx } = makeCtx();
  const p = new Player();
  p.x = 500;
  p.update(1 / 120, { roll: true, move: -1 }, ctx);
  assert.equal(p.state, 'roll');
  assert.equal(p.facing, -1);
  const startX = p.x;
  step(p, {}, 0.02, ctx);
  assert.equal(p.isInvulnerable(), false, 'before i-frame window');
  step(p, {}, 0.03, ctx); // t ~ 0.05
  assert.equal(p.isInvulnerable(), true, 'inside i-frame window');
  const r1 = p.hurt(30, { fromX: 600 });
  assert.equal(r1.applied, 0);
  assert.equal(p.hp, p.maxHp);
  assert.equal(p.state, 'roll');
  step(p, { move: 1 }, 0.16, ctx); // t ~ 0.21, input reversed but roll keeps going left
  assert.equal(p.isInvulnerable(), true, 'still invulnerable at 0.21s');
  assert.ok(p.x < startX, 'roll moved in the locked direction');
  step(p, {}, 0.03, ctx); // t ~ 0.24
  assert.equal(p.isInvulnerable(), false, 'after 0.23s window');
  const r2 = p.hurt(30, { fromX: startX });
  assert.equal(r2.applied, 30);
  assert.equal(p.hp, p.maxHp - 30);
  assert.equal(p.state, 'hurt');
});

test('roll completes back to idle and covers roughly its distance', () => {
  const { ctx } = makeCtx();
  const p = new Player();
  p.x = 500;
  p.update(1 / 120, { roll: true, move: 1 }, ctx);
  step(p, {}, 0.4, ctx);
  assert.equal(p.state, 'roll');
  step(p, {}, 0.06, ctx);
  assert.equal(p.state, 'idle');
  const dist = p.x - 500;
  assert.ok(dist > 118 && dist < 142, `roll distance ${dist}`);
});

test('stamina regen is delayed after spending and faster out of combat', () => {
  const { ctx } = makeCtx();
  const p = new Player();
  p.update(1 / 120, { roll: true, move: 1 }, ctx); // spends 20
  assert.equal(p.stamina, 80);
  step(p, {}, 0.46, ctx);
  assert.ok(p.stamina < 81.5, `no regen during delay + roll: ${p.stamina}`);
  const combat = makeCtx({ enemiesEngaged: true });
  const p2 = new Player();
  p2.stamina = 40;
  p2.staminaDelayTimer = 0;
  step(p2, {}, 1, combat.ctx);
  assert.ok(Math.abs(p2.stamina - (40 + PLAYER.staminaRegen)) < 1, `combat regen ${p2.stamina}`);
  const ooc = makeCtx({ enemiesEngaged: false });
  const p3 = new Player();
  p3.stamina = 10;
  p3.staminaDelayTimer = 0;
  step(p3, {}, 1, ooc.ctx);
  assert.ok(Math.abs(p3.stamina - (10 + PLAYER.staminaRegenOutOfCombat)) < 1, `ooc regen ${p3.stamina}`);
  assert.ok(PLAYER.staminaRegenOutOfCombat > PLAYER.staminaRegen * 1.5, 'out-of-combat regen is meaningfully faster');
});

test('heavy attack charges while held and scales damage with charge', () => {
  const { ctx, events } = makeCtx();
  const p = new Player();
  p.x = 500;
  const h = WEAPONS.ember_blade.heavy;
  p.update(1 / 120, { heavy: true, heavyHeld: true }, ctx);
  assert.equal(p.state, 'heavyCharge');
  step(p, { heavyHeld: true }, 0.95, ctx);
  assert.ok(p.charge > 0.99, `charge=${p.charge}`);
  assert.equal(p.stamina, p.maxStamina, 'stamina not spent while charging');
  p.update(1 / 120, { heavyHeld: false }, ctx);
  assert.equal(p.state, 'heavy');
  assert.equal(p.stamina, p.maxStamina - h.cost);
  step(p, {}, h.windup + h.active + 0.02, ctx);
  const m = events.filter((e) => e.type === 'playerMelee').pop();
  assert.equal(m.kind, 'heavy');
  assert.ok(m.charged > 0.95);
  assert.equal(m.dmg, Math.round(h.dmg + h.chargeBonus), 'full charge damage');
  assert.ok(m.box.x2 >= 500 + h.reach, 'heavy uses extended reach');

  // quick tap: minimal charge, base damage
  const { ctx: ctx2, events: ev2 } = makeCtx();
  const p2 = new Player();
  p2.x = 300;
  p2.update(1 / 120, { heavy: true, heavyHeld: true }, ctx2);
  p2.update(1 / 120, { heavyHeld: false }, ctx2);
  step(p2, {}, h.windup + h.active + 0.02, ctx2);
  const m2 = ev2.filter((e) => e.type === 'playerMelee').pop();
  assert.equal(m2.dmg, h.dmg);
  assert.ok(m2.charged < 0.05);
});

test('flask heals after windup, consumes a charge, and can be interrupted by damage', () => {
  const { ctx } = makeCtx();
  const p = new Player();
  p.hp = 30;
  p.update(1 / 120, { heal: true }, ctx);
  assert.equal(p.state, 'heal');
  assert.equal(p.flasks, PLAYER.flasks - 1, 'charge consumed on start');
  step(p, {}, 0.3, ctx);
  assert.equal(p.hp, 30, 'no heal before heal moment');
  step(p, {}, 0.08, ctx);
  assert.equal(p.hp, 30 + PLAYER.flaskHeal);
  step(p, {}, 0.6, ctx);
  assert.equal(p.state, 'idle');

  // interrupted heal
  const { ctx: ctx2, events: ev2 } = makeCtx();
  const p2 = new Player();
  p2.hp = 30;
  p2.update(1 / 120, { heal: true }, ctx2);
  step(p2, {}, 0.2, ctx2);
  p2.hurt(10, { fromX: p2.x + 40 });
  assert.equal(p2.state, 'hurt');
  step(p2, {}, 0.8, ctx2);
  assert.equal(p2.hp, 20, 'interrupted heal never applies');
  assert.equal(p2.flasks, PLAYER.flasks - 1);

  // no flasks left
  const { ctx: ctx3, events: ev3 } = makeCtx();
  const p3 = new Player();
  p3.flasks = 0;
  p3.hp = 20;
  p3.update(1 / 120, { heal: true }, ctx3);
  assert.equal(p3.state, 'idle');
  assert.ok(ev3.some((e) => e.type === 'noFlask'));
});

test('hurt stuns briefly, blocks input during stun, and death is terminal', () => {
  const { ctx, events } = makeCtx();
  const p = new Player();
  p.x = 500;
  const r = p.hurt(30, { fromX: 560 });
  assert.equal(r.applied, 30);
  assert.equal(p.hp, 70);
  assert.equal(p.state, 'hurt');
  p.update(1 / 120, { attack: true, move: 1 }, ctx);
  assert.equal(p.state, 'hurt');
  step(p, {}, 0.3, ctx);
  assert.equal(p.state, 'idle');

  const kill = p.hurt(100, { fromX: 560 });
  assert.equal(kill.killed, true);
  assert.equal(p.dead, true);
  assert.equal(p.state, 'dead');
  assert.equal(p.hp, 0);
  assert.ok(events.some((e) => e.type === 'playerDied'));
  const xAtDeath = p.x;
  step(p, { move: 1, attack: true }, 1, ctx);
  assert.equal(p.x, xAtDeath);
  assert.equal(p.hurt(10, { fromX: 0 }).applied, 0);
});

test('cards modify stats and damage: vigor, sharp, iron_skin', () => {
  const { ctx, events } = makeCtx();
  const p = new Player();
  p.applyCard('vigor');
  assert.equal(p.maxHp, 120);
  assert.equal(p.hp, 120);
  p.applyCard('iron_skin');
  const r = p.hurt(20, { fromX: 0 });
  assert.equal(r.applied, Math.round(20 * (1 - 0.15)));
  step(p, {}, 0.4, ctx);
  p.applyCard('sharp');
  p.stamina = p.maxStamina;
  p.update(1 / 120, { attack: true }, ctx);
  step(p, {}, 0.4, ctx);
  const m = events.filter((e) => e.type === 'playerMelee').pop();
  assert.equal(m.dmg, Math.round(12 * 1.18));
});

test('jump: hop from idle lifts the hero, lands at y=0, no double jump, costs no stamina', () => {
  const { ctx, events } = makeCtx();
  const p = new Player();
  p.x = 500;
  p.update(1 / 120, { jump: true }, ctx);
  assert.equal(p.state, 'jump');
  assert.ok(events.some((e) => e.type === 'jump'));
  assert.equal(p.stamina, PLAYER.maxStamina, 'jump costs no stamina');
  let peak = 0;
  const dt = 1 / 120;
  const n = Math.round(PLAYER.jump.dur / dt) + 2;
  for (let i = 0; i < n; i++) {
    p.update(dt, { jump: i === 5 }, ctx); // second press mid-air must not restart the hop
    peak = Math.max(peak, p.y);
  }
  assert.ok(peak > PLAYER.jump.height * 0.9 && peak <= PLAYER.jump.height + 1e-6, `peak=${peak}`);
  assert.equal(p.state, 'idle');
  assert.equal(p.y, 0);
  assert.equal(events.filter((e) => e.type === 'jump').length, 1);
});

test('jump: air control moves the hero horizontally at airSpeedMul and sets facing', () => {
  const { ctx } = makeCtx();
  const p = new Player();
  p.x = 500;
  p.update(1 / 120, { jump: true }, ctx);
  const x0 = p.x;
  const dt = 1 / 120;
  const n = Math.round((PLAYER.jump.dur * 0.5) / dt);
  for (let i = 0; i < n; i++) p.update(dt, { move: -1 }, ctx);
  assert.equal(p.facing, -1);
  const dx = x0 - p.x;
  assert.ok(Math.abs(dx - PLAYER.speed * PLAYER.jump.airSpeedMul * (n * dt)) < 4, `dx=${dx}`);
});

test('jump: cannot start mid-attack; press at the end of recovery is buffered into a hop', () => {
  const { ctx } = makeCtx();
  const p = new Player();
  p.x = 500;
  p.update(1 / 120, { attack: true }, ctx);
  assert.equal(p.state, 'attack');
  p.update(1 / 120, { jump: true }, ctx);
  assert.equal(p.state, 'attack', 'jump must not cancel a committed attack');
  // ember_blade light[0]: 0.10 + 0.09 + 0.20 = 0.39 s — wait until the tail of recovery
  step(p, {}, 0.32, ctx);
  p.update(1 / 120, { jump: true }, ctx);
  assert.equal(p.state, 'attack');
  step(p, {}, 0.12, ctx);
  assert.equal(p.state, 'jump', 'buffered jump starts after the attack ends');
});
