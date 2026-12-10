"""Validate glTF binary alignment, triangle indices, normal lengths and position bounds."""

import argparse
import json
import struct
from pathlib import Path

import numpy as np


def check(path):
    raw = path.read_bytes()
    magic, version, length, json_length, json_tag = struct.unpack_from("<4sIII4s", raw)
    assert (magic, version, length, json_tag) == (b"glTF", 2, len(raw), b"JSON")
    doc = json.loads(raw[20 : 20 + json_length])
    bin_length, bin_tag = struct.unpack_from("<I4s", raw, 20 + json_length)
    binary = raw[28 + json_length :]
    assert (
        bin_tag == b"BIN\0"
        and len(binary) == bin_length == doc["buffers"][0]["byteLength"]
    )

    def array(accessor_id):
        accessor = doc["accessors"][accessor_id]
        view = doc["bufferViews"][accessor["bufferView"]]
        offset = view.get("byteOffset", 0) + accessor.get("byteOffset", 0)
        assert offset % 4 == 0 and offset + view["byteLength"] <= len(binary)
        dims = {"SCALAR": 1, "VEC3": 3}[accessor["type"]]
        data = np.frombuffer(
            binary,
            {5123: "<u2", 5125: "<u4", 5126: "<f4"}[accessor["componentType"]],
            accessor["count"] * dims,
            offset,
        ).reshape(-1, dims)
        assert data.nbytes == view["byteLength"] and np.isfinite(data).all()
        if "min" in accessor:
            assert np.allclose(data.min(axis=0), accessor["min"])
            assert np.allclose(data.max(axis=0), accessor["max"])
        return data

    triangle_count = 0
    minimum = np.full(3, np.inf)
    maximum = -minimum
    primitives = [p for mesh in doc["meshes"] for p in mesh["primitives"]]
    for primitive in primitives:
        assert primitive["mode"] == 4 and primitive["material"] in range(
            len(doc["materials"])
        )
        position = array(primitive["attributes"]["POSITION"])
        normals = array(primitive["attributes"]["NORMAL"])
        indices = array(primitive["indices"])
        assert len(indices) % 3 == 0 and 0 <= indices.min() <= indices.max() < len(
            position
        )
        assert len(normals) == len(position) and np.allclose(
            np.linalg.norm(normals, axis=1), 1, atol=0.002
        )
        minimum = np.minimum(minimum, position.min(axis=0))
        maximum = np.maximum(maximum, position.max(axis=0))
        triangle_count += len(indices) // 3
    assert len([n for n in doc["nodes"] if "translation" in n]) == 5
    assert len(doc["meshes"]) == 5
    print(
        f"{path.name} validated: {triangle_count:,} triangles, {len(doc['materials'])} materials, "
        f"glTF Y-up bounds {minimum.round(3).tolist()} to {maximum.round(3).tolist()}"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "file", type=Path, default=Path(__file__).with_name("kart.glb"), nargs="?"
    )
    check(parser.parse_args().file)
