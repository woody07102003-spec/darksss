// Player state machine: stamina, committed attacks, charged heavy, i-frame roll, estus.
// Pure logic, no DOM. Driven by Run.step().
import { PLAYER, WEAPONS, CARDS } from './data_core.js';
import { meleeBox } from './combat_core.js';

const EMPTY_INPUT = { move: 0, attack: false, attackHeld: false, heavy: false, heavyHeld: false, roll: false, heal: false, jump: false };

function sign(v) {
  return v > 0 ? 1 : v < 0 ? -1 : 0;
}

export class Player {
  constructor({ weaponId = 'ember_blade', mods = {} } = {}) {
    this.weaponId = WEAPONS[weaponId] ? weaponId : 'ember_blade';
    this.baseMods = {};
    for (const [k, v] of Object.entries(mods)) this.baseMods[k] = v;
    this.cards = [];
    this.resetStats();
  }

  resetStats() {
    const m = this.mods || {};
    const mods = { ...this.baseMods };
    for (const [k, v] of Object.entries(m)) if (this.cardsApplied?.[k]) mods[k] = (mods[k] || 0) + v;
    this.mods = mods;
    this.maxHp = PLAYER.maxHp + (mods.maxHp || 0);
    this.maxStamina = PLAYER.maxStamina + (mods.maxStamina || 0);
    this.maxFlasks = PLAYER.flasks + (mods.flasks || 0);
    this.hp = this.maxHp;
    this.stamina = this.maxStamina;
    this.flasks = this.maxFlasks;
    this.x = 0;
    this.y = 0;
    this.facing = 1;
    this.state = 'idle';
    this.st = 0;
    this.dead = false;
    this.invuln = 0;
    this.staminaDelayTimer = 0;
    this.comboNext = 0;
    this.comboTimer = 0;
    this.attack = null;
    this.rollDir = 1;
    this.charge = 0;
    this.healed = false;
    this.healAmount = PLAYER.flaskHeal;
    this.afterRollPending = false;
    this.buf = { attack: 0, roll: 0, heal: 0, heavy: 0, jump: 0 };
    this.emit = () => {};
    this.setWeapon(this.weaponId);
  }

  setWeapon(weaponId) {
    if (!WEAPONS[weaponId]) return false;
    this.weaponId = weaponId;
    this.weapon = WEAPONS[weaponId];
    this.attack = null;
    this.comboNext = 0;
    this.comboTimer = 0;
    return true;
  }

  applyCard(cardId) {
    const card = CARDS[cardId];
    if (!card) return false;
    this.cards.push(cardId);
    this.cardsApplied = this.cardsApplied || {};
    for (const [k, v] of Object.entries(card.effects)) {
      this.cardsApplied[k] = (this.cardsApplied[k] || 0) + v;
      if (k === 'maxHp') { this.mods.maxHp = (this.mods.maxHp || 0) + v; this.maxHp += v; if (card.heal) this.hp = Math.min(this.maxHp, this.hp + card.heal); }
      else if (k === 'maxStamina') { this.mods.maxStamina = (this.mods.maxStamina || 0) + v; this.maxStamina += v; this.stamina = Math.min(this.maxStamina, this.stamina + v); }
      else if (k === 'flasks') { this.mods.flasks = (this.mods.flasks || 0) + v; this.maxFlasks += v; this.flasks += v; }
      else { this.mods[k] = (this.mods[k] || 0) + v; }
    }
    return true;
  }

  isInvulnerable() {
    if (this.invuln > 0) return true;
    if (this.state === 'roll') {
      const end = PLAYER.roll.iframeEnd + (this.mods.iframeBonus || 0);
      return this.st >= PLAYER.roll.iframeStart && this.st < end;
    }
    return false;
  }

  isBusy() {
    return ['attack', 'heavy', 'heavyCharge', 'roll', 'jump', 'hurt', 'heal', 'dead'].includes(this.state);
  }

  spend(amount) {
    const cost = Math.max(0, amount);
    this.stamina = Math.max(0, this.stamina - cost);
    this.staminaDelayTimer = PLAYER.staminaDelay;
  }

  // ---- actions ----
  tryStartLight() {
    const w = this.weapon;
    const step = this.comboNext;
    const spec = w.light[step];
    if (this.stamina < spec.cost) { this.emit('noStamina'); return false; }
    this.spend(spec.cost);
    this.state = 'attack';
    this.st = 0;
    this.attack = { kind: 'light', step, spec, charged: 0, hitDone: false };
    this.comboTimer = 0;
    this.emit('attackStart', { kind: 'light', step, weaponId: this.weaponId });
    return true;
  }

  startHeavy(chargeRatio) {
    const w = this.weapon;
    const h = w.heavy;
    if (this.stamina < h.cost) { this.emit('noStamina'); return false; }
    this.spend(h.cost);
    this.state = 'heavy';
    this.st = 0;
    this.charge = 0;
    this.attack = { kind: 'heavy', step: 0, spec: h, charged: chargeRatio, hitDone: false };
    this.comboTimer = 0;
    this.emit('attackStart', { kind: 'heavy', step: 0, charged: chargeRatio, weaponId: this.weaponId });
    return true;
  }

  tryStartRoll(input) {
    const cost = Math.max(5, PLAYER.roll.cost + (this.mods.rollCost || 0));
    if (this.stamina < cost) { this.emit('noStamina'); return false; }
    this.spend(cost);
    const dir = input && input.move !== 0 ? sign(input.move) : this.facing;
    this.rollDir = dir;
    this.facing = dir;
    this.state = 'roll';
    this.st = 0;
    this.attack = null;
    this.emit('roll', { dir });
    return true;
  }

  tryStartJump() {
    this.state = 'jump';
    this.st = 0;
    this.y = 0;
    this.attack = null;
    this.emit('jump', { x: this.x });
    return true;
  }

  tryStartHeal() {
    if (this.flasks <= 0) { this.emit('noFlask'); return false; }
    this.flasks -= 1;
    this.state = 'heal';
    this.st = 0;
    this.healed = false;
    this.attack = null;
    this.emit('healStart', { flasks: this.flasks });
    return true;
  }

  // ---- damage intake ----
  hurt(amount, opts = {}) {
    if (this.dead) return { applied: 0, killed: false };
    if (this.isInvulnerable()) return { applied: 0, killed: false, dodged: true };
    const applied = Math.max(1, Math.round(amount * (1 - Math.min(90, this.mods.armor || 0) / 100)));
    this.hp = Math.max(0, this.hp - applied);
    if (this.hp <= 0) {
      this.dead = true;
      this.state = 'dead';
      this.st = 0;
      this.attack = null;
      this.emit('playerDied', { x: this.x });
      return { applied, killed: true };
    }
    this.state = 'hurt';
    this.st = 0;
    this.y = 0;
    this.attack = null;
    const fromX = opts.fromX ?? this.x;
    const kb = opts.kb ?? 10;
    const dir = this.x >= fromX ? 1 : -1;
    this.x = this.clampX(this.x + dir * kb, opts.bounds);
    this.emit('playerHurt', { amount: applied, hp: this.hp, x: this.x, reason: opts.reason || 'unknown' });
    return { applied, killed: false };
  }

  clampX(x, bounds) {
    if (!bounds) return x;
    return Math.max(bounds.minX, Math.min(bounds.maxX, x));
  }

  // ---- per-frame update ----
  update(dt, rawInput, ctx = {}) {
    const input = { ...EMPTY_INPUT, ...(rawInput || {}) };
    if (ctx.emit) this.emit = ctx.emit;
    const emit = this.emit;
    const bounds = ctx.bounds || null;
    this.invuln = Math.max(0, this.invuln - dt);
    this.staminaDelayTimer = Math.max(0, this.staminaDelayTimer - dt);
    for (const k of Object.keys(this.buf)) this.buf[k] = Math.max(0, this.buf[k] - dt);
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) { this.comboTimer = 0; this.comboNext = 0; }
    }

    // buffer input edges (hit-stop friendly: presses are never dropped)
    if (input.attack) this.buf.attack = PLAYER.inputBuffer;
    if (input.roll) this.buf.roll = PLAYER.inputBuffer;
    if (input.heal) this.buf.heal = PLAYER.inputBuffer;
    if (input.heavy) this.buf.heavy = PLAYER.inputBuffer;
    if (input.jump) this.buf.jump = PLAYER.inputBuffer;

    if (this.state === 'dead') { this.st += dt; return; }

    let regenAllowed = false;

    if (this.state === 'hurt') {
      this.st += dt;
      if (this.st >= PLAYER.hurtStun) { this.state = 'idle'; this.st = 0; regenAllowed = true; }
      this.regen(dt, ctx, false);
      return;
    }

    if (this.state === 'heal') {
      this.st += dt;
      if (!this.healed && this.st >= PLAYER.flaskHealAt) {
        this.healed = true;
        this.hp = Math.min(this.maxHp, this.hp + this.healAmount);
        emit('heal', { hp: this.hp, amount: this.healAmount });
      }
      if (this.st >= PLAYER.flaskWindup + PLAYER.flaskRecovery) { this.state = 'idle'; this.st = 0; }
      this.regen(dt, ctx, true);
      return;
    }

    if (this.state === 'roll') {
      this.st += dt;
      if (this.st < PLAYER.roll.dur) {
        const v = (PLAYER.roll.dist / PLAYER.roll.dur) * 2 * (1 - this.st / PLAYER.roll.dur);
        this.x = this.clampX(this.x + this.rollDir * v * dt, bounds);
      }
      if (this.st >= PLAYER.roll.dur + PLAYER.roll.recovery) {
        this.state = 'idle';
        this.st = 0;
        if ((this.mods.afterRoll || 0) > 0) this.afterRollPending = true;
        regenAllowed = true;
      } else {
        return;
      }
    }

    if (this.state === 'jump') {
      const J = PLAYER.jump;
      this.st += dt;
      const mv = sign(input.move || 0);
      if (mv !== 0) {
        this.facing = mv;
        this.x = this.clampX(this.x + mv * PLAYER.speed * J.airSpeedMul * dt, bounds);
      }
      const u = Math.min(1, this.st / J.dur);
      this.y = 4 * J.height * u * (1 - u);
      if (this.st >= J.dur) {
        this.state = 'idle';
        this.st = 0;
        this.y = 0;
        regenAllowed = true;
      } else {
        return;
      }
    }

    if (this.state === 'heavyCharge') {
      this.st += dt;
      this.charge = Math.min(1, this.st / PLAYER.heavyMaxCharge);
      if (this.buf.roll > 0) {
        this.buf.roll = 0;
        this.state = 'idle';
        if (this.tryStartRoll(input)) return;
      }
      if (!input.heavyHeld) {
        const ratio = this.charge;
        this.state = 'idle';
        if (!this.startHeavy(ratio)) { this.st = 0; return; }
      } else {
        return;
      }
    }

    if (this.state === 'attack' || this.state === 'heavy') {
      const atk = this.attack;
      const spec = atk.spec;
      const w = this.weapon;
      const reach = spec.reach ?? w.reach;
      const t = this.st;
      const windup = spec.windup;
      const active = spec.active;
      const recovery = spec.recovery;

      // committed lunge during windup (no input can stop it)
      if (t < windup && spec.lunge) {
        const v = spec.lunge / Math.max(0.001, windup);
        const remaining = Math.min(dt, windup - t);
        this.x = this.clampX(this.x + this.facing * v * remaining, bounds);
      }

      // hit fires once, at the start of the active phase
      if (!atk.hitDone && t + dt >= windup && t < windup + active) {
        atk.hitDone = true;
        const afterRoll = this.afterRollPending ? (this.mods.afterRoll || 0) : 0;
        const dmgMul = (1 + (this.mods.dmgMul || 0) / 100) * (1 + afterRoll);
        let dmg;
        if (atk.kind === 'light') dmg = spec.dmg * (1 + (this.mods.lightDmgMul || 0)) * dmgMul;
        else dmg = (spec.dmg + spec.chargeBonus * atk.charged) * (1 + (this.mods.heavyDmgMul || 0)) * dmgMul;
        const finalDmg = Math.max(1, Math.round(dmg));
        if (spec.projectile) {
          const p = spec.projectile;
          emit('spawnProjectile', {
            owner: 'player',
            x: this.x + this.facing * 26,
            y: 34,
            vx: this.facing * p.speed,
            dmg: finalDmg,
            poise: spec.poise,
            kb: spec.kb,
            range: p.range,
            w: p.w,
            h: p.h,
            pierce: !!p.pierce,
            heavy: atk.kind === 'heavy',
            kind: atk.kind,
            step: atk.step,
          });
        } else {
          emit('playerMelee', {
            box: meleeBox(this.x, this.facing, w.hitOffset, reach),
            dmg: finalDmg,
            poise: spec.poise,
            kb: spec.kb,
            kind: atk.kind,
            step: atk.step,
            charged: atk.charged,
            heavy: atk.kind === 'heavy',
            weaponId: this.weaponId,
            x: this.x,
            facing: this.facing,
          });
        }
        this.afterRollPending = false;
      }

      this.st += dt;
      if (this.st >= windup + active + recovery) {
        const step = atk.step;
        const kind = atk.kind;
        this.state = 'idle';
        this.st = 0;
        this.attack = null;
        if (kind === 'light' && step + 1 < w.light.length) {
          this.comboNext = step + 1;
          this.comboTimer = w.comboWindow;
        } else {
          this.comboNext = 0;
          this.comboTimer = 0;
        }
      }
      return;
    }

    // ---- idle / move ----
    regenAllowed = true;
    const move = sign(input.move || 0);
    if (move !== 0) {
      this.facing = move;
      this.x = this.clampX(this.x + move * PLAYER.speed * dt, bounds);
      this.state = 'move';
    } else {
      this.state = 'idle';
    }

    // consume buffered actions (priority: heal, roll, attack, heavy)
    if (this.buf.heal > 0) {
      this.buf.heal = 0;
      if (this.tryStartHeal()) return;
    }
    if (this.buf.roll > 0) {
      this.buf.roll = 0;
      if (this.tryStartRoll(input)) return;
    }
    if (this.buf.jump > 0) {
      this.buf.jump = 0;
      if (this.tryStartJump()) return;
    }
    if (this.buf.attack > 0) {
      this.buf.attack = 0;
      if (this.tryStartLight()) return;
    }
    if (this.buf.heavy > 0) {
      if (!input.heavyHeld) {
        this.buf.heavy = 0;
      } else if (this.stamina >= this.weapon.heavy.cost) {
        this.buf.heavy = 0;
        this.state = 'heavyCharge';
        this.st = 0;
        this.charge = 0;
        emit('heavyChargeStart', { weaponId: this.weaponId });
        return;
      } else {
        this.buf.heavy = 0;
        emit('noStamina');
      }
    }

    this.regen(dt, ctx, regenAllowed);
  }

  regen(dt, ctx, allowed) {
    if (this.dead) return;
    if (allowed && this.staminaDelayTimer <= 0) {
      const base = ctx.enemiesEngaged ? PLAYER.staminaRegen : PLAYER.staminaRegenOutOfCombat;
      const rate = base * (1 + (this.mods.staminaRegenMul || 0));
      this.stamina = Math.min(this.maxStamina, this.stamina + rate * dt);
    }
    const hpRegen = this.mods.regen || 0;
    if (hpRegen > 0 && !ctx.enemiesEngaged && this.state === 'idle' && this.hp > 0) {
      this.hp = Math.min(this.maxHp, this.hp + hpRegen * dt);
    }
  }

  // Active melee hitbox for rendering/debug (null outside the active phase).
  getActiveHitbox() {
    if (this.state !== 'attack' && this.state !== 'heavy') return null;
    if (!this.attack) return null;
    const spec = this.attack.spec;
    if (spec.projectile) return null;
    const t = this.st;
    if (t < spec.windup || t >= spec.windup + spec.active) return null;
    return meleeBox(this.x, this.facing, this.weapon.hitOffset, spec.reach ?? this.weapon.reach);
  }
}
