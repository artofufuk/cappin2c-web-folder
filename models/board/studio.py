"""Build the studio matte and shallow focal falloff for the six journey stills."""

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

PAPER = (247, 247, 243)


def camera_pixels(points, camera, width, height):
    relative = points - np.asarray(camera["eye"])
    depth = relative @ camera["forward"]
    x = (relative @ camera["right"]) / depth * camera["scale"][0] + camera["offset"][0]
    y = (relative @ camera["up"]) / depth * camera["scale"][1] + camera["offset"][1]
    return np.stack([(x + 1) * 0.5 * width, (1 - y) * 0.5 * height], axis=-1)


def shadow_mask(vertices, triangles, camera, w, h):
    # Union projected physical faces on the ground. A convex hull would close
    # real holes and introduce a floating rectangle under an irregular mesh.
    points = vertices[:, :3].copy()
    floor = points[triangles.ravel(), 2].min()
    height = points[:, 2] - floor + 0.030
    points[:, 0] += 0.21 * height
    points[:, 1] -= 0.24 * height
    points[:, 2] = floor - 0.012
    pixel = np.rint(camera_pixels(points, camera, w, h)).astype(int)
    matte = Image.new("L", (w, h), 0)
    draw = ImageDraw.Draw(matte)
    for face in pixel[triangles]:
        draw.polygon([tuple(point) for point in face], fill=255)
    return matte


def studio_image(rgba, vertices, triangles, pose, focus_depth):
    w, h = rgba.size
    index = pose["index"]
    paper = Image.new("RGB", (w, h), PAPER)
    if index >= 1:
        mask = shadow_mask(vertices, triangles, pose["camera"], w, h)
        # Small contact shadow and large studio-source penumbra share one
        # geometric silhouette. At drawing and footprint stages the depth is
        # limited, so the material parts appear to rise gradually off the paper.
        strength = [0.0, 0.035, 0.045, 0.065, 0.125, 0.14][index]
        contact = (
            np.asarray(mask.filter(ImageFilter.GaussianBlur(3.5)), dtype=np.float32)
            * strength
        )
        softness = (
            np.asarray(mask.filter(ImageFilter.GaussianBlur(14)), dtype=np.float32)
            * strength
            * 0.70
        )
        aggregate = Image.fromarray(np.uint8(np.clip(contact + softness, 0, 255)))
        paper.paste((61, 63, 64), mask=aggregate)
    paper.paste(rgba.convert("RGB"), mask=rgba.getchannel("A"))
    if focus_depth is not None:
        # The actual fragment shader measures distance to the focal plane in
        # view space. Fractional CoC preserves detailed pads at the focus.
        paper = Image.composite(
            paper.filter(ImageFilter.GaussianBlur(1.7 if index > 3 else 1.2)),
            paper,
            focus_depth,
        )
    return paper
