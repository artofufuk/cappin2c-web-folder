"""Render the recessed honeycomb stages, their UV lettering and their editable glTF.

Run this script from the website root, or provide --assets and --model-output.
Requires Python 3, NumPy, Pillow and fontTools with Brotli support.
"""

from pathlib import Path
from io import BytesIO
import argparse, json, math, struct
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from fontTools.ttLib import TTFont

here = Path(__file__).resolve().parent
site_root = here.parents[1]
default_assets = site_root / "assets/images/program"
arguments = argparse.ArgumentParser(description=__doc__)
arguments.add_argument(
    "--assets",
    type=Path,
    default=default_assets,
    help="Directory for the desktop and mobile textures",
)
arguments.add_argument(
    "--model-output",
    type=Path,
    default=here,
    help="Directory for the editable GLB and overlay coordinates",
)
arguments.add_argument(
    "--font", type=Path, help="Uderfrkyte Sans file (WOFF2, OTF or TTF)"
)
options = arguments.parse_args()
WORK = options.model_output
ASSETS = options.assets
WORK.mkdir(parents=True, exist_ok=True)
ASSETS.mkdir(parents=True, exist_ok=True)
W, H, S = 720, 415, 3
scale = 119.0
az = -0.105
pitch = 0.665
elev = math.sqrt(1 - pitch**2)
C, T = math.cos(az), math.sin(az)
view = np.array([T * elev, C * elev, pitch])
origin = np.array([363.0, 238.0])
r3 = math.sqrt(3)
positions = [[-r3, 0.59], [-r3 / 2, -0.91], [0, 0.59], [r3 / 2, -0.91], [r3, 0.59]]
ghosts = [[-r3, -2.41], [0, -2.41], [r3, -2.41]]
key = np.array([-0.45, -0.46, 0.77])
key /= np.linalg.norm(key)


def norm(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-15)


def project(points):
    x, y, z = np.moveaxis(np.asarray(points), -1, 0)
    xx = C * x - T * y
    yy = T * x + C * y
    return np.stack(
        (
            origin[0] + scale * xx,
            origin[1] + scale * (pitch * yy - elev * z),
            elev * yy + pitch * z,
        ),
        axis=-1,
    )


def corners():
    a = np.radians(np.arange(6) * 60 - 90)
    return np.array([np.cos(a), np.sin(a)]).T


def contour():
    poly = corners()
    points = []
    for i, b in enumerate(poly):
        a = b + (poly[i - 1] - b) * 0.17
        c = b + (poly[(i + 1) % 6] - b) * 0.17
        for t in np.linspace(0, 1, 9):
            points.append((1 - t) ** 2 * a + 2 * (1 - t) * t * b + t * t * c)
    return np.array(points)


shape = contour()
tangents = norm(np.roll(shape, -1, axis=0) - shape) + norm(
    shape - np.roll(shape, 1, axis=0)
)
outward = norm(np.array([tangents[:, 1], -tangents[:, 0]]).T)


def mesh(center, height):
    # Meridian of a rounded square-section open hexagonal shell.
    outer = 0.993
    inner = 0.759
    bevel = 0.047
    outline = []
    for cr, cz, start in [
        (outer - bevel, bevel, -90),
        (outer - bevel, height - bevel, 0),
        (inner + bevel, height - bevel, 90),
        (inner + bevel, bevel, 180),
    ]:
        for a in np.linspace(start, start + 90, 7):
            a = math.radians(a)
            outline.append(
                (
                    cr + bevel * math.cos(a),
                    cz + bevel * math.sin(a),
                    math.cos(a),
                    math.sin(a),
                )
            )
    verts = []
    normal = []
    faces = []
    for radius, z, nr, nz in outline:
        verts.extend(np.c_[np.array(center) + radius * shape, np.full(len(shape), z)])
        normal.extend(np.c_[nr * outward, np.full(len(shape), nz)])
    n = len(shape)
    for j in range(len(outline)):
        jj = (j + 1) % len(outline)
        for i in range(n):
            k = (i + 1) % n
            a = j * n + i
            b = j * n + k
            c = jj * n + k
            d = jj * n + i
            faces.extend(((a, b, c), (a, c, d)))
    return np.array(verts), np.array(normal), np.array(faces)


def shade(mat, normal, pos):
    n = norm(normal)
    x, y, z = pos.T
    diffuse = np.maximum(n @ key, 0)
    front = np.maximum(n[:, 2], 0)
    hemi = (n[:, 2] + 1) * 0.5
    facing = np.maximum(n @ view, 0)
    ref = n * (2 * facing[:, None]) - view
    soft = np.exp(-(((ref[:, 0] + 0.12 * ref[:, 1] + 0.35) / 0.62) ** 2)) * np.maximum(
        0.25, ref[:, 2]
    )
    scatter = 1 - 0.075 * np.exp(-z / 0.13)
    if mat == "red":
        c = np.array([192.0, 25.0, 55.0])
        light = 0.69 + 0.22 * diffuse + 0.15 * hemi
        rgb = c * light[:, None] * scatter[:, None] + (
            soft * 7 + (1 - facing) ** 3 * 6
        )[:, None] * np.array([1, 0.84, 0.78])
    else:
        c = np.array([220.0, 224.0, 226.0])
        light = 0.74 + 0.106 * diffuse + 0.15 * hemi
        rgb = (
            c * light[:, None] * scatter[:, None] + (soft * 5.0 + front * 1.5)[:, None]
        )
    return np.clip(rgb, 0, 255)


def plate(center, height):
    top = height - 0.118
    profiles = [
        (0.690, 0.012, 0.55, -0.84),
        (0.728, 0.031, 0.95, -0.31),
        (0.737, 0.054, 1, 0),
        (0.737, top - 0.032, 1, 0),
        (0.733, top - 0.018, 0.90, 0.435),
        (0.722, top - 0.005, 0.44, 0.898),
        (0.707, top, 0, 1),
    ]
    verts = []
    normals = []
    indices = []
    n = len(shape)
    for radius, z, nr, nz in profiles:
        verts.extend(np.c_[np.array(center) + radius * shape, np.full(n, z)])
        normals.extend(np.c_[nr * outward, np.full(n, nz)])
    for j in range(len(profiles) - 1):
        for i in range(n):
            k = (i + 1) % n
            a = j * n + i
            b = j * n + k
            c = (j + 1) * n + k
            d = (j + 1) * n + i
            indices.extend(((a, b, c), (a, c, d)))
    for j, z, sgn in [(0, 0.012, -1), (len(profiles) - 1, top, 1)]:
        mid = len(verts)
        verts.append([*center, z])
        normals.append([0, 0, sgn])
        for i in range(n):
            a = j * n + i
            b = j * n + (i + 1) % n
            indices.append((mid, a, b) if sgn == 1 else (mid, b, a))
    return np.array(verts), np.array(normals), np.array(indices)


TILE, TILE_SPAN = 768, 1.6
names = ["BAŞVURU", "İNCELEME", "EĞİTİM", "GELİŞTİRME", "SUNUM"]
font_path = options.font or site_root / "assets/fonts/uderfrkyte-sans.woff2"
font = TTFont(font_path)
font.flavor = None
tt = BytesIO()
font.save(tt)
font_bytes = tt.getvalue()


def draw_word(draw, word, size, center, max_width):
    while True:
        f = ImageFont.truetype(BytesIO(font_bytes), size)
        stroke = max(1, round(size * 0.012))
        bounds = draw.textbbox((0, 0), word, font=f, stroke_width=stroke)
        if bounds[2] - bounds[0] <= max_width:
            break
        size -= 1
    dx = (bounds[2] + bounds[0]) / 2
    dy = (bounds[3] + bounds[1]) / 2
    draw.text(
        (center[0] - dx, center[1] - dy),
        word,
        font=f,
        stroke_width=stroke,
        stroke_fill=255,
        fill=255,
    )


def ink_mask(number, mobile):
    im = Image.new("L", (TILE, TILE))
    draw = ImageDraw.Draw(im)
    if mobile:
        draw_word(
            draw, f"{number + 1:02}", 254, (TILE * 0.5, TILE * 0.495), TILE * 0.58
        )
    else:
        draw_word(
            draw, f"{number + 1:02}", 180, (TILE * 0.5, TILE * 0.388), TILE * 0.53
        )
        draw_word(draw, names[number], 103, (TILE * 0.5, TILE * 0.592), TILE * 0.657)
    return im


bitmaps = [
    [np.asarray(ink_mask(i, m)).astype(np.float32) for i in range(5)]
    for m in [False, True]
]


def ink_clearance(t):
    ys, xs = np.nonzero(t > 36)
    center = (np.stack([xs, ys], axis=1) / (TILE - 1) - 0.5) * TILE_SPAN
    aperture = shape * 0.759
    # Orthographic sightline to the upper lip. The complete printed area must remain
    # inside the cavity in both planes, including the nearest wall.
    margins = []
    for xy in (center, center + view[:2] * (0.118 / view[2])):
        for a, b in zip(aperture, np.roll(aperture, -1, axis=0)):
            d = b - a
            margins.append(
                np.min(d[0] * (xy[:, 1] - a[1]) - d[1] * (xy[:, 0] - a[0]))
                / np.linalg.norm(d)
            )
    return min(margins)


clearances = [[float(ink_clearance(t)) for t in masked] for masked in bitmaps]
assert min(min(row) for row in clearances) > 0.05, clearances


def raster_model(center, height, material, number=None, mobile=False):
    v, ns, tris = mesh(center, height)
    ring_triangles = len(tris)
    if number is not None:
        vp, npv, fp = plate(center, height)
        tris = np.concatenate([tris, fp + len(v)])
        v = np.concatenate([v, vp])
        ns = np.concatenate([ns, npv])
    p = project(v)
    uv = p[:, :2] * S
    lo = np.maximum(0, np.floor(uv.min(axis=0)) - 2).astype(int)
    hi = np.minimum([W * S, H * S], np.ceil(uv.max(axis=0)) + 2).astype(int)
    size = hi - lo
    surface = np.zeros((size[1], size[0], 4), np.uint8)
    depth = np.full((size[1], size[0]), -np.inf)
    uv -= lo
    for face_index, ids in enumerate(tris):
        a, b, c = uv[ids]
        ba = b - a
        ca = c - a
        det = ba[0] * ca[1] - ba[1] * ca[0]
        if det <= 0.001:
            continue
        mn = np.maximum(
            0, np.floor([min(a[0], b[0], c[0]), min(a[1], b[1], c[1])])
        ).astype(int)
        mx = np.minimum(
            size - 1, np.ceil([max(a[0], b[0], c[0]), max(a[1], b[1], c[1])])
        ).astype(int)
        if np.any(mx < mn):
            continue
        yy, xx = np.mgrid[mn[1] : mx[1] + 1, mn[0] : mx[0] + 1]
        xx = xx + 0.5 - a[0]
        yy = yy + 0.5 - a[1]
        u = (xx * ca[1] - yy * ca[0]) / det
        vv = (yy * ba[0] - xx * ba[1]) / det
        zz = p[ids, 2]
        z = zz[0] + u * (zz[1] - zz[0]) + vv * (zz[2] - zz[0])
        target = depth[mn[1] : mx[1] + 1, mn[0] : mx[0] + 1]
        ok = (
            (u >= -1e-6)
            & (vv >= -1e-6)
            & ((u + vv) <= 1.00001)
            & (z >= target - 0.000001)
        )
        if not ok.any():
            continue
        target[ok] = z[ok]
        weights = np.array([1 - u[ok] - vv[ok], u[ok], vv[ok]]).T
        pixels = surface[mn[1] : mx[1] + 1, mn[0] : mx[0] + 1]
        point = weights @ v[ids]
        normal = weights @ ns[ids]
        if face_index < ring_triangles:
            rgb = shade(material, normal, point)
        else:
            local = point[:, :2] - np.array(center)
            tex = np.clip((0.5 + local / TILE_SPAN) * (TILE - 1), 0, TILE - 1.001)
            integer = np.floor(tex).astype(int)
            fraction = tex - integer
            u, vv = integer.T
            fu, fv = fraction.T
            t = bitmaps[int(mobile)][number]
            coverage = (
                (1 - fv) * ((1 - fu) * t[vv, u] + fu * t[vv, u + 1])
                + fv * ((1 - fu) * t[vv + 1, u] + fu * t[vv + 1, u + 1])
            ) / 255.0
            diffuse = (
                0.77
                + 0.15 * np.maximum(normal @ key, 0)
                + 0.12 * np.maximum(normal[:, 2], 0)
            )
            radius = np.linalg.norm(local, axis=1)
            ambient = 1 - 0.068 * np.clip((radius - 0.42) / 0.32, 0, 1) ** 2
            paper = np.array([242.0, 243.0, 242.0])
            ink = np.array([42.0, 50.0, 55.0])
            rgb = (paper + coverage[:, None] * (ink - paper)) * (diffuse * ambient)[
                :, None
            ]
        pixels[ok, :3] = np.clip(rgb, 0, 255)
        pixels[ok, 3] = 255
    return Image.fromarray(surface), lo


def ring_mask(center, zshift, factor, color):
    mask = Image.new("L", (W * S, H * S))
    draw = ImageDraw.Draw(mask)
    x, y = center
    for r, fill in [(0.99, color), (0.761, 0)]:
        xy = shape * r + [x + zshift * 0.28 * factor, y + zshift * 0.55 * factor]
        pts = project(np.c_[xy, np.zeros(len(xy))])[:, :2] * S
        draw.polygon([tuple(v) for v in pts], fill=fill)
    return mask


def shadows(points, heights):
    layer = Image.new("RGBA", (W * S, H * S))
    for delta, blur, opacity in [(1, 9, 25), (0.47, 4, 41), (0.08, 1.8, 47)]:
        from PIL import ImageChops

        mask = Image.new("L", layer.size)
        for xy, h in zip(points, heights):
            mask = ImageChops.lighter(mask, ring_mask(xy, h, delta, opacity))
        mask = mask.filter(ImageFilter.GaussianBlur(blur * S))
        tint = Image.new("RGBA", layer.size, (81, 89, 97))
        tint.putalpha(mask)
        layer = Image.alpha_composite(layer, tint)
    return layer


def composite(layer, render):
    im, point = render
    layer.alpha_composite(im, tuple(point))


height = 0.47
raised = 0.58
order = sorted(range(5), key=lambda i: project([*positions[i], 0])[2])
ghost = shadows(ghosts, [0.23] * len(ghosts))
for point in sorted(ghosts, key=lambda p: project([*p, 0])[2]):
    composite(ghost, raster_model(point, 0.23, "silver"))
ghost = ghost.filter(ImageFilter.GaussianBlur(4.2 * S))
alpha = np.asarray(ghost.getchannel("A")).astype(float)
yy, xx = np.mgrid[0 : H * S, 0 : W * S]
# Fade the remote cells into the white studio rather than cropping a repeated pattern.
mask = (
    np.clip(yy / (S * 60), 0, 1)
    * np.clip((xx / (S * 55)), 0, 1)
    * np.clip((W * S - xx) / (S * 55), 0, 1)
    * 0.52
)
ghost.putalpha(Image.fromarray((alpha * mask).astype(np.uint8)))
base = Image.new("RGBA", (W * S, H * S), "white")
base.alpha_composite(ghost)
for mob in [False, True]:
    neutral = [
        raster_model(p, height, "silver", i, mob) for i, p in enumerate(positions)
    ]
    active = [raster_model(p, raised, "red", i, mob) for i, p in enumerate(positions)]
    for selected in range(5):
        layer = base.copy()
        layer.alpha_composite(
            shadows(positions, [raised if i == selected else height for i in range(5)])
        )
        for i in order:
            composite(layer, active[i] if i == selected else neutral[i])
        im = layer.convert("RGB").resize((1440, 830), Image.Resampling.LANCZOS)
        suffix = "numara" if mob else "yazi"
        im.save(ASSETS / f"{suffix}-{selected + 1}.webp", "WEBP", quality=95, method=5)
meta = []
for i, p in enumerate(positions):
    plane = project(np.c_[corners() * 0.966 + p, np.full(6, height * 0.64)])[:, :2]
    label = project([*p, 0.267])[:2]
    # Leaders leave the left/right banks from an outside rim.
    front = i in (0, 2, 4)
    ringpoint = np.array(p) + np.array([0, 0.884 if front else -0.884])
    port = project([*ringpoint, raised - 0.008])[:2]
    meta.append(
        {
            "face": (plane / [W, H] * 100).round(4).tolist(),
            "label": (label / [W, H] * 100).round(4).tolist(),
            "port": (port / [W, H] * 100).round(4).tolist(),
            "front": front,
        }
    )
(WORK / "projection.json").write_text(
    json.dumps({"cells": meta, "ink_clearance": clearances}, indent=2) + "\n"
)
# Standard glTF 2.0. Separate named meshes allow material selection in a 3D editor.
buf = bytearray()
views = []
access = []
meshes = []
nodes = []


def attribute(arr, component, fmt, with_bounds=False):
    while len(buf) % 4:
        buf.append(0)
    offset = len(buf)
    buf.extend(arr.tobytes())
    idx = len(views)
    views.append({"buffer": 0, "byteOffset": offset, "byteLength": arr.nbytes})
    ac = {"bufferView": idx, "componentType": component, "count": len(arr), "type": fmt}
    if with_bounds:
        ac["min"] = arr.min(axis=0).tolist()
        ac["max"] = arr.max(axis=0).tolist()
    access.append(ac)
    return len(access) - 1


materials = [
    {
        "name": name,
        "pbrMetallicRoughness": {
            "baseColorFactor": rgba,
            "metallicFactor": 0.0,
            "roughnessFactor": 0.47,
        },
    }
    for name, rgba in [
        ("Kırmızı saten", [0.56, 0.015, 0.042, 1]),
        ("Açık gri saten", [0.76, 0.80, 0.82, 1]),
        ("Uzak petekler", [0.92, 0.93, 0.94, 1]),
    ]
]
images = []
textures = []
for m in [0, 1]:
    atlas = Image.new("RGB", (TILE * 3, TILE * 2), (242, 243, 242))
    for i, t in enumerate(bitmaps[m]):
        tile = Image.new("RGB", (TILE, TILE), (242, 243, 242))
        tile.paste(
            (42, 50, 55), (0, 0, TILE, TILE), Image.fromarray(t.astype(np.uint8))
        )
        atlas.paste(tile, ((i % 3) * TILE, (i // 3) * TILE))
    stream = BytesIO()
    atlas.save(stream, "PNG", optimize=True)
    png = stream.getvalue()
    while len(buf) % 4:
        buf.append(0)
    views.append({"buffer": 0, "byteOffset": len(buf), "byteLength": len(png)})
    buf.extend(png)
    images.append({"bufferView": len(views) - 1, "mimeType": "image/png"})
    textures.append({"source": m, "sampler": 0})
    materials.append(
        {
            "name": ("UV baskı / Tam adlar" if m == 0 else "UV baskı / Numaralar"),
            "pbrMetallicRoughness": {
                "baseColorTexture": {"index": m},
                "metallicFactor": 0,
                "roughnessFactor": 0.62,
            },
        }
    )


def store_mesh(v, n, f, mat, name, uv=None):
    v = v[:, [0, 2, 1]].copy()
    v[:, 2] *= -1
    n = n[:, [0, 2, 1]].copy()
    n[:, 2] *= -1
    attr = {
        "POSITION": attribute(v.astype("<f4"), 5126, "VEC3", True),
        "NORMAL": attribute(n.astype("<f4"), 5126, "VEC3"),
    }
    if uv is not None:
        attr["TEXCOORD_0"] = attribute(uv.astype("<f4"), 5126, "VEC2")
    ix = attribute(f.reshape(-1).astype("<u2"), 5123, "SCALAR")
    prim = {"attributes": attr, "indices": ix, "material": mat}
    if uv is not None:
        prim["extensions"] = {
            "KHR_materials_variants": {
                "mappings": [
                    {"material": 3, "variants": [0]},
                    {"material": 4, "variants": [1]},
                ]
            }
        }
    meshes.append({"name": name, "primitives": [prim]})
    nodes.append({"mesh": len(meshes) - 1, "name": name})


for i, p in enumerate(positions + ghosts):
    h = raised if i == 0 else height if i < 5 else 0.23
    name = (
        ["Başvuru", "İnceleme", "Eğitim", "Geliştirme", "Sunum"][i]
        if i < 5
        else f"Arka plan {i - 4}"
    )
    store_mesh(*mesh(p, h), 0 if i == 0 else 1 if i < 5 else 2, name)
    if i < 5:
        vs, ns, fs = plate(p, h)
        local_uv = (vs[:, :2] - np.array(p)) / TILE_SPAN + 0.5
        uv = (local_uv + [i % 3, i // 3]) / [3, 2]
        store_mesh(vs, ns, fs, 3, name + " / baskı yüzeyi", uv)
g = {
    "asset": {"version": "2.0", "generator": "CAPPIN2C"},
    "scene": 0,
    "scenes": [{"nodes": list(range(len(nodes)))}],
    "nodes": nodes,
    "meshes": meshes,
    "materials": materials,
    "images": images,
    "textures": textures,
    "samplers": [
        {"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}
    ],
    "extensionsUsed": ["KHR_materials_variants"],
    "extensions": {
        "KHR_materials_variants": {
            "variants": [{"name": "Tam adlar"}, {"name": "Numaralar"}]
        }
    },
    "buffers": [{"byteLength": len(buf)}],
    "bufferViews": views,
    "accessors": access,
}
js = json.dumps(g, separators=(",", ":")).encode()
js += b" " * (-len(js) % 4)
buf.extend(b"\0" * (-len(buf) % 4))
pack = (
    struct.pack("<4sII", b"glTF", 2, 28 + len(js) + len(buf))
    + struct.pack("<II", len(js), 0x4E4F534A)
    + js
    + struct.pack("<II", len(buf), 0x004E4942)
    + buf
)
(WORK / "Program-Petegi.glb").write_bytes(pack)
print(
    "10 rendered states, 5 UV-labelled inserts, 2 embedded texture variants. Minimum ink-to-rim clearance:",
    min(min(row) for row in clearances),
)
