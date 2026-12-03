# ark-jsreact-widgets

A small collection of dependency-free, algorithm-driven canvas animations
("widgets") built to be dropped into a page or wrapped in React.

Two projects are recreations of stock motion-graphics loops, reverse
engineered frame by frame from the original video (scrape → measure → fit →
render → compare). The third is a set of self-contained single-file HTML
demos. Nothing here needs a framework, a bundler or a network call: every
widget is plain Canvas 2D plus `requestAnimationFrame`.

## What's in the repo

| folder | subject | entry point | run |
| --- | --- | --- | --- |
| [`01-vid2jsreact/`](./01-vid2jsreact) | abstract digital particle **wave** loop, recreated from Vecteezy item `8704537` | `index.html` + `src/particleWave.js` | HTTP server (ES modules) |
| [`02-vid2jsreact/`](./02-vid2jsreact) | digital **network sphere**, recreated from Vecteezy item `52261098` | `index.html` + `src/networkSphere.js` | HTTP server (ES modules) |
| [`03-set-single-file-html/`](./03-set-single-file-html) | four self-contained single-file HTML widgets (atom, liquid silk, hex surface) | `*.html` | open the file directly |

Each folder has its own README with the option tables, tool usage and
per-widget API.

## Recreating a stock loop (`01-`, `02-`)

Both projects follow the same pipeline, and both are fitted to real
measurements rather than guessed:

```text
tools/scrape_vecteezy.py   -> ref/source.mp4, poster, source.json
tools/extract_frames.py    -> ref/frames/*.png, contact sheet, ref/measures.json
tools/analyze_*.py         -> ref/wave_fit.json / ref/network_fit.json
tools/capture.py           -> out/frames, recreation.mp4, recreation.gif, compare.png
tools/compare_stats.py     -> reference vs recreation, same measurements
tools/check_loop.py        -> seam vs neighbour ratio (seamless-loop proof)
tools/smoke_test.py        -> page loads clean, panel + renderAt work
```

`01-vid2jsreact` adds `analyze_wave.py`; `02-vid2jsreact` adds
`analyze_network.py`, `check_render_determinism.py` and `debug_page.py`. The
reasoning and the fitted numbers are written up in each folder's `ANALYSIS.md`.

Both cores expose the same shape, so the two projects are interchangeable in a page:

```js
import { createParticleWave } from './src/particleWave.js';   // 01
import { createNetworkSphere } from './src/networkSphere.js'; // 02
// ...
widget.play();          // rAF-driven playback + watchdog for throttled tabs
widget.pause();
widget.getState();      // { playing, t01, fps, ticks, reducedMotion, ... }
widget.renderAt(0.25);  // pure function of loop phase: 0 = start, 1 = end
widget.setOptions({ ... });
widget.resize();
widget.dispose();
```

Every animated term uses an **integer** number of cycles per loop, so
`renderAt(1)` is pixel-identical to `renderAt(0)` and the loop has no visible
seam. Default loop lengths are fitted to the references: `10 s`
(`loopSeconds: 10`) for the wave, `10.4 s` for the sphere.

### Running 01 / 02

The demo pages use ES modules, so `file://` is blocked by CORS — serve the
folder over HTTP:

```cmd
cd 01-vid2jsreact
python -m http.server 8080
:: or: npm start
```

then open <http://localhost:8080/>. Both demos default to port 8080, so run one
at a time. Useful URL parameters (shared by both): `?t=0.42` start phase,
`?still=1` render one frame, `?ui=0` hide the UI, `?debug=1` show timing,
`?maxDpr=1` cap the pixel ratio, and any numeric option
(`?glow=0.8&sphereRadius=0.45`). **Space** toggles play/pause, **H** the tuning
panel.

## Self-contained widgets (`03-set-single-file-html`)

Each widget is one HTML file: markup, CSS and an embedded classic `<script>`.
There are no libraries, no imports and no server — open the file over `file://`
and it runs.

| file | subject | controls |
| --- | --- | --- |
| `atomic-02.html` | atom with a lagging electron vortex | sliders + pad |
| `atomic-01b.html` | earlier `atomic-02` layout | same |
| `atomic-03.html` | **Liquid Silk Waves** | sliders + pad |
| `js-react-01.html` | **Hex Surface 01** | sliders + pad |

All four expose twelve sliders and a draggable palette pad (hue on the
horizontal axis, lightness on the vertical), plus a colour-mode toggle,
randomise and pause.

What drives each one:

- **`atomic-02`** — 3D-projected orbits whose angular momentum is precessed by
  the X/Y/Z sliders, so an electron paints a rosette instead of retracing a
  circle. The nucleus flies forward, the electrons lag behind it and vortex
  strength squeezes the rings into a funnel. Trails are ring buffers trimmed by
  swept arc angle rather than by frame count.
- **`atomic-01b`** — same lifecycle and controls, older panel CSS and shorter
  trail/lag constants; kept as the earlier layout iteration.
- **`atomic-03`** — a damped 2D wave equation (explicit finite differences over
  a 5-point Laplacian) driven by three directional swell octaves whose angular
  frequency follows the deep-water dispersion relation `omega = sqrt(g k)`. The
  film is shaded per pixel from the field gradient (Lambert, two-lobe
  Blinn-Phong silk sheen, Fresnel rim, refracted backlight) into one
  `ImageData`.
- **`js-react-01`** — every pillar obeys a damped spring plus a coupling term
  over its six neighbours (the discrete Laplacian), integrated semi-implicitly
  in fixed 1/120 s steps so an impulse spreads as a wave. The lattice is
  projected through a perspective camera and each column is drawn as a lit
  prism.

The briefs these were built from are in [`PROMPT.md`](./03-set-single-file-html/PROMPT.md);
the design notes and the two implementation runs are in that folder's `SUMMARY.md`.

Each widget reacts to the pointer: move to nudge the camera (atom), drag
across the film to drop ripples (liquid silk), and move to stir or press-drag
to push the lattice (hex surface). **Space** pauses, **R** randomises, **M**
toggles monochrome where the widget has it, and the palette pad is a
focusable canvas — tab to it and use the arrow keys instead of dragging.

## Repository conventions

- **`PROMPT.md`** — the verbatim brief that produced the folder's work.
- **`PLAN.md`** — the approved plan (approach, decisions, verification steps).
- **`ANALYSIS.md`** — measurements from the reference and what was fitted.
- **`SUMMARY.md`** — what was actually implemented, run by run.
- **`README.md`** — usage: how to run, API, options, tools.
- `ref/`, `ref/frames/` and `out/` are git-ignored — they hold the downloaded
  reference and the rendered comparisons (tens of MB per project).

## Tooling requirements

Only the recreation tools need Python: `numpy`, `imageio-ffmpeg` (which bundles
ffmpeg) and `playwright` driving the locally installed Microsoft Edge
(`channel="msedge"`), so no browser download is required. Serving a page or
opening a `03-` file needs no packages.

> If `python tools/…` reports `ModuleNotFoundError`, the packages are probably
> installed in a different interpreter than the active one — run the tools with
> the full path to the interpreter that has them (e.g.
> `D:\lang\python\python\python.exe tools\…`).

## React wrappers

Both cores are deliberately framework-free, so no core change is needed to use
them from React: create the widget in a mount-only `useEffect`, forward option
changes in a second effect and `dispose()` on unmount. Ready-made
`ParticleWaveCanvas` / `NetworkSphereCanvas` examples are in the `01-` / `02-`
READMEs.

## Attribution

The `ref/source.mp4` files are watermarked **Vecteezy** previews (© the original
authors, free licence with attribution). They are kept as measurement sources
only and are never re-served; all shipped code is original and shares no
assets with the references.
