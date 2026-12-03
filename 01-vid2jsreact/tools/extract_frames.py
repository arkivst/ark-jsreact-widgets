#!/usr/bin/env python3
"""Extract reference frames and measure the reference video.

Outputs (all under ``ref/``):
    frames/f_0001.png   every frame of the clip (25 fps)
    contact_sheet.png   5x5 grid of evenly spaced frames
    measures.json       numbers used to fit the recreated physics

The measurements are deliberately simple and dependency-light (numpy only):
background/palette, luminance timeline + temporal spectrum (loop harmonics),
motion energy, dominant spatial period (2D autocorrelation via FFT), local
maxima count (particle estimate) and a loop-seam score.

Usage:
    python tools/extract_frames.py [--force]
"""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
REF_DIR = ROOT / "ref"
SOURCE = REF_DIR / "source.mp4"
FRAMES_DIR = REF_DIR / "frames"

MEASURE_WIDTH = 384  # analysis resolution; native is 1024x540


def ffmpeg_bin() -> str:
    """Locate ffmpeg: imageio-ffmpeg wheel first, then PATH."""
    try:
        import imageio_ffmpeg

        return imageio_ffmpeg.get_ffmpeg_exe()
    except ImportError:
        exe = shutil.which("ffmpeg")
        if not exe:
            raise SystemExit(
                "ffmpeg not found. Install it with `python -m pip install imageio-ffmpeg` "
                "or put ffmpeg on PATH."
            ) from None
        return exe


def run(cmd: list[str]) -> subprocess.CompletedProcess[bytes]:
    result = subprocess.run(cmd, capture_output=True)
    if result.returncode != 0:
        tail = result.stderr.decode("utf-8", "replace")[-1500:]
        raise SystemExit(f"command failed ({result.returncode}): {' '.join(cmd)}\n{tail}")
    return result


def probe(ffmpeg: str, path: Path) -> dict:
    """Parse stream info out of ffmpeg's banner (ffprobe ships separately)."""
    info = subprocess.run(
        [ffmpeg, "-hide_banner", "-i", str(path)], capture_output=True
    ).stderr.decode("utf-8", "replace")

    import re

    duration = re.search(r"Duration: (\d+):(\d+):([\d.]+)", info)
    video = re.search(r"Video: .*?, (\d{2,5})x(\d{2,5}).*?, ([\d.]+) fps", info)
    if not (duration and video):
        raise SystemExit("could not parse the video stream info")
    hours, minutes, seconds = duration.groups()
    total_s = int(hours) * 3600 + int(minutes) * 60 + float(seconds)
    width, height = int(video.group(1)), int(video.group(2))
    fps = float(video.group(3))
    return {
        "width": width,
        "height": height,
        "fps": fps,
        "duration_s": round(total_s, 3),
        "frames": int(round(total_s * fps)),
        "aspect": round(width / height, 4),
    }


def extract_frames(ffmpeg: str, force: bool) -> int:
    existing = sorted(FRAMES_DIR.glob("f_*.png")) if FRAMES_DIR.exists() else []
    if existing and not force:
        print(f"  up to date  {len(existing)} frames in {FRAMES_DIR.name}/")
        return len(existing)
    FRAMES_DIR.mkdir(parents=True, exist_ok=True)
    for stale in FRAMES_DIR.glob("f_*.png"):
        stale.unlink()
    run(
        [
            ffmpeg, "-hide_banner", "-loglevel", "error", "-y",
            "-i", str(SOURCE),
            "-fps_mode", "passthrough",
            str(FRAMES_DIR / "f_%04d.png"),
        ]
    )
    count = len(list(FRAMES_DIR.glob("f_*.png")))
    print(f"  extracted   {count} frames -> {FRAMES_DIR.name}/")
    return count


def build_contact_sheet(ffmpeg: str, frame_count: int) -> Path:
    """5x5 grid of 25 evenly spaced frames (one every `step` frames)."""
    sheet = REF_DIR / "contact_sheet.png"
    step = max(1, round(frame_count / 25))
    run(
        [
            ffmpeg, "-hide_banner", "-loglevel", "error", "-y",
            "-i", str(SOURCE),
            "-vf", f"select='not(mod(n\\,{step}))',scale=384:-1,tile=5x5:padding=4:color=black",
            "-frames:v", "1", "-update", "1",
            str(sheet),
        ]
    )
    print(f"  built       {sheet.name} (step={step})")
    return sheet


def decode_rgb(ffmpeg: str, width: int = MEASURE_WIDTH) -> np.ndarray:
    """Decode the whole clip to (frames, h, w, 3) uint8 at analysis resolution."""
    info = probe(ffmpeg, SOURCE)
    height = int(round(width * info["height"] / info["width"] / 2) * 2)
    raw = run(
        [
            ffmpeg, "-hide_banner", "-loglevel", "error",
            "-i", str(SOURCE),
            "-vf", f"scale={width}:{height}:flags=area",
            "-f", "rawvideo", "-pix_fmt", "rgb24", "-",
        ]
    ).stdout
    frame_bytes = width * height * 3
    usable = len(raw) // frame_bytes
    frames = np.frombuffer(raw[: usable * frame_bytes], dtype=np.uint8)
    return frames.reshape(usable, height, width, 3)


def luma(rgb: np.ndarray) -> np.ndarray:
    weights = np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
    return (rgb.astype(np.float32) / 255.0) @ weights


def palette_report(frames: np.ndarray, top: int = 8) -> dict:
    """Most common colors over the whole clip, plus the background color."""
    bits, shift = 5, 3
    flat = frames.reshape(-1, 3)
    q = flat >> shift
    keys = (q[:, 0].astype(np.uint32) << 10) | (q[:, 1].astype(np.uint32) << 5) | q[:, 2]
    values, counts = np.unique(keys, return_counts=True)
    order = np.argsort(counts)[::-1]
    total = keys.size

    entries = []
    for idx in order[: top * 3]:
        key = int(values[idx])
        members = np.flatnonzero(keys == key)
        mean_rgb = flat[members].mean(axis=0).round().astype(int)
        entries.append(
            {
                "hex": "#%02x%02x%02x" % tuple(mean_rgb),
                "share": round(float(counts[idx] / total), 5),
            }
        )
        if len(entries) >= top:
            break
    return {"background": entries[0], "top_colors": entries}


def spatial_period(luma_mean: np.ndarray) -> dict:
    """Dominant repeat distance (px) along x and y from the power spectrum."""
    signal = luma_mean - luma_mean.mean()
    spectrum = np.abs(np.fft.fftshift(np.fft.fft2(signal))) ** 2
    height, width = signal.shape
    cy, cx = height // 2, width // 2

    def peak_period(profile: np.ndarray, axis: int) -> float | None:
        if profile.size < 4:
            return None
        smoothed = np.convolve(profile, np.ones(3) / 3, mode="same")
        peak = int(np.argmax(smoothed)) + 1
        return round(axis / peak, 2)

    return {
        "period_x_px": peak_period(spectrum[cy, cx + 1 : cx + width // 2], width),
        "period_y_px": peak_period(spectrum[cy + 1 : cy + height // 2, cx], height),
    }


def count_peaks(image: np.ndarray, threshold: float) -> int:
    """Count 3x3 local maxima above `threshold` (crude particle counter)."""
    padded = np.pad(image, 1, mode="edge")
    windows = np.lib.stride_tricks.sliding_window_view(padded, (3, 3))
    is_peak = (image >= windows.max(axis=(2, 3)) - 1e-6) & (image > threshold)
    return int(is_peak.sum())


def measure(ffmpeg: str) -> dict:
    frames = decode_rgb(ffmpeg)
    frame_luma = luma(frames)
    palette = palette_report(frames)
    del frames

    flat_luma = frame_luma.reshape(len(frame_luma), -1)
    timeline = flat_luma.mean(axis=1)
    peaks_timeline = flat_luma.max(axis=1)
    diffs = np.abs(np.diff(frame_luma, axis=0)).reshape(len(frame_luma) - 1, -1).mean(axis=1)
    del flat_luma

    mean_frame = frame_luma.mean(axis=0)
    threshold = float(mean_frame.min() + 0.45 * (mean_frame.max() - mean_frame.min()))
    peaks = count_peaks(mean_frame, threshold)
    area = mean_frame.size

    centered = timeline - timeline.mean()
    spectrum = np.abs(np.fft.rfft(centered))
    freqs = np.fft.rfftfreq(len(centered), d=1.0 / len(centered))
    order = np.argsort(spectrum[1:])[::-1][:4] + 1

    last = len(frame_luma) - 1

    def dist(a: int, b: int) -> float:
        return round(float(np.abs(frame_luma[a] - frame_luma[b]).mean()), 5)

    neighbour = round(float(diffs.mean()), 5)
    return {
        "analysis_size": [int(frame_luma.shape[2]), int(frame_luma.shape[1])],
        "decoded_frames": int(len(frame_luma)),
        "timeline_mean_luma": [round(float(v), 5) for v in timeline],
        "timeline_max_luma": [round(float(v), 5) for v in peaks_timeline],
        "temporal_spectrum_cycles_per_loop": [
            {"cycles": round(float(freqs[i]), 2), "magnitude": round(float(spectrum[i]), 3)}
            for i in order
        ],
        "motion_mean_abs_diff": neighbour,
        "motion_max_abs_diff": round(float(diffs.max()), 5),
        "mean_frame_threshold": round(threshold, 4),
        "local_maxima_count": peaks,
        "bright_area_share": round(float((mean_frame > threshold).sum()) / area, 5),
        "estimated_spacing_px": round(float(np.sqrt(area / peaks)), 2) if peaks else None,
        "spatial": spatial_period(mean_frame),
        "loop_seam": {
            "f0_vs_flast": dist(0, last),
            "f0_vs_mid": dist(0, last // 2),
            "neighbour_typical": neighbour,
        },
        "palette": palette,
    }


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--force", action="store_true", help="re-extract frames")
    args = parser.parse_args(argv)

    if not SOURCE.exists():
        raise SystemExit(f"missing {SOURCE}; run tools/scrape_vecteezy.py first")

    ffmpeg = ffmpeg_bin()
    info = probe(ffmpeg, SOURCE)
    print(f"source      {info['width']}x{info['height']} @ {info['fps']} fps, "
          f"{info['duration_s']}s ({info['frames']} frames)")

    frame_count = extract_frames(ffmpeg, args.force)
    sheet = build_contact_sheet(ffmpeg, frame_count)

    print("  measuring   (numpy)")
    data = {"stream": info, "contact_sheet": sheet.name, **measure(ffmpeg)}
    out = REF_DIR / "measures.json"
    out.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")

    print(f"  wrote       {out.name}")
    print(f"  background  {data['palette']['background']['hex']}")
    print(f"  palette     {', '.join(c['hex'] for c in data['palette']['top_colors'][:6])}")
    print(f"  peaks       {data['local_maxima_count']} "
          f"(spacing ~{data['estimated_spacing_px']}px, "
          f"period_x {data['spatial']['period_x_px']}px)")
    print(f"  loop seam   f0 vs flast = {data['loop_seam']['f0_vs_flast']} "
          f"(neighbour {data['loop_seam']['neighbour_typical']})")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
