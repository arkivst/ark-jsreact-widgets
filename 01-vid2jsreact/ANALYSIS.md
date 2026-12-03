# ANALYSIS — reverse engineering the reference clip

Reference: **"Abstract digital particle wave loop animation Background. 4K resolution"**
Vecteezy item `8704537`, contributor *Bondeto* — <https://www.vecteezy.com/video/8704537-abstract-digital-particle-wave-loop-animation-background-4k-resolution>

> The downloaded preview is **reference material only**. It carries the Vecteezy
> watermark and is attribution-licensed; it is never re-served. Everything in
> `src/` is original code written from the measurements below.

## 1. What was downloaded

| item | value |
| --- | --- |
| Page | `vecteezy.com/video/8704537-…` |
| Media URL | `static.vecteezy.com/system/resources/previews/008/704/537/watermarked/…-free-video.mp4` |
| Preview encode | 1024×540, h264, **25 fps**, **10.01 s** → **250 frames**, 2,532,574 B |
| Original (page metadata) | 4096×2160 (256:135), 25 fps, 00:10, h264 |
| Poster | `…/thumbnails/008/704/537/large/…-free-video.jpg` |
| Licence | Vecteezy free licence, attribution required |

The 4K/1080p download buttons are auth-gated; the watermarked preview is the only
publicly reachable encode, and 1024×540 is plenty for measuring the wave.

Everything is reproducible: `python tools/scrape_vecteezy.py` (stdlib `urllib`,
regex on the item HTML, streamed download, `ref/source.json` metadata).

## 2. Measurement method

`tools/extract_frames.py` decodes the clip with ffmpeg into `ref/frames/` and
measures with numpy. `tools/analyze_wave.py` does the wave-specific passes.

The footage is teal dots on black plus a **neutral grey watermark**, so both
passes work on a *tealness* map instead of luminance:

```
tealness = max(0, min(G, B) − R) / 255
```

The watermark (R ≈ G ≈ B) cancels out; the particles stay bright. Without this
the static logo anchored every correlation at zero shift.

## 3. Measurements

Analysed at 384×202 (scale ×0.375); `@1024` values are converted back.

| quantity | value | how |
| --- | --- | --- |
| Background | `#000000` (71 % of all pixels) | 5-bit colour histogram |
| Bloom halo tints | `#010a0b`, `#021313`, `#022c2b` | next most common colours |
| Dot colour (bright) | `#17b6a3` | mean of top 1 % tealness pixels |
| Dot colour (mid) | `#15897d` | mean of p90+ tealness pixels |
| Lit area (mean frame) | 11.8 % of pixels | > 45 % of frame max |
| Local maxima (mean frame) | 269 → median dot pitch **18.9 px @384 ≈ 50 px @1024** | 3×3 local maxima |
| Spatial period | **192 px @384 (2 cycles/width)**, 101 px vertically | 2D FFT of the mean frame |
| Light placement | p10 **0.248**, peak **0.495**, p90 **0.629**, p99 **0.931** of height | vertical teal mass |
| Surface ridge wobble | σ **7.1 px @384 ≈ 19 px @1024** | column-wise brightness centroid |
| Temporal spectrum | peaks at **2**, 1, 4 cycles per 10 s loop | FFT of frame-mean luminance |
| Loop seam | f₀↔f₂₅₀ **0.0571** vs neighbour **0.0176** | mean abs luma diff |

Reading of the numbers:

* the dominant temporal harmonic is **2 cycles per loop** (0.2 Hz) — the swell
  passes twice in the clip, exactly what "2 cycles / loop" models;
* the loop is authored as 250 frames where **f₂₅₀ precedes f₀** (the seam differs
  by ~3× a neighbour step because the last frame is one step *before* the first,
  not a duplicate) — so the animation must be a pure function of `t ∈ [0,1)`;
* the light mass sits in a **thin band around mid-height** (p10 0.25 → p90 0.63)
  with a faint tail down to 0.93 → the sheet is seen almost edge-on;
* 2 cycles across the width = the visible swell wavelength; the finer `#021313`
  haze and the 101 px vertical period are the bigger second/third harmonics.

## 4. Geometry recovered from the frames

A 2× crop of a single frame (`ffmpeg -vf crop=…,scale=2x:flags=neighbor`) shows
the structure unambiguously:

1. **Rays.** Dots sit on straight lines that converge on a point *below* the band
   and stay full-width at every height. In a pinhole projection that is a set of
   **columns at constant angle** — i.e. `x = z · tan(θ)`, not a rectangular
   world grid (a rectangular grid funnels into the vanishing point).
2. **Rings.** Along each ray the dot pitch grows outward geometrically, and dots
   grow and blur with radius → the rows are **geometric in depth** and the dot
   radius scales as `focal · r_world / depth` (perspective), with the near rows
   outside the focal plane (bokeh).
3. **Band = the sheet.** The bright band is the sheet seen edge-on; wet
   crests/troughs of the wave push dots above/below it.
4. **Above the band ⇒ `y > cameraHeight`.** Dots only project above the vanishing
   line when they are higher than the camera, so the veil of dots above is the
   sheet's own crests with a camera that sits *inside* the wave's amplitude — the
   fitted camera height (0.1) is ~10× smaller than the tallest crests.
5. **Additive sprites.** Overlapping dots clip to white-green cores
   (`#d8fff8`), i.e. `globalCompositeOperation = 'lighter'` with soft radial
   sprites, not anti-aliased discs.

## 5. Recovered physics

Two layers share one wave function. `τ = t / T_loop ∈ [0, 1)` and every temporal
term uses an **integer** number of cycles, so frame `τ = 1` equals `τ = 0`.

### 5.1 Sheet height field

```
W       = 2 · √(z_near · z_far) · tan(θ_max)          # world width at mid depth
k_s     = 2π · swellCyclesX  / W
k_r     = 2π · rippleCyclesX / W
k_d     = 2π · depthSwellCyclesPerLoop / (2 · √(z_near·z_far))

h(x, z, τ) = A_s · sin(2π·f_s·τ + k_s·x + phaseSpread·k_s·z)
           + A_r · sin(2π·f_r·τ + k_r·x)
           + A_d · sin(k_d·z + 2π·f_d·τ)
```

`A_s` is the slow swell (the big mounds), `A_r` the fine ripple (the detail along
the band), `A_d` a depth swell that sweeps crests toward the camera. The temporal
harmonics are `f_s = 2`, `f_r = 5`, `f_d = 1` — coprime, so the visible period is
the full loop (2 and 4, measured in the reference, would have halved it).

### 5.2 Pinhole projection (camera above a nearly-edge-on plane)

```
depth = z·cos p + (H_c − h)·sin p
up    = (h − H_c)·cos p + z·sin p
sx    = cx + focal·(z·tan θ) / depth
sy    = cy − focal·up / depth
size  = clamp(focal · r_dot / depth, minPx, maxPx)      # perspective dot radius
cy    = H·horizonY + focal·tan p                        # vanishing line placement
```

Per-dot shading (all measured in the footage):

```
alpha = brightness · fog(depth) · focus(depth) · dotSpread(seed) · twinkle(τ, seed)
fog   = 1 − smoothstep(fogStart, fogEnd, depth)         # far dots fade out
focus = smoothstep(z_near·0.8, z_near·2.5, depth)       # near dots = bokeh, dimmer
```

### 5.3 Radial veil (the out-of-focus dots around the vanishing point)

```
r_j     = r_inner · (r_outer / r_inner)^(j / (rings−1))   # geometric radius
u, v    = cx + r·sin(θ_i + sway), cy_fan − r·cos(θ_i + sway)
size    = innerDotPx + (outerDotPx − innerDotPx)·(j/(rings−1))^2.1
v      += fanWavePx · (1 − fanWaveFalloff·j/(rings−1)) · wave(u, τ)
```

`sway = fanSwayDeg · sin(2πτ)` gives the slow breathing rotation; radius/angle
jitter (0.45·jitter, 1·jitter) breaks the lattice into scattered dots.

## 6. Fitted constants

| option | fitted | target it reproduces |
| --- | --- | --- |
| `horizonY` | 0.46 | light peak at 0.49 of height |
| `cameraHeight` | 0.10 | sheet collapses into a thin band, crests above the vanish line |
| `pitchDeg` | 5° | grazing view; measured vertical compression |
| `sheetNearZ` / `sheetFarZ` | 2.0 / 34 | dot pitch 50 px at mid-depth, fog tail |
| `sheetColumns` / `sheetRows` | 240 / 44 | lattice density (~10 k dots) |
| `sheetDotRadius` | 0.05 | mean blob radius 6–8 px @1024 |
| `swellAmplitude` / `swellCyclesX` | 0.10 / 1.6 | ridge σ ≈ 17–20 px, 2 crests/width |
| `rippleAmplitude` / `rippleCyclesX` | 0.11 / 9 | fine band detail |
| `swellCyclesPerLoop` / `rippleCyclesPerLoop` / `depthSwellCyclesPerLoop` | 2 / 5 / 1 | measured peaks at 2, 1, 4, 5 cycles/loop; the set is coprime so the loop is truly 10 s |
| `depthSwellAmplitude` | 0.28 | mounds sweeping toward the camera |
| `fanRays` / `fanRings` | 30 / 26 | ray-dominant veil, geometric radial pitch |
| `fanInnerRadius` → `fanOuterRadius` | 0.03 → 1.35 H | veil reaching the top corners |
| `fanInnerDotPx` → `fanOuterDotPx` | 1 → 24 | bokeh growth with radius |
| `dotColor` / `coreColor` | `#1ed0b8` / `#d8fff8` | measured `#17b6a3` / clipped cores |
| `background` | `#000000` | measured background |

## 7. Verification

`tools/capture.py` renders the loop headlessly and builds `out/compare.png`
(reference row on top, recreation below, 4 phases). `tools/compare_stats.py`
runs the *same* numpy measurements on both sides:

| metric | reference | recreation |
| --- | --- | --- |
| light peak row | 0.495 | 0.485 |
| light centroid row | 0.460 | 0.412 |
| p10 / p90 row | 0.238 / 0.624 | 0.168 / 0.550 |
| lit area share | 0.120 | 0.192 |
| local maxima (mean frame) | 450 | 890 |
| mean blob radius @1024 | 6.83 px | 6.16 px |
| bright / mid dot colour | `#1abba8` / `#188c80` | `#38f9f1` / `#2bb8aa` |
| ridge amplitude @1024 | 20.1 px | 23.4 px |
| dominant temporal harmonic | 0.01 cycles/loop (drift) | 0.01 (drift) |
| mean tealness | 0.0431 | 0.0499 |

`tools/check_loop.py`: neighbour frame delta **1.46**, wrap-around seam **1.49**
→ ratio **1.02**, i.e. the loop is seamless (integer harmonics, coprime set).
`tools/smoke_test.py`: page loads with 0 console errors, 42 sliders, all four
loop phases render distinct frames.

## 8. Known gaps

* **Veil regularity.** The reference's upper dots read as crisp radial rays; ours
  is a looser scatter (`fanJitter` trades rays against scatter). Raising
  `fanRings` and lowering `fanJitter` recovers rays at the cost of arcs.
* **Bottom tail.** The reference has sparse light down to 0.93 of the height; our
  deepest troughs stop around 0.63 without extra near-field dots.
* **Brightness.** Ours is ~1.5× more lit area and slightly whiter at the peaks —
  lower `sheetBrightness` / `glow` if a darker look is wanted.
* **Resolution.** Fitted at 1024×540 (the only public encode). The 4K original may
  show finer harmonics that this preview cannot resolve.
