// Enemy FSM (4 regular types), miniboss "warden" and 2-phase boss.
// Pure logic, no DOM. ctx = { player, bounds, emit, spawnProjectile }.
import { ENEMIES, PLAYER } from './data_core.js';
import { rectsOverlap, bodyBox, meleeBox } from './combat_core.js';

let nextEnemyId = 1;

function sign(v) {
  return v > 0 ? 1 : v < 0 ? -1 : 0;
}

export class Enemy {
  constructor(type, x, opts = {}) {
    const def = ENEMIES[type];
    if (!def) throw new Error(`Unknown enemy type: ${type}`);
    this.id = opts.id ?? nextEnemyId++;
    this.type = type;
    this.def = def;
    this.isBoss = false;
    this.isMini = !!def.mini;
    const hpScale = opts.hpScale ?? 1;
    this.maxHp = Math.max(1, Math.round(def.hp * hpScale));
    this.hp = this.maxHp;
    this.x = x;
    this.facing = -1;
    this.poiseMax = def.poise;
    this.poise = this.poiseMax;
    this.awake = false;
    this.engaged = false;
    this.dead = false;
    this.state = 'idle';
    this.st = 0;
    this.cooldown = 0.12 + (Math.abs(Math.round(x)) % 5) * 0.07;
    this.attack = null;
    this.staggerDur = def.staggerDur ?? 0.45;
    this.hurtFlash = 0;
    this.lastAttack = null;
    this.patternIndex = 0;
    this.attackCount = 0;
    this.bounds = null;
    this.emit = () => {};
  }

  get alive() {
    return !this.dead;
  }

  get bodyBox() {
    return bodyBox(this, this.def.bodyW, this.def.bodyH);
  }

  moveSpeed() {
    return this.def.speed;
  }

  moveBy(dx, ctx) {
    const b = ctx.bounds || this.bounds || { minX: 0, maxX: 100000 };
    const pad = Math.max(18, this.def.bodyW * 0.5);
    this.x = Math.max(b.minX + pad, Math.min(b.maxX - pad, this.x + dx));
  }

  // ---------- attack plumbing ----------
  startAttack(pick, ctx) {
    const { id, spec } = pick;
    this.attack = { id, spec, hitDone: false, columns: null };
    this.state = 'windup';
    this.st = 0;
    this.attackCount += 1;
    this.lastAttack = id;
    if (spec.rain) {
      const b = ctx.bounds || this.bounds || { minX: 0, maxX: 100000 };
      const n = spec.rain.count;
      const offs = [-90, 0, 90];
      const columns = [];
      for (let i = 0; i < n; i++) {
        const off = offs[i % offs.length];
        columns.push(Math.max(b.minX + 40, Math.min(b.maxX - 40, Math.round(ctx.player.x + off))));
      }
      this.attack.columns = columns;
      this.emit('rainTelegraph', { id: this.id, columns, radius: spec.rain.radius, dmg: spec.dmg, delay: spec.windup });
    }
    this.emit('enemyWindup', {
      id: this.id, enemyType: this.type, attack: id, windup: spec.windup, x: this.x,
      facing: this.facing, reach: spec.reach || 0, columns: this.attack.columns,
    });
  }

  enterActive(ctx) {
    const atk = this.attack;
    const spec = atk.spec;
    this.emit('enemyAttackActive', {
      id: this.id, enemyType: this.type, attack: atk.id, x: this.x, facing: this.facing,
      reach: spec.reach || 0, dash: spec.dash || 0,
    });
    if (spec.projectile) {
      ctx.spawnProjectile({
        owner: 'enemy', kind: 'bolt', sourceId: this.id,
        x: this.x + this.facing * 22, y: Math.round(this.def.bodyH * 0.5),
        vx: this.facing * spec.projectile.speed, dmg: spec.dmg, range: spec.projectile.range,
        w: 20, h: 8, kb: 10, pierce: false,
      });
    }
    if (spec.shockwave) {
      // frontal ground wave only: rolling through the slam and punishing the back is the intended answer
      const sw = spec.shockwave;
      const dir = this.facing;
      ctx.spawnProjectile({
        owner: 'enemy', kind: 'shockwave', sourceId: this.id,
        x: this.x + dir * 46, y: 22, vx: dir * sw.speed, dmg: sw.dmg, range: sw.range,
        w: 34, h: sw.h, kb: 18, pierce: true,
      });
    }
    if (spec.rain) {
      const cols = atk.columns || [];
      for (const c of cols) {
        const dmg = spec.dmg;
        if (Math.abs(ctx.player.x - c) <= spec.rain.radius) {
          ctx.player.hurt(dmg, { fromX: c, kb: 6, bounds: ctx.bounds, reason: 'rain' });
        }
      }
      this.emit('enemyRain', { id: this.id, columns: cols, radius: spec.rain.radius, dmg: spec.dmg });
    }
  }

  checkMeleeHit(ctx, spec) {
    const player = ctx.player;
    if (!player) return;
    const box = meleeBox(this.x, this.facing, 6, spec.reach, 2, 68);
    if (rectsOverlap(box, bodyBox(player, PLAYER.bodyW, PLAYER.bodyH))) {
      this.attack.hitDone = true;
      player.hurt(spec.dmg, { fromX: this.x, kb: spec.dmg >= 20 ? 18 : 12, bounds: ctx.bounds, reason: `melee:${this.type}` });
      this.emit('enemyHitLanded', { id: this.id, attack: this.attack.id, x: this.x, dmg: spec.dmg });
    }
  }

  onRecoveryEnd(ctx, finishedAttack) {
    // subclasses may chain attacks
  }

  // ---------- decisions in idle/chase ----------
  think(dt, ctx, dist, dx) {
    const def = this.def;
    if (def.ranged) return this.thinkSpitter(dt, ctx, dist, dx);
    if (def.key === 'hound') return this.thinkHound(dt, ctx, dist, dx);
    if (def.mini) return this.thinkWarden(dt, ctx, dist, dx);
    if (dist <= def.reach + 12 && this.cooldown <= 0) {
      this.startAttack({
        id: 'melee',
        spec: { windup: def.windup, active: def.active, recovery: def.recovery, dmg: def.dmg, reach: def.reach, lunge: def.lunge || 0 },
      }, ctx);
      return true;
    }
    if (dist > def.reach - 4) {
      this.moveBy(this.facing * this.moveSpeed() * dt, ctx);
      this.state = 'chase';
    } else if (this.cooldown <= 0) {
      this.moveBy(this.facing * this.moveSpeed() * 0.4 * dt, ctx);
    }
    return false;
  }

  thinkSpitter(dt, ctx, dist, dx) {
    const def = this.def;
    if (dist < def.keepMin) {
      this.moveBy(-this.facing * def.speed * dt, ctx); // back away, keep facing the player
      this.state = 'chase';
      return false;
    }
    if (dist > def.keepMax) {
      this.moveBy(this.facing * def.speed * dt, ctx);
      this.state = 'chase';
      return false;
    }
    if (this.cooldown <= 0) {
      this.startAttack({
        id: 'shot',
        spec: {
          windup: def.windup, active: def.active, recovery: def.recovery, dmg: def.dmg, reach: 0,
          projectile: { speed: def.projSpeed, range: def.projRange },
        },
      }, ctx);
      return true;
    }
    return false;
  }

  thinkHound(dt, ctx, dist, dx) {
    const def = this.def;
    if (dist <= def.lungeRange && this.cooldown <= 0) {
      this.startAttack({
        id: 'lunge',
        spec: {
          windup: def.windup, active: def.active, recovery: def.recovery, dmg: def.dmg,
          reach: def.reach, lunge: 0, dash: def.lungeSpeed,
        },
      }, ctx);
      return true;
    }
    if (dist > 24) {
      this.moveBy(this.facing * this.moveSpeed() * dt, ctx);
      this.state = 'chase';
    }
    return false;
  }

  thinkWarden(dt, ctx, dist, dx) {
    const def = this.def;
    const speed = this.moveSpeed();
    // after a slash, step back to create room for a charge — only if the wall is not right behind
    const b = ctx.bounds || this.bounds || { minX: 0, maxX: 1e6 };
    const pad = Math.max(18, def.bodyW * 0.5);
    const roomBehind = this.x - this.facing * 110 > b.minX + pad && this.x - this.facing * 110 < b.maxX - pad;
    if (this.lastAttack === 'slash' && dist < 150 && roomBehind) {
      this.moveBy(-this.facing * speed * 1.15 * dt, ctx);
      this.state = 'chase';
      return false;
    }
    if (this.cooldown <= 0) {
      if (dist <= 112) {
        this.startAttack({ id: 'slash', spec: def.attacks[0] }, ctx);
        return true;
      }
      if (dist > 112 && dist <= 460) {
        this.startAttack({ id: 'charge', spec: def.attacks[1] }, ctx);
        return true;
      }
    }
    if (dist > 96) {
      this.moveBy(this.facing * speed * dt, ctx);
      this.state = 'chase';
    }
    return false;
  }

  // ---------- update ----------
  update(dt, ctx = {}) {
    if (ctx.emit) this.emit = ctx.emit;
    if (ctx.bounds) this.bounds = ctx.bounds;
    this.hurtFlash = Math.max(0, this.hurtFlash - dt);
    if (this.state === 'dead') { this.st += dt; return; }
    if (!this.awake) return;
    const player = ctx.player;

    if (this.state === 'stagger') {
      this.st += dt;
      if (this.st >= this.staggerDur) {
        this.state = 'idle';
        this.st = 0;
        this.cooldown = Math.max(this.cooldown, 0.12);
      }
      return;
    }

    if (this.cooldown > 0) this.cooldown -= dt;
    const dx = player.x - this.x;
    const dist = Math.abs(dx);
    if (!this.engaged && dist <= this.def.aggro) this.engaged = true;

    if (this.state === 'idle' || this.state === 'chase') {
      if (!this.engaged || player.dead) { this.state = 'idle'; return; }
      if (dist > 2) this.facing = dx >= 0 ? 1 : -1;
      this.think(dt, ctx, dist, dx);
      return;
    }

    if (this.state === 'windup') {
      const spec = this.attack.spec;
      if (spec.lunge) {
        const v = spec.lunge / Math.max(0.001, spec.windup);
        this.moveBy(this.facing * v * dt, ctx);
      }
      this.st += dt;
      if (this.st >= spec.windup) {
        this.state = 'active';
        this.st = 0;
        this.enterActive(ctx);
      }
      return;
    }

    if (this.state === 'active') {
      const atk = this.attack;
      const spec = atk.spec;
      if (spec.dash) this.moveBy(this.facing * spec.dash * dt, ctx);
      if (spec.reach > 0 && !atk.hitDone) this.checkMeleeHit(ctx, spec);
      this.st += dt;
      if (this.st >= spec.active) {
        this.state = 'recovery';
        this.st = 0;
      }
      return;
    }

    if (this.state === 'recovery') {
      const atk = this.attack;
      this.st += dt;
      if (this.st >= atk.spec.recovery) {
        const finished = this.attack;
        this.attack = null;
        this.state = 'idle';
        this.st = 0;
        this.cooldown = this.def.cooldown ?? 0.5;
        this.onRecoveryEnd(ctx, finished);
      }
    }
  }

  // ---------- damage intake ----------
  takeHit(hit) {
    const res = { applied: 0, killed: false, blocked: false, guardBroken: false, staggered: false };
    if (this.dead) return res;
    const dmg = Math.max(1, Math.round(hit.dmg));
    const front = (hit.fromX - this.x) * this.facing > 0;
    const guarding = !!this.def.guard && front && this.state !== 'stagger';

    if (guarding && !hit.heavy) {
      res.applied = Math.max(1, Math.round(dmg * 0.2));
      res.blocked = true;
      this.hurtFlash = 0.12;
      this.hp = Math.max(0, this.hp - res.applied);
      if (this.hp <= 0) { this.die(hit); return res; }
      // blocked hits still hammer the guard: enough of them break the sentinel's stance
      this.poise -= (hit.poise || 0);
      if (this.poise <= 0) {
        this.poise = this.poiseMax;
        this.staggerDur = this.def.staggerDur ?? 0.45;
        this.state = 'stagger';
        this.st = 0;
        this.attack = null;
        res.staggered = true;
      }
      this.emit('enemyHurt', { id: this.id, enemyType: this.type, x: this.x, hp: this.hp, dmg: res.applied, blocked: true, guardBroken: false, heavy: false, staggered: res.staggered });
      return res;
    }
    if (guarding && hit.heavy) res.guardBroken = true;

    res.applied = dmg;
    this.hurtFlash = 0.12;
    this.hp = Math.max(0, this.hp - dmg);

    if (hit.kb) {
      const kbScale = this.isBoss ? 0 : this.isMini ? 0.05 : 0.2;
      const dir = this.x >= hit.fromX ? 1 : -1;
      const b = this.bounds || { minX: 0, maxX: 100000 };
      this.x = Math.max(b.minX + 30, Math.min(b.maxX - 30, this.x + dir * hit.kb * kbScale));
    }

    if (this.hp <= 0) {
      this.die(hit);
      res.killed = true;
      return res;
    }

    this.poise -= hit.poise || 0;
    if (res.guardBroken || this.poise <= 0) {
      this.poise = this.poiseMax;
      this.staggerDur = this.def.staggerDur ?? (this.isBoss ? 0.9 : this.isMini ? 0.35 : 0.45);
      this.state = 'stagger';
      this.st = 0;
      this.attack = null;
      res.staggered = true;
    }
    this.onHurt(hit, res);
    this.emit('enemyHurt', {
      id: this.id, enemyType: this.type, x: this.x, hp: this.hp, dmg: res.applied,
      blocked: false, guardBroken: res.guardBroken, heavy: !!hit.heavy, staggered: res.staggered,
    });
    return res;
  }

  onHurt(hit, res) {}

  die(hit) {
    this.dead = true;
    this.hp = 0;
    this.state = 'dead';
    this.st = 0;
    this.attack = null;
    this.engaged = false;
    this.emit('enemyKilled', {
      id: this.id, enemyType: this.type, x: this.x, souls: this.def.souls,
      mini: this.isMini, boss: this.isBoss, hp: this.hp,
    });
  }
}

export class Boss extends Enemy {
  constructor({ hp = null, biome = 0, x = 700, id = null } = {}) {
    super('boss', x, { id });
    this.isBoss = true;
    this.biome = biome;
    this.maxHp = hp ?? this.def.hp;
    this.hp = this.maxHp;
    this.phase = 1;
    this.phase2Triggered = false;
    this.chainLeft = 0;
    this.patterns = {
      1: ['sweep', 'slam', 'sweep', 'sweep2'],
      2: ['rain', 'sweep', 'sweep2', 'slam', 'rain', 'sweep2'],
    };
    this.staggerDur = 0.9;
  }

  moveSpeed() {
    const m = this.phase === 2 ? ENEMIES.boss.phase2SpeedMul : 1;
    return this.def.speed * m;
  }

  scaleSpec(spec) {
    if (this.phase !== 2) return spec;
    const m = ENEMIES.boss.phase2TimeMul;
    return {
      ...spec,
      windup: Math.max(0.35, spec.windup * m),
      active: spec.active * m,
      recovery: spec.recovery * m,
    };
  }

  chooseAttack(dist) {
    const list = this.patterns[this.phase];
    for (let i = 0; i < list.length; i++) {
      const id = list[(this.patternIndex + i) % list.length];
      const spec = ENEMIES.boss.attacks[id];
      let ok = false;
      if (id === 'rain') ok = this.phase === 2 && dist >= 140 && dist <= 470;
      else if (id === 'slam') ok = dist <= 340;
      else if (id === 'sweep') ok = dist <= 240;
      else if (id === 'sweep2') ok = dist <= 250;
      if (ok) {
        this.patternIndex = (this.patternIndex + i + 1) % list.length;
        return { id, spec: this.scaleSpec(spec) };
      }
    }
    return null;
  }

  think(dt, ctx, dist, dx) {
    if (this.cooldown <= 0 && (dist <= 215 || (this.phase === 2 && dist <= 470))) {
      const pick = this.chooseAttack(dist);
      if (pick) {
        if (pick.id === 'sweep2' && this.phase === 2) this.chainLeft = 1;
        this.startAttack(pick, ctx);
        return true;
      }
    }
    if (dist > 130) {
      this.moveBy(this.facing * this.moveSpeed() * dt, ctx);
      this.state = 'chase';
    }
    return false;
  }

  onRecoveryEnd(ctx, finished) {
    if (this.phase === 2 && finished && finished.id === 'sweep2' && this.chainLeft > 0) {
      this.chainLeft -= 1;
      const spec = ENEMIES.boss.attacks.sweep2;
      const b = ctx.bounds || this.bounds;
      if (b) {
        const dx = ctx.player.x - this.x;
        if (Math.abs(dx) > 2) this.facing = dx >= 0 ? 1 : -1;
      }
      this.startAttack({
        id: 'sweep2',
        spec: { ...spec, windup: 0.38, active: spec.active * ENEMIES.boss.phase2TimeMul, recovery: spec.recovery * ENEMIES.boss.phase2TimeMul },
      }, ctx);
      this.cooldown = 0;
    }
  }

  onHurt(hit, res) {
    if (!this.phase2Triggered && this.phase === 1 && this.hp <= this.maxHp * this.def.phase2At) {
      this.phase2Triggered = true;
      this.phase = 2;
      this.state = 'stagger';
      this.st = 0;
      this.staggerDur = 0.7;
      this.attack = null;
      this.chainLeft = 0;
      this.poise = this.poiseMax;
      res.staggered = true;
      this.emit('bossPhase2', { id: this.id, x: this.x, hp: this.hp, maxHp: this.maxHp });
    }
  }
}
