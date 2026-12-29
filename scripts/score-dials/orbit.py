"""The Smart score orbits: a hair-thin glass tube that fills with light as far as the score, and one small moon.

  python scripts/score-dials/orbit.py <out folder> [size=640] [samples=256]

Needs the bpy package for the current Blender, and pillow (uv pip install bpy pillow, Python 3.13).
Writes <side>-off, <side>-lit and <side>-moon as PNG for lr and rc. The two are one design. Only the light changes
sides, because the low sun of the planet scene stands to the right of LR and to the left of RC.
RADIUS / FRAME and MOON_FRAME / FRAME are repeated in src/components/student693/scoreDial.ts, which moves the parts.
"""
import math, os, sys
import bpy
from mathutils import Vector

out = os.path.abspath(sys.argv[1])
size = int(sys.argv[2]) if len(sys.argv) > 2 else 640
samples = int(sys.argv[3]) if len(sys.argv) > 3 else 256
RADIUS, FRAME = 1.0, 1.136      # FRAME is half the width of the picture
TUBE, CORE, MOON, MOON_FRAME = .029, .012, .114, .140


def material(name, color, metallic=0., rough=.2, glow=0., glass=False, coat=0.):
    m = bpy.data.materials.new(name); m.use_nodes = True
    bsdf = m.node_tree.nodes['Principled BSDF']
    for key, value in {'Base Color': (*color, 1), 'Metallic': metallic, 'Roughness': rough, 'IOR': 1.45, 'Coat Weight': coat,
                       'Transmission Weight': float(glass), 'Emission Color': (*color, 1), 'Emission Strength': glow}.items():
        bsdf.inputs[key].default_value = value
    return m


def torus(radius, thick, mat):
    bpy.ops.mesh.primitive_torus_add(major_radius=radius, minor_radius=thick, major_segments=360, minor_segments=32)
    ob = bpy.context.object; ob.data.materials.append(mat)
    for face in ob.data.polygons: face.use_smooth = True


def lamp(at, power, spread, color):
    light = bpy.data.lights.new('lamp', 'AREA'); light.shape = 'DISK'; light.size = spread; light.energy = power; light.color = color
    ob = bpy.data.objects.new('lamp', light); bpy.context.collection.objects.link(ob); ob.location = at
    ob.rotation_euler = (-Vector(at)).to_track_quat('-Z', 'Y').to_euler()


def render(name, part, side):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    world = scene.world = bpy.data.worlds.new('night'); world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (.16, .19, .26, 1)
    world.node_tree.nodes['Background'].inputs[1].default_value = .22
    if part == 'moon':
        bpy.ops.mesh.primitive_uv_sphere_add(segments=128, ring_count=64, radius=MOON)
        ob = bpy.context.object; ob.data.materials.append(material('pearl', (.94, .86, .74), 0, .26, coat=.7))
        for face in ob.data.polygons: face.use_smooth = True
        lamp((side * 2.6, -1.6, 1.5), 165, .9, (1, .80, .58)); lamp((-side * 1.0, 2.6, 2.2), 9, 1.2, (.66, .77, 1))
    else:
        if part == 'lit': torus(RADIUS, TUBE * .86, material('light', (1, .72, .42), 0, .24, glow=.58, coat=.5))
        else:
            torus(RADIUS, TUBE, material('glass', (.97, .985, 1), 0, .03, glass=True))
            torus(RADIUS, CORE, material('thread', (.30, .32, .36), .6, .4))
        power = .16 if part == 'lit' else 1
        lamp((side * 3.2, -1.2, 2.6), 420 * power, 1.0, (1, .86, .68)); lamp((-side * 1.6, 3.4, 2.4), 260 * power, .8, (.80, .88, 1))
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); bpy.context.collection.objects.link(cam); scene.camera = cam
    cam.data.type = 'ORTHO'; cam.data.ortho_scale = 2 * (MOON_FRAME if part == 'moon' else FRAME); cam.location = (0, 0, 6)
    scene.render.engine = 'CYCLES'; scene.cycles.samples = samples; scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 10; scene.cycles.transmission_bounces = 8
    scene.render.film_transparent = True; scene.cycles.film_transparent_glass = True
    n = 128 if part == 'moon' else size
    scene.render.resolution_x = scene.render.resolution_y = n; scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = 'Standard'
    scene.render.image_settings.file_format = 'PNG'; scene.render.image_settings.color_mode = 'RGBA'
    scene.render.filepath = os.path.join(out, name + '-' + part + '.png')
    bpy.ops.render.render(write_still=True)


os.makedirs(out, exist_ok=True)
for name, side in (('lr', 1), ('rc', -1)):
    for part in ('off', 'lit', 'moon'): render(name, part, side)
