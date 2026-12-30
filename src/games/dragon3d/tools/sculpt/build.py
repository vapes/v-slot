"""Sculpts parts of the dragon in Blender → art/sculpt/<part>.json + <part>-{color,glow,normal,rough}.webp.

  uv venv -p 3.13 /tmp/blender && uv pip install -p /tmp/blender/bin/python bpy==5.2.6 pillow scikit-image scipy
  /tmp/blender/bin/python src/games/dragon3d/tools/sculpt/build.py src/games/dragon3d/art/sculpt <head | jaw | paw | arm | strut>

clay.py = distance fields, shape.py + paint.py = skull and jaw, paw.py = front paw, wing.py = wing bones,
horns.py = keratin of the horns. Head and jaw: sculpt and paint by Igor Bondarenko (fork zestranec/v-slot).
Of head and jaw only one half is built. model/head.mjs, paws.mjs and wings.mjs put the
parts on the skeleton: run `npm run dragon3d:model` afterwards.
"""
import json
import os
import sys

import bpy  # first: it brings bmesh
import bmesh
import numpy as np
from PIL import Image
from skimage.measure import marching_cubes

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import horns  # noqa: E402
import paw  # noqa: E402
import shape  # noqa: E402
import wing  # noqa: E402
from paint import paint  # noqa: E402

OUT = sys.argv[1]
VOXEL = float(os.environ.get('VOXEL', 0.032 if sys.argv[2] in ('head', 'jaw') else 0.04))
SIZE = {'head': 1024, 'jaw': 512, 'paw': 512, 'arm': 512, 'strut': 208}[sys.argv[2]]  # px of the maps
FACES = {'head': 12800, 'jaw': 5900, 'paw': 3000, 'arm': 2800, 'strut': 260}

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.render.bake.margin = 8
scene.render.bake.use_selected_to_active = True
scene.render.bake.cage_extrusion = 0.09
scene.render.bake.max_ray_distance = 0.22


def make(name, points, faces):
    m = bpy.data.meshes.new(name)
    m.from_pydata(points, [], faces)
    m.shade_smooth()
    o = bpy.data.objects.new(name, m)
    scene.collection.objects.link(o)
    return o


def attribute(o, name, values):
    a = o.data.attributes.new(name, 'FLOAT_COLOR', 'POINT')
    a.data.foreach_set('color', np.c_[values, np.ones(len(values))].astype(np.float32).ravel())


def normals(o):
    n = np.empty(len(o.data.vertices) * 3, np.float32)
    o.data.vertices.foreach_get('normal', n)
    return n.reshape(-1, 3)


def select(active, *others):
    bpy.ops.object.select_all(action='DESELECT')
    for o in (active, *others):
        o.select_set(True)
    bpy.context.view_layer.objects.active = active


def light_mesh(name, points, faces):
    """Few triangles, cut at the middle, unwrapped."""
    o = make(name + '-low', points, faces)
    select(o)
    m = o.modifiers.new('few', 'DECIMATE')
    m.ratio = FACES[name] / len(faces)
    bpy.ops.object.modifier_apply(modifier='few')
    bm = bmesh.new()
    bm.from_mesh(o.data)
    if name in shape.FRAMES:
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, 0), plane_no=(1, 0, 0), clear_inner=True, dist=1e-3)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.to_mesh(o.data)
    bm.free()
    o.data.shade_smooth()
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.004)
    bpy.ops.object.mode_set(mode='OBJECT')
    return o


def bake(low, high, source):
    """`source` = attribute of the dense mesh, or None for the normal map."""
    material, target = bpy.data.materials.new('low'), bpy.data.images.new('bake', SIZE, SIZE, float_buffer=True, is_data=True)
    material.use_nodes = True
    node = material.node_tree.nodes.new('ShaderNodeTexImage')
    node.image = target
    material.node_tree.nodes.active = node
    low.data.materials.clear()
    low.data.materials.append(material)
    paint_mat = bpy.data.materials.new('high')
    paint_mat.use_nodes = True
    nodes, links = paint_mat.node_tree.nodes, paint_mat.node_tree.links
    if source:
        nodes.clear()
        out, glow = nodes.new('ShaderNodeOutputMaterial'), nodes.new('ShaderNodeEmission')
        links.new(glow.outputs[0], out.inputs[0])
        if source == 'ao':
            ao = nodes.new('ShaderNodeAmbientOcclusion')
            ao.inputs['Distance'].default_value = 1.4
            links.new(ao.outputs['AO'], glow.inputs[0])
        else:
            a = nodes.new('ShaderNodeAttribute')
            a.attribute_name = source
            links.new(a.outputs['Color'], glow.inputs[0])
    high.data.materials.clear()
    high.data.materials.append(paint_mat)
    select(low, high)
    scene.cycles.samples = 24 if source == 'ao' else 4
    bpy.ops.object.bake(type='EMIT' if source else 'NORMAL')
    px = np.empty(SIZE * SIZE * 4, np.float32)
    target.pixels.foreach_get(px)
    return px.reshape(SIZE, SIZE, 4)[::-1, :, :3].copy()


def build(name, sculpt, paint):
    maps = {}
    clay = sculpt(VOXEL)
    points, faces, _, _ = marching_cubes(clay.d, 0)
    points, faces = points * clay.voxel + clay.low, faces[:, ::-1]
    low = light_mesh(name, points, faces)
    color, glow, rough, push = paint(points)
    base = make(name, points, faces)
    displaced = points + normals(base) * push[:, None]
    bpy.data.objects.remove(base, do_unlink=True)  # it would shade every valley of the dense one
    high = make(name + '-high', displaced, faces)
    for key, values in (('paint', color), ('shine', glow), ('matt', np.repeat(rough[:, None], 3, 1))):
        attribute(high, key, values)
    print(name, len(faces), '→', len(low.data.polygons))
    pigment = bake(low, high, 'paint')
    bone = np.clip((pigment[:, :, 1:2] - 0.44) * 2.8, 0, 1)  # pale teeth stay light in the dark of the mouth
    maps['color'] = pigment * (1 - (0.51 - 0.29 * bone) * (1 - bake(low, high, 'ao')))
    maps['glow'] = bake(low, high, 'shine')
    maps['rough'] = bake(low, high, 'matt')
    maps['normal'] = bake(low, high, None)
    m = low.data
    uv = m.uv_layers.active.data
    if name == 'paw':
        names, finger, share = paw.bones(np.array([v.co for v in m.vertices]))
        extra = {'fingers': names, 'finger': finger.tolist(), 'share': share.round(3).ravel().tolist()}
    else:
        extra = {'frame': shape.FRAMES[name]} if name in shape.FRAMES else {}
    return maps, {
        **extra,
        'p': [round(float(c), 4) for v in m.vertices for c in v.co],
        'n': [round(float(c), 4) for v in m.vertices for c in v.normal],
        't': [i for f in m.polygons for i in f.vertices],
        'uv': [round(float(c), 5) for f in m.polygons for i in f.loop_indices for c in (uv[i].uv[0], 1 - uv[i].uv[1])],  # per corner
    }

name = sys.argv[2]
if name in shape.FRAMES:
    maps, part = build(name, {'head': shape.head, 'jaw': shape.jaw}[name], lambda p: paint(name, p))
else:
    maps, part = build(name, *{'paw': (paw.sculpt, paw.paint), 'arm': (wing.arm, wing.paint_arm), 'strut': (wing.strut, wing.paint_strut)}[name])
if name == 'head':
    horns.sheath(part, maps['color'], maps['rough'][..., 0])
for key, picture in maps.items():
    picture = (np.clip(picture, 0, 1) * 255).astype(np.uint8)
    Image.fromarray(picture if key != 'rough' else picture[..., 0]).save(f'{OUT}/{name}-{key}.webp', quality=92, method=6)
with open(f'{OUT}/{name}.json', 'w') as f:
    json.dump(part, f, separators=(',', ':'))
