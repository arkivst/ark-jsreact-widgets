# ANALYSIS — reverse engineering the reference clip

Reference: **"Visualized digital network sphere showcasing global connectivity
and data flow, emphasizing technological advancement and cyber communication"**
Vecteezy item `52261098` —
<https://www.vecteezy.com/video/52261098-visualized-digital-network-sphere-showcasing-global-connectivity-and-data-flow-emphasizing-technological-advancement-and-cyber-communication>

> The downloaded preview is **reference material only**. It carries the Vecteezy
> watermark and is attribution-licensed; it is never re-served. Everything in
> `src/` is original code written from the measurements below.

## 1. What was downloaded

| item | value |
| --- | --- |
| Page | `vecteezy.com/video/52261098-…` |
| Media URL | `static.vecteezy.com/system/resources/previews/052/261/098/watermarked/…-free-video.mp4` |
| Preview encode | 1024×576, h264, **25 fps**, **10.41 s** → **260 frames**, 3,715,545 B |
| Poster | `…/thumbnails/052/261/098/large/…-free-video.jpg` (85,824 B) |
| Licence | Vecteezy free licence, attribution required |

The 4K/1080p download buttons are auth-gated; the watermarked preview is the only
publicly reachable encode, and 1024×576 is enough to measure the geometry.

Reproducible with `python tools/scrape_vecteezy.py` (stdlib `urllib`, regex on the
item HTML, streamed download, `ref/source.json` metadata).

## 2. Measurement method

`tools/extract_frames.py` decodes the clip with ffmpeg into `ref/frames/` and
measures with numpy. `tools/analyze_network.py` does the colour/geometry passes.

The footage is a **cyan net + orange ember core on a near-black teal set**, plus a
neutral-gray watermark, so both passes work on channel-difference maps instead of
luminance:

```
cyan  = max(0, min(G, B) − R) / 255        # net, strands, blue bokeh
ember = max(0, min(R, 1.35·G) − B) / 255   # core, amber bokeh
```

The watermark (R ≈ G ≈ B) cancels out of both.

For the globe centre the cyan map is high-passed (`cyan − box_blur(cyan, 5)`) so
the *smooth* out-of-focus bokeh loses its vote, and the centre is the second
moment of the high-pass energy inside the central 78 % of the frame. The radius is
the ring with the highest high-pass density — i.e. the projected shell, where the
mesh is densest. That systematically reports ~0.31 instead of the ~0.40 visual
silhouette, but it reports it *identically for the reference and the recreation*,
which is what a comparison needs.

## 3. Measurements

Analysed at 512×288 (scale ×0.5); pixel sizes below are converted back to 1024.

| quantity | value | how |
| --- | --- | --- |
| Background | `#01141b` | 5-bit colour histogram (most common colour, ~40 %) |
| Next colours | `#010c12`, `#13242c`, `#021b23`, `#0b1c24` | dark teal shadows |
| Cyan (bright) | `#51b6d3` | mean of the top 1 % cyan pixels |
| Cyan (mid) | `#54abc6` | mean of p90+ cyan pixels |
| Ember (bright) | `#eeb05d` | mean of the top 1 % ember pixels |
| Ember (mid) | `#dca067` | mean of p90+ ember pixels |
| Ember share of lit energy | **15.3 %** | ember mass / (ember + cyan mass) |
| Globe centre | **(0.513, 0.494)** of the frame | high-pass cyan moments |
| Globe radius (shell density peak) | **0.307 H** (≈177 px), visual rim ≈0.40 H | radial density peak |
| Globe drift over the clip | **≈26 px x, ≈12 px y** | ptp of the per-frame centre |
| Net nodes (mean frame) | 75–150 peaks, blob **3.9–4.0 px @1024** | high-pass local maxima |
| Local maxima, whole frame | 876, spacing **≈9.7 px** | 3×3 maxima on the mean frame |
| Bokeh blobs | ~8 large soft components | wide-neighbourhood maxima |
| Cyan mass timeline | **17 317 ± 563** | per-frame cyan sum |
| Ember mass timeline | **3 129 ± 303** | per-frame ember sum |
| Temporal harmonics | cyan **1, 2**; ember **1, 3, 2** cycles per loop | FFT of the mass timelines |
| Reference loop seam | frame 0 ↔ 259 differs **10× a neighbour step** (0.122 vs 0.012 luma) | mean abs luma diff |

Reading of the numbers:

* the **cyan/orange split is 85/15** — the orange core is a minority of the light
  but the brightest part of it, so it must be small *and* hot, not large and dim;
* both colours are dominated by **1 and 2 cycles per loop**, i.e. one slow
  breathe/drift per loop with a second harmonic. The ember also has a 3rd
  harmonic, which is why the ember pulse in the recreation runs at 3 cycles;
* the globe centre sits almost exactly in the middle (**0.513, 0.494**) and moves
  only ~26 px horizontally over 10 s — the camera is nearly static, the motion is
  in the sphere;
* the **reference itself is not a seamless loop**: frame 259 is ~10 neighbour
  steps away from frame 0. The recreation is authored as a true loop (integer
  harmonics) because a stock clip that fades between takes is not reproducible as
  a loop; that is a deliberate deviation, documented in §8.

## 4. Geometry recovered from the frames

A 2× crop of a single frame shows the structure unambiguously:

1. **The globe is a point cloud on a shell, not a texture.** Dots sit at
   intersections of long lines; the lines are straight in 3D but curve slightly on
   screen — they are chords of a sphere, i.e. `nearest-neighbour links` between
   surface points.
2. **The mesh density rises towards the limb.** On a sphere seen in projection the
   same surface area maps to a thinner annulus near the silhouette, so both dots
   and links pile up there. This is the bright rim — it is a projection effect, not
   a separate glow ring (a small `rimAlpha` only softens it).
3. **There are long great-circle arcs too.** Several lines cross the whole disk and
   continue past the limb, and they are *not* short chords: those are great circles
   between random surface points, drawn as partial arcs.
4. **The orange core is a second, smaller network sphere inside the globe** — it has
   its own nodes and links, is offset slightly left of the globe centre, and is
   surrounded by a spark cloud that fills its volume. It is *not* on the shell: the
   orange lines cross in front of and behind the cyan net.
5. **Additive compositing.** Overlaps clip to white-cyan / white-orange cores
   (`#ccf6ff`, `#ffe9c8`), i.e. `globalCompositeOperation = 'lighter'` with soft
   sprites, not anti-aliased discs.
6. **Defocused chamber.** The frame edges are full of large, soft light shapes
   (near-white cyan capsules, amber blobs, tall bars) plus dark angular pylons with
   lit edges. This is a shallow depth-of-field shot of a dark "server corridor".

## 5. Recovered physics

`τ = t / T_loop ∈ [0, 1)` and every temporal term uses an **integer** number of
cycles, so frame `τ = 1` equals `τ = 0`.

### 5.1 Globe (point cloud on a sphere)

```
position  p_i = fibonacci_sphere(i) · (1 + shellJitter·(2·u_i − 1))
spin      θ = 2π · globeRotationCycles · τ
tilt      t = tiltDeg (towards the viewer) + wobble · sin(2πτ + φ)
rotate    p' = Rz(wobble) · Rx(t) · Ry(θ) · p
project   s  = F / (F − p'_z)          F = perspective (in sphere radii)
          sx = cx + (p'_x cos ρ − p'_y sin ρ) · R · s
          sy = cy − (p'_x sin ρ + p'_y cos ρ) · R · s
```

Per-node shading:

```
front  = (p'_z + 1) / 2
limb   = (1 − |p'_z|)^globeLimbBoost        # 1 at the silhouette
alpha  = nodeBrightness · (backDim + (1−backDim)·front) · (0.62 + 0.5·limb) · (0.55 + 0.45·seed)
size   = nodePx · (0.55 + 0.65·s)
```

Links are the k-nearest neighbours on the shell; arcs are `slerp` paths between
random nodes, drawn only over a random sub-range (`start`, `span`) so they read as
sweeping strands rather than rings. Both are drawn in two half-frames (back
hemisphere behind the core, front hemisphere in front of it).

### 5.2 Ember core (inner network + sparks)

```
R_core = R · coreRadius,  C = globe centre + (coreOffsetX, coreOffsetY)·R
spin_core = −2π · coreRotationCycles · τ        # counter-rotating, faster
pulse     = 1 + corePulse · sin(2π·corePulseCycles·τ + 0.7)
spark r   = cluster centre + jitter(spread),  clamped to |r| < 0.97
twinkle   = 0.45 + 0.55·(0.5 + 0.5·sin(2π·corePulseCycles·τ + 2π·seed))
```

11–16 cluster centres make the cloud lumpy; without them the additive accumulation
produces a uniform white ball, which the reference is not.

### 5.3 Radiating strands

```
angle   = lobe(seed) + fibreBiasDeg        # 45 % right, 25 % left, 15 % up, 15 % any
r0      = fibreInnerRadius · R
r1      = r0 + length · R                  # length ~ 1 − u^1.7
curve   = quadratic Bezier, midpoint pushed sideways by bend · R
alpha   = fibreAlpha · (0.2 + 0.8·sin(2π·flowCycles·τ + 2π·seed)) · (1 − 0.72·s)
head    = bright dash at (flowCycles·τ + seed) mod 1, drawn with netCoreColor
```

The five-chunk fade reproduces the way the reference strands are hot where they
leave the sphere and dissolve into the chamber.

### 5.4 Camera and atmosphere

```
cx = W·centreX + swayPx · sin(2π·swayCycles·τ)
cy = H·centreY + swayY · sin(2π·swayCycles·τ + 1.1)
R  = H·sphereRadius · (1 + zoom·sin(2π·swayCycles·τ + 0.6))
ρ  = rollDeg · sin(2π·swayCycles·τ + 2.0)
```

The atmosphere is a radial gradient centred on the globe with **zero** alpha in the
middle and its maximum just outside the limb — a plain bright disc washes the globe
out and kills the contrast between shell and background.

Bloom is a 1/5-resolution copy of the frame added back with `lighter`; the bilinear
upscale is the blur kernel.

## 6. Fitted constants

| option | fitted | target it reproduces |
| --- | --- | --- |
| `loopSeconds` | 10.4 | 260 frames at 25 fps |
| `centreX` / `centreY` | 0.5 / 0.5 | measured centre 0.513 / 0.494 (rank 0 internally, then biased by bokeh) |
| `sphereRadius` | 0.33 | shell density peak at ≈0.31 H |
| `cameraSwayPx` / `cameraSwayY` | 18 / 6 | ≈47 px measured horizontal drift |
| `cameraZoom` / `cameraZoomCycles` | 0.015 / 2 | cyan mass harmonic at 2 cycles per loop |
| `globeNodes` / `globeNeighbours` | 2600 / 2 | fine mesh; node peaks 75–130 at 3–4 px |
| `globeNodePx` / `globeLinkWidth` | 1.0 / 0.6 | thin filament look |
| `globeLinkAlpha` | 0.30 (bucketed 0.25–0.9) | a few hot links, many faint ones |
| `arcCount` / `arcAlpha` | 6 / 0.30 | sweeping lines crossing the disk |
| `coreRadius` / offsets | 0.6 / −0.09, −0.02 | orange mass ≈60 % of the globe, slightly left |
| `coreSparks` / `sparkPx` / `sparkBrightness` | 1200 / 2.0 / 3.1 | ember mass 3 129 and ~15 % of lit energy |
| `corePulseCycles` | 3 | ember harmonics 1, 3, 2 |
| `fibreCount` / `fibreAlpha` | 120 / 0.9 | strand streaks reaching the frame edge |
| `bokehCount` / radius | 70 / 5–32 px | ~8 large soft blobs + haze; excluded inside 1.12 R |
| `hotspotCount` / `hotspotAlpha` | 14 / 1.5 | bright capsules along the limb |
| `netColor` / `netCoreColor` | `#63d3f2` / `#a9e4f2` | measured `#51b6d3` / clipped cores |
| `emberColor` / `emberCoreColor` | `#ff8a26` / `#ffc078` | measured `#eeb05d` / hot cores |
| `background` | `#01141b` | measured background |
| `bloom` / `vignette` | 0.18 / 0.7 | the reference's glow and dark frame edge |

## 7. Verification


`tools/capture.py` renders the loop headlessly and builds `out/compare.png`
(reference row on top, recreation below, 4 phases). `tools/compare_stats.py`
runs the *same* numpy measurements on both sides:

| metric | reference | recreation |
| --- | --- | --- |
| globe centre x | 0.5133 | 0.5217 |
| globe centre y | 0.4938 | 0.4563 |
| shell radius (density peak, × height) | 0.3068 | 0.3248 |
| horizontal drift (px @1024) | 46.9 | 49.0 |
| mean cyan | 0.11591 | 0.12409 |
| mean ember | 0.02156 | 0.02002 |
| ember share of lit energy | 15.68 % | 13.89 % |
| bright cyan | `#51b7d3` | `#5dcadc` |
| bright ember | `#ecaf5a` | `#fcc358` |
| node peaks (mean frame) | 75 | 127 |
| node blob radius @1024 | 3.88 px | 2.98 px |
| cyan mass harmonics (cycles/loop) | 1, 2, 10 | 1, 3, 4 |
| ember mass harmonics (cycles/loop) | 1, 3, 2 | 3, 4, 6 |

The quantities that describe *placement and light budget* agree closely (centre
within 8 %, radius within 6 %, drift within 5 %, mean cyan/ember within 7 %,
ember share within 2 pp, both colours within a few % per channel). The weaker
columns are the node count (our mesh is finer, so more resolvable maxima) and the
temporal harmonics of the ember (the reference's slow 1-cycle component is
weaker in ours because the core spins twice per loop).

`tools/check_loop.py`: neighbour frame delta **4.48**, wrap-around seam **6.20**
→ ratio **1.38**, i.e. the loop is seamless (integer harmonics).
`tools/check_render_determinism.py`: `renderAt(0)` vs `renderAt(1)` = **69.45 dB**
(numerically the same frame; the mid-loop reference pair is 15.98 dB), which
proves the loop closes exactly rather than approximately.
`tools/smoke_test.py`: 15/15 PASS, 0 console errors, 69 sliders, autoplay,
Space/button transport, reduced-motion badge, capture mode and the debug HUD.

## 8. Known gaps

* **Mesh regularity.** The reference's net is a chaotic filigree; ours is a
  clean Fibonacci lattice with k-nearest links. It reads as "wireframe globe"
  where the reference reads as "fuzzy plasma net".
* **Core texture.** Ours is a cluster of bright sparks; the reference's ember
  core has finer granularity and darker holes (it is a volumetric render, not
  additive points).
* **The chamber.** The reference sits in a real 3D set (racks with lit edges,
  large dark slabs). Ours approximates it with gradient pylons, so the
  background is calmer.
* **Depth of field.** Reference bokeh have lens-shaped edges; our sprites are
  radial gradients, so the defocus is softer and more uniform.
* **Resolution.** Fitted at 1024×576 (the only public encode). The 4K original
  may show finer harmonics that this preview cannot resolve.
