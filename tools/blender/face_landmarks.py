"""
Find where SAKI's painted eyes and mouth are, in the model's own coordinates.

The face overlay in the browser (frontend/src/components/faceOverlay.ts)
draws blinking eyelids and an opening mouth on top of the painted face.
It needs to know exactly where the eyes and mouth are. This script finds
them by scanning the front of the face with a grid of rays, reading the
texture colour where each ray hits, and looking for:
    blue pixels         -> irises
    dark pixels nearby  -> eye outline / lashes
    darker skin pixels  -> the mouth line

Run headless from the project root:

    "C:\\Program Files\\Blender Foundation\\Blender 5.2\\blender.exe" --background --factory-startup ^
        --python tools\\blender\\face_landmarks.py -- ^
        --input frontend\\public\\models\\saki.glb --image face_scan.png

It prints the landmarks in glTF / three.js coordinates (Y up, face toward +Z),
which is what the browser uses, and saves a straight-on picture of the face.
"""

import argparse
import json
import sys

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import barycentric_transform

# Area to scan (Blender coordinates: X right, Z up, face looks toward -Y)
X_RANGE = (-0.075, 0.075)
Z_RANGE = (0.305, 0.455)
STEP = 0.0005          # 0.5 mm -> 300 x 300 samples


def largest_connected(mask):
    """
    Keep only the biggest group of touching pixels. The painted smile is one
    continuous line; shadows at the jaw are separate patches and get dropped.
    """
    seen = np.zeros_like(mask)
    best = []
    for start in zip(*np.nonzero(mask)):
        if seen[start]:
            continue
        group, stack = [], [start]
        seen[start] = True
        while stack:
            r, c = stack.pop()
            group.append((r, c))
            for dr in (-1, 0, 1):
                for dc in (-1, 0, 1):
                    n = (r + dr, c + dc)
                    if (0 <= n[0] < mask.shape[0] and 0 <= n[1] < mask.shape[1]
                            and mask[n] and not seen[n]):
                        seen[n] = True
                        stack.append(n)
        if len(group) > len(best):
            best = group
    out = np.zeros_like(mask)
    for rc in best:
        out[rc] = True
    return out


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--input", required=True)
    p.add_argument("--image")
    args = p.parse_args(argv)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=args.input)
    ob = [o for o in bpy.data.objects if o.type == "MESH"][0]
    me = ob.data
    bvh = BVHTree.FromObject(ob, bpy.context.evaluated_depsgraph_get())

    # texture as a numpy array
    img = next(n.image for n in me.materials[0].node_tree.nodes if n.type == "TEX_IMAGE" and n.image)
    w, h = img.size
    px = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(h, w, 4)
    uv_layer = me.uv_layers.active.data

    xs = np.arange(X_RANGE[0], X_RANGE[1], STEP)
    zs = np.arange(Z_RANGE[1], Z_RANGE[0], -STEP)        # top row first (image order)
    rgb = np.ones((len(zs), len(xs), 3), dtype=np.float32)
    depth = np.full((len(zs), len(xs)), np.nan, dtype=np.float32)

    for r, z in enumerate(zs):
        for c, x in enumerate(xs):
            loc, _normal, face, _dist = bvh.ray_cast(Vector((x, -1.0, z)), Vector((0, 1, 0)))
            if loc is None:
                continue
            poly = me.polygons[face]
            vs = [me.vertices[i].co for i in poly.vertices[:3]]
            uvs = [uv_layer[li].uv for li in poly.loop_indices[:3]]
            uv = barycentric_transform(loc, *vs, *(Vector((u.x, u.y, 0)) for u in uvs))
            tx = int(np.clip((uv.x % 1.0) * (w - 1), 0, w - 1))
            ty = int(np.clip((uv.y % 1.0) * (h - 1), 0, h - 1))
            rgb[r, c] = px[ty, tx, :3]
            depth[r, c] = loc.y

    lum = rgb @ np.array([0.2126, 0.7152, 0.0722])
    X, Z = np.meshgrid(xs, zs)

    # Irises: clearly blue
    blue = (rgb[..., 2] > 0.35) & (rgb[..., 2] > rgb[..., 0] + 0.12)
    eyes = {}
    for side, sel in (("left", X < 0), ("right", X > 0)):     # left/right as seen by the viewer
        m = blue & sel
        if not m.any():
            sys.exit(f"No iris found on the {side} side")
        cx, cz = X[m].mean(), Z[m].mean()
        # Eye outline: dark pixels within 2.5 cm of the iris centre
        near = (np.abs(X - cx) < 0.025) & (np.abs(Z - cz) < 0.02) & (lum < 0.2)
        outline = near | m
        eyes[side] = {
            "iris_center": [float(cx), float(cz)],
            "x": [float(X[outline].min()), float(X[outline].max())],
            "z": [float(Z[outline].min()), float(Z[outline].max())],
            "depth": float(np.nanmedian(depth[m])),
        }

    # Skin colour for the eyelids: between the eyes at eye height (bridge of
    # the nose). The first version sampled the cheeks, which have painted
    # pink blush, and the eyelids came out as visible peach ovals.
    left, right = eyes["left"], eyes["right"]
    mid_x = (left["x"][1] + right["x"][0]) / 2
    eye_z = (left["iris_center"][1] + right["iris_center"][1]) / 2
    bridge = (np.abs(X - mid_x) < 0.004) & (np.abs(Z - eye_z) < 0.005) & (lum > 0.5)
    skin = np.median(rgb[bridge], axis=0)
    skin_lum = float(skin @ np.array([0.2126, 0.7152, 0.0722]))

    # Mouth: noticeably darker than skin, centred, below the eyes, and ON the
    # face surface. (The first version also matched the shadowed neck under
    # the chin, which lies ~5 cm further back.)
    # Measured from the eyes' depth (the face surface); the hair fringe sticks
    # out further, so "front-most point" would be the wrong reference.
    eye_depth = np.mean([e["depth"] for e in eyes.values()])
    on_face = depth < eye_depth + 0.025
    # Only the band 3-5 cm below the eyes, centred between them: lower down,
    # the jaw/hair shadow is also dark (it once bent the fitted "smile" into a frown).
    mouth_zone = ((np.abs(X - mid_x) < 0.025) & (Z > eye_z - 0.05) & (Z < eye_z - 0.03) & on_face)
    # Skin here is ~0.94 bright, the painted smile < 0.86; softly shaded skin
    # sits in between and must not count (it made the "smile" 5 cm wide).
    mouth = largest_connected(mouth_zone & (lum < skin_lum - 0.09))
    if not mouth.any():
        sys.exit("No mouth line found")

    def to_three(x, z_blender, y_blender):
        """Blender (X, Y, Z) -> glTF/three.js (X, Y=Z, Z=-Y)."""
        return [round(x, 4), round(z_blender, 4), round(-y_blender, 4)]

    result = {"eyes": {}, "skin": [round(float(c), 3) for c in skin]}
    for side, e in eyes.items():
        cx = (e["x"][0] + e["x"][1]) / 2
        cz = (e["z"][0] + e["z"][1]) / 2
        result["eyes"][side] = {
            "center": to_three(cx, cz, e["depth"]),
            "radius": [round((e["x"][1] - e["x"][0]) / 2, 4), round((e["z"][1] - e["z"][0]) / 2, 4)],
        }
    mx, mz = X[mouth], Z[mouth]
    x0 = float(mx.mean())

    # The painted smile's exact curve: for every column, the middle of the
    # dark pixels; then fit  z = a + b*(x - x0) + c*(x - x0)^2.
    # The browser redraws the smile along this curve, so the drawn mouth
    # matches the painted one when closed.
    cols_x, cols_z, thickness = [], [], []
    for c in np.unique(np.nonzero(mouth)[1]):
        rows = np.nonzero(mouth[:, c])[0]
        cols_x.append(xs[c])
        cols_z.append(zs[rows].mean())
        thickness.append(len(rows) * STEP)
    cx = np.array(cols_x) - x0
    c2, c1, c0 = np.polyfit(cx, np.array(cols_z), 2)

    # Skin just above and below the smile (not on it), to paint it away.
    near_line = (np.abs(X - x0) < (mx.max() - mx.min()) / 2) & on_face
    line_z = c0 + c1 * (X - x0) + c2 * (X - x0) ** 2
    band = near_line & (np.abs(Z - line_z) > 0.002) & (np.abs(Z - line_z) < 0.004)

    result["mouth"] = {
        "center": to_three(x0, float(c0), float(np.nanmedian(depth[mouth]))),
        "half_width": round(float((mx.max() - mx.min()) / 2), 4),
        "curve": [round(float(c1), 4), round(float(c2), 3)],          # z offset = c1*dx + c2*dx^2
        "line_thickness": round(float(np.median(thickness)), 4),
        "line_color": [round(float(v), 3) for v in np.median(rgb[mouth], axis=0)],
        "skin": [round(float(v), 3) for v in np.median(rgb[band], axis=0)],
    }
    print("LANDMARKS " + json.dumps(result))

    if args.image:
        # Draw the detected areas onto the scan so they can be checked by eye:
        # eye ellipses = green outline, mouth = red line.
        marked = rgb.copy()
        for e in result["eyes"].values():
            ex, ez = e["center"][0], e["center"][1]
            rx, rz = e["radius"]
            d = ((X - ex) / rx) ** 2 + ((Z - ez) / rz) ** 2
            marked[np.abs(d - 1) < 0.08] = [0, 1, 0]
        mx0, mz0 = result["mouth"]["center"][0], result["mouth"]["center"][1]
        hw = result["mouth"]["half_width"]
        marked[(np.abs(Z - mz0) < STEP * 0.6) & (np.abs(X - mx0) < hw)] = [1, 0, 0]

        out = bpy.data.images.new("face_scan", width=len(xs), height=len(zs))
        rgba = np.concatenate([marked[::-1], np.ones((len(zs), len(xs), 1), np.float32)], axis=2)
        out.pixels.foreach_set(rgba.ravel())
        out.filepath_raw = args.image
        out.file_format = "PNG"
        out.save()
        print("LANDMARKS image saved:", args.image)


main()
