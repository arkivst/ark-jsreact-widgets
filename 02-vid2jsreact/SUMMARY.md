# SUMMARY — 02-vid2jsani

Recreated the Vecteezy "visualized digital network sphere" clip (item
`52261098`) as a dependency-free Canvas 2D animation, fitted to measurements
taken from the downloaded reference video.

## What was produced

| path | what it is |
| --- | --- |
| `src/networkSphere.js` | the animation core — `createNetworkSphere(canvas, options)` |
| `src/main.js` | demo wiring, URL parameters, headless-capture hooks |
| `src/controls.js` | 69-slider tuning panel (one slider per option) |
| `index.html` | demo page: canvas, transport bar, panel |
| `tools/scrape_vecteezy.py` | downloads `ref/source.mp4` + poster + `source.json` |
| `tools/extract_frames.py` | 260 PNG frames, contact sheet, `ref/measures.json` |
| `tools/analyze_network.py` | globe/palette/harmonic fits → `ref/network_fit.json` |
| `tools/capture.py` | headless render → `out/frames`, `recreation.mp4`, `.gif`, `compare.png` |
| `tools/compare_stats.py` | matched metrics, reference vs recreation |
| `tools/check_loop.py` | seamless-loop check |
| `tools/smoke_test.py` | page/UX smoke test (15 checks) |
| `tools/debug_page.py` | dump console/page errors for any URL query |
| `ref/` | reference preview, poster, frames, measurements (git-ignored frames) |
| `out/` | rendered frames, mp4/gif, compare sheet (git-ignored) |
| `ANALYSIS.md`, `PLAN.md`, `README.md` | reverse-engineering notes, plan, usage |

## Reverse-engineered model

* **Globe** — 2600 Fibonacci-sphere nodes with 2-nearest-neighbour links plus 6
  partial great-circle arcs, spinning once per loop about a 16°-tilted axis,
  weak perspective, front/back hemisphere passes, limb-weighted shading.
* **Ember core** — a counter-rotating inner network (one link per node) plus
  1200 clustered sparks and a soft orange haze, offset slightly left, pulsing 3
  times per loop (matching the measured ember harmonics).
* **Fibres** — 120 radiating quadratic strands with fade chunks and a bright
  head travelling outward twice per loop.
* **Chamber** — dark pylons with lit edges plus 70 out-of-focus capsules
  (excluded inside 1.12 × the globe radius) and 14 bright capsules on the limb.
* **Camera** — ±18 px sway (1 cycle/loop), ±1.5 % zoom (2 cycles/loop), ±0.5°
  roll; bloom is a 1/5-resolution copy added back with `lighter`.

Every animated term uses an integer number of cycles per loop, so
`renderAt(1) === renderAt(0)`; measured seam ratio 1.38 (seamless by the
`< 1.6` criterion).

## Verification results

```
metric                   reference          render
centre_x                    0.5133          0.5217
centre_y                    0.4938          0.4563
radius_of_height            0.3068          0.3248
drift_x_px                    46.9            49.0
cyan_mean                  0.11591         0.12409
ember_mean                 0.02156         0.02002
ember_share                 0.1568          0.1389
cyan_bright_hex            #51b7d3         #5dcadc
ember_bright_hex           #ecaf5a         #fcc358
nodes                           75             127
node_blob_px                  3.88            2.98
```

* `check_loop.py` → neighbour 4.48, seam 6.20, **ratio 1.38** (no visible jump)
* `check_render_determinism.py` → `renderAt(0)` vs `renderAt(1)` **69.45 dB**
  (identical frame; mid-loop pair 15.98 dB)
* `smoke_test.py` → **15/15 PASS**, 0 console errors, autoplay + transport +
  reduced-motion badge + capture mode + debug HUD
* `capture.py` → 260 frames, `recreation.mp4` (~12 MB, h264 CRF 18),
  `recreation.gif`, `compare.png`

## Reproduce

```cmd
python tools/scrape_vecteezy.py     :: ref/source.mp4 + poster + source.json
python tools/extract_frames.py      :: ref/frames + measures.json
python tools/analyze_network.py     :: ref/network_fit.json
python tools/capture.py             :: out/frames + mp4 + gif + compare.png
python tools/compare_stats.py       :: reference vs render metrics
python tools/check_loop.py          :: seam check
python tools/smoke_test.py          :: browser smoke test
```

On this machine run them with `D:\lang\python\python\python.exe` (numpy,
imageio-ffmpeg and playwright live there); serving the page needs no packages:

```cmd
python -m http.server 8080     :: then open http://localhost:8080/
```

## Known gaps

See ANALYSIS.md §8: the reference's mesh is a chaotic plasma filigree (ours is a
clean lattice), the ember core is volumetric in the original (ours is additive
sparks), the 3D chamber is approximated by pylons, and the defocus is softer
because Canvas 2D has no real depth of field.

## Licensing

`ref/source.mp4` is the watermarked Vecteezy preview and is kept only as the
measurement source (free licence, attribution required). All shipped code is
original and contains no reference assets.
