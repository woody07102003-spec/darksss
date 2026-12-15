// Run: one roguelike attempt — biome/arena flow, bonfire checkpoints, hazards, projectiles,
// soul stains, embers (respawns), card rewards, weapon altars, boss fights, meta rewards.
// Pure logic, no DOM. Run.step(dt, input) returns an array of events for renderer/audio/UI.
import { Rng } from './rng_core.js';
import { generateBiome } from './gen_core.js';
import {
  BIOMES, CARDS, CARD_IDS, PLAYER, WEAPONS,
  ASHES_PER_SOUL, ASHES_BIOME_BONUS, ASHES_WIN_BONUS, HAZARD_CLEAR,
} from './data_core.js';
import { Player } from './player_core.js';
import { Enemy, Boss } from './enemy_core.js';
import { rectsOverlap, bodyBox } from './combat_core.js';
import { defaultMeta, runConfig } from './meta_core.js';

export const DEATH_RESPAWN_DELAY = 1.6;
export const BONFIRE_REST_DWELL = 0.55;
export const ALTAR_FRACTION = 0.58;
export const STAKE_X = 0.5;

const EMPTY_INPUT = { move: 0, attack: false, attackHeld: false, heavy: false, heavyHeld: false, roll: false, heal: false, jump: false };

// Deterministic hazard positions from arena time (renderer and logic share this).
export function hazardState(h, t) {
  if (h.type === 'saw') {
    const span = h.x2 - h.x1;
    const period = (2 * span) / h.speed;
    const u = (((t / period + h.phase) % 1) + 1) % 1;
    const tri = u < 0.5 ? u * 2 : 2 - u * 2;
    return { x: h.x1 + span * tri, u };
  }
  if (h.type === 'press') {
    const raw = t / h.period + h.phase;
    const u = ((raw % 1) + 1) % 1;
    const cycle = Math.floor(raw);
    const slamStart = 0.23;
    const slamEnd = 0.30;
    return { u, cycle, telegraph: u < slamStart, slamming: u >= slamStart && u < slamEnd, raised: u >= slamEnd };
  }
  return {};
}

export class Run {
  constructor({ seed = '123456', meta = null, weaponId = null, snapshot = null, id = null } = {}) {
    this.meta = meta || defaultMeta();
    this.seed = String(seed);
    const cfg = runConfig(this.meta);
    const wid = weaponId && WEAPONS[weaponId] ? weaponId : cfg.weaponId;
    this.player = new Player({ weaponId: wid, mods: cfg.mods });
    this.id = id ?? `run-${this.seed}`;

    this.embersLeft = cfg.embers;
    this.biomeIndex = 0;
    this.biome = generateBiome(this.seed, 0);
    this.arenaIndex = 0;
    this.arena = this.biome.arenas[0];

    this.time = 0;
    this.phase = 'explore';
    this.enemies = [];
    this.projectiles = [];
    this.boss = null;
    this.restLocked = false;
    this.restDwell = 0;
    this.dyingTimer = 0;
    this.altarUsed = false;
    this.chestOpened = false;
    this.cardTakenKeys = new Set();
    this.cardOffer = null;
    this.cardsTaken = [];

    this.souls = 0;
    this.soulsCollected = 0;
    this.kills = 0;
    this.deaths = 0;
    this.damageDealt = 0;
    this.damageTaken = 0;
    this.damageBy = {};
    this.biomesCleared = 0;
    this.earnedAshes = 0;
    this.victory = false;
    this.checkpoint = { biome: 0, arena: 0 };

    this.arenaTime = 0;
    this.hazardCooldown = 0;
    this.pressCycles = {};

    this.enterArena(0);
    if (snapshot) this.applySnapshot(snapshot);
  }

  get biomeDef() {
    return BIOMES[this.biomeIndex];
  }

  arenaKey() {
    return `${this.biomeIndex}:${this.arenaIndex}`;
  }

  altarX() {
    return Math.round(this.arena.width * ALTAR_FRACTION);
  }

  chestX() {
    return Math.round(this.arena.width * STAKE_X);
  }

  // ---------- arena lifecycle ----------
  enterArena(index) {
    const arena = this.biome.arenas[index];
    if (!arena) throw new Error(`Arena ${index} does not exist in biome ${this.biomeIndex}`);
    this.arenaIndex = index;
    this.arena = arena;
    this.phase = 'explore';
    this.enemies = [];
    this.projectiles = [];
    this.boss = null;
    this.cardOffer = null;
    this.altarUsed = false;
    this.chestOpened = this.cardTakenKeys.has(this.arenaKey());
    this.restLocked = false;
    this.restDwell = 0;
    this.hazardCooldown = 0;
    this.pressCycles = {};
    this.triggered = false;
    const p = this.player;
    p.x = arena.spawnX;
    p.y = 0;
    p.facing = 1;
    p.state = 'idle';
    p.st = 0;
    p.attack = null;
    p.comboNext = 0;
    p.comboTimer = 0;
    p.invuln = 0;
    p.buf = { attack: 0, roll: 0, heal: 0, heavy: 0, jump: 0 };
  }

  _spawnArenaEnemies() {
    const a = this.arena;
    if (a.kind === 'boss') {
      const b = new Boss({ hp: this.biome.boss.hp, biome: this.biomeIndex, x: a.width - 260 });
      b.awake = true;
      b.engaged = true;
      this.enemies.push(b);
      this.boss = b;
      return;
    }
    const enemyScale = 1 + this.biomeIndex * 0.12;
    const wardenScale = 1 + this.biomeIndex * 0.25;
    for (const s of a.spawns) {
      const e = s.type === 'warden'
        ? new Enemy('warden', s.x, { hpScale: wardenScale })
        : new Enemy(s.type, s.x, { hpScale: enemyScale });
      e.awake = true;
      e.engaged = true; // the cell is locked: everyone in the arena joins the fight
      e.facing = e.x > this.player.x ? -1 : 1;
      this.enemies.push(e);
      if (s.type === 'warden') this.boss = e;
    }
  }

  pickCards() {
    const rng = new Rng(this.seed).fork(`cards:${this.biomeIndex}:${this.arenaIndex}`);
    const pool = CARD_IDS.slice();
    const out = [];
    while (out.length < 3 && pool.length) {
      const total = pool.reduce((s, id) => s + CARDS[id].weight, 0);
      let roll = rng.next() * total;
      let idx = pool.length - 1;
      for (let i = 0; i < pool.length; i++) {
        roll -= CARDS[pool[i]].weight;
        if (roll < 0) { idx = i; break; }
      }
      out.push(pool.splice(idx, 1)[0]);
    }
    return out;
  }

  chooseCard(i) {
    if (this.phase !== 'card' || !this.cardOffer) return false;
    const id = this.cardOffer.cards[i];
    if (!id) return false;
    this.player.applyCard(id);
    this.cardsTaken.push(id);
    this.cardOffer = null;
    this.phase = 'cleared';
    this.lastChosenCard = id;
    return true;
  }

  // ---------- step ----------
  step(dt, rawInput) {
    const events = [];
    const emit = (type, data) => { events.push({ type, ...(data || {}) }); };
    const input = { ...EMPTY_INPUT, ...(rawInput || {}) };

    if (this.phase === 'card' || this.phase === 'runOver' || this.phase === 'victory') return events;

    const p = this.player;
    p.emit = emit; // enemies call player.hurt() during their update, before player.update()
    const arena = this.arena;

    if (this.phase === 'dying') {
      this.dyingTimer += dt;
      if (this.dyingTimer >= DEATH_RESPAWN_DELAY) {
        if (this.embersLeft > 0) this.respawn(emit);
        else this.endRun(false, emit);
      }
      return events;
    }

    this.time += dt;
    this.arenaTime += dt;
    this.hazardCooldown = Math.max(0, this.hazardCooldown - dt);

    // arena trigger
    if (this.phase === 'explore' && p.x >= arena.triggerX) {
      this.triggered = true;
      this.phase = 'combat';
      this._spawnArenaEnemies();
      emit('combatStart', { kind: arena.kind, count: this.enemies.length, boss: !!this.boss });
    }

    const enemiesEngaged = this.enemies.some((e) => e.alive && e.engaged);
    const bounds = { minX: 26, maxX: this.phase === 'cleared' ? arena.width - 14 : arena.width - 88 };

    if (!p.dead) this.updateHazards(dt, emit, bounds);

    const ctx = {
      player: p,
      bounds,
      emit,
      spawnProjectile: (proj) => {
        this.projectiles.push({ ...proj, x0: proj.x, t: 0, dead: false, hitIds: [] });
      },
    };
    for (const e of this.enemies) e.update(dt, ctx);

    if (!p.dead) this.updateProjectiles(dt, emit, bounds);

    p.update(dt, input, { emit, bounds, enemiesEngaged });

    // process events (handlers may append more events)
    let i = 0;
    while (i < events.length) {
      const ev = events[i++];
      if (ev.type === 'playerMelee') {
        this.resolveMelee(ev, emit);
      } else if (ev.type === 'spawnProjectile') {
        this.projectiles.push({ ...ev, x0: ev.x, t: 0, dead: false, hitIds: [] });
      } else if (ev.type === 'playerHurt') {
        this.damageTaken += ev.amount;
        this.damageBy[ev.reason] = (this.damageBy[ev.reason] || 0) + ev.amount;
        this.applyThorns(ev);
      } else if (ev.type === 'enemyKilled') {
        this.onEnemyKilled(ev, emit);
      } else if (ev.type === 'playerDied') {
        this.onPlayerDeath(emit);
      }
    }

    if (p.dead && !['dying', 'runOver', 'victory'].includes(this.phase)) this.onPlayerDeath(emit);

    if (this.phase === 'combat' && !this.enemies.some((e) => e.alive)) {
      this.onArenaCleared(emit);
    }

    if (!p.dead && (this.phase === 'explore' || this.phase === 'cleared' || this.phase === 'combat')) {
      this.updateStain(emit);
      this.updateAltar(emit);
    }
    if (this.phase === 'explore' || this.phase === 'cleared') {
      this.updateBonfire(dt, emit);
    }
    if (this.phase === 'cleared') this.updateTransition(emit);

    return events;
  }

  resolveMelee(ev, emit) {
    const p = this.player;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      if (!rectsOverlap(ev.box, e.bodyBox)) continue;
      const dmg = this.executeBonus(ev.dmg, e);
      const res = e.takeHit({ dmg, poise: ev.poise, kb: ev.kb, heavy: ev.heavy, fromX: p.x });
      this.damageDealt += res.applied;
      emit('hitEnemy', {
        id: e.id, applied: res.applied, killed: res.killed, blocked: res.blocked,
        guardBroken: res.guardBroken, staggered: res.staggered, heavy: ev.heavy,
        x: e.x, y: Math.round(e.def.bodyH * 0.55), enemyType: e.type,
      });
      if (res.blocked) emit('guardBlock', { x: e.x, y: Math.round(e.def.bodyH * 0.55) });
    }
  }

  executeBonus(dmg, enemy) {
    const ex = this.player.mods.execute || 0;
    if (ex > 0 && enemy.maxHp > 0 && enemy.hp / enemy.maxHp < 0.3) return Math.round(dmg * (1 + ex));
    return dmg;
  }

  applyThorns(ev) {
    const thorns = this.player.mods.thorns || 0;
    if (thorns <= 0 || this.player.dead) return;
    let best = null;
    let bestD = 140;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const d = Math.abs(e.x - this.player.x);
      if (d < bestD) { bestD = d; best = e; }
    }
    if (best) {
      const res = best.takeHit({ dmg: thorns, poise: 0, kb: 0, heavy: false, fromX: this.player.x });
      this.damageDealt += res.applied;
    }
  }

  onEnemyKilled(ev, emit) {
    const soulMul = 1 + (this.player.mods.soulMul || 0);
    const gain = Math.max(1, Math.round(ev.souls * soulMul));
    this.souls += gain;
    this.soulsCollected += gain;
    this.kills += 1;
    const heal = this.player.mods.healOnKill || 0;
    if (heal > 0 && !this.player.dead) this.player.hp = Math.min(this.player.maxHp, this.player.hp + heal);
    emit('soulsGained', { amount: gain, total: this.souls, x: ev.x });
  }

  onPlayerDeath(emit) {
    if (this.phase === 'dying' || this.phase === 'runOver' || this.phase === 'victory') return;
    const p = this.player;
    const prev = this.stain;
    const dropped = this.souls;
    const x = Math.round(Math.max(20, p.x));
    if (prev && prev.amount > 0) emit('soulsLost', { amount: prev.amount, x: prev.x, arena: prev.arena, biome: prev.biome });
    if (dropped > 0) {
      this.stain = { biome: this.biomeIndex, arena: this.arenaIndex, x, amount: dropped };
      emit('soulsDropped', { amount: dropped, x, arena: this.arenaIndex, biome: this.biomeIndex });
    } else {
      this.stain = null;
    }
    this.souls = 0;
    this.deaths += 1;
    this.embersLeft = Math.max(0, this.embersLeft - 1);
    this.phase = 'dying';
    this.dyingTimer = 0;
    emit('playerDeath', { embersLeft: this.embersLeft, willRespawn: this.embersLeft > 0, x });
  }

  respawn(emit) {
    const cp = this.checkpoint;
    if (cp.biome !== this.biomeIndex) {
      this.biomeIndex = cp.biome;
      this.biome = generateBiome(this.seed, this.biomeIndex);
    }
    this.enterArena(cp.arena);
    const p = this.player;
    p.dead = false;
    p.hp = p.maxHp;
    p.stamina = p.maxStamina;
    p.flasks = p.maxFlasks;
    p.state = 'idle';
    p.st = 0;
    p.attack = null;
    p.invuln = 0.5;
    this.phase = 'explore';
    emit('respawn', { arena: cp.arena, biome: this.biomeIndex, hp: p.hp, flasks: p.flasks, embersLeft: this.embersLeft });
  }

  endRun(victory, emit) {
    this.victory = victory;
    this.phase = victory ? 'victory' : 'runOver';
    const base = Math.round(this.soulsCollected * ASHES_PER_SOUL);
    const biomeBonus = this.biomesCleared * ASHES_BIOME_BONUS;
    const win = victory ? ASHES_WIN_BONUS : 0;
    this.earnedAshes = base + biomeBonus + win;
    emit('runEnded', {
      victory, ashes: this.earnedAshes, base, biomeBonus, win,
      souls: this.soulsCollected, kills: this.kills, deaths: this.deaths, time: this.time,
      biome: this.biomeIndex, cards: this.cardsTaken.slice(),
    });
  }

  onArenaCleared(emit) {
    if (this.player.dead) return;
    const arena = this.arena;
    const kind = arena.kind;
    if (kind === 'boss') {
      this.biomesCleared += 1;
      emit('arenaCleared', { index: this.arenaIndex, kind });
      emit('biomeCleared', { biome: this.biomeIndex, time: this.time });
      if (this.biomeIndex >= BIOMES.length - 1) {
        this.endRun(true, emit);
        return;
      }
      this.phase = 'cleared';
      return;
    }
    this.phase = 'cleared';
    emit('arenaCleared', { index: this.arenaIndex, kind });
    if (kind === 'combat' && arena.hasChest && !this.chestOpened) {
      this.chestOpened = true;
      this.cardTakenKeys.add(this.arenaKey());
      emit('chestOpened', { x: this.chestX() });
      this.cardOffer = { arena: this.arenaIndex, cards: this.pickCards() };
      this.phase = 'card';
      emit('cardOffer', { cards: this.cardOffer.cards, arena: this.arenaIndex });
    }
  }

  // ---------- hazards ----------
  updateHazards(dt, emit, bounds) {
    const p = this.player;
    for (const h of this.arena.hazards) {
      const st = hazardState(h, this.arenaTime);
      if (h.type === 'spikes') {
        // a jump (or any y above the spike tips) clears the spikes
        if ((p.y || 0) < HAZARD_CLEAR.spikes && p.x + 6 > h.x && p.x - 6 < h.x + h.w && this.hazardCooldown <= 0) {
          this.hazardCooldown = 0.7;
          p.hurt(14, { fromX: p.x + 0.5, kb: 16, bounds, reason: 'hazard:spikes' });
          emit('hazardHit', { kind: 'spikes', x: p.x });
        }
      } else if (h.type === 'saw') {
        if ((p.y || 0) < h.r * HAZARD_CLEAR.sawRadiusMul && Math.abs(p.x - st.x) < h.r + 8 && this.hazardCooldown <= 0) {
          this.hazardCooldown = 0.8;
          p.hurt(16, { fromX: st.x, kb: 20, bounds, reason: 'hazard:saw' });
          emit('hazardHit', { kind: 'saw', x: st.x });
        }
      } else if (h.type === 'press') {
        const cx = h.x + h.w / 2;
        if (st.slamming && this.pressCycles[h.x] !== st.cycle) {
          this.pressCycles[h.x] = st.cycle;
          emit('pressSlam', { x: cx, w: h.w });
          if (Math.abs(p.x - cx) <= h.w / 2 + 8) {
            p.hurt(22, { fromX: cx, kb: 14, bounds, reason: 'hazard:press' });
            emit('hazardHit', { kind: 'press', x: cx });
          }
        }
      }
    }
  }

  // ---------- projectiles ----------
  updateProjectiles(dt, emit, bounds) {
    const p = this.player;
    for (const pr of this.projectiles) {
      if (pr.dead) continue;
      pr.x += pr.vx * dt;
      pr.t += dt;
      const box = { x1: pr.x - pr.w / 2, x2: pr.x + pr.w / 2, y1: pr.y - pr.h / 2, y2: pr.y + pr.h / 2 };
      if (pr.owner === 'player') {
        for (const e of this.enemies) {
          if (!e.alive || pr.hitIds.includes(e.id)) continue;
          if (!rectsOverlap(box, e.bodyBox)) continue;
          const dmg = this.executeBonus(pr.dmg, e);
          const res = e.takeHit({ dmg, poise: pr.poise, kb: pr.kb, heavy: pr.heavy, fromX: pr.x - Math.sign(pr.vx) * 30 });
          this.damageDealt += res.applied;
          pr.hitIds.push(e.id);
          emit('hitEnemy', {
            id: e.id, applied: res.applied, killed: res.killed, blocked: res.blocked,
            guardBroken: res.guardBroken, staggered: res.staggered, ranged: true, heavy: pr.heavy,
            x: e.x, y: Math.round(e.def.bodyH * 0.55), enemyType: e.type,
          });
          if (res.blocked) emit('guardBlock', { x: e.x, y: Math.round(e.def.bodyH * 0.55) });
          if (!pr.pierce) { pr.dead = true; break; }
        }
      } else if (!p.dead && rectsOverlap(box, bodyBox(p, PLAYER.bodyW, PLAYER.bodyH))) {
        p.hurt(pr.dmg, { fromX: pr.x - Math.sign(pr.vx) * 40, kb: pr.kb || 10, bounds, reason: `projectile:${pr.kind}` });
        emit('projectileHitPlayer', { kind: pr.kind, x: pr.x });
        pr.dead = true;
      }
      if (Math.abs(pr.x - pr.x0) > pr.range) pr.dead = true;
    }
    if (this.projectiles.some((pr) => pr.dead)) this.projectiles = this.projectiles.filter((pr) => !pr.dead);
  }

  // ---------- interactables ----------
  updateStain(emit) {
    const s = this.stain;
    if (!s) return;
    if (s.biome !== this.biomeIndex || s.arena !== this.arenaIndex) return;
    if (Math.abs(this.player.x - s.x) <= 44) {
      this.souls += s.amount;
      emit('soulsReclaimed', { amount: s.amount, total: this.souls, x: s.x });
      this.stain = null;
    }
  }

  updateAltar(emit) {
    const a = this.arena;
    if (!a.hasAltar || this.altarUsed) return;
    if (Math.abs(this.player.x - this.altarX()) > 48) return;
    this.altarUsed = true;
    const unlocked = (this.meta.unlockedWeapons || ['ember_blade']).filter((id) => WEAPONS[id]);
    const others = unlocked.filter((id) => id !== this.player.weaponId);
    if (others.length) {
      const next = others[0];
      this.player.setWeapon(next);
      emit('weaponSwapped', { weaponId: next, name: WEAPONS[next].name, x: this.altarX() });
    } else {
      this.souls += 40;
      this.soulsCollected += 40;
      emit('altarOffering', { amount: 40, total: this.souls, x: this.altarX() });
    }
  }

  updateBonfire(dt, emit) {
    const p = this.player;
    if (p.dead) return;
    if (this.enemies.some((e) => e.alive)) { this.restDwell = 0; return; }
    const near = Math.abs(p.x - this.arena.spawnX) <= 44 && (p.state === 'idle' || p.state === 'move');
    if (!near) { this.restDwell = 0; if (p.x > this.arena.spawnX + 90) this.restLocked = false; return; }
    if (this.restLocked) return;
    this.restDwell += dt;
    if (this.restDwell < BONFIRE_REST_DWELL) return;
    this.restDwell = 0;
    this.rest(emit);
  }

  rest(emit) {
    const p = this.player;
    p.hp = p.maxHp;
    p.stamina = p.maxStamina;
    p.flasks = p.maxFlasks;
    this.checkpoint = { biome: this.biomeIndex, arena: this.arenaIndex };
    this.restLocked = true;
    const wasCleared = this.phase === 'cleared';
    const respawned = wasCleared && this.arena.kind !== 'boss';
    if (respawned) {
      this.phase = 'explore';
      this.enemies = [];
      this.projectiles = [];
      this.boss = null;
      this.triggered = false;
    }
    emit('bonfireRest', {
      biome: this.biomeIndex, arena: this.arenaIndex, checkpoint: { ...this.checkpoint },
      respawned, x: this.arena.spawnX,
    });
  }

  updateTransition(emit) {
    const p = this.player;
    if (p.x < this.arena.width - 40) return;
    if (this.arena.kind === 'boss') {
      if (this.biomeIndex + 1 >= BIOMES.length) return;
      this.biomeIndex += 1;
      this.biome = generateBiome(this.seed, this.biomeIndex);
      this.checkpoint = { biome: this.biomeIndex, arena: 0 };
      this.enterArena(0);
      this.restLocked = false;
      emit('biomeEntered', { biome: this.biomeIndex, name: this.biome.name, key: this.biome.key });
    } else {
      this.enterArena(this.arenaIndex + 1);
      this.restLocked = false;
      emit('arenaEntered', { arena: this.arenaIndex, kind: this.arena.kind });
    }
  }

  // ---------- snapshots (save / continue) ----------
  snapshot() {
    const p = this.player;
    return {
      version: 1,
      seed: this.seed,
      biome: this.checkpoint.biome,
      arena: this.checkpoint.arena,
      hp: p.dead || p.hp <= 0 ? 0 : Math.max(1, Math.round(p.hp)),
      stamina: Math.round(p.stamina),
      flasks: p.flasks,
      weaponId: p.weaponId,
      cardsTaken: this.cardsTaken.slice(),
      cardKeys: [...this.cardTakenKeys],
      souls: this.souls,
      soulsCollected: this.soulsCollected,
      embersLeft: this.embersLeft,
      stain: this.stain ? { ...this.stain } : null,
      time: Math.round(this.time * 100) / 100,
      kills: this.kills,
      deaths: this.deaths,
      damageDealt: Math.round(this.damageDealt),
      damageTaken: Math.round(this.damageTaken),
      biomesCleared: this.biomesCleared,
    };
  }

  applySnapshot(snap) {
    this.biomeIndex = snap.biome;
    this.biome = generateBiome(this.seed, this.biomeIndex);
    this.checkpoint = { biome: snap.biome, arena: snap.arena };
    this.cardsTaken = [];
    this.cardTakenKeys = new Set(snap.cardKeys || []);
    for (const id of snap.cardsTaken || []) {
      this.player.applyCard(id);
      this.cardsTaken.push(id);
    }
    if (snap.weaponId) this.player.setWeapon(snap.weaponId);
    this.souls = snap.souls || 0;
    this.soulsCollected = snap.soulsCollected || 0;
    this.embersLeft = snap.embersLeft ?? this.embersLeft;
    this.stain = snap.stain ? { ...snap.stain } : null;
    this.time = snap.time || 0;
    this.kills = snap.kills || 0;
    this.deaths = snap.deaths || 0;
    this.damageDealt = snap.damageDealt || 0;
    this.damageTaken = snap.damageTaken || 0;
    this.biomesCleared = snap.biomesCleared || 0;
    this.enterArena(snap.arena);
    const p = this.player;
    p.hp = Math.min(p.maxHp, Math.max(1, snap.hp));
    p.stamina = Math.min(p.maxStamina, snap.stamina ?? p.maxStamina);
    p.flasks = Math.min(p.maxFlasks, snap.flasks ?? p.maxFlasks);
  }
}
