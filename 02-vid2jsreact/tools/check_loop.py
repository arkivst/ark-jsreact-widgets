#!/usr/bin/env python3
"""Check that the rendered loop is seamless.

Compares consecutive frame pairs with the wrap-around pair (last -> first): a
well-formed loop differs across the seam by roughly the same amount as between
any two neighbours, whereas a broken loop shows a spike.

Usage:
    python tools/check_loop.py [--dir out/frames]
"""

from __future__ import annotations

import argparse
import subprocess
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))

from extract_frames import ffmpeg_bin  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]


def load_gray(ffmpeg: str, path: Path, width: int = 256) -> np.ndarray:
    raw = subprocess.run(
        [ffmpeg, "-hide_banner", "-loglevel", "error", "-i", str(path),
         "-vf", f"scale={width}:-2", "-f", "rawvideo", "-pix_fmt", "gray", "-"],
        capture_output=True,
    ).stdout
    return np.frombuffer(raw, np.uint8).astype(np.float32)


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dir", default=str(ROOT / "out" / "frames"))
    args = parser.parse_args(argv)

    frames = sorted(Path(args.dir).glob("f_*.png"))
    if len(frames) < 3:
        raise SystemExit(f"need at least 3 frames in {args.dir}")

    ffmpeg = ffmpeg_bin()
    first = load_gray(ffmpeg, frames[0])
    previous = first
    diffs = []
    for path in frames[1:]:
        current = load_gray(ffmpeg, path)
        diffs.append(float(np.abs(current - previous).mean()))
        previous = current

    seam = float(np.abs(previous - first).mean())
    typical = float(np.median(diffs))
    ratio = seam / typical if typical else float("inf")

    print(f"frames        {len(frames)}")
    print(f"neighbour     median {typical:.2f}, max {max(diffs):.2f}")
    print(f"seam (last->first) {seam:.2f}")
    print(f"ratio         {ratio:.2f} (>1.6 = visible jump)")
    return 0 if ratio < 1.6 else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
