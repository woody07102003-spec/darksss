// Canvas 2D renderer: procedural parallax backgrounds per biome, ground/platforms, hazards, bonfire/altar/chest/stain,
// Blender sprites (hero, enemies, miniboss, boss), projectiles, telegraphs. No gameplay logic here.
import { hazardState } from './core/run_core.js';
import { PLAYER } from './core/data_core.js';
import { Rng } from './core/rng_core.js';

const TAU = Math.PI * 2;
const ENEMY_HALO = { husk: '255,110,50', sentinel: '255,70,120', spitter: '80,255,120', hound: '255,80,200', warden: '180,110,255', boss: '170,100,255' };

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function easeOut(u) { return 1 - (1 - u) * (1 - u); }

export class Renderer {
  constructor(canvas, sprites) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.sprites = sprites;
    this.W = 844;
    this.H = 390;
    this.dpr = 1;
    this.groundY = 306;
    this.camX = 0;
    this.camInit = false;
    this.bg = new Map();
    this.lastKey = null;
    this.emberTimer = 0;
    this.time = 0;
    this.resize();
  }

  resize() {
    const W = Math.max(320, window.innerWidth || 844);
    const H = Math.max(240, window.innerHeight || 390);
    let dpr = Math.min(3, window.devicePixelRatio || 1);
    if (W * H * dpr * dpr > 2.6e6) dpr = Math.max(1, Math.sqrt(2.6e6 / (W * H)));
    this.W = W;
    this.H = H;
    this.dpr = dpr;
    this.canvas.width = Math.round(W * dpr);
    this.canvas.height = Math.round(H * dpr);
    this.canvas.style.width = `${W}px`;
    this.canvas.style.height = `${H}px`;
    this.groundY = Math.round(H * 0.785);
    this.bg.clear();
    if (this.lastBiome) this.bg.set(this.lastBiome, this.buildBackground(this.lastBiome));
  }

  // ------------------------------------------------------------------ procedural backgrounds
  makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  buildBackground(def) {
    const W = this.W;
    const H = this.H;
    const groundY = this.groundY;
    const rng = new Rng(`bg:${def.key}:${W}x${H}`);
    const [c0, c1, c2] = def.bg;

    // ---- far wall: gradient + distant industrial mass + light shafts ----
    const farW = Math.max(1280, W + 400);
    const far = this.makeCanvas(farW, H);
    const f = far.getContext('2d');
    const g = f.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, c0);
    g.addColorStop(0.55, c1);
    g.addColorStop(1, c2);
    f.fillStyle = g;
    f.fillRect(0, 0, farW, H);
    // distant glow source (furnace / core / neon haze)
    for (let i = 0; i < 3; i++) {
      const gx = rng.range(100, farW - 100);
      const gy = rng.range(H * 0.25, groundY * 0.8);
      const rad = rng.range(140, 300);
      const rg = f.createRadialGradient(gx, gy, 0, gx, gy, rad);
      rg.addColorStop(0, `${def.fog}cc`);
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      f.fillStyle = rg;
      f.fillRect(gx - rad, gy - rad, rad * 2, rad * 2);
    }
    // far factory silhouettes: blocks, chimneys, tanks, pipes
    let x = -40;
    while (x < farW + 40) {
      const bw = rng.range(70, 190);
      const bh = rng.range(50, 150);
      const by = groundY - bh - rng.range(0, 40);
      f.fillStyle = 'rgba(3,7,12,0.55)';
      f.fillRect(x, by, bw, bh + 80);
      if (rng.chance(0.5)) {
        // chimney
        const cw = rng.range(12, 24);
        const ch = rng.range(40, 110);
        f.fillRect(x + bw * rng.range(0.2, 0.7), by - ch, cw, ch);
        f.fillStyle = 'rgba(255,255,255,0.04)';
        f.fillRect(x + bw * 0.3, by - ch, cw * 0.4, ch);
      }
      if (rng.chance(0.45)) {
        // lit window grid
        f.fillStyle = `${def.accent}22`;
        const cols = Math.floor(bw / 16);
        for (let wy = 0; wy < 3; wy++) {
          for (let wx = 0; wx < cols; wx++) {
            if (rng.chance(0.45)) f.fillRect(x + 8 + wx * 16, by + 12 + wy * 18, 7, 9);
          }
        }
      }
      x += bw + rng.range(8, 60);
    }
    // big horizontal pipe runs
    for (let i = 0; i < 3; i++) {
      const py = rng.range(H * 0.12, groundY * 0.8);
      const ph = rng.range(8, 20);
      f.fillStyle = 'rgba(2,5,9,0.5)';
      f.fillRect(0, py, farW, ph);
      f.fillStyle = 'rgba(255,255,255,0.035)';
      f.fillRect(0, py, farW, 2);
      for (let jx = rng.range(60, 200); jx < farW; jx += rng.range(180, 380)) {
        f.fillStyle = 'rgba(2,5,9,0.8)';
        f.fillRect(jx, py - 4, 10, ph + 8);
      }
    }
    // diagonal light shafts
    for (let i = 0; i < 4; i++) {
      const sx = rng.range(0, farW);
      const sw = rng.range(40, 110);
      const sg = f.createLinearGradient(sx, 0, sx + sw * 0.6, groundY);
      sg.addColorStop(0, `${def.glow}18`);
      sg.addColorStop(1, 'rgba(0,0,0,0)');
      f.fillStyle = sg;
      f.beginPath();
      f.moveTo(sx, 0);
      f.lineTo(sx + sw, 0);
      f.lineTo(sx + sw * 0.5 + 90, groundY);
      f.lineTo(sx - 30, groundY);
      f.closePath();
      f.fill();
    }

    // ---- mid layer: trusses, columns, catwalks, cables, neon signs, hanging lamps ----
    const midW = Math.max(1100, W + 300);
    const mid = this.makeCanvas(midW, H);
    const m = mid.getContext('2d');
    // vertical columns with gantries
    for (let cx = rng.range(60, 220); cx < midW; cx += rng.range(180, 320)) {
      const cw = rng.range(14, 30);
      const col = m.createLinearGradient(cx, 0, cx + cw, 0);
      col.addColorStop(0, 'rgba(5,9,14,0.92)');
      col.addColorStop(0.5, 'rgba(10,16,24,0.92)');
      col.addColorStop(1, 'rgba(4,7,11,0.92)');
      m.fillStyle = col;
      m.fillRect(cx, 0, cw, groundY);
      // truss X bracing
      m.strokeStyle = 'rgba(8,13,19,0.85)';
      m.lineWidth = 2;
      for (let y = 20; y < groundY - 20; y += 46) {
        m.beginPath();
        m.moveTo(cx, y); m.lineTo(cx + cw, y + 46);
        m.moveTo(cx + cw, y); m.lineTo(cx, y + 46);
        m.stroke();
      }
      // hazard stripe base
      m.fillStyle = 'rgba(255,190,40,0.14)';
      m.fillRect(cx - 2, groundY - 26, cw + 4, 8);
    }
    // overhead truss
    m.strokeStyle = 'rgba(6,11,17,0.9)';
    m.lineWidth = 3;
    m.beginPath(); m.moveTo(0, 26); m.lineTo(midW, 26); m.stroke();
    m.lineWidth = 1.5;
    for (let tx = 0; tx < midW; tx += 36) {
      m.beginPath(); m.moveTo(tx, 14); m.lineTo(tx + 18, 26); m.lineTo(tx + 36, 14); m.stroke();
    }
    // catwalks (mid-level ledges)
    for (let i = 0; i < 3; i++) {
      const cwx = rng.range(40, midW - 260);
      const cwy = rng.range(groundY * 0.35, groundY * 0.62);
      const cww = rng.range(140, 260);
      m.fillStyle = 'rgba(5,9,14,0.88)';
      m.fillRect(cwx, cwy, cww, 8);
      m.strokeStyle = 'rgba(8,14,20,0.9)';
      m.lineWidth = 1.5;
      for (let rx = cwx; rx < cwx + cww; rx += 14) { m.beginPath(); m.moveTo(rx, cwy); m.lineTo(rx, cwy - 20); m.stroke(); }
      m.beginPath(); m.moveTo(cwx, cwy - 20); m.lineTo(cwx + cww, cwy - 20); m.stroke();
      // supports
      m.beginPath(); m.moveTo(cwx + 10, cwy + 8); m.lineTo(cwx + 34, cwy + 46); m.moveTo(cwx + 34, cwy + 46); m.lineTo(cwx + 58, cwy + 8); m.stroke();
    }
    // hanging chains + lamps
    for (let i = 0; i < 6; i++) {
      const lx = rng.range(40, midW - 40);
      const drop = rng.range(40, 150);
      const isLamp = rng.chance(0.6);
      m.strokeStyle = 'rgba(9,14,20,0.9)';
      m.lineWidth = 2;
      m.beginPath(); m.moveTo(lx, 26); m.lineTo(lx, 26 + drop); m.stroke();
      if (isLamp) {
        const col = rng.chance(0.5) ? def.accent : def.accent2;
        const lg = m.createRadialGradient(lx, 30 + drop, 0, lx, 30 + drop, 46);
        lg.addColorStop(0, `${col}cc`);
        lg.addColorStop(0.25, `${col}55`);
        lg.addColorStop(1, 'rgba(0,0,0,0)');
        m.fillStyle = lg;
        m.beginPath(); m.arc(lx, 30 + drop, 46, 0, TAU); m.fill();
        m.fillStyle = '#0a1016';
        m.beginPath(); m.moveTo(lx - 14, 30 + drop); m.lineTo(lx + 14, 30 + drop); m.lineTo(lx + 8, 16 + drop); m.lineTo(lx - 8, 16 + drop); m.closePath(); m.fill();
        m.fillStyle = col;
        m.fillRect(lx - 9, 28 + drop, 18, 4);
      }
    }
    // neon signs / rune bars
    for (let i = 0; i < 4; i++) {
      const sx = rng.range(60, midW - 160);
      const sy = rng.range(40, groundY * 0.55);
      const col = rng.chance(0.5) ? def.accent : def.accent2;
      const sw = rng.range(40, 110);
      const sv = rng.chance(0.5);
      m.save();
      m.globalAlpha = 0.72;
      m.shadowColor = col;
      m.shadowBlur = 12;
      m.strokeStyle = col;
      m.lineWidth = 2.5;
      if (sv) { m.strokeRect(sx, sy, 26, 70); m.beginPath(); m.moveTo(sx + 7, sy + 14); m.lineTo(sx + 19, sy + 14); m.moveTo(sx + 13, sy + 20); m.lineTo(sx + 13, sy + 56); m.moveTo(sx + 7, sy + 44); m.lineTo(sx + 19, sy + 44); m.stroke(); }
      else { m.beginPath(); m.moveTo(sx, sy); m.lineTo(sx + sw, sy); m.moveTo(sx + 8, sy + 12); m.lineTo(sx + sw * 0.7, sy + 12); m.stroke(); }
      m.restore();
    }
    // cables
    m.strokeStyle = 'rgba(4,8,12,0.85)';
    m.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      const x0 = rng.range(0, midW);
      const x1 = x0 + rng.range(160, 420);
      const y0 = rng.range(26, 80);
      const sag = rng.range(30, 90);
      m.beginPath(); m.moveTo(x0, y0); m.quadraticCurveTo((x0 + x1) / 2, y0 + sag, x1, rng.range(26, 80)); m.stroke();
    }
    return { far, farW, mid, midW };
  }

  getBg(def) {
    if (this.lastBiome !== def.key) {
      this.lastBiome = def.key;
      if (!this.bg.has(def.key)) this.bg.set(def.key, this.buildBackground(def));
    }
    return this.bg.get(def.key);
  }

  // ------------------------------------------------------------------ main draw
  draw(run, fx, time, dtReal = 0.016) {
    const ctx = this.ctx;
    const W = this.W;
    const H = this.H;
    this.time = time;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;

    const def = run.biomeDef;
    const arena = run.arena;
    const p = run.player;
    const groundY = this.groundY;

    // --- camera ---
    const arenaKey = `${run.biomeIndex}:${run.arenaIndex}`;
    const target = clamp(p.x - W * 0.4, 0, Math.max(0, arena.width - W));
    if (!this.camInit || arenaKey !== this.lastKey || Math.abs(target - this.camX) > W * 0.8) {
      this.camX = arenaKey !== this.lastKey || !this.camInit
        ? target
        : this.camX + clamp(target - this.camX, -W * 0.8, W * 0.8);
      this.lastKey = arenaKey;
      this.camInit = true;
    } else {
      this.camX += (target - this.camX) * (1 - Math.exp(-6 * dtReal));
    }
    const shake = fx.shake();
    const camLeft = this.camX;
    const toScreen = (wx, h) => [wx - camLeft + shake.x, groundY - h + shake.y];

    // --- background layers ---
    const bg = this.getBg(def);
    ctx.fillStyle = def.bg[0];
    ctx.fillRect(0, 0, W, H);
    this.drawLayer(ctx, bg.far, bg.farW, camLeft * 0.14 + shake.x * 0.3, 0);
    this.drawLayer(ctx, bg.mid, bg.midW, camLeft * 0.34 + shake.x * 0.5, 0);

    // drifting fog bands (screen space)
    ctx.save();
    for (let i = 0; i < 3; i++) {
      const fy = H * (0.42 + i * 0.16);
      const fx0 = ((time * (6 + i * 3) - camLeft * 0.2) % (W + 400)) - 200;
      const fg = ctx.createLinearGradient(fx0 - 260, 0, fx0 + 320, 0);
      fg.addColorStop(0, 'rgba(0,0,0,0)');
      fg.addColorStop(0.5, `${def.fog}${i === 1 ? '3a' : '26'}`);
      fg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = fg;
      ctx.fillRect(fx0 - 280, fy - 46, 620, 92);
    }
    ctx.restore();

    // playfield stage scrim: darkens the lower band behind the action so silhouettes pop
    const sg = ctx.createLinearGradient(0, groundY - 210, 0, groundY + 8);
    sg.addColorStop(0, 'rgba(3,5,9,0)');
    sg.addColorStop(1, 'rgba(3,5,9,0.58)');
    ctx.fillStyle = sg;
    ctx.fillRect(0, groundY - 210, W, 218);

    // --- gates (arena edges) ---
    this.drawGate(ctx, arena, camLeft, groundY, 0, false, def, run);
    this.drawGate(ctx, arena, camLeft, groundY, arena.width - 18, true, def, run);

    // --- platforms (raised ledges, set dressing) ---
    for (const pl of arena.platforms) {
      const [sx, sy] = toScreen(pl.x, pl.y);
      if (sx > W + 60 || sx + pl.w < -60) continue;
      ctx.fillStyle = '#05090d';
      ctx.fillRect(sx, sy, pl.w, 14);
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(sx + 4, sy + 14, pl.w - 8, 6);
      ctx.strokeStyle = 'rgba(10,18,25,0.95)';
      ctx.lineWidth = 2;
      const posts = Math.max(2, Math.round(pl.w / 70));
      for (let i = 0; i <= posts; i++) {
        const px = sx + (pl.w * i) / posts;
        ctx.beginPath(); ctx.moveTo(px, sy + 14); ctx.lineTo(px, sy + 40); ctx.stroke();
        if (i < posts) {
          const nx = sx + (pl.w * (i + 1)) / posts;
          ctx.beginPath(); ctx.moveTo(px, sy + 14); ctx.lineTo(nx, sy + 40); ctx.lineTo(nx, sy + 14); ctx.stroke();
        }
      }
      // neon top edge + hazard stripe
      ctx.save();
      ctx.shadowColor = def.accent;
      ctx.shadowBlur = 8;
      ctx.fillStyle = `${def.accent}99`;
      ctx.fillRect(sx, sy - 1, pl.w, 2);
      ctx.restore();
      ctx.fillStyle = 'rgba(255,200,60,0.16)';
      for (let hx = sx; hx < sx + pl.w - 10; hx += 20) {
        ctx.beginPath();
        ctx.moveTo(hx, sy + 13); ctx.lineTo(hx + 6, sy + 13); ctx.lineTo(hx + 14, sy + 3); ctx.lineTo(hx + 8, sy + 3);
        ctx.closePath(); ctx.fill();
      }
    }

    // --- ground band ---
    const gg = ctx.createLinearGradient(0, groundY, 0, H);
    gg.addColorStop(0, '#0b1219');
    gg.addColorStop(0.25, '#070c11');
    gg.addColorStop(1, '#030609');
    ctx.fillStyle = gg;
    ctx.fillRect(0, groundY, W, H - groundY);
    // floor top highlight
    ctx.save();
    ctx.shadowColor = def.accent;
    ctx.shadowBlur = 10;
    ctx.fillStyle = `${def.accent}aa`;
    ctx.fillRect(0, groundY - 1, W, 2);
    ctx.restore();
    // hazard stripes along the floor lip
    ctx.save();
    ctx.beginPath(); ctx.rect(0, groundY + 2, W, 7); ctx.clip();
    ctx.fillStyle = 'rgba(255,196,50,0.20)';
    const off = -(camLeft % 28);
    for (let hx = off - 28; hx < W + 28; hx += 28) {
      ctx.beginPath();
      ctx.moveTo(hx, groundY + 9); ctx.lineTo(hx + 10, groundY + 9); ctx.lineTo(hx + 20, groundY + 2); ctx.lineTo(hx + 10, groundY + 2);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    // sub-floor: pillars, pipes, rivets
    ctx.strokeStyle = 'rgba(18,28,38,0.9)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, groundY + 44); ctx.lineTo(W, groundY + 44); ctx.stroke();
    ctx.fillStyle = 'rgba(14,22,31,0.95)';
    const firstPillar = Math.floor(camLeft / 240) * 240;
    for (let wx = firstPillar; wx < camLeft + W + 240; wx += 240) {
      const sx = wx - camLeft + shake.x;
      ctx.fillRect(sx, groundY + 9, 30, H - groundY);
      ctx.fillStyle = `${def.accent}30`;
      ctx.fillRect(sx + 13, groundY + 16, 4, 18);
      ctx.fillStyle = 'rgba(14,22,31,0.95)';
    }
    ctx.fillStyle = 'rgba(18,28,38,0.9)';
    for (let wx = firstPillar + 60; wx < camLeft + W + 240; wx += 120) {
      const sx = wx - camLeft + shake.x;
      ctx.fillRect(sx, groundY + 40, 8, 10);
    }

    // --- ground-level interactables ---
    this.drawBonfire(ctx, run, toScreen, time, def);
    this.drawAltar(ctx, run, toScreen, time, def);
    this.drawChest(ctx, run, toScreen, time, def);
    this.drawStain(ctx, run, toScreen, time, def);

    // --- hazards ---
    this.drawHazards(ctx, run, toScreen, time, def);

    // --- telegraphs on ground (boss rain columns) ---
    const boss = run.boss && run.boss.isBoss ? run.boss : null;
    if (boss && boss.attack && boss.attack.spec.rain && boss.state === 'windup') {
      const spec = boss.attack.spec;
      const pulse = 0.5 + 0.5 * Math.sin(time * 26);
      for (const c of boss.attack.columns || []) {
        const [sx] = toScreen(c, 0);
        const bw = spec.rain.radius + 10;
        const g2 = ctx.createLinearGradient(0, 0, 0, groundY);
        const a = 0.14 + 0.18 * pulse;
        g2.addColorStop(0, 'rgba(255,120,30,0)');
        g2.addColorStop(0.6, `rgba(255,120,30,${a})`);
        g2.addColorStop(1, `rgba(255,190,80,${a + 0.12})`);
        ctx.fillStyle = g2;
        ctx.fillRect(sx - bw, 0, bw * 2, groundY);
        ctx.save();
        ctx.strokeStyle = 'rgba(255,170,70,0.85)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(sx, groundY - 2, bw * 0.9, 9, 0, 0, TAU);
        ctx.stroke();
        ctx.restore();
      }
    }

    // --- enemies (behind the player if further away, but simple z: all before player) ---
    for (const e of run.enemies) {
      if (!e.alive && e.st > 1.6) continue;
      this.drawEnemy(ctx, run, e, toScreen, time, def);
    }

    // --- player ---
    this.drawPlayer(ctx, run, toScreen, time, def);

    // --- projectiles ---
    this.drawProjectiles(ctx, run, toScreen, time, def);

    // --- fx ---
    fx.draw(ctx, toScreen, { W, H, groundY, def });

    // --- foreground silhouettes (parallax > 1) ---
    this.drawForeground(ctx, camLeft, groundY, def, time);

    // --- overlays: vignette, flash, low hp ---
    const vg = ctx.createRadialGradient(W * 0.5, H * 0.52, H * 0.32, W * 0.5, H * 0.52, H * 0.95);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.62)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
    const hpRatio = p.hp / p.maxHp;
    if (hpRatio < 0.3 && !p.dead && run.phase !== 'card') {
      const a = (0.3 - hpRatio) * 0.9 * (0.65 + 0.35 * Math.sin(time * 5));
      const rg = ctx.createRadialGradient(W * 0.5, H * 0.5, H * 0.25, W * 0.5, H * 0.5, H * 0.85);
      rg.addColorStop(0, 'rgba(0,0,0,0)');
      rg.addColorStop(1, `rgba(190,10,35,${a.toFixed(3)})`);
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, W, H);
    }
    if (fx.flash > 0.01) {
      ctx.save();
      ctx.globalAlpha = Math.min(0.6, fx.flash);
      ctx.fillStyle = fx.flashColor;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
  }

  drawLayer(ctx, layer, tileW, offset, y) {
    const W = this.W;
    const H = this.H;
    let ox = -(((offset % tileW) + tileW) % tileW);
    if (ox > 0) ox -= tileW;
    while (ox < W) {
      ctx.drawImage(layer, ox, y, tileW, H);
      ox += tileW;
    }
  }

  drawGate(ctx, arena, camLeft, groundY, wx, rightSide, def, run) {
    const [sx] = [wx - camLeft];
    if (sx > this.W + 40 || sx < -40) return;
    const open = run.phase === 'cleared';
    const col = open ? '#35ff9a' : '#ff3b5c';
    ctx.fillStyle = 'rgba(4,8,12,0.95)';
    ctx.fillRect(sx, groundY - 210, 18, 210);
    ctx.save();
    ctx.shadowColor = col;
    ctx.shadowBlur = 10;
    ctx.fillStyle = col;
    const bars = open ? 2 : 9;
    for (let i = 0; i < bars; i++) {
      const by = groundY - 22 - i * 22;
      const len = open ? 14 : 10;
      ctx.globalAlpha = open ? 0.75 : 0.5 + 0.3 * Math.sin(this.time * 6 + i);
      ctx.fillRect(rightSide ? sx - len + 2 : sx + 4, by, len, 4);
    }
    ctx.restore();
    if (!open) {
      ctx.fillStyle = 'rgba(255,60,90,0.08)';
      ctx.fillRect(rightSide ? sx - 14 : sx - 6, groundY - 180, 34, 180);
    } else {
      // small "open" chevrons
      ctx.fillStyle = 'rgba(53,255,154,0.8)';
      ctx.font = 'italic 700 13px "Arial Narrow", Arial, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText('ВПЕРЁД »', sx - 14, groundY - 188);
    }
    void def;
  }

  drawBonfire(ctx, run, toScreen, time, def) {
    const bx = run.arena.spawnX;
    const [sx, sy] = toScreen(bx, 0);
    if (sx < -90 || sx > this.W + 90) return;
    // ash mound + planted swords
    ctx.fillStyle = 'rgba(12,14,18,0.95)';
    ctx.beginPath();
    ctx.ellipse(sx, sy - 2, 34, 11, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#1c2530';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(sx - 10, sy - 4); ctx.lineTo(sx - 2, sy - 34); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(sx + 12, sy - 4); ctx.lineTo(sx + 6, sy - 26); ctx.stroke();
    ctx.strokeStyle = '#3a4a5c';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(sx - 12, sy - 22); ctx.lineTo(sx + 2, sy - 20); ctx.stroke();
    // flame: layered blobs + additive glow
    const fl = 0.82 + 0.18 * Math.sin(time * 11) + 0.08 * Math.sin(time * 23.7);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const glow = ctx.createRadialGradient(sx, sy - 26, 2, sx, sy - 26, 120 * fl);
    glow.addColorStop(0, 'rgba(255,170,70,0.42)');
    glow.addColorStop(0.35, 'rgba(255,110,30,0.16)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(sx, sy - 26, 120 * fl, 0, TAU); ctx.fill();
    for (let i = 0; i < 4; i++) {
      const s = 1 - i * 0.2;
      const h = (42 - i * 5) * fl * s + 12;
      const wob = Math.sin(time * (7 + i * 2.3) + i) * 4;
      ctx.fillStyle = i === 3 ? 'rgba(255,250,220,0.95)' : i === 2 ? 'rgba(255,214,110,0.85)' : i === 1 ? 'rgba(255,150,50,0.75)' : 'rgba(255,90,25,0.6)';
      ctx.beginPath();
      ctx.moveTo(sx - 15 * s + wob * 0.4, sy - 6);
      ctx.quadraticCurveTo(sx - 20 * s + wob, sy - 6 - h * 0.55, sx + wob, sy - 6 - h);
      ctx.quadraticCurveTo(sx + 20 * s + wob, sy - 6 - h * 0.55, sx + 15 * s + wob * 0.4, sy - 6);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = 'rgba(255,225,190,0.9)';
    ctx.font = 'italic 900 11px "Arial Narrow", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(4,6,10,0.85)';
    ctx.strokeText('КОСТЁР', sx, sy + 23);
    ctx.fillText('КОСТЁР', sx, sy + 23);
    void def;
  }

  drawAltar(ctx, run, toScreen, time, def) {
    if (!run.arena.hasAltar) return;
    const ax = run.altarX();
    const [sx, sy] = toScreen(ax, 0);
    if (sx < -80 || sx > this.W + 80) return;
    const used = run.altarUsed;
    ctx.fillStyle = '#070c12';
    ctx.fillRect(sx - 22, sy - 36, 44, 36);
    ctx.fillStyle = '#0d1620';
    ctx.fillRect(sx - 28, sy - 44, 56, 10);
    ctx.save();
    ctx.shadowColor = used ? '#4a5568' : '#ffd84a';
    ctx.shadowBlur = used ? 4 : 16;
    ctx.fillStyle = used ? 'rgba(120,130,150,0.4)' : '#ffd84a';
    ctx.fillRect(sx - 20, sy - 42, 40, 3);
    ctx.restore();
    if (!used) {
      const bob = Math.sin(time * 2.4) * 5;
      const gy = sy - 86 + bob;
      ctx.save();
      ctx.translate(sx, gy);
      ctx.rotate(-0.55);
      const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 46);
      g.addColorStop(0, 'rgba(255,220,120,0.5)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(0, 0, 46, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ffe9a8';
      ctx.fillRect(-2, -34, 4, 56);
      ctx.fillStyle = '#8a6a30';
      ctx.fillRect(-10, 16, 20, 4);
      ctx.fillRect(-3, 20, 6, 14);
      ctx.restore();
      ctx.fillStyle = 'rgba(255,220,140,0.75)';
      ctx.font = 'italic 700 10px "Arial Narrow", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('АЛТАРЬ', sx, sy + 22);
    }
    void def;
  }

  drawChest(ctx, run, toScreen, time, def) {
    const arena = run.arena;
    if (arena.kind !== 'combat' || !arena.hasChest) return;
    if (!['cleared', 'card'].includes(run.phase)) return;
    const cx = run.chestX();
    const [sx, sy] = toScreen(cx, 0);
    if (sx < -80 || sx > this.W + 80) return;
    const open = run.phase === 'cleared';
    ctx.fillStyle = '#0a1118';
    ctx.fillRect(sx - 20, sy - 24, 40, 24);
    ctx.fillStyle = '#0d1721';
    ctx.fillRect(sx - 24, sy - 34, 48, 12);
    ctx.save();
    ctx.shadowColor = def.accent2;
    ctx.shadowBlur = open ? 6 : 18;
    ctx.strokeStyle = open ? 'rgba(160,170,190,0.4)' : def.accent2;
    ctx.lineWidth = 2;
    ctx.strokeRect(sx - 20, sy - 24, 40, 24);
    if (!open) {
      ctx.fillStyle = def.accent2;
      ctx.fillRect(sx - 4, sy - 22, 8, 8);
    }
    ctx.restore();
    if (!open) {
      const a = 0.4 + 0.3 * Math.sin(time * 5);
      ctx.fillStyle = `rgba(255,255,255,${a})`;
      ctx.font = 'italic 700 10px "Arial Narrow", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('СУНДУК', sx, sy - 44);
    }
  }

  drawStain(ctx, run, toScreen, time, def) {
    const s = run.stain;
    if (!s) return;
    if (s.biome !== run.biomeIndex || s.arena !== run.arenaIndex) return;
    const [sx, sy] = toScreen(s.x, 0);
    if (sx < -60 || sx > this.W + 60) return;
    const pulse = 0.7 + 0.3 * Math.sin(time * 4);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(sx, sy - 8, 2, sx, sy - 8, 58 * pulse);
    g.addColorStop(0, 'rgba(200,150,255,0.75)');
    g.addColorStop(0.4, 'rgba(140,90,230,0.28)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(sx, sy - 6, 58 * pulse, 26 * pulse, 0, 0, TAU); ctx.fill();
    for (let i = 0; i < 3; i++) {
      const wy = sy - 14 - ((time * 34 + i * 22) % 52);
      ctx.globalAlpha = 0.5 * (1 - ((time * 34 + i * 22) % 52) / 52);
      ctx.fillStyle = '#d9b8ff';
      ctx.beginPath(); ctx.arc(sx + Math.sin(time * 3 + i * 2) * 10, wy, 2.4, 0, TAU); ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = 'rgba(215,185,255,0.85)';
    ctx.font = 'italic 700 10px "Arial Narrow", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ДУШИ', sx, sy - 62);
    void def;
  }

  drawHazards(ctx, run, toScreen, time, def) {
    const arena = run.arena;
    for (const h of arena.hazards) {
      if (h.type === 'spikes') {
        const [sx, sy] = toScreen(h.x, 0);
        if (sx > this.W + 40 || sx + h.w < -40) continue;
        ctx.fillStyle = '#070b10';
        ctx.fillRect(sx, sy - 3, h.w, 7);
        const n = Math.max(3, Math.round(h.w / 14));
        // danger glow on the floor strip
        const dg = ctx.createLinearGradient(0, sy - 30, 0, sy);
        dg.addColorStop(0, 'rgba(255,50,70,0)');
        dg.addColorStop(1, 'rgba(255,50,70,0.30)');
        ctx.fillStyle = dg;
        ctx.fillRect(sx - 4, sy - 30, h.w + 8, 30);
        for (let i = 0; i < n; i++) {
          const tx = sx + (i + 0.5) * (h.w / n);
          ctx.fillStyle = '#3b4a5c';
          ctx.beginPath();
          ctx.moveTo(tx - 6, sy - 2); ctx.lineTo(tx, sy - 25); ctx.lineTo(tx + 6, sy - 2);
          ctx.closePath(); ctx.fill();
          ctx.fillStyle = '#5a6d84';
          ctx.beginPath();
          ctx.moveTo(tx - 6, sy - 2); ctx.lineTo(tx, sy - 25); ctx.lineTo(tx - 1, sy - 2);
          ctx.closePath(); ctx.fill();
          ctx.save();
          ctx.shadowColor = '#ff3b5c';
          ctx.shadowBlur = 8;
          ctx.fillStyle = '#ff3b5c';
          ctx.beginPath();
          ctx.moveTo(tx - 2.4, sy - 15); ctx.lineTo(tx, sy - 26); ctx.lineTo(tx + 2.4, sy - 15);
          ctx.closePath(); ctx.fill();
          ctx.restore();
        }
      } else if (h.type === 'saw') {
        const st = hazardState(h, run.arenaTime);
        const [sx, sy] = toScreen(st.x, h.r * 0.78);
        if (sx < -h.r - 30 || sx > this.W + h.r + 30) continue;
        // rail
        const [rx1] = toScreen(h.x1, 0);
        const [rx2] = toScreen(h.x2, 0);
        ctx.fillStyle = 'rgba(12,18,26,0.9)';
        ctx.fillRect(rx1, toScreen(0, 0)[1] - 4, rx2 - rx1, 4);
        const rot = time * (h.speed / h.r) * 1.4;
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(rot);
        const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, h.r * 2.1);
        glow.addColorStop(0, 'rgba(255,110,60,0.30)');
        glow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = glow;
        ctx.beginPath(); ctx.arc(0, 0, h.r * 2.1, 0, TAU); ctx.fill();
        const teeth = 12;
        for (let i = 0; i < teeth; i++) {
          const a = (i / teeth) * TAU;
          ctx.save();
          ctx.rotate(a);
          ctx.fillStyle = '#3a1f1a';
          ctx.beginPath();
          ctx.moveTo(h.r * 0.72, -h.r * 0.2); ctx.lineTo(h.r * 1.34, 0); ctx.lineTo(h.r * 0.72, h.r * 0.2);
          ctx.closePath(); ctx.fill();
          ctx.fillStyle = 'rgba(255,140,80,0.85)';
          ctx.beginPath();
          ctx.moveTo(h.r * 1.16, -h.r * 0.07); ctx.lineTo(h.r * 1.36, 0); ctx.lineTo(h.r * 1.16, h.r * 0.07);
          ctx.closePath(); ctx.fill();
          ctx.restore();
        }
        ctx.fillStyle = '#0c1219';
        ctx.beginPath(); ctx.arc(0, 0, h.r * 0.86, 0, TAU); ctx.fill();
        ctx.strokeStyle = 'rgba(255,120,70,0.8)';
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(0, 0, h.r * 0.82, 0, TAU); ctx.stroke();
        ctx.fillStyle = '#2a3745';
        ctx.beginPath(); ctx.arc(0, 0, h.r * 0.28, 0, TAU); ctx.fill();
        ctx.strokeStyle = 'rgba(255,200,140,0.5)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let i = 0; i < 3; i++) { ctx.moveTo(0, 0); ctx.lineTo(Math.cos(i * 2.094) * h.r * 0.62, Math.sin(i * 2.094) * h.r * 0.62); }
        ctx.stroke();
        ctx.restore();
      } else if (h.type === 'press') {
        const st = hazardState(h, run.arenaTime);
        const cx = h.x + h.w / 2;
        const [sx, sy] = toScreen(cx, 0);
        if (sx < -140 || sx > this.W + 140) continue;
        // head height above ground (world units/px)
        let hh;
        if (st.u < 0.23) hh = 168 + 14 * Math.sin(time * 14);
        else if (st.u < 0.30) hh = 16;
        else hh = 16 + (168 - 16) * easeOut(Math.min(1, (st.u - 0.30) / 0.55));
        const warn = st.u < 0.23 ? Math.min(1, st.u / 0.2) : 0;
        // shaft
        const hy = sy - hh;
        ctx.fillStyle = '#0b1219';
        ctx.fillRect(sx - 9, 0, 18, hy);
        ctx.fillStyle = 'rgba(255,255,255,0.05)';
        ctx.fillRect(sx - 9, 0, 3, hy);
        // warning glow under the press
        if (warn > 0) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = warn * (0.4 + 0.3 * Math.sin(time * 22));
          const wg = ctx.createLinearGradient(0, sy, 0, sy - 90);
          wg.addColorStop(0, 'rgba(255,70,50,0.5)');
          wg.addColorStop(1, 'rgba(255,70,50,0)');
          ctx.fillStyle = wg;
          ctx.fillRect(sx - h.w / 2, sy - 90, h.w, 90);
          ctx.restore();
          ctx.fillStyle = `rgba(255,90,70,${0.45 + 0.45 * Math.sin(time * 22)})`;
          ctx.beginPath();
          ctx.moveTo(sx - 12, sy - 150); ctx.lineTo(sx + 12, sy - 150); ctx.lineTo(sx, sy - 126);
          ctx.closePath(); ctx.fill();
        }
        // head block
        ctx.fillStyle = '#101c28';
        ctx.fillRect(sx - h.w / 2, hy, h.w, 44);
        ctx.fillStyle = '#1a2a3a';
        ctx.fillRect(sx - h.w / 2 + 6, hy + 6, h.w - 12, 10);
        ctx.fillStyle = 'rgba(255,190,60,0.75)';
        for (let i = 0; i < 5; i++) {
          const tx = sx - h.w / 2 + 8 + i * ((h.w - 16) / 4);
          ctx.beginPath();
          ctx.moveTo(tx - 6, hy + 44); ctx.lineTo(tx + 6, hy + 44); ctx.lineTo(tx, hy + 58);
          ctx.closePath(); ctx.fill();
        }
        ctx.strokeStyle = 'rgba(255,140,70,0.6)';
        ctx.lineWidth = 2;
        ctx.strokeRect(sx - h.w / 2, hy, h.w, 44);
      }
    }
    void def;
  }

  enemyAnim(e, time) {
    const sp = this.sprites;
    if (e.dead) return { name: 'death', progress: Math.min(1, e.st / 1.0) };
    if (e.state === 'stagger') {
      if (e.isBoss && e.phase2AnimUntil && time < e.phase2AnimUntil) {
        return { name: 'phase2', progress: 1 - Math.max(0, e.phase2AnimUntil - time) / 0.5 };
      }
      return { name: 'hurt', progress: Math.min(0.9, (e.st / (e.staggerDur || 0.45)) * 0.9) };
    }
    const inAttack = e.state === 'windup' || e.state === 'active' || e.state === 'recovery';
    if (inAttack && e.attack) {
      const a = e.attack;
      const spec = a.spec;
      let id = 'attack';
      if (e.isBoss) id = a.id === 'slam' ? 'attack2' : 'attack1';
      else if (e.def.mini && a.id === 'charge') id = 'attack2';
      else if (e.def.mini) id = 'attack1';
      if (e.state === 'windup') return { name: id, progress: 0.42 * Math.min(1, e.st / spec.windup) };
      if (e.state === 'active') return { name: id, progress: 0.42 + 0.2 * Math.min(1, e.st / spec.active) };
      return { name: id, progress: 0.62 + 0.38 * Math.min(1, e.st / spec.recovery) };
    }
    return { name: 'move', t: time + e.id * 0.37 };
    void sp;
  }

  drawEnemy(ctx, run, e, toScreen, time, def) {
    const [sx, sy] = toScreen(e.x, 0);
    if (sx < -260 || sx > this.W + 260) return;
    const sp = this.sprites;
    const key = e.type;
    const anim = this.enemyAnim(e, time);
    const fade = e.dead ? Math.max(0, 1 - Math.max(0, e.st - 1.0) / 0.6) : 1;
    const flash = e.hurtFlash > 0 ? Math.min(1, (e.hurtFlash / 0.12) * 0.85) : 0;

    // shadow blob
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.ellipse(sx, sy + 1, Math.max(14, e.def.bodyW * 0.55), 5, 0, 0, TAU);
    ctx.fill();

    // windup telegraph: ground ring + warning mark
    if (!e.dead && e.state === 'windup' && e.attack) {
      const spec = e.attack.spec;
      const u = Math.min(1, e.st / Math.max(0.01, spec.windup));
      const isRanged = !!spec.rain || spec.reach === 0;
      const col = isRanged ? '#ffb347' : '#ff3b4f';
      if (!spec.rain) {
        const reach = (spec.reach || 0) + (spec.lunge || 0);
        ctx.save();
        ctx.globalAlpha = 0.25 + 0.45 * u;
        ctx.strokeStyle = col;
        ctx.lineWidth = 2.5;
        if (e.facing > 0) ctx.beginPath(), ctx.ellipse(sx + reach * 0.45, sy - 1, reach * 0.55, 7, 0, Math.PI, TAU), ctx.stroke();
        else ctx.beginPath(), ctx.ellipse(sx - reach * 0.45, sy - 1, reach * 0.55, 7, 0, Math.PI, TAU), ctx.stroke();
        ctx.restore();
        // warning triangle above the head
        const hy = sy - e.def.bodyH * 0.86 - (e.isBoss ? 116 : 40) - 10 * u;
        ctx.save();
        ctx.globalAlpha = 0.5 + 0.5 * Math.abs(Math.sin(time * 16));
        ctx.fillStyle = col;
        ctx.shadowColor = col;
        ctx.shadowBlur = 12;
        const ts = e.isBoss ? 15 : 9;
        ctx.beginPath();
        ctx.moveTo(sx, hy - ts * 1.5); ctx.lineTo(sx + ts, hy); ctx.lineTo(sx - ts, hy);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#0a0c10';
        ctx.fillRect(sx - ts * 0.14, hy - ts * 1.05, ts * 0.28, ts * 0.62);
        ctx.restore();
      }
    }

    // soft rim halo so the silhouette separates from the background
    if (!e.dead) {
      const haloCol = e.isBoss ? (e.phase === 2 ? '255,120,50' : '170,100,255') : (ENEMY_HALO[e.type] || '255,120,120');
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const hr = Math.max(34, e.def.bodyH * 0.95);
      const hg = ctx.createRadialGradient(sx, sy - e.def.bodyH * 0.45, 4, sx, sy - e.def.bodyH * 0.45, hr);
      hg.addColorStop(0, `rgba(${haloCol},0.26)`);
      hg.addColorStop(0.55, `rgba(${haloCol},0.10)`);
      hg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = hg;
      ctx.beginPath(); ctx.arc(sx, sy - e.def.bodyH * 0.45, hr, 0, TAU); ctx.fill();
      ctx.restore();
    }

    // glow behind the boss core
    if (e.isBoss && e.alive && !e.dead) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const pulse = 0.6 + 0.4 * Math.sin(time * (e.phase === 2 ? 9 : 4));
      const gr = (e.phase === 2 ? 170 : 120) * (0.9 + 0.1 * pulse);
      const g = ctx.createRadialGradient(sx, sy - e.def.bodyH * 0.6, 10, sx, sy - e.def.bodyH * 0.6, gr);
      g.addColorStop(0, e.phase === 2 ? `rgba(255,110,40,${0.30 + 0.2 * pulse})` : `rgba(180,90,255,${0.16 + 0.1 * pulse})`);
      g.addColorStop(0.5, e.phase === 2 ? 'rgba(255,70,20,0.10)' : 'rgba(120,70,240,0.07)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(sx, sy - e.def.bodyH * 0.6, gr, 0, TAU); ctx.fill();
      ctx.restore();
    }

    sp.draw(ctx, key, anim.name, anim.t ?? 0, sx, sy, e.facing, { flash, progress: anim.progress ?? null, alpha: fade });

    // phase-2 ember aura
    if (e.isBoss && e.phase === 2 && e.alive) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const n = 8;
      for (let i = 0; i < n; i++) {
        const ph = (time * 0.9 + i * 0.37) % 1;
        const ex = sx + Math.sin(i * 2.1 + time * 1.7) * 70 - e.facing * 10;
        const ey = sy - 20 - ph * 200;
        ctx.globalAlpha = (1 - ph) * 0.8;
        ctx.fillStyle = '#ff9a3c';
        ctx.beginPath(); ctx.arc(ex, ey, 2.6, 0, TAU); ctx.fill();
      }
      ctx.restore();
    }

    // hp bar for damaged regular enemies / minibosses
    if (e.alive && e.hp < e.maxHp && !e.isBoss) {
      const bw = e.def.mini ? 74 : 40;
      const by = sy - e.def.bodyH - (e.def.mini ? 22 : 14);
      ctx.fillStyle = 'rgba(4,6,10,0.8)';
      ctx.fillRect(sx - bw / 2 - 1, by - 1, bw + 2, 5);
      ctx.fillStyle = e.def.mini ? '#ff9b3d' : '#ff4d5e';
      ctx.fillRect(sx - bw / 2, by, bw * Math.max(0, e.hp / e.maxHp), 3);
      if (e.def.guard) {
        ctx.fillStyle = '#8fd8ff';
        ctx.fillRect(sx - bw / 2, by + 5, bw * Math.max(0, e.poise / e.poiseMax), 2);
      }
    }
    void def; void this.sprites;
  }

  playerAnim(p, time) {
    const sp = this.sprites;
    switch (p.state) {
      case 'attack': {
        const spec = p.attack.spec;
        const total = spec.windup + spec.active + spec.recovery;
        const name = `attack${Math.min(2, p.attack.step) + 1}`;
        return { name, progress: Math.min(0.999, p.st / total) };
      }
      case 'heavy': {
        const spec = p.attack.spec;
        const total = spec.windup + spec.active + spec.recovery;
        return { name: 'heavy', progress: Math.min(0.999, p.st / total) };
      }
      case 'heavyCharge':
        return { name: 'heavy', progress: 0.02 + 0.3 * p.charge };
      case 'roll':
        return { name: 'roll', progress: Math.min(0.999, p.st / (PLAYER.roll.dur + PLAYER.roll.recovery)) };
      case 'hurt':
        return { name: 'hurt', progress: Math.min(0.999, p.st / PLAYER.hurtStun) };
      case 'heal':
        return { name: 'heal', progress: Math.min(0.999, p.st / (PLAYER.flaskWindup + PLAYER.flaskRecovery)) };
      case 'dead':
        return { name: 'death', progress: Math.min(0.999, p.st / 1.15) };
      case 'move':
        return { name: 'run', t: time * 2.4 };
      default:
        return { name: 'idle', t: time };
    }
    void sp;
  }

  drawPlayer(ctx, run, toScreen, time, def) {
    const p = run.player;
    const [sx, sy] = toScreen(p.x, 0);
    const sp = this.sprites;
    // shadow
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.beginPath();
    ctx.ellipse(sx, sy + 1, 20, 5, 0, 0, TAU);
    ctx.fill();

    // ground glow under the hero (rim light bounce)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const gg = ctx.createRadialGradient(sx, sy, 2, sx, sy, 70);
    gg.addColorStop(0, `${def.accent}44`);
    gg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gg;
    ctx.beginPath(); ctx.ellipse(sx, sy, 70, 16, 0, 0, TAU); ctx.fill();
    const hg = ctx.createRadialGradient(sx, sy - 38, 4, sx, sy - 38, 62);
    hg.addColorStop(0, 'rgba(40,200,255,0.26)');
    hg.addColorStop(0.6, 'rgba(255,60,220,0.08)');
    hg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = hg;
    ctx.beginPath(); ctx.arc(sx, sy - 38, 62, 0, TAU); ctx.fill();
    ctx.restore();

    // roll i-frame shimmer
    if (p.state === 'roll' && p.isInvulnerable()) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.35 + 0.25 * Math.sin(time * 40);
      ctx.strokeStyle = def.accent;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(sx, sy - 30, 26, 36, 0, 0, TAU); ctx.stroke();
      ctx.restore();
    }
    // heavy charge aura
    if (p.state === 'heavyCharge') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const r = 28 + p.charge * 34;
      const a = 0.25 + 0.55 * p.charge;
      const g = ctx.createRadialGradient(sx, sy - 34, 4, sx, sy - 34, r);
      g.addColorStop(0, `rgba(255,190,90,${a})`);
      g.addColorStop(0.5, `rgba(255,110,40,${a * 0.45})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(sx, sy - 34, r, 0, TAU); ctx.fill();
      ctx.strokeStyle = `rgba(255,220,150,${0.5 + 0.4 * p.charge})`;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(sx, sy - 34, 38, -Math.PI / 2, -Math.PI / 2 + TAU * p.charge); ctx.stroke();
      ctx.restore();
    }
    // heal glow
    if (p.state === 'heal' && p.st >= PLAYER.flaskHealAt * 0.5 && p.st < PLAYER.flaskHealAt + 0.15) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const a = 0.4;
      const g = ctx.createRadialGradient(sx, sy - 36, 2, sx, sy - 36, 52);
      g.addColorStop(0, `rgba(255,220,120,${a})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(sx, sy - 36, 52, 0, TAU); ctx.fill();
      ctx.restore();
    }

    const anim = this.playerAnim(p, time);
    const invulnBlink = p.invuln > 0 && p.state !== 'roll' && !p.dead ? 0.6 + 0.4 * Math.sin(time * 40) : 1;
    const flash = p.state === 'hurt' && p.st < 0.08 ? 0.7 : (p.state === 'heal' && p.st > PLAYER.flaskHealAt && p.st < PLAYER.flaskHealAt + 0.08 ? 0.5 : 0);
    sp.draw(ctx, 'hero', anim.name, anim.t ?? 0, sx, sy, p.facing, { flash, progress: anim.progress ?? null, alpha: invulnBlink });

    // ranged muzzle flash
    if (p.weapon.archetype === 'ranged' && p.attack && (p.state === 'attack' || p.state === 'heavy')) {
      const spec = p.attack.spec;
      if (p.st >= spec.windup && p.st < spec.windup + spec.active + 0.05) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = 'rgba(255,170,80,0.85)';
        ctx.beginPath(); ctx.arc(sx + p.facing * 30, sy - 34, p.state === 'heavy' ? 12 : 7, 0, TAU); ctx.fill();
        ctx.restore();
      }
    }
  }

  drawProjectiles(ctx, run, toScreen, time, def) {
    for (const pr of run.projectiles) {
      if (pr.dead) continue;
      const [sx, sy] = toScreen(pr.x, pr.y);
      if (sx < -80 || sx > this.W + 80) continue;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      if (pr.kind === 'shockwave') {
        // ground flame wave
        const dir = Math.sign(pr.vx) || 1;
        const x0 = sx;
        const g = ctx.createLinearGradient(x0 - 30 * dir, 0, x0 + 34 * dir, 0);
        g.addColorStop(0, 'rgba(255,90,20,0)');
        g.addColorStop(0.5, 'rgba(255,150,50,0.85)');
        g.addColorStop(1, 'rgba(255,240,190,0.95)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(x0 - 40 * dir, toScreen(0, 0)[1]);
        ctx.lineTo(x0 + 8 * dir, toScreen(0, 62)[1]);
        ctx.lineTo(x0 + 40 * dir, toScreen(0, 10)[1]);
        ctx.lineTo(x0 + 40 * dir, toScreen(0, 0)[1]);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(255,220,150,0.9)';
        ctx.beginPath();
        ctx.moveTo(x0 - 6 * dir, toScreen(0, 0)[1]);
        ctx.lineTo(x0 + 12 * dir, toScreen(0, 50 + 6 * Math.sin(time * 30 + pr.x))[1]);
        ctx.lineTo(x0 + 30 * dir, toScreen(0, 0)[1]);
        ctx.closePath();
        ctx.fill();
      } else if (pr.owner === 'player') {
        const dir = Math.sign(pr.vx) || 1;
        const len = pr.heavy ? 56 : 34;
        const g = ctx.createLinearGradient(sx - len * dir, 0, sx + 12 * dir, 0);
        g.addColorStop(0, 'rgba(255,120,30,0)');
        g.addColorStop(0.5, 'rgba(255,150,60,0.75)');
        g.addColorStop(1, 'rgba(255,245,210,1)');
        ctx.strokeStyle = g;
        ctx.lineCap = 'round';
        ctx.lineWidth = pr.heavy ? 7 : 4;
        ctx.beginPath(); ctx.moveTo(sx - len * dir, sy); ctx.lineTo(sx + 8 * dir, sy); ctx.stroke();
        ctx.fillStyle = '#fff6dc';
        ctx.beginPath(); ctx.arc(sx + 6 * dir, sy, pr.heavy ? 4.5 : 2.8, 0, TAU); ctx.fill();
      } else {
        // enemy bolt: green glob
        const g = ctx.createRadialGradient(sx, sy, 1, sx, sy, 16);
        g.addColorStop(0, 'rgba(230,255,200,1)');
        g.addColorStop(0.4, 'rgba(90,255,130,0.8)');
        g.addColorStop(1, 'rgba(40,180,80,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(sx, sy, 16, 0, TAU); ctx.fill();
        ctx.strokeStyle = 'rgba(120,255,160,0.55)';
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(sx - Math.sign(pr.vx) * 8, sy); ctx.lineTo(sx - Math.sign(pr.vx) * 34, sy); ctx.stroke();
      }
      ctx.restore();
    }
    void def;
  }

  drawForeground(ctx, camLeft, groundY, def, time) {
    // big dark pipes / beams hugging the screen edges, moving faster than the action
    const W = this.W;
    const H = this.H;
    const off = (camLeft * 1.3) % 520;
    ctx.save();
    ctx.fillStyle = 'rgba(2,4,7,0.92)';
    for (let i = -1; i < Math.ceil(W / 520) + 1; i++) {
      const x = i * 520 - off;
      // bottom-left pipe elbow
      ctx.beginPath();
      ctx.moveTo(x, H);
      ctx.lineTo(x, H - 26);
      ctx.quadraticCurveTo(x, H - 44, x + 22, H - 44);
      ctx.lineTo(x + 96, H - 44);
      ctx.lineTo(x + 96, H);
      ctx.closePath();
      ctx.fill();
      // hanging chain with hook on the top right of the tile
      const cx = x + 400 + Math.sin(time * 0.6) * 3;
      ctx.strokeStyle = 'rgba(2,4,7,0.9)';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(cx, 0); ctx.lineTo(cx, 54); ctx.stroke();
      ctx.fillStyle = 'rgba(2,4,7,0.92)';
      ctx.beginPath(); ctx.moveTo(cx - 9, 54); ctx.lineTo(cx + 9, 54); ctx.lineTo(cx + 4, 72); ctx.lineTo(cx - 4, 72); ctx.closePath(); ctx.fill();
    }
    // rim highlight on the pipe tops
    ctx.strokeStyle = `${def.accent}30`;
    ctx.lineWidth = 2;
    for (let i = -1; i < Math.ceil(W / 520) + 1; i++) {
      const x = i * 520 - off;
      ctx.beginPath(); ctx.moveTo(x + 24, H - 44); ctx.lineTo(x + 96, H - 44); ctx.stroke();
    }
    ctx.restore();
    void groundY;
  }
}
