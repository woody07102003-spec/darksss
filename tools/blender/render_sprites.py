"""Headless sprite renderer for DARKSSS.

    blender -b -P tools/blender/render_sprites.py
    blender -b -P tools/blender/render_sprites.py -- --only hero --anims idle,attack1 --out-dir /tmp/test
    blender -b -P tools/blender/../render_sprites.py -- --samples 8

Builds every character from `characters.py`, poses it frame by frame (side ortho camera,
transparent film, Cycles CPU, fixed seed), renders RGBA PNG frames to
`assets/sprites/frames/<char>/<anim>_<i>.png` and writes `assets/sprites/manifest.json`.
Deterministic: fixed seed, fixed sample count, no adaptive sampling, no denoiser.
"""
import importlib.util
import json
import math
import os
import sys
import time

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))

_spec = importlib.util.spec_from_file_location('dkss_chars', os.path.join(HERE, 'characters.py'))
chars = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(chars)


def parse_args():
    argv = sys.argv
    args = argv[argv.index('--') + 1:] if '--' in argv else []
    opts = {'only': None, 'anims': None, 'samples': 12, 'threads': 1, 'out_dir': os.path.join(ROOT, 'assets', 'sprites')}
    i = 0
    while i < len(args):
        a = args[i]
        if a == '--only' and i + 1 < len(args):
            opts['only'] = args[i + 1].split(',')
            i += 2
        elif a == '--anims' and i + 1 < len(args):
            opts['anims'] = args[i + 1].split(',')
            i += 2
        elif a == '--samples' and i + 1 < len(args):
            opts['samples'] = int(args[i + 1])
            i += 2
        elif a == '--threads' and i + 1 < len(args):
            opts['threads'] = int(args[i + 1])
            i += 2
        elif a == '--out-dir' and i + 1 < len(args):
            opts['out_dir'] = os.path.abspath(args[i + 1])
            i += 2
        else:
            i += 1
    return opts


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def setup_render(res_px, samples, threads=1):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = False
    sc.cycles.use_adaptive_sampling = False
    sc.cycles.seed = 7
    sc.cycles.max_bounces = 2
    sc.cycles.diffuse_bounces = 1
    sc.cycles.glossy_bounces = 1
    sc.cycles.transmission_bounces = 0
    sc.cycles.transparent_max_bounces = 4
    sc.render.resolution_x = res_px
    sc.render.resolution_y = res_px
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = True
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.render.image_settings.color_depth = '8'
    sc.render.image_settings.compression = 70
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.look = 'None'
    sc.view_settings.exposure = 0.0
    sc.view_settings.gamma = 1.0
    sc.render.use_stamp = False
    # single render thread keeps Cycles bit-exact between runs (reproducible sprites)
    sc.render.threads_mode = 'FIXED'
    sc.render.threads = max(1, threads)


def setup_camera_and_lights(scale, cz, cx=0.0):
    cam_data = bpy.data.cameras.new('Cam')
    cam_data.type = 'ORTHO'
    cam_data.ortho_scale = scale
    cam = bpy.data.objects.new('Cam', cam_data)
    bpy.context.scene.collection.objects.link(cam)
    cam.location = (cx, -16.0, cz)
    cam.rotation_euler = (math.radians(90), 0.0, 0.0)
    bpy.context.scene.camera = cam

    # soft cool key from the camera-left, warm low fill from the right: gives the black body a little shape
    key = bpy.data.lights.new('Key', 'SUN')
    key.energy = 2.4
    key.color = (0.74, 0.88, 1.0)
    key.angle = 0.0  # hard light: no stochastic soft shadows -> reproducible pixels
    ko = bpy.data.objects.new('Key', key)
    bpy.context.scene.collection.objects.link(ko)
    ko.rotation_euler = (math.radians(62), 0.0, math.radians(-38))

    fill = bpy.data.lights.new('Fill', 'SUN')
    fill.energy = 1.1
    fill.color = (1.0, 0.66, 0.45)
    fill.angle = 0.0
    fo = bpy.data.objects.new('Fill', fill)
    bpy.context.scene.collection.objects.link(fo)
    fo.rotation_euler = (math.radians(74), 0.0, math.radians(42))


def render_character(name, out_dir, samples, only_anims=None, threads=1):
    res_px, scale, cz, cx, draw_h, char_h, ground_z = chars.FRAMING[name]
    reset_scene()
    setup_render(res_px, samples, threads)
    setup_camera_and_lights(scale, cz, cx)
    rig = chars.build_character(name)
    pose_fn = chars.POSE_FN[name]

    from_bottom = (ground_z - (cz - scale / 2.0)) / scale
    anchor = [round(0.5 - cx / scale, 4), round(1.0 - from_bottom, 4)]
    render_px_per_unit = res_px / scale
    px_per_unit_screen = draw_h / char_h
    meta = {
        'frameW': res_px, 'frameH': res_px, 'orthoScale': scale, 'camZ': cz, 'camX': cx,
        'drawH': draw_h, 'charH': char_h, 'groundZ': ground_z,
        'pxPerUnit': round(px_per_unit_screen, 3),
        'scale': round(px_per_unit_screen / render_px_per_unit, 4),
        'anchor': anchor, 'anims': {},
    }

    char_dir = os.path.join(out_dir, 'frames', name)
    os.makedirs(char_dir, exist_ok=True)
    scene = bpy.context.scene
    t0 = time.time()
    count = 0
    for anim, frames, fps, loop in chars.ANIMS[name]:
        if only_anims and anim not in only_anims:
            continue
        files = []
        for i in range(frames):
            t = (i / frames) if loop else (i / (frames - 1) if frames > 1 else 0.0)
            pose = pose_fn(anim, i, frames, t)
            rig.apply(pose)
            fname = '%s_%d.png' % (anim, i)
            scene.render.filepath = os.path.join(char_dir, fname)
            bpy.ops.render.render(write_still=True)
            files.append(f'{name}/{fname}')
            count += 1
        meta['anims'][anim] = {'fps': fps, 'loop': loop, 'frames': files, 'count': frames}
    print('[render] %s: %d frames in %.1fs (%d px, %d spp)' % (name, count, time.time() - t0, res_px, samples), flush=True)
    return meta


def main():
    opts = parse_args()
    out_dir = opts['out_dir']
    os.makedirs(os.path.join(out_dir, 'frames'), exist_ok=True)
    manifest_path = os.path.join(out_dir, 'manifest.json')
    manifest = {'characters': {}, 'samples': opts['samples'], 'threads': opts['threads']}
    if os.path.exists(manifest_path) and (opts['only'] or opts['anims']):
        try:
            with open(manifest_path) as f:
                manifest = json.load(f)
        except Exception:
            pass
        manifest['characters'] = manifest.get('characters', {})
        manifest['samples'] = opts['samples']

    names = opts['only'] or list(chars.ANIMS.keys())
    t_all = time.time()
    for name in names:
        if name not in chars.ANIMS:
            print('[render] unknown character', name)
            continue
        meta = render_character(name, out_dir, opts['samples'], opts['anims'], opts['threads'])
        prev = manifest['characters'].get(name, {})
        # partial renders (only some anims) merge with previous manifest entries
        if opts['anims'] and prev.get('anims'):
            merged = dict(prev.get('anims', {}))
            merged.update(meta['anims'])
            meta['anims'] = merged
        manifest['characters'][name] = meta
    with open(manifest_path, 'w') as f:
        json.dump(manifest, f, indent=1, sort_keys=True)
    print('[render] done: %s in %.1fs -> %s' % (','.join(names), time.time() - t_all, manifest_path), flush=True)


if __name__ == '__main__':
    main()
