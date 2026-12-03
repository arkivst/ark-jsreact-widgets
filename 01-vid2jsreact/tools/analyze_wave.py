#!/usr/bin/env python3
"""Estimate the wave parameters of the reference clip.

The footage is teal dots on black with a neutral-gray Vecteezy watermark, so the
analysis works on a *tealness* map ``min(G, B) - R``: the watermark cancels out
(G ~= R ~= B) while the particles stay bright. That makes ridge tracking and
phase correlation stable.

Measured quantities (written to ``ref/wave_fit.json``):
* the surface ridge y(x, t) (per column brightness centroid inside the band)
* a 2D spectrum of y(x, t) -> travelling-wave wavelength, harmonics per loop
  and travel direction/speed
* ridge amplitude, dot color percentiles, dot count/size, band placement

Usage:
    python tools/analyze_wave.py
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))

from extract_frames import REF_DIR, SOURCE, decode_rgb, ffmpeg_bin  # noqa: E402

BAND_HI = 0.24  # top of the analysed band (fraction of frame height)
BAND_LO = 0.66  # bottom of the analysed band
FPS = 25.0


def tealness(rgb: np.ndarray) -> np.ndarray:
    """Teal channel detector: bright for cyan particles, ~0 for the gray watermark."""
    r = rgb[..., 0].astype(np.float32)
    g = rgb[..., 1].astype(np.float32)
    b = rgb[..., 2].astype(np.float32)
    return np.clip(np.minimum(g, b) - r, 0.0, None) / 255.0


def ridge_rows(teal: np.ndarray) -> np.ndarray:
    """Brightness-weighted ridge row per column, per frame -> (frames, width)."""
    rows = np.arange(teal.shape[1], dtype=np.float32)[None, :, None]
    weight = teal**2
    total = weight.sum(axis=1)
    ridge = (weight * rows).sum(axis=1) / np.maximum(total, 1e-6)
    ridge[total < 1e-3] = np.nan
    return ridge


def ridge_spectrum(ridge: np.ndarray) -> dict:
    """2D spectrum of y(x, t): dominant wavelength and temporal harmonic."""
    valid = ~np.isnan(ridge)
    filled = np.where(valid, ridge, 0.0)
    mean_row = filled.mean(axis=0, keepdims=True)
    signal = np.where(valid, filled - mean_row, 0.0)
    signal = signal - signal.mean()

    spectrum = np.abs(np.fft.fft2(signal)) ** 2
    frames, width = signal.shape
    cycles_t = np.fft.fftfreq(frames)  # cycles per loop
    cycles_x = np.fft.fftfreq(width)  # cycles per frame width

    keep = (np.abs(cycles_t)[:, None] > 0) & (np.abs(cycles_x)[None, :] > 0)
    spectrum = np.where(keep, spectrum, 0.0)
    peak_index = np.unravel_index(int(np.argmax(spectrum)), spectrum.shape)
    k = float(cycles_x[peak_index[1]])
    f = float(cycles_t[peak_index[0]])

    def pack(idx: tuple[int, int]) -> dict:
        return {
            "wavelength_px": round(width / abs(cycles_x[idx[1]]), 1),
            "cycles_per_loop": round(abs(cycles_t[idx[0]]), 2),
            "magnitude": round(float(spectrum[idx]), 2),
        }

    def top_dominant(count: int, temporal: bool) -> list[dict]:
        energy = spectrum.sum(axis=1) if temporal else spectrum.sum(axis=0)
        order = np.argsort(energy)[::-1][:count]
        return [
            {
                "cycles_per_loop" if temporal else "wavelength_px": round(
                    abs(cycles_t[i]) if temporal else width / abs(cycles_x[i]), 2
                ),
                "share": round(float(energy[i] / energy.sum()), 4),
            }
            for i in order
        ]

    return {
        "dominant": pack(peak_index),
        "wavelength_px": round(width / abs(k), 1) if k else None,
        "cycles_per_loop": round(abs(f), 2),
        "direction": "travels toward increasing x" if k * f > 0 else "travels toward decreasing x",
        "travel_speed_px_per_s": round(width / abs(k) * abs(f) / (frames / FPS), 1) if k else None,
        "temporal_harmonics": top_dominant(4, temporal=True),
        "spatial_harmonics": top_dominant(4, temporal=False),
    }


def band_slice(height: int) -> slice:
    return slice(int(height * BAND_HI), int(height * BAND_LO))


def count_peaks(image: np.ndarray, threshold: float) -> int:
    """3x3 local maxima above `threshold`."""
    padded = np.pad(image, 1, mode="constant", constant_values=0.0)
    windows = np.lib.stride_tricks.sliding_window_view(padded, (3, 3))
    return int(((image >= windows.max(axis=(2, 3)) - 1e-9) & (image > threshold)).sum())


def hex_of(rgb: np.ndarray) -> str:
    return "#%02x%02x%02x" % tuple(int(v) for v in np.clip(rgb, 0, 255).round())


def dot_stats(rgb: np.ndarray, teal: np.ndarray) -> dict:
    """Color and geometry of the particles, ignoring the neutral watermark."""
    lit = teal[teal > 0.02]
    if lit.size == 0:
        return {"error": "no teal pixels found"}
    threshold = float(np.percentile(lit, 99))

    bright = rgb[teal >= threshold].astype(np.float32)
    mid = rgb[teal >= np.percentile(lit, 90)].astype(np.float32)

    mean_teal = teal.mean(axis=0)
    peak_count = count_peaks(mean_teal, 0.10)
    lit_area = int((mean_teal > 0.10).sum())
    radius = float(np.sqrt(lit_area / max(peak_count, 1) / np.pi))

    return {
        "brightest_hex": hex_of(bright.mean(axis=0)),
        "mid_hex": hex_of(mid.mean(axis=0)),
        "teal_p99": round(threshold, 4),
        "teal_mean": round(float(teal.mean()), 5),
        "lit_pixel_share": round(float(lit_area) / teal[0].size, 5),
        "peak_count": peak_count,
        "mean_blob_radius_px": round(radius, 2),
        "mean_teal_frame": round(float(mean_teal.max()), 4),
    }


def band_placement(teal: np.ndarray) -> dict:
    """Vertical distribution of particle light, as frame-height fractions."""
    rows = teal.mean(axis=(0, 2))
    total = rows.sum()
    cumulative = np.cumsum(rows) / total
    height = len(rows)
    return {
        "peak_row_fraction": round(float(np.argmax(rows)) / height, 4),
        "centroid_row_fraction": round(float((rows * np.arange(height)).sum() / total) / height, 4),
        "p10_row_fraction": round(float(np.searchsorted(cumulative, 0.10)) / height, 4),
        "p90_row_fraction": round(float(np.searchsorted(cumulative, 0.90)) / height, 4),
        "p99_row_fraction": round(float(np.searchsorted(cumulative, 0.99)) / height, 4),
        "row_profile": [round(float(v), 6) for v in rows],
    }


def main() -> int:
    if not SOURCE.exists():
        raise SystemExit(f"missing {SOURCE}; run tools/scrape_vecteezy.py first")

    ffmpeg = ffmpeg_bin()
    rgb = decode_rgb(ffmpeg)
    teal = tealness(rgb)
    band = teal[:, band_slice(teal.shape[1])]

    ridge = ridge_rows(band)
    valid = ~np.isnan(ridge)
    amplitude = float(np.nanstd(ridge))
    frame_energy = band.sum(axis=(1, 2))
    energy_spectrum = np.abs(np.fft.rfft(frame_energy - frame_energy.mean()))
    energy_cycles = np.fft.rfftfreq(len(frame_energy), d=1.0 / len(frame_energy))
    energy_order = np.argsort(energy_spectrum[1:])[::-1][:3] + 1

    data = {
        "band_rows_fraction": [BAND_HI, BAND_LO],
        "frames": int(len(band)),
        "fps": FPS,
        "analysis_size": [int(teal.shape[2]), int(teal.shape[1])],
        "ridge_valid_share": round(float(valid.mean()), 4),
        "ridge_amplitude_px": round(amplitude, 2),
        "ridge_amplitude_fraction_of_height": round(amplitude / teal.shape[1], 4),
        "wave": ridge_spectrum(ridge),
        "energy_cycles_per_loop": [
            {"cycles": round(float(energy_cycles[i]), 2),
             "magnitude": round(float(energy_spectrum[i]), 2)}
            for i in energy_order
        ],
        "placement": {k: v for k, v in band_placement(teal).items() if k != "row_profile"},
        "row_profile": band_placement(teal)["row_profile"],
        "dots": dot_stats(rgb, teal),
    }

    out = REF_DIR / "wave_fit.json"
    out.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")

    wave = data["wave"]
    print(f"frames        {data['frames']} @ {FPS} fps, analysis {data['analysis_size']}")
    print(f"ridge         amplitude {data['ridge_amplitude_px']} px "
          f"({data['ridge_amplitude_fraction_of_height']:.1%} of height), "
          f"valid {data['ridge_valid_share']:.0%}")
    print(f"wave          wavelength {wave['wavelength_px']} px, "
          f"{wave['cycles_per_loop']} cycles/loop, {wave['direction']}, "
          f"{wave['travel_speed_px_per_s']} px/s")
    print(f"harmonics     t {[h['cycles_per_loop'] for h in wave['temporal_harmonics']]} "
          f"x {[h['wavelength_px'] for h in wave['spatial_harmonics']]}")
    print(f"placement     peak row {data['placement']['peak_row_fraction']:.2f}, "
          f"p10-p99 {data['placement']['p10_row_fraction']:.2f}-"
          f"{data['placement']['p99_row_fraction']:.2f}")
    print(f"dots          bright {data['dots']['brightest_hex']}, "
          f"mid {data['dots']['mid_hex']}, "
          f"radius {data['dots']['mean_blob_radius_px']} px, "
          f"count {data['dots']['peak_count']}")
    print(f"wrote         {out.name}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
