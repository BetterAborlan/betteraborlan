"""Builds the low-poly 3D hero landscape and exports it for HeroScene.tsx.

Run: blender --background --factory-startup --python scripts/hero-scene.py

Coordinates follow the flat SVG it replaces: x spans -720..720, y is the height
above the hero's bottom edge (0..160), depth is positive toward the viewer.
Output is one 8-byte record per vertex: int16 x, y, depth (all * 4), then
uint8 material and uint8 shade (128 = unshaded).
"""

import random
import struct
from pathlib import Path

import bpy
from mathutils import Euler, Vector

OUT = Path(__file__).resolve().parents[1] / "public/assets/models/hero-scene.bin"

# Material ids, matched by the palette in HeroScene.tsx.
FAR_RIDGE, NEAR_RIDGE, PADDY_DARK, PADDY_LIGHT, RIVER, SUN = range(6)

# Toward the sun: right of the viewer, above, slightly in front.
LIGHT = Vector((0.55, -0.45, 0.7)).normalized()

rng = random.Random(7)


def pos(x, y, depth):
    """Scene coordinates to Blender's Z-up space."""
    return (x, -depth, y)


def add_object(name, verts, faces, material):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([pos(*v) for v in verts], [], faces)
    obj = bpy.data.objects.new(name, mesh)
    obj["material"] = material
    bpy.context.collection.objects.link(obj)


def strip(rows):
    """Triangulates equal-length rows of points, ordered top to bottom."""
    verts = [p for row in rows for p in row]
    n = len(rows[0])
    faces = []
    for r in range(len(rows) - 1):
        for i in range(n - 1):
            a, b = r * n + i, r * n + i + 1
            c, d = a + n, b + n
            if (r + i) % 2:
                faces += [(a, c, d), (a, d, b)]
            else:
                faces += [(a, c, b), (b, c, d)]
    return verts, faces


def ridge(name, outline, depth, material):
    """A faceted mountain range whose crest traces an SVG polyline."""
    # Extend past both edges so parallax never exposes the ends.
    points = [(-80, outline[0][1] + 14), *outline, (1520, outline[-1][1] + 10)]
    crest = []
    for (x0, y0), (x1, y1) in zip(points, points[1:]):
        crest.append((x0, y0))
        crest.append(((x0 + x1) / 2, (y0 + y1) / 2 + rng.uniform(-4, 4)))
    crest.append(points[-1])

    top, shoulder, foot = [], [], []
    for x, svg_y in crest:
        x, h = x - 720, 160 - svg_y
        top.append((x, h, depth))
        shoulder.append(
            (x + rng.uniform(-28, 28), h * rng.uniform(0.4, 0.6), depth + rng.uniform(20, 55))
        )
        foot.append((x + rng.uniform(-20, 20), -40, depth + 70))
    add_object(name, *strip([top, shoulder, foot]), material)


def field(name, crest_y, depth, material, segments=36):
    """A gently rolling rice field with a flat crest and a sloped face."""
    top, mid, foot = [], [], []
    for i in range(segments + 1):
        x = -800 + 1600 * i / segments
        h = crest_y(x) + rng.uniform(-1.5, 1.5)
        top.append((x, h, depth))
        mid.append((x, h * 0.55, depth + 18 + rng.uniform(-9, 9)))
        foot.append((x, -40, depth + 34))
    add_object(name, *strip([top, mid, foot]), material)


def river(name, depth, segments=48):
    top, bottom = [], []
    for i in range(segments + 1):
        x = -800 + 1600 * i / segments
        y = 14 + 4 * (1 if (i // 6) % 2 else -1) * (1 - abs((i % 6) / 3 - 1))
        top.append((x, y + 2.5, depth))
        bottom.append((x, y - 2.5, depth + 4))
    add_object(name, *strip([top, bottom]), RIVER)


def sun(name, cx, cy, radius, depth, sides=20):
    verts = [(cx, cy, depth)]
    for i in range(sides):
        d = Vector((1, 0, 0))
        d.rotate(Euler((0, 0, 6.283185 * i / sides)))
        verts.append((cx + d.x * radius, cy + d.y * radius, depth))
    faces = [(0, 1 + i, 1 + (i + 1) % sides) for i in range(sides)]
    add_object(name, verts, faces, SUN)


def export():
    data = bytearray()
    for obj in bpy.context.collection.objects:
        material = obj["material"]
        mesh = obj.data
        for poly in mesh.polygons:
            normal = poly.normal.copy()
            # Winding varies per strip; every face here is meant to face front.
            if normal.y > 0:
                normal.negate()
            shade = 1.0
            if material != SUN:
                shade = 0.72 + 0.42 * max(0.0, normal.dot(LIGHT))
                shade += rng.uniform(-0.035, 0.035)
            for index in poly.vertices:
                x, neg_depth, y = mesh.vertices[index].co
                data += struct.pack(
                    "<3h2B",
                    round(x * 4),
                    round(y * 4),
                    round(-neg_depth * 4),
                    material,
                    min(255, round(shade * 128)),
                )
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_bytes(data)
    print(f"Wrote {OUT} ({len(data)} bytes, {len(data) // 24} triangles)")


bpy.ops.wm.read_factory_settings(use_empty=True)

sun("sun", 450, 108, 44, -420)
ridge(
    "far_ridge",
    [(0, 96), (140, 58), (250, 84), (420, 30), (560, 78), (700, 46), (860, 88),
     (1010, 22), (1150, 70), (1290, 44), (1440, 80)],
    -240,
    FAR_RIDGE,
)
ridge(
    "near_ridge",
    [(0, 118), (180, 76), (330, 108), (520, 62), (690, 104), (880, 70), (1060, 110),
     (1240, 74), (1440, 104)],
    -120,
    NEAR_RIDGE,
)
field("paddy_back", lambda x: 36 + 7 * ((x / 720) ** 2 - 0.5), -20, PADDY_DARK)
field("paddy_mid", lambda x: 27 - 6 * ((x / 720) ** 2 - 0.5), 30, PADDY_LIGHT)
river("river", 75)
field("paddy_front", lambda x: 9 + 2 * ((x / 720) ** 2), 90, PADDY_DARK)
export()
