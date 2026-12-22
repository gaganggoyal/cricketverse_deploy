"""Build QuickCric's close-up head meshes from the CC0 library in assets/cricket.

Use Blender 5.3 in background mode with cwebp on PATH. This only reads the
local GLBs and exports fitted geometry, hair regions and texture maps.
"""
import json
import struct
import subprocess
from pathlib import Path

import bmesh
import bpy
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "frontend"
# Each file uses its own centre and scale. Register the eyes to the gaze
# pivot, set head width, then place the front of the nose behind the grille.
# File stem, eye height, millimetres per unit in X/Y and Z, exposed skin.
PROFILES = [
    ("bearded", .227, 158, 164, "#bf896a"),
    ("south-asian", .153, 162, 163, "#b77a58"),
    ("african", .218, 168, 170, "#723f2d"),
    ("latin-american", .172, 172, 165, "#c98d70"),
    ("middle-eastern", .232, 173, 168, "#bf815e"),
    ("european", .195, 173, 174, "#d69878"),
]


def smooth(t):
    t = max(0, min(1, t))
    return t*t*(3-2*t)


def textures(glb, slot):
    raw = glb.read_bytes()
    length = struct.unpack_from("<I", raw, 12)[0]
    doc = json.loads(raw[20:20+length])
    m = doc["materials"][0]
    color = m["pbrMetallicRoughness"]["baseColorTexture"]
    for tex, size, quality, suffix in ((color,"512","92",""), (color,"1024","90","-hd"),
                                       (m["normalTexture"],"1024","92","-normal")):
        image = doc["images"][doc["textures"][tex["index"]]["source"]]
        view = doc["bufferViews"][image["bufferView"]]
        start = 28+length+view.get("byteOffset", 0)
        assert image["mimeType"] == "image/jpeg" and view["buffer"] == 0
        subprocess.run(["cwebp", "-quiet", "-resize", size, size, "-q", quality,
                        "-o", str(OUT/f"public/arena/portrait-{slot}{suffix}.webp"), "--", "-"],
                       input=raw[start:start+view["byteLength"]], check=True)


def hair_regions(obj, slot, positions, uvs, indices):
    # Sample albedo at each triangle centre in Blender's bottom-up UV
    # system. Restrict growth to the hairline and jaw so that dark pupils,
    # brows, nostrils and lip edges never seed a tuft of hair.
    nodes = obj.active_material.node_tree.nodes
    image = next(n.image for n in nodes if n.type == "TEX_IMAGE" and n.image.colorspace_settings.name == "sRGB")
    width, height = image.size
    pixels = np.empty(width*height*4, dtype=np.float32)
    image.pixels.foreach_get(pixels)
    triangles = np.array(indices).reshape(-1, 3)
    coords = np.array(positions).reshape(-1, 3)[triangles].mean(axis=1)/4
    x, y, z = coords.T
    u, v = (np.array(uvs).reshape(-1, 2)[triangles].mean(axis=1)/4096).T
    rgb = pixels.reshape(height, width, 4)[(v*height).astype(int), (u*width).astype(int), :3]
    dark = rgb.mean(axis=1) < (.54 if slot == 5 else .34)
    scalp = dark & ((y > 59) | ((z < 62) & (y > 2)) | ((z < -14) & (y > -42)))
    jaw = dark & (y < -15) & (z > 55) & ((abs(x) > 28) | (y < -65)) & (slot in (0, 4))
    return np.flatnonzero(scalp).tolist(), np.flatnonzero(jaw).tolist()


def portrait(slot, name, eye, width, depth, skin):
    glb = ROOT / f"assets/cricket/heads/{name}-man-head.glb"
    textures(glb, slot)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(glb))
    obj, = [m for m in bpy.context.scene.objects if m.type == "MESH"]
    bpy.context.view_layer.objects.active = obj
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    # Weld duplicate vertices across UV islands while preserving loop UVs.
    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=.00001)
    tip = max(-v.co.y for v in bm.verts)
    remove = []
    for v in bm.verts:
        x, back, up = v.co
        x *= width
        y = (up-eye)*width + 16
        z = 148 - (back+tip)*depth
        # The source bust ends in a shoulder or shirt. Keep the chin and
        # beard, taper the cut into the player's independently moving neck.
        throat = smooth((-y-54)/56) * smooth((111-z)/43)
        if y < -115 and z < 83 or y < -132:
            remove.append(v)
        v.co = x*(1-.53*throat), -z*(1-.62*throat), y
    bmesh.ops.delete(bm, geom=remove, context="VERTS")
    bm.to_mesh(mesh)
    bm.free()
    decimate = obj.modifiers.new("match detail", "DECIMATE")
    decimate.ratio = .14
    bpy.ops.object.modifier_apply(modifier=decimate.name)
    mesh = obj.data
    positions, uvs, normals, indices, tangents, lookup = [], [], [], [], [], {}
    # Preserve Blender's MikkTSpace basis on both sides of UV seams.
    mesh.calc_tangents()
    uv = mesh.uv_layers.active.data
    for tri in mesh.loop_triangles:
        polygon = []
        for i in tri.loops:
            v = mesh.vertices[mesh.loops[i].vertex_index]
            t = tuple(round(4096*max(0, min(1, val))) for val in uv[i].uv)
            key = v.index, t
            if key not in lookup:
                lookup[key] = len(lookup)
                for values, vector, factor in [(positions, v.co, 4), (normals, v.normal, 127)]:
                    x, back, y = vector
                    values.extend(round(val*factor) for val in (x, y, -back))
                loop = mesh.loops[i]
                x, back, y = loop.tangent
                tangents.extend([round(x*127), round(y*127), round(-back*127), int(loop.bitangent_sign)])
                uvs.extend(t)
            polygon.append(lookup[key])
        indices.extend(reversed(polygon))
    crown, beard = hair_regions(obj, slot, positions, uvs, indices)
    print(name, len(lookup), "vertices", len(indices)//3, "triangles", len(crown), len(beard))
    return dict(positions=positions, normals=normals, uvs=uvs, indices=indices, skin=skin,
                tangents=tangents, crown=crown, beard=beard)


if __name__ == "__main__":
    data = [portrait(i, *profile) for i, profile in enumerate(PROFILES)]
    (OUT/"src/data/portraits.json").write_text(json.dumps(data, separators=(",", ":"))+"\n")
