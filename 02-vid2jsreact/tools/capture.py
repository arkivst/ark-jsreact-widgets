#!/usr/bin/env python3
"""Render the recreated loop and compare it with the reference clip.

Drives the locally installed Microsoft Edge through Playwright (``channel=
"msedge"``), so no browser download is required. Writes:

    out/frames/f_0001.png ... out/recreation.mp4, out/recreation.gif
    out/compare.png   reference row (top) vs recreated row (bottom)

Usage:
    python tools/capture.py                     # 260 frames @ 25 fps + video
    python tools/capture.py --frames 25         # quick preview
    python tools/capture.py --compare-only
"""

from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
import threading
from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REF_FRAMES = ROOT / "ref" / "frames"
OUT_DIR = ROOT / "out"
OUT_FRAMES = OUT_DIR / "frames"

WIDTH, HEIGHT, FPS = 1024, 576, 25


class _QuietHandler(SimpleHTTPRequestHandler):
    """Serve the project over http:// so ES modules load (file:// is blocked)."""

    def log_message(self, *_args: object) -> None:  # noqa: D102 - silence access logs
        return


@contextmanager
def serve_directory(directory: Path):
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(_QuietHandler, directory=str(directory)))
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        host, port = server.server_address[0], server.server_address[1]
        yield f"http://{host}:{port}"
    finally:
        server.shutdown()
        server.server_close()


def ffmpeg_bin() -> str:
    try:
        import imageio_ffmpeg

        return imageio_ffmpeg.get_ffmpeg_exe()
    except ImportError:
        exe = shutil.which("ffmpeg")
        if not exe:
            raise SystemExit("ffmpeg not found (python -m pip install imageio-ffmpeg)")
        return exe


def run(cmd: list[str]) -> None:
    result = subprocess.run(cmd, capture_output=True)
    if result.returncode != 0:
        raise SystemExit(
            f"command failed ({result.returncode}): {' '.join(cmd)}\n"
            f"{result.stderr.decode('utf-8', 'replace')[-1500:]}"
        )


def render_frames(count: int, overrides: dict[str, str], force: bool) -> None:
    from playwright.sync_api import sync_playwright
    from urllib.parse import urlencode

    OUT_FRAMES.mkdir(parents=True, exist_ok=True)
    pending = [f"f_{i + 1:04d}.png" for i in range(count)]
    if not force and all((OUT_FRAMES / name).exists() for name in pending):
        print(f"  up to date  {count} frames in out/frames/")
        return
    if force:
        for stale in OUT_FRAMES.glob("f_*.png"):
            stale.unlink()

    query = urlencode({"still": "1", "ui": "0", **overrides})
    with serve_directory(ROOT) as base_url, sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="msedge", headless=True)
        page = browser.new_page(viewport={"width": WIDTH, "height": HEIGHT}, device_scale_factor=1)
        page.goto(f"{base_url}/index.html?{query}")
        page.wait_for_function("window.__ready === true")
        for index in range(count):
            page.evaluate("t => window.__sphere.renderAt(t)", index / count)
            page.screenshot(path=str(OUT_FRAMES / f"f_{index + 1:04d}.png"), type="png")
        browser.close()
    print(f"  rendered    {count} frames -> out/frames/")


def encode_video(ffmpeg: str, count: int) -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    video = OUT_DIR / "recreation.mp4"
    run(
        [
            ffmpeg, "-hide_banner", "-loglevel", "error", "-y",
            "-framerate", str(FPS),
            "-i", str(OUT_FRAMES / "f_%04d.png"),
            "-frames:v", str(count),
            "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-pix_fmt", "yuv420p",
            "-movflags", "+faststart",
            str(video),
        ]
    )
    gif = OUT_DIR / "recreation.gif"
    run(
        [
            ffmpeg, "-hide_banner", "-loglevel", "error", "-y",
            "-framerate", str(FPS),
            "-i", str(OUT_FRAMES / "f_%04d.png"),
            "-vf", "fps=12,scale=640:-1:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse",
            "-loop", "0",
            str(gif),
        ]
    )
    print(f"  encoded     {video.name} ({video.stat().st_size:,} B), {gif.name}")


def build_compare(ffmpeg: str, samples: int = 4) -> Path:
    """Reference row on top, recreated row below, sampled across the loop."""
    reference = sorted(REF_FRAMES.glob("f_*.png"))
    recreated = sorted(OUT_FRAMES.glob("f_*.png"))
    if not reference or not recreated:
        raise SystemExit("need both ref/frames and out/frames to compare")

    inputs: list[str] = []
    filters: list[str] = []
    for slot in range(samples):
        phase = slot / samples
        ref_index = min(len(reference) - 1, round(phase * len(reference)))
        js_index = min(len(recreated) - 1, round(phase * len(recreated)))
        inputs += ["-i", str(reference[ref_index]), "-i", str(recreated[js_index])]
        filters.append(f"[{slot * 2}:v]scale=320:-1[r{slot}]")
        filters.append(f"[{slot * 2 + 1}:v]scale=320:-1[c{slot}]")

    refs = "".join(f"[r{i}]" for i in range(samples))
    created = "".join(f"[c{i}]" for i in range(samples))
    filters.append(f"{refs}hstack=inputs={samples}[top]")
    filters.append(f"{created}hstack=inputs={samples}[bottom]")
    filters.append("[top][bottom]vstack=inputs=2[out]")

    out = OUT_DIR / "compare.png"
    run(
        [
            ffmpeg, "-hide_banner", "-loglevel", "error", "-y", *inputs,
            "-filter_complex", ";".join(filters), "-map", "[out]",
            "-frames:v", "1", str(out),
        ]
    )
    print(f"  compare     {out.name}")
    return out


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--frames", type=int, default=260, help="frames to render (default 260)")
    parser.add_argument("--force", action="store_true", help="re-render existing frames")
    parser.add_argument("--compare-only", action="store_true", help="only rebuild out/compare.png")
    parser.add_argument("--no-video", action="store_true", help="skip mp4/gif encoding")
    parser.add_argument(
        "--opt", action="append", default=[], metavar="KEY=VALUE",
        help="override any DEFAULT_OPTIONS value, e.g. --opt sphereRadius=0.45",
    )
    args = parser.parse_args(argv)

    overrides: dict[str, str] = {}
    for item in args.opt:
        if "=" not in item:
            raise SystemExit(f"--opt expects KEY=VALUE, got {item!r}")
        key, value = item.split("=", 1)
        overrides[key.strip()] = value.strip()

    ffmpeg = ffmpeg_bin()
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    if not args.compare_only:
        render_frames(args.frames, overrides, args.force)
        if not args.no_video:
            encode_video(ffmpeg, args.frames)
    if (OUT_FRAMES / "f_0001.png").exists():
        build_compare(ffmpeg)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
