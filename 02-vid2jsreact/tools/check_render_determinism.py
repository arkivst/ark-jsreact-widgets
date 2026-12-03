"""Verify that the loop seam is exact: renderAt(0) vs renderAt(1).

`renderAt(1)` wraps to phase 0, so the two renders must be the same image. The
comparison is done in pixels (PSNR) rather than on PNG bytes: Chromium's GPU
rasteriser can differ by ±1 LSB between two otherwise identical frames, which
changes the file hash but not the picture. Anything above ~50 dB is a
bit-identical-looking frame; a real seam would land near 20-30 dB.

Usage:
    python tools/check_render_determinism.py [--min-psnr 50]
"""

from __future__ import annotations

import argparse
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from capture import HEIGHT, ROOT, WIDTH, ffmpeg_bin, serve_directory  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

OUT = ROOT / "out"


def psnr(ffmpeg: str, first: Path, second: Path) -> float:
    result = subprocess.run(
        [ffmpeg, "-hide_banner", "-i", str(first), "-i", str(second),
         "-lavfi", "[0:v][1:v]psnr", "-f", "null", "-"],
        capture_output=True,
    )
    for line in result.stderr.decode("utf-8", "replace").splitlines():
        if "average:" in line:
            return float(line.split("average:")[1].split()[0])
    return 0.0


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--min-psnr", type=float, default=50.0)
    args = parser.parse_args(argv)

    OUT.mkdir(parents=True, exist_ok=True)
    with serve_directory(ROOT) as base_url, sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="msedge", headless=True)
        page = browser.new_page(viewport={"width": WIDTH, "height": HEIGHT}, device_scale_factor=1)
        page.goto(f"{base_url}/index.html?still=1&ui=0")
        page.wait_for_function("window.__ready === true")
        for label, phase in (("t0", 0), ("t1", 1), ("t05", 0.5)):
            page.evaluate("t => window.__sphere.renderAt(t)", phase)
            page.screenshot(path=str(OUT / f"seam_{label}.png"), type="png")
        browser.close()

    ffmpeg = ffmpeg_bin()
    seam = psnr(ffmpeg, OUT / "seam_t0.png", OUT / "seam_t1.png")
    mid = psnr(ffmpeg, OUT / "seam_t0.png", OUT / "seam_t05.png")
    print(f"seam  renderAt(0) vs renderAt(1) : {seam:.2f} dB")
    print(f"ref   renderAt(0) vs renderAt(.5): {mid:.2f} dB (expect low: different frame)")
    ok = seam >= args.min_psnr and mid < seam
    print("result " + ("PASS" if ok else "FAIL"))
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
