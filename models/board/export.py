"""Export the shared stage-tagged PCB mesh as a glTF 2.0 binary file."""

from pathlib import Path
import argparse
import json
import struct
import subprocess
import tempfile
import numpy as np

HERE = Path(__file__).resolve().parent
NUMBERS = {5123: "<u2", 5125: "<u4", 5126: "<f4"}


def scene_data(scene, output):
    subprocess.run(
        ["node", str(HERE / "extract.cjs"), str(scene), str(output)], check=True
    )
    vertex = np.fromfile(output / "vertices.bin", "<f4").reshape(-1, 10)
    face = np.fromfile(output / "indices.bin", "<u4").reshape(-1, 3)
    anchors = json.loads((output / "anchors.json").read_text())
    assert (
        len(vertex)
        and len(face)
        and face.max() < len(vertex)
        and np.isfinite(vertex).all()
    )
    return vertex, face, anchors


def model_binary(vertices, faces, anchors, up_axis):
    document = {
        "asset": {"version": "2.0", "generator": "CAPPIN2C PCB model exporter"},
        "scene": 0,
        "scenes": [{"name": "CAPPIN2C", "nodes": [0]}],
        "nodes": [{"name": "C2 ölçüm kartı"}],
        "meshes": [],
        "bufferViews": [],
        "accessors": [],
        "materials": [],
    }
    data = bytearray()

    def accessor(values, component, shape, target, bounds=False):
        array = np.asarray(values, dtype=NUMBERS[component], order="C")
        data.extend(b"\0" * (-len(data) % 4))
        document["bufferViews"].append(
            {
                "buffer": 0,
                "byteOffset": len(data),
                "byteLength": array.nbytes,
                "target": target,
            }
        )
        entry = {
            "bufferView": len(document["bufferViews"]) - 1,
            "componentType": component,
            "count": len(array),
            "type": shape,
        }
        if bounds:
            entry["min"] = array.min(axis=0).tolist()
            entry["max"] = array.max(axis=0).tolist()
        document["accessors"].append(entry)
        data.extend(array.tobytes())
        return len(document["accessors"]) - 1

    def oriented(array):
        if up_axis == "Y":
            return np.asarray(array)
        return np.stack([array[..., 0], array[..., 2], -array[..., 1]], axis=-1)

    feature = np.rint(vertices[:, 9]).astype(int)
    face_birth = feature[faces[:, 0]] // 8
    faces = faces[(face_birth >= 1) & (face_birth <= 5)]
    if not len(faces):
        raise ValueError("The mesh contains no physical PCB parts.")
    positions = oriented(vertices[:, :3])
    normals = oriented(vertices[:, 3:6])
    stages = [
        "Başvuru | İhtiyacı tanımla",
        "İnceleme | Şemayı kur",
        "Eğitim | Yolları çiz",
        "Geliştirme | Kartı üret",
        "Sunum | Ölç ve doğrula",
    ]
    children = []
    for stage, anchor in enumerate(anchors):
        children.append(len(document["nodes"]))
        document["nodes"].append(
            {
                "name": stages[stage],
                "translation": oriented(np.asarray(anchor)).tolist(),
            }
        )
    document["nodes"][0]["children"] = children
    color = vertices[:, 6:9]
    # The mesh generator writes a single surface color for every triangle.
    face_color = color[faces[:, 0]]
    if not np.allclose(face_color, color[faces[:, 1]]) or not np.allclose(
        face_color, color[faces[:, 2]]
    ):
        raise ValueError(
            "Mesh contains color gradients. Explicit glTF vertex colors are needed."
        )
    palette, material_indices = np.unique(face_color, return_inverse=True, axis=0)
    for number, rgb in enumerate(palette):
        material_name, metallic, roughness = surface(rgb)
        document["materials"].append(
            {
                "name": material_name,
                "doubleSided": True,
                "pbrMetallicRoughness": {
                    "baseColorFactor": [*map(float, rgb), 1.0],
                    "metallicFactor": metallic,
                    "roughnessFactor": roughness,
                },
            }
        )
    layers = [
        "Taşıyıcı ve montaj delikleri",
        "Ayak izleri",
        "Devre yolları",
        "Bileşen montajı",
        "Son işlemler",
    ]
    birth = feature[faces[:, 0]] // 8
    for stage, name in enumerate(layers, start=1):
        if not np.any(birth == stage):
            continue
        mesh = {"name": name, "primitives": []}
        children.append(len(document["nodes"]))
        document["nodes"].append(
            {"name": name, "mesh": len(document["meshes"]), "extras": {"asama": stage}}
        )
        document["meshes"].append(mesh)
        for number in np.unique(material_indices[birth == stage]):
            subset = faces[(material_indices == number) & (birth == stage)]
            indices, remapped = np.unique(subset.ravel(), return_inverse=True)
            attributes = {
                "POSITION": accessor(positions[indices], 5126, "VEC3", 34962, True),
                "NORMAL": accessor(normals[indices], 5126, "VEC3", 34962),
            }
            element = accessor(
                remapped, 5123 if len(indices) <= 65536 else 5125, "SCALAR", 34963
            )
            mesh["primitives"].append(
                {
                    "attributes": attributes,
                    "indices": element,
                    "material": int(number),
                    "mode": 4,
                }
            )
    data.extend(b"\0" * (-len(data) % 4))
    document["buffers"] = [{"byteLength": len(data)}]
    metadata = json.dumps(document, ensure_ascii=False, separators=(",", ":")).encode()
    metadata += b" " * (-len(metadata) % 4)
    total = 12 + 8 + len(metadata) + 8 + len(data)
    return b"".join(
        [
            struct.pack("<4sII", b"glTF", 2, total),
            struct.pack("<I4s", len(metadata), b"JSON"),
            metadata,
            struct.pack("<I4s", len(data), b"BIN\0"),
            data,
        ]
    )


def surface(rgb):
    palette = {
        (0.702, 0.704, 0.672): ("Üst lehim maskesi", 0.18, 0.39),
        (0.145, 0.151, 0.153): ("Alt lehim maskesi", 0.16, 0.46),
        (0.228, 0.239, 0.243): ("FR-4 laminat", 0.04, 0.78),
        (0.66, 0.70, 0.72): ("Fırçalanmış çelik", 0.85, 0.30),
        (0.40, 0.43, 0.45): ("Kalay lehim", 0.82, 0.33),
        (0.525, 0.538, 0.545): ("Gümüş temas yüzeyi", 0.87, 0.28),
        (0.263, 0.276, 0.282): ("Kaplamalı iletken", 0.77, 0.39),
        (0.067, 0.073, 0.078): ("Entegre kalıbı", 0.05, 0.51),
        (0.122, 0.130, 0.138): ("Grafit gövde", 0.07, 0.56),
        (0.275, 0.287, 0.293): ("Serigrafi", 0.0, 0.58),
        (0.414, 0.411, 0.390): ("Seramik", 0.06, 0.45),
        (0.215, 0.224, 0.228): ("LED kılıfı", 0.11, 0.30),
        (0.336, 0.353, 0.360): ("Maskeli iletken", 0.38, 0.36),
        (0.442, 0.457, 0.460): ("İletken kenarı", 0.22, 0.48),
        (0.25, 0.27, 0.29): ("İşlemci baskısı", 0.03, 0.53),
        (0.19, 0.21, 0.22): ("Parti kodu", 0.03, 0.53),
        (0.20, 0.25, 0.28): ("Kristal baskısı", 0.04, 0.53),
    }
    key = tuple(round(float(channel), 3) for channel in rgb)
    return palette.get(key, ("Bileşen kaplaması", 0.32, 0.43))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--scene",
        type=Path,
        default=HERE.parents[1] / "assets/scripts/circuit-board.js",
    )
    parser.add_argument("--output", type=Path, default=HERE / "kart.glb")
    parser.add_argument("--up", choices=["Y", "Z"], default="Z")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as temporary:
        vertices, faces, anchors = scene_data(args.scene, Path(temporary))
        args.output.write_bytes(model_binary(vertices, faces, anchors, args.up))
    print(f"{args.output}: {len(vertices):,} vertices, {len(faces):,} triangles")
