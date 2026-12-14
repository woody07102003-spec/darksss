// Visual feedback: hit-stop, trauma screen shake, sparks, slash arcs, damage numbers, rings, screen flash.
// World coordinates: x = world px, y = height above ground (up). Renderer converts to screen.

const MAX_PARTS = 260;

function rnd(a, b) {
  return a + Math.random() * (b - a);
}

export class Fx {
  constructor() {
    this.parts = [];
    this.arcs = [];
    this.rings = [];
    this.nums = [];
    this.trauma = 0;
    this.flash = 0;
    this.flashColor = '#fff';
    this.hitstop = 0;
    this.shakeT = 0;
    this.slowmo = 0;
  }

  reset() {
    this.parts.length = 0;
    this.arcs.length = 0;
    this.rings.length = 0;
    this.nums.length = 0;
    this.trauma = 0;
    this.flash = 0;
    this.hitstop = 0;
  }

  addShake(t) {
    this.trauma = Math.min(1, this.trauma + t);
  }

  addFlash(a, color = '#ffffff') {
    this.flash = Math.min(1, Math.max(this.flash, a));
    this.flashColor = color;
  }

  sparks(x, y, n, color, opts = {}) {
    const speed = opts.speed ?? 260;
    for (let i = 0; i < n && this.parts.length < MAX_PARTS; i++) {
      const a = opts.dir !== undefined ? opts.dir + rnd(-0.7, 0.7) : rnd(0, Math.PI * 2);
      const v = rnd(0.35, 1) * speed;
      this.parts.push({
        type: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v + (opts.up ?? 0),
        life: rnd(0.18, 0.45), max: 0.45, size: rnd(1.6, 3.4) * (opts.size ?? 1), color,
        gravity: opts.gravity ?? 520, drag: 0.9,
      });
    }
  }

  embers(x, y, n, color = '#ff9a3c', spread = 60) {
    for (let i = 0; i < n && this.parts.length < MAX_PARTS; i++) {
      this.parts.push({
        type: 'ember', x: x + rnd(-spread, spread), y: y + rnd(0, 30), vx: rnd(-18, 18), vy: rnd(40, 110),
        life: rnd(0.6, 1.4), max: 1.4, size: rnd(1.4, 3), color, gravity: -30, drag: 0.985,
      });
    }
  }

  dust(x, y, n = 6, color = '#9fb4c8') {
    for (let i = 0; i < n && this.parts.length < MAX_PARTS; i++) {
      this.parts.push({
        type: 'dust', x: x + rnd(-10, 10), y: y + rnd(0, 8), vx: rnd(-70, 70), vy: rnd(20, 80),
        life: rnd(0.25, 0.5), max: 0.5, size: rnd(6, 12), color, gravity: 40, drag: 0.92,
      });
    }
  }

  slash(x, y, dir, color, big = false) {
    this.arcs.push({ x, y, dir, t: 0, life: big ? 0.24 : 0.17, color, r: big ? 118 : 88 });
  }

  ring(x, y, color, r = 90, life = 0.3, width = 4) {
    this.rings.push({ x, y, color, r, t: 0, life, width });
  }

  number(x, y, text, color = '#fff', big = false) {
    this.nums.push({ x: x + rnd(-8, 8), y, text: String(text), color, t: 0, life: 0.65, big });
  }

  text(x, y, text, color = '#e6d3a8', big = true) {
    this.nums.push({ x, y, text, color, t: 0, life: 1.1, big, fixed: true });
  }

  /** Translate core events into juice. */
  handle(ev, run, biome) {
    const accent = biome?.accent || '#bfe9f2';
    const accent2 = biome?.accent2 || '#ffb347';
    switch (ev.type) {
      case 'hitEnemy': {
        const y = ev.y ?? 34;
        if (ev.blocked) {
          this.sparks(ev.x, y, 5, '#c2dde2', { speed: 220 });
          this.number(ev.x, y + 16, ev.applied, '#cfe6ea');
          this.hitstop = Math.max(this.hitstop, 0.025);
          this.addShake(0.1);
        } else if (ev.killed) {
          this.sparks(ev.x, y, 18, '#e6c08a', { speed: 380 });
          this.sparks(ev.x, y, 8, '#ffffff', { speed: 300 });
          this.ring(ev.x, y, ev.heavy ? '#ffb347' : '#e6d3a8', ev.heavy ? 96 : 70, 0.28, ev.heavy ? 5 : 3);
          this.number(ev.x, y + 20, ev.applied, ev.ranged ? accent : '#f0e2c4', true);
          this.hitstop = Math.max(this.hitstop, ev.heavy ? 0.1 : 0.07);
          this.addShake(ev.heavy ? 0.45 : 0.32);
          this.addFlash(ev.heavy ? 0.18 : 0.10, '#e8d2ae');
        } else {
          this.sparks(ev.x, y, ev.heavy ? 14 : 7, ev.ranged ? accent : '#e0b070', { speed: ev.heavy ? 380 : 260 });
          this.number(ev.x, y + 16, ev.applied, ev.guardBroken ? '#e07060' : (ev.heavy ? '#ffb347' : '#f2ede0'), ev.heavy);
          this.hitstop = Math.max(this.hitstop, ev.heavy ? 0.08 : 0.04);
          this.addShake(ev.heavy ? 0.32 : 0.16);
          if (ev.guardBroken) { this.ring(ev.x, y, '#d06060', 70, 0.25, 4); this.text(ev.x, y + 46, 'ЗАЩИТА СЛОМАНА', '#e08070'); }
        }
        break;
      }
      case 'guardBlock':
        this.sparks(ev.x, ev.y ?? 34, 4, '#cfe6ea', { speed: 180 });
        break;
      case 'playerHurt': {
        this.sparks(ev.x, 38, 10, '#b85656', { speed: 260 });
        this.number(ev.x, 56, ev.amount, '#d97a7a', true);
        this.addShake(0.38);
        this.addFlash(0.20, '#8a1a22');
        this.hitstop = Math.max(this.hitstop, 0.06);
        break;
      }
      case 'hazardHit':
        this.sparks(ev.x, 18, 8, '#c98a5a', { speed: 220 });
        this.addShake(0.3);
        break;
      case 'pressSlam':
        this.dust(ev.x - ev.w * 0.3, 0, 6); this.dust(ev.x + ev.w * 0.3, 0, 6);
        this.addShake(0.34); this.hitstop = Math.max(this.hitstop, 0.03);
        break;
      case 'enemyKilled': {
        this.sparks(ev.x, 34, 12, '#c7d3d8', { speed: 280, up: 70 });
        this.embers(ev.x, 30, 8, '#b9c7cc', 26);
        const soulTxt = `+${ev.souls ?? ''}`;
        if (ev.souls) this.number(ev.x, 74, soulTxt, '#cfdadd', true);
        break;
      }
      case 'soulsGained':
        break;
      case 'roll':
        this.dust(run.player.x, 2, 6);
        break;
      case 'attackStart':
        if (ev.kind === 'heavy') this.addShake(0.12);
        break;
      case 'playerMelee': {
        const big = ev.kind === 'heavy';
        const y = big ? 46 : 40;
        const x = ev.x + ev.facing * (big ? 44 : 34);
        this.slash(x, y, ev.facing, big ? '#f0e2c0' : accent, big);
        break;
      }
      case 'heal':
        this.ring(run.player.x, 36, '#ffb347', 62, 0.4, 3);
        this.embers(run.player.x, 20, 8, '#ffb347', 18);
        break;
      case 'soulsReclaimed':
        this.ring(ev.x, 24, '#cfdadd', 80, 0.45, 4);
        this.embers(ev.x, 20, 16, '#d3dee0', 26);
        this.text(ev.x, 92, `ДУШИ ВОЗВРАЩЕНЫ +${ev.amount}`, '#dbe6e8');
        break;
      case 'soulsDropped':
        this.ring(ev.x, 16, '#cfdadd', 70, 0.5, 3);
        this.embers(ev.x, 12, 12, '#b9c7cc', 22);
        break;
      case 'bonfireRest':
        this.embers(ev.x ?? run.arena.spawnX, 24, 14, '#ffb347', 18);
        this.ring(ev.x ?? run.arena.spawnX, 20, '#ffb347', 78, 0.5, 3);
        break;
      case 'enemyWindup': {
        if (ev.columns) break;
        const e = run.enemies.find((en) => en.id === ev.id);
        const ey = e ? e.def.bodyH * 0.62 : 40;
        this.ring(ev.x, 10, ev.attack === 'shot' || ev.attack === 'rain' ? '#e0a35a' : '#c95f55', 34, 0.3, 3);
        break;
      }
      case 'rainTelegraph':
        for (const c of ev.columns) {
          this.ring(c, 6, '#e0a35a', 40, 0.4, 3);
        }
        break;
      case 'enemyRain':
        for (const c of ev.columns) {
          this.sparks(c, 10, 14, '#e0904a', { speed: 300, up: 120 });
          this.ring(c, 12, '#ffb347', 56, 0.3, 5);
        }
        this.addShake(0.4);
        this.addFlash(0.13, '#c97a3a');
        break;
      case 'enemyAttackActive':
        if (ev.dash) this.dust(ev.x, 2, 4);
        break;
      case 'bossPhase2':
        this.ring(ev.x, 70, '#ffb347', 220, 0.8, 7);
        this.ring(ev.x, 70, '#e07040', 150, 0.6, 5);
        this.sparks(ev.x, 90, 36, '#f0b060', { speed: 520, up: 120 });
        this.addShake(0.85);
        this.addFlash(0.34, '#b8804a');
        this.hitstop = Math.max(this.hitstop, 0.16);
        this.text(ev.x, 190, 'ГНЕВ ПЕПЛА', '#ffb347');
        break;
      case 'cardChosen':
        this.addFlash(0.12, '#e6d3a8');
        break;
      case 'weaponSwapped':
        this.ring(run.player.x, 36, '#e6d3a8', 70, 0.4, 3);
        break;
      case 'altarOffering':
        this.ring(ev.x, 30, '#cfdadd', 64, 0.4, 3);
        break;
      case 'combatStart':
        if (ev.kind === 'boss') { this.addShake(0.45); this.addFlash(0.16, '#b8804a'); }
        break;
      case 'arenaCleared':
        this.addFlash(0.12, '#fff2d0');
        break;
      case 'biomeCleared':
        this.addShake(0.55); this.addFlash(0.24, '#e6d3a8');
        break;
      default:
        break;
    }
    void accent2;
  }

  update(dt) {
    this.trauma = Math.max(0, this.trauma - dt * 1.5);
    this.flash = Math.max(0, this.flash - dt * 2.6);
    this.hitstop = Math.max(0, this.hitstop - dt);
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.life -= dt;
      if (p.life <= 0) { this.parts.splice(i, 1); continue; }
      p.vy += p.gravity * dt;
      p.vx *= Math.pow(p.drag, dt * 60);
      p.vy *= Math.pow(p.drag, dt * 60);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.type !== 'ember' && p.y < 0) { p.y = 0; p.vy *= -0.35; p.vx *= 0.7; }
    }
    for (let i = this.arcs.length - 1; i >= 0; i--) {
      this.arcs[i].t += dt;
      if (this.arcs[i].t >= this.arcs[i].life) this.arcs.splice(i, 1);
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      this.rings[i].t += dt;
      if (this.rings[i].t >= this.rings[i].life) this.rings.splice(i, 1);
    }
    for (let i = this.nums.length - 1; i >= 0; i--) {
      this.nums[i].t += dt;
      if (this.nums[i].t >= this.nums[i].life) this.nums.splice(i, 1);
    }
  }

  shake() {
    const a = this.trauma * this.trauma;
    const t = performance.now() * 0.001;
    return {
      x: Math.sin(t * 61.3) * 9 * a + Math.sin(t * 37.1) * 4 * a,
      y: Math.cos(t * 53.7) * 7 * a + Math.cos(t * 29.3) * 3 * a,
    };
  }

  /** Draw world-space effects. toScreen(x, yHeight) → [sx, sy]; s = scale factor for sizes. */
  draw(ctx, toScreen, vis) {
    // ground rings
    for (const r of this.rings) {
      const u = r.t / r.life;
      const [sx, sy] = toScreen(r.x, 0);
      const rad = r.r * (0.35 + 0.65 * u);
      ctx.save();
      ctx.globalAlpha = (1 - u) * 0.9;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = Math.max(1, r.width * (1 - u * 0.5));
      ctx.beginPath();
      ctx.ellipse(sx, sy - r.r * 0.12, rad, rad * 0.42, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    // slash arcs
    for (const a of this.arcs) {
      const u = a.t / a.life;
      const [sx, sy] = toScreen(a.x, a.y);
      const sweep = Math.PI * 0.95;
      const start = (a.dir > 0 ? -1.15 : Math.PI - sweep + 1.15) + (a.dir > 0 ? -0.2 : 0.2) * u;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = (1 - u) * 0.95;
      const grad = ctx.createRadialGradient(0, 0, a.r * 0.35, 0, 0, a.r * 1.08);
      grad.addColorStop(0, 'rgba(255,255,255,0)');
      grad.addColorStop(0.72, 'rgba(255,255,255,0.10)');
      grad.addColorStop(0.93, a.color);
      grad.addColorStop(1, 'rgba(255,255,255,0.0)');
      ctx.strokeStyle = grad;
      ctx.lineCap = 'round';
      ctx.lineWidth = (a.r * 0.24) * (1 - u * 0.4);
      ctx.beginPath();
      if (a.dir > 0) ctx.arc(0, 0, a.r * 0.92, -1.25 + u * 0.7, 0.55 + u * 0.7);
      else ctx.arc(0, 0, a.r * 0.92, Math.PI - 0.55 - u * 0.7, Math.PI + 1.25 - u * 0.7);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = Math.max(1.2, a.r * 0.035);
      ctx.beginPath();
      if (a.dir > 0) ctx.arc(0, 0, a.r * 0.96, -0.95 + u * 0.6, 0.35 + u * 0.6);
      else ctx.arc(0, 0, a.r * 0.96, Math.PI - 0.35 - u * 0.6, Math.PI + 0.95 - u * 0.6);
      ctx.stroke();
      ctx.restore();
      void start;
    }
    // particles
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const p of this.parts) {
      const [sx, sy] = toScreen(p.x, p.y);
      if (sx < -60 || sx > vis.W + 60) continue;
      const u = p.life / p.max;
      ctx.globalAlpha = Math.max(0, Math.min(1, u * 1.4));
      if (p.type === 'dust') {
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = u * 0.35;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(sx, sy, p.size * (1.3 - u * 0.5), 0, Math.PI * 2);
        ctx.fill();
        ctx.globalCompositeOperation = 'lighter';
      } else if (p.type === 'ember') {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(sx, sy, p.size * u, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.size * 0.8;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx - p.vx * 0.028, sy - p.vy * 0.028);
        ctx.stroke();
      }
    }
    ctx.restore();
    // numbers / texts
    for (const n of this.nums) {
      const u = n.t / n.life;
      const [sx, sy] = toScreen(n.x, n.y);
      const rise = n.fixed ? u * 14 : u * 34;
      ctx.save();
      ctx.globalAlpha = u < 0.75 ? 1 : (1 - u) / 0.25;
      ctx.font = `italic 800 ${n.big ? 19 : 14}px "Arial Narrow", "Roboto Condensed", Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(4,6,10,0.9)';
      ctx.fillStyle = n.color;
      ctx.strokeText(n.text, sx, sy - rise);
      ctx.fillText(n.text, sx, sy - rise);
      ctx.restore();
    }
  }
}
