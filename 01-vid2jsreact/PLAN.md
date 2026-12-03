# PLAN — scrape + reverse-engineer + recreate the particle-wave loop

Status: **done** (all phases below completed; see ANALYSIS.md for results and
known gaps).

## Decisions taken

| decision | choice |
| --- | --- |
| Deliverable form | zero-dependency ES module core (`src/particleWave.js`) + standalone demo page; React wrapper documented as a follow-up (README) — per user choice |
| Renderer | Canvas 2D, `globalCompositeOperation = 'lighter'`, pre-rendered radial sprite, no third-party libs |
| ffmpeg | `pip install imageio-ffmpeg` (bundled binary, no admin/PATH changes) |
| Headless verification | Playwright (Python) driving the installed Microsoft Edge — no browser download |
| Reference asset | watermarked Vecteezy preview, used only as a measurement source; `ref/frames/`, `out/` git-ignored |
| Reduced motion | **autoplay anyway** + informational amber badge, with a ▶/⏸ transport bar and Space shortcut (user decision: reduced motion is reported, never enforced as a silent freeze) |

## Phases

1. **Scrape** — `tools/scrape_vecteezy.py` resolves the item page, extracts the
   public preview MP4 + poster with regex, streams them into `ref/`, writes
   `ref/source.json`. Result: 1024×540, 25 fps, 10.01 s, 250 frames, 2,532,574 B.
2. **Extract + measure** — `tools/extract_frames.py`: 250 PNGs, 5×5 contact
   sheet, `ref/measures.json` (palette, light placement, local maxima, spatial
   period, motion, loop seam). `tools/analyze_wave.py`: tealness map, ridge
   tracking, harmonics → `ref/wave_fit.json`.
3. **Reverse engineer** — recovered geometry (angular-ray columns, geometric
   depth rings, grazing camera, additive bokeh dots) and the three-term height
   field; documented in ANALYSIS.md §4–§6.
4. **Recreate** — `src/particleWave.js` (sheet + radial veil sharing one wave),
   `src/main.js`, `src/controls.js`, `index.html`.
5. **Verify** — `tools/capture.py` (250 frames → mp4/gif/compare),
   `tools/compare_stats.py` (same metrics both sides), `tools/check_loop.py`
   (seam ratio 1.02), `tools/smoke_test.py` (0 console errors, panel + renderAt).

## Tuning log (highlights)

* Started with a plain perspective point-grid; measured light mass sat 20 % too
  low → horizon/pitch/camera-height re-fitted.
* Discovered dots only project above the vanishing line when `y > cameraHeight`
  → camera height dropped to 0.1 so crests form the veil.
* A 2× crop revealed the radial (angular-ray) lattice + bokeh growth → replaced
  a rectangular grid with `x = z·tan θ` columns.
* Fan layer initially rendered as concentric arcs (dots merged); fixed by fewer
  rays (30 vs 90), more rings (26), and radius jitter 0.45·jitter to scatter.
* Sub-2 px dots switched from the soft sprite to crisp `fillRect` pixels so the
  band stops looking like haze.

## Known follow-ups

* Tighten the veil's ray structure (see ANALYSIS.md §8).
* Optional React wrapper (README has a ready-to-paste component).
* Re-fit against the 4K original if a licensed copy becomes available.

## Follow-up: playback UX (2026-11-30)

Reported symptom: particles rendered, sliders worked, but nothing animated and
there was no visible way to start it.

Root cause: `play()` returned early whenever the OS reported
`prefers-reduced-motion: reduce`, rendering exactly one frame — and nothing in the
UI said so. (Verified separately that the rAF loop itself was healthy: headless
Edge, default URL, `motionAfter700ms True`.)

Changes:

* `play()` no longer gates on reduced motion — it always animates; the flag is
  surfaced as a badge (`getState().reducedMotion`).
* `getState()` reports `playing / t01 / elapsed / ticks / lastFrameMs / fps`.
* Watchdog: if rAF goes quiet for > 250 ms (throttled/occluded tab), a 100 ms timer
  advances the clock so time never freezes.
* Transport bar (▶/⏸, `t`, fps, badge), **Space** play/pause, **P** pause,
  `?debug=1` frame-time readout, `?maxDpr=1` for software-rendered machines.
* `tools/smoke_test.py` now asserts autoplay, button/Space toggling, the
  reduced-motion badge + still-animating behaviour, and capture mode.

Verification: smoke test 14/14 PASS with 0 console errors; `renderAt` output is
byte-identical to before (f_0001/f_0100/f_0250 MD5 unchanged, mp4 still
4,166,624 B); loop seam ratio 1.02.

