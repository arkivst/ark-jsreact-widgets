#!/usr/bin/env python3
"""Compare the recreated render with the reference clip, metric by metric.

Both sides are decoded to 384 px wide RGB and passed through the same
measurements used in ``analyze_wave.py`` (tealness map, band placement, dot
peaks/radius, ridge amplitude), so the numbers are directly comparable.

Usage:
    python tools/compare_stats.py [--step 10]
"""

from __future__ import annotations

import argparse
import subprocess
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))

from analyze_wave import (  # noqa: E402
    band_placement,
    band_slice,
    dot_stats,
    ridge_rows,
    ridge_spectrum,
    tealness,
)
from extract_frames import REF_DIR, ffmpeg_bin  # noqa: E402

OUT_FRAMES = Path(__file__).resolve().parents[1] / "out" / "frames"
WIDTH = 384
HEIGHT = 202  # 384 * 540/1024 rounded to even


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
    teal = tealness(frames)
    band = teal[:, band_slice(teal.shape[1])]
    ridge = ridge_rows(band)
    placement = band_placement(teal)
    dots = dot_stats(frames, teal)
    wave = ridge_spectrum(ridge)
    scale = 1024 / WIDTH
    return {
        "peak_row": placement["peak_row_fraction"],
        "centroid_row": placement["centroid_row_fraction"],
        "p10_row": placement["p10_row_fraction"],
        "p90_row": placement["p90_row_fraction"],
        "p99_row": placement["p99_row_fraction"],
        "lit_share": dots["lit_pixel_share"],
        "peaks": dots["peak_count"],
        "blob_radius_px": round(dots["mean_blob_radius_px"] * scale, 2),
        "bright_hex": dots["brightest_hex"],
        "mid_hex": dots["mid_hex"],
        "ridge_amp_px": round(float(np.nanstd(ridge)) * scale, 2),
        "wavelength_px": wave["wavelength_px"],
        "cycles_per_loop": wave["cycles_per_loop"],
        "mean_teal": dots["teal_mean"],
    }


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--step", type=int, default=10, help="sample every Nth frame")
    args = parser.parse_args(argv)

    ffmpeg = ffmpeg_bin()
    reference = summarise(decode_pattern(ffmpeg, REF_DIR / "frames" / "f_%04d.png", args.step))
    if not (OUT_FRAMES / "f_0001.png").exists():
        raise SystemExit("no out/frames yet; run tools/capture.py first")
    recreated = summarise(decode_pattern(ffmpeg, OUT_FRAMES / "f_%04d.png", args.step))

    keys = list(reference.keys())
    width = max(len(k) for k in keys) + 2
    print(f"{'metric'.ljust(width)}{'reference':>14}{'render':>14}")
    print("-" * (width + 28))
    for key in keys:
        print(f"{key.ljust(width)}{str(reference[key]):>14}{str(recreated[key]):>14}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
