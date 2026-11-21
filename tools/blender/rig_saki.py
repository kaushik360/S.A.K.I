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


# ---------------------------------------------------------------------- #
# Mouth (a REAL opening in the mesh, instead of a painted-over overlay)
# ---------------------------------------------------------------------- #
# The painted smile, measured by tools/blender/face_landmarks.py
# (converted to Blender coordinates: x, z = height, -y = toward the viewer).
MOUTH_X, MOUTH_Z = -0.0057, 0.3297          # middle of the smile line
MOUTH_CURVE = (-0.0104, 15.691)             # z offset = a*dx + b*dx^2 (corners up)
MOUTH_HALF_WIDTH = 0.0153
MOUTH_SLIT_HALF = 0.0135     # the cut: a bit shorter than the painted smile
MOUTH_DROP = 0.008           # lower lip moves down this far at "mouthOpen" = 1
FACE_FRONT_Y = -0.05         # vertices in front of this are the face surface


def smile_z(x):
    dx = x - MOUTH_X
    return MOUTH_Z + MOUTH_CURVE[0] * dx + MOUTH_CURVE[1] * dx * dx


def add_mouth(mesh_obj):
    """
    Give SAKI a real mouth:
      1. add grid detail around the smile (the mesh there is ~3 mm triangles),
      2. cut the surface exactly along the painted smile line,
      3. put a dark mouth interior + tongue behind the cut,
      4. add a shape key "mouthOpen" that moves the lower lip and chin down.
    The painted smile's edges become the lips.
    """
    me = mesh_obj.data
    bm = bmesh.new()
    bm.from_mesh(me)

    def around_mouth(co, x_range, z_range):
        return (abs(co.x - MOUTH_X) < x_range and abs(co.z - smile_z(co.x)) < z_range
                and co.y < FACE_FRONT_Y)

    # 1. Grid detail: split every edge near the mouth into 4.
    edges = {e for f in bm.faces if around_mouth(f.calc_center_median(), 0.03, 0.02) for e in f.edges}
    bmesh.ops.subdivide_edges(bm, edges=list(edges), cuts=3, use_grid_fill=True)

    # 2. Cut along the curved smile. A plane cut is straight, so: temporarily
    #    "flatten" the smile (shift every vertex by the curve's height), cut
    #    with a flat plane, then bend everything back.
    def bend(sign):
        for v in bm.verts:
            if abs(v.co.x - MOUTH_X) < 0.04 and v.co.y < FACE_FRONT_Y:
                v.co.z -= sign * (smile_z(v.co.x) - MOUTH_Z)

    bend(+1)
    slit_faces = [f for f in bm.faces
                  if all(abs(v.co.x - MOUTH_X) < MOUTH_SLIT_HALF for v in f.verts)
                  and abs(f.calc_center_median().z - MOUTH_Z) < 0.004
                  and f.calc_center_median().y < FACE_FRONT_Y]
    # (neighbouring faces share edges/corners, so collect each only once)
    slit_edges = list({e for f in slit_faces for e in f.edges})
    slit_verts = list({v for f in slit_faces for v in f.verts})
    cut = bmesh.ops.bisect_plane(bm, geom=slit_faces + slit_edges + slit_verts,
                                 dist=1e-6, plane_co=(0, 0, MOUTH_Z), plane_no=(0, 0, 1))
    cut_edges = [g for g in cut["geom_cut"] if isinstance(g, bmesh.types.BMEdge)]
    bend(-1)
    # Separate the two sides of the cut: the edges are duplicated, so the
    # upper and lower lip can move apart.
    bmesh.ops.split_edges(bm, edges=cut_edges)

    bm.to_mesh(me)
    bm.free()
    print(f"MOUTH cut along {len(cut_edges)} edges")


TEETH_HALF_WIDTH = 0.0105    # upper teeth span (a bit narrower than the cut)
TEETH_HEIGHT = 0.0013        # how far the teeth show below the upper lip
FANG_X = 0.0055              # one small fang, right of centre (viewer's left = -x)
FANG_LENGTH = 0.0012


def add_teeth(bvh):
    """
    A thin white strip of upper teeth just behind the upper lip, following the
    smile's curve, plus one small fang (the "cute anime" look). It hangs from
    the upper jaw, so the mouthOpen shape key leaves it in place.
    """
    bm = bmesh.new()
    columns = 28
    top, bottom = [], []
    for i in range(columns + 1):
        x = MOUTH_X - TEETH_HALF_WIDTH + 2 * TEETH_HALF_WIDTH * i / columns
        z = smile_z(x)
        hit = bvh.ray_cast(Vector((x, -1, z - 0.0002)), Vector((0, 1, 0)))[0]
        y = (hit.y if hit else -0.078) + 0.0012          # just behind the lip surface
        top.append(bm.verts.new((x, y, z + 0.0015)))       # hidden behind the upper lip
        bottom.append(bm.verts.new((x, y, z - TEETH_HEIGHT)))
    for i in range(columns):
        bm.faces.new((top[i], top[i + 1], bottom[i + 1], bottom[i]))

    # Fang: a small triangle under the teeth line.
    fx = MOUTH_X + FANG_X
    fz = smile_z(fx) - TEETH_HEIGHT
    hit = bvh.ray_cast(Vector((fx, -1, fz)), Vector((0, 1, 0)))[0]
    fy = (hit.y if hit else -0.078) + 0.0011
    a = bm.verts.new((fx - 0.0008, fy, fz + 0.0002))
    b = bm.verts.new((fx + 0.0008, fy, fz + 0.0002))
    tip = bm.verts.new((fx + 0.0001, fy, fz - FANG_LENGTH))
    bm.faces.new((a, b, tip))

    # Faces must point toward the viewer (-y): the browser hides back sides.
    bm.normal_update()
    for f in bm.faces:
        if f.normal.y > 0:
            f.normal_flip()

    me = bpy.data.meshes.new("Teeth")
    me.uv_layers.new(name="UVMap")
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new("Teeth", me)
    bpy.context.scene.collection.objects.link(ob)
    mat = bpy.data.materials.new("Teeth")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (0.97, 0.96, 0.95, 1)
    bsdf.inputs["Roughness"].default_value = 0.6
    mat.diffuse_color = (0.97, 0.96, 0.95, 1)
    me.materials.append(mat)
    return ob


def add_mouth_interior(mesh_obj):
    """A dark rounded 'mouth bag' and a tongue, hidden behind the cut."""
    from mathutils.bvhtree import BVHTree
    bvh = BVHTree.FromObject(mesh_obj, bpy.context.evaluated_depsgraph_get())
    surface = bvh.ray_cast(Vector((MOUTH_X, -1, MOUTH_Z)), Vector((0, 1, 0)))[0]
    surface_y = surface.y if surface else -0.078

    def blob(name, color, radii, center):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12, radius=1, location=center)
        ob = bpy.context.active_object
        ob.name = name
        ob.scale = radii
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        bsdf = mat.node_tree.nodes["Principled BSDF"]
        bsdf.inputs["Base Color"].default_value = (*color, 1)
        bsdf.inputs["Roughness"].default_value = 1.0
        mat.diffuse_color = (*color, 1)   # same colour in Blender's quick preview renders
        ob.data.materials.append(mat)
        return ob

    def keep_behind_surface(ob, gap=0.0015):
        """Push the blob back until no part of it pokes out of the face."""
        worst = 0.0
        for v in ob.data.vertices:
            hit = bvh.ray_cast(Vector((v.co.x, -1, v.co.z)), Vector((0, 1, 0)))[0]
            if hit and hit.y > FACE_FRONT_Y - 0.05:
                worst = max(worst, hit.y + gap - v.co.y)
        if worst > 0:
            for v in ob.data.vertices:
                v.co.y += worst

    # A big backdrop behind the whole cut. Where it doesn't reach, you look
    # straight through the (hollow) head to the background - smaller versions
    # left light "fangs" at the upturned corners of the smile.
    # Warm deep red (anime style) rather than black.
    bag = blob("MouthInside", (0.30, 0.04, 0.06), (0.024, 0.008, 0.017),
               (MOUTH_X, surface_y + 0.010, MOUTH_Z - 0.002))
    # Pink tongue, forward enough to show at the bottom of the opening.
    tongue = blob("Tongue", (0.90, 0.38, 0.42), (0.0095, 0.0045, 0.0042),
                  (MOUTH_X, surface_y + 0.0048, MOUTH_Z - 0.0072))
    keep_behind_surface(bag)
    keep_behind_surface(tongue)
    teeth = add_teeth(bvh)

    bpy.ops.object.select_all(action="DESELECT")
    for ob in (bag, tongue, teeth, mesh_obj):
        ob.select_set(True)
    bpy.context.view_layer.objects.active = mesh_obj
    bpy.ops.object.join()


def add_mouth_shape_key(mesh_obj):
    """Shape key 'mouthOpen': lower lip + chin drop (and tuck back a little); upper lip lifts slightly."""
    me = mesh_obj.data
    mesh_obj.shape_key_add(name="Basis", from_mix=False)
    key = mesh_obj.shape_key_add(name="mouthOpen", from_mix=False)

    # Which side of the cut is each vertex on? For vertices ON the cut, look
    # at the faces around them (after the split, each copy belongs to one side).
    side = {}
    for poly in me.polygons:
        c = poly.center
        below = c.z < smile_z(c.x)
        for vi in poly.vertices:
            side.setdefault(vi, []).append(below)

    # The teeth belong to the upper jaw: they never move.
    teeth_slot = next((i for i, m in enumerate(me.materials) if m and m.name.startswith("Teeth")), None)
    teeth_verts = {vi for p in me.polygons if p.material_index == teeth_slot for vi in p.vertices}

    moved = 0
    for v in me.vertices:
        co = v.co
        if v.index in teeth_verts:
            continue
        if co.y > FACE_FRONT_Y or abs(co.x - MOUTH_X) > MOUTH_HALF_WIDTH * 1.6:
            continue
        dx = co.x - MOUTH_X
        lateral = max(0.0, 1 - (dx / (MOUTH_HALF_WIDTH * 1.15)) ** 2) ** 2
        dz = co.z - smile_z(co.x)
        faces_below = side.get(v.index, [dz < 0])
        below = (sum(faces_below) / len(faces_below)) > 0.5 if abs(dz) < 1e-5 else dz < 0
        if below:
            w = lateral * float(1 - smoothstep(0, 0.016, -dz))
            key.data[v.index].co = co + Vector((0, 0.1 * MOUTH_DROP * w, -MOUTH_DROP * w))
        else:
            w = lateral * float(1 - smoothstep(0, 0.003, dz))
            key.data[v.index].co = co + Vector((0, 0, 0.12 * MOUTH_DROP * w))
        moved += w > 0.001
    print(f"MOUTH shape key moves {moved} vertices")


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


def render_mouth_previews(mesh_obj, out_dir):
    """Close-ups of the mouth at 0, 0.5 and 1 open (shape key 'mouthOpen')."""
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.display.shading.color_type = "TEXTURE"
    scene.display.shading.light = "STUDIO"
    scene.render.resolution_x = scene.render.resolution_y = 480
    # The browser doesn't draw the back side of surfaces (glTF default), so
    # neither should the preview - otherwise the inside of the lips shows.
    scene.display.shading.show_backface_culling = True
    cam = bpy.data.objects.new("MouthCam", bpy.data.cameras.new("MouthCam"))
    scene.collection.objects.link(cam)
    scene.camera = cam
    cam.data.lens = 50
    cam.location = (MOUTH_X, -0.28, MOUTH_Z + 0.02)
    cam.rotation_euler = (Vector((MOUTH_X, 0, MOUTH_Z + 0.01)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    key = mesh_obj.data.shape_keys.key_blocks["mouthOpen"]
    for value in (0.0, 0.5, 1.0):
        key.value = value
        scene.render.filepath = f"{out_dir}/mouth_{value:.1f}.png"
        bpy.ops.render.render(write_still=True)
    key.value = 0.0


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
    add_mouth(mesh_obj)
    add_mouth_interior(mesh_obj)
    add_mouth_shape_key(mesh_obj)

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
        render_mouth_previews(mesh_obj, args.preview)
        render_previews(arm_obj, args.preview)
    export_model(mesh_obj, arm_obj, args.output)
    print("RIG exported:", args.output)


main()
