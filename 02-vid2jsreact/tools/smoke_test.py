#!/usr/bin/env python3
"""Smoke test for the demo page: autoplay, transport controls, reduced motion.

Checks (all must pass, otherwise a non-zero exit code is returned):

  autoplay          the canvas animates without any interaction
  pause/play        the transport button and Space toggle `getState().playing`
  reduced motion    with `prefers-reduced-motion: reduce` the badge is shown
                    AND the animation still runs (autoplay is not gated)
  sliders           the control panel builds and a slider re-renders
  capture mode      `?ui=0` hides the panel and the transport bar
  errors            no page errors or console errors

Writes out/ui.png for a visual check.

Usage:
    python tools/smoke_test.py
"""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from capture import HEIGHT, OUT_DIR, ROOT, WIDTH, serve_directory  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

RESULTS: list[tuple[str, bool, str]] = []


def check(name: str, ok: bool, detail: str = "") -> None:
    RESULTS.append((name, bool(ok), detail))


def state(page) -> dict:
    return page.evaluate("() => window.__sphere.getState()")


def ticks_after(page, ms: int = 700) -> tuple[int, int]:
    before = state(page)["ticks"]
    page.wait_for_timeout(ms)
    return before, state(page)["ticks"]


def main() -> int:
    # The transport labels use unicode glyphs (▶ / ❚❚); don't die on cp1252 consoles.
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")

    errors: list[str] = []

    def watch(page) -> None:
        page.on("pageerror", lambda error: errors.append(f"pageerror: {error}"))
        page.on(
            "console",
            lambda message: errors.append(f"console: {message.text}")
            if message.type == "error"
            else None,
        )

    with serve_directory(ROOT) as base_url, sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="msedge", headless=True)

        # ---- normal context -------------------------------------------------
        page = browser.new_page(viewport={"width": WIDTH, "height": HEIGHT})
        watch(page)
        page.goto(f"{base_url}/index.html")
        page.wait_for_function("window.__ready === true")

        initial = state(page)
        check("autoplay flag", initial["playing"] is True, f"playing={initial['playing']}")
        before, after = ticks_after(page)
        check("autoplay renders", after > before, f"ticks {before} -> {after}")

        sliders = page.eval_on_selector_all("#controls input[type=range]", "els => els.length")
        check("sliders built", sliders > 10, f"{sliders} sliders")

        page.eval_on_selector(
            "#controls input[type=range]",
            "el => { el.value = el.min; el.dispatchEvent(new Event('input', { bubbles: true })); }",
        )
        check("slider re-renders", state(page)["ticks"] > after, "tick after slider input")

        page.click("#playpause")
        paused = state(page)
        label = page.inner_text("#playpause")
        before, after = ticks_after(page, 400)
        check(
            "button pauses",
            paused["playing"] is False and label == "▶" and after == before,
            f"playing={paused['playing']} label={label!r} ticks {before}->{after}",
        )

        page.click("#playpause")
        resumed = state(page)
        check("button resumes", resumed["playing"] is True, f"playing={resumed['playing']}")

        page.keyboard.press("Space")
        check("space pauses", state(page)["playing"] is False, "space toggled pause")
        page.keyboard.press("Space")
        before, after = ticks_after(page, 500)
        check("space resumes", state(page)["playing"] is True and after > before,
              f"ticks {before} -> {after}")

        check("no reduced-motion badge", page.is_visible("#badge") is False, "badge hidden")
        page.screenshot(path=str(OUT_DIR / "ui.png"), type="png")
        page.close()

        # ---- reduced motion context ----------------------------------------
        reduced = browser.new_context(
            viewport={"width": WIDTH, "height": HEIGHT}, reduced_motion="reduce"
        )
        reduced_page = reduced.new_page()
        watch(reduced_page)
        reduced_page.goto(f"{base_url}/index.html")
        reduced_page.wait_for_function("window.__ready === true")
        reduced_state = state(reduced_page)
        before, after = ticks_after(reduced_page, 700)
        check(
            "reduced motion detected",
            reduced_state["reducedMotion"] is True,
            f"reducedMotion={reduced_state['reducedMotion']}",
        )
        check("reduced motion badge", reduced_page.is_visible("#badge") is True, "badge shown")
        check(
            "reduced motion still animates",
            reduced_state["playing"] is True and after > before,
            f"ticks {before} -> {after}",
        )
        reduced_page.screenshot(path=str(OUT_DIR / "ui-reduced-motion.png"), type="png")
        reduced.close()

        # ---- capture mode ---------------------------------------------------
        capture_page = browser.new_page(viewport={"width": WIDTH, "height": HEIGHT})
        watch(capture_page)
        capture_page.goto(f"{base_url}/index.html?still=1&ui=0")
        capture_page.wait_for_function("window.__ready === true")
        check(
            "capture mode hides chrome",
            capture_page.is_visible("#transport") is False
            and capture_page.is_visible("#controls") is False,
            "transport + panel hidden",
        )
        check("capture mode static", state(capture_page)["playing"] is False, "still=1")
        capture_page.close()

        # ---- debug HUD ------------------------------------------------------
        debug_page = browser.new_page(viewport={"width": WIDTH, "height": HEIGHT})
        watch(debug_page)
        debug_page.goto(f"{base_url}/index.html?debug=1")
        debug_page.wait_for_function("window.__ready === true")
        debug_page.wait_for_timeout(500)
        readout = debug_page.inner_text("#phase")
        check("debug readout", "ms" in readout and "ticks" in readout, readout)
        debug_page.close()

        browser.close()

    for name, ok, detail in RESULTS:
        print(f"{'PASS' if ok else 'FAIL'}  {name:<28}{detail}")
    print(f"errors        {len(errors)}")
    for error in errors:
        print(f"  {error}")

    ok = all(entry[1] for entry in RESULTS) and not errors
    print("result        " + ("PASS" if ok else "FAIL"))
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
