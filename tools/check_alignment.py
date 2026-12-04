"""Independent CHD geometry check. Requires NumPy, Pillow and EffectCraft CLI."""

import argparse
import json
import subprocess
import tempfile
from pathlib import Path

import numpy as np
from numpy.lib.stride_tricks import sliding_window_view
from PIL import Image


DEMO = Path(__file__).resolve().parents[1] / "examples" / "CHD"


def analysis(value):
    if isinstance(value, dict):
        for child in value.values():
            yield from analysis(child)
    elif isinstance(value, list):
        for child in value:
            yield from analysis(child)
    elif isinstance(value, str):
        for line in value.splitlines():
            if line.startswith("ECS3D.analysis.v1="):
                yield json.loads(line.split("=", 1)[1])


def peak_offset(low, center, high):
    return np.clip(0.5 * (high - low) / (2 * center - low - high + 1e-9), -0.5, 0.5)


def match(left, right, x, y, u, v, radius, rx, ry):
    u, v = int(u), int(v)
    height, width = left.shape
    if min(x, u - rx, y, v - ry) < radius:
        return None
    if max(x, u + rx) >= width - radius or max(y, v + ry) >= height - radius:
        return None
    template = left[y-radius:y+radius+1, x-radius:x+radius+1].copy()
    template -= template.mean()
    if template.std() < 4:
        return None
    search = right[v-ry-radius:v+ry+radius+1, u-rx-radius:u+rx+radius+1]
    candidates = sliding_window_view(search, template.shape)
    numerator = np.einsum("ijkl,kl->ij", candidates, template)
    scores = numerator / (template.std() * template.size * np.maximum(1, candidates.std(axis=(2, 3))))
    j, i = np.unravel_index(scores.argmax(), scores.shape)
    if scores[j, i] < 0.88 or i in (0, 2*rx) or j in (0, 2*ry):
        return None
    return (u+i-rx+peak_offset(*scores[j, i-1:i+2]),
            v+j-ry+peak_offset(*scores[j-1:j+2, i]))


def independent_pairs(image):
    left, right = np.split(np.asarray(image, dtype=float), 2, axis=1)
    small_left, small_right = np.split(np.asarray(image.resize((724, 135)), dtype=float), 2, axis=1)
    for y in range(38, 510, 33):
        for x in range(190, 1260, 37):
            coarse = match(small_left, small_right, x//4, y//4, x//4, y//4, 4, 40, 4)
            if coarse is None:
                continue
            u = x + 4 * (coarse[0] - x//4)
            v = y + 4 * (coarse[1] - y//4)
            fine = match(left, right, x, y, u, v, 9, 6, 6)
            if fine is None:
                continue
            back = match(right, left, round(fine[0]), round(fine[1]), x, y, 9, 5, 5)
            if back is not None and abs(back[0]-x) <= 1 and abs(back[1]-y) <= 1:
                yield fine[0]+0.5-724, fine[1]+0.5-270, y+0.5-270


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cli", default="C:/Program Files/EffectCraft/effectcraft-cli.exe")
    parser.add_argument("--project", type=Path, default=DEMO / "CHD-Auto.ecproj")
    args = parser.parse_args()
    saved = next(analysis(json.loads(args.project.read_text(encoding="utf-8"))))
    errors = []
    with tempfile.TemporaryDirectory() as folder:
        for key in saved["keys"]:
            frame = round(key[0] * saved["fps"])
            path = Path(folder) / f"{frame}.png"
            subprocess.run([args.cli, "--project", str(DEMO / "CHD.ecproj"), "render-frame",
                            "--comp", "CHD Stereo", "--frame", str(frame), "--out", str(path)], check=True)
            angle = np.deg2rad(key[1])
            with Image.open(path) as image:
                if image.size != (2896, 540):
                    raise ValueError("Expected the original CHD stereo dimensions")
                for x, y, target in independent_pairs(image.convert("L")):
                    denominator = 1 + (key[4]*x + key[5]*y)/1448
                    corrected = (key[3]*(np.sin(angle)*x + np.cos(angle)*y) + key[2])/denominator
                    errors.append((abs(y-target), abs(corrected-target)))
    if not errors:
        raise ValueError("No independent correspondences found")
    print(f"{len(errors)} pairs. Absolute vertical error in source pixels, before / after")
    for name, values in [("mean", np.mean(errors, axis=0)), ("median", np.median(errors, axis=0)),
                         ("p95", np.percentile(errors, 95, axis=0))]:
        print(f"{name}: {values[0]:.3f} / {values[1]:.3f}")


if __name__ == "__main__":
    main()
