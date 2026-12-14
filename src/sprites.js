// Atlas loader + animation playback for the canvas renderer.
// atlas.json: characters[name] = {frameW, frameH, scale, drawH, anchor:[ax,ay], anims:{name:{fps,loop,frames:[[x,y,w,h,ox,oy],...]}}}

export async function loadAtlas(url = 'assets/sprites/atlas.json') {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`atlas.json: HTTP ${res.status}`);
  const atlas = await res.json();
  const img = new Image();
  img.decoding = 'async';
  img.src = `assets/sprites/${atlas.image}`;
  await new Promise((resolve, reject) => {
    img.onload = resolve;
    img.onerror = () => reject(new Error('atlas.png failed to load'));
  });
  return new Sprites(atlas, img);
}

export class Sprites {
  constructor(atlas, img) {
    this.atlas = atlas;
    this.img = img;
    this.warned = new Set();
  }

  char(name) {
    return this.atlas.characters[name] || null;
  }

  anim(name, anim) {
    const c = this.char(name);
    if (!c) return null;
    return c.anims[anim] || c.anims.idle || c.anims.move || null;
  }

  /** Pick the frame rect for time t (seconds) inside anim. */
  frame(name, animName, t, progress = null) {
    const c = this.char(name);
    const a = this.anim(name, animName);
    if (!c || !a) return null;
    const n = a.frames.length;
    let idx;
    if (progress !== null) {
      idx = Math.max(0, Math.min(n - 1, Math.floor(progress * n)));
    } else if (a.loop) {
      idx = Math.floor(t * a.fps) % n;
    } else {
      idx = Math.min(n - 1, Math.floor(t * a.fps));
    }
    if (idx < 0) idx = 0;
    return { rect: a.frames[idx], char: c };
  }

  /**
   * Draw a character animation anchored at its feet (x, y) in current canvas coordinates.
   * facing: +1 right, -1 left. opts: {alpha, scaleMul, flash, progress}
   */
  draw(ctx, name, animName, t, x, y, facing = 1, opts = {}) {
    const f = this.frame(name, animName, t, opts.progress ?? null);
    if (!f) return;
    const { rect, char } = f;
    const s = char.scale * (opts.scaleMul || 1);
    const w = rect[2] * s;
    const h = rect[3] * s;
    const dx = -char.anchor[0] * char.frameW * s + rect[4] * s;
    const dy = -char.anchor[1] * char.frameH * s + rect[5] * s;
    const alpha = opts.alpha ?? 1;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    if (facing < 0) ctx.scale(-1, 1);
    ctx.drawImage(this.img, rect[0], rect[1], rect[2], rect[3], dx, dy, w, h);
    if (opts.flash) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.min(1, opts.flash) * alpha;
      ctx.drawImage(this.img, rect[0], rect[1], rect[2], rect[3], dx, dy, w, h);
    }
    ctx.restore();
  }
}
