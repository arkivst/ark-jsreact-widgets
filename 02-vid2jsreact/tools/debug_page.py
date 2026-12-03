"""Load the demo page and print every console message / page error.

Usage:
    python tools/debug_page.py [url-query]
"""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from capture import HEIGHT, ROOT, WIDTH, serve_directory  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402


def main() -> int:
    query = sys.argv[1] if len(sys.argv) > 1 else ""
    with serve_directory(ROOT) as base_url, sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="msedge", headless=True)
        page = browser.new_page(viewport={"width": WIDTH, "height": HEIGHT})
        page.on("pageerror", lambda error: print(f"pageerror: {error}"))
        page.on("console", lambda message: print(f"console[{message.type}]: {message.text}"))
        page.goto(f"{base_url}/index.html?{query}")
        page.wait_for_timeout(2500)
        print("ready:", page.evaluate("() => window.__ready === true"))
        browser.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
