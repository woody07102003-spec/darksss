"""DARKSSS character models, materials and animation poses (pure bpy, no manual editing).

Style: near-black silhouettes with a neon Fresnel rim-light, emissive weapons / eyes / cores.
Every character is built from primitives parented to a small hierarchy of empties:
  root -> pelvis -> {legR_up -> legR_lo, legL_up -> legL_lo, torso -> {head, armR_up -> armR_lo -> weapon, armL_up -> armL_lo, cape}}
Poses are expressed in degrees and applied as rotation around the Y axis (the side-view plane, +X = forward).
"""
import math
import bpy
import bmesh

DEG = math.radians


# ----------------------------------------------------------------------------- low level helpers

def _link(obj, collection=None):
    (collection or bpy.context.scene.collection).objects.link(obj)


def empty(name, parent=None, loc=(0, 0, 0)):
    e = bpy.data.objects.new(name, None)
    e.empty_display_size = 0.06
    _link(e)
    if parent is not None:
        e.parent = parent
    e.location = loc
    return e


def _prim(bm, kind):
    if kind == 'sphere':
        bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=10, radius=0.5)
    elif kind == 'ico':
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=0.5)
    elif kind == 'cube':
        bmesh.ops.create_cube(bm, size=1.0)
    elif kind in ('cone', 'cyl'):
        top = 0.5 if kind == 'cyl' else 0.0
        try:
            bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=16, radius1=0.5, radius2=top, depth=1.0)
        except TypeError:
            bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=16, diameter1=0.5, diameter2=top, depth=1.0)
    elif kind == 'torus':
        bmesh.ops.create_cone(bm, cap_ends=False, segments=24, radius1=0.5, radius2=0.5, depth=0.12)
    else:
        raise ValueError(kind)


def add_mesh(name, kind, dims, loc=(0, 0, 0), mat=None, parent=None, rot=(0, 0, 0), smooth=True):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    _prim(bm, kind)
    bm.to_mesh(me)
    bm.free()
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    ob = bpy.data.objects.new(name, me)
    _link(ob)
    ob.scale = dims
    if parent is not None:
        ob.parent = parent
    ob.location = loc
    ob.rotation_euler = rot
    if mat is not None:
        me.materials.append(mat)
    return ob


# ----------------------------------------------------------------------------- materials

def mat_dark(name, base=(0.016, 0.02, 0.024), rough=0.55):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    b = nt.nodes.new('ShaderNodeBsdfPrincipled')
    b.inputs['Base Color'].default_value = (*base, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = 0.25
    nt.links.new(b.outputs[0], out.inputs[0])
    return m


def mat_plate(name, base=(0.10, 0.13, 0.15), metallic=0.55, rough=0.36):
    """Mid-tone armour plate: lit by the cool key / warm fill suns, readable against the dark body."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    b = nt.nodes.new('ShaderNodeBsdfPrincipled')
    b.inputs['Base Color'].default_value = (*base, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metallic
    nt.links.new(b.outputs[0], out.inputs[0])
    return m


def mat_cloth(name, base=(0.032, 0.04, 0.046), rough=0.88):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    b = nt.nodes.new('ShaderNodeBsdfPrincipled')
    b.inputs['Base Color'].default_value = (*base, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = 0.0
    nt.links.new(b.outputs[0], out.inputs[0])
    return m


def mat_rim(name, rim_pos, rim_neg, strength=1.6, power=3.0, base=(0.016, 0.021, 0.026)):
    """Dark graphite body + normal-dependent two-tone rim (cool/warm), tuned down from neon to muted metal edge."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    n = nt.nodes
    l = nt.links
    out = n.new('ShaderNodeOutputMaterial')
    mix = n.new('ShaderNodeMixShader')
    bsdf = n.new('ShaderNodeBsdfPrincipled')
    bsdf.inputs['Base Color'].default_value = (*base, 1)
    bsdf.inputs['Roughness'].default_value = 0.46
    bsdf.inputs['Metallic'].default_value = 0.35
    em = n.new('ShaderNodeEmission')

    geo = n.new('ShaderNodeNewGeometry')
    sep = n.new('ShaderNodeSeparateXYZ')
    l.new(geo.outputs['Normal'], sep.inputs[0])
    rng = n.new('ShaderNodeMapRange')
    rng.inputs['From Min'].default_value = -0.55
    rng.inputs['From Max'].default_value = 0.55
    l.new(sep.outputs['X'], rng.inputs['Value'])
    col = n.new('ShaderNodeMixRGB')
    col.inputs['Color1'].default_value = (*rim_neg, 1)
    col.inputs['Color2'].default_value = (*rim_pos, 1)
    l.new(rng.outputs['Result'], col.inputs['Fac'])
    l.new(col.outputs['Color'], em.inputs['Color'])

    lw = n.new('ShaderNodeLayerWeight')
    lw.inputs['Blend'].default_value = 0.5
    pw = n.new('ShaderNodeMath')
    pw.operation = 'POWER'
    pw.inputs[1].default_value = power
    l.new(lw.outputs['Facing'], pw.inputs[0])
    mul = n.new('ShaderNodeMath')
    mul.operation = 'MULTIPLY'
    mul.inputs[1].default_value = strength
    l.new(pw.outputs['Value'], mul.inputs[0])
    l.new(mul.outputs['Value'], em.inputs['Strength'])

    l.new(bsdf.outputs[0], mix.inputs[1])
    l.new(em.outputs[0], mix.inputs[2])
    l.new(mix.outputs[0], out.inputs[0])
    return m


def mat_emission(name, color, strength=3.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    em = nt.nodes.new('ShaderNodeEmission')
    em.inputs['Color'].default_value = (*color, 1)
    em.inputs['Strength'].default_value = strength
    nt.links.new(em.outputs[0], out.inputs[0])
    return m


# ----------------------------------------------------------------------------- humanoid rig

class Rig(dict):
    """dict of empties + helpers to apply poses."""

    def apply(self, pose):
        for key, val in self.items():
            if key.startswith('_') or key == 'unit' or key == '_pelvis_z':
                continue
            if key == 'root':
                val.location.x = pose.get('root_x', 0.0) * self.get('unit', 1.0)
                val.location.z = pose.get('root_z', 0.0) * self.get('unit', 1.0)
                val.rotation_euler = (0, DEG(pose.get('root_ry', 0.0)), 0)
            elif key == 'pelvis':
                val.location.z = self['_pelvis_z'] + pose.get('pelvis_z', 0.0) * self.get('unit', 1.0)
                val.rotation_euler = (0, DEG(pose.get('pelvis_ry', 0.0)), DEG(pose.get('pelvis_rz', 0.0)))
            else:
                val.rotation_euler = (DEG(pose.get(key + '_rx', 0.0)), DEG(pose.get(key + '_ry', pose.get(key, 0.0))), 0)


def build_biped(spec, mats):
    """spec: z heights & proportions; mats: dict of materials (rim, plate, cloth, dark)."""
    u = spec.get('unit', 1.0)
    rig = Rig()
    rig['unit'] = u
    rim = mats['rim']
    plate = mats.get('plate', rim)
    cloth = mats.get('cloth', mat_dark('cloth_default'))

    root = empty('root', None, (0, 0, 0))
    rig['root'] = root
    pelvis_z = spec['pelvis_z'] * u
    rig['_pelvis_z'] = pelvis_z
    pelvis = empty('pelvis', root, (0, 0, pelvis_z))
    rig['pelvis'] = pelvis

    # --- torso: cloth core + plated chest, back plate, collar ---
    torso = empty('torso', pelvis, (0, 0, 0.05 * u))
    rig['torso'] = torso
    tl = spec['torso_len'] * u
    tw = spec.get('torso_w', 0.34) * u
    td = spec.get('torso_d', 0.30) * u
    add_mesh('torso_m', 'cube', (tw * 0.94, td * 0.92, tl * 0.96), (0.0, 0, tl * 0.5 - 0.04 * u), cloth, torso)
    add_mesh('chest_m', 'sphere', (tw * 1.16, td * 1.18, tl * 0.62), (0.02 * u, 0, tl * 0.68), plate, torso)
    add_mesh('back_plate', 'cube', (tw * 0.55, td * 0.28, tl * 0.72), (-tw * 0.32, 0, tl * 0.60), plate, torso)
    add_mesh('collar', 'cyl', (tw * 0.66, td * 0.66, 0.09 * u), (0.01 * u, 0, tl - 0.005 * u), plate, torso)
    add_mesh('hips_m', 'sphere', (tw * 1.06, td * 1.10, tl * 0.36), (0.01 * u, 0, 0.04 * u), plate, pelvis)

    # --- legs: thigh / knee / shin / boot with greave and knee guard ---
    thigh = spec['thigh'] * u
    shin = spec['shin'] * u
    lr = spec.get('leg_r', 0.075) * u
    hip_y = spec.get('hip_y', 0.13) * u
    for side, sy in (('legR', -hip_y), ('legL', hip_y)):
        hip = empty(side + '_up', pelvis, (0, sy, 0))
        rig[side + '_up'] = hip
        add_mesh(side + '_thigh', 'cyl', (lr * 2, lr * 2, thigh), (0, 0, -thigh * 0.5), rim, hip)
        add_mesh(side + '_thigh_plate', 'cube', (lr * 1.1, lr * 1.9, thigh * 0.42), (lr * 0.65, 0, -thigh * 0.36), plate, hip)
        knee = empty(side + '_lo', hip, (0, 0, -thigh))
        rig[side + '_lo'] = knee
        add_mesh(side + '_shin', 'cyl', (lr * 1.65, lr * 1.65, shin), (0, 0, -shin * 0.5), rim, knee)
        add_mesh(side + '_greave', 'cyl', (lr * 1.95, lr * 1.9, shin * 0.74), (0.015 * u, 0, -shin * 0.42), plate, knee)
        add_mesh(side + '_knee', 'sphere', (lr * 2.4, lr * 2.4, lr * 2.2), (0.03 * u, 0, 0), plate, knee)
        add_mesh(side + '_knee_spike', 'cone', (lr * 1.0, lr * 1.0, lr * 1.5), (0.06 * u, 0, 0.02 * u), rim, knee, rot=(0, DEG(90), 0))
        add_mesh(side + '_foot', 'cube', (0.27 * u, 0.15 * u, 0.09 * u), (0.07 * u, 0, -shin - 0.03 * u), rim, knee)
        add_mesh(side + '_boot', 'cube', (0.24 * u, 0.16 * u, 0.10 * u), (0.055 * u, 0, -shin - 0.01 * u), plate, knee)

    # --- head: skull + jaw/neck ---
    neck = spec.get('neck', 0.1) * u
    head = empty('head', torso, (0, 0, tl - 0.04 * u + neck))
    rig['head'] = head
    hs = spec.get('head_r', 0.17) * u
    rig['_head_front'] = hs * 0.98
    add_mesh('head_m', 'sphere', (hs * 1.95, hs * 1.85, hs * 2.2), (0.02 * u, 0, hs * 0.95), rim, head)
    add_mesh('jaw_m', 'cube', (hs * 1.05, hs * 1.2, hs * 0.62), (hs * 0.34, 0, hs * 0.42), plate, head)
    add_mesh('neck_m', 'cyl', (hs * 0.9, hs * 0.9, neck + 0.1 * u), (0, 0, -0.02 * u), rim, head)

    # --- arms: shoulder, upper, elbow, forearm, bracer, hand ---
    upper = spec['upper'] * u
    fore = spec['fore'] * u
    ar = spec.get('arm_r', 0.062) * u
    shoulder_y = spec.get('shoulder_y', 0.2) * u
    for side, sy in (('armR', -shoulder_y), ('armL', shoulder_y * 0.88)):
        sh = empty(side + '_up', torso, (0, sy, tl * 0.86))
        rig[side + '_up'] = sh
        add_mesh(side + '_shoulder', 'sphere', (ar * 3.3, ar * 3.3, ar * 2.9), (0, 0, 0), plate, sh)
        add_mesh(side + '_upper', 'cyl', (ar * 2, ar * 2, upper), (0, 0, -upper * 0.5), rim, sh)
        el = empty(side + '_lo', sh, (0, 0, -upper))
        rig[side + '_lo'] = el
        add_mesh(side + '_elbow', 'sphere', (ar * 1.9, ar * 1.9, ar * 1.9), (0, 0, 0), rim, el)
        add_mesh(side + '_fore', 'cone', (ar * 1.9, ar * 1.9, fore), (0, 0, -fore * 0.5), rim, el)
        add_mesh(side + '_bracer', 'cyl', (ar * 2.25, ar * 2.25, fore * 0.52), (0, 0, -fore * 0.62), plate, el)
        add_mesh(side + '_hand', 'sphere', (ar * 2.2, ar * 2.0, ar * 2.5), (0.01 * u, 0, -fore), rim, el)
    return rig


def add_cape(rig, mats, size=(0.55, 0.08, 1.05), loc=(-0.2, 0.02, 0.55), rot=(0, DEG(-14), 0), taper=True, strips=5):
    """Layered cloth cape with a ragged, torn hem (several overlapping panels + tattered strips)."""
    torso = rig['torso']
    cloth = mats.get('cloth', mats['rim'])
    rim = mats['rim']
    cap = empty('cape', torso, loc)
    rig['cape'] = cap
    cap.rotation_euler = rot
    w = size[0]
    d = size[1]
    ln = size[2]
    # three overlapping panels: long center, shorter sides -> less flat-slab silhouette
    specs = [(-0.06, 0.92, 0.0, 0.0), (-0.24, 0.78, -0.10, -1.0), (0.10, 0.72, 0.10, 1.0)]
    for k, (dx, lmul, ry, sway) in enumerate(specs):
        ob = add_mesh('cape_panel%d' % k, 'cone', (w * (0.62 if k else 0.78), d, ln * lmul),
                      (-ln * 0.10 + dx * w, -0.01 * k, -ln * lmul * 0.42), cloth, cap,
                      rot=(0, DEG(180 + sway * 4), 0))
        ob.scale.x *= 1.0
    add_mesh('cape_top', 'cube', (w * 0.88, d, 0.16), (0, 0, 0.02), cloth, cap)
    add_mesh('cape_mantle', 'cube', (w * 0.95, d * 1.3, 0.10), (0.01, 0, 0.10), mats.get('plate', rim), cap)
    # ragged hem strips hanging below the panels
    for i in range(strips):
        u = (i + 0.5) / strips
        sx = (u - 0.5) * w * 0.82
        sl = ln * (0.16 + 0.14 * ((i * 5) % 3) / 2.0)
        sw = w / strips * 0.9
        add_mesh('cape_tatter%d' % i, 'cone', (sw, d * 0.6, sl),
                 (-ln * 0.10 + sx, 0, -ln * 0.86), rim, cap,
                 rot=(0, DEG(180 + ((i % 2) * 8 - 4)), 0))
    return cap


def add_weapon_blade(rig, mats, blade_len=0.95, blade_h=0.055, color=(0.72, 0.92, 1.0), strength=4.5, guard=True, name='weapon'):
    """Ember blade: wrapped grip, pommel, crossguard, fuller and a cold emissive edge."""
    hand = rig['armR_lo']
    w = empty(name, hand, (0.02, -0.02, -rig['_hand_z']))
    rig['weapon'] = w
    rim = mats['rim']
    plate = mats.get('plate', rim)
    cloth = mats.get('cloth', rim)
    em = mat_emission('em_' + name, color, strength)
    add_mesh('grip', 'cyl', (0.052, 0.052, 0.32), (0, 0, 0), cloth, w, rot=(0, DEG(90), 0))
    add_mesh('grip_wrap', 'cyl', (0.062, 0.062, 0.06), (-0.08, 0, 0), rim, w, rot=(0, DEG(90), 0))
    add_mesh('grip_wrap2', 'cyl', (0.062, 0.062, 0.06), (0.06, 0, 0), rim, w, rot=(0, DEG(90), 0))
    add_mesh('pommel', 'sphere', (0.09, 0.09, 0.09), (-0.19, 0, 0), plate, w)
    if guard:
        add_mesh('guard', 'cube', (0.055, 0.30, 0.07), (0.15, 0, 0), plate, w)
        add_mesh('guard_tip_r', 'sphere', (0.07, 0.07, 0.07), (0.15, 0.16, 0), rim, w)
        add_mesh('guard_tip_l', 'sphere', (0.07, 0.07, 0.07), (0.15, -0.16, 0), rim, w)
    add_mesh('blade_base', 'cube', (blade_len, 0.03, blade_h), (0.16 + blade_len * 0.5, 0, 0), plate, w)
    add_mesh('blade_edge', 'cube', (blade_len * 0.94, 0.055, blade_h * 0.42), (0.16 + blade_len * 0.5, 0.0, 0), em, w)
    add_mesh('blade_full', 'cube', (blade_len * 0.68, 0.062, blade_h * 0.14), (0.16 + blade_len * 0.46, 0, 0), rim, w)
    add_mesh('blade_tip', 'cone', (blade_h * 1.05, 0.03, 0.16), (0.16 + blade_len + 0.06, 0, 0), em, w, rot=(0, DEG(90), 0))
    for k in range(3):
        add_mesh('notch%d' % k, 'cube', (0.035, 0.045, blade_h * 0.55), (0.16 + blade_len * (0.28 + k * 0.24), 0, -blade_h * 0.35), rim, w)
    add_mesh('chape', 'cone', (0.05, 0.05, 0.16), (-0.22, 0, 0), plate, w, rot=(0, DEG(-90), 0))
    return w


def add_weapon_hammer(rig, mats, handle_len=1.15, head=(0.46, 0.30, 0.34), color=(1.0, 0.62, 0.26), name='weapon'):
    hand = rig['armR_lo']
    w = empty(name, hand, (0.02, -0.02, -rig['_hand_z']))
    rig['weapon'] = w
    rim = mats['rim']
    plate = mats.get('plate', rim)
    cloth = mats.get('cloth', rim)
    em = mat_emission('em_' + name, color, 3.2)
    add_mesh('handle', 'cyl', (0.065, 0.065, handle_len + 0.3), (handle_len * 0.35, 0, 0), cloth, w, rot=(0, DEG(90), 0))
    for k in range(3):
        add_mesh('handle_band%d' % k, 'cyl', (0.08, 0.08, 0.05), (handle_len * (0.1 + k * 0.18), 0, 0), plate, w, rot=(0, DEG(90), 0))
    add_mesh('head', 'cube', head, (handle_len * 0.72, 0, 0), plate, w)
    add_mesh('head_core', 'cube', (head[0] * 0.72, head[1] * 1.06, head[2] * 0.42), (handle_len * 0.72, 0, 0), em, w)
    add_mesh('head_band', 'cube', (head[0] * 0.14, head[1] * 1.1, head[2] * 1.06), (handle_len * 0.72 - head[0] * 0.32, 0, 0), rim, w)
    add_mesh('head_band2', 'cube', (head[0] * 0.14, head[1] * 1.1, head[2] * 1.06), (handle_len * 0.72 + head[0] * 0.32, 0, 0), rim, w)
    add_mesh('spike', 'cone', (0.14, 0.14, 0.34), (handle_len * 0.72 + head[0] * 0.5 + 0.13, 0, 0), rim, w, rot=(0, DEG(-90), 0))
    return w


def add_weapon_cannon(rig, mats, color=(1.0, 0.66, 0.28), name='weapon'):
    hand = rig['armR_lo']
    w = empty(name, hand, (0.02, -0.02, -rig['_hand_z']))
    rig['weapon'] = w
    rim = mats['rim']
    plate = mats.get('plate', rim)
    cloth = mats.get('cloth', rim)
    em = mat_emission('em_' + name, color, 3.6)
    add_mesh('tube', 'cyl', (0.16, 0.16, 0.62), (0.28, 0, 0), plate, w, rot=(0, DEG(90), 0))
    add_mesh('tube_band', 'cyl', (0.19, 0.19, 0.06), (0.14, 0, 0), rim, w, rot=(0, DEG(90), 0))
    add_mesh('tube_band2', 'cyl', (0.19, 0.19, 0.06), (0.42, 0, 0), rim, w, rot=(0, DEG(90), 0))
    add_mesh('tube_mouth', 'cyl', (0.21, 0.21, 0.1), (0.58, 0, 0), rim, w, rot=(0, DEG(90), 0))
    add_mesh('tube_glow', 'sphere', (0.12, 0.12, 0.12), (0.63, 0, 0), em, w)
    add_mesh('tube_tank', 'sphere', (0.18, 0.2, 0.26), (0.06, 0, -0.18), cloth, w)
    add_mesh('tube_hose', 'cyl', (0.045, 0.045, 0.34), (0.14, -0.06, -0.15), rim, w, rot=(0, DEG(70), 0))
    return w


def add_flask(rig, mats, color=(1.0, 0.72, 0.3)):
    el = rig['armL_lo']
    em = mat_emission('em_flask', color, 3.5)
    add_mesh('flask', 'sphere', (0.1, 0.1, 0.13), (0.02, -0.05, -rig['_hand_z'] - 0.06), em, el)


def add_eyes(rig, mats, color=(0.4, 0.9, 1.0), strength=3.0, size=(0.12, 0.05, 0.045), count=1):
    em = mat_emission('em_eyes_' + rig['head'].name, color, strength)
    hs = size
    front = rig.get('_head_front', 0.16)
    ex = front * 0.80
    ey = front * 0.62
    add_mesh('eye1', 'cube', (hs[0], hs[1] * 2.6, hs[2]), (ex, -ey, rig['_head_center'] + hs[2] * 0.2), em, rig['head'])
    if count > 1:
        add_mesh('eye2', 'cube', hs, (ex, ey, rig['_head_center'] + hs[2] * 0.2), em, rig['head'])


# ----------------------------------------------------------------------------- quadruped (hound)

def build_hound(spec, mats):
    u = spec.get('unit', 1.0)
    rim = mats['rim']
    plate = mats.get('plate', rim)
    cloth = mats.get('cloth', rim)
    rig = Rig()
    rig['unit'] = 1.0
    root = empty('root', None, (0, 0, 0))
    rig['root'] = root
    body = empty('pelvis', root, (0, 0, spec['body_z'] * u))
    rig['pelvis'] = body
    rig['_pelvis_z'] = spec['body_z'] * u
    bl = spec['body_len'] * u
    # gaunt torso: ribcage rings, exposed spine, tattered skin
    add_mesh('body', 'sphere', (bl, 0.36 * u, 0.36 * u), (0, 0, 0), rim, body)
    add_mesh('chest', 'sphere', (0.44 * u, 0.44 * u, 0.46 * u), (bl * 0.3, 0, 0.03 * u), plate, body)
    for i in range(4):
        rx = bl * (0.14 - i * 0.16)
        add_mesh('rib%d' % i, 'cyl', (0.46 * u, 0.46 * u, 0.06 * u), (rx, 0, 0.0), plate, body, rot=(DEG(90), 0, 0))
    add_mesh('rib_cage', 'sphere', (0.52 * u, 0.46 * u, 0.42 * u), (bl * 0.24, 0, 0.0), rim, body)
    # spine ridge spikes
    for i in range(5):
        add_mesh('ridge%d' % i, 'cone', (0.11 * u, 0.1 * u, 0.32 * u), (bl * (0.32 - i * 0.16), 0, 0.26 * u), rim, body, rot=(0, DEG(-25 + i * 8), 0))
    # ragged hide strips on the belly
    for i in range(3):
        add_mesh('hide%d' % i, 'cone', (0.16 * u, 0.12 * u, 0.36 * u), (bl * (-0.2 + i * 0.2), 0.02, -0.22 * u), cloth, body, rot=(0, DEG(180 + i * 6), 0))
    # head: elongated skull, jaw, teeth row, eyes
    add_mesh('neck', 'cyl', (0.26 * u, 0.28 * u, 0.34 * u), (bl * 0.42 + 0.1 * u, 0, 0.06 * u), rim, body, rot=(0, DEG(74), 0))
    head = empty('head', body, (bl * 0.5 + 0.13 * u, 0, 0.12 * u))
    rig['head'] = head
    add_mesh('skull', 'sphere', (0.36 * u, 0.3 * u, 0.3 * u), (0.06 * u, 0, 0), plate, head)
    add_mesh('brow', 'cube', (0.16 * u, 0.28 * u, 0.08 * u), (0.16 * u, 0, 0.12 * u), rim, head)
    add_mesh('snout', 'cone', (0.22 * u, 0.2 * u, 0.4 * u), (0.34 * u, 0, -0.04 * u), plate, head, rot=(0, DEG(82), 0))
    jaw = empty('jaw', head, (0.14 * u, 0, -0.1 * u))
    rig['jaw'] = jaw
    add_mesh('jaw_m', 'cube', (0.34 * u, 0.2 * u, 0.09 * u), (0.18 * u, 0, -0.06 * u), rim, jaw)
    for i in range(4):
        add_mesh('tooth%d' % i, 'cone', (0.04 * u, 0.04 * u, 0.12 * u), (0.14 * u + i * 0.065 * u, -0.07 * u, -0.02 * u), rim, head, rot=(0, DEG(180), 0))
        add_mesh('tooth_b%d' % i, 'cone', (0.035 * u, 0.035 * u, 0.10 * u), (0.16 * u + i * 0.06 * u, -0.07 * u, -0.11 * u), rim, jaw)
    em = mat_emission('em_maw', spec.get('maw', (1.0, 0.5, 0.22)), 2.6)
    add_mesh('maw', 'sphere', (0.18 * u, 0.16 * u, 0.10 * u), (0.28 * u, 0, -0.06 * u), em, head)
    eme = mat_emission('em_eye', spec.get('eye', (1.0, 0.55, 0.25)), 4.5)
    add_mesh('eye', 'cube', (0.08 * u, 0.05 * u, 0.04 * u), (0.16 * u, -0.14 * u, 0.07 * u), eme, head)
    # tail
    tail = empty('cape', body, (-bl * 0.5, 0, 0.12 * u))
    rig['cape'] = tail
    add_mesh('tail_m', 'cone', (0.16 * u, 0.14 * u, 0.66 * u), (-0.30 * u, 0, 0.1 * u), rim, tail, rot=(0, DEG(-70), 0))
    add_mesh('tail_barb', 'cone', (0.07 * u, 0.07 * u, 0.2 * u), (-0.58 * u, 0, 0.36 * u), plate, tail, rot=(0, DEG(-40), 0))
    # legs: front pair under chest, back pair under hips, each with paw + claws
    for key, lx, sy in (('legR_up', bl * 0.3, -0.16), ('legL_up', bl * 0.26, 0.16), ('armR_up', -bl * 0.32, -0.15), ('armL_up', -bl * 0.28, 0.15)):
        hip = empty(key, body, (lx * u, sy * u, -0.1 * u))
        rig[key] = hip
        add_mesh(key + '_thigh', 'cyl', (0.13 * u, 0.13 * u, 0.4 * u), (0, 0, -0.2 * u), rim, hip)
        add_mesh(key + '_plate', 'sphere', (0.16 * u, 0.15 * u, 0.2 * u), (0.02 * u, 0, -0.08 * u), plate, hip)
        knee = empty(key + '_lo', hip, (0, 0, -0.4 * u))
        rig[key + '_lo'] = knee
        add_mesh(key + '_shin', 'cyl', (0.09 * u, 0.09 * u, 0.36 * u), (0, 0, -0.18 * u), rim, knee)
        add_mesh(key + '_paw', 'sphere', (0.18 * u, 0.14 * u, 0.1 * u), (0.04 * u, 0, -0.37 * u), rim, knee)
        for k in range(2):
            add_mesh(key + '_claw%d' % k, 'cone', (0.04 * u, 0.04 * u, 0.1 * u), (0.12 * u, (k - 0.5) * 0.07 * u, -0.38 * u), plate, knee, rot=(0, DEG(105), 0))
    return rig


# ----------------------------------------------------------------------------- character specs

# Muted palette (grey-teal graphite): cool rim on the key side, warm amber/rust on the fill side.
# No neon: accent colours are sparse (hero blade is cold white-cyan; enemies glow ember-amber).
PALETTES = {
    'hero': {'rim_pos': (0.72, 0.86, 0.92), 'rim_neg': (0.34, 0.55, 0.64), 'rim_strength': 1.7,
             'plate': (0.17, 0.22, 0.25), 'cloth': (0.05, 0.065, 0.072), 'blade': (0.72, 0.92, 1.0), 'blade_strength': 4.2},
    'husk': {'rim_pos': (0.82, 0.50, 0.28), 'rim_neg': (0.42, 0.40, 0.35), 'rim_strength': 1.35,
             'plate': (0.12, 0.105, 0.09), 'cloth': (0.055, 0.048, 0.04), 'glow': (1.0, 0.55, 0.22)},
    'sentinel': {'rim_pos': (0.62, 0.76, 0.83), 'rim_neg': (0.34, 0.40, 0.43), 'rim_strength': 1.45,
                 'plate': (0.19, 0.225, 0.245), 'cloth': (0.048, 0.058, 0.066), 'glow': (0.78, 0.90, 0.95)},
    'spitter': {'rim_pos': (0.55, 0.63, 0.52), 'rim_neg': (0.58, 0.48, 0.34), 'rim_strength': 1.25,
                'plate': (0.13, 0.145, 0.125), 'cloth': (0.05, 0.056, 0.05), 'glow': (0.95, 0.68, 0.28)},
    'hound': {'rim_pos': (0.68, 0.66, 0.58), 'rim_neg': (0.38, 0.34, 0.29), 'rim_strength': 1.35,
              'plate': (0.16, 0.15, 0.135), 'cloth': (0.05, 0.046, 0.042), 'glow': (1.0, 0.48, 0.2)},
    'warden': {'rim_pos': (0.58, 0.72, 0.79), 'rim_neg': (0.72, 0.52, 0.32), 'rim_strength': 1.5,
               'plate': (0.17, 0.21, 0.235), 'cloth': (0.048, 0.058, 0.066), 'glow': (1.0, 0.62, 0.26)},
    'boss': {'rim_pos': (0.62, 0.80, 0.87), 'rim_neg': (0.48, 0.58, 0.63), 'rim_strength': 1.6,
             'plate': (0.16, 0.20, 0.22), 'cloth': (0.045, 0.055, 0.062), 'glow': (1.0, 0.62, 0.26)},
}


def _mats(char):
    pal = PALETTES[char]
    return {
        'rim': mat_rim('rim_' + char, pal['rim_pos'], pal['rim_neg'], pal['rim_strength']),
        'plate': mat_plate('plate_' + char, pal['plate']),
        'cloth': mat_cloth('cloth_' + char, pal['cloth']),
        'dark': mat_dark('dark_' + char),
    }


def _shade_boot_add(rig, mats, spec, u=1.0):
    """Boot toe caps + belt buckle shared by armoured bipeds."""
    rim = mats['rim']
    plate = mats['plate']
    for side in ('legR', 'legL'):
        knee = rig[side + '_lo']
        shin = spec['shin'] * u
        add_mesh(side + '_toecap', 'sphere', (0.14 * u, 0.14 * u, 0.1 * u), (0.16 * u, 0, -shin - 0.02 * u), plate, knee)
    torso = rig['torso']
    tl = spec['torso_len'] * u
    tw = spec['torso_w'] * u
    add_mesh('belt', 'cube', (tw * 1.12, spec['torso_d'] * u * 1.12, 0.09 * u), (0.005 * u, 0, 0.13 * u), mats['cloth'], torso)
    add_mesh('buckle', 'cube', (0.09 * u, 0.12 * u, 0.1 * u), (tw * 0.55, 0, 0.13 * u), plate, torso)


def _pauldrons(rig, mats, spec, u, scale=1.0, spikes=False):
    rim = mats['rim']
    plate = mats['plate']
    torso = rig['torso']
    tl = spec['torso_len'] * u
    sy = spec['shoulder_y'] * u
    for side, sgn in (('R', -1), ('L', 1)):
        y = sgn * sy * (1.25 if side == 'R' else 1.08)
        add_mesh('pauldron_' + side, 'sphere', (0.34 * scale * u, 0.30 * scale * u, 0.22 * scale * u),
                 (0.01 * u, y, tl * 0.92), plate, torso)
        add_mesh('pauldron_rim_' + side, 'cube', (0.30 * scale * u, 0.06 * u, 0.09 * scale * u),
                 (0.005 * u, y + sgn * 0.12 * scale * u, tl * 0.86), rim, torso)
        add_mesh('pauldron_lame_' + side, 'cube', (0.22 * scale * u, 0.24 * scale * u, 0.08 * scale * u),
                 (0.015 * u, y * 0.94, tl * 0.82), rim, torso)
        if spikes:
            for k in (-1, 0, 1):
                add_mesh('pauldron_spike_%s%d' % (side, k), 'cone', (0.07 * u, 0.07 * u, 0.22 * u),
                         (0.01 * u, y + k * 0.08 * u, tl * 1.02), rim, torso, rot=(DEG(k * 16), 0, 0))


def _greaves_hands(rig, mats, spec):
    """Armoured hands, finger plates and tasset skirt at the hips."""
    rim = mats['rim']
    plate = mats['plate']
    u = spec.get('unit', 1.0)
    pelvis = rig['pelvis']
    tw = spec['torso_w'] * u
    for side, sgn in (('R', -1), ('L', 1)):
        add_mesh('tasset_' + side, 'cube', (0.16 * u, 0.08 * u, 0.30 * u),
                 (-0.02 * u, sgn * tw * 0.42, -0.13 * u), plate, pelvis)
        el = rig['armR_lo'] if side == 'R' else rig['armL_lo']
        hand_z = -spec['fore'] * u
        add_mesh('knuckle_' + side, 'sphere', (0.10 * u, 0.12 * u, 0.08 * u), (0.035 * u, 0, hand_z), plate, el)


def build_character(char):
    pal = PALETTES[char]
    mats = _mats(char)
    rim = mats['rim']
    plate = mats['plate']
    cloth = mats['cloth']

    if char == 'hero':
        spec = {'unit': 1.0, 'pelvis_z': 1.16, 'torso_len': 0.82, 'torso_w': 0.33, 'torso_d': 0.28,
                'thigh': 0.60, 'shin': 0.55, 'upper': 0.55, 'fore': 0.52, 'head_r': 0.165, 'neck': 0.1,
                'arm_r': 0.072, 'leg_r': 0.085, 'shoulder_y': 0.2, 'hip_y': 0.13}
        rig = build_biped(spec, mats)
        rig['_hand_z'] = spec['fore']
        rig['_head_center'] = spec['head_r'] * 0.95
        torso = rig['torso']; head = rig['head']
        _shade_boot_add(rig, mats, spec, 1.0)
        _pauldrons(rig, mats, spec, 1.0, scale=0.95)
        _greaves_hands(rig, mats, spec)
        # cuirass overlay + chest strap + gorget detail
        add_mesh('cuirass', 'cube', (0.07, 0.31, 0.44), (0.16, 0, 0.46), plate, torso)
        add_mesh('strap', 'cube', (0.06, 0.34, 0.09), (0.05, 0, 0.60), cloth, torso, rot=(0, DEG(-24), 0))
        add_mesh('gorget_trim', 'cube', (0.24, 0.24, 0.04), (0.02, 0, 0.86), rim, torso)
        # belt flask + pouch
        add_mesh('pouch', 'cube', (0.12, 0.10, 0.15), (0.02, -0.17, 0.08), cloth, torso)
        add_mesh('flask_belt', 'sphere', (0.11, 0.11, 0.15), (-0.02, -0.19, 0.16), mat_emission('em_beltflask', (1.0, 0.68, 0.34), 2.2), torso)
        # hood with peak, cowl scarf, face mask + visor slit
        add_mesh('hood', 'cone', (0.50, 0.46, 0.50), (-0.02, 0, 0.30), cloth, head, rot=(0, DEG(-10), 0))
        add_mesh('hood_peak', 'cone', (0.22, 0.20, 0.30), (-0.13, 0, 0.26), cloth, head, rot=(0, DEG(-58), 0))
        add_mesh('hood_rim', 'cube', (0.07, 0.40, 0.07), (0.12, 0, 0.50), rim, head, rot=(0, DEG(-22), 0))
        add_mesh('scarf', 'cube', (0.30, 0.30, 0.12), (-0.01, 0, 0.06), cloth, torso)
        add_mesh('mask', 'cube', (0.12, 0.22, 0.20), (0.13, 0, 0.14), plate, head)
        add_mesh('mask_ridge', 'cube', (0.05, 0.05, 0.22), (0.19, 0, 0.14), rim, head)
        # ragged cape
        add_cape(rig, mats, size=(0.54, 0.07, 1.08), loc=(-0.18, 0.03, 0.62), strips=5)
        # ember blade (cold edge) + hand flask
        add_weapon_blade(rig, mats, blade_len=0.98, blade_h=0.06, color=pal['blade'], strength=pal['blade_strength'])
        add_flask(rig, mats, color=(1.0, 0.68, 0.34))
        add_eyes(rig, mats, color=(0.72, 0.92, 1.0), strength=3.4, size=(0.07, 0.04, 0.03))
        return rig

    if char == 'husk':
        spec = {'unit': 1.0, 'pelvis_z': 0.94, 'torso_len': 0.74, 'torso_w': 0.32, 'torso_d': 0.28,
                'thigh': 0.5, 'shin': 0.46, 'upper': 0.66, 'fore': 0.68, 'head_r': 0.14, 'neck': 0.08,
                'arm_r': 0.055, 'leg_r': 0.058, 'shoulder_y': 0.22, 'hip_y': 0.11}
        rig = build_biped(spec, mats)
        rig['_hand_z'] = spec['fore']
        rig['_head_center'] = spec['head_r'] * 0.95
        torso = rig['torso']; head = rig['head']
        em = mat_emission('em_claws', pal['glow'], 2.6)
        # long claws on both hands
        for el, side in ((rig['armR_lo'], 'r'), (rig['armL_lo'], 'l')):
            for k in (-1, 0, 1):
                add_mesh('claw' + side + str(k), 'cone', (0.05, 0.05, 0.36),
                         (0.05 + abs(k) * 0.02, k * 0.055, -spec['fore'] - 0.17), em, el, rot=(0, DEG(160), 0))
        # exposed collarbone + ribs + hunched spine
        add_mesh('clavicle', 'cube', (0.30, 0.30, 0.04), (0.03, 0, 0.66), plate, torso)
        for i in range(3):
            add_mesh('rib_h%d' % i, 'cube', (0.05, 0.26, 0.035), (0.15, 0, 0.52 - i * 0.09), plate, torso, rot=(0, DEG(-14 - i * 4), 0))
        add_mesh('spine', 'cone', (0.14, 0.12, 0.38), (-0.12, 0, 0.72), rim, torso, rot=(0, DEG(-22), 0))
        add_mesh('spine2', 'cone', (0.11, 0.1, 0.26), (-0.2, 0, 0.48), rim, torso, rot=(0, DEG(-40), 0))
        # tattered loincloth strips
        for i in range(4):
            add_mesh('tatter%d' % i, 'cone', (0.16, 0.10, 0.42 + (i % 2) * 0.1),
                     (-0.02 + (i - 1.5) * 0.07, -0.06, 0.06), cloth, rig['pelvis'], rot=(0, DEG(176 + (i % 2) * 8), 0))
        # skull-like jaw + hood shreds
        add_mesh('jaw', 'cube', (0.12, 0.16, 0.10), (0.10, 0, 0.06), plate, head)
        add_mesh('hood_shred', 'cone', (0.30, 0.28, 0.30), (-0.06, 0, 0.24), cloth, head, rot=(0, DEG(-34), 0))
        add_eyes(rig, mats, color=pal['glow'], strength=3.6, size=(0.075, 0.035, 0.04))
        return rig

    if char == 'sentinel':
        spec = {'unit': 1.0, 'pelvis_z': 1.1, 'torso_len': 0.86, 'torso_w': 0.44, 'torso_d': 0.36,
                'thigh': 0.58, 'shin': 0.54, 'upper': 0.56, 'fore': 0.54, 'head_r': 0.16, 'neck': 0.08,
                'arm_r': 0.075, 'leg_r': 0.085, 'shoulder_y': 0.28, 'hip_y': 0.15}
        rig = build_biped(spec, mats)
        rig['_hand_z'] = spec['fore']
        rig['_head_center'] = spec['head_r'] * 0.95
        torso = rig['torso']; head = rig['head']
        _shade_boot_add(rig, mats, spec, 1.0)
        _pauldrons(rig, mats, spec, 1.0, scale=1.1)
        _greaves_hands(rig, mats, spec)
        # closed helm with crest, visor and gorget
        add_mesh('helm', 'cone', (0.40, 0.38, 0.38), (0, 0, 0.32), plate, head)
        add_mesh('crest', 'cube', (0.07, 0.06, 0.34), (-0.02, 0, 0.58), rim, head, rot=(0, DEG(-18), 0))
        add_mesh('visor', 'cube', (0.06, 0.26, 0.05), (0.17, 0, 0.20), rim, head)
        add_mesh('cheek_l', 'cube', (0.10, 0.06, 0.18), (0.08, 0.14, 0.12), plate, head)
        add_mesh('cheek_r', 'cube', (0.10, 0.06, 0.18), (0.08, -0.14, 0.12), plate, head)
        # ribbed tower shield strapped in front of the torso, board visible from the side camera
        add_mesh('shield', 'cube', (0.50, 0.11, 1.02), (0.36, -0.19, 0.36), plate, torso)
        for i in range(3):
            add_mesh('shield_rib%d' % i, 'cube', (0.42, 0.06, 0.07), (0.36, -0.26, 0.68 - i * 0.28), rim, torso)
        add_mesh('shield_rib_v', 'cube', (0.08, 0.06, 0.9), (0.36, -0.26, 0.36), rim, torso)
        add_mesh('shield_boss', 'sphere', (0.17, 0.16, 0.17), (0.36, -0.27, 0.42), rim, torso)
        add_mesh('shield_glow', 'cube', (0.36, 0.05, 0.10), (0.36, -0.265, 0.78), mat_emission('em_shield', pal['glow'], 2.0), torso)
        add_mesh('shield_top', 'cone', (0.50, 0.11, 0.22), (0.36, -0.19, 0.98), plate, torso)
        add_mesh('shield_bottom', 'cone', (0.50, 0.11, 0.22), (0.36, -0.19, -0.26), plate, torso, rot=(0, DEG(180), 0))
        # flanged mace in the right hand
        w = empty('weapon', rig['armR_lo'], (0.04, -0.02, -spec['fore']))
        rig['weapon'] = w
        add_mesh('mace_handle', 'cyl', (0.06, 0.06, 0.5), (0.22, 0, 0), cloth, w, rot=(0, DEG(90), 0))
        add_mesh('mace_head', 'cube', (0.30, 0.24, 0.28), (0.52, 0, 0), plate, w)
        add_mesh('mace_glow', 'cube', (0.2, 0.26, 0.1), (0.52, 0, 0), mat_emission('em_mace', pal['glow'], 2.4), w)
        for k in range(4):
            add_mesh('mace_flange%d' % k, 'cube', (0.08, 0.30, 0.16), (0.52, 0, 0), rim, w, rot=(DEG(45 * k), 0, 0))
        add_cape(rig, mats, size=(0.6, 0.07, 0.92), loc=(-0.24, 0.02, 0.62), strips=4)
        add_eyes(rig, mats, color=pal['glow'], strength=3.2, size=(0.075, 0.03, 0.028))
        return rig

    if char == 'spitter':
        spec = {'unit': 1.0, 'pelvis_z': 0.95, 'torso_len': 0.68, 'torso_w': 0.34, 'torso_d': 0.3,
                'thigh': 0.46, 'shin': 0.44, 'upper': 0.5, 'fore': 0.48, 'head_r': 0.125, 'neck': 0.06,
                'arm_r': 0.052, 'leg_r': 0.06, 'shoulder_y': 0.2, 'hip_y': 0.12}
        rig = build_biped(spec, mats)
        rig['_hand_z'] = spec['fore']
        rig['_head_center'] = spec['head_r'] * 0.95
        torso = rig['torso']; head = rig['head']
        glow = mat_emission('em_tank', pal['glow'], 3.0)
        # swollen belly + throat sac + back tank with hoses
        add_mesh('belly', 'sphere', (0.62, 0.58, 0.64), (0.14, 0, 0.28), rim, torso)
        add_mesh('belly_plate', 'cube', (0.08, 0.36, 0.34), (0.36, 0, 0.28), plate, torso)
        add_mesh('throat', 'sphere', (0.24, 0.26, 0.30), (0.12, 0, 0.72), glow, torso)
        add_mesh('tank', 'sphere', (0.38, 0.38, 0.46), (-0.26, 0, 0.48), plate, torso)
        add_mesh('tank_band', 'cyl', (0.40, 0.40, 0.05), (-0.26, 0, 0.48), rim, torso)
        add_mesh('tank_glow', 'sphere', (0.12, 0.12, 0.12), (-0.42, 0, 0.56), glow, torso)
        add_mesh('hose', 'cyl', (0.045, 0.045, 0.44), (-0.14, -0.08, 0.30), rim, torso, rot=(0, DEG(-58), 0))
        # hunched hood + respirator mask
        add_mesh('hood', 'sphere', (0.34, 0.32, 0.30), (-0.04, 0, 0.18), cloth, head)
        add_mesh('cowl', 'cone', (0.26, 0.24, 0.22), (-0.10, 0, 0.30), cloth, head, rot=(0, DEG(-40), 0))
        add_mesh('respirator', 'cube', (0.12, 0.16, 0.12), (0.13, 0, 0.06), plate, head)
        add_mesh('resp_glow', 'sphere', (0.06, 0.1, 0.06), (0.2, 0, 0.06), glow, head)
        # ragged cloak strips
        add_mesh('cloak_shred', 'cone', (0.46, 0.28, 0.8), (-0.12, 0, 0.20), cloth, torso, rot=(0, DEG(170), 0))
        add_weapon_cannon(rig, mats, color=pal['glow'])
        add_eyes(rig, mats, color=pal['glow'], strength=3.2, size=(0.065, 0.03, 0.03))
        return rig

    if char == 'hound':
        spec = {'unit': 1.0, 'body_z': 0.6, 'body_len': 1.06, 'eye': (1.0, 0.55, 0.25), 'maw': (1.0, 0.5, 0.22)}
        return build_hound(spec, mats)

    if char == 'warden':
        spec = {'unit': 1.32, 'pelvis_z': 1.12, 'torso_len': 0.9, 'torso_w': 0.42, 'torso_d': 0.36,
                'thigh': 0.58, 'shin': 0.54, 'upper': 0.6, 'fore': 0.56, 'head_r': 0.155, 'neck': 0.09,
                'arm_r': 0.08, 'leg_r': 0.09, 'shoulder_y': 0.27, 'hip_y': 0.15}
        rig = build_biped(spec, mats)
        u = spec['unit']
        rig['_hand_z'] = spec['fore']
        rig['_head_center'] = spec['head_r'] * 0.95
        torso = rig['torso']; head = rig['head']
        _shade_boot_add(rig, mats, spec, u)
        _pauldrons(rig, mats, spec, u, scale=1.0, spikes=True)
        _greaves_hands(rig, mats, spec)
        # horned helm + visor
        for sgn in (-1, 1):
            add_mesh('horn%d' % sgn, 'cone', (0.13 * u, 0.13 * u, 0.5 * u), (-0.04 * u, sgn * 0.16 * u, 0.42 * u), rim, head, rot=(sgn * DEG(18), DEG(-28), 0))
            add_mesh('horn_ring%d' % sgn, 'cyl', (0.17 * u, 0.17 * u, 0.07 * u), (-0.03 * u, sgn * 0.15 * u, 0.26 * u), plate, head, rot=(0, 0, 0))
        add_mesh('helm', 'cone', (0.44 * u, 0.42 * u, 0.38 * u), (0, 0, 0.32 * u), plate, head)
        add_mesh('visor', 'cube', (0.07 * u, 0.26 * u, 0.05 * u), (0.16 * u, 0, 0.22 * u), rim, head)
        # chest plates, abdominal lames, tabard, ember core
        add_mesh('chestplate', 'cube', (0.09 * u, 0.32 * u, 0.44 * u), (0.17 * u, 0, 0.52 * u), plate, torso)
        for i in range(3):
            add_mesh('lame%d' % i, 'cube', (0.08 * u, 0.3 * u, 0.09 * u), (0.14 * u, 0, 0.30 * u - i * 0.1 * u), rim, torso)
        add_mesh('core', 'sphere', (0.18 * u, 0.2 * u, 0.2 * u), (0.23 * u, 0, 0.54 * u), mat_emission('em_core', pal['glow'], 2.8), torso)
        add_mesh('core_ring', 'cube', (0.06 * u, 0.28 * u, 0.3 * u), (0.2 * u, 0, 0.54 * u), rim, torso)
        for i in range(3):
            add_mesh('tabard%d' % i, 'cone', (0.16 * u, 0.06 * u, 0.5 * u), (-0.04 * u + (i - 1) * 0.1 * u, -0.17 * u, 0.14 * u), cloth, torso, rot=(0, DEG(178), 0))
        add_cape(rig, mats, size=(0.72, 0.08, 1.12), loc=(-0.24, 0.02, 0.72), strips=6)
        add_weapon_hammer(rig, mats, handle_len=1.25, head=(0.52, 0.36, 0.42), color=pal['glow'])
        add_eyes(rig, mats, color=pal['glow'], strength=3.6, size=(0.09, 0.038, 0.036))
        return rig

    if char == 'boss':
        spec = {'unit': 2.02, 'pelvis_z': 1.18, 'torso_len': 0.92, 'torso_w': 0.46, 'torso_d': 0.4,
                'thigh': 0.6, 'shin': 0.56, 'upper': 0.68, 'fore': 0.62, 'head_r': 0.17, 'neck': 0.1,
                'arm_r': 0.07, 'leg_r': 0.085, 'shoulder_y': 0.3, 'hip_y': 0.17}
        rig = build_biped(spec, mats)
        u = spec['unit']
        rig['_hand_z'] = spec['fore']
        rig['_head_center'] = spec['head_r'] * 0.95
        torso = rig['torso']; head = rig['head']; pelvis = rig['pelvis']
        glow = mat_emission('em_core_boss', pal['glow'], 3.2)
        cold = mat_emission('em_eyes_boss', (0.72, 0.9, 0.96), 3.4)
        _shade_boot_add(rig, mats, spec, u)
        _pauldrons(rig, mats, spec, u, scale=1.15, spikes=True)
        _greaves_hands(rig, mats, spec)
        # long layered robe to the floor + ragged hem + tabard panels
        add_mesh('robe', 'cone', (1.05 * u, 0.95 * u, 1.25 * u), (0, 0, -0.56 * u), cloth, pelvis, rot=(0, DEG(180), 0))
        for i in range(5):
            add_mesh('robe_tatter%d' % i, 'cone', (0.2 * u, 0.08 * u, 0.22 * u),
                     ((i - 2) * 0.18 * u, -0.14 * u, -1.06 * u), cloth, pelvis, rot=(0, DEG(180 + (i % 2) * 6), 0))
        add_mesh('robe_trim', 'cone', (0.90 * u, 0.82 * u, 0.22 * u), (0, 0, -1.02 * u), plate, pelvis, rot=(0, DEG(180), 0))
        add_mesh('tabard', 'cube', (0.2 * u, 0.06 * u, 0.72 * u), (0.18 * u, -0.2 * u, -0.5 * u), rim, pelvis)
        # armoured torso: cuirass, gorget, chest ribs, fire core
        add_mesh('cuirass', 'cube', (0.10 * u, 0.38 * u, 0.52 * u), (0.2 * u, 0, 0.52 * u), plate, torso)
        for i in range(3):
            add_mesh('chest_rib%d' % i, 'cube', (0.09 * u, 0.34 * u, 0.06 * u), (0.23 * u, 0, 0.68 * u - i * 0.12 * u), rim, torso)
        add_mesh('gorget', 'cube', (0.44 * u, 0.42 * u, 0.14 * u), (0, 0, 0.96 * u), plate, torso)
        add_mesh('mantle', 'sphere', (0.82 * u, 0.56 * u, 0.32 * u), (0, 0, 0.84 * u), cloth, torso)
        add_mesh('chest_core', 'sphere', (0.24 * u, 0.24 * u, 0.28 * u), (0.24 * u, 0, 0.56 * u), glow, torso)
        add_mesh('core_cage', 'cube', (0.08 * u, 0.34 * u, 0.38 * u), (0.22 * u, 0, 0.56 * u), rim, torso)
        # tall crown-mitre with three spires + iron halo ring
        add_mesh('mitre', 'cone', (0.48 * u, 0.44 * u, 0.78 * u), (-0.03 * u, 0, 0.66 * u), plate, head, rot=(0, DEG(-8), 0))
        add_mesh('mitre_band', 'cube', (0.52 * u, 0.48 * u, 0.12 * u), (-0.02 * u, 0, 0.30 * u), rim, head)
        for k, off in enumerate((-0.12, 0.02, 0.15)):
            add_mesh('spire%d' % k, 'cone', (0.11 * u, 0.11 * u, 0.5 * u), (off * u, 0, 1.02 * u), rim, head, rot=(0, DEG(-14 + k * 12), 0))
        # iron halo behind the head: a ring of dark beads with a faint ember bead at the top
        for k in range(10):
            ang = math.radians(k * 36 + 18)
            hx = -0.4 * u + math.cos(ang) * 0.46 * u
            hz = 0.55 * u + math.sin(ang) * 0.46 * u
            m_halo = glow if k == 4 else rim
            add_mesh('halo_bead%d' % k, 'sphere', (0.13 * u, 0.09 * u, 0.13 * u), (hx, 0.2 * u, hz), m_halo, head)
        add_mesh('mask', 'cube', (0.1 * u, 0.2 * u, 0.2 * u), (0.15 * u, 0, 0.12 * u), rim, head)
        add_cape(rig, mats, size=(0.95 * u, 0.1 * u, 1.35 * u), loc=(-0.3 * u, 0.02, 0.78 * u), strips=7)
        # great lantern-staff (compact enough to stay in the 512px frame)
        w = empty('weapon', rig['armR_lo'], (0.04 * u, -0.02, -rig['_hand_z']))
        rig['weapon'] = w
        add_mesh('staff', 'cyl', (0.14, 0.14, 2.7), (1.05, 0, 0), cloth, w, rot=(0, DEG(90), 0))
        for k in range(3):
            add_mesh('staff_band%d' % k, 'cyl', (0.18, 0.18, 0.08), (0.25 + k * 0.55, 0, 0), plate, w, rot=(0, DEG(90), 0))
        add_mesh('staff_head', 'cube', (0.32, 0.22, 1.0), (2.26, 0, 0.0), plate, w)
        add_mesh('staff_core', 'sphere', (0.66, 0.44, 0.66), (2.26, 0, 0.0), glow, w)
        add_mesh('staff_prong1', 'cone', (0.18, 0.18, 0.85), (2.42, 0, 0.58), rim, w, rot=(0, DEG(-130), 0))
        add_mesh('staff_prong2', 'cone', (0.18, 0.18, 0.85), (2.42, 0, -0.58), rim, w, rot=(0, DEG(130), 0))
        add_mesh('halo_lamp', 'sphere', (0.26, 0.52, 0.26), (2.26, 0, 0.0), cold, w)
        add_eyes(rig, mats, color=(0.72, 0.9, 0.96), strength=4.0, size=(0.08 * u, 0.032 * u, 0.036 * u))
        return rig

    raise ValueError('unknown character ' + char)


# ----------------------------------------------------------------------------- pose helpers

def _kf(keys, t):
    """Piecewise smooth interpolation of keyframe dicts [(time, {joint: deg}), ...]."""
    if t <= keys[0][0]:
        return dict(keys[0][1])
    for i in range(len(keys) - 1):
        t0, p0 = keys[i]
        t1, p1 = keys[i + 1]
        if t <= t1:
            u = (t - t0) / max(1e-6, t1 - t0)
            u = u * u * (3 - 2 * u)
            out = {}
            for k in set(p0) | set(p1):
                out[k] = p0.get(k, 0.0) + (p1.get(k, 0.0) - p0.get(k, 0.0)) * u
            return out
    return dict(keys[-1][1])


GUARD = {'torso_ry': 10, 'head_ry': 4, 'armR_up': -16, 'armR_lo': -40, 'weapon_ry': 40,
         'armL_up': 12, 'armL_lo': -24, 'legR_up': -10, 'legR_lo': 8, 'legL_up': 10, 'legL_lo': 8, 'cape_ry': -10}


def _merge(base, extra):
    out = dict(base)
    out.update(extra)
    return out


def hero_pose(anim, i, n, t):
    if anim == 'idle':
        s = math.sin(2 * math.pi * t)
        return _merge(GUARD, {'torso_ry': 10 + 2 * s, 'head_ry': 5 + s, 'armR_up': -16 - 2 * s,
                              'root_z': 0.015 * s, 'cape_ry': -10 - 4 * s, 'armL_up': 12 + 2 * s})
    if anim == 'run':
        # smooth 2-phase cycle (12 frames): passing at t=0 / 0.5, contact at t=0.25 / 0.75
        s = math.sin(2 * math.pi * t)
        c = math.cos(2 * math.pi * t)
        return {'torso_ry': 19 + 2 * c, 'head_ry': -5 - c, 'armL_up': 34 * s, 'armL_lo': -52,
                'armR_up': -40 + 8 * s, 'armR_lo': -50, 'weapon_ry': 72,
                'legR_up': -44 * s, 'legR_lo': 22 + 16 * c, 'legL_up': 44 * s, 'legL_lo': 22 - 16 * c,
                'root_z': 0.04 * abs(c), 'cape_ry': -28 - 8 * abs(s), 'pelvis_ry': 4 + 2 * c}
    if anim == 'jump':
        # crouch -> launch -> apex tuck -> falling -> land (7 frames, in-game progress-driven)
        return _kf([
            (0.0, _merge(GUARD, {'torso_ry': 26, 'head_ry': 2, 'pelvis_z': -0.14, 'root_z': -0.03, 'legR_up': -28, 'legR_lo': 52,
                                 'legL_up': 16, 'legL_lo': 44, 'armR_up': 22, 'armR_lo': -52, 'armL_up': 34, 'armL_lo': -40,
                                 'weapon_ry': 52, 'cape_ry': -16})),
            (0.18, _merge(GUARD, {'torso_ry': 12, 'head_ry': -8, 'root_z': 0.06, 'legR_up': -20, 'legR_lo': 14,
                                  'legL_up': 16, 'legL_lo': 16, 'armR_up': -46, 'armR_lo': -26, 'armL_up': -40, 'armL_lo': -28,
                                  'weapon_ry': 34, 'cape_ry': -40})),
            (0.46, _merge(GUARD, {'torso_ry': 16, 'head_ry': -4, 'root_z': 0.08, 'legR_up': -36, 'legR_lo': 62,
                                  'legL_up': -8, 'legL_lo': 54, 'armR_up': -24, 'armR_lo': -44, 'armL_up': -20, 'armL_lo': -42,
                                  'weapon_ry': 44, 'cape_ry': -46})),
            (0.78, _merge(GUARD, {'torso_ry': 18, 'head_ry': 0, 'root_z': 0.02, 'legR_up': -24, 'legR_lo': 34,
                                  'legL_up': 18, 'legL_lo': 36, 'armR_up': 4, 'armR_lo': -48, 'armL_up': 18, 'armL_lo': -38,
                                  'weapon_ry': 50, 'cape_ry': -22})),
            (1.0, _merge(GUARD, {'torso_ry': 26, 'head_ry': 2, 'pelvis_z': -0.14, 'root_z': -0.03, 'legR_up': -28, 'legR_lo': 52,
                                 'legL_up': 16, 'legL_lo': 44, 'armR_up': 22, 'armR_lo': -52, 'armL_up': 34, 'armL_lo': -40,
                                 'weapon_ry': 52, 'cape_ry': -16})),
        ], t)
    if anim == 'attack1':
        return _kf([(0.0, _merge(GUARD, {'armR_up': 148, 'armR_lo': -38, 'torso_ry': -8, 'root_x': -0.04, 'weapon_ry': 18, 'legL_up': 18, 'legR_up': -12, 'cape_ry': -18})),
                    (0.42, _merge(GUARD, {'armR_up': -70, 'armR_lo': -12, 'torso_ry': 21, 'root_x': 0.14, 'legL_up': 28, 'legR_up': -26, 'weapon_ry': 12, 'cape_ry': -34, 'armL_up': 30})),
                    (0.74, _merge(GUARD, {'armR_up': -96, 'armR_lo': -8, 'torso_ry': 14, 'root_x': 0.12, 'legL_up': 26, 'legR_up': -24, 'weapon_ry': 14, 'cape_ry': -26})),
                    (1.0, _merge(GUARD, {'armR_up': -30, 'armR_lo': -36, 'torso_ry': 10, 'root_x': 0.04, 'weapon_ry': 34}))], t)
    if anim == 'attack2':
        return _kf([(0.0, _merge(GUARD, {'armR_up': -125, 'armR_lo': -72, 'torso_ry': 15, 'root_x': 0.05, 'weapon_ry': -20, 'legR_up': -16, 'legL_up': 18})),
                    (0.42, _merge(GUARD, {'armR_up': 22, 'armR_lo': -22, 'torso_ry': 4, 'root_x': 0.13, 'weapon_ry': 30, 'legR_up': 12, 'legL_up': -12, 'cape_ry': -32, 'armL_up': 40})),
                    (0.74, _merge(GUARD, {'armR_up': 58, 'armR_lo': -26, 'torso_ry': -4, 'root_x': 0.1, 'weapon_ry': 46, 'cape_ry': -28})),
                    (1.0, _merge(GUARD, {'armR_up': -18, 'armR_lo': -38, 'torso_ry': 10, 'root_x': 0.02, 'weapon_ry': 38}))], t)
    if anim == 'attack3':
        return _kf([(0.0, _merge(GUARD, {'armR_up': 160, 'armR_lo': -50, 'torso_ry': -14, 'root_x': -0.06, 'weapon_ry': 10, 'legL_up': 22, 'legR_up': -16, 'armL_up': 46, 'cape_ry': -22})),
                    (0.3, _merge(GUARD, {'armR_up': 174, 'armR_lo': -56, 'torso_ry': -19, 'root_x': -0.09, 'weapon_ry': 4, 'legL_up': 26, 'legR_up': -18, 'armL_up': 56, 'cape_ry': -16})),
                    (0.58, _merge(GUARD, {'armR_up': -78, 'armR_lo': -6, 'torso_ry': 27, 'root_x': 0.2, 'weapon_ry': 6, 'legL_up': 36, 'legR_up': -32, 'armL_up': -52, 'cape_ry': -44})),
                    (0.82, _merge(GUARD, {'armR_up': -102, 'armR_lo': -6, 'torso_ry': 21, 'root_x': 0.17, 'weapon_ry': 10, 'legL_up': 32, 'legR_up': -28, 'armL_up': -34, 'cape_ry': -32})),
                    (1.0, _merge(GUARD, {'armR_up': -26, 'armR_lo': -38, 'torso_ry': 10, 'root_x': 0.05, 'weapon_ry': 36}))], t)
    if anim == 'heavy':
        return _kf([(0.0, _merge(GUARD, {'armR_up': 150, 'armR_lo': -46, 'torso_ry': -18, 'root_x': -0.08, 'root_z': -0.06, 'armL_up': 54, 'armL_lo': -40, 'legL_up': 24, 'legR_up': -18, 'weapon_ry': 10, 'cape_ry': -16})),
                    (0.42, _merge(GUARD, {'armR_up': 170, 'armR_lo': -54, 'torso_ry': -23, 'root_x': -0.1, 'root_z': -0.1, 'armL_up': 62, 'armL_lo': -46, 'legL_up': 28, 'legR_up': -20, 'weapon_ry': 4, 'cape_ry': -10})),
                    (0.68, _merge(GUARD, {'armR_up': -80, 'armR_lo': -4, 'torso_ry': 31, 'root_x': 0.24, 'root_z': -0.05, 'armL_up': -58, 'armL_lo': -20, 'legL_up': 40, 'legR_up': -35, 'weapon_ry': 6, 'cape_ry': -48})),
                    (0.86, _merge(GUARD, {'armR_up': -100, 'armR_lo': -6, 'torso_ry': 23, 'root_x': 0.18, 'root_z': -0.04, 'armL_up': -32, 'legL_up': 34, 'legR_up': -30, 'weapon_ry': 10, 'cape_ry': -34})),
                    (1.0, _merge(GUARD, {'armR_up': -28, 'armR_lo': -38, 'torso_ry': 11, 'root_x': 0.05, 'weapon_ry': 36}))], t)
    if anim == 'roll':
        return {'pelvis_ry': 360.0 * t, 'pelvis_z': -0.24, 'torso_ry': 56, 'head_ry': 30,
                'legR_up': -110, 'legR_lo': 126, 'legL_up': -100, 'legL_lo': 120,
                'armR_up': -38, 'armR_lo': -100, 'armL_up': -34, 'armL_lo': -100, 'weapon_ry': 26, 'cape_ry': -6,
                'root_z': 0.16}
    if anim == 'hurt':
        return _kf([(0.0, {'torso_ry': -18, 'head_ry': -18, 'root_x': -0.1, 'armR_up': 26, 'armR_lo': -50, 'armL_up': 46, 'armL_lo': -40, 'weapon_ry': 30, 'legR_up': 12, 'legL_up': -16, 'root_z': -0.03, 'cape_ry': 14}),
                    (1.0, _merge(GUARD, {'torso_ry': -6, 'head_ry': -6, 'root_x': -0.04, 'cape_ry': 4}))], t)
    if anim == 'death':
        return _kf([(0.0, {'torso_ry': -14, 'head_ry': -14, 'root_x': -0.08, 'armR_up': 22, 'armR_lo': -46, 'armL_up': 42, 'armL_lo': -38, 'weapon_ry': 30, 'legR_up': 8, 'legL_up': -12, 'cape_ry': 10}),
                    (0.26, {'torso_ry': 26, 'head_ry': 18, 'root_x': -0.06, 'root_z': 0.04, 'pelvis_z': -0.34, 'pelvis_ry': -12, 'legR_up': -58, 'legR_lo': 108, 'legL_up': -48, 'legL_lo': 100, 'armR_up': 10, 'armR_lo': -30, 'armL_up': 16, 'armL_lo': -24, 'weapon_ry': 60, 'cape_ry': -6}),
                    (0.56, {'torso_ry': 4, 'head_ry': -6, 'root_x': -0.1, 'root_z': 0.14, 'pelvis_z': -0.5, 'pelvis_ry': -58, 'legR_up': -30, 'legR_lo': 62, 'legL_up': -12, 'legL_lo': 52, 'armR_up': 46, 'armR_lo': -26, 'armL_up': 56, 'armL_lo': -22, 'weapon_ry': 52, 'cape_ry': -4}),
                    (0.8, {'torso_ry': 6, 'head_ry': -10, 'root_x': -0.14, 'root_z': 0.16, 'pelvis_z': -0.72, 'pelvis_ry': -88, 'legR_up': -14, 'legR_lo': 14, 'legL_up': 8, 'legL_lo': 20, 'armR_up': 100, 'armR_lo': -18, 'armL_up': 98, 'armL_lo': -14, 'weapon_ry': 40, 'cape_ry': 0}),
                    (1.0, {'torso_ry': 3, 'head_ry': -4, 'root_x': -0.14, 'root_z': 0.15, 'pelvis_z': -0.74, 'pelvis_ry': -92, 'legR_up': -10, 'legR_lo': 10, 'legL_up': 12, 'legL_lo': 16, 'armR_up': 104, 'armR_lo': -10, 'armL_up': 102, 'armL_lo': -8, 'weapon_ry': 36, 'cape_ry': 2})], t)
    if anim == 'heal':
        return _kf([(0.0, _merge(GUARD, {'armL_up': -70, 'armL_lo': -70, 'head_ry': 0})),
                    (0.35, _merge(GUARD, {'armL_up': -128, 'armL_lo': -92, 'head_ry': -14, 'torso_ry': 2, 'root_z': 0.02, 'armR_up': -22, 'armR_lo': -46, 'weapon_ry': 44})),
                    (0.72, _merge(GUARD, {'armL_up': -132, 'armL_lo': -96, 'head_ry': -15, 'torso_ry': 0, 'root_z': 0.02, 'armR_up': -22, 'armR_lo': -46, 'weapon_ry': 44})),
                    (1.0, _merge(GUARD, {'armL_up': -40, 'armL_lo': -56, 'head_ry': 2}))], t)
    return GUARD


def husk_pose(anim, i, n, t):
    base = {'torso_ry': 24, 'head_ry': 12, 'armR_up': 18, 'armR_lo': -34, 'armL_up': 10, 'armL_lo': -30, 'legR_up': -8, 'legR_lo': 10, 'legL_up': 8, 'legL_lo': 10}
    if anim == 'move':
        s = math.sin(2 * math.pi * t)
        c = math.cos(2 * math.pi * t)
        return _merge(base, {'legR_up': -30 * s, 'legR_lo': 10 + 26 * max(0.0, c), 'legL_up': 30 * s, 'legL_lo': 10 + 26 * max(0.0, -c),
                             'armR_up': 16 + 10 * s, 'armL_up': 12 - 10 * s, 'root_z': 0.025 * abs(c), 'torso_ry': 26 + 3 * s, 'head_ry': 14})
    if anim == 'attack':
        return _kf([(0.0, _merge(base, {'armR_up': 152, 'armR_lo': -34, 'armL_up': 138, 'armL_lo': -30, 'torso_ry': -6, 'head_ry': -10, 'root_x': -0.05})),
                    (0.45, _merge(base, {'armR_up': -78, 'armR_lo': -10, 'armL_up': -66, 'armL_lo': -12, 'torso_ry': 34, 'head_ry': 20, 'root_x': 0.16, 'legL_up': 26, 'legR_up': -22})),
                    (0.78, _merge(base, {'armR_up': -96, 'armR_lo': -8, 'armL_up': -84, 'armL_lo': -10, 'torso_ry': 28, 'head_ry': 18, 'root_x': 0.13})),
                    (1.0, _merge(base, {'armR_up': -10, 'armR_lo': -34, 'armL_up': -6, 'armL_lo': -30, 'torso_ry': 24, 'head_ry': 12, 'root_x': 0.03}))], t)
    if anim == 'hurt':
        return _kf([(0.0, _merge(base, {'torso_ry': -8, 'head_ry': -16, 'root_x': -0.1, 'armR_up': 46, 'armL_up': 40, 'armR_lo': -20, 'armL_lo': -18})),
                    (1.0, _merge(base, {'torso_ry': 6, 'head_ry': 0, 'root_x': -0.04}))], t)
    if anim == 'death':
        return _kf([(0.0, _merge(base, {'torso_ry': -6, 'head_ry': -14, 'root_x': -0.08, 'armR_up': 44, 'armL_up': 38})),
                    (0.4, {'torso_ry': 34, 'head_ry': 24, 'root_x': -0.03, 'root_z': -0.08, 'pelvis_z': -0.42, 'legR_up': -74, 'legR_lo': 116, 'legL_up': -66, 'legL_lo': 110, 'armR_up': -24, 'armR_lo': -16, 'armL_up': -20, 'armL_lo': -12}),
                    (1.0, {'torso_ry': 62, 'head_ry': 42, 'root_x': 0.02, 'root_z': -0.12, 'pelvis_z': -0.56, 'legR_up': -90, 'legR_lo': 122, 'legL_up': -82, 'legL_lo': 116, 'armR_up': -50, 'armR_lo': -10, 'armL_up': -44, 'armL_lo': -8})], t)
    return base


def sentinel_pose(anim, i, n, t):
    base = {'torso_ry': 8, 'head_ry': 2, 'armL_up': -72, 'armL_lo': -52, 'armR_up': 12, 'armR_lo': -40, 'weapon_ry': 34, 'legR_up': -8, 'legR_lo': 6, 'legL_up': 8, 'legL_lo': 6}
    if anim == 'move':
        s = math.sin(2 * math.pi * t)
        c = math.cos(2 * math.pi * t)
        return _merge(base, {'legR_up': -22 * s, 'legR_lo': 8 + 18 * max(0.0, c), 'legL_up': 22 * s, 'legL_lo': 8 + 18 * max(0.0, -c),
                             'armL_up': -72 + 3 * s, 'armR_up': 12 + 6 * s, 'root_z': 0.02 * abs(c)})
    if anim == 'attack':
        return _kf([(0.0, _merge(base, {'armR_up': 152, 'armR_lo': -36, 'torso_ry': -10, 'head_ry': -6, 'root_x': -0.05, 'armL_up': -52, 'armL_lo': -60, 'weapon_ry': 8})),
                    (0.44, _merge(base, {'armR_up': -74, 'armR_lo': -12, 'torso_ry': 22, 'head_ry': 10, 'root_x': 0.16, 'armL_up': -60, 'armL_lo': -50, 'weapon_ry': 10, 'legL_up': 24, 'legR_up': -20})),
                    (0.78, _merge(base, {'armR_up': -96, 'armR_lo': -8, 'torso_ry': 16, 'head_ry': 8, 'root_x': 0.13, 'armL_up': -64, 'armL_lo': -50, 'weapon_ry': 12})),
                    (1.0, _merge(base, {'armR_up': -8, 'armR_lo': -38, 'torso_ry': 8, 'root_x': 0.03, 'weapon_ry': 32}))], t)
    if anim == 'hurt':
        return _kf([(0.0, _merge(base, {'torso_ry': -10, 'head_ry': -12, 'root_x': -0.07, 'armL_up': -58, 'armL_lo': -44, 'armR_up': 30})),
                    (1.0, _merge(base, {'torso_ry': 2, 'root_x': -0.03}))], t)
    if anim == 'death':
        return _kf([(0.0, _merge(base, {'torso_ry': -8, 'head_ry': -10, 'root_x': -0.06, 'armR_up': 30, 'armL_up': -56})),
                    (0.42, {'torso_ry': 30, 'head_ry': 22, 'root_x': -0.02, 'root_z': -0.08, 'pelvis_z': -0.4, 'legR_up': -70, 'legR_lo': 112, 'legL_up': -62, 'legL_lo': 106, 'armL_up': -30, 'armL_lo': -20, 'armR_up': -16, 'armR_lo': -14, 'weapon_ry': 70}),
                    (1.0, {'torso_ry': 56, 'head_ry': 38, 'root_x': 0.02, 'root_z': -0.12, 'pelvis_z': -0.54, 'legR_up': -84, 'legR_lo': 118, 'legL_up': -76, 'legL_lo': 112, 'armL_up': -46, 'armL_lo': -12, 'armR_up': -40, 'armR_lo': -10, 'weapon_ry': 92})], t)
    return base


def spitter_pose(anim, i, n, t):
    base = {'torso_ry': 14, 'head_ry': 6, 'armR_up': -56, 'armR_lo': -30, 'weapon_ry': 0, 'armL_up': 10, 'armL_lo': -24, 'legR_up': -6, 'legR_lo': 8, 'legL_up': 6, 'legL_lo': 8}
    if anim == 'move':
        s = math.sin(2 * math.pi * t)
        c = math.cos(2 * math.pi * t)
        return _merge(base, {'legR_up': -26 * s, 'legR_lo': 10 + 22 * max(0.0, c), 'legL_up': 26 * s, 'legL_lo': 10 + 22 * max(0.0, -c),
                             'torso_ry': 16 + 4 * abs(s), 'root_z': 0.03 * abs(c), 'armR_up': -56 + 4 * s})
    if anim == 'attack':
        return _kf([(0.0, _merge(base, {'armR_up': -78, 'armR_lo': -42, 'torso_ry': 6, 'head_ry': -6, 'root_x': -0.04})),
                    (0.34, _merge(base, {'armR_up': -86, 'armR_lo': -46, 'torso_ry': 2, 'head_ry': -8, 'root_x': -0.06})),
                    (0.5, _merge(base, {'armR_up': -70, 'armR_lo': -22, 'torso_ry': -10, 'head_ry': -10, 'root_x': -0.12, 'legL_up': 14, 'legR_up': -12})),
                    (0.75, _merge(base, {'armR_up': -66, 'armR_lo': -26, 'torso_ry': 0, 'root_x': -0.08})),
                    (1.0, _merge(base, {'armR_up': -56, 'armR_lo': -30, 'torso_ry': 14, 'root_x': -0.02}))], t)
    if anim == 'hurt':
        return _kf([(0.0, _merge(base, {'torso_ry': -4, 'head_ry': -12, 'root_x': -0.01, 'armR_up': -40, 'armL_up': 32})),
                    (1.0, _merge(base, {'torso_ry': 6, 'root_x': 0.0}))], t)
    if anim == 'death':
        return _kf([(0.0, _merge(base, {'torso_ry': -4, 'head_ry': -12, 'root_x': -0.02, 'armR_up': -40})),
                    (0.45, {'torso_ry': 26, 'head_ry': 20, 'root_x': 0.04, 'root_z': -0.16, 'pelvis_z': -0.46, 'pelvis_ry': -32, 'legR_up': -30, 'legR_lo': 60, 'legL_up': -24, 'legL_lo': 54, 'armR_up': -30, 'armR_lo': -20, 'armL_up': 24, 'armL_lo': -16}),
                    (1.0, {'torso_ry': 14, 'head_ry': 16, 'root_x': 0.06, 'root_z': -0.34, 'pelvis_z': -0.58, 'pelvis_ry': -78, 'legR_up': -20, 'legR_lo': 40, 'legL_up': -14, 'legL_lo': 34, 'armR_up': -40, 'armR_lo': -24, 'armL_up': 40, 'armL_lo': -20})], t)
    return base


def hound_pose(anim, i, n, t):
    base = {'head_ry': 0, 'jaw': 0, 'cape_ry': 0}
    if anim == 'move':
        s = math.sin(2 * math.pi * t)
        c = math.cos(2 * math.pi * t)
        return {'head_ry': 4 + 3 * s, 'jaw': 6, 'cape_ry': -8 * s, 'root_z': 0.03 * abs(c),
                'legR_up': -30 * s, 'legR_lo': 22 * max(0.0, c), 'armR_up': 30 * s, 'armR_lo': 22 * max(0.0, -c),
                'legL_up': 30 * s, 'legL_lo': 22 * max(0.0, -c), 'armL_up': -30 * s, 'armL_lo': 22 * max(0.0, c)}
    if anim == 'attack':
        return _kf([(0.0, {'root_z': -0.14, 'root_x': -0.06, 'head_ry': 16, 'jaw': 4, 'legR_up': -36, 'legR_lo': 46, 'legL_up': -30, 'legL_lo': 42, 'armR_up': 34, 'armR_lo': 40, 'armL_up': 30, 'armL_lo': 38, 'cape_ry': -16}),
                    (0.42, {'root_z': 0.16, 'root_x': 0.26, 'head_ry': -16, 'jaw': 42, 'legR_up': 44, 'legR_lo': 8, 'legL_up': 40, 'legL_lo': 8, 'armR_up': -46, 'armR_lo': 6, 'armL_up': -42, 'armL_lo': 6, 'cape_ry': -34}),
                    (0.72, {'root_z': 0.04, 'root_x': 0.34, 'head_ry': -6, 'jaw': 30, 'legR_up': 20, 'legR_lo': 22, 'legL_up': 16, 'legL_lo': 20, 'armR_up': -24, 'armR_lo': 20, 'armL_up': -20, 'armL_lo': 18, 'cape_ry': -22}),
                    (1.0, _merge(base, {'root_x': 0.3, 'jaw': 10, 'legR_up': 4, 'legR_lo': 8, 'legL_up': 2, 'legL_lo': 8}))], t)
    if anim == 'hurt':
        return _kf([(0.0, {'root_x': -0.08, 'root_z': 0.04, 'head_ry': 24, 'jaw': 34, 'legR_up': -12, 'legR_lo': 24, 'legL_up': -8, 'legL_lo': 22, 'armR_up': 12, 'armR_lo': 20, 'armL_up': 10, 'armL_lo': 18, 'cape_ry': 14}),
                    (1.0, _merge(base, {'root_x': -0.03, 'jaw': 8}))], t)
    if anim == 'death':
        return _kf([(0.0, {'root_x': -0.04, 'root_z': 0.02, 'head_ry': 20, 'jaw': 28}),
                    (0.5, {'root_z': -0.2, 'pelvis_ry': -16, 'head_ry': 30, 'jaw': 12, 'legR_up': -20, 'legR_lo': 40, 'legL_up': 20, 'legL_lo': 40, 'armR_up': 26, 'armR_lo': 36, 'armL_up': -16, 'armL_lo': 36, 'cape_ry': 16}),
                    (1.0, {'root_z': -0.3, 'pelvis_ry': -8, 'head_ry': 26, 'jaw': 6, 'legR_up': -34, 'legR_lo': 20, 'legL_up': 34, 'legL_lo': 20, 'armR_up': 40, 'armR_lo': 14, 'armL_up': -36, 'armL_lo': 14, 'cape_ry': 20, 'cape_ry2': 0})], t)
    return base


def warden_pose(anim, i, n, t):
    base = {'torso_ry': 12, 'head_ry': 4, 'armR_up': -20, 'armR_lo': -44, 'weapon_ry': 40, 'armL_up': 14, 'armL_lo': -26, 'legR_up': -12, 'legR_lo': 8, 'legL_up': 12, 'legL_lo': 8, 'cape_ry': -10}
    if anim == 'move':
        s = math.sin(2 * math.pi * t)
        c = math.cos(2 * math.pi * t)
        return _merge(base, {'legR_up': -30 * s, 'legR_lo': 10 + 26 * max(0.0, c), 'legL_up': 30 * s, 'legL_lo': 10 + 26 * max(0.0, -c),
                             'armL_up': 14 + 14 * s, 'armR_up': -20 + 6 * s, 'root_z': 0.03 * abs(c), 'torso_ry': 14 + 2 * s})
    if anim == 'attack1':  # hammer smash
        return _kf([(0.0, _merge(base, {'armR_up': 158, 'armR_lo': -44, 'torso_ry': -14, 'root_x': -0.06, 'armL_up': 44, 'armL_lo': -40, 'weapon_ry': 12, 'cape_ry': -18})),
                    (0.32, _merge(base, {'armR_up': 172, 'armR_lo': -52, 'torso_ry': -20, 'root_x': -0.08, 'armL_up': 54, 'legL_up': 24, 'legR_up': -18, 'weapon_ry': 4, 'cape_ry': -12})),
                    (0.58, _merge(base, {'armR_up': -76, 'armR_lo': -6, 'torso_ry': 28, 'root_x': 0.2, 'armL_up': -46, 'legL_up': 36, 'legR_up': -30, 'weapon_ry': 6, 'cape_ry': -44})),
                    (0.82, _merge(base, {'armR_up': -98, 'armR_lo': -6, 'torso_ry': 20, 'root_x': 0.16, 'armL_up': -28, 'legL_up': 30, 'legR_up': -26, 'weapon_ry': 10, 'cape_ry': -30})),
                    (1.0, _merge(base, {'armR_up': -26, 'armR_lo': -40, 'torso_ry': 11, 'root_x': 0.04, 'weapon_ry': 36}))], t)
    if anim == 'attack2':  # shoulder charge
        return _kf([(0.0, _merge(base, {'torso_ry': 26, 'head_ry': 14, 'root_x': -0.1, 'armR_up': 44, 'armR_lo': -40, 'armL_up': 38, 'armL_lo': -34, 'legL_up': 30, 'legR_up': -28, 'legL_lo': 24, 'root_z': -0.08, 'cape_ry': -20})),
                    (0.3, _merge(base, {'torso_ry': 30, 'head_ry': 18, 'root_x': -0.14, 'armR_up': 52, 'armL_up': 46, 'legL_up': 34, 'legR_up': -32, 'legR_lo': 30, 'root_z': -0.1, 'cape_ry': -14})),
                    (0.55, _merge(base, {'torso_ry': 38, 'head_ry': 22, 'root_x': 0.34, 'armR_up': 60, 'armL_up': 54, 'legL_up': 46, 'legR_up': -40, 'legR_lo': 20, 'root_z': -0.06, 'cape_ry': -52})),
                    (0.82, _merge(base, {'torso_ry': 28, 'head_ry': 12, 'root_x': 0.42, 'armR_up': 40, 'armL_up': 36, 'legL_up': 30, 'legR_up': -26, 'root_z': -0.04, 'cape_ry': -36})),
                    (1.0, _merge(base, {'torso_ry': 14, 'root_x': 0.4, 'armR_up': -16, 'armR_lo': -42, 'armL_up': 16}))], t)
    if anim == 'hurt':
        return _kf([(0.0, _merge(base, {'torso_ry': -10, 'head_ry': -12, 'root_x': -0.08, 'armR_up': 26, 'armL_up': 40, 'armR_lo': -30, 'armL_lo': -24, 'cape_ry': 8})),
                    (1.0, _merge(base, {'torso_ry': 2, 'root_x': -0.03}))], t)
    if anim == 'death':
        return _kf([(0.0, _merge(base, {'torso_ry': -10, 'head_ry': -12, 'root_x': -0.08, 'armR_up': 28, 'armL_up': 40})),
                    (0.35, {'torso_ry': 30, 'head_ry': 22, 'root_x': -0.02, 'root_z': -0.1, 'pelvis_z': -0.42, 'legR_up': -66, 'legR_lo': 108, 'legL_up': -58, 'legL_lo': 102, 'armR_up': 10, 'armR_lo': -28, 'armL_up': -16, 'armL_lo': -18, 'weapon_ry': 60, 'cape_ry': -6}),
                    (0.7, {'torso_ry': 52, 'head_ry': 36, 'root_x': 0.03, 'root_z': -0.12, 'pelvis_z': -0.62, 'legR_up': -84, 'legR_lo': 118, 'legL_up': -76, 'legL_lo': 112, 'armR_up': -28, 'armR_lo': -14, 'armL_up': -34, 'armL_lo': -12, 'weapon_ry': 88, 'cape_ry': 0}),
                    (1.0, {'torso_ry': 66, 'head_ry': 44, 'root_x': 0.04, 'root_z': -0.16, 'pelvis_z': -0.72, 'legR_up': -92, 'legR_lo': 122, 'legL_up': -84, 'legL_lo': 116, 'armR_up': -46, 'armR_lo': -10, 'armL_up': -52, 'armL_lo': -8, 'weapon_ry': 96, 'cape_ry': 4})], t)
    return base


def boss_pose(anim, i, n, t):
    base = {'torso_ry': 7, 'head_ry': 3, 'armR_up': -26, 'armR_lo': -50, 'weapon_ry': 46, 'armL_up': 16, 'armL_lo': -30, 'legR_up': -8, 'legR_lo': 6, 'legL_up': 8, 'legL_lo': 6, 'cape_ry': -8, 'pelvis_z': 0.05}
    if anim == 'move':
        s = math.sin(2 * math.pi * t)
        c = math.cos(2 * math.pi * t)
        return _merge(base, {'legR_up': -16 * s, 'legR_lo': 6 + 14 * max(0.0, c), 'legL_up': 16 * s, 'legL_lo': 6 + 14 * max(0.0, -c),
                             'root_z': 0.03 * abs(c), 'torso_ry': 8 + 3 * s, 'armL_up': 16 + 8 * s, 'armR_up': -26 + 4 * s, 'cape_ry': -10 - 4 * abs(s)})
    if anim == 'attack1':  # wide staff sweep
        return _kf([(0.0, _merge(base, {'armR_up': 150, 'armR_lo': -40, 'torso_ry': -12, 'root_x': -0.08, 'armL_up': 54, 'armL_lo': -40, 'weapon_ry': 14, 'cape_ry': -20})),
                    (0.3, _merge(base, {'armR_up': 166, 'armR_lo': -48, 'torso_ry': -17, 'root_x': -0.1, 'armL_up': 64, 'weapon_ry': 6, 'cape_ry': -14})),
                    (0.56, _merge(base, {'armR_up': -78, 'armR_lo': -6, 'torso_ry': 26, 'root_x': 0.22, 'armL_up': -54, 'legL_up': 30, 'legR_up': -26, 'weapon_ry': 4, 'cape_ry': -46})),
                    (0.8, _merge(base, {'armR_up': -100, 'armR_lo': -6, 'torso_ry': 18, 'root_x': 0.18, 'armL_up': -34, 'weapon_ry': 10, 'cape_ry': -32})),
                    (1.0, _merge(base, {'armR_up': -30, 'armR_lo': -44, 'torso_ry': 8, 'root_x': 0.05, 'weapon_ry': 42}))], t)
    if anim == 'attack2':  # staff slam into the ground
        return _kf([(0.0, _merge(base, {'armR_up': 154, 'armR_lo': -40, 'torso_ry': -14, 'root_x': -0.06, 'armL_up': 58, 'armL_lo': -46, 'armL_lo2': 0, 'weapon_ry': 22, 'root_z': 0.05})),
                    (0.38, _merge(base, {'armR_up': 174, 'armR_lo': -52, 'torso_ry': -22, 'root_x': -0.08, 'armL_up': 74, 'armL_lo': -54, 'weapon_ry': 10, 'root_z': 0.1, 'cape_ry': -10})),
                    (0.62, _merge(base, {'armR_up': -64, 'armR_lo': -2, 'torso_ry': 30, 'root_x': 0.16, 'armL_up': -44, 'armL_lo': -18, 'weapon_ry': 4, 'root_z': -0.12, 'legL_up': 32, 'legR_up': -28, 'legR_lo': 10, 'cape_ry': -40})),
                    (0.84, _merge(base, {'armR_up': -80, 'armR_lo': -4, 'torso_ry': 22, 'root_x': 0.13, 'armL_up': -22, 'weapon_ry': 8, 'root_z': -0.08, 'cape_ry': -28})),
                    (1.0, _merge(base, {'armR_up': -34, 'armR_lo': -44, 'torso_ry': 8, 'root_x': 0.04, 'weapon_ry': 40}))], t)
    if anim == 'phase2':  # roar / awakening: arms spread, head thrown back, body rises
        return _kf([(0.0, _merge(base, {'torso_ry': 22, 'head_ry': 22, 'root_z': -0.08, 'armR_up': -12, 'armR_lo': -60, 'armL_up': 8, 'armL_lo': -60, 'weapon_ry': 54})),
                    (0.5, _merge(base, {'torso_ry': -16, 'head_ry': -24, 'root_z': 0.14, 'armR_up': -104, 'armR_lo': -30, 'armL_up': 112, 'armL_lo': -22, 'weapon_ry': 30, 'legL_up': 14, 'legR_up': -14, 'cape_ry': -28})),
                    (0.78, _merge(base, {'torso_ry': -12, 'head_ry': -18, 'root_z': 0.1, 'armR_up': -98, 'armR_lo': -34, 'armL_up': 106, 'armL_lo': -28, 'weapon_ry': 36, 'legL_up': 12, 'legR_up': -12, 'cape_ry': -22})),
                    (1.0, _merge(base, {'torso_ry': 4, 'head_ry': -4, 'root_z': 0.02, 'armR_up': -60, 'armR_lo': -44, 'armL_up': 62, 'armL_lo': -40, 'weapon_ry': 40}))], t)
    if anim == 'hurt':
        return _kf([(0.0, _merge(base, {'torso_ry': -8, 'head_ry': -12, 'root_x': -0.06, 'armR_up': 10, 'armL_up': 44, 'armR_lo': -34, 'cape_ry': 6})),
                    (1.0, _merge(base, {'torso_ry': 2, 'root_x': -0.01}))], t)
    if anim == 'death':
        return _kf([(0.0, _merge(base, {'torso_ry': -8, 'head_ry': -12, 'root_x': -0.04, 'armR_up': 14, 'armL_up': 44})),
                    (0.28, {'torso_ry': 18, 'head_ry': 16, 'root_x': -0.02, 'root_z': -0.1, 'pelvis_z': -0.08, 'pelvis_ry': -26, 'legR_up': -36, 'legR_lo': 66, 'legL_up': -30, 'legL_lo': 60, 'armR_up': 40, 'armR_lo': -30, 'armL_up': 46, 'armL_lo': -24, 'weapon_ry': 50, 'cape_ry': -10}),
                    (0.56, {'torso_ry': 10, 'head_ry': 10, 'root_x': -0.06, 'root_z': -0.3, 'pelvis_z': -0.26, 'pelvis_ry': -62, 'legR_up': -20, 'legR_lo': 46, 'legL_up': -12, 'legL_lo': 40, 'armR_up': 64, 'armR_lo': -18, 'armL_up': 70, 'armL_lo': -14, 'weapon_ry': 56, 'cape_ry': -4}),
                    (0.82, {'torso_ry': 6, 'head_ry': 6, 'root_x': -0.08, 'root_z': -0.45, 'pelvis_z': -0.36, 'pelvis_ry': -82, 'legR_up': -10, 'legR_lo': 22, 'legL_up': 4, 'legL_lo': 26, 'armR_up': 82, 'armR_lo': -12, 'armL_up': 88, 'armL_lo': -10, 'weapon_ry': 60, 'cape_ry': 0}),
                    (1.0, {'torso_ry': 3, 'head_ry': 2, 'root_x': -0.08, 'root_z': -0.5, 'pelvis_z': -0.4, 'pelvis_ry': -88, 'legR_up': -6, 'legR_lo': 14, 'legL_up': 8, 'legL_lo': 18, 'armR_up': 90, 'armR_lo': -8, 'armL_up': 94, 'armL_lo': -6, 'weapon_ry': 64, 'cape_ry': 2})], t)
    return base


POSE_FN = {
    'hero': hero_pose, 'husk': husk_pose, 'sentinel': sentinel_pose, 'spitter': spitter_pose,
    'hound': hound_pose, 'warden': warden_pose, 'boss': boss_pose,
}

# Per-character animation list: (name, frames, fps, loop)
ANIMS = {
    'hero': [('idle', 6, 5, True), ('run', 12, 18, True), ('jump', 7, 14, False), ('attack1', 4, 16, False),
             ('attack2', 4, 16, False), ('attack3', 5, 16, False), ('heavy', 5, 14, False), ('roll', 5, 16, False),
             ('hurt', 2, 10, False), ('death', 5, 9, False), ('heal', 4, 10, False)],
    'husk': [('move', 4, 9, True), ('attack', 4, 12, False), ('hurt', 2, 10, False), ('death', 4, 9, False)],
    'sentinel': [('move', 4, 7, True), ('attack', 4, 10, False), ('hurt', 2, 10, False), ('death', 4, 9, False)],
    'spitter': [('move', 4, 9, True), ('attack', 4, 12, False), ('hurt', 2, 10, False), ('death', 4, 9, False)],
    'hound': [('move', 4, 16, True), ('attack', 4, 16, False), ('hurt', 2, 12, False), ('death', 4, 10, False)],
    'warden': [('move', 4, 8, True), ('attack1', 5, 12, False), ('attack2', 4, 12, False), ('hurt', 2, 10, False), ('death', 5, 9, False)],
    'boss': [('move', 4, 7, True), ('attack1', 5, 10, False), ('attack2', 5, 10, False), ('phase2', 4, 8, False),
             ('hurt', 2, 10, False), ('death', 6, 8, False)],
}

# frame setup per character: (frame_px, ortho_scale, cam_z, draw_h_on_screen_px)
FRAMING = {
    # name: (frame_px, ortho_scale(world units), cam_z, cam_x, drawH(screen px), charH(world units), ground_z)
    # cam_z leaves room below the ground line for feet, death poses and shadows (no bottom clipping).
    # frame_px >= 288 (2x density vs the old 192px hero); cam_x recentres wide weapons.
    'hero': (320, 4.8, 1.85, 0.0, 112, 2.45, 0.0),
    'husk': (288, 4.4, 1.60, 0.2, 86, 2.0, 0.0),
    'sentinel': (288, 4.2, 1.50, 0.15, 96, 2.55, 0.0),
    'spitter': (288, 3.2, 1.00, 0.15, 84, 1.95, 0.0),
    'hound': (288, 3.5, 1.12, 0.2, 68, 1.3, -0.28),
    'warden': (384, 5.4, 2.00, 0.35, 140, 3.4, 0.0),
    'boss': (512, 11.0, 5.05, 0.43, 288, 7.2, 0.0),
}
