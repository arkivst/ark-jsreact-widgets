# 01-vid2jsani — particle-wave loop recreated from stock footage

A dependency-free Canvas 2D re-implementation of a stock "abstract digital
particle wave" clip, reverse engineered from the original video. The physics
model, the measurements it was fitted to and the remaining gaps are documented
in [ANALYSIS.md](./ANALYSIS.md).

```
index.html            demo page (canvas + slider panel)
src/particleWave.js   the animation core: createParticleWave(canvas, options)
src/main.js           demo wiring, URL parameters, headless-capture hooks
src/controls.js       slider panel (one slider per option)
tools/                scrape -> frames -> analyse -> render -> compare
ref/                  downloaded reference (mp4, poster, frames, measurements)
out/                  rendered loop (frames, recreation.mp4, gif, compare.png)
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
| `?maxDpr=1` | cap the device-pixel ratio (halves the pixel cost on slow/software-rendered machines) |
| `?sheetBrightness=1.2&swellAmplitude=0.2` | override any numeric option |

Playback is entirely client-side — there is **no API call, no build step and
nothing to start**: `src/main.js` calls `wave.play()` on load, which schedules
`requestAnimationFrame` (plus a watchdog for throttled tabs). The transport bar
bottom-left shows ▶/⏸, the loop phase and the current fps; **Space** toggles
play/pause, **H** toggles the slider panel.

## Troubleshooting: "it renders but doesn't animate"

There is no REST call involved. If the canvas is static while the sliders still
re-render it, check in DevTools (F12 → Console):

```js
window.__wave.getState()                                  // { playing, ticks, fps, reducedMotion, ... }
matchMedia('(prefers-reduced-motion: reduce)').matches    // true = OS/browser reduced motion
window.__wave.getState().ticks                            // should keep increasing
```

* `playing: true` but `ticks` frozen → the tab/window is throttled; the built-in
  watchdog keeps time moving, and `?debug=1` shows the tick count climbing.
* `fps` below ~10 → the machine is software-rendering. Add `?maxDpr=1`, and/or
  lower `sheetColumns` / `sheetRows` in the panel.
* `reducedMotion: true` → the page now **plays anyway** and shows an amber
  "reduced motion" badge; Space pauses. (Windows: Settings → Accessibility →
  Visual effects → *Animation effects* controls this flag.)
* Nothing at all responding → the page was opened via `file://`; ES modules need
  the HTTP server from the step above.

## API

```js
import { createParticleWave } from './src/particleWave.js';

const wave = createParticleWave(document.querySelector('canvas'), {
  swellAmplitude: 0.12,
  dotColor: '#1ed0b8',
});

wave.play();          // drive time with requestAnimationFrame
wave.pause();         // stop (state is kept)
wave.getState();      // { playing, t01, elapsed, loopSeconds, reducedMotion, ticks, lastFrameMs, fps }
wave.renderAt(0.25);  // deterministic render: 0 = loop start, 1 = loop end
wave.setOptions({ rippleCyclesX: 12 });
wave.resize();        // after layout changes (ResizeObserver does this already)
wave.dispose();
```

`renderAt(t)` is a pure function of `t`, and every wave term uses an integer
number of cycles per loop, so `renderAt(1)` is identical to `renderAt(0)` — the
loop has no seam (verified: `tools/check_loop.py`, seam/neighbour ratio 1.00).

## Options

All options and their fitted defaults live in `DEFAULT_OPTIONS`
(`src/particleWave.js`) and are documented in ANALYSIS.md §6.

| group | options | what they do |
| --- | --- | --- |
| loop + palette | `loopSeconds`, `background`, `dotColor`, `coreColor`, `glow` | timing and colours |
| wave | `swellAmplitude`, `swellCyclesX`, `swellCyclesPerLoop`, `rippleAmplitude`, `rippleCyclesX`, `rippleCyclesPerLoop`, `depthSwellAmplitude`, `depthSwellCyclesPerLoop`, `phaseSpread`, `heightNoise` | height field; harmonics are 2 / 5 / 1 cycles per loop (coprime, so the true period is the full 10 s) |
| camera | `cameraHeight`, `pitchDeg`, `horizonY`, `focal` | grazing view; `cameraHeight` near 0 collapses the sheet into a band |
| sheet lattice | `sheetColumns`, `sheetRows`, `sheetAngleDeg`, `sheetNearZ`, `sheetFarZ`, `sheetJitter` | ray angles + geometric depth rings |
| sheet dots | `sheetDotRadius`, `sheetMinPx`, `sheetMaxPx`, `sheetBrightness`, `sheetVariation`, `sheetFogStart`, `sheetFogEnd`, `twinkle` | perspective dot size, fog, per-dot spread |
| fan | `fanRays`, `fanRings`, `fanCenterY`, `fanInnerRadius`, `fanOuterRadius`, `fanInnerDotPx`, `fanOuterDotPx`, `fanBrightness`, `fanDensity`, `fanWavePx`, `fanWaveFalloff`, `fanSwayDeg`, `fanJitter` | the out-of-focus veil around the vanishing point |

## Tools

```cmd
python tools/scrape_vecteezy.py     :: download ref/source.mp4 + poster + source.json
python tools/extract_frames.py      :: ref/frames/*.png, contact sheet, measures.json
python tools/analyze_wave.py        :: ref/wave_fit.json (ridge, harmonics, dots)
python tools/capture.py             :: out/frames, recreation.mp4, recreation.gif, compare.png
python tools/capture.py --frames 25 --no-video --opt fanJitter=0.4
python tools/compare_stats.py       :: reference vs recreation, same measurements
python tools/check_loop.py          :: seamless-loop check (seam vs neighbour ratio)
python tools/smoke_test.py          :: page loads clean, panel + renderAt work
```

`capture.py` drives the locally installed Microsoft Edge via Playwright
(`channel="msedge"`), so no browser download is required. Python deps:
`numpy`, `imageio-ffmpeg` (bundles ffmpeg), `playwright`.

> **Interpreter note.** The tools need those three packages. On this machine they
> are installed in `D:\lang\python\python\python.exe`; an activated repo venv
> (e.g. `agentic-ai-local\.venv`) does not have them, so if `python tools/…`
> reports `ModuleNotFoundError`, run it as
> `D:\lang\python\python\python.exe tools\…`. Serving the page needs no packages.

## React wrapper (follow-up)

The core is deliberately framework-free, so wrapping it is a few lines — no
changes needed in `particleWave.js`:

```jsx
import { useEffect, useRef } from 'react';
import { createParticleWave } from './particleWave.js';

export function ParticleWaveCanvas({ options }) {
  const canvasRef = useRef(null);
  const waveRef = useRef(null);

  useEffect(() => {
    waveRef.current = createParticleWave(canvasRef.current, options);
    waveRef.current.play();
    return () => waveRef.current?.dispose();
  }, []);                       // create once

  useEffect(() => {
    waveRef.current?.setOptions(options ?? {});
  }, [options]);                // live tweaks

  return <canvas ref={canvasRef} style={{ width: '100%', height: '100%', display: 'block' }} />;
}
```

`dispose()` cancels the animation frame and clears the canvas; `setOptions()`
rebuilds the lattice only when lattice options change.

## Reference video

`ref/source.mp4` is the watermarked **Vecteezy** preview of item `8704537`
(© the original author, free licence with attribution). It is kept here as the
measurement source only — the shipped animation is original code and shares no
assets with it. `ref/frames/` and `out/` are git-ignored (≈90 MB each).
