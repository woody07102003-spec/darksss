// Canvas 2D renderer: dark grey-teal gothic-industrial parallax backgrounds per biome, 2.2:1 letterbox,
// stone ground/platforms, hazards, bonfire/altar/chest/stain, Blender sprites (hero, enemies, miniboss, boss),
// projectiles, telegraphs. Brightness is reserved for the strike; the only lights are cold blade flashes
// and sparse warm amber lamps/torches. No gameplay logic here.
import { hazardState } from './core/run_core.js';
import { PLAYER } from './core/data_core.js';
import { Rng } from './core/rng_core.js';

const TAU = Math.PI * 2;
const ASPECT = 2.2;
const INK = '#050809';
const WARM = '255,179,71';
const COLD = '191,233,242';

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function easeOut(u) { return 1 - (1 - u) * (1 - u); }

export class Renderer {
  constructor(canvas, sprites) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.sprites = sprites;
    this.vw = 844;
    this.vh = 390;
    this.W = 844;
    this.H = 383.6;
    this.sceneX = 0;
    this.sceneY = 3.2;
    this.dpr = 1;
    this.groundY = 312;
    this.camX = 0;
    this.camInit = false;
    this.bg = new Map();
    this.lastKey = null;
    this.emberTimer = 0;
    this.time = 0;
    this.resize();
  }

  resize() {
    const vw = Math.max(320, window.innerWidth || 844);
    const vh = Math.max(240, window.innerHeight || 390);
    let dpr = Math.min(3, window.devicePixelRatio || 1);
    if (vw * vh * dpr * dpr > 2.6e6) dpr = Math.max(1, Math.sqrt(2.6e6 / (vw * vh)));
    const safe = this.safeInsets();
    const availX = safe[3];
    const availY = safe[0];
    const availW = Math.max(200, vw - safe[1] - safe[3]);
    const availH = Math.max(160, vh - safe[0] - safe[2]);
    // Cinematic 2.2:1 letterbox inside the safe area: scene is centered, everything outside is black bars.
    let sw = availW;
    let sh = sw / ASPECT;
    if (sh > availH) { sh = availH; sw = sh * ASPECT; }
    this.vw = vw;
    this.vh = vh;
    this.W = Math.round(sw);
    this.H = Math.round(sh);
    this.sceneX = Math.round(availX + (availW - this.W) / 2);
    this.sceneY = Math.round(availY + (availH - this.H) / 2);
    this.dpr = dpr;
    this.canvas.width = Math.round(vw * dpr);
    this.canvas.height = Math.round(vh * dpr);
    this.canvas.style.width = `${vw}px`;
    this.canvas.style.height = `${vh}px`;
    this.groundY = Math.round(this.H * 0.815);
    // Drop cached background canvases; the next draw() rebuilds them via getBg(def) at the new size.
    // NB: lastBiome holds the biome KEY (string) — never pass it to buildBackground(def) here.
    this.bg.clear();
    this.lastBiome = null;
  }

  // Resolve CSS env(safe-area-inset-*) in px (notch / home indicator); zeros on desktop.
  safeInsets() {
    try {
      const d = document.createElement('div');
      d.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);';
      (document.body || document.documentElement).appendChild(d);
      const cs = getComputedStyle(d);
      const out = [parseFloat(cs.paddingTop) || 0, parseFloat(cs.paddingRight) || 0, parseFloat(cs.paddingBottom) || 0, parseFloat(cs.paddingLeft) || 0];
      d.remove();
      return out;
    } catch (e) {
      return [0, 0, 0, 0];
    }
  }

  // ------------------------------------------------------------------ procedural backgrounds
  makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  // Gothic-industrial interior: dark grey-teal walls, tall cold windows, stone piers, chains,
  // and a handful of warm amber lanterns (the only ambient light source besides the blade flash).
  buildBackground(def) {
    const W = this.W;
    const H = this.H;
    const groundY = this.groundY;
    const rng = new Rng(`bg:${def.key}:${W}x${H}`);
    const [c0, c1, c2] = def.bg;
    const foundry = def.key === 'foundry';
    const core = def.key === 'core';

    // ---- far layer: deep wall, distant arcade, tall windows, haze ----
    const farW = Math.max(1280, W + 420);
    const far = this.makeCanvas(farW, H);
    const f = far.getContext('2d');
    const g = f.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, c0);
    g.addColorStop(0.55, c1);
    g.addColorStop(1, c2);
    f.fillStyle = g;
    f.fillRect(0, 0, farW, H);
    // cold haze pockets
    for (let i = 0; i < 4; i++) {
      const gx = rng.range(80, farW - 80);
      const gy = rng.range(H * 0.2, groundY * 0.8);
      const rad = rng.range(150, 320);
      const rg = f.createRadialGradient(gx, gy, 0, gx, gy, rad);
      rg.addColorStop(0, `${def.fog}88`);
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      f.fillStyle = rg;
      f.fillRect(gx - rad, gy - rad, rad * 2, rad * 2);
    }
    // distant nave wall with rows of tall pointed windows (pale, cold)
    const winTop = Math.round(H * 0.16);
    const winBot = Math.round(H * 0.56);
    for (let wx = 30 + rng.range(0, 40); wx < farW - 40; wx += rng.range(96, 150)) {
      const ww = rng.range(26, 40);
      const wh = winBot - winTop + rng.range(-16, 18);
      const x0 = wx;
      const y0 = winBot - wh;
      f.fillStyle = 'rgba(170, 210, 220, 0.07)';
      f.beginPath();
      f.moveTo(x0, winBot);
      f.lineTo(x0, y0 + 18);
      f.quadraticCurveTo(x0 + ww / 2, y0 - 12, x0 + ww, y0 + 18);
      f.lineTo(x0 + ww, winBot);
      f.closePath();
      f.fill();
      // mullions
      f.strokeStyle = 'rgba(8, 14, 16, 0.55)';
      f.lineWidth = 2;
      f.beginPath();
      f.moveTo(x0 + ww / 2, y0 + 6); f.lineTo(x0 + ww / 2, winBot);
      for (let my = y0 + 26; my < winBot; my += 26) { f.moveTo(x0, my); f.lineTo(x0 + ww, my); }
      f.stroke();
      // stone pier between windows
      f.fillStyle = 'rgba(5, 10, 12, 0.5)';
      f.fillRect(x0 + ww + rng.range(6, 14), winTop - 10, rng.range(10, 22), winBot - winTop + H * 0.4);
    }
    // far tracery frieze along the top
    f.strokeStyle = 'rgba(5, 10, 12, 0.6)';
    f.lineWidth = 3;
    f.beginPath(); f.moveTo(0, 16); f.lineTo(farW, 16); f.stroke();
    for (let ax = 0; ax < farW; ax += 42) {
      f.beginPath();
      f.moveTo(ax, 16); f.lineTo(ax, 34);
      f.quadraticCurveTo(ax + 21, 30, ax + 42, 34);
      f.lineTo(ax + 42, 16);
      f.stroke();
    }
    // distant pipes / vats on the foundry, tall arches on the core temple
    if (foundry) {
      for (let i = 0; i < 3; i++) {
        const py = rng.range(H * 0.12, groundY * 0.7);
        f.fillStyle = 'rgba(4, 8, 10, 0.55)';
        f.fillRect(0, py, farW, rng.range(8, 18));
      }
      for (let cx = rng.range(80, 200); cx < farW - 60; cx += rng.range(280, 420)) {
        const vw = rng.range(70, 120);
        const vh = rng.range(120, 190);
        f.fillStyle = 'rgba(4, 8, 10, 0.5)';
        f.fillRect(cx, groundY - vh, vw, vh);
        const vg = f.createLinearGradient(0, groundY - vh + 20, 0, groundY);
        vg.addColorStop(0, 'rgba(255, 130, 45, 0.10)');
        vg.addColorStop(1, 'rgba(255, 130, 45, 0)');
        f.fillStyle = vg;
        f.fillRect(cx + 8, groundY - vh + 20, vw - 16, vh - 20);
      }
    } else if (core) {
      for (let ax = rng.range(60, 180); ax < farW - 120; ax += rng.range(220, 340)) {
        f.fillStyle = 'rgba(4, 9, 11, 0.5)';
        f.beginPath();
        f.moveTo(ax, groundY);
        f.lineTo(ax, H * 0.22);
        f.quadraticCurveTo(ax + 80, H * 0.02, ax + 160, H * 0.22);
        f.lineTo(ax + 160, groundY);
        f.lineTo(ax + 130, groundY);
        f.lineTo(ax + 130, H * 0.26);
        f.quadraticCurveTo(ax + 80, H * 0.12, ax + 30, H * 0.26);
        f.lineTo(ax + 30, groundY);
        f.closePath();
        f.fill();
      }
    } else {
      // workshop: distant machinery silhouettes + chimney blocks
      let bx = -20;
      while (bx < farW + 20) {
        const bw = rng.range(70, 160);
        const bh = rng.range(40, 120);
        const by = groundY - bh - rng.range(0, 30);
        f.fillStyle = 'rgba(4, 8, 10, 0.45)';
        f.fillRect(bx, by, bw, bh + 60);
        if (rng.chance(0.5)) {
          const cw = rng.range(10, 20);
          const ch = rng.range(40, 100);
          f.fillRect(bx + bw * rng.range(0.2, 0.7), by - ch, cw, ch);
        }
        bx += bw + rng.range(12, 60);
      }
    }
    // pale light shafts from the tall windows (very soft, desaturated)
    for (let i = 0; i < 3; i++) {
      const sx = rng.range(0, farW);
      const sw = rng.range(50, 120);
      const sg = f.createLinearGradient(sx, 0, sx + sw * 0.5, groundY);
      sg.addColorStop(0, 'rgba(200, 230, 236, 0.055)');
      sg.addColorStop(1, 'rgba(0, 0, 0, 0)');
      f.fillStyle = sg;
      f.beginPath();
      f.moveTo(sx, 0);
      f.lineTo(sx + sw, 0);
      f.lineTo(sx + sw * 0.5 + 80, groundY);
      f.lineTo(sx - 24, groundY);
      f.closePath();
      f.fill();
    }
    // mist along the floor
    const mg = f.createLinearGradient(0, groundY - 120, 0, groundY + 4);
    mg.addColorStop(0, 'rgba(0,0,0,0)');
    mg.addColorStop(1, `${def.fog}66`);
    f.fillStyle = mg;
    f.fillRect(0, groundY - 120, farW, 124);

    // ---- mid layer: stone piers, pointed arches, chains, sparse warm lanterns ----
    const midW = Math.max(1100, W + 320);
    const mid = this.makeCanvas(midW, H);
    const m = mid.getContext('2d');
    // columns with capitals and bases
    let prevX = null;
    for (let cx = rng.range(70, 220); cx < midW; cx += rng.range(190, 300)) {
      const cw = rng.range(20, 34);
      const cg = m.createLinearGradient(cx, 0, cx + cw, 0);
      cg.addColorStop(0, 'rgba(6, 11, 13, 0.92)');
      cg.addColorStop(0.45, 'rgba(16, 26, 29, 0.92)');
      cg.addColorStop(1, 'rgba(4, 8, 10, 0.92)');
      m.fillStyle = cg;
      m.fillRect(cx, 0, cw, groundY);
      // capital + base
      m.fillStyle = 'rgba(10, 17, 19, 0.95)';
      m.fillRect(cx - 8, 42, cw + 16, 12);
      m.fillRect(cx - 7, groundY - 18, cw + 14, 18);
      // faint cold edge highlight
      m.fillStyle = 'rgba(180, 215, 222, 0.08)';
      m.fillRect(cx + 2, 54, 2, groundY - 72);
      // pointed arch to previous/next column
      if (prevX !== null) {
        const span = cx - (prevX + cw);
        if (span > 40 && span < 340) {
          m.strokeStyle = 'rgba(8, 14, 16, 0.85)';
          m.lineWidth = 5;
          m.beginPath();
          m.moveTo(prevX + cw, 54);
          m.quadraticCurveTo(prevX + cw + span * 0.5, -16, cx, 54);
          m.stroke();
          m.strokeStyle = 'rgba(170, 205, 212, 0.05)';
          m.lineWidth = 1.5;
          m.beginPath();
          m.moveTo(prevX + cw, 58);
          m.quadraticCurveTo(prevX + cw + span * 0.5, -8, cx, 58);
          m.stroke();
        }
      }
      prevX = cx;
    }
    // overhead beam / chain line
    m.fillStyle = 'rgba(5, 9, 11, 0.9)';
    m.fillRect(0, 30, midW, 8);
    // hanging chains
    for (let i = 0; i < 6; i++) {
      const lx = rng.range(40, midW - 40);
      const drop = rng.range(50, 150);
      m.strokeStyle = 'rgba(6, 11, 13, 0.85)';
      m.lineWidth = 2;
      m.setLineDash([5, 4]);
      m.beginPath(); m.moveTo(lx, 38); m.lineTo(lx, 38 + drop); m.stroke();
      m.setLineDash([]);
    }
    // warm lanterns / torches: the only warm light in the scene (soft amber halo, no neon)
    const lampCount = 3;
    for (let i = 0; i < lampCount; i++) {
      const lx = ((i + 0.5) / lampCount) * midW + rng.range(-70, 70);
      const ly = groundY - rng.range(120, 190);
      const rad = rng.range(46, 70);
      const lg = m.createRadialGradient(lx, ly, 0, lx, ly, rad);
      lg.addColorStop(0, `rgba(${WARM}, 0.42)`);
      lg.addColorStop(0.3, `rgba(${WARM}, 0.16)`);
      lg.addColorStop(1, 'rgba(0,0,0,0)');
      m.fillStyle = lg;
      m.beginPath(); m.arc(lx, ly, rad, 0, TAU); m.fill();
      // bracket + lantern
      m.strokeStyle = 'rgba(5, 9, 11, 0.95)';
      m.lineWidth = 2;
      m.beginPath(); m.moveTo(lx, ly - 24); m.lineTo(lx, ly - 8); m.stroke();
      m.fillStyle = 'rgba(8, 12, 14, 0.95)';
      m.beginPath();
      m.moveTo(lx - 7, ly - 8); m.lineTo(lx + 7, ly - 8); m.lineTo(lx + 5, ly + 10); m.lineTo(lx - 5, ly + 10);
      m.closePath(); m.fill();
      m.fillStyle = 'rgba(255, 205, 130, 0.95)';
      m.beginPath(); m.arc(lx, ly, 3.2, 0, TAU); m.fill();
    }
    // a few sagging cables
    m.strokeStyle = 'rgba(4, 8, 10, 0.8)';
    m.lineWidth = 1.5;
    for (let i = 0; i < 4; i++) {
      const x0 = rng.range(0, midW);
      const x1 = x0 + rng.range(160, 420);
      const y0 = rng.range(40, 84);
      const sag = rng.range(24, 70);
      m.beginPath(); m.moveTo(x0, y0); m.quadraticCurveTo((x0 + x1) / 2, y0 + sag, x1, rng.range(40, 80)); m.stroke();
    }
    return { far, farW, mid, midW };
  }

  getBg(def) {
    if (this.lastBiome !== def.key || !this.bg.has(def.key)) {
      this.lastBiome = def.key;
      this.bg.set(def.key, this.buildBackground(def));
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
    ctx.fillStyle = INK;
    ctx.fillRect(0, 0, this.vw, this.vh);

    const def = run.biomeDef;
    const arena = run.arena;
    const p = run.player;
    const groundY = this.groundY;

    // --- camera: hero closer to the centre of the frame ---
    const arenaKey = `${run.biomeIndex}:${run.arenaIndex}`;
    const target = clamp(p.x - W * 0.46, 0, Math.max(0, arena.width - W));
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

    // scene clipped to the 2.2:1 letterbox rectangle
    ctx.save();
    ctx.translate(this.sceneX, this.sceneY);
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    ctx.clip();

    // --- background layers ---
    const bg = this.getBg(def);
    ctx.fillStyle = def.bg[0];
    ctx.fillRect(0, 0, W, H);
    this.drawLayer(ctx, bg.far, bg.farW, camLeft * 0.14 + shake.x * 0.3, 0);
    this.drawLayer(ctx, bg.mid, bg.midW, camLeft * 0.34 + shake.x * 0.5, 0);

    // drifting fog bands (screen space, desaturated)
    ctx.save();
    for (let i = 0; i < 3; i++) {
      const fy = H * (0.42 + i * 0.16);
      const fx0 = ((time * (5 + i * 3) - camLeft * 0.2) % (W + 400)) - 200;
      const fg = ctx.createLinearGradient(fx0 - 260, 0, fx0 + 320, 0);
      fg.addColorStop(0, 'rgba(0,0,0,0)');
      fg.addColorStop(0.5, `${def.fog}${i === 1 ? '44' : '2c'}`);
      fg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = fg;
      ctx.fillRect(fx0 - 280, fy - 46, 620, 92);
    }
    ctx.restore();

    // playfield stage scrim: darkens the lower band behind the action so silhouettes pop
    const sg = ctx.createLinearGradient(0, groundY - 230, 0, groundY + 8);
    sg.addColorStop(0, 'rgba(4, 7, 9, 0)');
    sg.addColorStop(1, 'rgba(4, 7, 9, 0.62)');
    ctx.fillStyle = sg;
    ctx.fillRect(0, groundY - 230, W, 238);

    // --- gates (arena edges) ---
    this.drawGate(ctx, arena, camLeft, groundY, 0, false, def, run);
    this.drawGate(ctx, arena, camLeft, groundY, arena.width - 18, true, def, run);

    // --- platforms: stone ledges with brackets ---
    for (const pl of arena.platforms) {
      const [sx, sy] = toScreen(pl.x, pl.y);
      if (sx > W + 60 || sx + pl.w < -60) continue;
      ctx.fillStyle = '#0b1113';
      ctx.fillRect(sx, sy, pl.w, 14);
      const lg = ctx.createLinearGradient(0, sy, 0, sy + 14);
      lg.addColorStop(0, '#1b2629');
      lg.addColorStop(1, '#090e10');
      ctx.fillStyle = lg;
      ctx.fillRect(sx, sy, pl.w, 14);
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(sx + 4, sy + 14, pl.w - 8, 5);
      ctx.strokeStyle = 'rgba(14, 22, 25, 0.95)';
      ctx.lineWidth = 2;
      const posts = Math.max(2, Math.round(pl.w / 70));
      for (let i = 0; i <= posts; i++) {
        const px = sx + (pl.w * i) / posts;
        ctx.beginPath(); ctx.moveTo(px, sy + 14); ctx.lineTo(px, sy + 38); ctx.stroke();
        if (i < posts) {
          const nx = sx + (pl.w * (i + 1)) / posts;
          ctx.beginPath(); ctx.moveTo(px, sy + 14); ctx.lineTo(nx, sy + 38); ctx.lineTo(nx, sy + 14); ctx.stroke();
        }
      }
      // cold worn top edge (subtle, not a neon strip)
      ctx.fillStyle = 'rgba(180, 215, 222, 0.22)';
      ctx.fillRect(sx, sy, pl.w, 1.5);
      ctx.strokeStyle = 'rgba(10, 16, 18, 0.8)';
      ctx.lineWidth = 1;
      for (let vx = sx + 26; vx < sx + pl.w; vx += 46) {
        ctx.beginPath(); ctx.moveTo(vx, sy + 2); ctx.lineTo(vx, sy + 12); ctx.stroke();
      }
    }

    // --- ground band: stone floor with carved frieze ---
    const gg = ctx.createLinearGradient(0, groundY, 0, H);
    gg.addColorStop(0, '#131c1f');
    gg.addColorStop(0.22, '#0b1214');
    gg.addColorStop(1, '#050809');
    ctx.fillStyle = gg;
    ctx.fillRect(0, groundY, W, H - groundY);
    // worn stone lip (cold, low contrast)
    ctx.fillStyle = 'rgba(190, 222, 228, 0.26)';
    ctx.fillRect(0, groundY, W, 1.5);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.fillRect(0, groundY + 10, W, 4);
    // carved arcade frieze along the floor (like the reference's dark stone border)
    ctx.save();
    ctx.beginPath(); ctx.rect(0, groundY + 14, W, H - groundY - 14); ctx.clip();
    const off = -(camLeft % 56);
    for (let hx = off - 56; hx < W + 56; hx += 56) {
      ctx.strokeStyle = 'rgba(150, 185, 192, 0.10)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(hx, groundY + 30);
      ctx.quadraticCurveTo(hx + 28, groundY - 2 + 26, hx + 56, groundY + 30);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.beginPath();
      ctx.moveTo(hx, groundY + 32);
      ctx.lineTo(hx, H);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(0, groundY + 58, W, 2);
    ctx.restore();
    // floor slab seams
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.lineWidth = 1.5;
    const seamOff = -(camLeft % 120);
    for (let sx2 = seamOff; sx2 < W + 120; sx2 += 120) {
      ctx.beginPath(); ctx.moveTo(sx2, groundY + 1); ctx.lineTo(sx2 - 18, groundY + 12); ctx.stroke();
    }
    // sub-floor pillars
    ctx.fillStyle = 'rgba(10, 16, 18, 0.9)';
    const firstPillar = Math.floor(camLeft / 240) * 240;
    for (let wx = firstPillar; wx < camLeft + W + 240; wx += 240) {
      const sx = wx - camLeft + shake.x;
      ctx.fillRect(sx, groundY + 62, 26, H - groundY);
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(sx - 4, groundY + 58, 34, 6);
      ctx.fillStyle = 'rgba(10, 16, 18, 0.9)';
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
        const a = 0.10 + 0.14 * pulse;
        g2.addColorStop(0, 'rgba(255,170,90,0)');
        g2.addColorStop(0.6, `rgba(255,170,90,${a})`);
        g2.addColorStop(1, `rgba(255,205,130,${a + 0.10})`);
        ctx.fillStyle = g2;
        ctx.fillRect(sx - bw, 0, bw * 2, groundY);
        ctx.save();
        ctx.strokeStyle = 'rgba(230, 170, 100, 0.7)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(sx, groundY - 2, bw * 0.9, 8, 0, 0, TAU);
        ctx.stroke();
        ctx.restore();
      }
    }

    // --- enemies ---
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
    const vg = ctx.createRadialGradient(W * 0.5, H * 0.52, H * 0.34, W * 0.5, H * 0.52, H * 0.98);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.66)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
    const hpRatio = p.hp / p.maxHp;
    if (hpRatio < 0.3 && !p.dead && run.phase !== 'card') {
      const a = (0.3 - hpRatio) * 0.85 * (0.65 + 0.35 * Math.sin(time * 5));
      const rg = ctx.createRadialGradient(W * 0.5, H * 0.5, H * 0.28, W * 0.5, H * 0.5, H * 0.88);
      rg.addColorStop(0, 'rgba(0,0,0,0)');
      rg.addColorStop(1, `rgba(150,14,20,${a.toFixed(3)})`);
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, W, H);
    }
    if (fx.flash > 0.01) {
      ctx.save();
      ctx.globalAlpha = Math.min(0.5, fx.flash);
      ctx.fillStyle = fx.flashColor;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
    ctx.restore();

    // --- letterbox bars + subtle inner frame line ---
    ctx.fillStyle = INK;
    const vw = this.vw;
    const vh = this.vh;
    const sx0 = this.sceneX;
    const sy0 = this.sceneY;
    if (sy0 > 0) {
      ctx.fillRect(0, 0, vw, sy0);
      ctx.fillRect(0, sy0 + H, vw, vh - sy0 - H);
    }
    if (sx0 > 0) {
      ctx.fillRect(0, 0, sx0, vh);
      ctx.fillRect(sx0 + W, 0, vw - sx0 - W, vh);
    }
    ctx.strokeStyle = 'rgba(150, 185, 192, 0.16)';
    ctx.lineWidth = 1;
    ctx.strokeRect(sx0 + 0.5, sy0 + 0.5, W - 1, H - 1);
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
    const sx = wx - camLeft;
    if (sx > this.W + 40 || sx < -40) return;
    const open = run.phase === 'cleared';
    const gx = rightSide ? sx - 12 : sx;
    // stone jamb
    ctx.fillStyle = 'rgba(8, 13, 15, 0.96)';
    ctx.fillRect(gx, groundY - 214, 22, 214);
    ctx.fillStyle = 'rgba(170, 205, 212, 0.10)';
    ctx.fillRect(rightSide ? gx : gx + 20, groundY - 214, 2, 214);
    if (!open) {
      // iron portcullis bars (dark steel, faint cold glints)
      ctx.strokeStyle = 'rgba(58, 72, 76, 0.95)';
      ctx.lineWidth = 3;
      for (let i = 0; i < 4; i++) {
        const bx = gx + 3 + i * 5;
        ctx.beginPath(); ctx.moveTo(bx, groundY - 206); ctx.lineTo(bx, groundY); ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(120, 145, 150, 0.25)';
      ctx.lineWidth = 1;
      for (let i = 0; i < 4; i++) {
        const bx = gx + 3 + i * 5;
        ctx.beginPath(); ctx.moveTo(bx, groundY - 206); ctx.lineTo(bx, groundY); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(120, 55, 55, 0.35)';
      ctx.fillRect(rightSide ? gx - 2 : gx + 2, groundY - 150, 18, 3);
    } else {
      ctx.fillStyle = 'rgba(191, 233, 242, 0.55)';
      ctx.font = '700 11px "Arial Narrow", Arial, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText('ВПЕРЁД »', sx - 16, groundY - 190);
    }
    void def;
  }

  drawBonfire(ctx, run, toScreen, time, def) {
    const bx = run.arena.spawnX;
    const [sx, sy] = toScreen(bx, 0);
    if (sx < -90 || sx > this.W + 90) return;
    // ash mound + planted swords
    ctx.fillStyle = 'rgba(12, 15, 17, 0.95)';
    ctx.beginPath();
    ctx.ellipse(sx, sy - 2, 34, 10, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#2b3438';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(sx - 10, sy - 4); ctx.lineTo(sx - 2, sy - 36); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(sx + 12, sy - 4); ctx.lineTo(sx + 6, sy - 27); ctx.stroke();
    ctx.strokeStyle = '#5c6a6e';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(sx - 12, sy - 24); ctx.lineTo(sx + 2, sy - 22); ctx.stroke();
    // flame: layered blobs + warm glow (one of the two allowed light accents)
    const fl = 0.82 + 0.18 * Math.sin(time * 11) + 0.08 * Math.sin(time * 23.7);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const glow = ctx.createRadialGradient(sx, sy - 28, 2, sx, sy - 28, 112 * fl);
    glow.addColorStop(0, 'rgba(255, 179, 71, 0.34)');
    glow.addColorStop(0.35, 'rgba(255, 130, 50, 0.12)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(sx, sy - 28, 112 * fl, 0, TAU); ctx.fill();
    for (let i = 0; i < 4; i++) {
      const s = 1 - i * 0.2;
      const h = (44 - i * 5) * fl * s + 12;
      const wob = Math.sin(time * (7 + i * 2.3) + i) * 4;
      ctx.fillStyle = i === 3 ? 'rgba(255,248,220,0.95)' : i === 2 ? 'rgba(255,214,130,0.85)' : i === 1 ? 'rgba(255,158,72,0.72)' : 'rgba(230,110,45,0.55)';
      ctx.beginPath();
      ctx.moveTo(sx - 15 * s + wob * 0.4, sy - 6);
      ctx.quadraticCurveTo(sx - 20 * s + wob, sy - 6 - h * 0.55, sx + wob, sy - 6 - h);
      ctx.quadraticCurveTo(sx + 20 * s + wob, sy - 6 - h * 0.55, sx + 15 * s + wob * 0.4, sy - 6);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = 'rgba(230, 215, 190, 0.85)';
    ctx.font = '700 10px "Arial Narrow", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(4, 6, 8, 0.85)';
    ctx.strokeText('КОСТЁР', sx, sy + 22);
    ctx.fillText('КОСТЁР', sx, sy + 22);
    void def;
  }

  drawAltar(ctx, run, toScreen, time, def) {
    if (!run.arena.hasAltar) return;
    const ax = run.altarX();
    const [sx, sy] = toScreen(ax, 0);
    if (sx < -80 || sx > this.W + 80) return;
    const used = run.altarUsed;
    ctx.fillStyle = '#0a1012';
    ctx.fillRect(sx - 22, sy - 36, 44, 36);
    ctx.fillStyle = '#121d20';
    ctx.fillRect(sx - 28, sy - 44, 56, 10);
    ctx.fillStyle = used ? 'rgba(110, 128, 132, 0.35)' : 'rgba(191, 233, 242, 0.75)';
    ctx.fillRect(sx - 20, sy - 42, 40, 2);
    if (!used) {
      const bob = Math.sin(time * 2.4) * 4;
      const gy = sy - 86 + bob;
      ctx.save();
      ctx.translate(sx, gy);
      ctx.rotate(-0.55);
      const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 40);
      g.addColorStop(0, 'rgba(191, 233, 242, 0.22)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(0, 0, 40, 0, TAU); ctx.fill();
      ctx.fillStyle = '#cfdfe2';
      ctx.fillRect(-2, -32, 4, 54);
      ctx.fillStyle = '#6c7e82';
      ctx.fillRect(-10, 16, 20, 4);
      ctx.fillRect(-3, 20, 6, 14);
      ctx.restore();
      ctx.fillStyle = 'rgba(190, 215, 220, 0.7)';
      ctx.font = '700 9.5px "Arial Narrow", Arial, sans-serif';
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
    ctx.fillStyle = '#0c1315';
    ctx.fillRect(sx - 20, sy - 24, 40, 24);
    ctx.fillStyle = '#121d20';
    ctx.fillRect(sx - 24, sy - 34, 48, 12);
    ctx.strokeStyle = open ? 'rgba(140, 155, 158, 0.35)' : 'rgba(255, 179, 71, 0.65)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(sx - 20, sy - 24, 40, 24);
    if (!open) {
      ctx.fillStyle = 'rgba(255, 179, 71, 0.8)';
      ctx.fillRect(sx - 3, sy - 22, 6, 7);
    }
    if (!open) {
      ctx.fillStyle = 'rgba(230, 215, 190, 0.7)';
      ctx.font = '700 9.5px "Arial Narrow", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('СУНДУК', sx, sy - 42);
    }
    void def; void time;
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
    const g = ctx.createRadialGradient(sx, sy - 8, 2, sx, sy - 8, 52 * pulse);
    g.addColorStop(0, 'rgba(205, 222, 226, 0.42)');
    g.addColorStop(0.4, 'rgba(150, 175, 182, 0.14)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(sx, sy - 6, 52 * pulse, 22 * pulse, 0, 0, TAU); ctx.fill();
    for (let i = 0; i < 3; i++) {
      const wy = sy - 14 - ((time * 34 + i * 22) % 52);
      ctx.globalAlpha = 0.45 * (1 - ((time * 34 + i * 22) % 52) / 52);
      ctx.fillStyle = '#dbe6e8';
      ctx.beginPath(); ctx.arc(sx + Math.sin(time * 3 + i * 2) * 10, wy, 2, 0, TAU); ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = 'rgba(210, 225, 228, 0.7)';
    ctx.font = '700 9.5px "Arial Narrow", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ДУШИ', sx, sy - 58);
    void def;
  }

  drawHazards(ctx, run, toScreen, time, def) {
    const arena = run.arena;
    for (const h of arena.hazards) {
      if (h.type === 'spikes') {
        const [sx, sy] = toScreen(h.x, 0);
        if (sx > this.W + 40 || sx + h.w < -40) continue;
        ctx.fillStyle = '#0a1012';
        ctx.fillRect(sx, sy - 3, h.w, 6);
        const n = Math.max(3, Math.round(h.w / 14));
        // faint danger darkening on the floor strip (no neon glow)
        const dg = ctx.createLinearGradient(0, sy - 24, 0, sy);
        dg.addColorStop(0, 'rgba(190, 80, 80, 0)');
        dg.addColorStop(1, 'rgba(190, 80, 80, 0.16)');
        ctx.fillStyle = dg;
        ctx.fillRect(sx - 4, sy - 24, h.w + 8, 24);
        for (let i = 0; i < n; i++) {
          const tx = sx + (i + 0.5) * (h.w / n);
          ctx.fillStyle = '#3d4b4f';
          ctx.beginPath();
          ctx.moveTo(tx - 6, sy - 2); ctx.lineTo(tx, sy - 25); ctx.lineTo(tx + 6, sy - 2);
          ctx.closePath(); ctx.fill();
          ctx.fillStyle = '#7d9297';
          ctx.beginPath();
          ctx.moveTo(tx - 6, sy - 2); ctx.lineTo(tx, sy - 25); ctx.lineTo(tx - 1, sy - 2);
          ctx.closePath(); ctx.fill();
          ctx.fillStyle = '#b25a52';
          ctx.beginPath();
          ctx.moveTo(tx - 2.2, sy - 15); ctx.lineTo(tx, sy - 26); ctx.lineTo(tx + 2.2, sy - 15);
          ctx.closePath(); ctx.fill();
        }
      } else if (h.type === 'saw') {
        const st = hazardState(h, run.arenaTime);
        const [sx, sy] = toScreen(st.x, h.r * 0.78);
        if (sx < -h.r - 30 || sx > this.W + h.r + 30) continue;
        const gy = toScreen(0, 0)[1];
        const [rx1] = toScreen(h.x1, 0);
        const [rx2] = toScreen(h.x2, 0);
        ctx.fillStyle = 'rgba(12, 18, 20, 0.9)';
        ctx.fillRect(rx1, gy - 4, rx2 - rx1, 4);
        const rot = time * (h.speed / h.r) * 1.4;
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(rot);
        const teeth = 12;
        for (let i = 0; i < teeth; i++) {
          const a = (i / teeth) * TAU;
          ctx.save();
          ctx.rotate(a);
          ctx.fillStyle = '#3a2520';
          ctx.beginPath();
          ctx.moveTo(h.r * 0.72, -h.r * 0.2); ctx.lineTo(h.r * 1.34, 0); ctx.lineTo(h.r * 0.72, h.r * 0.2);
          ctx.closePath(); ctx.fill();
          ctx.fillStyle = 'rgba(190, 110, 70, 0.8)';
          ctx.beginPath();
          ctx.moveTo(h.r * 1.16, -h.r * 0.07); ctx.lineTo(h.r * 1.36, 0); ctx.lineTo(h.r * 1.16, h.r * 0.07);
          ctx.closePath(); ctx.fill();
          ctx.restore();
        }
        ctx.fillStyle = '#0d1315';
        ctx.beginPath(); ctx.arc(0, 0, h.r * 0.86, 0, TAU); ctx.fill();
        ctx.strokeStyle = 'rgba(150, 100, 75, 0.7)';
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(0, 0, h.r * 0.82, 0, TAU); ctx.stroke();
        ctx.fillStyle = '#2a3538';
        ctx.beginPath(); ctx.arc(0, 0, h.r * 0.28, 0, TAU); ctx.fill();
        ctx.strokeStyle = 'rgba(180, 150, 120, 0.45)';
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
        let hh;
        if (st.u < 0.23) hh = 168 + 14 * Math.sin(time * 14);
        else if (st.u < 0.30) hh = 16;
        else hh = 16 + (168 - 16) * easeOut(Math.min(1, (st.u - 0.30) / 0.55));
        const warn = st.u < 0.23 ? Math.min(1, st.u / 0.2) : 0;
        const hy = sy - hh;
        ctx.fillStyle = '#0d1416';
        ctx.fillRect(sx - 9, 0, 18, hy);
        ctx.fillStyle = 'rgba(180, 210, 216, 0.06)';
        ctx.fillRect(sx - 9, 0, 3, hy);
        if (warn > 0) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = warn * (0.25 + 0.2 * Math.sin(time * 22));
          const wg = ctx.createLinearGradient(0, sy, 0, sy - 84);
          wg.addColorStop(0, 'rgba(210, 95, 70, 0.42)');
          wg.addColorStop(1, 'rgba(210, 95, 70, 0)');
          ctx.fillStyle = wg;
          ctx.fillRect(sx - h.w / 2, sy - 84, h.w, 84);
          ctx.restore();
          ctx.fillStyle = `rgba(220, 120, 95, ${0.4 + 0.4 * Math.sin(time * 22)})`;
          ctx.beginPath();
          ctx.moveTo(sx - 10, sy - 148); ctx.lineTo(sx + 10, sy - 148); ctx.lineTo(sx, sy - 128);
          ctx.closePath(); ctx.fill();
        }
        ctx.fillStyle = '#141f22';
        ctx.fillRect(sx - h.w / 2, hy, h.w, 44);
        ctx.fillStyle = '#1d2c30';
        ctx.fillRect(sx - h.w / 2 + 6, hy + 6, h.w - 12, 10);
        ctx.fillStyle = 'rgba(190, 145, 80, 0.7)';
        for (let i = 0; i < 5; i++) {
          const tx = sx - h.w / 2 + 8 + i * ((h.w - 16) / 4);
          ctx.beginPath();
          ctx.moveTo(tx - 6, hy + 44); ctx.lineTo(tx + 6, hy + 44); ctx.lineTo(tx, hy + 58);
          ctx.closePath(); ctx.fill();
        }
        ctx.strokeStyle = 'rgba(140, 165, 170, 0.3)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(sx - h.w / 2, hy, h.w, 44);
      }
    }
    void def;
  }

  enemyAnim(e, time) {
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
  }

  drawEnemy(ctx, run, e, toScreen, time, def) {
    const [sx, sy] = toScreen(e.x, 0);
    if (sx < -300 || sx > this.W + 300) return;
    const sp = this.sprites;
    const key = e.type;
    const anim = this.enemyAnim(e, time);
    const fade = e.dead ? Math.max(0, 1 - Math.max(0, e.st - 1.0) / 0.6) : 1;
    const flash = e.hurtFlash > 0 ? Math.min(1, (e.hurtFlash / 0.12) * 0.75) : 0;
    const charMeta = sp.char(key);
    const spriteH = charMeta?.drawH || e.def.bodyH * 1.5;

    // shadow blob
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.beginPath();
    ctx.ellipse(sx, sy + 1, Math.max(14, e.def.bodyW * 0.6), 4.5, 0, 0, TAU);
    ctx.fill();

    // windup telegraph: ground arc + small warning mark (muted red / amber, readable, not neon)
    if (!e.dead && e.state === 'windup' && e.attack) {
      const spec = e.attack.spec;
      const u = Math.min(1, e.st / Math.max(0.01, spec.windup));
      const isRanged = !!spec.rain || spec.reach === 0;
      const col = isRanged ? 'rgba(230, 170, 95, 0.9)' : 'rgba(210, 95, 85, 0.9)';
      if (!spec.rain) {
        const reach = (spec.reach || 0) + (spec.lunge || 0);
        ctx.save();
        ctx.globalAlpha = 0.3 + 0.5 * u;
        ctx.strokeStyle = col;
        ctx.lineWidth = 2.5;
        if (e.facing > 0) { ctx.beginPath(); ctx.ellipse(sx + reach * 0.45, sy - 1, reach * 0.55, 6, 0, Math.PI, TAU); ctx.stroke(); }
        else { ctx.beginPath(); ctx.ellipse(sx - reach * 0.45, sy - 1, reach * 0.55, 6, 0, Math.PI, TAU); ctx.stroke(); }
        ctx.restore();
        const hy = sy - spriteH * 1.05 - (e.isBoss ? 40 : 14) - 8 * u;
        ctx.save();
        ctx.globalAlpha = 0.55 + 0.45 * Math.abs(Math.sin(time * 16));
        ctx.fillStyle = col;
        const ts = e.isBoss ? 12 : 7;
        ctx.beginPath();
        ctx.moveTo(sx, hy - ts * 1.5); ctx.lineTo(sx + ts, hy); ctx.lineTo(sx - ts, hy);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#0a0c10';
        ctx.fillRect(sx - ts * 0.14, hy - ts * 1.05, ts * 0.28, ts * 0.62);
        ctx.restore();
      }
    }

    // boss phase-2 ember aura (warm, subtle)
    if (e.isBoss && e.phase === 2 && e.alive && !e.dead) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const pulse = 0.6 + 0.4 * Math.sin(time * (e.phase === 2 ? 9 : 4));
      const gr = 130 * (0.9 + 0.1 * pulse);
      const g = ctx.createRadialGradient(sx, sy - spriteH * 0.55, 10, sx, sy - spriteH * 0.55, gr);
      g.addColorStop(0, `rgba(255, 140, 60, ${0.16 + 0.1 * pulse})`);
      g.addColorStop(0.5, 'rgba(255, 110, 40, 0.05)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(sx, sy - spriteH * 0.55, gr, 0, TAU); ctx.fill();
      ctx.restore();
    }

    sp.draw(ctx, key, anim.name, anim.t ?? 0, sx, sy, e.facing, { flash, progress: anim.progress ?? null, alpha: fade });

    // phase-2 embers
    if (e.isBoss && e.phase === 2 && e.alive) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const n = 8;
      for (let i = 0; i < n; i++) {
        const ph = (time * 0.9 + i * 0.37) % 1;
        const ex = sx + Math.sin(i * 2.1 + time * 1.7) * 64 - e.facing * 10;
        const ey = sy - 20 - ph * 190;
        ctx.globalAlpha = (1 - ph) * 0.7;
        ctx.fillStyle = '#e8a050';
        ctx.beginPath(); ctx.arc(ex, ey, 2.2, 0, TAU); ctx.fill();
      }
      ctx.restore();
    }

    // small plain red HP strip above every living enemy (no frame, no glow)
    if (e.alive && !e.isBoss) {
      const bw = e.def.mini ? 54 : 30;
      const by = sy - spriteH - (e.def.mini ? 14 : 8);
      ctx.fillStyle = 'rgba(8, 6, 6, 0.62)';
      ctx.fillRect(sx - bw / 2, by, bw, e.def.mini ? 4 : 3);
      ctx.fillStyle = e.def.mini ? '#c07a3e' : '#b83c3c';
      ctx.fillRect(sx - bw / 2, by, bw * Math.max(0, e.hp / e.maxHp), e.def.mini ? 4 : 3);
      if (e.def.guard) {
        ctx.fillStyle = 'rgba(170, 200, 205, 0.75)';
        ctx.fillRect(sx - bw / 2, by + (e.def.mini ? 5 : 4), bw * Math.max(0, e.poise / e.poiseMax), 1.5);
      }
    }
    void def;
  }

  playerAnim(p, time) {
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
        // run cycle is authored in atlas.json (12 frames @ 18 fps = 0.67 s per stride pair);
        // playback is driven by wall time at 1x — no multiplier (2.4x made the legs vibrate)
        return { name: 'run', t: time };
      case 'jump':
        return { name: 'jump', progress: Math.min(0.999, p.st / PLAYER.jump.dur) };
      default:
        return { name: 'idle', t: time };
    }
  }

  drawPlayer(ctx, run, toScreen, time, def) {
    const p = run.player;
    const py = p.y || 0;
    const [sx, syGround] = toScreen(p.x, 0);
    // jump lifts the sprite; the shadow stays on the floor and shrinks with height
    const sy = syGround - py;
    const sp = this.sprites;
    const charMeta = sp.char('hero');
    const spriteH = charMeta?.drawH || 112;
    // shadow
    const shK = 1 - 0.55 * Math.min(1, py / (PLAYER.jump.height || 78));
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.beginPath();
    ctx.ellipse(sx, syGround + 1, 22 * shK, 4.5 * shK, 0, 0, TAU);
    ctx.fill();

    // roll i-frame shimmer: faint cold ellipse
    if (p.state === 'roll' && p.isInvulnerable()) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.22 + 0.16 * Math.sin(time * 40);
      ctx.strokeStyle = `rgb(${COLD})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.ellipse(sx, sy - spriteH * 0.32, 24, spriteH * 0.34, 0, 0, TAU); ctx.stroke();
      ctx.restore();
    }
    // heavy charge aura: cold pale (attack flash accent)
    if (p.state === 'heavyCharge') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const r = 26 + p.charge * 30;
      const a = 0.16 + 0.34 * p.charge;
      const g = ctx.createRadialGradient(sx, sy - spriteH * 0.45, 4, sx, sy - spriteH * 0.45, r);
      g.addColorStop(0, `rgba(210, 240, 246, ${a})`);
      g.addColorStop(0.5, `rgba(170, 215, 224, ${a * 0.4})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(sx, sy - spriteH * 0.45, r, 0, TAU); ctx.fill();
      ctx.strokeStyle = `rgba(225, 245, 250, ${0.4 + 0.35 * p.charge})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(sx, sy - spriteH * 0.45, 34, -Math.PI / 2, -Math.PI / 2 + TAU * p.charge); ctx.stroke();
      ctx.restore();
    }
    // heal glow (warm amber)
    if (p.state === 'heal' && p.st >= PLAYER.flaskHealAt * 0.5 && p.st < PLAYER.flaskHealAt + 0.15) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(sx, sy - spriteH * 0.45, 2, sx, sy - spriteH * 0.45, 48);
      g.addColorStop(0, 'rgba(255, 179, 71, 0.32)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(sx, sy - spriteH * 0.45, 48, 0, TAU); ctx.fill();
      ctx.restore();
    }

    const anim = this.playerAnim(p, time);
    const invulnBlink = p.invuln > 0 && p.state !== 'roll' && !p.dead ? 0.6 + 0.4 * Math.sin(time * 40) : 1;
    const flash = p.state === 'hurt' && p.st < 0.08 ? 0.6 : (p.state === 'heal' && p.st > PLAYER.flaskHealAt && p.st < PLAYER.flaskHealAt + 0.08 ? 0.4 : 0);
    // subtle cold rim glow behind the hero so the silhouette reads on the dark stone
    if (!p.dead) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const gg = ctx.createRadialGradient(sx, sy - spriteH * 0.5, 6, sx, sy - spriteH * 0.5, spriteH * 0.85);
      gg.addColorStop(0, 'rgba(150, 195, 205, 0.10)');
      gg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gg;
      ctx.beginPath(); ctx.arc(sx, sy - spriteH * 0.5, spriteH * 0.85, 0, TAU); ctx.fill();
      ctx.restore();
    }
    sp.draw(ctx, 'hero', anim.name, anim.t ?? 0, sx, sy, p.facing, { flash, progress: anim.progress ?? null, alpha: invulnBlink });

    // ranged muzzle flash: cold pale spark
    if (p.weapon.archetype === 'ranged' && p.attack && (p.state === 'attack' || p.state === 'heavy')) {
      const spec = p.attack.spec;
      if (p.st >= spec.windup && p.st < spec.windup + spec.active + 0.05) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = 'rgba(220, 244, 248, 0.85)';
        ctx.beginPath(); ctx.arc(sx + p.facing * 30, sy - spriteH * 0.42, p.state === 'heavy' ? 10 : 6, 0, TAU); ctx.fill();
        ctx.restore();
      }
    }
    void def;
  }

  drawProjectiles(ctx, run, toScreen, time, def) {
    for (const pr of run.projectiles) {
      if (pr.dead) continue;
      const [sx, sy] = toScreen(pr.x, pr.y);
      if (sx < -80 || sx > this.W + 80) continue;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      if (pr.kind === 'shockwave') {
        const dir = Math.sign(pr.vx) || 1;
        const gym = toScreen(0, 0)[1];
        const g = ctx.createLinearGradient(sx - 30 * dir, 0, sx + 34 * dir, 0);
        g.addColorStop(0, 'rgba(230, 120, 50, 0)');
        g.addColorStop(0.5, 'rgba(240, 160, 80, 0.75)');
        g.addColorStop(1, 'rgba(255, 235, 190, 0.9)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(sx - 40 * dir, gym);
        ctx.lineTo(sx + 8 * dir, toScreen(0, 62)[1]);
        ctx.lineTo(sx + 40 * dir, toScreen(0, 10)[1]);
        ctx.lineTo(sx + 40 * dir, gym);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(255, 220, 160, 0.85)';
        ctx.beginPath();
        ctx.moveTo(sx - 6 * dir, gym);
        ctx.lineTo(sx + 12 * dir, toScreen(0, 50 + 6 * Math.sin(time * 30 + pr.x))[1]);
        ctx.lineTo(sx + 30 * dir, gym);
        ctx.closePath();
        ctx.fill();
      } else if (pr.owner === 'player') {
        // repeater bolt: cold white-cyan streak (blade-flash accent)
        const dir = Math.sign(pr.vx) || 1;
        const len = pr.heavy ? 56 : 34;
        const g = ctx.createLinearGradient(sx - len * dir, 0, sx + 12 * dir, 0);
        g.addColorStop(0, 'rgba(190, 230, 240, 0)');
        g.addColorStop(0.5, 'rgba(200, 236, 244, 0.7)');
        g.addColorStop(1, 'rgba(245, 252, 255, 1)');
        ctx.strokeStyle = g;
        ctx.lineCap = 'round';
        ctx.lineWidth = pr.heavy ? 6 : 3.5;
        ctx.beginPath(); ctx.moveTo(sx - len * dir, sy); ctx.lineTo(sx + 8 * dir, sy); ctx.stroke();
        ctx.fillStyle = '#f4fbfd';
        ctx.beginPath(); ctx.arc(sx + 6 * dir, sy, pr.heavy ? 4 : 2.5, 0, TAU); ctx.fill();
      } else {
        // enemy bolt: warm ember/rust glob
        const g = ctx.createRadialGradient(sx, sy, 1, sx, sy, 14);
        g.addColorStop(0, 'rgba(255, 235, 200, 1)');
        g.addColorStop(0.4, 'rgba(230, 150, 80, 0.8)');
        g.addColorStop(1, 'rgba(170, 80, 40, 0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(sx, sy, 14, 0, TAU); ctx.fill();
        ctx.strokeStyle = 'rgba(230, 160, 100, 0.5)';
        ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.moveTo(sx - Math.sign(pr.vx) * 8, sy); ctx.lineTo(sx - Math.sign(pr.vx) * 30, sy); ctx.stroke();
      }
      ctx.restore();
    }
    void def;
  }

  drawForeground(ctx, camLeft, groundY, def, time) {
    // dark stone piers / hanging chains hugging the screen edges, moving faster than the action
    const W = this.W;
    const H = this.H;
    const off = (camLeft * 1.3) % 560;
    ctx.save();
    ctx.fillStyle = 'rgba(3, 6, 8, 0.94)';
    for (let i = -1; i < Math.ceil(W / 560) + 2; i++) {
      const x = i * 560 - off;
      // low broken parapet block bottom-left
      ctx.beginPath();
      ctx.moveTo(x, H);
      ctx.lineTo(x, H - 34);
      ctx.lineTo(x + 18, H - 44);
      ctx.lineTo(x + 104, H - 44);
      ctx.lineTo(x + 104, H);
      ctx.closePath();
      ctx.fill();
      // hanging chain with hook on the top right of the tile
      const cx = x + 420 + Math.sin(time * 0.6) * 3;
      ctx.strokeStyle = 'rgba(3, 6, 8, 0.9)';
      ctx.lineWidth = 3;
      ctx.setLineDash([6, 4]);
      ctx.beginPath(); ctx.moveTo(cx, 0); ctx.lineTo(cx, 58); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(3, 6, 8, 0.94)';
      ctx.beginPath(); ctx.moveTo(cx - 8, 58); ctx.lineTo(cx + 8, 58); ctx.lineTo(cx + 4, 74); ctx.lineTo(cx - 4, 74); ctx.closePath(); ctx.fill();
    }
    // faint cold edge on the parapet tops
    ctx.strokeStyle = 'rgba(180, 215, 222, 0.10)';
    ctx.lineWidth = 1.5;
    for (let i = -1; i < Math.ceil(W / 560) + 2; i++) {
      const x = i * 560 - off;
      ctx.beginPath(); ctx.moveTo(x + 18, H - 44); ctx.lineTo(x + 104, H - 44); ctx.stroke();
    }
    ctx.restore();
    void groundY; void def;
  }
}
