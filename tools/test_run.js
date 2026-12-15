import test from 'node:test';
import assert from 'node:assert/strict';
import { Run, hazardState, DEATH_RESPAWN_DELAY } from '../src/core/run_core.js';
import { defaultMeta } from '../src/core/meta_core.js';
import { BIOMES, PLAYER, WEAPONS } from '../src/core/data_core.js';
import { generateBiome } from '../src/core/gen_core.js';
import { Enemy } from '../src/core/enemy_core.js';

function mkRun(opts = {}) {
  return new Run({ seed: '777', meta: defaultMeta(), ...opts });
}

function step(run, seconds, input = {}, dt = 1 / 60) {
  const events = [];
  const n = Math.max(1, Math.round(seconds / dt));
  for (let i = 0; i < n; i++) events.push(...run.step(dt, input));
  return events;
}

function trigger(run) {
  run.player.x = run.arena.triggerX + 2;
  return step(run, 0.05);
}

function clearCurrentArena(run) {
  const evs = [];
  if (run.phase === 'explore') evs.push(...trigger(run));
  for (const e of [...run.enemies]) {
    if (e.alive) e.takeHit({ dmg: 99999, poise: 9999, kb: 0, heavy: true, fromX: run.player.x });
  }
  evs.push(...step(run, 0.1));
  if (run.phase === 'card') {
    run.chooseCard(0);
    evs.push(...step(run, 0.05));
  }
  return evs;
}

function walkToNext(run) {
  run.player.x = run.arena.width - 2;
  return step(run, 0.05);
}

function findSeedWithSpikes() {
  for (let s = 1; s < 300; s++) {
    const b = generateBiome(String(s), 0);
    const a = b.arenas[0];
    const sp = a.hazards.find((h) => h.type === 'spikes');
    if (sp && a.spawns.every((en) => en.x > sp.x + sp.w + 150)) return { seed: String(s), spike: sp };
  }
  throw new Error('no seed with spikes found');
}

test('run starts at biome 0 arena 0 bonfire with fresh player', () => {
  const run = mkRun();
  assert.equal(run.biomeIndex, 0);
  assert.equal(run.arenaIndex, 0);
  assert.equal(run.arena.kind, 'combat');
  assert.equal(run.phase, 'explore');
  assert.equal(run.player.x, run.arena.spawnX);
  assert.equal(run.player.hp, PLAYER.maxHp);
  assert.equal(run.player.flasks, PLAYER.flasks);
  assert.equal(run.embersLeft, 2);
  assert.equal(run.souls, 0);
  assert.equal(run.enemies.length, 0);
});

test('crossing the arena trigger spawns awake enemies and starts combat', () => {
  const run = mkRun();
  const evs = trigger(run);
  assert.equal(run.phase, 'combat');
  assert.ok(evs.some((e) => e.type === 'combatStart'));
  assert.equal(run.enemies.length, run.arena.spawns.length);
  assert.ok(run.enemies.every((e) => e.awake && e.alive));
  // gate is locked during combat: player cannot walk past width-88
  run.player.x = run.arena.width - 50;
  step(run, 0.05, { move: 1 });
  assert.ok(run.player.x <= run.arena.width - 86, `player clamped at gate: ${run.player.x}`);
});

test('melee kill grants souls, arena clear offers 3 cards, choice applies, gate opens', () => {
  const run = mkRun();
  step(run, 0.7); // rest on the bonfire, checkpoint saved
  trigger(run);
  assert.equal(run.phase, 'combat');
  const target = new Enemy('husk', run.arena.triggerX + 300);
  target.awake = true;
  run.enemies = [target]; // clean duel against a husk
  run.player.x = target.x - 55;
  run.player.facing = 1;
  let killed = false;
  const events = [];
  for (let i = 0; i < 60 * 10 && !killed; i++) {
    events.push(...run.step(1 / 60, i % 4 === 0 ? { attack: true } : {}));
    killed = events.some((e) => e.type === 'enemyKilled');
  }
  assert.ok(killed, 'enemy died from light attacks');
  assert.ok(events.some((e) => e.type === 'hitEnemy'));
  assert.ok(run.damageDealt > 0);
  assert.ok(run.souls > 0, 'souls gained');
  assert.ok(events.some((e) => e.type === 'soulsGained'));
  step(run, 0.1);
  assert.equal(run.phase, 'card');
  assert.ok(events.some((e) => e.type === 'arenaCleared'));
  assert.ok(events.some((e) => e.type === 'cardOffer'));
  assert.equal(run.cardOffer.cards.length, 3);
  assert.equal(new Set(run.cardOffer.cards).size, 3);
  // frozen while choosing
  assert.equal(step(run, 0.2).length, 0);
  // override with known cards to assert the effect
  run.cardOffer.cards = ['vigor', 'sharp', 'iron_skin'];
  const hpBefore = run.player.hp;
  assert.equal(run.chooseCard(0), true);
  assert.equal(run.phase, 'cleared');
  assert.equal(run.player.maxHp, PLAYER.maxHp + 20);
  assert.ok(run.player.hp >= Math.min(run.player.maxHp, hpBefore + 20));
  assert.deepEqual(run.player.cards, ['vigor']);
  // gate is open: walk to the right edge -> next arena
  const evs = walkToNext(run);
  assert.ok(evs.some((e) => e.type === 'arenaEntered'));
  assert.equal(run.arenaIndex, 1);
  assert.equal(run.phase, 'explore');
  assert.equal(run.player.x, run.arena.spawnX);
});

test('bonfire: standing on it rests (full flasks/hp, checkpoint); resting a cleared arena respawns enemies', () => {
  const run = mkRun();
  const evs = step(run, 0.7);
  const rest = evs.find((e) => e.type === 'bonfireRest');
  assert.ok(rest, 'rested on the bonfire');
  assert.deepEqual(run.checkpoint, { biome: 0, arena: 0 });
  // spend resources, walk away from the bonfire, come back and rest
  run.player.hp = 35;
  run.player.flasks = 0;
  step(run, 0.8, { move: 1 }); // walk right ~130px (stays before the trigger)
  assert.equal(run.phase, 'explore');
  step(run, 0.8, { move: -1 }); // walk back (0.8s * 165 px/s = 132 px)
  assert.ok(Math.abs(run.player.x - run.arena.spawnX) < 10, `back at bonfire: ${run.player.x}`);
  step(run, 0.7);
  assert.equal(run.player.hp, run.player.maxHp);
  assert.equal(run.player.flasks, run.player.maxFlasks);
  // no resting while enemies are alive
  trigger(run);
  run.player.hp = 20; run.player.flasks = 0;
  run.player.x = run.arena.spawnX; // teleport onto the bonfire mid-combat
  step(run, 1.2);
  assert.equal(run.player.flasks, 0, 'cannot rest during combat');

  // clear the arena, then rest: enemies are alive again, phase back to explore
  const run2 = mkRun();
  step(run2, 0.7);
  clearCurrentArena(run2);
  assert.equal(run2.phase, 'cleared');
  assert.equal(run2.enemies.every((e) => !e.alive), true);
  run2.player.x = run2.arena.spawnX;
  const evs2 = step(run2, 0.7);
  const rest2 = evs2.find((e) => e.type === 'bonfireRest');
  assert.ok(rest2 && rest2.respawned === true, 'cleared arena respawned its roster');
  assert.equal(run2.phase, 'explore');
  assert.equal(run2.enemies.length, 0);
  trigger(run2);
  assert.equal(run2.phase, 'combat');
  assert.equal(run2.enemies.length, run2.arena.spawns.length);
});

test('death drops carried souls at the death spot; respawn at bonfire; stain is reclaimed once', () => {
  const run = mkRun();
  step(run, 0.7);
  trigger(run);
  run.souls = 50;
  run.player.x = 700;
  run.player.hurt(999);
  const evs = step(run, 0.1);
  assert.equal(run.phase, 'dying');
  assert.equal(run.embersLeft, 1);
  const drop = evs.find((e) => e.type === 'soulsDropped');
  assert.ok(drop, 'souls dropped');
  assert.equal(drop.amount, 50);
  assert.equal(drop.x, 700);
  assert.deepEqual(run.stain, { biome: 0, arena: 0, x: 700, amount: 50 });
  assert.equal(run.souls, 0);
  assert.ok(evs.some((e) => e.type === 'playerDeath'));
  // respawn
  const ev2 = step(run, DEATH_RESPAWN_DELAY + 0.2);
  assert.ok(ev2.some((e) => e.type === 'respawn'));
  assert.equal(run.phase, 'explore');
  assert.equal(run.player.x, run.arena.spawnX);
  assert.equal(run.player.hp, run.player.maxHp);
  assert.equal(run.player.flasks, run.player.maxFlasks);
  assert.equal(run.stain.amount, 50, 'stain persists across respawn');
  // walk back and reclaim
  run.player.x = 700;
  const ev3 = step(run, 0.05);
  const rec = ev3.find((e) => e.type === 'soulsReclaimed');
  assert.ok(rec, 'stain reclaimed');
  assert.equal(rec.amount, 50);
  assert.equal(run.souls, 50);
  assert.equal(run.stain, null);
  step(run, 0.2);
  assert.equal(run.souls, 50, 'cannot reclaim twice');
});

test('dying again before reclaiming loses the old stain and overwrites it', () => {
  const run = mkRun();
  step(run, 0.7);
  trigger(run);
  run.souls = 50;
  run.player.x = 700;
  run.player.hurt(999);
  step(run, 0.1);
  step(run, DEATH_RESPAWN_DELAY + 0.2);
  assert.equal(run.embersLeft, 1);
  step(run, 0.8); // let the respawn invulnerability expire
  // second death with 10 souls, stain from the first death still on the ground
  trigger(run);
  run.souls = 10;
  run.player.x = 520;
  run.player.hurt(999);
  const evs = step(run, 0.1);
  const lost = evs.find((e) => e.type === 'soulsLost');
  assert.ok(lost, 'old stain lost event');
  assert.equal(lost.amount, 50);
  assert.deepEqual(run.stain, { biome: 0, arena: 0, x: 520, amount: 10 });
  assert.equal(run.embersLeft, 0);
  assert.equal(evs.find((e) => e.type === 'playerDeath').willRespawn, false);
});

test('run ends when embers are exhausted, banks ashes, and freezes', () => {
  const run = mkRun();
  step(run, 0.7);
  trigger(run);
  run.souls = 50;
  run.player.hurt(999);
  step(run, DEATH_RESPAWN_DELAY + 0.2);
  step(run, 0.8);
  trigger(run);
  run.soulsCollected = 200;
  run.souls = 10;
  run.player.hurt(999);
  step(run, 0.1);
  const evs = step(run, DEATH_RESPAWN_DELAY + 0.3);
  const ended = evs.find((e) => e.type === 'runEnded');
  assert.ok(ended, 'runEnded emitted');
  assert.equal(ended.victory, false);
  assert.equal(run.phase, 'runOver');
  assert.equal(run.victory, false);
  assert.equal(run.earnedAshes, Math.round(200 * 0.35));
  assert.equal(ended.ashes, run.earnedAshes);
  const after = step(run, 1);
  assert.equal(after.length, 0, 'run over is frozen');
  assert.equal(run.earnedAshes, Math.round(200 * 0.35));
});

test('biome flow: miniboss and boss arenas, boss triggers phase 2, clearing a biome moves to the next', () => {
  const run = mkRun();
  step(run, 0.7);
  const biome0 = run.biome;
  for (let i = 0; i < biome0.arenaCount; i++) {
    const evs = clearCurrentArena(run);
    assert.ok(run.phase === 'cleared', `arena ${i} cleared phase=${run.phase}`);
    assert.ok(run.cardsTaken.length >= 1);
    walkToNext(run);
  }
  // miniboss arena
  assert.equal(run.arena.kind, 'miniboss');
  assert.equal(run.arenaIndex, biome0.arenaCount);
  trigger(run);
  assert.ok(run.boss && run.boss.isMini, 'miniboss tracked for the health bar');
  assert.ok(run.enemies.some((e) => e.type === 'warden'));
  assert.ok(run.enemies.some((e) => e.type !== 'warden' && !e.isMini), 'miniboss has an add');
  clearCurrentArena(run);
  assert.equal(run.phase, 'cleared', 'miniboss arena clears without a card offer');
  walkToNext(run);
  // boss arena
  assert.equal(run.arena.kind, 'boss');
  const evs = trigger(run);
  assert.ok(evs.some((e) => e.type === 'combatStart' && e.boss));
  const boss = run.boss;
  assert.ok(boss && boss.isBoss);
  assert.equal(boss.phase, 1);
  assert.equal(boss.maxHp, BIOMES[0].bossHp);
  // cross the phase 2 threshold with a real hit
  boss.takeHit({ dmg: boss.hp - boss.maxHp * 0.4, poise: 10, kb: 0, heavy: false, fromX: run.player.x });
  assert.equal(boss.phase, 2);
  // finish it
  boss.takeHit({ dmg: 99999, poise: 10, kb: 0, heavy: true, fromX: run.player.x });
  const evs2 = step(run, 0.1);
  assert.ok(evs2.some((e) => e.type === 'biomeCleared'));
  assert.equal(run.phase, 'cleared');
  assert.equal(run.biomesCleared, 1);
  const evs3 = walkToNext(run);
  assert.ok(evs3.some((e) => e.type === 'biomeEntered' && e.biome === 1));
  assert.equal(run.biomeIndex, 1);
  assert.equal(run.arenaIndex, 0);
  assert.equal(run.biome.name, BIOMES[1].name);
  assert.equal(run.phase, 'explore');
  assert.deepEqual(run.checkpoint, { biome: 1, arena: 0 });
});

test('full run: three biomes, victory after the final boss, win bonus in ashes', () => {
  const run = mkRun();
  step(run, 0.7);
  let ended = null;
  let arenasCleared = 0;
  let guard = 0;
  while (run.phase !== 'victory' && guard++ < 40) {
    if (run.phase === 'explore') {
      trigger(run);
      if (run.phase === 'card') { run.chooseCard(0); }
    }
    if (run.phase === 'combat') {
      for (const e of [...run.enemies]) if (e.alive) e.takeHit({ dmg: 99999, poise: 9999, kb: 0, heavy: true, fromX: run.player.x });
      const evs = step(run, 0.1);
      arenasCleared++;
      if (run.phase === 'card') run.chooseCard(0);
      const e = evs.find((x) => x.type === 'runEnded');
      if (e) ended = e;
    }
    if (run.phase === 'cleared') {
      const evs = walkToNext(run);
      const e = evs.find((x) => x.type === 'runEnded');
      if (e) ended = e;
    }
  }
  assert.equal(run.phase, 'victory');
  assert.equal(run.victory, true);
  assert.equal(run.biomeIndex, 2);
  assert.equal(run.biomesCleared, 3);
  assert.ok(ended, 'runEnded emitted');
  assert.equal(ended.victory, true);
  assert.equal(ended.win, 150);
  assert.equal(run.earnedAshes, Math.round(run.soulsCollected * 0.35) + 3 * 50 + 150);
  assert.equal(arenasCleared, (BIOMES[0].arenaCount + 2) + (BIOMES[1].arenaCount + 2) + (BIOMES[2].arenaCount + 2));
  assert.equal(step(run, 1).length, 0, 'victory freezes the run');
});

test('a jump clears the spikes; landing back on them hurts', () => {
  const { seed, spike } = findSeedWithSpikes();
  const run = mkRun({ seed });
  step(run, 0.7);
  const p = run.player;
  // mid-hop above the spikes: hero is at jump height, hazard check must not hit
  p.x = spike.x + spike.w / 2;
  p.state = 'jump';
  p.st = PLAYER.jump.dur * 0.5;
  p.y = PLAYER.jump.height;
  const evAir = step(run, 0.12);
  assert.ok(!evAir.some((e) => e.type === 'hazardHit' && e.kind === 'spikes'), 'spikes must not hit while airborne');
  assert.equal(run.player.hp, PLAYER.maxHp);
  // land and stand on the spikes: the next frames hurt again
  const evLand = step(run, 0.8);
  assert.ok(evLand.some((e) => e.type === 'hazardHit' && e.kind === 'spikes'));
  assert.ok(run.player.hp < PLAYER.maxHp);
});

test('spikes tick damage with a cooldown; saw and press hazard timelines are bounded', () => {
  const { seed, spike } = findSeedWithSpikes();
  const run = mkRun({ seed });
  step(run, 0.7);
  run.player.x = spike.x + 20;
  const ev1 = step(run, 0.05);
  assert.ok(ev1.some((e) => e.type === 'hazardHit' && e.kind === 'spikes'));
  // spikes hit for 14 raw; starter armor (equipment) mitigates a few % at the hurt() formula
  const hit = Math.max(1, Math.round(14 * (1 - (run.player.mods.armor || 0) / 100)));
  assert.equal(run.player.hp, PLAYER.maxHp - hit);
  step(run, 0.3);
  assert.equal(run.player.hp, PLAYER.maxHp - hit, 'cooldown prevents immediate re-hit');
  step(run, 0.5);
  assert.equal(run.player.hp, PLAYER.maxHp - hit * 2, 'ticks again after cooldown');

  const saw = { type: 'saw', x1: 400, x2: 560, r: 26, speed: 160, phase: 0 };
  assert.ok(Math.abs(hazardState(saw, 0).x - 400) < 1e-6);
  assert.ok(Math.abs(hazardState(saw, 1).x - 560) < 1e-6);
  assert.ok(Math.abs(hazardState(saw, 2).x - 400) < 1e-6);
  assert.ok(Math.abs(hazardState(saw, 0.5).x - 480) < 1e-6);

  const press = { type: 'press', x: 400, w: 96, period: 2.5, phase: 0 };
  assert.equal(hazardState(press, 0.25).telegraph, true);
  assert.equal(hazardState(press, 0.25).slamming, false);
  const slam = hazardState(press, 0.25 * 2.5);
  assert.equal(slam.slamming, true);
  assert.equal(slam.telegraph, false);
  assert.equal(hazardState(press, 2.25).raised, true);
  assert.equal(hazardState(press, 2.25).slamming, false);
});

test('ranged weapon: light attack fires a projectile that damages the enemy once', () => {
  const run = mkRun({ weaponId: 'ash_repeater' });
  assert.equal(run.player.weaponId, 'ash_repeater');
  step(run, 0.7);
  trigger(run);
  const target = new Enemy('husk', run.arena.triggerX + 260);
  target.awake = true;
  run.enemies = [target];
  run.player.x = target.x - 150;
  run.player.facing = 1;
  const hitHp = target.hp;
  const evs = [];
  evs.push(...step(run, 1 / 60, { attack: true }));
  evs.push(...step(run, 0.5));
  assert.ok(evs.some((e) => e.type === 'spawnProjectile' && e.owner === 'player'), 'bolt spawned');
  assert.ok(evs.some((e) => e.type === 'hitEnemy' && e.ranged === true), 'bolt hit');
  assert.equal(target.hp, hitHp - 9);
  assert.equal(run.damageDealt, 9);
});

test('weapon altar swaps to another unlocked weapon, otherwise grants 40 souls', () => {
  const run = mkRun();
  step(run, 0.7);
  run.enterArena(2);
  assert.equal(run.arena.hasAltar, true);
  run.player.x = run.altarX();
  const evs = step(run, 0.05);
  assert.ok(evs.some((e) => e.type === 'altarOffering' && e.amount === 40));
  assert.equal(run.souls, 40);
  assert.equal(run.altarUsed, true);

  const meta = defaultMeta();
  meta.unlockedWeapons.push('grave_cleaver');
  const run2 = mkRun({ meta });
  step(run2, 0.7);
  run2.enterArena(2);
  run2.player.x = run2.altarX();
  const evs2 = step(run2, 0.05);
  assert.ok(evs2.some((e) => e.type === 'weaponSwapped' && e.weaponId === 'grave_cleaver'));
  assert.equal(run2.player.weaponId, 'grave_cleaver');
});

test('same seed + same inputs produce identical runs (determinism)', () => {
  function scripted() {
    const run = mkRun({ seed: 'determinism-42' });
    const log = [];
    log.push(...step(run, 1.0, { move: 1 }));
    log.push(...step(run, 1.5, { move: 1 }));
    log.push(...step(run, 0.4, { attack: true }));
    log.push(...step(run, 0.6, { attack: true }));
    log.push(...step(run, 1.0, { roll: true, move: -1 }));
    log.push(...step(run, 0.8, { move: 1 }));
    return { snap: JSON.stringify(run.snapshot()), events: JSON.stringify(log), enemies: JSON.stringify(run.enemies.map((e) => [e.type, Math.round(e.x), e.hp, e.state])) };
  }
  const a = scripted();
  const b = scripted();
  assert.equal(a.snap, b.snap);
  assert.equal(a.events, b.events);
  assert.equal(a.enemies, b.enemies);
  assert.ok(JSON.parse(a.events).length > 10);
});

test('meta upgrades are applied to the run: mods, weapon, extra embers', () => {
  const meta = defaultMeta();
  meta.upgrades.hp = 2;
  meta.upgrades.flask = 1;
  meta.upgrades.ember = 1;
  meta.unlockedWeapons.push('grave_cleaver');
  meta.selectedWeapon = 'grave_cleaver';
  const run = mkRun({ meta });
  assert.equal(run.player.maxHp, PLAYER.maxHp + 30);
  assert.equal(run.player.hp, PLAYER.maxHp + 30);
  assert.equal(run.player.maxFlasks, PLAYER.flasks + 1);
  assert.equal(run.embersLeft, 3);
  assert.equal(run.player.weaponId, 'grave_cleaver');
});
