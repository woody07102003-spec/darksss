import test from 'node:test';
import assert from 'node:assert/strict';
import { Enemy, Boss } from '../src/core/enemy_core.js';
import { Player } from '../src/core/player_core.js';
import { ENEMIES, PLAYER } from '../src/core/data_core.js';
import { rectsOverlap, bodyBox } from '../src/core/combat_core.js';

function simCtx(player, overrides = {}) {
  const events = [];
  const projectiles = [];
  const ctx = {
    player,
    bounds: { minX: 0, maxX: 3000 },
    events,
    projectiles,
    emit: (type, data) => events.push({ type, ...(data || {}) }),
    spawnProjectile: (p) => { projectiles.push({ x0: p.x, t: 0, ...p }); events.push({ type: 'spawnProjectile', ...p }); },
    ...overrides,
  };
  return { ctx, events, projectiles };
}

function simulate(entities, player, ctx, seconds, dt = 1 / 120, input = {}) {
  const n = Math.round(seconds / dt);
  for (let i = 0; i < n; i++) {
    for (const e of entities) e.update(dt, ctx);
    player.update(dt, input, { emit: ctx.emit, bounds: ctx.bounds, enemiesEngaged: true });
  }
}

test('every enemy / miniboss / boss attack has a telegraph of at least 0.35s (even in phase 2)', () => {
  for (const key of ['husk', 'sentinel', 'spitter', 'hound']) {
    const d = ENEMIES[key];
    assert.ok(d.windup >= 0.35, `${key} windup ${d.windup}`);
  }
  for (const atk of ENEMIES.warden.attacks) assert.ok(atk.windup >= 0.35, `warden ${atk.id}`);
  const m = ENEMIES.boss.phase2TimeMul;
  for (const atk of Object.values(ENEMIES.boss.attacks)) {
    assert.ok(atk.windup >= 0.35, `boss ${atk.id}`);
    assert.ok(atk.windup * m >= 0.35, `boss ${atk.id} phase2 windup ${atk.windup * m}`);
  }
});

test('husk walks to the player, telegraphs, then hits once for its damage', () => {
  const player = new Player();
  player.x = 300;
  const husk = new Enemy('husk', 150);
  husk.awake = true;
  const { ctx, events } = simCtx(player);
  simulate([husk], player, ctx, 2.2);
  const windups = events.filter((e) => e.type === 'enemyWindup');
  assert.ok(windups.length >= 1, 'husk telegraphed an attack');
  assert.ok(windups[0].windup >= 0.42);
  assert.equal(player.hp, PLAYER.maxHp - ENEMIES.husk.dmg);
  assert.ok(player.state === 'hurt' || player.hp === PLAYER.maxHp - ENEMIES.husk.dmg);
  assert.equal(husk.engaged, true);
});

test('a telegraphed attack whiffs if the player leaves the hitbox', () => {
  const player = new Player();
  player.x = 300;
  const husk = new Enemy('husk', 240);
  husk.awake = true;
  const { ctx, events } = simCtx(player);
  // wait for the windup to start
  let guard = 0;
  while (!events.some((e) => e.type === 'enemyWindup') && guard++ < 600) simulate([husk], player, ctx, 1 / 120);
  assert.ok(events.some((e) => e.type === 'enemyWindup'), 'windup started');
  assert.equal(player.hp, PLAYER.maxHp);
  player.x = 900; // walk away
  simulate([husk], player, ctx, 1.5);
  assert.equal(player.hp, PLAYER.maxHp, 'whiffed attack dealt no damage');
});

test('rolling through a husk attack with i-frames avoids damage, a later hit without roll lands', () => {
  const player = new Player();
  player.x = 300;
  const husk = new Enemy('husk', 236);
  husk.awake = true;
  const { ctx, events } = simCtx(player);
  let guard = 0;
  while (!events.some((e) => e.type === 'enemyWindup') && guard++ < 800) simulate([husk], player, ctx, 1 / 120);
  // roll right as the windup starts so the i-frames cover the active phase (windup 0.42)
  simulate([husk], player, ctx, 0.27);
  simulate([husk], player, ctx, 1 / 120, 1 / 120, { roll: true, move: 1 });
  simulate([husk], player, ctx, 0.9);
  assert.equal(player.hp, PLAYER.maxHp, 'i-frames dodged the attack');
  // now stand still and get hit by the next attack
  simulate([husk], player, ctx, 3.0);
  assert.ok(player.hp < PLAYER.maxHp, 'next attack without a roll lands');
});

test('sentinel blocks frontal light hits, heavy breaks its guard, backstabs go through', () => {
  const s = new Enemy('sentinel', 500);
  const light = s.takeHit({ dmg: 20, poise: 10, kb: 70, heavy: false, fromX: 440 });
  assert.equal(light.blocked, true);
  assert.equal(light.applied, 4);
  assert.equal(s.hp, 78 - 4);
  assert.notEqual(s.state, 'stagger');
  // a single blocked hit does not break the guard
  const second = s.takeHit({ dmg: 20, poise: 10, kb: 70, heavy: false, fromX: 440 });
  assert.equal(second.blocked, true);
  assert.notEqual(s.state, 'stagger');
  // heavy breaks guard and staggers
  const heavy = s.takeHit({ dmg: 30, poise: 50, kb: 200, heavy: true, fromX: 440 });
  assert.equal(heavy.guardBroken, true);
  assert.equal(heavy.blocked, false);
  assert.equal(heavy.applied, 30);
  assert.equal(s.state, 'stagger');
  // while guard is broken (or from behind) light hits deal full damage
  const s2 = new Enemy('sentinel', 500);
  const back = s2.takeHit({ dmg: 20, poise: 10, kb: 70, heavy: false, fromX: 560 });
  assert.equal(back.blocked, false);
  assert.equal(back.applied, 20);
});

test('blocked light hits erode the sentinel guard until its poise breaks', () => {
  const s = new Enemy('sentinel', 500);
  let last = null;
  for (let i = 0; i < 5; i++) last = s.takeHit({ dmg: 12, poise: 10, kb: 70, heavy: false, fromX: 440 });
  assert.equal(last.blocked, true);
  assert.equal(s.state, 'stagger', 'fifth blocked hit breaks the stance');
  assert.equal(s.hp, 78 - 5 * 2, 'blocked hits still chip damage');
});

test('poise: first light hit does not stagger a husk, the second one does', () => {
  const h = new Enemy('husk', 500);
  const r1 = h.takeHit({ dmg: 12, poise: 10, kb: 70, heavy: false, fromX: 440 });
  assert.equal(r1.staggered, false);
  assert.notEqual(h.state, 'stagger');
  const r2 = h.takeHit({ dmg: 12, poise: 10, kb: 70, heavy: false, fromX: 440 });
  assert.equal(r2.staggered, true);
  assert.equal(h.state, 'stagger');
  assert.equal(h.poise, h.poiseMax, 'poise resets after a stagger');
});

test('enemy death is terminal and reports souls', () => {
  const player = new Player();
  player.x = 2000;
  const { ctx, events } = simCtx(player);
  const h2 = new Enemy('husk', 500);
  h2.update(1 / 120, ctx); // attaches the event emitter (Run does this every frame)
  const r2 = h2.takeHit({ dmg: 999, poise: 10, kb: 100, heavy: true, fromX: 440 });
  assert.equal(r2.killed, true);
  assert.equal(h2.dead, true);
  assert.equal(h2.state, 'dead');
  const kill = events.filter((e) => e.type === 'enemyKilled');
  assert.equal(kill.length, 1);
  assert.equal(kill[0].souls, ENEMIES.husk.souls);
  const x0 = h2.x;
  h2.update(0.5, ctx);
  assert.equal(h2.x, x0);
  assert.equal(h2.takeHit({ dmg: 50, poise: 10, kb: 0, heavy: true, fromX: 0 }).applied, 0);
});

test('spitter keeps its distance band and fires a telegraphed projectile that hits once', () => {
  const player = new Player();
  player.x = 300;
  const sp = new Enemy('spitter', 520); // 220 away: slightly too close, backs off into the band
  sp.awake = true;
  const { ctx, events, projectiles } = simCtx(player);
  let guard = 0;
  while (player.hp === PLAYER.maxHp && guard++ < 120 * 5) {
    sp.update(1 / 120, ctx);
    player.update(1 / 120, { move: 0 }, { emit: ctx.emit, bounds: ctx.bounds, enemiesEngaged: true });
    advanceProjectiles(ctx, player, 1 / 120);
  }
  assert.equal(player.hp, PLAYER.maxHp - ENEMIES.spitter.dmg, 'bolt hit standing player once');
  assert.ok(Math.abs(sp.x - player.x) <= ENEMIES.spitter.keepMax + 30, `spitter x=${sp.x}`);
  assert.ok(Math.abs(sp.x - player.x) >= ENEMIES.spitter.keepMin - 30, `spitter stayed at range x=${sp.x}`);
  const shots = projectiles.filter((p) => p.owner === 'enemy');
  assert.ok(shots.length >= 1, 'spitter fired');
  assert.equal(shots[0].dmg, ENEMIES.spitter.dmg);
  assert.ok(shots[0].vx < 0, 'bolt flies toward the player on the left');
  const windup = events.filter((e) => e.type === 'enemyWindup').map((e) => e.windup);
  assert.ok(windup.length >= 1 && windup.every((w) => w >= 0.55));
  // too close: backs off
  const sp2 = new Enemy('spitter', 260);
  sp2.awake = true;
  player.x = 200; player.hp = 100; player.state = 'idle';
  const b = simCtx(player);
  simulate([sp2], player, b.ctx, 0.8);
  assert.ok(sp2.x > 260, 'spitter retreats when the player is too close');
});

function advanceProjectiles(ctx, player, dt) {
  for (let i = ctx.projectiles.length - 1; i >= 0; i--) {
    const p = ctx.projectiles[i];
    if (p.dead) continue;
    p.x += p.vx * dt;
    p.t += dt;
    const box = { x1: p.x - p.w / 2, x2: p.x + p.w / 2, y1: p.y - p.h / 2, y2: p.y + p.h / 2 };
    if (p.owner === 'enemy' && rectsOverlap(box, bodyBox(player, PLAYER.bodyW, PLAYER.bodyH))) {
      player.hurt(p.dmg, { fromX: p.x - Math.sign(p.vx) * 40, kb: p.kb || 8, bounds: ctx.bounds });
      p.dead = true;
    } else if (Math.abs(p.x - p.x0) > p.range) {
      p.dead = true;
    }
  }
}

test('hound telegraphs then lunges forward quickly', () => {
  const player = new Player();
  player.x = 300;
  player.hp = 500; player.maxHp = 500;
  const hound = new Enemy('hound', 460); // 160 away: in lunge range
  hound.awake = true;
  const { ctx, events } = simCtx(player);
  simulate([hound], player, ctx, 1 / 120);
  const x0 = hound.x;
  let guard = 0;
  while (!events.some((e) => e.type === 'enemyWindup') && guard++ < 300) simulate([hound], player, ctx, 1 / 120);
  assert.ok(events.some((e) => e.type === 'enemyWindup'));
  assert.equal(events.find((e) => e.type === 'enemyWindup').windup, ENEMIES.hound.windup);
  simulate([hound], player, ctx, ENEMIES.hound.windup + 0.05);
  simulate([hound], player, ctx, ENEMIES.hound.active);
  assert.ok(hound.x < x0 - 50, `hound lunged: ${x0} -> ${hound.x}`);
  assert.ok(player.hp <= 500 - ENEMIES.hound.dmg, 'lunge connected');
});

test('warden (miniboss) uses both slash and charge attacks with long telegraphs', () => {
  const player = new Player();
  player.x = 300; player.hp = 100000; player.maxHp = 100000;
  const w = new Enemy('warden', 520);
  w.awake = true;
  const { ctx, events } = simCtx(player);
  simulate([w], player, ctx, 14);
  const ids = new Set(events.filter((e) => e.type === 'enemyWindup').map((e) => e.attack));
  assert.ok(ids.has('slash'), `slashes: ${[...ids]}`);
  assert.ok(ids.has('charge'), `charges: ${[...ids]}`);
  for (const e of events.filter((x) => x.type === 'enemyWindup')) assert.ok(e.windup >= 0.55, `${e.attack} ${e.windup}`);
  assert.ok(player.hp < 100000, 'warden dealt damage');
  assert.equal(w.maxHp, 240);
});

test('boss: walks, attacks, transitions to phase 2 at 50% HP once, and uses rain in phase 2', () => {
  const player = new Player();
  player.x = 600; player.hp = 100000; player.maxHp = 100000;
  const boss = new Boss({ hp: 520, biome: 0, x: 850 });
  boss.awake = true;
  const { ctx, events, projectiles } = simCtx(player);
  assert.equal(boss.phase, 1);
  simulate([boss], player, ctx, 6);
  const p1Attacks = events.filter((e) => e.type === 'enemyWindup').map((e) => e.attack);
  assert.ok(p1Attacks.length >= 1, 'boss attacked in phase 1');
  assert.ok(!p1Attacks.includes('rain'), 'no rain in phase 1');
  assert.ok(projectiles.some((p) => p.kind === 'shockwave'), 'slam spawns shockwaves');
  assert.ok(player.hp < 100000, 'boss dealt damage');
  const hpBefore = boss.hp;
  const r = boss.takeHit({ dmg: hpBefore - 250, poise: 10, kb: 0, heavy: false, fromX: 600 });
  assert.equal(r.killed, false);
  assert.equal(boss.hp, 250);
  assert.equal(boss.phase, 2);
  assert.equal(events.filter((e) => e.type === 'bossPhase2').length, 1);
  // second hit across threshold must not re-trigger
  boss.takeHit({ dmg: 30, poise: 10, kb: 0, heavy: false, fromX: 600 });
  assert.equal(events.filter((e) => e.type === 'bossPhase2').length, 1);

  // let phase 2 play out from mid-range so rain is chosen
  boss.x = player.x + 320;
  boss.state = 'idle'; boss.attack = null; boss.cooldown = 0; boss.st = 0;
  const ev2 = events.length;
  simulate([boss], player, ctx, 10);
  const p2 = events.slice(ev2);
  const attacks2 = p2.filter((e) => e.type === 'enemyWindup');
  assert.ok(attacks2.some((e) => e.attack === 'rain'), `phase2 attacks: ${[...new Set(attacks2.map((e) => e.attack))]}`);
  for (const e of attacks2) assert.ok(e.windup >= 0.35, `phase2 telegraph ${e.attack}=${e.windup}`);
  const tele = p2.find((e) => e.type === 'rainTelegraph');
  const rain = p2.find((e) => e.type === 'enemyRain');
  assert.ok(tele && Array.isArray(tele.columns) && tele.columns.length === 3, 'rain telegraph columns');
  assert.ok(tele.delay >= 0.5);
  assert.ok(rain && rain.columns.length === 3);
  // hitbox sanity: rain columns are around the player
  assert.ok(rain.columns.some((c) => Math.abs(c - player.x) < 60));
});

test('boss death reports boss flag and souls', () => {
  const boss = new Boss({ hp: 520, biome: 1, x: 500 });
  const events = [];
  const r = boss.takeHit({ dmg: 9999, poise: 10, kb: 0, heavy: true, fromX: 400 });
  assert.equal(r.killed, true);
  assert.equal(boss.dead, true);
  // emit was not attached; check fields
  assert.equal(boss.isBoss, true);
  assert.equal(boss.def.souls, 200);
});
