#!/usr/bin/env python3
"""Download the reference stock video used for the physics reverse-engineering.

The Vecteezy item page embeds the watermarked preview MP4 and its poster JPG in
plain HTML, so a regex extract plus a streaming download (stdlib urllib) is
enough -- no browser, no cookies, no JS execution.

The preview is a REFERENCE ONLY: it carries the Vecteezy watermark and is
attribution-licensed. It is never re-served or redistributed by the recreation.

Usage:
    python tools/scrape_vecteezy.py            # download if missing/size mismatch
    python tools/scrape_vecteezy.py --force    # always re-download
    python tools/scrape_vecteezy.py --dump-html   # keep ref/page.html for debugging
"""

from __future__ import annotations

import json
import re
import sys
import time
import urllib.request
from pathlib import Path

PAGE_URL = (
    "https://www.vecteezy.com/video/52261098-visualized-digital-network-sphere-"
    "showcasing-global-connectivity-and-data-flow-emphasizing-technological-"
    "advancement-and-cyber-communication"
)
USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/126.0 Safari/537.36"
)
TIMEOUT_S = 90
CHUNK_BYTES = 1 << 16

ROOT = Path(__file__).resolve().parents[1]
REF_DIR = ROOT / "ref"

VIDEO_RE = re.compile(r"https?://[^\"'\s<>]+?\.mp4[^\"'\s<>]*")
POSTER_RE = re.compile(r"https?://[^\"'\s<>]+?/thumbnails/[^\"'\s<>]+?\.jpg")
TITLE_RE = re.compile(r"<meta[^>]+(?:property|name)=\"og:title\"[^>]+content=\"([^\"]+)\"")


def _request(url: str, method: str = "GET") -> urllib.request.Request:
    return urllib.request.Request(url, method=method, headers={"User-Agent": USER_AGENT})


def fetch_text(url: str) -> str:
    with urllib.request.urlopen(_request(url), timeout=TIMEOUT_S) as response:
        charset = response.headers.get_content_charset() or "utf-8"
        return response.read().decode(charset, "replace")


def remote_size(url: str) -> int:
    with urllib.request.urlopen(_request(url, "HEAD"), timeout=TIMEOUT_S) as response:
        return int(response.headers.get("Content-Length", "0"))


def extract_media_urls(html: str) -> tuple[str, str | None]:
    """Return (video_url, poster_url) from the item page markup."""
    videos = sorted({u for u in VIDEO_RE.findall(html) if "/previews/" in u})
    if not videos:
        raise SystemExit("No preview MP4 found on the page; markup may have changed.")

    # Prefer the watermarked preview: it is the only publicly reachable encode.
    video_url = next((u for u in videos if "watermarked" in u), videos[0])

    posters = [u for u in POSTER_RE.findall(html) if "/thumbnails/" in u]
    poster_url = next((u for u in posters if "/large/" in u), posters[0] if posters else None)
    return video_url, poster_url


def download(url: str, dest: Path, force: bool = False) -> int:
    """Stream `url` into `dest`; skip when a same-size copy already exists."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    expected = remote_size(url)
    if not force and dest.exists() and dest.stat().st_size == expected:
        print(f"  up to date  {dest.name} ({expected:,} bytes)")
        return expected

    tmp = dest.with_suffix(dest.suffix + ".part")
    started = time.time()
    written = 0
    with urllib.request.urlopen(_request(url), timeout=TIMEOUT_S) as response, tmp.open("wb") as fh:
        while chunk := response.read(CHUNK_BYTES):
            fh.write(chunk)
            written += len(chunk)
            if expected:
                pct = written * 100 // expected
                print(f"\r  {dest.name}: {pct:3d}%  {written:,}/{expected:,} bytes", end="")
    print()
    if expected and written != expected:
        tmp.unlink(missing_ok=True)
        raise SystemExit(f"Short download for {url}: got {written:,}, expected {expected:,}")
    tmp.replace(dest)
    print(f"  saved       {dest.name} ({written:,} bytes in {time.time() - started:.1f}s)")
    return written


def main(argv: list[str]) -> int:
    force = "--force" in argv
    dump = "--dump-html" in argv

    print(f"fetching item page\n  {PAGE_URL}")
    html = fetch_text(PAGE_URL)

    if dump:
        REF_DIR.mkdir(parents=True, exist_ok=True)
        (REF_DIR / "page.html").write_text(html, encoding="utf-8")
        print(f"  wrote       ref/page.html ({len(html):,} chars)")

    video_url, poster_url = extract_media_urls(html)
    title_match = TITLE_RE.search(html)

    print(f"preview mp4\n  {video_url}")
    size = download(video_url, REF_DIR / "source.mp4", force=force)

    poster_size = None
    if poster_url:
        print(f"poster jpg\n  {poster_url}")
        poster_size = download(poster_url, REF_DIR / "poster.jpg", force=force)

    meta = {
        "source_page": PAGE_URL,
        "title": title_match.group(1) if title_match else None,
        "video_url": video_url,
        "video_bytes": size,
        "poster_url": poster_url,
        "poster_bytes": poster_size,
        "license": "Vecteezy free license, attribution required (reference use only)",
        "scraped_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    }
    (REF_DIR / "source.json").write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8")
    print(f"  wrote       {REF_DIR / 'source.json'}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
