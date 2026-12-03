#!/usr/bin/env python3
"""Compare the recreated render with the reference clip, metric by metric.

Both sides are decoded to 512 px wide RGB and passed through the *same*
measurements from ``analyze_network.py`` (cyan/ember masks, globe centre and
radius, node peaks, colour percentiles, temporal harmonics), so the columns are
directly comparable.

Usage:
    python tools/compare_stats.py [--step 5]
"""

from __future__ import annotations

import argparse
import subprocess
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))

from analyze_network import (  # noqa: E402
    box_blur,
    circle_stats,
    count_peaks,
    cyan_mask,
    ember_mask,
    hex_of,
    temporal_top,
)
from extract_frames import REF_DIR, ffmpeg_bin  # noqa: E402

OUT_FRAMES = Path(__file__).resolve().parents[1] / "out" / "frames"
WIDTH, HEIGHT = 512, 288


def decode_pattern(ffmpeg: str, pattern: Path, step: int) -> np.ndarray:
    raw = subprocess.run(
        [
            ffmpeg, "-hide_banner", "-loglevel", "error",
            "-start_number", "1", "-i", str(pattern),
            "-vf", f"select=not(mod(n\\,{step})),scale={WIDTH}:{HEIGHT}:flags=area",
            "-f", "rawvideo", "-pix_fmt", "rgb24", "-",
        ],
        capture_output=True,
    )
    if not raw.stdout:
        raise SystemExit(f"no frames decoded from {pattern}: {raw.stderr[-400:]!r}")
    frame_bytes = WIDTH * HEIGHT * 3
    count = len(raw.stdout) // frame_bytes
    return np.frombuffer(raw.stdout[: count * frame_bytes], np.uint8).reshape(
        count, HEIGHT, WIDTH, 3
    )


def summarise(frames: np.ndarray) -> dict:
    cyan = cyan_mask(frames)
    ember = ember_mask(frames)

    geometry = [circle_stats(frame) for frame in cyan]
    cx = np.array([g["cx"] for g in geometry], dtype=np.float64)
    cy = np.array([g["cy"] for g in geometry], dtype=np.float64)
    radius = np.array([g["r"] for g in geometry], dtype=np.float64)

    cyan_flat = cyan.ravel()
    ember_flat = ember.ravel()
    rgb_flat = frames.reshape(-1, 3).astype(np.float32)
    cyan_bright = rgb_flat[cyan_flat >= np.percentile(cyan_flat[cyan_flat > 0.02], 99)]
    ember_bright = rgb_flat[ember_flat >= np.percentile(ember_flat[ember_flat > 0.02], 99)]

    mean_cyan = cyan.mean(axis=0)
    high_pass = mean_cyan - box_blur(mean_cyan, 6)
    threshold = float(np.percentile(high_pass, 99.4))
    nodes = count_peaks(high_pass, threshold)
    node_area = int((high_pass > threshold).sum())
    node_radius = float(np.sqrt(node_area / max(nodes, 1) / np.pi))

    cyan_mass = cyan.sum(axis=(1, 2))
    ember_mass = ember.sum(axis=(1, 2))

    return {
        "centre_x": round(float(np.mean(cx)), 4),
        "centre_y": round(float(np.mean(cy)), 4),
        "radius_of_height": round(float(np.mean(radius)), 4),
        "drift_x_px": round(float(np.ptp(cx)) * 1024, 1),
        "cyan_mean": round(float(cyan.mean()), 5),
        "ember_mean": round(float(ember.mean()), 5),
        "ember_share": round(
            float(ember.sum() / max(cyan.sum() + ember.sum(), 1e-6)), 4
        ),
        "cyan_bright_hex": hex_of(cyan_bright.mean(axis=0)),
        "ember_bright_hex": hex_of(ember_bright.mean(axis=0)),
        "nodes": nodes,
        "node_blob_px": round(node_radius * 1024 / WIDTH, 2),
        "cyan_cycles": [h["cycles"] for h in temporal_top(cyan_mass, 3)],
        "ember_cycles": [h["cycles"] for h in temporal_top(ember_mass, 3)],
    }


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--step", type=int, default=5, help="sample every Nth frame")
    args = parser.parse_args(argv)

    ffmpeg = ffmpeg_bin()
    reference = summarise(decode_pattern(ffmpeg, REF_DIR / "frames" / "f_%04d.png", args.step))
    if not (OUT_FRAMES / "f_0001.png").exists():
        raise SystemExit("no out/frames yet; run tools/capture.py first")
    recreated = summarise(decode_pattern(ffmpeg, OUT_FRAMES / "f_%04d.png", args.step))

    keys = list(reference.keys())
    width = max(len(k) for k in keys) + 2
    print(f"{'metric'.ljust(width)}{'reference':>16}{'render':>16}")
    print("-" * (width + 32))
    for key in keys:
        print(f"{key.ljust(width)}{str(reference[key]):>16}{str(recreated[key]):>16}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
