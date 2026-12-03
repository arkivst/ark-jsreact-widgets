#!/usr/bin/env python3
"""Measure the network-sphere clip: geometry, palette, motion, loop harmonics.

The clip is a cyan wireframe globe with an orange ember core inside a dark,
out-of-focus "server corridor".  Both colours are separated with simple channel
differences, which ignore the neutral-gray Vecteezy watermark:

    cyan   = min(G, B) - R          (the net, the fibres, the blue bokeh)
    ember  = R - B                  (the orange core and the orange bokeh)

Written to ``ref/network_fit.json``:
* sphere centre / radius per frame (cyan mass moments in the central window)
* radial cyan density profile (limb brightening, where the net ends)
* cyan/ember colour percentiles and mass timelines + temporal spectrum
* node (local maximum) count and blob radius, which size the point cloud
* loop-seam score for the reference itself

Usage:
    python tools/analyze_network.py
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))

from extract_frames import REF_DIR, SOURCE, decode_rgb, ffmpeg_bin, probe  # noqa: E402

FPS = 25.0
ANALYSIS_WIDTH = 512
CENTRAL = 0.78  # fraction of the frame used to look for the globe


def cyan_mask(rgb: np.ndarray) -> np.ndarray:
    r = rgb[..., 0].astype(np.float32)
    g = rgb[..., 1].astype(np.float32)
    b = rgb[..., 2].astype(np.float32)
    return np.clip(np.minimum(g, b) - r, 0.0, None) / 255.0


def ember_mask(rgb: np.ndarray) -> np.ndarray:
    r = rgb[..., 0].astype(np.float32)
    g = rgb[..., 1].astype(np.float32)
    b = rgb[..., 2].astype(np.float32)
    return np.clip(np.minimum(r, g * 1.35) - b, 0.0, None) / 255.0


def box_blur(image: np.ndarray, radius: int) -> np.ndarray:
    """Separable box blur via cumulative sums (no scipy)."""
    if radius < 1:
        return image
    padded = np.pad(image, ((radius, radius), (radius, radius)), mode="edge")
    cumulative = np.cumsum(padded, axis=1)
    cumulative = np.concatenate([np.zeros((cumulative.shape[0], 1), cumulative.dtype), cumulative], axis=1)
    width = 2 * radius + 1
    horizontal = (cumulative[:, width:] - cumulative[:, :-width]) / width
    cumulative = np.cumsum(horizontal, axis=0)
    cumulative = np.concatenate([np.zeros((1, cumulative.shape[1]), cumulative.dtype), cumulative], axis=0)
    return (cumulative[width:, :] - cumulative[:-width, :]) / width


def circle_stats(cyan: np.ndarray) -> dict:
    """Centre and radius of the globe from cyan mass moments in a central crop.

    The high-pass copy (cyan minus its blurred self) is used for the moments so
    the out-of-focus bokeh - which is smooth and therefore low-frequency - does
    not drag the centre around. The radius is the ring with the highest net
    density, which lands on the shell where the projected mesh is densest.
    """
    height, width = cyan.shape
    high_pass = np.clip(cyan - box_blur(cyan, 5), 0.0, None)
    y0, y1 = int(height * (1 - CENTRAL) / 2), int(height * (1 + CENTRAL) / 2)
    x0, x1 = int(width * (1 - CENTRAL) / 2), int(width * (1 + CENTRAL) / 2)
    crop = high_pass[y0:y1, x0:x1]
    weight = crop**2
    total = float(weight.sum())
    if total <= 0:
        return {"cx": None, "cy": None, "r": None, "radial_profile": []}
    rows = np.arange(crop.shape[0], dtype=np.float32)[:, None]
    cols = np.arange(crop.shape[1], dtype=np.float32)[None, :]
    cy = float((weight * rows).sum() / total) + y0
    cx = float((weight * cols).sum() / total) + x0

    yy = np.arange(height, dtype=np.float32)[:, None] - cy
    xx = np.arange(width, dtype=np.float32)[None, :] - cx
    distance = np.sqrt(xx * xx + yy * yy)
    bins = np.clip(distance.astype(int), 0, min(height, width))
    radial = np.bincount(bins.ravel(), weights=high_pass.ravel(), minlength=bins.max() + 1)
    counts = np.bincount(bins.ravel(), minlength=radial.size).astype(np.float32)
    profile = radial / np.maximum(counts, 1)

    low = int(0.06 * height)
    high = int(0.6 * height)
    peak_index = int(np.argmax(profile[low:high])) + low
    return {
        "cx": round(cx / width, 4),
        "cy": round(cy / height, 4),
        "r": round(peak_index / height, 4),
        "radial_profile": [round(float(v), 6) for v in profile[: int(0.75 * height)]],
    }


def describe(values: np.ndarray) -> dict:
    if not values.size:
        return {}
    return {
        "mean": round(float(np.mean(values)), 5),
        "std": round(float(np.std(values)), 5),
        "min": round(float(np.min(values)), 5),
        "max": round(float(np.max(values)), 5),
        "first": round(float(values[0]), 5),
        "last": round(float(values[-1]), 5),
    }


def hex_of(rgb: np.ndarray) -> str:
    return "#%02x%02x%02x" % tuple(int(v) for v in np.clip(rgb, 0, 255).round())


def count_peaks(image: np.ndarray, threshold: float, radius: int = 1) -> int:
    padded = np.pad(image, radius, mode="constant", constant_values=0.0)
    size = 2 * radius + 1
    windows = np.lib.stride_tricks.sliding_window_view(padded, (size, size))
    return int(((image >= windows.max(axis=(2, 3)) - 1e-9) & (image > threshold)).sum())


def temporal_top(signal: np.ndarray, count: int = 4) -> list[dict]:
    centered = signal - signal.mean()
    spectrum = np.abs(np.fft.rfft(centered))
    freqs = np.fft.rfftfreq(len(centered), d=1.0 / len(centered))
    order = np.argsort(spectrum[1:])[::-1][:count] + 1
    return [
        {"cycles": round(float(freqs[i]), 2), "magnitude": round(float(spectrum[i]), 2)}
        for i in order
    ]


def main() -> int:
    if not SOURCE.exists():
        raise SystemExit(f"missing {SOURCE}; run tools/scrape_vecteezy.py first")

    ffmpeg = ffmpeg_bin()
    info = probe(ffmpeg, SOURCE)
    rgb = decode_rgb(ffmpeg, ANALYSIS_WIDTH)
    height, width = rgb.shape[1], rgb.shape[2]
    print(f"frames        {len(rgb)} @ {info['fps']} fps, analysis {width}x{height}")

    cyan = cyan_mask(rgb)
    ember = ember_mask(rgb)

    geometry = [circle_stats(frame) for frame in cyan]
    cx = np.array([g["cx"] for g in geometry], dtype=np.float64)
    cy = np.array([g["cy"] for g in geometry], dtype=np.float64)
    radius = np.array([g["r"] for g in geometry], dtype=np.float64)

    cyan_mass = cyan.sum(axis=(1, 2))
    ember_mass = ember.sum(axis=(1, 2))
    mean_cyan = cyan.mean(axis=0)
    mean_ember = ember.mean(axis=0)

    # Colours: average RGB of the brightest cyan / ember pixels.
    cyan_flat = cyan.ravel()
    ember_flat = ember.ravel()
    rgb_flat = rgb.reshape(-1, 3).astype(np.float32)
    cyan_bright = rgb_flat[cyan_flat >= np.percentile(cyan_flat[cyan_flat > 0.02], 99)]
    cyan_mid = rgb_flat[cyan_flat >= np.percentile(cyan_flat[cyan_flat > 0.02], 90)]
    ember_bright = rgb_flat[ember_flat >= np.percentile(ember_flat[ember_flat > 0.02], 99)]
    ember_mid = rgb_flat[ember_flat >= np.percentile(ember_flat[ember_flat > 0.02], 90)]

    # Node geometry: high-pass the mean frame so the soft bokeh drops out.
    high_pass = mean_cyan - box_blur(mean_cyan, 6)
    node_threshold = float(np.percentile(high_pass, 99.4))
    nodes = count_peaks(high_pass, node_threshold)
    node_area = int((high_pass > node_threshold).sum())
    node_radius = float(np.sqrt(node_area / max(nodes, 1) / np.pi))

    # Bokeh: the low-frequency field, counted with a wide neighbourhood.
    bokeh_field = box_blur(mean_cyan, 9)
    bokeh_threshold = float(np.percentile(bokeh_field, 99.0))
    bokeh_count = count_peaks(bokeh_field, bokeh_threshold, radius=6)

    last = len(cyan) - 1
    seam_frames = np.abs(cyan[0] - cyan[last]).mean()
    neighbour = float(np.abs(np.diff(cyan, axis=0)).mean())

    data = {
        "stream": info,
        "analysis_size": [width, height],
        "fps": FPS,
        "frames": int(len(rgb)),
        "loop_seconds": round(len(rgb) / FPS, 3),
        "geometry": {
            "centre_x_fraction": describe(cx),
            "centre_y_fraction": describe(cy),
            "radius_fraction_of_height": describe(radius),
            "drift_x_px": round(float(np.ptp(cx)) * width, 2),
            "drift_y_px": round(float(np.ptp(cy)) * height, 2),
            "radius_change_px": round(float(np.ptp(radius)) * height, 2),
        },
        "radial_profile": geometry[len(geometry) // 2]["radial_profile"],
        "colour": {
            "cyan_bright_hex": hex_of(cyan_bright.mean(axis=0)),
            "cyan_mid_hex": hex_of(cyan_mid.mean(axis=0)),
            "ember_bright_hex": hex_of(ember_bright.mean(axis=0)),
            "ember_mid_hex": hex_of(ember_mid.mean(axis=0)),
            "cyan_mean": round(float(cyan.mean()), 5),
            "ember_mean": round(float(ember.mean()), 5),
            "ember_share_of_lit": round(
                float(ember.sum() / max(cyan.sum() + ember.sum(), 1e-6)), 4
            ),
        },
        "nodes": {
            "threshold": round(node_threshold, 4),
            "count": nodes,
            "mean_blob_radius_px_at_1024": round(node_radius * 1024 / width, 2),
        },
        "bokeh": {"threshold": round(bokeh_threshold, 4), "count": bokeh_count},
        "timeline": {
            "cyan_mass": describe(cyan_mass),
            "ember_mass": describe(ember_mass),
            "cyan_top_cycles": temporal_top(cyan_mass),
            "ember_top_cycles": temporal_top(ember_mass),
        },
        "loop_seam": {
            "cyan_f0_vs_flast": round(float(seam_frames), 5),
            "cyan_neighbour_typical": round(neighbour, 5),
            "ratio": round(float(seam_frames / neighbour), 3) if neighbour else None,
        },
    }

    out = REF_DIR / "network_fit.json"
    out.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")

    g = data["geometry"]
    print(f"globe         centre x {g['centre_x_fraction']['mean']:.3f} "
          f"y {g['centre_y_fraction']['mean']:.3f}, "
          f"radius {g['radius_fraction_of_height']['mean']:.3f} of height")
    print(f"drift         x {g['drift_x_px']} px, y {g['drift_y_px']} px, "
          f"radius {g['radius_change_px']} px")
    print(f"colour        cyan {data['colour']['cyan_bright_hex']} / "
          f"{data['colour']['cyan_mid_hex']}, "
          f"ember {data['colour']['ember_bright_hex']} / "
          f"{data['colour']['ember_mid_hex']}, "
          f"ember share {data['colour']['ember_share_of_lit']:.2%}")
    print(f"nodes         {nodes} (blob {data['nodes']['mean_blob_radius_px_at_1024']} px), "
          f"bokeh blobs ~{bokeh_count}")
    print(f"timeline      cyan {data['timeline']['cyan_mass']['mean']:.1f} "
          f"± {data['timeline']['cyan_mass']['std']:.1f}, "
          f"ember {data['timeline']['ember_mass']['mean']:.1f} "
          f"± {data['timeline']['ember_mass']['std']:.1f}")
    print(f"harmonics     cyan {[h['cycles'] for h in data['timeline']['cyan_top_cycles']]} "
          f"ember {[h['cycles'] for h in data['timeline']['ember_top_cycles']]}")
    print(f"loop seam     {data['loop_seam']['cyan_f0_vs_flast']} "
          f"(neighbour {data['loop_seam']['cyan_neighbour_typical']}, "
          f"ratio {data['loop_seam']['ratio']})")
    print(f"wrote         {out.name}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
