"""
Add a small upper-body skeleton to SAKI's 3D model, so the avatar can
breathe, sway and move her head in the browser.

Run headless (no Blender window) from the project root:

    "C:\\Program Files\\Blender Foundation\\Blender 5.2\\blender.exe" --background --factory-startup ^
        --python tools\\blender\\rig_saki.py -- ^
        --input frontend\\public\\models\\saki.glb ^
        --output frontend\\public\\models\\saki_rigged.glb ^
        [--preview DIR]      (optional: also render test poses into DIR)

The input file is never modified.

BACKGROUND (for learning)
-------------------------
A "rig" is an invisible skeleton of "bones" inside the model. Every vertex
(corner point of the surface) gets "weights": how strongly each bone pulls
it. Rotate the head bone and every vertex with head weight 1.0 follows
fully; a vertex with 0.5 follows half-way, which makes a smooth bend.

The model is an AI-generated mesh: one fused surface (hair, skin, hoodie
and arms are all connected), arms close to the body, painted-on eyes and
mouth. Blender's automatic weighting is unreliable on such meshes, so this
script assigns weights itself, mainly by HEIGHT:

    head   above the chin              (z > 0.31)
    neck   chin -> collar              (0.25 .. 0.31)
    chest  collar -> mid-torso         (0.10 .. 0.25)
    spine  mid-torso -> hoodie hem     (-0.10 .. 0.10)
    hips   legs (stay still)           (below -0.10)

with soft blends at each boundary. Hair that hangs below the chin is
recognised by its light colour in the texture and partly follows the head,
so strands don't shear when she turns. Only small motions are intended
(a few degrees): enough to look alive, small enough to avoid artifacts.

Coordinates below are Blender's: Z = up, the model faces -Y, total height
1.0 (feet at z = -0.5, top of the hair tuft at z = +0.5). They were
measured by ray-casting the original model.
"""

import argparse
import math
import sys

import bmesh  # noqa: F401  (available inside Blender)
import bpy
import numpy as np
from mathutils import Vector

# ---------------------------------------------------------------------- #
# Landmarks (measured) and bone layout
# ---------------------------------------------------------------------- #

BONES = [
    # name,   head z,  tail z,  parent
    ("hips",  -0.16,   -0.08,   None),
    ("spine", -0.08,    0.10,   "hips"),
    ("chest",  0.10,    0.25,   "spine"),
    ("neck",   0.25,    0.305,  "chest"),
    ("head",   0.305,   0.48,   "neck"),
]

# Where control passes from one bone to the next: (height, half blend width)
BOUNDARIES = [
    (-0.10, 0.030),   # hips  -> spine (hoodie hem)
    (0.10,  0.050),   # spine -> chest
    (0.25,  0.025),   # chest -> neck  (collar)
    (0.300, 0.015),   # neck  -> head  (just under the chin)
]

# Light-coloured (hair/skin) vertices between these heights partly follow the head.
HAIR_FOLLOW_BOTTOM = 0.19
HAIR_FOLLOW_TOP = 0.315
HAIR_FOLLOW_STRENGTH = 0.7
HAIR_LUMINANCE = 0.45      # hoodie is ~0.05, jeans ~0.3, hair/skin ~0.6+
# Hanging hair is at the SIDES (|x| > ~0.06) or BACK (y > ~0.03) of the neck.
# The front centre (necklace, hood lining, throat) is light too but must NOT
# follow the head - in the first test it got smeared.
HAIR_SIDE_X = (0.045, 0.075)
HAIR_BACK_Y = (0.01, 0.04)


def smoothstep(edge0, edge1, x):
    t = np.clip((x - edge0) / (edge1 - edge0), 0.0, 1.0)
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------------- #
# Steps
# ---------------------------------------------------------------------- #

def import_model(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path)
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    if len(meshes) != 1:
        sys.exit(f"Expected exactly one mesh, found {len(meshes)}")
    return meshes[0]


def vertex_luminance(mesh_obj):
    """Brightness of the texture under each vertex (0 = black, 1 = white)."""
    me = mesh_obj.data
    image = None
    for node in me.materials[0].node_tree.nodes:
        if node.type == "TEX_IMAGE" and node.image:
            image = node.image
            break
    if image is None:
        print("No texture found; hair detection disabled")
        return np.zeros(len(me.vertices))

    w, h = image.size
    px = np.empty(w * h * 4, dtype=np.float32)
    image.pixels.foreach_get(px)
    px = px.reshape(h, w, 4)

    # UVs are stored per face-corner ("loop"); take one per vertex.
    uv = np.empty(len(me.loops) * 2, dtype=np.float32)
    me.uv_layers.active.data.foreach_get("uv", uv)
    loop_vert = np.empty(len(me.loops), dtype=np.int32)
    me.loops.foreach_get("vertex_index", loop_vert)
    vert_uv = np.zeros((len(me.vertices), 2), dtype=np.float32)
    vert_uv[loop_vert] = uv.reshape(-1, 2)

    xs = np.clip((vert_uv[:, 0] % 1.0) * (w - 1), 0, w - 1).astype(int)
    ys = np.clip((vert_uv[:, 1] % 1.0) * (h - 1), 0, h - 1).astype(int)
    rgb = px[ys, xs, :3]
    return rgb @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)


def compute_weights(x, y, z, luminance):
    """Return an (N vertices x 5 bones) weight table whose rows sum to 1."""
    # cumulative "has passed boundary i" values, then differences = weights
    steps = [np.ones_like(z)]
    for height, half in BOUNDARIES:
        steps.append(smoothstep(height - half, height + half, z))
    steps.append(np.zeros_like(z))
    weights = np.stack([steps[i] - steps[i + 1] for i in range(len(BONES))], axis=1)

    # Hair below the chin: blend toward the head, fading out further down.
    is_light = smoothstep(HAIR_LUMINANCE - 0.1, HAIR_LUMINANCE + 0.1, luminance)
    at_side_or_back = np.maximum(smoothstep(*HAIR_SIDE_X, np.abs(x)),
                                 smoothstep(*HAIR_BACK_Y, y))
    follow = (is_light * at_side_or_back
              * smoothstep(HAIR_FOLLOW_BOTTOM, HAIR_FOLLOW_TOP, z) * HAIR_FOLLOW_STRENGTH)
    head = len(BONES) - 1
    weights *= (1 - follow)[:, None]
    weights[:, head] += follow
    return weights


def build_armature():
    arm_data = bpy.data.armatures.new("SakiRig")
    arm_obj = bpy.data.objects.new("SakiRig", arm_data)
    bpy.context.scene.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")
    for name, z0, z1, parent in BONES:
        bone = arm_data.edit_bones.new(name)
        bone.head = Vector((0, 0, z0))
        bone.tail = Vector((0, 0, z1))
        if parent:
            bone.parent = arm_data.edit_bones[parent]
            bone.use_connect = True
    bpy.ops.object.mode_set(mode="OBJECT")
    return arm_obj


def skin_mesh(mesh_obj, arm_obj, weights):
    for vg in list(mesh_obj.vertex_groups):
        mesh_obj.vertex_groups.remove(vg)
    for b, (name, *_rest) in enumerate(BONES):
        group = mesh_obj.vertex_groups.new(name=name)
        col = weights[:, b]
        # add vertices in batches of equal (rounded) weight: much faster than one by one
        rounded = np.round(col, 3)
        for value in np.unique(rounded):
            if value <= 0.001:
                continue
            idx = np.nonzero(rounded == value)[0].tolist()
            group.add(idx, float(value), "REPLACE")
    mesh_obj.parent = arm_obj
    mod = mesh_obj.modifiers.new("Armature", "ARMATURE")
    mod.object = arm_obj


def render_previews(arm_obj, out_dir):
    """Render the model in a few exaggerated poses to check the deformation."""
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.display.shading.color_type = "TEXTURE"
    scene.render.resolution_x, scene.render.resolution_y = 520, 640
    cam = bpy.data.objects.new("PreviewCam", bpy.data.cameras.new("PreviewCam"))
    scene.collection.objects.link(cam)
    scene.camera = cam
    cam.data.lens = 50

    def look(loc, target):
        cam.location = loc
        cam.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()

    pb = arm_obj.pose.bones
    poses = {
        "rest": {},
        # 2-3x stronger than the browser will ever use, to expose problems
        "head_turn": {"head": (0, 0, 18), "neck": (0, 0, 6)},
        "head_tilt_nod": {"head": (-12, 10, 0)},
        "sway_breathe": {"spine": (0, 6, 0), "chest": (4, 0, 0)},
        # the strongest pose the browser actually uses
        "realistic_max": {"head": (-5, 4, 8), "neck": (0, 0, 2), "spine": (0, 1.5, 0)},
    }
    for pose_name, rots in poses.items():
        for bone in pb:
            bone.rotation_mode = "XYZ"
            bone.rotation_euler = (0, 0, 0)
        for bone, deg in rots.items():
            pb[bone].rotation_euler = tuple(math.radians(d) for d in deg)
        for view, loc, target in [("front", (0, -1.2, 0.15), (0, 0, 0.15)),
                                  ("face", (0.25, -0.45, 0.33), (0, 0, 0.3))]:
            look(loc, target)
            scene.render.filepath = f"{out_dir}/rig_{pose_name}_{view}.png"
            bpy.ops.render.render(write_still=True)
    for bone in pb:
        bone.rotation_euler = (0, 0, 0)


def export_model(mesh_obj, arm_obj, path):
    bpy.ops.object.select_all(action="DESELECT")
    mesh_obj.select_set(True)
    arm_obj.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=True,
        export_skins=True,
        export_animations=False,
        export_yup=True,
    )


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(description="Rig SAKI's upper body")
    parser.add_argument("--input", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--preview", help="folder for test-pose renders")
    args = parser.parse_args(argv)

    if args.input == args.output:
        sys.exit("Refusing to overwrite the input model; choose another --output")

    mesh_obj = import_model(args.input)
    co = np.empty(len(mesh_obj.data.vertices) * 3, dtype=np.float32)
    mesh_obj.data.vertices.foreach_get("co", co)
    world = np.array(mesh_obj.matrix_world)
    x, y, z = (co.reshape(-1, 3) @ world[:3, :3].T + world[:3, 3]).T

    luminance = vertex_luminance(mesh_obj)
    weights = compute_weights(x, y, z, luminance)
    arm_obj = build_armature()
    skin_mesh(mesh_obj, arm_obj, weights)

    dominant = np.bincount(weights.argmax(axis=1), minlength=len(BONES))
    print("RIG vertices per bone:", {b[0]: int(n) for b, n in zip(BONES, dominant)})
    print("RIG hair-follow vertices:",
          int(((luminance > HAIR_LUMINANCE) & (z > HAIR_FOLLOW_BOTTOM) & (z < HAIR_FOLLOW_TOP)
               & ((np.abs(x) > HAIR_SIDE_X[1]) | (y > HAIR_BACK_Y[1]))).sum()))

    if args.preview:
        render_previews(arm_obj, args.preview)
    export_model(mesh_obj, arm_obj, args.output)
    print("RIG exported:", args.output)


main()
