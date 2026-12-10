"""Render the actual website geometry and GLSL to portable WebP covers.

Requires Node.js, NumPy, Pillow and a system EGL/OpenGL ES implementation.
Set CAPP_EGL and CAPP_GLES to shared-library paths to override detection.
"""

import argparse
import ctypes as ct
import ctypes.util
import json
import os
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image
from studio import studio_image
from export import HERE, scene_data


def load_libraries():
    egl_name = os.environ.get("CAPP_EGL") or ctypes.util.find_library("EGL")
    es_name = os.environ.get("CAPP_GLES") or ctypes.util.find_library("GLESv2")
    if not egl_name or not es_name:
        raise RuntimeError("No EGL/GLES library found. Set CAPP_EGL and CAPP_GLES.")
    return ct.CDLL(egl_name), ct.CDLL(es_name)


UInt, Int, Ptr, Float, Cstr = ct.c_uint, ct.c_int, ct.c_void_p, ct.c_float, ct.c_char_p
PInt = ct.POINTER(Int)


def call(lib, name, result, signature, *values):
    function = getattr(lib, name)
    function.restype = result
    function.argtypes = signature
    return function(*values)


def attribute_list(*attrs):
    return (Int * (len(attrs) + 1))(*attrs, 0x3038)


class Renderer:
    def __init__(self, folder, w, h, vertices, faces):
        self.egl, self.es = load_libraries()
        display = call(self.egl, "eglGetDisplay", Ptr, [Ptr], None)
        if not call(
            self.egl, "eglInitialize", UInt, [Ptr, PInt, PInt], display, None, None
        ):
            raise RuntimeError(
                "Could not open an offscreen EGL display. On Linux try EGL_PLATFORM=surfaceless."
            )
        config, count = Ptr(), Int()
        attrs = attribute_list(
            0x3033, 1, 0x3040, 4, 0x3024, 8, 0x3023, 8, 0x3022, 8, 0x3021, 8, 0x3025, 16
        )
        assert (
            call(
                self.egl,
                "eglChooseConfig",
                UInt,
                [Ptr, PInt, ct.POINTER(Ptr), Int, PInt],
                display,
                attrs,
                ct.byref(config),
                1,
                ct.byref(count),
            )
            and count.value
        )
        surface = call(
            self.egl,
            "eglCreatePbufferSurface",
            Ptr,
            [Ptr, Ptr, PInt],
            display,
            config,
            attribute_list(0x3057, w, 0x3056, h),
        )
        context = call(
            self.egl,
            "eglCreateContext",
            Ptr,
            [Ptr, Ptr, Ptr, PInt],
            display,
            config,
            None,
            attribute_list(0x3098, 2),
        )
        assert call(
            self.egl,
            "eglMakeCurrent",
            UInt,
            [Ptr, Ptr, Ptr, Ptr],
            display,
            surface,
            surface,
            context,
        )
        self.program = self.gl("CreateProgram", UInt, [])
        self.compile(folder / "board.vert", 0x8B31)
        self.compile(folder / "board.frag", 0x8B30)
        self.gl("LinkProgram", None, [UInt], self.program)
        linked = Int()
        self.gl(
            "GetProgramiv",
            None,
            [UInt, UInt, PInt],
            self.program,
            0x8B82,
            ct.byref(linked),
        )
        if not linked.value:
            log = ct.create_string_buffer(16384)
            self.gl(
                "GetProgramInfoLog",
                None,
                [UInt, Int, Ptr, Ptr],
                self.program,
                len(log),
                None,
                log,
            )
            raise RuntimeError(log.value.decode())
        self.gl("UseProgram", None, [UInt], self.program)
        self.buffer(0x8892, vertices)
        self.buffer(0x8893, faces)
        self.count = faces.size
        self.gl("Enable", None, [UInt], 0x0B71)
        self.gl("ClearColor", None, [Float] * 4, 0, 0, 0, 0)

    def gl(self, name, result, signature, *args):
        return call(self.es, "gl" + name, result, signature, *args)

    def compile(self, path, stage):
        shader = self.gl("CreateShader", UInt, [UInt], stage)
        source = Cstr(path.read_bytes())
        self.gl(
            "ShaderSource",
            None,
            [UInt, Int, ct.POINTER(Cstr), PInt],
            shader,
            1,
            ct.byref(source),
            None,
        )
        self.gl("CompileShader", None, [UInt], shader)
        flag = Int()
        self.gl("GetShaderiv", None, [UInt, UInt, PInt], shader, 0x8B81, ct.byref(flag))
        if not flag.value:
            log = ct.create_string_buffer(16384)
            self.gl(
                "GetShaderInfoLog",
                None,
                [UInt, Int, Ptr, Ptr],
                shader,
                len(log),
                None,
                log,
            )
            raise RuntimeError(log.value.decode())
        self.gl("AttachShader", None, [UInt, UInt], self.program, shader)

    def buffer(self, target, array):
        handle = UInt()
        self.gl("GenBuffers", None, [Int, ct.POINTER(UInt)], 1, ct.byref(handle))
        self.gl("BindBuffer", None, [UInt, UInt], target, handle)
        self.gl(
            "BufferData",
            None,
            [UInt, ct.c_ssize_t, Ptr, UInt],
            target,
            array.nbytes,
            array.ctypes.data,
            0x88E4,
        )

    def attribute(self, name, dimension, offset):
        loc = self.gl(
            "GetAttribLocation", Int, [UInt, Cstr], self.program, name.encode()
        )
        if loc < 0:
            raise RuntimeError(f"Missing shader attribute {name}")
        self.gl("EnableVertexAttribArray", None, [UInt], loc)
        self.gl(
            "VertexAttribPointer",
            None,
            [UInt, Int, UInt, ct.c_ubyte, Int, Ptr],
            loc,
            dimension,
            0x1406,
            0,
            40,
            offset,
        )

    def uniform(self, name, value):
        loc = self.gl(
            "GetUniformLocation", Int, [UInt, Cstr], self.program, name.encode()
        )
        if loc < 0:
            return
        values = value if isinstance(value, (list, tuple)) else [value]
        self.gl(
            f"Uniform{len(values)}f", None, [Int] + [Float] * len(values), loc, *values
        )

    def draw(self, w, h):
        self.gl("Viewport", None, [Int] * 4, 0, 0, w, h)
        self.gl("Clear", None, [UInt], 0x4100)
        self.gl(
            "DrawElements", None, [UInt, Int, UInt, Ptr], 4, self.count, 0x1405, None
        )
        image = np.empty((h, w, 4), np.uint8)
        self.gl(
            "ReadPixels",
            None,
            [Int, Int, Int, Int, UInt, UInt, Ptr],
            0,
            0,
            w,
            h,
            0x1908,
            0x1401,
            image.ctypes.data,
        )
        error = self.gl("GetError", UInt, [])
        assert not error, hex(error)
        return Image.fromarray(image[::-1])


def configure_mesh(renderer):
    for name, dimension, offset in [
        ("aPosition", 3, 0),
        ("aNormal", 3, 12),
        ("aColor", 3, 24),
        ("aFeature", 1, 36),
    ]:
        renderer.attribute(name, dimension, offset)


def configure_view(renderer, pose, anchors):
    camera = pose["camera"]
    for key in ("eye", "right", "up", "forward", "scale", "offset"):
        renderer.uniform("u" + key.capitalize(), camera[key])
    stage = pose["index"]
    point = np.asarray(anchors[stage - 1]) if stage else np.array([0.0, 0.0, 0.13])
    focal_depth = float(np.dot(point - camera["eye"], camera["forward"]))
    renderer.uniform("uProgress", stage)
    renderer.uniform("uActive", stage)
    renderer.uniform("uFocus", focal_depth)
    renderer.uniform("uDepthPass", 0)


def render(scene, output, samples, selected_frames=None):
    output.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as temporary:
        directory = Path(temporary)
        vertices, faces, anchors = scene_data(scene, directory)
        poses = [
            p
            for p in json.loads((directory / "cameras.json").read_text())
            if p["mode"] == "hero"
        ]
        if selected_frames:
            poses = [pose for pose in poses if pose["index"] + 1 in selected_frames]
        driver = Renderer(
            directory,
            max(p["w"] for p in poses) * samples,
            max(p["h"] for p in poses) * samples,
            vertices,
            faces,
        )
        configure_mesh(driver)
        for pose in poses:
            w, h = pose["w"] * samples, pose["h"] * samples
            configure_view(driver, pose, anchors)
            layer = driver.draw(w, h)
            box = layer.getchannel("A").getbbox()
            if not box:
                raise ValueError("Camera contains no model.")
            stage = pose["index"]
            if not (
                0.495 * w < box[0]
                and box[2] < 0.977 * w
                and 0.072 * h < box[1]
                and box[3] < 0.928 * h
            ):
                raise ValueError(
                    f"Stage {stage} exceeds the art margin: {box} of {w} × {h}"
                )
            depth = None
            if stage > 0:
                driver.uniform("uDepthPass", 1)
                depth = driver.draw(w, h).getchannel("R")
            if samples != 1:
                layer = layer.resize((pose["w"], pose["h"]), Image.Resampling.LANCZOS)
                if depth is not None:
                    depth = depth.resize(layer.size, Image.Resampling.LANCZOS)
            birth = np.floor(vertices[faces[:, 0], 9] / 8 + 0.001).astype(int)
            physical_faces = faces[(birth >= 1) & (birth <= stage)]
            image = studio_image(layer, vertices, physical_faces, pose, depth)
            target = output / f"asama-{pose['index'] + 1}.webp"
            temporary_file = target.with_suffix(".tmp")
            image.save(temporary_file, format="WEBP", quality=90, method=6)
            temporary_file.replace(target)
            print(
                f"{target.name}: {image.width} × {image.height}, {target.stat().st_size:,} bytes "
                f"(model bounds at {samples}×: {box})",
                flush=True,
            )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--scene",
        type=Path,
        default=HERE.parents[1] / "assets/scripts/circuit-board.js",
    )
    parser.add_argument(
        "--output", type=Path, default=HERE.parents[1] / "assets/images/journey"
    )
    parser.add_argument("--samples", type=int, default=2, choices=[1, 2])
    parser.add_argument(
        "--frames",
        type=int,
        nargs="+",
        choices=range(1, 7),
        help="render specific numbered covers",
    )
    args = parser.parse_args()
    render(args.scene, args.output, args.samples, args.frames)
