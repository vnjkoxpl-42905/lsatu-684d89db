"""python render.py <out> <lr|rc|sr> <jobs|all> <scale> <samples>  jobs: b0..b4, r0..r4 (with ribbon), s0..s5 (shelf holding n books)"""
import sys, os, math, json, ctypes, random
ctypes.windll.kernel32.SetPriorityClass(ctypes.windll.kernel32.GetCurrentProcess(), 0x4000)
import bpy
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view
out, key, jobs, scale, samples = sys.argv[1], sys.argv[2], sys.argv[3], float(sys.argv[4]), int(sys.argv[5]); mode = 'day'
jobs = [k + str(i) for k in 'br' for i in range(5)] + ['s' + str(i) for i in range(6)] if jobs == 'all' else jobs.split(',')
out = os.path.abspath(out); HERE = os.path.dirname(os.path.abspath(__file__)); os.makedirs(out, exist_ok=True)
NIGHT = mode == 'night'
def lin(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c)
# title lines, width, height, cloth, motif, raised bands, unfinished
SET = {
 'lr': [(['PT149.S1'], .70, 2.18, '#0d3f80', 'chevron', 0, 1), (['PT148.S3'], .58, 1.98, '#0a2342', 'rules', 1, 0), (['PT147.S1'], .76, 2.30, '#0b2f63', 'diamond', 0, 0), (['PT145.S2'], .60, 2.06, '#2b6a9e', 'rules', 0, 0), (['PT144.S4'], .68, 2.22, '#081a30', 'chevron', 1, 0)],
 'rc': [(['PT140 Section 4'], .66, 2.12, '#0a5a64', 'lines', 0, 0), (['PT139', 'Section 2'], .60, 2.00, '#062e38', 'rules', 1, 0), (['PT138 Section 3'], .74, 2.30, '#136a74', 'arch', 0, 0), (['PT136 Section 1'], .58, 2.05, '#08444f', 'lines', 0, 0), (['PT135', 'Section 4'], .70, 2.20, '#05242c', 'arch', 1, 0)],
 'sr': [(['The Lighthouse', 'Keepers'], .70, 2.14, '#0b4a30', 'waves', 0, 0), (['Why Rivers', 'Change Course'], .70, 2.02, '#07301f', 'rules', 2, 1), (['A Short History', 'of Salt'], .72, 2.30, '#15573a', 'sun', 0, 0), (['Bees and the', 'Shape of Cities'], .68, 2.08, '#0a412a', 'hex', 0, 0), (['The Weight', 'of Glass'], .66, 2.20, '#05261a', 'sun', 1, 0)]}[key]
DEPTH, WALL = 1.45, 1.72

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
def mat(name, color, metallic=0., rough=.5, coat=0., sheen=0., glow=0., tex=None):
    m = bpy.data.materials.new(name); m.use_nodes = True
    t, b = m.node_tree, m.node_tree.nodes['Principled BSDF']; I = b.inputs
    I['Base Color'].default_value = (*color, 1); I['Metallic'].default_value = metallic; I['Roughness'].default_value = rough
    I['Coat Weight'].default_value = coat; I['Coat Roughness'].default_value = .18
    if sheen: I['Sheen Weight'].default_value = sheen; I['Sheen Roughness'].default_value = .4; I['Sheen Tint'].default_value = (*[min(1, c * 3 + .1) for c in color], 1)
    if glow: I['Emission Color'].default_value = (*color, 1); I['Emission Strength'].default_value = glow
    N = t.nodes.new; L = t.links.new
    if tex:
        co = N('ShaderNodeTexCoord'); bump = N('ShaderNodeBump')
        if tex == 'cloth':
            a, c, add = N('ShaderNodeTexWave'), N('ShaderNodeTexWave'), N('ShaderNodeMath'); add.operation = 'MAXIMUM'
            a.bands_direction = 'X'; c.bands_direction = 'Z'
            for w in (a, c): w.inputs['Scale'].default_value = 26; w.inputs['Distortion'].default_value = 1.6; w.inputs['Detail'].default_value = 2; w.inputs['Detail Scale'].default_value = 3; L(co.outputs['Object'], w.inputs['Vector'])
            L(a.outputs['Fac'], add.inputs[0]); L(c.outputs['Fac'], add.inputs[1]); L(add.outputs[0], bump.inputs['Height'])
            bump.inputs['Strength'].default_value = .30; bump.inputs['Distance'].default_value = .006
            mix = N('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.inputs[6].default_value = (*[c * .72 for c in color], 1); mix.inputs[7].default_value = (*[min(1, c * 1.18) for c in color], 1)
            L(add.outputs[0], mix.inputs[0]); L(mix.outputs[2], I['Base Color'])
        elif tex == 'leather':
            v = N('ShaderNodeTexVoronoi'); v.inputs['Scale'].default_value = 34; n = N('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 60
            add = N('ShaderNodeMath'); add.operation = 'ADD'
            L(co.outputs['Object'], v.inputs['Vector']); L(co.outputs['Object'], n.inputs['Vector']); L(v.outputs['Distance'], add.inputs[0]); L(n.outputs[0], add.inputs[1]); L(add.outputs[0], bump.inputs['Height'])
            bump.inputs['Strength'].default_value = .22; bump.inputs['Distance'].default_value = .010
        elif tex == 'pages':
            w = N('ShaderNodeTexWave'); w.bands_direction = 'X'; w.inputs['Scale'].default_value = 24; w.inputs['Distortion'].default_value = .5; L(co.outputs['Object'], w.inputs['Vector']); L(w.outputs['Fac'], bump.inputs['Height'])
            bump.inputs['Strength'].default_value = .5; bump.inputs['Distance'].default_value = .006
        elif tex == 'wood':
            mp = N('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (.35, 5, 6); n = N('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 3.2; n.inputs['Detail'].default_value = 9; n.inputs['Distortion'].default_value = 1.1
            r = N('ShaderNodeValToRGB'); r.color_ramp.elements[0].position = .32; r.color_ramp.elements[0].color = (*[c * .38 for c in color], 1); r.color_ramp.elements[1].position = .70; r.color_ramp.elements[1].color = (*[min(1, c * 1.5) for c in color], 1)
            L(co.outputs['Object'], mp.inputs[0]); L(mp.outputs[0], n.inputs['Vector']); L(n.outputs[0], r.inputs[0]); L(r.outputs[0], I['Base Color']); L(n.outputs[0], bump.inputs['Height'])
            bump.inputs['Strength'].default_value = .12; bump.inputs['Distance'].default_value = .01
        L(bump.outputs['Normal'], I['Normal'])
    return m
gold = mat('gold', (1.0, .66, .25), 1, .27, glow=.10 if NIGHT else .16)
gilt = mat('gilt', (.90, .60, .24), .55, .36, tex='pages')
brass = mat('brass', (.90, .60, .24), 1, .22)
wood = mat('wood', (.20, .082, .034), 0, .38, coat=.35, tex='wood')
ribbon = mat('ribbon', lin('#e2401f'), 0, .38, sheen=.6)
band = mat('band', (.86, .80, .68), 0, .7)

def mesh(name, verts, faces, m, parent=None, smooth=True, bevel=0., solid=0.):
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.validate(); me.update()
    ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob); me.materials.append(m)
    if smooth:
        for p in me.polygons: p.use_smooth = True
    if solid: s = ob.modifiers.new('s', 'SOLIDIFY'); s.thickness = solid; s.offset = 0
    if bevel: b = ob.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = 4; b.limit_method = 'ANGLE'; b.angle_limit = math.radians(35); b.harden_normals = True
    if parent: ob.parent = parent
    return ob
def box(x0, x1, y0, y1, z0, z1, m, parent=None, bevel=0.):
    v = [(x, y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]
    return mesh('box', v, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], m, parent, True, bevel)

def book(x, spec, i):
    lines, w, h, hue, motif, raised, unfinished = spec
    root = bpy.data.objects.new(f'book{i}', None); bpy.context.collection.objects.link(root); root.location = (x, 0, 0)
    cloth = mat(f'cloth{i}', lin(hue), 0, .42 if raised else .74, coat=.25 if raised else 0, sheen=0 if raised else .35, tex='leather' if raised else 'cloth')
    half, t, bulge = w / 2, .045, .085
    sp = half - .035  # the spine is a shallow arc between two hinge grooves
    face = lambda u: .075 - bulge * (1 - min(1, abs(u) / sp) ** 2.3)
    n = 36
    outer = [(-half, DEPTH), (-half, .115), (-half + .012, .092)] + [(-sp + 2 * sp * k / n, face(-sp + 2 * sp * k / n)) for k in range(n + 1)] + [(half - .012, .092), (half, .115), (half, DEPTH)]
    inner = [(half - t, DEPTH), (half - t, .16), (-half + t, .16), (-half + t, DEPTH)]
    ring = outer + inner; c = len(ring); lip = .0
    verts = [(a, b, z) for z in (lip, h) for a, b in ring]
    faces = [(k, (k + 1) % c, c + (k + 1) % c, c + k) for k in range(c)] + [tuple(reversed(range(c))), tuple(range(c, 2 * c))]
    mesh('case', verts, faces, cloth, root, True, .010)
    box(-half + t * .9, half - t * .9, .13, DEPTH - .05, .05, h - .055, gilt, root, .004)
    # headband
    curve = bpy.data.curves.new('hb', 'CURVE'); curve.dimensions = '3D'; curve.bevel_depth = .020; s = curve.splines.new('POLY'); s.points.add(12)
    for k, p in enumerate(s.points): u = (-1 + 2 * k / 12) * (half - t); p.co = (u, .135, h - .045, 1)
    hb = bpy.data.objects.new('hb', curve); curve.materials.append(band); bpy.context.collection.objects.link(hb); hb.parent = root
    skin = lambda u, lift=.004: face(max(-sp, min(sp, u))) - lift
    def strip(pts, thick, m=gold, lift=.004):  # a foil line on the spine, in spine coordinates (u, z)
        dense = []
        for (a, b), (c2, d) in zip(pts, pts[1:]):
            k = max(1, int(math.hypot(c2 - a, d - b) / .02))
            dense += [(a + (c2 - a) * j / k, b + (d - b) * j / k) for j in range(k)]
        dense.append(pts[-1]); vs = []
        for j, (a, b) in enumerate(dense):
            p, q = dense[max(0, j - 1)], dense[min(len(dense) - 1, j + 1)]; dx, dz = q[0] - p[0], q[1] - p[1]; l = math.hypot(dx, dz) or 1; nx, nz = -dz / l * thick / 2, dx / l * thick / 2
            vs += [(a + nx, skin(a + nx, lift), b + nz), (a - nx, skin(a - nx, lift), b - nz)]
        mesh('foil', vs, [(2 * j, 2 * j + 1, 2 * j + 3, 2 * j + 2) for j in range(len(dense) - 1)], m, root, True, 0, .003)
    edge = sp - .015
    for z, th in ((h - .10, .016), (h - .135, .007), (.135, .007), (.10, .016)): strip([(-edge, z), (edge, z)], th)
    if raised == 1:
        for z in (h - .62, .42):
            vs, fs = [], []; m2 = 10
            for j in range(n + 1):
                u = -sp + 2 * sp * j / n
                for k in range(m2 + 1): a = math.pi * k / m2; vs.append((u, face(u) - .030 * math.sin(a) + .004, z - .034 * math.cos(a)))
            for j in range(n):
                for k in range(m2): q = j * (m2 + 1) + k; fs.append((q, q + 1, q + m2 + 2, q + m2 + 1))
            mesh('raised', vs, fs, cloth, root)
            for o in (-.062, .062): strip([(-edge, z + o), (edge, z + o)], .007)
    # stamped ornament
    r = min(.17, half - .12)
    if unfinished and raised and r > sp - .18: motif = ''
    cz = h - (.62 if unfinished and not raised else .345)
    circ = lambda cx, cy, rad, a0=0, a1=360, k=48: [(cx + rad * math.sin(math.radians(a0 + (a1 - a0) * j / k)), cy + rad * math.cos(math.radians(a0 + (a1 - a0) * j / k))) for j in range(k + 1)]
    if motif == 'chevron':
        for j in range(4): z = cz + .130 - j * .060; strip([(-r, z), (0, z - .075), (r, z)], .013)
    elif motif == 'diamond':
        for q in (1, .66, .32): strip([(0, cz + r * q), (r * q, cz), (0, cz - r * q), (-r * q, cz), (0, cz + r * q)], .012)
    elif motif == 'rules': strip(circ(0, cz, .075), .012); strip(circ(0, cz, .030), .030)
    elif motif == 'lines':
        for j, q in enumerate((1, .72, 1, .5)): z = cz + .10 - j * .062; strip([(-r, z), (-r + 2 * r * q, z)], .014)
    elif motif == 'arch':
        for q in (1, .70, .40): strip([(-r * q, cz - .12)] + circ(0, cz, r * q, -90, 90, 30) + [(r * q, cz - .12)], .012)
    elif motif == 'waves':
        for j in range(4): z = cz + .09 - j * .06; strip([(-r + 2 * r * k / 40, z + .020 * math.sin(k / 40 * math.pi * 3)) for k in range(41)], .012)
    elif motif == 'sun':
        strip(circ(0, cz, .062), .012)
        for a in range(0, 360, 30): s2, c2 = math.sin(math.radians(a)), math.cos(math.radians(a)); strip([(s2 * .092, cz + c2 * .092), (s2 * .145, cz + c2 * .145)], .011)
    elif motif == 'hex':
        for ox, oz in ((0, .075), (-.065, -.038), (.065, -.038)): strip([(ox + .066 * math.sin(math.radians(60 * j)), cz + oz + .066 * math.cos(math.radians(60 * j))) for j in range(7)], .011)
    # title, reading down the spine
    top, bottom = h - (.76 if raised else .88 if unfinished else .60), (.52 if raised == 1 else .20)
    root['title'] = (sp, top, bottom)
    if unfinished:
        u0, wd = sp - .165, .105; pts = [(DEPTH * .5, h - .050), (.30, h - .046), (.12, h + .004), (.05, h + .016), (skin(u0, .020), h - .01), (skin(u0, .016), h - .10), (skin(u0, .022), h - .30), (skin(u0, .016), h - .50)]
        path = []
        for a, b in zip(pts, pts[1:]): path += [(a[0] + (b[0] - a[0]) * q / 6, a[1] + (b[1] - a[1]) * q / 6) for q in range(6)]
        path.append(pts[-1]); vs = []
        for q, (y, z) in enumerate(path):
            for e in (0, .5, 1): vs.append((u0 + wd * e, y - .004 * math.sin(e * math.pi), z + (.05 if q == len(path) - 1 and e == .5 else 0)))
        fs = [(3 * q + e, 3 * q + e + 1, 3 * q + e + 4, 3 * q + e + 3) for q in range(len(path) - 1) for e in (0, 1)]
        mesh('ribbon', vs, fs, ribbon, root, True, 0, .006)
    return root

gap = .022; total = sum(b[1] for b in SET) + gap * 4; x = -total / 2; roots = []; ribboned = []
for i, b in enumerate(SET):
    plain = (*b[:6], 0); marked = (*b[:6], 1)
    roots.append(book(x + b[1] / 2, plain, i)); ribboned.append(book(x + b[1] / 2, marked, i)); x += b[1] + gap
SH = 1.87
box(-SH, SH, -.62, WALL - .005, -.17, -.002, wood, None, .022)
box(-SH + .02, SH - .02, -.628, -.60, -.098, -.074, brass, None, .003)
wallm = mat('wall', lin('#1b2634') if NIGHT else (.9, .9, .9), 0, .9)
wall = mesh('wall', [(-9, WALL, -7), (9, WALL, -7), (9, WALL, 9), (-9, WALL, 9)], [(0, 1, 2, 3)], wallm)
wall.is_shadow_catcher = not NIGHT

def area(at, look, size, power, color, name='l'):
    l = bpy.data.lights.new(name, 'AREA'); l.shape = 'RECTANGLE'; l.size, l.size_y = size; l.energy = power; l.color = color
    ob = bpy.data.objects.new(name, l); bpy.context.collection.objects.link(ob); ob.location = at; ob.rotation_euler = (Vector(look) - Vector(at)).to_track_quat('-Z', 'Y').to_euler(); return ob
world = scene.world = bpy.data.worlds.new('w'); world.use_nodes = True; bg = world.node_tree.nodes['Background']
if NIGHT:
    bg.inputs[0].default_value = (.20, .30, .46, 1); bg.inputs[1].default_value = .10
    area((-.5, -2.6, 5.4), (0, .1, .9), (1.5, 1.1), 520, (1, .88, .70)); area((3.6, -4.2, 2.2), (0, 0, 1), (.8, 3), 60, (1, .88, .70)); area((-4.2, -3.2, 2.0), (0, 0, 1), (.7, 3.2), 46, (.62, .80, 1))
    area((0, 1.05, 2.0), (0, 1.72, 2.45), (3.2, .15), 105, (1, .70, .38), 'halo').visible_camera = False
    area((0, 1.2, -.4), (0, 1.72, -.7), (3.2, .1), 36, (1, .70, .38), 'under').visible_camera = False
else:
    bg.inputs[0].default_value = (.90, .955, 1, 1); bg.inputs[1].default_value = .34
    area((-4.2, -4.6, 5.2), (0, .3, .9), (2.0, 2.0), 520, (1, .975, .94)); area((3.4, -5.2, 2.4), (0, 0, 1.1), (.6, 3.6), 70, (.93, .97, 1)); area((-1.6, -7, 1.6), (0, 0, 1.1), (.5, 3.4), 40, (1, 1, 1))
W, H, Z = 4.6, 3.6, 1.03; CY, CZ = -10., 4.0
cam = bpy.data.cameras.new('c'); cam.lens = 36 * -CY / W; cam.shift_y = (Z - CZ) / W; co = scene.camera = bpy.data.objects.new('c', cam); bpy.context.collection.objects.link(co); co.location = (0, CY, CZ); co.rotation_euler = (math.radians(90), 0, 0)
r = scene.render; r.engine = 'CYCLES'; r.resolution_x, r.resolution_y = int(W * 300 * scale), int(H * 300 * scale); r.film_transparent = True; r.image_settings.file_format = 'PNG'; r.image_settings.color_mode = 'RGBA'
c = scene.cycles; c.device = 'CPU'; c.samples = samples; c.use_adaptive_sampling = True; c.adaptive_threshold = .02; c.use_denoising = True; c.max_bounces = 6; c.sample_clamp_indirect = 5; c.seed = 3; c.caustics_reflective = False
r.use_persistent_data = True
try: scene.view_settings.view_transform = 'Khronos PBR Neutral'
except TypeError: scene.view_settings.view_transform = 'AgX'
scene.view_settings.exposure = .1 if NIGHT else .15
kids = lambda r: list(r.children)
def show(r, camera, there=True):
    for o in kids(r): o.hide_render = not there; o.visible_camera = camera
def at(px, py, pz): p = world_to_camera_view(scene, co, Vector((px, py, pz))); return 100 * p.x, 100 * (1 - p.y)
info = []
bpy.context.view_layer.update()
for i, b in enumerate(SET):
    cx, w2, h = roots[i].location.x, b[1] / 2, b[2]
    ps = [at(cx + sx * w2, y, z) for sx in (-1, 1) for y, z in ((-.01, 0), (-.01, h), (DEPTH, h), (DEPTH, 0))]
    e = {'box': [min(p[0] for p in ps), min(p[1] for p in ps), max(p[0] for p in ps), max(p[1] for p in ps)]}
    for n, r2 in (('title', roots[i]), ('marked', ribboned[i])):
        sp, t, bt = r2['title']; l, u = at(cx - sp, -.01, t); q, d = at(cx + sp, -.01, bt); e[n] = [l, u, q, d]
    l, u = at(cx - w2, 0, h); q, d = at(cx + w2, 0, 0); e['front'] = [l, u, q, d]
    info.append(e)
vp = at(0, 1e6, CZ)
json.dump({'books': info, 'vanish': vp, 'near': 10 / (10 - .56)}, open(os.path.join(out, f'{key}.json'), 'w'))
if os.environ.get('INFO'): sys.exit()
shelf = [o for o in bpy.data.objects if o.name.startswith('box') and o.parent is None]
for job in jobs:
    kind, n = job[0], int(job[1])
    for i in range(5):
        show(ribboned[i], True, kind == 'r' and i == n)
        # A book is lit with the ones to its left standing beside it; the shelf is lit with all of its books.
        show(roots[i], kind == 'b' and i == n, (i < n) or (kind == 'b' and i == n))
    for o in shelf + [wall]: o.visible_camera = kind == 's'
    if kind == 's': r.use_border = False
    else:
        a = info[n]['box']; r.use_border = True; r.use_crop_to_border = True
        r.border_min_x, r.border_max_x, r.border_min_y, r.border_max_y = max(0, a[0] / 100 - .012), min(1, a[2] / 100 + .012), max(0, 1 - a[3] / 100 - .02), min(1, 1 - a[1] / 100 + .03)
        json.dump([r.border_min_x, r.border_max_x, r.border_min_y, r.border_max_y], open(os.path.join(out, f'{key}-{job}.json'), 'w'))
    r.filepath = os.path.join(out, f'{key}-{job}.png'); bpy.ops.render.render(write_still=True); print('done', r.filepath, flush=True)
