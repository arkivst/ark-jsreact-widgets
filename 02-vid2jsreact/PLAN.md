# PLAN — scrape + reverse-engineer + recreate the network-sphere loop

Status: **done** (all phases below completed; see ANALYSIS.md for results and
known gaps).

## Decisions taken

| decision | choice |
| --- | --- |
| Deliverable form | zero-dependency ES module core (`src/networkSphere.js`) + standalone demo page; React wrapper documented as a follow-up (README) |
| Renderer | Canvas 2D, `globalCompositeOperation = 'lighter'`, pre-rendered sprites, no third-party libs |
| ffmpeg | `pip install imageio-ffmpeg` (bundled binary, no admin/PATH changes) |
| Headless verification | Playwright (Python) driving the installed Microsoft Edge — no browser download |
| Reference asset | watermarked Vecteezy preview, used only as a measurement source; `ref/frames/`, `out/` git-ignored |
| Loop length | 10.4 s / 260 frames at 25 fps, same as the reference encode (the reference itself does not loop; the recreation does) |
| Colour separation | channel differences (`min(G,B)−R` for cyan, `min(R,1.35G)−B` for ember) so the grey watermark cancels out |
| Reduced motion | **autoplay anyway** + informational amber badge, with a ▶/⏸ transport bar and Space shortcut |

## Phases

1. **Scrape** — `tools/scrape_vecteezy.py` resolves the item page, extracts the
   public preview MP4 + poster with regex, streams them into `ref/`, writes
   `ref/source.json`. Result: 1024×576, 25 fps, 10.41 s, 260 frames, 3,715,545 B.
2. **Extract + measure** — `tools/extract_frames.py`: 260 PNGs, 5×5 contact
   sheet, `ref/measures.json` (palette, local maxima, motion, loop seam).
   `tools/analyze_network.py`: cyan/ember masks, globe centre + radius, radial
   profile, node statistics, mass timelines and harmonics → `ref/network_fit.json`.
3. **Reverse engineer** — recovered geometry (Fibonacci shell with neighbour
   links and partial great-circle arcs, an inner counter-rotating ember network
   with a spark cloud, radiating strands with travelling bright heads, a
   defocused chamber, a slowly drifting camera) and the palette; documented in
   ANALYSIS.md §4–§6.
4. **Recreate** — `src/networkSphere.js`, `src/main.js`, `src/controls.js`,
   `index.html`.
5. **Verify** — `tools/capture.py` (260 frames → mp4/gif/compare),
   `tools/compare_stats.py` (same metrics both sides), `tools/check_loop.py`
   (seam ratio 1.10–1.22), `tools/smoke_test.py` (15/15 PASS, 0 console errors).

## Tuning log (highlights)

* First pass had a 240-fibre sunburst: the strand fan had to be split into
  lobes (45 % right, 25 % left, 15 % up, 15 % anywhere) with five fade chunks.
* Drawing every globe link at one averaged alpha turned the mesh into uniform
  gauze. Links are now bucketed by brightness (4 buckets), which is what gives
  the reference's "a few hot links, many faint ones" look.
* The ember core renders as a solid gold disc with a uniform spark ball: adding
  16–20 cluster centres (and, later, drastically reducing the core link count)
  was necessary to get dark gaps and knots.
* Scattering bokeh over the whole frame made it look like an aquarium; the
  chamber blobs are now rejected inside 1.12 × the globe radius.
* A bloom pass (1/5-resolution copy added back with `lighter`) supplies the
  glow that a flat additive canvas otherwise lacks.
* The reference's own loop seam is ~10 neighbour steps (it is not a loop); the
  recreation uses integer harmonics for every term, so it is seamless.

## Known follow-ups

* Net texture: the reference's mesh is fuzzier and less regular (see
  ANALYSIS.md §8).
* Dark corridor racks are approximated by pylons; a real 3D set would need
  geometry, not sprites.
* Optional React wrapper (README has a ready-to-paste component).
* Re-fit against the 4K original if a licensed copy becomes available.
