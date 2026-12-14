#!/usr/bin/env python3
"""Downscale raw Playwright screenshots (2532x1170 / 1688x780) into docs/screens (1266x585 PNG, optimized).

    python3 tools/resize_shots.py --raw tmp/rawshots --extra tmp/shots --out docs/screens
"""
import os
import sys
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

# output name -> (source dir key, file name)
PLAN = [
    ('01-menu', 'raw', '01-menu.png'),
    ('02-meta', 'raw', '02-meta.png'),
    ('02-forge', 'raw', '02-forge.png'),
    ('03-run-start', 'raw', '03-run-start.png'),
    ('04-combat', 'raw', '04-combat.png'),
    ('05-cards', 'raw', '05-cards.png'),
    ('06-foundry', 'raw', '06-foundry.png'),
    ('07-warden', 'raw', '07-warden.png'),
    ('08-boss-phase1', 'raw', '08-boss-phase1.png'),
    ('09-boss-phase2', 'raw', '09-boss-phase2.png'),
    ('10-core-biome', 'raw', '10-core-biome.png'),
    ('11-pause', 'extra', '09-pause.png'),
    ('12-victory', 'raw', '12-victory.png'),
]
TARGET = (1266, 585)


def main():
    args = sys.argv[1:]
    raw = extra = out = None
    i = 0
    while i < len(args):
        if args[i] == '--raw':
            raw = args[i + 1]; i += 2
        elif args[i] == '--extra':
            extra = args[i + 1]; i += 2
        elif args[i] == '--out':
            out = args[i + 1]; i += 2
        else:
            i += 1
    raw = raw or os.path.join(ROOT, 'tmp', 'rawshots')
    extra = extra or os.path.join(ROOT, 'tmp', 'shots')
    out = out or os.path.join(ROOT, 'docs', 'screens')
    os.makedirs(out, exist_ok=True)
    dirs = {'raw': raw, 'extra': extra}
    for name, dkey, src in PLAN:
        path = os.path.join(dirs[dkey], src)
        if not os.path.exists(path):
            print('missing (skip):', name, '<-', path)
            continue
        im = Image.open(path).convert('RGB')
        w, h = im.size
        scale = min(TARGET[0] / w, TARGET[1] / h)
        nw, nh = int(round(w * scale)), int(round(h * scale))
        im = im.resize((nw, nh), Image.LANCZOS)
        canvas = Image.new('RGB', TARGET, (5, 7, 10))
        canvas.paste(im, ((TARGET[0] - nw) // 2, (TARGET[1] - nh) // 2))
        dst = os.path.join(out, name + '.png')
        canvas.save(dst, optimize=True)
        print(f'{name}: {w}x{h} -> {TARGET[0]}x{TARGET[1]} ({os.path.getsize(dst) // 1024} KB)')


if __name__ == '__main__':
    main()
