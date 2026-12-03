# 02-vid2jsani — digital network sphere recreated from stock footage

A dependency-free Canvas 2D re-implementation of a stock "visualized digital
network sphere" clip, reverse engineered from the original video. The physics
model, the measurements it was fitted to and the remaining gaps are documented
in [ANALYSIS.md](./ANALYSIS.md).

```
index.html              demo page (canvas + slider panel)
src/networkSphere.js    the animation core: createNetworkSphere(canvas, options)
src/main.js             demo wiring, URL parameters, headless-capture hooks
src/controls.js         slider panel (one slider per option)
tools/                  scrape -> frames -> analyse -> render -> compare
ref/                    downloaded reference (mp4, poster, frames, measurements)
out/                    rendered loop (frames, recreation.mp4, gif, compare.png)
```

## Run it

The page uses ES modules, so it must be served over HTTP (`file://` is blocked by
CORS):

```cmd
python -m http.server 8080
:: or: npm start
```

then open <http://localhost:8080/>. Press **H** to toggle the tuning panel.

URL parameters:

| parameter | effect |
| --- | --- |
| `?t=0.42` | render that loop phase (0..1) instead of starting at 0 |
| `?still=1` | render one frame, no animation (used by the capture tool) |
| `?ui=0` | hide the panel, the transport bar and the hint (capture mode) |
| `?debug=1` | show loop phase, frame time and tick count in the transport bar |
| `?maxDpr=1` | cap the device-pixel ratio (halves the pixel cost on slow machines) |
| `?sphereRadius=0.45&bloom=0.5` | override any numeric option |

Playback is entirely client-side — there is **no API call, no build step and
nothing to start**: `src/main.js` calls `sphere.play()` on load, which schedules
`requestAnimationFrame` (plus a watchdog for throttled tabs). The transport bar
bottom-left shows ▶/⏸, the loop phase and the current fps; **Space** toggles
play/pause, **H** toggles the slider panel.

## Troubleshooting: "it renders but doesn't animate"

There is no REST call involved. If the canvas is static while the sliders still
re-render it, check in DevTools (F12 → Console):

```js
window.__sphere.getState()                                // { playing, ticks, fps, ... }
matchMedia('(prefers-reduced-motion: reduce)').matches    // true = OS/browser reduced motion
window.__sphere.getState().ticks                          // should keep increasing
```

* `playing: true` but `ticks` frozen → the tab/window is throttled; the built-in
  watchdog keeps time moving, and `?debug=1` shows the tick count climbing.
* `fps` below ~15 → software rendering. Add `?maxDpr=1` and/or lower
  `globeNodes` / `coreSparks` / `bokehCount` in the panel.
* `reducedMotion: true` → the page **plays anyway** and shows an amber
  "reduced motion" badge; Space pauses.
* Nothing at all responding → the page was opened via `file://`; ES modules need
  the HTTP server from the step above.

## API

```js
import { createNetworkSphere } from './src/networkSphere.js';

const sphere = createNetworkSphere(document.querySelector('canvas'), {
  sphereRadius: 0.42,
  emberColor: '#ff8f2e',
});

sphere.play();          // drive time with requestAnimationFrame
sphere.pause();         // stop (state is kept)
sphere.getState();      // { playing, t01, elapsed, loopSeconds, reducedMotion, ticks, lastFrameMs, fps }
sphere.renderAt(0.25);  // deterministic render: 0 = loop start, 1 = loop end
sphere.setOptions({ globeRotationCycles: 2 });
sphere.resize();        // after layout changes (ResizeObserver does this already)
sphere.dispose();
```

`renderAt(t)` is a pure function of `t`, and every animated term (globe spin,
core spin, pulse, strand flow, camera sway, bokeh drift) uses an **integer**
number of cycles per loop, so `renderAt(1)` is identical to `renderAt(0)` — the
loop has no seam (verified: `tools/check_loop.py`).

## Options

All options and their fitted defaults live in `DEFAULT_OPTIONS`
(`src/networkSphere.js`) and are documented in ANALYSIS.md §6.

| group | options | what they do |
| --- | --- | --- |
| loop + palette | `loopSeconds`, `background`, `netColor`, `netCoreColor`, `emberColor`, `emberCoreColor`, `glow`, `vignette`, `haloAlpha`, `haloRadius`, `bloom` | timing, colours, atmosphere and the cheap bloom pass |
| camera | `centreX`, `centreY`, `sphereRadius`, `cameraSwayPx`, `cameraSwayY`, `cameraSwayCycles`, `cameraZoom`, `cameraZoomCycles`, `rollDeg`, `tiltDeg`, `perspective` | globe placement and the slow drift/zoom/roll |
| globe mesh | `globeNodes`, `globeNeighbours`, `globeNodePx`, `globeNodeBrightness`, `globeLimbBoost`, `globeBackDim`, `globeLinkAlpha`, `globeLinkWidth`, `globeRotationCycles`, `globeWobbleDeg`, `globeShellJitter`, `rimAlpha` | Fibonacci point cloud, k-nearest links (brightness-bucketed), limb glow |
| arcs | `arcCount`, `arcAlpha`, `arcWidth`, `arcSegments` | partial great-circle strands sweeping over the globe |
| ember core | `coreRadius`, `coreOffsetX`, `coreOffsetY`, `coreNodes`, `coreNeighbours`, `coreNodePx`, `coreNodeBrightness`, `coreLinkAlpha`, `coreLinkWidth`, `coreSparks`, `sparkPx`, `sparkBrightness`, `sparkDrift`, `coreRotationCycles`, `corePulse`, `corePulseCycles`, `coreGlowAlpha`, `coreGlowRadius` | the orange network sphere inside the globe |
| fibres | `fibreCount`, `fibreInnerRadius`, `fibreLengthMin`, `fibreLengthMax`, `fibreAlpha`, `fibreWidth`, `fibreFlowCycles`, `fibreBend`, `fibreBiasDeg` | radiating data strands with travelling bright heads |
| bokeh | `bokehCount`, `bokehRadiusMin`, `bokehRadiusMax`, `bokehAlpha`, `bokehEmberShare`, `bokehStretch`, `bokehBars`, `bokehDriftPx`, `bokehCycles`, `hotspotCount`, `hotspotAlpha` | defocused chamber light + hot capsules on the limb (kept out of the globe) |
| look | `glow`, `vignette`, `bloom`, `haloAlpha`, `haloRadius` | sprite softness, atmosphere and the bloom pass |
| chamber | `gantryCount`, `gantryAlpha` | dark corridor pylons framing the globe |

## Tools

```cmd
python tools/scrape_vecteezy.py     :: download ref/source.mp4 + poster + source.json
python tools/extract_frames.py      :: ref/frames/*.png, contact sheet, measures.json
python tools/analyze_network.py     :: ref/network_fit.json (globe fit, palette, harmonics)
python tools/capture.py             :: out/frames, recreation.mp4, recreation.gif, compare.png
python tools/capture.py --frames 25 --no-video --opt sphereRadius=0.45
python tools/compare_stats.py       :: reference vs recreation, same measurements
python tools/check_loop.py          :: seamless-loop check (seam vs neighbour ratio)
python tools/check_render_determinism.py :: renderAt(0) vs renderAt(1) pixel check
python tools/smoke_test.py          :: page loads clean, panel + renderAt work
python tools/debug_page.py          :: dump console/page errors for a URL query
```

`capture.py` drives the locally installed Microsoft Edge via Playwright
(`channel="msedge"`), so no browser download is required. Python deps:
`numpy`, `imageio-ffmpeg` (bundles ffmpeg), `playwright`.

> **Interpreter note.** On this machine the tools are installed in
> `D:\lang\python\python\python.exe`; an activated repo venv does not have them,
> so if `python tools/…` reports `ModuleNotFoundError`, run it as
> `D:\lang\python\python\python.exe tools\…`. Serving the page needs no packages.

## React wrapper (follow-up)

The core is deliberately framework-free, so wrapping it is a few lines — no
changes needed in `networkSphere.js`:

```jsx
import { useEffect, useRef } from 'react';
import { createNetworkSphere } from './networkSphere.js';

export function NetworkSphereCanvas({ options }) {
  const canvasRef = useRef(null);
  const sphereRef = useRef(null);

  useEffect(() => {
    sphereRef.current = createNetworkSphere(canvasRef.current, options);
    sphereRef.current.play();
    return () => sphereRef.current?.dispose();
  }, []);                       // create once

  useEffect(() => {
    sphereRef.current?.setOptions(options ?? {});
  }, [options]);                // live tweaks

  return <canvas ref={canvasRef} style={{ width: '100%', height: '100%', display: 'block' }} />;
}
```

`dispose()` cancels the animation frame and clears the canvas; `setOptions()`
rebuilds the point clouds only when a structural option changes.

## Reference video

`ref/source.mp4` is the watermarked **Vecteezy** preview of item `52261098`
(© the original author, free licence with attribution). It is kept here as the
measurement source only — the shipped animation is original code and shares no
assets with it. `ref/frames/` and `out/` are git-ignored.
