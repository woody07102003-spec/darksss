#!/usr/bin/env python3
"""Generate DARKSSS PWA icons (procedural, PIL): dark hex badge with neon rim, sword rune and embers.
    python3 tools/make_icons.py   ->  assets/icons/{icon-192,icon-512,icon-maskable-512,apple-touch-icon}.png
"""
import math
import os
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'assets', 'icons')
SS = 4  # supersampling

CYAN = (25, 217, 255)
PINK = (255, 43, 214)
GOLD = (255, 208, 96)
BG0 = (5, 7, 10)
BG1 = (18, 12, 34)


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def hexagon(cx, cy, r, rot=math.pi / 6):
    return [(cx + math.cos(rot + i * math.pi / 3) * r, cy + math.sin(rot + i * math.pi / 3) * r) for i in range(6)]


def make_icon(size, maskable=False, opaque=True):
    S = size * SS
    img = Image.new('RGBA', (S, S), (*BG0, 255))
    # background: diagonal gradient + radial glow
    grad = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    gp = grad.load()
    for y in range(S):
        for x in range(0, S, 4):
            t = (x + y) / (2 * S)
            c = lerp(BG1, BG0, t)
            for k in range(4):
                if x + k < S:
                    gp[x + k, y] = (*c, 255)
    img.alpha_composite(grad)
    glow = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse([S * 0.12, S * 0.1, S * 0.88, S * 0.86], fill=(120, 40, 180, 120))
    glow = glow.filter(ImageFilter.GaussianBlur(S * 0.12))
    img.alpha_composite(glow)

    cx = cy = S / 2
    scale = 0.78 if maskable else 0.86
    R = S * 0.5 * scale

    # outer hexagon with gradient neon stroke (two passes: pink top-left, cyan bottom-right)
    layer = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    pts = hexagon(cx, cy, R)
    # dark inner fill
    d.polygon(pts, fill=(8, 10, 18, 255))
    d.line(pts + [pts[0]], fill=(*PINK, 255), width=int(S * 0.035), joint='curve')
    # cyan half overlay clipped by drawing lower-right edges
    for i in range(3):
        a = pts[(i + 3) % 6]
        b = pts[(i + 4) % 6]
        d.line([a, b], fill=(*CYAN, 255), width=int(S * 0.035))
    # inner thin hex
    pts2 = hexagon(cx, cy, R * 0.86)
    d.line(pts2 + [pts2[0]], fill=(120, 90, 220, 170), width=int(S * 0.008), joint='curve')
    img.alpha_composite(layer)
    blur = img.filter(ImageFilter.GaussianBlur(S * 0.02))
    img = Image.blend(img, blur, 0.35)

    # sword rune pointing up (blade + guard + grip) in gold/white with glow
    lay = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(lay)
    bw = R * 0.075
    tip = (cx, cy - R * 0.52)
    base = (cx, cy + R * 0.16)
    blade = [(cx, tip[1]), (cx + bw, cy - R * 0.36), (cx + bw, base[1]), (cx - bw, base[1]), (cx - bw, cy - R * 0.36)]
    d.polygon(blade, fill=(*GOLD, 255))
    d.polygon([(cx, tip[1]), (cx + bw * 0.35, cy - R * 0.38), (cx + bw * 0.35, base[1]), (cx - bw * 0.35, base[1]), (cx - bw * 0.35, cy - R * 0.38)], fill=(255, 250, 225, 255))
    d.rectangle([cx - R * 0.25, cy + R * 0.16, cx + R * 0.25, cy + R * 0.16 + R * 0.075], fill=(*PINK, 255))
    d.rectangle([cx - R * 0.045, cy + R * 0.235, cx + R * 0.045, cy + R * 0.44], fill=(200, 190, 220, 255))
    d.ellipse([cx - R * 0.075, cy + R * 0.44, cx + R * 0.075, cy + R * 0.59], fill=(*GOLD, 255))
    # embers
    for i, (ex, ey, er) in enumerate([(-0.46, 0.3, 0.033), (0.42, -0.34, 0.028), (0.46, 0.24, 0.022), (-0.36, -0.42, 0.02), (-0.1, 0.62, 0.018), (0.25, 0.58, 0.022)]):
        d.ellipse([cx + ex * R - er * R, cy + ey * R - er * R, cx + ex * R + er * R, cy + ey * R + er * R], fill=(*([CYAN, PINK, GOLD][i % 3]), 255))
    gl = lay.filter(ImageFilter.GaussianBlur(S * 0.022))
    img.alpha_composite(gl)
    img.alpha_composite(gl)
    img.alpha_composite(lay)

    out = img.resize((size, size), Image.LANCZOS).convert('RGB')
    return out


def main():
    os.makedirs(OUT, exist_ok=True)
    make_icon(192).save(os.path.join(OUT, 'icon-192.png'), optimize=True)
    make_icon(512).save(os.path.join(OUT, 'icon-512.png'), optimize=True)
    make_icon(512, maskable=True).save(os.path.join(OUT, 'icon-maskable-512.png'), optimize=True)
    make_icon(180).save(os.path.join(OUT, 'apple-touch-icon.png'), optimize=True)
    make_icon(32).save(os.path.join(OUT, 'favicon-32.png'), optimize=True)
    print('icons written to', OUT)


if __name__ == '__main__':
    main()
