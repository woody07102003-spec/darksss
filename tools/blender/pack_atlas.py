#!/usr/bin/env python3
"""Pack the rendered DARKSSS frames into the game atlas.

    python3 tools/blender/pack_atlas.py

Reads assets/sprites/manifest.json + assets/sprites/frames/**, writes
  assets/sprites/atlas.png        RGBA sprite atlas
  assets/sprites/atlas.json       frame rects, anchor, on-screen scale, anims (fps/loop)
  assets/sprites/contact-sheet.png preview grid of every animation
Deterministic: sorted inputs, shelf packing, no randomness.
"""
import json
import os
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
SPRITES = os.path.join(ROOT, 'assets', 'sprites')
ATLAS_MAX_W = 4000
PAD = 2


def main():
    manifest = json.load(open(os.path.join(SPRITES, 'manifest.json')))
    items = []
    for cname in sorted(manifest['characters']):
        meta = manifest['characters'][cname]
        for anim in sorted(meta['anims']):
            for i, rel in enumerate(meta['anims'][anim]['frames']):
                path = os.path.join(SPRITES, 'frames', rel)
                full = Image.open(path).convert('RGBA')
                bbox = full.getchannel('A').point(lambda v: 255 if v > 6 else 0).getbbox()
                if bbox is None:
                    bbox = (0, 0, full.size[0], full.size[1])
                # 2px safety border so bilinear sampling at the edge never picks up neighbours
                x0 = max(0, bbox[0] - 2)
                y0 = max(0, bbox[1] - 2)
                x1 = min(full.size[0], bbox[2] + 2)
                y1 = min(full.size[1], bbox[3] + 2)
                im = full.crop((x0, y0, x1, y1))
                items.append((cname, anim, i, rel, im, x0, y0))

    # shelf packing: tallest first, then widest
    items.sort(key=lambda it: (-it[4].size[1], -it[4].size[0], it[3]))
    placements = []
    x = y = row_h = 0
    for cname, anim, i, rel, im, ox, oy in items:
        w, h = im.size
        if x + w + PAD > ATLAS_MAX_W:
            x = 0
            y += row_h + PAD
            row_h = 0
        placements.append((cname, anim, i, rel, im, x, y, ox, oy))
        x += w + PAD
        row_h = max(row_h, h)
    atlas_w = max(p[5] + p[4].size[0] for p in placements)
    atlas_w = ((atlas_w + 3) // 4) * 4
    atlas_h = ((y + row_h + 3) // 4) * 4

    atlas = Image.new('RGBA', (atlas_w, atlas_h), (0, 0, 0, 0))
    rects = {}
    for cname, anim, i, rel, im, px, py, ox, oy in placements:
        atlas.alpha_composite(im, (px, py))
        # x,y,w,h in the atlas + ox,oy = crop offset inside the original frame (for the anchor)
        rects[rel] = [px, py, im.size[0], im.size[1], ox, oy]
    atlas.save(os.path.join(SPRITES, 'atlas.png'), optimize=True)

    out = {
        'image': 'atlas.png', 'width': atlas_w, 'height': atlas_h,
        'samples': manifest.get('samples'),
        'note': 'frame = [x,y,w,h,ox,oy] in atlas.png; ox,oy = crop offset inside the original frameW x frameH canvas. Draw at (feetX - anchor[0]*frameW*scale + ox*scale, feetY - anchor[1]*frameH*scale + oy*scale) with size w*scale x h*scale. scale = on-screen px per atlas px at 844x390.',
        'characters': {},
    }
    for cname in sorted(manifest['characters']):
        meta = manifest['characters'][cname]
        anims = {}
        for anim in sorted(meta['anims']):
            info = meta['anims'][anim]
            anims[anim] = {'fps': info['fps'], 'loop': info['loop'], 'frames': [rects[r] for r in info['frames']]}
        out['characters'][cname] = {
            'frameW': meta['frameW'], 'frameH': meta['frameH'], 'scale': meta['scale'],
            'drawH': meta['drawH'], 'anchor': meta['anchor'], 'anims': anims,
        }
    with open(os.path.join(SPRITES, 'atlas.json'), 'w') as f:
        json.dump(out, f, indent=1, sort_keys=True)

    # ---- contact sheet: one row per (character, anim), all frames ----
    cell = 118
    label_w = 140
    rows = []
    order = {
        'hero': ['idle', 'run', 'jump', 'attack1', 'attack2', 'attack3', 'heavy', 'roll', 'hurt', 'heal', 'death'],
        'husk': ['move', 'attack', 'hurt', 'death'],
        'sentinel': ['move', 'attack', 'hurt', 'death'],
        'spitter': ['move', 'attack', 'hurt', 'death'],
        'hound': ['move', 'attack', 'hurt', 'death'],
        'warden': ['move', 'attack1', 'attack2', 'hurt', 'death'],
        'boss': ['move', 'attack1', 'attack2', 'phase2', 'hurt', 'death'],
    }
    for cname, anims in order.items():
        meta = manifest['characters'][cname]
        for anim in anims:
            if anim in meta['anims']:
                rows.append((cname, anim, meta['anims'][anim]['frames']))
    max_cols = max(len(r[2]) for r in rows)
    sheet_w = label_w + max_cols * (cell + 4)
    sheet_h = len(rows) * (cell + 4) + 8
    sheet = Image.new('RGBA', (sheet_w, sheet_h), (14, 21, 24, 255))
    draw = ImageDraw.Draw(sheet)
    for ri, (cname, anim, files) in enumerate(rows):
        yy = 4 + ri * (cell + 4)
        draw.text((6, yy + cell // 2 - 6), f'{cname}\n{anim}', fill=(214, 228, 232, 255))
        for ci, rel in enumerate(files):
            im = Image.open(os.path.join(SPRITES, 'frames', rel)).convert('RGBA')
            resample = getattr(Image, 'Resampling', Image).LANCZOS
            im.thumbnail((cell, cell), resample)
            xx = label_w + ci * (cell + 4) + (cell - im.size[0]) // 2
            sheet.alpha_composite(im, (xx, yy + (cell - im.size[1]) // 2))
    sheet.convert('RGB').save(os.path.join(SPRITES, 'contact-sheet.png'))

    print(f'atlas: {atlas_w}x{atlas_h}px, {len(placements)} frames, {os.path.getsize(os.path.join(SPRITES, "atlas.png")) // 1024} KB')
    for cname, meta in out['characters'].items():
        n = sum(len(a['frames']) for a in meta['anims'].values())
        print(f'  {cname:9s} frame {meta["frameW"]}px  scale {meta["scale"]}  drawH {meta["drawH"]}  anchor {meta["anchor"]}  anims {len(meta["anims"])}  frames {n}')
    print(f'contact sheet: {sheet_w}x{sheet_h}px')


if __name__ == '__main__':
    main()
