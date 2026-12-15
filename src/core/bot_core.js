// Deterministic bot policy for headless balance simulations (and a demo/attract mode).
// Reads Run state, returns an input snapshot for Run.step(dt, input).
import { hazardState } from './run_core.js';
import { upgradeCost, buyUpgrade, unlockWeapon, itemCost, buyOrUpgrade, equipItem } from './meta_core.js';
import { UPGRADES, WEAPONS, EQUIPMENT, EQUIP_SLOTS } from './data_core.js';

const CARD_PRIORITY = [
  'flask', 'vigor', 'sharp', 'heavy_hand', 'iron_skin', 'adrenaline', 'blood_rite', 'quick_roll',
  'executioner', 'endurance', 'soul_harvest', 'momentum', 'thorns', 'ember_blood',
];

export class Bot {
  constructor() {
    this.key = null;
    this.standTimer = 0;
    this.chargeT = 0;
    this.turnLock = -1;
    this.cardPicks = [];
  }

  chooseCard(run) {
    const cards = run.cardOffer.cards;
    let best = 0;
    let bestScore = -1;
    for (let i = 0; i < cards.length; i++) {
      const id = cards[i];
      let score = CARD_PRIORITY.length - CARD_PRIORITY.indexOf(id);
      if (id === 'flask' && run.player.maxFlasks >= 4) score = 0;
      if (id === 'heavy_hand' && run.player.weaponId === 'ash_repeater') score += 3;
      if (id === 'vigor' && run.player.maxHp >= 160) score -= 4;
      if (score > bestScore) { bestScore = score; best = i; }
    }
    this.cardPicks.push(cards[best]);
    return best;
  }

  think(run, dt) {
    let inp = this._thinkRaw(run, dt);
    inp = this.crossSpikes(run, inp);
    inp = this.holdAtSpikeEdge(run, inp);
    return inp;
  }

  // Never wander into a spike bed unless the target is on the far side: the enemy walks to us instead.
  holdAtSpikeEdge(run, inp) {
    if (!inp.move || inp.roll) return inp;
    const p = run.player;
    const enemies = run.enemies.filter((e) => e.alive);
    if (!enemies.length) return inp;
    let near = enemies[0];
    for (const e of enemies) if (Math.abs(e.x - p.x) < Math.abs(near.x - p.x)) near = e;
    for (const h of run.arena.hazards) {
      if (h.type !== 'spikes') continue;
      if (inp.move > 0 && p.x < h.x && p.x >= h.x - 30) {
        const next = p.x + 2.76;
        if (!(near.x > h.x + 4) && next > h.x - 16) return { ...inp, move: 0 };
      }
      if (inp.move < 0 && p.x > h.x + h.w && p.x <= h.x + h.w + 30) {
        const next = p.x - 2.76;
        if (!(near.x < h.x + h.w - 4) && next < h.x + h.w + 16) return { ...inp, move: 0 };
      }
    }
    return inp;
  }

  // If the bot decided to walk across a spike bed, roll instead: i-frames carry it over narrower beds.
  crossSpikes(run, inp) {
    const p = run.player;
    if (inp.roll || inp.move === 0 || inp.attack || inp.heal || inp.heavy) return inp;
    if (p.state !== 'idle' && p.state !== 'move') return inp;
    const rollCost = Math.max(5, 20 + (p.mods.rollCost || 0));
    if (p.stamina < rollCost) return inp;
    for (const h of run.arena.hazards) {
      if (h.type !== 'spikes') continue;
      // start as late as possible so the roll lands past the far edge
      const aheadRight = inp.move > 0 && p.x <= h.x - 26 && p.x > h.x - 32;
      const aheadLeft = inp.move < 0 && p.x >= h.x + h.w + 26 && p.x < h.x + h.w + 32;
      if (aheadRight || aheadLeft) { inp.roll = true; break; }
    }
    return inp;
  }

  _thinkRaw(run, dt) {
    const inp = { move: 0, attack: false, attackHeld: false, heavy: false, heavyHeld: false, roll: false, heal: false, jump: false };
    const p = run.player;
    if (p.dead || ['dying', 'runOver', 'victory', 'card'].includes(run.phase)) return inp;
    const arenaKey = `${run.biomeIndex}:${run.arenaIndex}`;
    if (arenaKey !== this.key) {
      this.key = arenaKey;
      this.standTimer = 0.85; // pause on the bonfire: rest + checkpoint
      this.chargeT = 0;
    }

    const enemies = run.enemies.filter((e) => e.alive);

    // --- out of combat: rest on arrival, then walk right ---
    if (enemies.length === 0) {
      if (this.standTimer > 0) { this.standTimer -= dt; return inp; }
      inp.move = 1;
      return inp;
    }

    // --- target selection ---
    let nearest = enemies[0];
    let nd = Math.abs(nearest.x - p.x);
    for (const e of enemies) {
      const d = Math.abs(e.x - p.x);
      if (d < nd) { nd = d; nearest = e; }
    }
    const w = p.weapon;
    const rollCost = Math.max(5, 20 + (p.mods.rollCost || 0));
    const healThreshold = 0.45;

    // --- threat detection (dodge by rolling with i-frames) ---
    let threat = null;
    let rainDodge = null;
    let anyWindupNear = false;
    for (const e of enemies) {
      if (e.state !== 'windup' || !e.attack) continue;
      const spec = e.attack.spec;
      const dx = e.x - p.x;
      const dist = Math.abs(dx);
      const tHit = spec.windup - e.st;
      if (spec.rain) {
        const cols = e.attack.columns || [];
        if (cols.length) {
          // safe spot: the middle of the widest gap between strike columns (columns are 90 apart, radius 34)
          let bestGap = cols[0] - 70;
          let bestCost = Math.abs(bestGap - p.x);
          for (let i = 0; i < cols.length - 1; i++) {
            const gap = (cols[i] + cols[i + 1]) / 2;
            const c = Math.abs(gap - p.x);
            if (c < bestCost) { bestCost = c; bestGap = gap; }
          }
          const rightGap = cols[cols.length - 1] + 70;
          if (Math.abs(rightGap - p.x) < bestCost) bestGap = rightGap;
          rainDodge = bestGap;
        }
        continue;
      }
      const reach = (spec.reach || 0) + (spec.lunge || 0) + (spec.dash ? spec.dash * spec.active : 0) + 18;
      if (dist <= reach + 24 && tHit >= 0.0 && tHit <= 0.17) {
        if (!threat || tHit < threat.tHit) threat = { enemy: e, dir: dx >= 0 ? 1 : -1, tHit };
      }
      if (dist <= reach + 90 && tHit < 0.6) anyWindupNear = true;
    }
    let incoming = null;
    for (const pr of run.projectiles) {
      if (pr.owner !== 'enemy' || pr.dead) continue;
      const dx = p.x - pr.x;
      if (Math.sign(dx) === Math.sign(pr.vx) && Math.abs(dx) <= 140 && Math.abs(dx) > 4) { incoming = pr; break; }
    }
    const canRoll = (p.state === 'idle' || p.state === 'move' || p.state === 'heavyCharge') && p.stamina >= rollCost;
    if ((threat || incoming) && canRoll) {
      inp.roll = true;
      // roll through the attack toward the attacker (or through the bolt toward its origin)
      let rollMove = threat ? threat.dir : -(Math.sign(incoming.vx) || 1);
      // surrounded by several enemies: roll away instead of into another windup
      const closeCount = enemies.filter((e) => Math.abs(e.x - p.x) < 135).length;
      if (threat && closeCount >= 2) {
        const away = -threat.dir;
        const b = run.arena;
        const nx = p.x + away * 132;
        if (nx > 40 && nx < b.width - 100) rollMove = away;
      }
      inp.move = rollMove;
      this.chargeT = 0;
      return inp;
    }

    // --- rain: step into the gap between columns ---
    if (rainDodge !== null) {
      const d = rainDodge - p.x;
      if (Math.abs(d) > 5) { inp.move = Math.sign(d); return inp; }
    }

    // --- heal when safe ---
    if (p.state === 'heal') return inp;
    const inSpikeZone = run.arena.hazards.some((h) => h.type === 'spikes' && p.x > h.x - 8 && p.x < h.x + h.w + 8);
    const recLeft = nearest.attack && nearest.state === 'recovery' ? nearest.attack.spec.recovery - nearest.st : 0;
    // the flask takes 0.8s: need an enemy window at least that long (recovery + cooldown + next windup)
    const safeWindow = nd > 190 || nearest.state === 'stagger' || recLeft > 0.34
      || (nearest.state === 'idle' && nearest.cooldown > 0.42);
    const healSafe = !threat && !incoming && !anyWindupNear && safeWindow && !inSpikeZone;
    if (p.hp <= p.maxHp * healThreshold && p.flasks > 0 && (p.state === 'idle' || p.state === 'move') && healSafe) {
      inp.heal = true;
      return inp;
    }

    // an enemy is about to swing into our hitbox: stop starting new attacks, wait to roll
    const dangerSoon = enemies.some((e) => {
      if (e.state !== 'windup' || !e.attack || e.attack.spec.rain) return false;
      const s = e.attack.spec;
      const r = (s.reach || 0) + (s.lunge || 0) + (s.dash ? s.dash * s.active : 0) + 22;
      return Math.abs(e.x - p.x) <= r + 34 && (s.windup - e.st) <= 0.5;
    });

    // --- heavy charge handling ---
    if (p.state === 'heavyCharge') {
      this.chargeT += dt;
      // quick punish only: release as soon as the swing can connect with a staggered target
      const release = this.chargeT >= 0.1;
      inp.heavyHeld = !release;
      return inp;
    }

    const dx = nearest.x - p.x;
    const dist = Math.abs(dx);
    const dir = dx >= 0 ? 1 : -1;
    const idleLike = p.state === 'idle' || p.state === 'move';

    // --- hazards: roll through saws / slamming presses using i-frames ---
    let sawIncoming = 0; // -1: saw on the left, +1: saw on the right
    if (idleLike) {
      for (const h of run.arena.hazards) {
        const st = hazardState(h, run.arenaTime);
        if (h.type === 'saw') {
          const side = st.x >= p.x ? 1 : -1;
          const gap = Math.abs(st.x - p.x);
          const vel = hazardState(h, run.arenaTime + 0.03).x - st.x;
          const approaching = Math.sign(vel) === -side && Math.abs(vel) > 0.05;
          const trig = approaching ? h.r + 58 : h.r + 26;
          if (gap < trig) {
            if (p.stamina >= rollCost) { inp.roll = true; inp.move = dir; return inp; }
            sawIncoming = side;
            inp.move = -side;
            return inp;
          }
        } else if (h.type === 'press') {
          const cx = h.x + h.w / 2;
          if (Math.abs(p.x - cx) < h.w / 2 + 16 && st.u >= 0.12 && st.u < 0.33) {
            if (p.stamina >= rollCost) { inp.roll = true; inp.move = dir; return inp; }
            inp.move = p.x < cx ? -1 : 1;
            return inp;
          }
        }
      }
    }

    // --- spikes: never stand or fight inside a spike bed; step out toward the target side ---
    let inSpikes = null;
    for (const h of run.arena.hazards) {
      if (h.type === 'spikes' && p.x > h.x - 7 && p.x < h.x + h.w + 7) inSpikes = h;
    }
    if (inSpikes) {
      if (idleLike) {
        const leftExit = inSpikes.x - 24;
        const rightExit = inSpikes.x + inSpikes.w + 24;
        let exitX;
        if (nearest.x > inSpikes.x + inSpikes.w) exitX = rightExit;
        else if (nearest.x < inSpikes.x) exitX = leftExit;
        else exitX = p.x < inSpikes.x + inSpikes.w / 2 ? leftExit : rightExit;
        inp.move = Math.sign(exitX - p.x) || 1;
        return inp;
      }
      return inp; // committed mid-swing: finish it, then leave
    }

    // --- heavy attack: punish a stagger with a quick heavy swing (no long charge) ---
    const wantHeavy = nearest.state === 'stagger' && dist <= (w.heavyReach || w.reach) + 16 && !w.heavy.projectile && !dangerSoon;
    if (wantHeavy && idleLike && p.facing === dir && p.stamina >= w.heavy.cost) {
      inp.heavy = true;
      inp.heavyHeld = true;
      this.chargeT = 0;
      return inp;
    }

    const ranged = w.archetype === 'ranged';
    const lightCost = w.light[p.comboNext % w.light.length].cost;

    if (ranged) {
      if (dist < 150) { inp.move = -dir; return inp; }
      if (dist > 330) { inp.move = dir; return inp; }
      if (idleLike && p.facing !== dir) { inp.move = dir; return inp; }
      if (p.stamina >= lightCost && idleLike) { inp.attack = true; return inp; }
      return inp;
    }

    // melee: stand at a comfortable distance, but never at a spike bed (the lunge must stay outside it)
    const desired = Math.max(46, Math.min(w.reach - 14, nearest.def.bodyW * 0.5 + 44));
    const lungeMax = Math.max(...w.light.map((s) => s.lunge || 0), w.heavy.lunge || 0);
    const margin = lungeMax + 26; // lunge + turn drift + hit-zone half width + slack
    const standX = nearest.x - dir * desired;
    const toStand = standX - p.x;

    // would the full committed duration of the next light swing end before the next enemy blow lands?
    const nextSpec = w.light[p.comboNext % w.light.length];
    const nextDur = nextSpec.windup + nextSpec.active + nextSpec.recovery;
    const windupSafeFlag = !enemies.some((e) => {
      if (e.state !== 'windup' || !e.attack || e.attack.spec.rain) return false;
      const s = e.attack.spec;
      const r = (s.reach || 0) + (s.lunge || 0) + (s.dash ? s.dash * s.active : 0) + 22;
      return Math.abs(e.x - p.x) <= r + 34 && (s.windup - e.st) < nextDur + 0.07;
    });

    // punish window: we are behind a guard, or it is recovering/staggered — swing without re-positioning
    const behindGuard = !!nearest.def.guard && (p.x - nearest.x) * nearest.facing <= 0;
    const punishWindow = nearest.state === 'stagger' || nearest.state === 'recovery' || behindGuard;
    if (idleLike && punishWindow && dist <= w.reach + 26) {
      if (p.facing !== dir) { this.turnLock = run.time + 0.1; inp.move = dir; return inp; }
      if (dist <= w.reach + 12 && p.stamina >= lightCost + rollCost - 2) {
        // spike-safe lunge check
        let unsafe = false;
        for (const h of run.arena.hazards) {
          if (h.type !== 'spikes') continue;
          const lo = h.x - 7; const hi = h.x + h.w + 7;
          const after = p.x + dir * (lungeMax + 6);
          if ((p.x > lo && p.x < hi) || (after > lo && after < hi)) unsafe = true;
        }
        if (!unsafe && windupSafeFlag) { inp.attack = true; return inp; }
      }
    }

    // sentinel-style guards: frontal light hits are wasted — hold position facing it and wait for the swing
    // (the threat logic above rolls through the windup; the punish window then backstabs from behind)
    const guardUp = !!nearest.def.guard && (p.x - nearest.x) * nearest.facing > 0
      && !(nearest.state === 'recovery' || nearest.state === 'stagger');
    if (guardUp) {
      // keep spacing/turning logic alive, but never open a frontal swing into the guard
      if (Math.abs(toStand) > 3 && run.time >= this.turnLock) { inp.move = Math.sign(toStand); return inp; }
      if (idleLike && p.facing !== dir) { this.turnLock = run.time + 0.1; inp.move = dir; return inp; }
      return inp;
    }

    if (Math.abs(toStand) > 3 && run.time >= this.turnLock) {
      inp.move = Math.sign(toStand);
      return inp;
    }
    // turning drifts a couple of px: lock the spacing correction briefly so it cannot oscillate
    if (idleLike && p.facing !== dir) {
      this.turnLock = run.time + 0.2;
      inp.move = dir;
      return inp;
    }
    if (dist > w.reach + 12) return inp; // wait at the edge: the enemy walks into reach

    // final guard: if the lunge could touch a spike bed, hold a safer stand-off
    for (const h of run.arena.hazards) {
      if (h.type !== 'spikes') continue;
      const lo = h.x - 7;
      const hi = h.x + h.w + 7;
      const after = p.x + dir * (lungeMax + 6);
      if ((p.x > lo && p.x < hi) || (after > lo && after < hi)) {
        const safeX = p.x < h.x + h.w / 2 ? h.x - margin : h.x + h.w + margin;
        if (Math.abs(safeX - p.x) > 4) inp.move = Math.sign(safeX - p.x);
        return inp;
      }
    }

    // stamina discipline: keep enough in reserve to roll out of the next telegraph
    const reserve = rollCost; // always keep one roll in the tank
    if (p.stamina >= lightCost + reserve) {
      if (idleLike && windupSafeFlag) inp.attack = true;
      return inp;
    }
    // winded: step back out of the enemy's reach to recover stamina (but not into a wall or spikes)
    const backDist = Math.max(desired + 30, nearest.def.reach + 55);
    let back = Math.min(Math.max(nearest.x + dir * backDist, 50), run.arena.width - 100);
    for (const h of run.arena.hazards) {
      if (h.type !== 'spikes') continue;
      if (back > h.x - 20 && back < h.x + h.w + 20) {
        back = p.x <= h.x ? Math.min(back, h.x - 26) : Math.max(back, h.x + h.w + 26);
      }
    }
    if (Math.abs(back - p.x) > 8) {
      inp.move = Math.sign(back - p.x);
      return inp;
    }
    // cornered: fight with what is left rather than pushing into the wall
    if (p.stamina >= lightCost) inp.attack = true;
    return inp;
  }
}

// Greedy meta spending for the campaign simulation (ashes -> upgrades / equipment / weapons).
export function autoSpend(meta, { weaponGoal = null } = {}) {
  const bought = [];
  if (weaponGoal && !(meta.equipmentLevels?.[weaponGoal] >= 1) && WEAPONS[weaponGoal]) {
    const r = unlockWeapon(meta, weaponGoal);
    if (r.ok) bought.push(`weapon:${weaponGoal}`);
  }
  const spendUpgrades = (ids) => {
    for (const id of ids) {
      for (;;) {
        const cost = upgradeCost(meta, id);
        if (cost === null || meta.ashes < cost) break;
        const r = buyUpgrade(meta, id);
        if (!r.ok) break;
        bought.push(`${id}:${r.level}`);
      }
    }
  };
  spendUpgrades(['ember', 'flask']);
  // Forge: buy/upgrade gear in a stable priority order, then equip the best owned item per slot.
  const eqOrder = [
    'iron_plate', 'ember_blade', 'ash_cloak', 'ember_charm',
    'soul_locket', 'bulwark', 'grave_cleaver', 'ashen_sigil', 'ash_repeater',
  ];
  for (const id of eqOrder) {
    for (;;) {
      const cost = itemCost(meta, id);
      if (cost === null || meta.ashes < cost) break;
      const r = buyOrUpgrade(meta, id);
      if (!r.ok) break;
      bought.push(`equip:${id}:${r.level}`);
    }
  }
  spendUpgrades(['hp', 'stamina', 'edge']);
  // Equip the highest-level owned item per slot (armour ties go to the heavier plate; others keep the starter).
  for (const slot of EQUIP_SLOTS) {
    let best = meta.equipment?.[slot];
    let bestLvl = meta.equipmentLevels?.[best] || 0;
    for (const id of Object.keys(EQUIPMENT)) {
      const it = EQUIPMENT[id];
      if (it.slot !== slot) continue;
      const lvl = meta.equipmentLevels?.[id] || 0;
      const heavier = slot === 'armor' && lvl >= 1 && lvl === bestLvl
        && (it.base?.armor || 0) > (EQUIPMENT[best]?.base?.armor || 0);
      if (lvl > bestLvl || heavier) { best = id; bestLvl = lvl; }
    }
    if (best && meta.equipment[slot] !== best) {
      equipItem(meta, best);
      bought.push(`worn:${best}`);
    }
  }
  return bought;
}

export { UPGRADES };
