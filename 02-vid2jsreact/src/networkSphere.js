/**
 * Digital network sphere — a dependency-free Canvas 2D reconstruction of the
 * Vecteezy clip "Visualized digital network sphere showcasing global
 * connectivity and data flow" (item 52261098).
 *
 * Reverse engineered from the reference frames; see ../ANALYSIS.md for the
 * measurements this is fitted to and ../README.md for the option reference.
 *
 * Five structures are visible in the footage and reproduced here:
 *
 *  1. GLOBE - a cyan point cloud on a sphere with neighbour links plus long
 *     great-circle arcs. It spins slowly about a tilted axis; front nodes are
 *     bright, back nodes faint, and the limb (silhouette) glows because the
 *     surface is seen edge-on there.
 *  2. EMBER CORE - an orange network sphere *inside* the globe (offset slightly
 *     left/up), with its own nodes, links and a drifting spark cloud. It pulses
 *     twice per loop, matching the measured ember mass harmonics.
 *  3. FIBRES - thin cyan data strands radiating out of the globe into the
 *     chamber, with bright pulses travelling outward along them.
 *  4. BOKEH - defocused light bars/capsules around the frame edge (the dark
 *     "server corridor") plus a few hot capsules just outside the globe's limb.
 *  5. CAMERA - a slow drift/zoom/roll, so the globe never sits dead still.
 *
 * Every temporal term uses an integer number of cycles per loop, so the
 * animation is a pure function of the loop phase and `renderAt(1)` equals
 * `renderAt(0)`.
 */

/** Default look, fitted to the reference: 1024x576, 25 fps, 10.41 s loop. */
export const DEFAULT_OPTIONS = Object.freeze({
  // loop + palette
  loopSeconds: 10.4,
  maxDpr: 2,
  background: '#01141b',
  netColor: '#63d3f2',
  netCoreColor: '#a9e4f2',
  emberColor: '#ff8a26',
  emberCoreColor: '#ffc078',
  glow: 0.7,
  vignette: 0.7,
  haloAlpha: 0.5, // soft cyan atmosphere behind the globe
  haloRadius: 2.0, // × sphere radius

  // camera
  centreX: 0.5, // globe centre, fraction of canvas width
  centreY: 0.5, // globe centre, fraction of canvas height
  sphereRadius: 0.33, // globe radius, fraction of canvas height
  cameraSwayPx: 18, // horizontal drift at 576 px height
  cameraSwayY: 6, // vertical drift at 576 px height
  cameraSwayCycles: 1,
  cameraZoom: 0.015, // ± fraction of the sphere radius per loop
  cameraZoomCycles: 2, // the reference breathes twice per loop
  rollDeg: 0.5,
  tiltDeg: 16, // tilt of the spin axis towards the viewer
  perspective: 5.5, // focal length measured in sphere radii (weak perspective)

  // globe mesh
  globeNodes: 2600,
  globeNeighbours: 2,
  globeNodePx: 1.0,
  globeNodeBrightness: 0.9,
  globeLimbBoost: 0.35,
  globeBackDim: 0.3,
  globeLinkAlpha: 0.3,
  globeLinkWidth: 0.6,
  globeRotationCycles: 1,
  globeWobbleDeg: 1.4,
  globeShellJitter: 0.02, // shell radius wobble; breaks the perfect limb circle
  rimAlpha: 0.35, // soft glow along the silhouette (three stacked arcs)

  // sweeping great-circle arcs
  arcCount: 6,
  arcAlpha: 0.3,
  arcWidth: 1.2,
  arcSegments: 30,

  // ember core
  coreRadius: 0.6, // fraction of the globe radius
  coreOffsetX: -0.09,
  coreOffsetY: -0.02,
  coreNodes: 420,
  coreNeighbours: 1,
  coreNodePx: 1.4,
  coreNodeBrightness: 2.0,
  coreLinkAlpha: 0.4,
  coreLinkWidth: 0.5,
  coreSparks: 1200,
  sparkPx: 2.0,
  sparkBrightness: 3.1,
  sparkDrift: 0.06,
  coreRotationCycles: 2,
  corePulseCycles: 3,
  corePulse: 0.18,
  coreGlowAlpha: 0.6, // soft orange haze filling the core volume
  coreGlowRadius: 0.85, // × globe radius

  // radiating fibres
  fibreCount: 120,
  fibreInnerRadius: 0.9,
  fibreLengthMin: 0.1,
  fibreLengthMax: 1.3,
  fibreAlpha: 0.9,
  fibreWidth: 1.0,
  fibreFlowCycles: 2,
  fibreBend: 0.3,
  fibreBiasDeg: -10, // the strand fan leans slightly right/down like the clip

  // out-of-focus chamber + hot capsules
  bokehCount: 70,
  bokehRadiusMin: 5,
  bokehRadiusMax: 32,
  bokehAlpha: 0.4,
  bokehEmberShare: 0.3,
  bokehStretch: 1.6,
  bokehBars: 0, // share of the bokeh drawn as tall bars instead of capsules
  bokehDriftPx: 12,
  bokehCycles: 1,
  hotspotCount: 14,
  hotspotAlpha: 1.5,
  bloom: 0.18, // cheap downscale-upscale bloom pass

  // corridor pylons framing the globe
  gantryCount: 12,
  gantryAlpha: 1.6,
});

const TAU = Math.PI * 2;
const REFERENCE_HEIGHT = 576; // the fitted pixel sizes are quoted at this height

/**
 * Create a network-sphere animation bound to a canvas.
 *
 * @param {HTMLCanvasElement} canvas
 * @param {Partial<typeof DEFAULT_OPTIONS>} [options]
 */
export function createNetworkSphere(canvas, options = {}) {
  if (!canvas || typeof canvas.getContext !== 'function') {
    throw new TypeError('createNetworkSphere expects an HTMLCanvasElement');
  }

  const context = canvas.getContext('2d', { alpha: false });
  if (!context) {
    throw new Error('2D canvas context unavailable');
  }

  let settings = { ...DEFAULT_OPTIONS, ...options };
  let scene = buildScene(settings);
  const sprites = buildSprites(settings);
  let view = computeView(canvas, settings);

  let rafId = 0;
  let watchdogId = 0;
  let playing = false;
  let elapsed = 0;
  let previous = 0;
  let lastT01 = 0;
  let ticks = 0;
  let lastTickAt = 0;
  let lastFrameMs = 0;
  let fps = 0;
  // Reduced motion is reported, not enforced: the demo autoplays and the UI
  // shows a badge instead of freezing silently.
  const reducedMotion = Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
  const WATCHDOG_INTERVAL_MS = 100;
  const WATCHDOG_STALE_MS = 250;

  function resize() {
    view = computeView(canvas, settings);
    drawFrame(context, view, settings, scene, sprites, lastT01);
  }

  function renderAt(t01) {
    const wrapped = Number.isFinite(t01) ? ((t01 % 1) + 1) % 1 : 0;
    lastT01 = wrapped;
    drawFrame(context, view, settings, scene, sprites, wrapped);
  }

  /** Advance the clock to wall-clock time `now` and draw. */
  function advance(now) {
    const delta = previous ? Math.min((now - previous) / 1000, 0.25) : 0;
    previous = now;
    lastTickAt = now;
    if (settings.loopSeconds > 0) {
      elapsed = (elapsed + delta) % settings.loopSeconds;
    }
    renderAt(elapsed / Math.max(settings.loopSeconds, 1e-6));
    ticks += 1;
    if (delta > 0) {
      lastFrameMs = delta * 1000;
      const instant = 1000 / lastFrameMs;
      fps = fps ? fps * 0.9 + instant * 0.1 : instant;
    }
  }

  function step(now) {
    if (!playing) return;
    advance(now);
    rafId = requestAnimationFrame(step);
  }

  /**
   * Keep time moving even when requestAnimationFrame is throttled (occluded or
   * backgrounded window). Only steps when rAF has gone quiet, so a healthy loop
   * is never advanced twice.
   */
  function watchdog() {
    if (!playing) return;
    const now = performance.now();
    if (now - lastTickAt > WATCHDOG_STALE_MS) {
      advance(now);
    }
  }

  function play() {
    if (playing) return;
    playing = true;
    previous = 0;
    lastTickAt = performance.now();
    rafId = requestAnimationFrame(step);
    if (!watchdogId && typeof setInterval === 'function') {
      watchdogId = setInterval(watchdog, WATCHDOG_INTERVAL_MS);
    }
  }

  function pause() {
    playing = false;
    cancelAnimationFrame(rafId);
    rafId = 0;
    if (watchdogId) {
      clearInterval(watchdogId);
      watchdogId = 0;
    }
  }

  function setOptions(patch) {
    const next = { ...settings, ...patch };
    const rebuildKeys = [
      'globeNodes', 'globeNeighbours', 'arcCount', 'arcSegments', 'coreNodes',
      'coreNeighbours', 'coreSparks', 'fibreCount', 'bokehCount', 'hotspotCount',
      'gantryCount', 'globeShellJitter',
    ];
    const rebuild = rebuildKeys.some((key) => next[key] !== settings[key]);
    settings = next;
    if (rebuild) scene = buildScene(settings);
    view = computeView(canvas, settings);
    renderAt(lastT01);
  }

  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(() => resize()).observe(canvas);
  }

  resize();

  return {
    renderAt,
    play,
    pause,
    resize,
    setOptions,
    getOptions: () => ({ ...settings }),
    /** Snapshot for the transport UI, the debug HUD and the tests. */
    getState: () => ({
      playing,
      t01: lastT01,
      elapsed,
      loopSeconds: settings.loopSeconds,
      reducedMotion,
      ticks,
      lastFrameMs: Number(lastFrameMs.toFixed(2)),
      fps: Number(fps.toFixed(1)),
    }),
    dispose() {
      pause();
      context.clearRect(0, 0, canvas.width, canvas.height);
    },
  };
}

/**
 * Canvas size in device pixels plus the camera constants for this resize.
 *
 * @param {HTMLCanvasElement} canvas
 * @param {typeof DEFAULT_OPTIONS} settings
 */
function computeView(canvas, settings) {
  const dpr = Math.min(globalThis.devicePixelRatio || 1, Math.max(0.5, settings.maxDpr));
  const cssWidth = canvas.clientWidth || 1024;
  const cssHeight = canvas.clientHeight || 576;
  const width = Math.max(1, Math.round(cssWidth * dpr));
  const height = Math.max(1, Math.round(cssHeight * dpr));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }

  // Small offscreen surface reused by the bloom pass (see drawFrame).
  let surface = canvas.__bloomSurface;
  if (!surface) {
    const bloomCanvas = document.createElement('canvas');
    surface = { canvas: bloomCanvas, context: bloomCanvas.getContext('2d') };
    canvas.__bloomSurface = surface;
  }
  const bloomWidth = Math.max(1, Math.round(width / 5));
  const bloomHeight = Math.max(1, Math.round(height / 5));
  if (surface.canvas.width !== bloomWidth || surface.canvas.height !== bloomHeight) {
    surface.canvas.width = bloomWidth;
    surface.canvas.height = bloomHeight;
  }

  return { width, height, unit: height / REFERENCE_HEIGHT, bloom: surface };
}

/**
 * Pre-compute every particle layer. Everything here is deterministic: the same
 * options always build the same scene, so `capture.py` can compare renders.
 *
 * @param {typeof DEFAULT_OPTIONS} settings
 */
function buildScene(settings) {
  return {
    globe: buildGlobe(settings),
    core: buildCore(settings),
    fibres: buildFibres(settings),
    bokeh: buildBokeh(settings),
    hotspots: buildHotspots(settings),
    gantry: buildGantry(settings),
  };
}

/**
 * Corridor pylons: tall dark slabs at the frame edges with a cyan-lit inner
 * edge. They are what makes the globe read as being *inside* a structure
 * instead of floating in a void.
 *
 * @param {typeof DEFAULT_OPTIONS} settings
 */
function buildGantry(settings) {
  const count = clampInt(settings.gantryCount, 0, 24);
  const random = seededRandom(0x3c6ef372);
  const items = [];
  for (let i = 0; i < count; i += 1) {
    const right = i % 2 === 0;
    items.push({
      x: right ? 0.84 + 0.18 * random() : 0.16 * random(),
      width: right ? 0.08 + 0.18 * random() : 0.03 + 0.08 * random(),
      top: -0.15 + 0.3 * random(),
      height: 0.7 + 0.7 * random(),
      slant: (random() - 0.5) * 0.22,
      depth: 0.35 + 0.65 * random(), // parallax factor
      alpha: 0.45 + 0.5 * random(),
      edge: 0.15 + 0.4 * random(),
    });
  }
  return items;
}

/**
 * Fibonacci sphere: an even point distribution with no polar clustering, plus
 * k-nearest-neighbour links (the mesh) and random great-circle arcs.
 *
 * @param {typeof DEFAULT_OPTIONS} settings
 */
function buildGlobe(settings) {
  const count = clampInt(settings.globeNodes, 24, 4000);
  const random = seededRandom(0x9e3779b9);
  const x = new Float32Array(count);
  const y = new Float32Array(count);
  const z = new Float32Array(count);
  const seed = new Float32Array(count);
  const golden = Math.PI * (3 - Math.sqrt(5));

  for (let i = 0; i < count; i += 1) {
    const t = count === 1 ? 0.5 : (i + 0.5) / count;
    const yy = 1 - 2 * t;
    const r = Math.sqrt(Math.max(0, 1 - yy * yy));
    const phi = i * golden;
    // Slight radius wobble: a mathematically perfect sphere reads as a plastic
    // bubble, the reference shell is irregular.
    const shell = 1 + (random() - 0.5) * 2 * settings.globeShellJitter;
    x[i] = r * Math.cos(phi) * shell;
    y[i] = yy * shell;
    z[i] = r * Math.sin(phi) * shell;
    seed[i] = random();
  }

  const links = nearestNeighbourLinks(x, y, z, clampInt(settings.globeNeighbours, 1, 8));
  const arcs = buildArcs(x, y, z, settings);

  return { count, x, y, z, seed, links, arcs, projected: new Float32Array(count * 4) };
}

/**
 * Link every node to its k nearest neighbours on the sphere (kd-free O(n^2),
 * which is fine for a few hundred nodes at load time).
 *
 * @param {Float32Array} x
 * @param {Float32Array} y
 * @param {Float32Array} z
 * @param {number} k
 * @returns {Uint16Array} flat index pairs
 */
function nearestNeighbourLinks(x, y, z, k) {
  const count = x.length;
  const pairs = [];
  const seen = new Set();
  for (let i = 0; i < count; i += 1) {
    const best = [];
    for (let j = 0; j < count; j += 1) {
      if (j === i) continue;
      const dx = x[i] - x[j];
      const dy = y[i] - y[j];
      const dz = z[i] - z[j];
      const distance = dx * dx + dy * dy + dz * dz;
      if (best.length < k) {
        best.push([distance, j]);
        best.sort((a, b) => a[0] - b[0]);
      } else if (distance < best[k - 1][0]) {
        best[k - 1] = [distance, j];
        best.sort((a, b) => a[0] - b[0]);
      }
    }
    for (const [, j] of best) {
      const key = i < j ? i * 65536 + j : j * 65536 + i;
      if (seen.has(key)) continue;
      seen.add(key);
      pairs.push(i, j);
    }
  }
  return Uint16Array.from(pairs);
}

/**
 * Long great-circle arcs between random surface points: the sweeping curves
 * that cross the globe in the reference.
 *
 * @param {Float32Array} x
 * @param {Float32Array} y
 * @param {Float32Array} z
 * @param {typeof DEFAULT_OPTIONS} settings
 */
function buildArcs(x, y, z, settings) {
  const arcs = clampInt(settings.arcCount, 0, 400);
  const segments = clampInt(settings.arcSegments, 4, 120);
  const random = seededRandom(0x1f123bb5);
  const nodes = [];
  for (let a = 0; a < arcs; a += 1) {
    const from = Math.floor(random() * x.length);
    const to = Math.floor(random() * x.length);
    if (from === to) continue;
    const ax = x[from], ay = y[from], az = z[from];
    const bx = x[to], by = y[to], bz = z[to];
    const dot = clamp(ax * bx + ay * by + az * bz, -1, 1);
    const omega = Math.acos(dot);
    const sinOmega = Math.sin(omega);
    const points = new Float32Array((segments + 1) * 3);
    for (let s = 0; s <= segments; s += 1) {
      const t = s / segments;
      // Spherical linear interpolation, falling back to a straight blend for
      // near-coincident endpoints.
      const wa = sinOmega < 1e-4 ? 1 - t : Math.sin((1 - t) * omega) / sinOmega;
      const wb = sinOmega < 1e-4 ? t : Math.sin(t * omega) / sinOmega;
      const px = ax * wa + bx * wb;
      const py = ay * wa + by * wb;
      const pz = az * wa + bz * wb;
      const length = Math.hypot(px, py, pz) || 1;
      points[s * 3] = px / length;
      points[s * 3 + 1] = py / length;
      points[s * 3 + 2] = pz / length;
    }
    nodes.push({
      points,
      seed: random(),
      // Partial arcs read as sweeping strands instead of full rings.
      start: 0.04 + 0.6 * random(),
      span: 0.3 + 0.6 * random(),
    });
  }
  return { segments, paths: nodes };
}

/**
 * Ember core: an orange sphere network inside the globe plus a spark cloud that
 * fills its volume. Sparks are centre-weighted (r^0.7), like the footage.
 *
 * @param {typeof DEFAULT_OPTIONS} settings
 */
function buildCore(settings) {
  const count = clampInt(settings.coreNodes, 8, 2000);
  const random = seededRandom(0x51ed270b);
  const x = new Float32Array(count);
  const y = new Float32Array(count);
  const z = new Float32Array(count);
  const seed = new Float32Array(count);
  const golden = Math.PI * (3 - Math.sqrt(5));

  for (let i = 0; i < count; i += 1) {
    const t = count === 1 ? 0.5 : (i + 0.5) / count;
    const yy = 1 - 2 * t;
    const r = Math.sqrt(Math.max(0, 1 - yy * yy));
    const phi = i * golden;
    x[i] = r * Math.cos(phi);
    y[i] = yy;
    z[i] = r * Math.sin(phi);
    seed[i] = random();
  }

  const links = nearestNeighbourLinks(x, y, z, clampInt(settings.coreNeighbours, 1, 4));

  const sparkCount = clampInt(settings.coreSparks, 0, 8000);
  const sx = new Float32Array(sparkCount);
  const sy = new Float32Array(sparkCount);
  const sz = new Float32Array(sparkCount);
  const sseed = new Float32Array(sparkCount);

  // Clumpy, not uniform: the reference core is a lumpy nebula of bright knots
  // with dark gaps, so sparks are drawn around a handful of cluster centres.
  const clusterCount = 20;
  const clusters = [];
  for (let k = 0; k < clusterCount; k += 1) {
    const radius = Math.pow(random(), 0.45) * 0.95;
    const theta = random() * TAU;
    const phi = Math.acos(2 * random() - 1);
    clusters.push({
      x: radius * Math.sin(phi) * Math.cos(theta) * 1.3,
      y: radius * Math.cos(phi) * 0.85,
      z: radius * Math.sin(phi) * Math.sin(theta),
      spread: 0.16 + 0.3 * random(),
      weight: 0.4 + random() * random() * 2.2,
    });
  }
  const totalWeight = clusters.reduce((sum, cluster) => sum + cluster.weight, 0);

  for (let i = 0; i < sparkCount; i += 1) {
    let pick = random() * totalWeight;
    let chosen = clusters[0];
    for (const cluster of clusters) {
      pick -= cluster.weight;
      if (pick <= 0) {
        chosen = cluster;
        break;
      }
    }
    const jitter = () => (random() + random() + random() - 1.5) * 2 * chosen.spread;
    let px = chosen.x + jitter();
    let py = chosen.y + jitter();
    let pz = chosen.z + jitter();
    const length = Math.hypot(px, py, pz);
    if (length > 0.97) {
      px *= 0.97 / length;
      py *= 0.97 / length;
      pz *= 0.97 / length;
    }
    sx[i] = px;
    sy[i] = py;
    sz[i] = pz;
    sseed[i] = random();
  }

  return {
    count,
    x, y, z, seed,
    links,
    sparks: { count: sparkCount, x: sx, y: sy, z: sz, seed: sseed },
    projected: new Float32Array(count * 4),
    sparkProjected: new Float32Array(sparkCount * 3),
  };
}

/**
 * Radiating data strands: angle, reach, bend and a travelling pulse phase.
 *
 * @param {typeof DEFAULT_OPTIONS} settings
 */
function buildFibres(settings) {
  const count = clampInt(settings.fibreCount, 0, 3000);
  const random = seededRandom(0x2545f491);
  const angle = new Float32Array(count);
  const length = new Float32Array(count);
  const seed = new Float32Array(count);
  const bend = new Float32Array(count);
  const bias = rad(settings.fibreBiasDeg);

  for (let i = 0; i < count; i += 1) {
    // Strand fan: a dense right-hand lobe, a thinner left-hand lobe and a few
    // upward strands (matches how the reference fans out of the globe).
    const u = random();
    let direction;
    if (u < 0.45) direction = (random() - 0.5) * rad(100);
    else if (u < 0.7) direction = Math.PI + (random() - 0.5) * rad(90);
    else if (u < 0.85) direction = -Math.PI / 2 + (random() - 0.5) * rad(120);
    else direction = random() * TAU;
    angle[i] = direction + bias;

    // More strands reach far out than stop short: 1 - u^1.7.
    const reach = random();
    length[i] = settings.fibreLengthMin +
      (settings.fibreLengthMax - settings.fibreLengthMin) * (1 - Math.pow(reach, 1.7));
    seed[i] = random();
    bend[i] = (random() - 0.5) * 2 * settings.fibreBend;
  }
  return { count, angle, length, seed, bend };
}

/**
 * Defocused chamber light: capsules and tall bars biased towards the frame edge.
 *
 * @param {typeof DEFAULT_OPTIONS} settings
 */
function buildBokeh(settings) {
  const count = clampInt(settings.bokehCount, 0, 400);
  const random = seededRandom(0x68e31da4);
  const items = [];
  for (let i = 0; i < count; i += 1) {
    const isBar = random() < settings.bokehBars;
    const isEmber = random() < settings.bokehEmberShare;
    // Bias to the frame edges without arranging the blobs on a ring: 70 % of
    // them pick a side, the rest land anywhere.
    const x = random() < 0.7
      ? (random() < 0.5 ? random() * 0.3 : 1 - random() * 0.3)
      : random();
    const y = random() < 0.7
      ? (random() < 0.5 ? random() * 0.3 : 1 - random() * 0.3)
      : random();
    items.push({
      x,
      y,
      radius: settings.bokehRadiusMin +
        (settings.bokehRadiusMax - settings.bokehRadiusMin) * Math.pow(random(), 1.4),
      stretchX: isBar ? 1.4 + 1.6 * random() : settings.bokehStretch * (0.7 + 0.6 * random()),
      stretchY: isBar ? 0.25 + 0.35 * random() : 0.55 + 0.5 * random(),
      rotation: isBar ? random() * Math.PI : (random() - 0.5) * 0.5,
      ember: isEmber,
      bar: isBar,
      // A mix of flat "lens" discs and soft gradient blobs: the reference has
      // both sharp defocused rectangles and pure haze.
      sharp: random() < 0.15,
      // Long tail: a few blobs are near-bright, most are faint haze.
      alpha: settings.bokehAlpha * (0.22 + 1.6 * Math.pow(random(), 1.6)),
      phase: random() * TAU,
      driftPhase: random() * TAU,
      driftRadius: settings.bokehDriftPx * (0.4 + random()),
    });
  }
  return items;
}

/**
 * Hot capsules: small, bright, strongly stretched bokeh hugging the globe limb
 * (the near-white lozenges along the upper-left arc in the reference).
 *
 * @param {typeof DEFAULT_OPTIONS} settings
 */
function buildHotspots(settings) {
  const count = clampInt(settings.hotspotCount, 0, 80);
  const random = seededRandom(0x7f4a7c15);
  const items = [];
  for (let i = 0; i < count; i += 1) {
    // Mostly upper left, like the reference; a couple lower right.
    const upper = i < count * 0.75;
    const angle = upper
      ? -Math.PI * (0.15 + 0.7 * random())
      : Math.PI * (0.2 + 0.5 * random());
    items.push({
      angle,
      radius: 1.0 + 0.16 * random(),
      size: 4 + 9 * random(),
      stretch: 2.5 + 2.5 * random(),
      phase: random() * TAU,
      alpha: settings.hotspotAlpha * (0.5 + 0.7 * random()),
    });
  }
  return items;
}

/**
 * Two soft radial sprites (cyan and ember) shared by every layer; additive
 * drawing produces the bloom where particles overlap.
 *
 * @param {typeof DEFAULT_OPTIONS} settings
 */
function buildSprites(settings) {
  return {
    net: makeSprite(settings.netColor, settings.netCoreColor, settings.glow, 0.16, 0.42),
    ember: makeSprite(settings.emberColor, settings.emberCoreColor, settings.glow, 0.14, 0.46),
    // Out-of-focus light: a flat disc with a quick edge falloff, which reads as
    // a lens blur rather than a soft gradient. The cyan disc is tinted by the
    // net colour so stacking stays cyan instead of clipping to white.
    bokehNet: makeLensSprite(settings.netColor, settings.netColor),
    bokehEmber: makeLensSprite(settings.emberCoreColor, settings.emberColor),
    barNet: makeBarSprite(settings.netCoreColor, settings.netColor),
    barEmber: makeBarSprite(settings.emberCoreColor, settings.emberColor),
  };
}

/**
 * Pre-render a defocused light *bar*: a bright band that fades along its length
 * and softly across its height, like a strip light far outside the focus plane.
 * One-off build; drawn rotated and stretched at run time.
 *
 * @param {string} core innermost tint
 * @param {string} color outer tint
 */
function makeBarSprite(core, color) {
  const width = 128;
  const height = 32;
  const sprite = document.createElement('canvas');
  sprite.width = width;
  sprite.height = height;
  const context = sprite.getContext('2d');

  const across = context.createLinearGradient(0, 0, width, 0);
  across.addColorStop(0, withAlpha(color, 0));
  across.addColorStop(0.2, withAlpha(color, 0.55));
  across.addColorStop(0.5, withAlpha(core, 1));
  across.addColorStop(0.8, withAlpha(color, 0.55));
  across.addColorStop(1, withAlpha(color, 0));
  context.fillStyle = across;
  context.fillRect(0, 0, width, height);

  // Soften the long edges so the bar reads as blur, not as a rectangle.
  const along = context.createLinearGradient(0, 0, 0, height);
  along.addColorStop(0, 'rgba(0, 0, 0, 0)');
  along.addColorStop(0.3, 'rgba(0, 0, 0, 1)');
  along.addColorStop(0.7, 'rgba(0, 0, 0, 1)');
  along.addColorStop(1, 'rgba(0, 0, 0, 0)');
  context.globalCompositeOperation = 'destination-in';
  context.fillStyle = along;
  context.fillRect(0, 0, width, height);
  return sprite;
}

/**
 * Pre-render a "defocused disc" sprite: nearly constant alpha to 72 % of the
 * radius, then a fast fade. This is what a point light looks like when the lens
 * is far from its focus plane.
 *
 * @param {string} core innermost tint
 * @param {string} color outer tint
 */
function makeLensSprite(core, color) {
  const size = 96;
  const sprite = document.createElement('canvas');
  sprite.width = size;
  sprite.height = size;
  const context = sprite.getContext('2d');
  const radius = size / 2;
  const gradient = context.createRadialGradient(radius, radius, 0, radius, radius, radius);
  gradient.addColorStop(0, withAlpha(core, 1));
  gradient.addColorStop(0.55, withAlpha(core, 0.85));
  gradient.addColorStop(0.74, withAlpha(color, 0.6));
  gradient.addColorStop(0.88, withAlpha(color, 0.16));
  gradient.addColorStop(1, withAlpha(color, 0));
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  return sprite;
}

/**
 * Pre-render a radial-gradient dot into a small offscreen canvas.
 *
 * @param {string} color outer tint
 * @param {string} core innermost tint
 * @param {number} glow 0..1 glow strength
 * @param {number} coreStop where the core colour ends
 * @param {number} midStop where the tint starts fading out
 */
function makeSprite(color, core, glow, coreStop, midStop) {
  const size = 64;
  const sprite = document.createElement('canvas');
  sprite.width = size;
  sprite.height = size;
  const context = sprite.getContext('2d');
  const radius = size / 2;
  const gradient = context.createRadialGradient(radius, radius, 0, radius, radius, radius);
  gradient.addColorStop(0, withAlpha(core, 1));
  gradient.addColorStop(coreStop, withAlpha(core, 0.92));
  gradient.addColorStop(midStop, withAlpha(color, clamp(glow, 0, 1) * 0.55));
  gradient.addColorStop(1, withAlpha(color, 0));
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  return sprite;
}

/**
 * Camera for one frame: a slow sway/zoom/roll, all at integer cycles per loop.
 *
 * @param {typeof DEFAULT_OPTIONS} settings
 * @param {{width:number,height:number,unit:number}} view
 * @param {number} t01 loop phase in [0, 1)
 */
function cameraState(settings, view, t01) {
  const phase = t01 * TAU;
  const cycles = Math.max(1, Math.round(settings.cameraSwayCycles));
  const zoomCycles = Math.max(1, Math.round(settings.cameraZoomCycles));
  const unit = view.unit;
  const zoom = 1 + settings.cameraZoom * Math.sin(phase * zoomCycles + 0.6);
  const roll = rad(settings.rollDeg) * Math.sin(phase * cycles + 2.0);
  return {
    phase,
    cx: view.width * settings.centreX + Math.sin(phase * cycles) * settings.cameraSwayPx * unit,
    cy: view.height * settings.centreY + Math.sin(phase * cycles + 1.1) * settings.cameraSwayY * unit,
    radius: view.height * settings.sphereRadius * zoom,
    focal: Math.max(1.2, settings.perspective),
    bokehCycles: Math.max(1, Math.round(settings.bokehCycles)),
    roll,
    cosRoll: Math.cos(roll),
    sinRoll: Math.sin(roll),
    unit,
  };
}

/**
 * Paint one frame of the loop.
 *
 * @param {CanvasRenderingContext2D} context
 * @param {{width:number,height:number,unit:number}} view
 * @param {typeof DEFAULT_OPTIONS} settings
 * @param {ReturnType<typeof buildScene>} scene
 * @param {ReturnType<typeof buildSprites>} sprites
 * @param {number} t01 normalised loop position in [0, 1)
 */
function drawFrame(context, view, settings, scene, sprites, t01) {
  context.globalCompositeOperation = 'source-over';
  context.globalAlpha = 1;
  context.fillStyle = settings.background;
  context.fillRect(0, 0, view.width, view.height);

  const camera = cameraState(settings, view, t01);

  drawGantry(context, camera, view, settings, scene.gantry, sprites);
  drawAtmosphere(context, camera, settings);

  context.globalCompositeOperation = 'lighter';
  context.lineCap = 'round';

  drawBokeh(context, camera, view, scene.bokeh, sprites, false);
  drawFibres(context, camera, view, settings, scene.fibres, sprites, t01, false);
  drawGlobe(context, camera, view, settings, scene.globe, sprites, false);
  drawCore(context, camera, view, settings, scene.core, sprites, t01);
  drawGlobe(context, camera, view, settings, scene.globe, sprites, true);
  drawFibres(context, camera, view, settings, scene.fibres, sprites, t01, true);
  drawHotspots(context, camera, view, settings, scene.hotspots, sprites, t01);
  drawBokeh(context, camera, view, scene.bokeh, sprites, true);

  drawBloom(context, view, settings);
  drawVignette(context, camera, view, settings);

  context.globalAlpha = 1;
  context.globalCompositeOperation = 'source-over';
}

/**
 * Cheap bloom: shrink the frame into a 1/5 offscreen canvas and add it back at
 * full size. The bilinear upscaling does the blur for free, which gives the
 * glow-over-everything look of the reference without a WebGL pass.
 *
 * @param {CanvasRenderingContext2D} context
 * @param {{width:number,height:number,bloom:{canvas:HTMLCanvasElement,context:CanvasRenderingContext2D}}} view
 * @param {typeof DEFAULT_OPTIONS} settings
 */
function drawBloom(context, view, settings) {
  const surface = view.bloom;
  if (!surface || settings.bloom <= 0) return;
  const bloomContext = surface.context;
  if (!bloomContext) return;

  bloomContext.globalCompositeOperation = 'copy';
  bloomContext.drawImage(context.canvas, 0, 0, surface.canvas.width, surface.canvas.height);

  context.globalCompositeOperation = 'lighter';
  context.globalAlpha = clamp(settings.bloom, 0, 1);
  context.drawImage(surface.canvas, 0, 0, view.width, view.height);
  context.globalAlpha = 1;
}

/**
 * Soft cyan atmosphere behind the globe (additive), so the sphere sits in a
 * pool of light instead of on flat black.
 *
 * @param {CanvasRenderingContext2D} context
 * @param {ReturnType<typeof cameraState>} camera
 * @param {typeof DEFAULT_OPTIONS} settings
 */
function drawAtmosphere(context, camera, settings) {
  if (settings.haloAlpha <= 0) return;
  context.globalCompositeOperation = 'lighter';
  const outer = camera.radius * Math.max(0.2, settings.haloRadius);
  const gradient = context.createRadialGradient(
    camera.cx, camera.cy, camera.radius * 0.1,
    camera.cx, camera.cy, outer,
  );
  gradient.addColorStop(0, withAlpha(settings.netColor, 0));
  gradient.addColorStop(0.3, withAlpha(settings.netColor, 0.1 * settings.haloAlpha));
  gradient.addColorStop(0.55, withAlpha(settings.netColor, 0.55 * settings.haloAlpha));
  gradient.addColorStop(0.8, withAlpha(settings.netColor, 0.28 * settings.haloAlpha));
  gradient.addColorStop(1, withAlpha(settings.netColor, 0));
  context.fillStyle = gradient;
  context.fillRect(
    camera.cx - outer, camera.cy - outer, outer * 2, outer * 2,
  );
}

/**
 * Dark corridor pylons framing the globe. Drawn with `source-over` before the
 * additive layers so they read as silhouettes.
 *
 * @param {CanvasRenderingContext2D} context
 * @param {ReturnType<typeof cameraState>} camera
 * @param {{width:number,height:number}} view
 * @param {typeof DEFAULT_OPTIONS} settings
 * @param {ReturnType<typeof buildGantry>} items
 * @param {ReturnType<typeof buildSprites>} sprites
 */
function drawGantry(context, camera, view, settings, items, sprites) {
  if (!items.length || settings.gantryAlpha <= 0) return;
  context.globalCompositeOperation = 'source-over';
  const parallax = (camera.cx - view.width * settings.centreX) * 0.6;

  for (const item of items) {
    const width = item.width * view.width;
    const x = item.x * view.width + parallax * item.depth - width / 2;
    const y = item.top * view.height;
    const height = item.height * view.height;
    const slant = item.slant * width;

    context.globalAlpha = clamp(item.alpha * settings.gantryAlpha, 0, 1);
    // Slightly lighter than the background so the slab reads as a surface
    // catching the globe's light, like the racks in the reference.
    context.fillStyle = '#0e2a36';
    context.beginPath();
    context.moveTo(x + slant, y);
    context.lineTo(x + width + slant, y);
    context.lineTo(x + width, y + height);
    context.lineTo(x, y + height);
    context.closePath();
    context.fill();

    // Lit inner edge + soft spill, using the shared cyan sprite.
    context.globalAlpha = clamp(item.edge * settings.gantryAlpha, 0, 1);
    context.strokeStyle = settings.netColor;
    context.lineWidth = Math.max(0.6, 1.2 * camera.unit);
    context.beginPath();
    const inner = item.x > 0.5 ? x + slant : x + width + slant;
    context.moveTo(inner, y + height * 0.05);
    context.lineTo(inner, y + height * 0.95);
    context.stroke();

    // A narrow light spill along the lit edge only; a wide stretched sprite
    // turns the whole pylon into a white smear that swamps the globe.
    context.globalCompositeOperation = 'lighter';
    context.globalAlpha = clamp(item.edge * 0.28 * settings.gantryAlpha, 0, 1);
    const glow = width * 0.9;
    context.drawImage(
      sprites.net,
      inner - glow, y + height * 0.15, glow * 2, height * 0.7,
    );
    context.globalCompositeOperation = 'source-over';
  }
}

/**
 * Globe surface: a lattice of dots plus neighbour links and great-circle arcs.
 *
 * Drawn in two passes over the same projected data: `backHalf` paints the far
 * hemisphere (dim, behind the ember core), the second call paints the near
 * hemisphere on top of the core.
 *
 * @param {CanvasRenderingContext2D} context
 * @param {ReturnType<typeof cameraState>} camera
 * @param {{width:number,height:number}} view
 * @param {typeof DEFAULT_OPTIONS} settings
 * @param {ReturnType<typeof buildGlobe>} globe
 * @param {ReturnType<typeof buildSprites>} sprites
 * @param {boolean} frontHalf
 */
function drawGlobe(context, camera, view, settings, globe, sprites, frontHalf) {
  const phase = camera.phase;
  const spin = phase * Math.round(settings.globeRotationCycles);
  const wobble = rad(settings.globeWobbleDeg) * Math.sin(phase * Math.max(1, Math.round(settings.cameraSwayCycles)) + 0.4);
  const tilt = rad(settings.tiltDeg);
  const projected = globe.projected;

  // Pass 1: project every node once per frame, storing x, y, size and alpha.
  for (let i = 0; i < globe.count; i += 1) {
    const p = rotatePoint(globe.x[i], globe.y[i], globe.z[i], spin, tilt, wobble);
    const scale = camera.focal / (camera.focal - p.z);
    const sx = camera.cx + (p.x * camera.cosRoll - p.y * camera.sinRoll) * camera.radius * scale;
    const sy = camera.cy - (p.x * camera.sinRoll + p.y * camera.cosRoll) * camera.radius * scale;

    const front = (p.z + 1) * 0.5;
    if (frontHalf ? front < 0.5 : front >= 0.5) {
      projected[i * 4 + 3] = 0;
      continue;
    }

    const limb = Math.pow(1 - Math.min(1, Math.abs(p.z)), settings.globeLimbBoost);
    const depthDim = settings.globeBackDim + (1 - settings.globeBackDim) * front;
    const alpha = clamp(
      settings.globeNodeBrightness * depthDim * (0.62 + 0.5 * limb) * (0.55 + 0.45 * globe.seed[i]),
      0,
      1,
    );
    projected[i * 4] = sx;
    projected[i * 4 + 1] = sy;
    projected[i * 4 + 2] = settings.globeNodePx * camera.unit * (0.55 + 0.65 * scale);
    projected[i * 4 + 3] = alpha;
  }

  // Pass 2: neighbour links, drawn in brightness buckets. A single averaged
  // alpha (the obvious implementation) turns the mesh into uniform gauze; the
  // reference has a few hot links and a lot of faint ones.
  const links = globe.links;
  context.lineWidth = Math.max(0.5, settings.globeLinkWidth * camera.unit);
  context.strokeStyle = settings.netColor;
  const BUCKETS = 4;
  for (let bucket = 0; bucket < BUCKETS; bucket += 1) {
    const low = bucket / BUCKETS;
    const high = (bucket + 1) / BUCKETS;
    context.beginPath();
    let drawn = 0;
    for (let n = 0; n < links.length; n += 2) {
      const a = links[n] * 4;
      const b = links[n + 1] * 4;
      const alphaA = projected[a + 3];
      const alphaB = projected[b + 3];
      if (alphaA <= 0 || alphaB <= 0) continue;
      const level = (alphaA + alphaB) * 0.5;
      if (level < low || (bucket < BUCKETS - 1 && level >= high)) continue;
      context.moveTo(projected[a], projected[a + 1]);
      context.lineTo(projected[b], projected[b + 1]);
      drawn += 1;
    }
    if (!drawn) continue;
    context.globalAlpha = clamp(settings.globeLinkAlpha * (0.25 + 1.5 * high), 0, 1);
    context.stroke();
  }

  // Pass 3: great-circle arcs (one constant alpha per arc: canvas applies
  // `globalAlpha` when the path is stroked, not per sub-path segment).
  for (const arc of globe.arcs.paths) {
    const points = arc.points;
    const segments = globe.arcs.segments;
    context.globalAlpha = clamp(
      settings.arcAlpha * (0.55 + 0.45 * arc.seed) * (frontHalf ? 1 : 0.55),
      0,
      1,
    );
    context.lineWidth = Math.max(0.5, settings.arcWidth * camera.unit);
    context.beginPath();
    let started = false;
    const first = Math.floor(arc.start * segments);
    const last = Math.min(segments, Math.floor((arc.start + arc.span) * segments));
    for (let s = first; s <= last; s += 1) {
      const p = rotatePoint(points[s * 3], points[s * 3 + 1], points[s * 3 + 2], spin, tilt, wobble);
      const visible = frontHalf ? p.z >= -0.05 : p.z < -0.05;
      if (!visible) {
        started = false;
        continue;
      }
      const scale = camera.focal / (camera.focal - p.z);
      const sx = camera.cx + (p.x * camera.cosRoll - p.y * camera.sinRoll) * camera.radius * scale;
      const sy = camera.cy - (p.x * camera.sinRoll + p.y * camera.cosRoll) * camera.radius * scale;
      if (started) context.lineTo(sx, sy);
      else {
        context.moveTo(sx, sy);
        started = true;
      }
    }
    context.stroke();
  }

  // Pass 3b: silhouette glow. Three stacked arcs of decreasing alpha give a
  // soft rim without the "chain of pearls" look a dotted limb has on its own.
  if (frontHalf && settings.rimAlpha > 0) {
    context.strokeStyle = settings.netColor;
    const rings = [
      { width: 1.1, alpha: 0.42 },
      { width: 5.0, alpha: 0.2 },
      { width: 18.0, alpha: 0.08 },
    ];
    for (const ring of rings) {
      context.globalAlpha = clamp(ring.alpha * settings.rimAlpha, 0, 1);
      context.lineWidth = Math.max(0.6, ring.width * camera.unit);
      context.beginPath();
      context.arc(camera.cx, camera.cy, camera.radius * 0.995, 0, TAU);
      context.stroke();
    }
  }

  // Pass 4: nodes on top of their own links.
  for (let i = 0; i < globe.count; i += 1) {
    const alpha = projected[i * 4 + 3];
    if (alpha <= 0.01) continue;
    const sx = projected[i * 4];
    const sy = projected[i * 4 + 1];
    const size = projected[i * 4 + 2];
    if (sx < -size || sx > view.width + size || sy < -size || sy > view.height + size) continue;
    context.globalAlpha = alpha;
    if (size < 2.2) {
      const dot = Math.max(1, Math.round(size * 1.4));
      context.fillStyle = settings.netCoreColor;
      context.fillRect(sx - dot / 2, sy - dot / 2, dot, dot);
    } else {
      context.drawImage(sprites.net, sx - size * 1.6, sy - size * 1.6, size * 3.2, size * 3.2);
    }
  }
}

/**
 * Ember core: orange network sphere with its links, plus the drifting sparks.
 *
 * @param {CanvasRenderingContext2D} context
 * @param {ReturnType<typeof cameraState>} camera
 * @param {{width:number,height:number}} view
 * @param {typeof DEFAULT_OPTIONS} settings
 * @param {ReturnType<typeof buildCore>} core
 * @param {ReturnType<typeof buildSprites>} sprites
 * @param {number} t01
 */
function drawCore(context, camera, view, settings, core, sprites, t01) {
  const phase = camera.phase;
  const spin = -phase * Math.round(settings.coreRotationCycles);
  const wobble = rad(3.4) * Math.sin(phase * 1 + 1.2);
  const tilt = rad(settings.tiltDeg + 8);
  const cx = camera.cx + settings.coreOffsetX * camera.radius;
  const cy = camera.cy + settings.coreOffsetY * camera.radius;
  const radius = camera.radius * settings.coreRadius;
  const pulse = 1 + settings.corePulse * Math.sin(phase * Math.max(1, Math.round(settings.corePulseCycles)) + 0.7);

  // Soft ember haze filling the core volume; this is what makes the orange
  // cloud read as a glowing mass rather than a bag of dots.
  if (settings.coreGlowAlpha > 0) {
    const glow = camera.radius * Math.max(0.1, settings.coreGlowRadius);
    context.globalAlpha = clamp(settings.coreGlowAlpha * 0.45 * pulse, 0, 1);
    context.drawImage(sprites.ember, cx - glow, cy - glow, glow * 2, glow * 2);
    context.globalAlpha = clamp(settings.coreGlowAlpha * 0.4 * pulse, 0, 1);
    context.drawImage(sprites.ember, cx - glow * 0.55, cy - glow * 0.55, glow * 1.1, glow * 1.1);
  }

  const projected = core.projected;
  for (let i = 0; i < core.count; i += 1) {
    const p = rotatePoint(core.x[i], core.y[i], core.z[i], spin, tilt, wobble);
    const scale = camera.focal / (camera.focal - p.z * settings.coreRadius);
    const sx = cx + (p.x * camera.cosRoll - p.y * camera.sinRoll) * radius * scale;
    const sy = cy - (p.x * camera.sinRoll + p.y * camera.cosRoll) * radius * scale;
    const front = (p.z + 1) * 0.5;
    projected[i * 4] = sx;
    projected[i * 4 + 1] = sy;
    projected[i * 4 + 2] = settings.coreNodePx * camera.unit * (0.5 + 0.7 * scale);
    projected[i * 4 + 3] = clamp(
      settings.coreNodeBrightness * pulse * (0.15 + 0.85 * front) * (0.6 + 0.4 * core.seed[i]),
      0,
      1,
    );
  }

  // Links first so the nodes sit on top, bucketed by brightness for the same
  // reason as the globe links.
  context.strokeStyle = settings.emberColor;
  context.lineWidth = Math.max(0.5, settings.coreLinkWidth * camera.unit);
  for (let bucket = 0; bucket < 3; bucket += 1) {
    const low = bucket / 3;
    const high = (bucket + 1) / 3;
    context.beginPath();
    let drawn = 0;
    for (let n = 0; n < core.links.length; n += 2) {
      const a = core.links[n] * 4;
      const b = core.links[n + 1] * 4;
      const level = (projected[a + 3] + projected[b + 3]) * 0.5;
      if (level < low || (bucket < 2 && level >= high)) continue;
      context.moveTo(projected[a], projected[a + 1]);
      context.lineTo(projected[b], projected[b + 1]);
      drawn += 1;
    }
    if (!drawn) continue;
    context.globalAlpha = clamp(settings.coreLinkAlpha * (0.3 + 1.3 * high) * pulse, 0, 1);
    context.stroke();
  }

  // Sparks: project, twinkle, and draw as crisp pixels when tiny.
  const sparks = core.sparks;
  const out = core.sparkProjected;
  for (let i = 0; i < sparks.count; i += 1) {
    const drift = settings.sparkDrift;
    const wobblePhase = phase * Math.max(1, Math.round(settings.coreRotationCycles)) + sparks.seed[i] * TAU;
    const p = rotatePoint(
      sparks.x[i] + drift * Math.sin(wobblePhase),
      sparks.y[i] + drift * Math.cos(wobblePhase * 1.3),
      sparks.z[i] + drift * Math.sin(wobblePhase * 0.7 + 1.1),
      spin, tilt, wobble,
    );
    const scale = camera.focal / (camera.focal - p.z * settings.coreRadius);
    out[i * 3] = cx + (p.x * camera.cosRoll - p.y * camera.sinRoll) * radius * scale;
    out[i * 3 + 1] = cy - (p.x * camera.sinRoll + p.y * camera.cosRoll) * radius * scale;
    out[i * 3 + 2] = settings.sparkPx * camera.unit * (0.5 + 0.7 * scale);
  }

  for (let i = 0; i < sparks.count; i += 1) {
    const sx = out[i * 3];
    const sy = out[i * 3 + 1];
    const size = out[i * 3 + 2];
    if (sx < 0 || sx > view.width || sy < 0 || sy > view.height) continue;
    const twinkle = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(
      phase * Math.max(1, Math.round(settings.corePulseCycles)) + sparks.seed[i] * TAU,
    ));
    context.globalAlpha = clamp(
      settings.sparkBrightness * twinkle * pulse * 0.85 * (0.45 + 0.55 * sparks.seed[i]),
      0,
      1,
    );
    if (size < 1.4) {
      const dot = Math.max(1, Math.round(size * 1.5));
      // Mostly saturated orange with a few hot near-white sparks, which is what
      // keeps the cloud ember-coloured instead of blowing out to white.
      context.fillStyle = sparks.seed[i] > 0.9 ? settings.emberCoreColor : settings.emberColor;
      context.fillRect(sx - dot / 2, sy - dot / 2, dot, dot);
    } else {
      context.drawImage(sprites.ember, sx - size * 2, sy - size * 2, size * 4, size * 4);
    }
  }
}

/**
 * Radiating strands. Each strand is a quadratic curve out of the globe centre
 * with a bright pulse travelling outward; a third of them are drawn again on
 * top of the globe so the fan crosses the sphere like in the reference.
 *
 * @param {CanvasRenderingContext2D} context
 * @param {ReturnType<typeof cameraState>} camera
 * @param {{width:number,height:number}} view
 * @param {typeof DEFAULT_OPTIONS} settings
 * @param {ReturnType<typeof buildFibres>} fibres
 * @param {ReturnType<typeof buildSprites>} sprites
 * @param {number} t01
 * @param {boolean} frontHalf
 */
function drawFibres(context, camera, view, settings, fibres, sprites, t01, frontHalf) {
  const phase = camera.phase;
  const flowCycles = Math.max(1, Math.round(settings.fibreFlowCycles));
  const inner = settings.fibreInnerRadius * camera.radius;
  context.strokeStyle = settings.netColor;

  for (let i = 0; i < fibres.count; i += 1) {
    const onTop = fibres.seed[i] < 0.28;
    if (onTop !== frontHalf) continue;

    const angle = fibres.angle[i];
    const reach = inner + fibres.length[i] * camera.radius;
    const x0 = camera.cx + Math.cos(angle) * inner;
    const y0 = camera.cy + Math.sin(angle) * inner;
    const x1 = camera.cx + Math.cos(angle) * reach;
    const y1 = camera.cy + Math.sin(angle) * reach;
    const bend = fibres.bend[i] * camera.radius;
    const mx = (x0 + x1) / 2 - Math.sin(angle) * bend;
    const my = (y0 + y1) / 2 + Math.cos(angle) * bend;

    const pulse = 0.5 + 0.5 * Math.sin(phase * flowCycles + fibres.seed[i] * TAU);
    const alpha = settings.fibreAlpha * (0.2 + 0.8 * pulse) * (onTop ? 0.85 : 1);
    if (alpha <= 0.01) continue;

    // Draw in chunks that fade with distance: the strand is bright where it
    // leaves the globe and dissolves towards its tip.
    context.lineWidth = Math.max(0.5, settings.fibreWidth * camera.unit);
    const chunks = 5;
    for (let chunk = 0; chunk < chunks; chunk += 1) {
      const t0 = chunk / chunks;
      const t1 = Math.min(1, (chunk + 1) / chunks + 0.02);
      const p0 = quadraticPoint(x0, y0, mx, my, x1, y1, t0);
      const p1 = quadraticPoint(x0, y0, mx, my, x1, y1, t1);
      context.globalAlpha = clamp(alpha * (1 - 0.72 * t0), 0, 1);
      context.beginPath();
      context.moveTo(p0.x, p0.y);
      context.lineTo(p1.x, p1.y);
      context.stroke();
    }

    // Bright head: a short dash riding the curve outward (data packet).
    const head = (t01 * flowCycles + fibres.seed[i]) % 1;
    const tail = Math.max(0, head - 0.05);
    const a = quadraticPoint(x0, y0, mx, my, x1, y1, tail);
    const b = quadraticPoint(x0, y0, mx, my, x1, y1, head);
    context.globalAlpha = clamp(alpha * 1.9, 0, 1);
    context.lineWidth = Math.max(0.7, settings.fibreWidth * 1.5 * camera.unit);
    context.strokeStyle = settings.netCoreColor;
    context.beginPath();
    context.moveTo(a.x, a.y);
    context.lineTo(b.x, b.y);
    context.stroke();
    context.strokeStyle = settings.netColor;
  }
}

/**
 * Point on a quadratic Bezier at `t`.
 *
 * @returns {{x:number,y:number}}
 */
function quadraticPoint(x0, y0, cx, cy, x1, y1, t) {
  const u = 1 - t;
  return {
    x: u * u * x0 + 2 * u * t * cx + t * t * x1,
    y: u * u * y0 + 2 * u * t * cy + t * t * y1,
  };
}

/**
 * Out-of-focus chamber lights. The back pass paints the corridor; the front
 * pass re-uses every fifth item as a foreground blur that sits over the globe.
 *
 * @param {CanvasRenderingContext2D} context
 * @param {ReturnType<typeof cameraState>} camera
 * @param {{width:number,height:number}} view
 * @param {ReturnType<typeof buildBokeh>} items
 * @param {ReturnType<typeof buildSprites>} sprites
 * @param {boolean} frontLayer
 */
function drawBokeh(context, camera, view, items, sprites, frontLayer) {
  const phase = camera.phase;
  const cycles = Math.max(1, Math.round(camera.bokehCycles));

  for (let i = 0; i < items.length; i += 1) {
    const onTop = i % 5 === 0;
    if (onTop !== frontLayer) continue;
    const item = items[i];
    const x = item.x * view.width + Math.cos(phase * cycles + item.driftPhase) * item.driftRadius * camera.unit;
    const y = item.y * view.height + Math.sin(phase * cycles + item.driftPhase) * item.driftRadius * camera.unit;
    const radius = item.radius * camera.unit;
    const wx = radius * item.stretchX;
    const wy = radius * item.stretchY;
    if (x < -wx * 2 || x > view.width + wx * 2 || y < -wy * 2 || y > view.height + wy * 2) continue;

    const flicker = 0.75 + 0.25 * Math.sin(phase * cycles + item.phase);
    // Keep the chamber light out of the globe itself: defocused background
    // blobs in front of the sphere are what made the first renders look like
    // an aquarium instead of a dark corridor.
    const dx = x - camera.cx;
    const dy = y - camera.cy;
    if (dx * dx + dy * dy < (camera.radius * 1.12) ** 2) continue;
    const sprite = item.bar
      ? (item.ember ? sprites.barEmber : sprites.barNet)
      : item.sharp
        ? (item.ember ? sprites.bokehEmber : sprites.bokehNet)
        : (item.ember ? sprites.ember : sprites.net);
    context.save();
    context.translate(x, y);
    context.rotate(item.rotation);
    context.globalAlpha = clamp(item.alpha * flicker * (frontLayer ? 0.8 : 1), 0, 1);
    context.drawImage(sprite, -wx, -wy, wx * 2, wy * 2);
    context.restore();
  }
}

/**
 * Bright capsules hugging the globe limb (the near-white lozenges in the clip).
 *
 * @param {CanvasRenderingContext2D} context
 * @param {ReturnType<typeof cameraState>} camera
 * @param {{width:number,height:number}} view
 * @param {typeof DEFAULT_OPTIONS} settings
 * @param {ReturnType<typeof buildHotspots>} items
 * @param {ReturnType<typeof buildSprites>} sprites
 * @param {number} t01
 */
function drawHotspots(context, camera, view, settings, items, sprites, t01) {
  const phase = camera.phase;
  for (const item of items) {
    const pulse = 0.55 + 0.45 * Math.sin(phase * Math.max(1, Math.round(settings.cameraSwayCycles)) + item.phase);
    const x = camera.cx + Math.cos(item.angle) * camera.radius * item.radius;
    const y = camera.cy + Math.sin(item.angle) * camera.radius * item.radius;
    const r = item.size * camera.unit;
    const wx = r * item.stretch;
    const wy = r;
    if (x < -wx || x > view.width + wx || y < -wy || y > view.height + wy) continue;
    context.save();
    context.translate(x, y);
    context.rotate(item.angle + Math.PI / 2); // capsules lie along the limb
    context.globalAlpha = clamp(item.alpha * pulse, 0, 1);
    context.drawImage(sprites.bokehNet, -wx, -wy, wx * 2, wy * 2);
    context.restore();
  }
}

/**
 * Darken the frame edges so the globe reads as the only light source.
 *
 * @param {CanvasRenderingContext2D} context
 * @param {ReturnType<typeof cameraState>} camera
 * @param {{width:number,height:number}} view
 * @param {typeof DEFAULT_OPTIONS} settings
 */
function drawVignette(context, camera, view, settings) {
  if (settings.vignette <= 0) return;
  context.globalCompositeOperation = 'source-over';
  const gradient = context.createRadialGradient(
    camera.cx, camera.cy, camera.radius * 0.35,
    camera.cx, camera.cy, Math.max(view.width, view.height) * 0.82,
  );
  gradient.addColorStop(0, 'rgba(0, 0, 0, 0)');
  gradient.addColorStop(0.55, `rgba(1, 8, 12, ${(0.22 * settings.vignette).toFixed(3)})`);
  gradient.addColorStop(1, `rgba(0, 4, 7, ${(0.95 * settings.vignette).toFixed(3)})`);
  context.fillStyle = gradient;
  context.fillRect(0, 0, view.width, view.height);
  context.globalCompositeOperation = 'lighter';
}

/**
 * Rotate a unit vector: spin about Y, tilt about X, then wobble about Z.
 *
 * @returns {{x:number,y:number,z:number}}
 */
function rotatePoint(x, y, z, spin, tilt, wobble) {
  const cosSpin = Math.cos(spin);
  const sinSpin = Math.sin(spin);
  const x1 = x * cosSpin + z * sinSpin;
  const z1 = -x * sinSpin + z * cosSpin;

  const cosTilt = Math.cos(tilt);
  const sinTilt = Math.sin(tilt);
  const y2 = y * cosTilt - z1 * sinTilt;
  const z2 = y * sinTilt + z1 * cosTilt;

  const cosWobble = Math.cos(wobble);
  const sinWobble = Math.sin(wobble);
  return {
    x: x1 * cosWobble - y2 * sinWobble,
    y: x1 * sinWobble + y2 * cosWobble,
    z: z2,
  };
}

/** Degrees to radians. */
function rad(degrees) {
  return (degrees * Math.PI) / 180;
}

/** Clamp `value` into [low, high]. */
function clamp(value, low, high) {
  if (value < low) return low;
  return value > high ? high : value;
}

/** Clamp to an integer inside [low, high]. */
function clampInt(value, low, high) {
  return Math.round(clamp(Number(value) || low, low, high));
}

/** `#rrggbb` -> `rgba(r, g, b, alpha)`. */
function withAlpha(hex, alpha) {
  const value = String(hex).replace('#', '');
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Small deterministic PRNG so every load builds the same scene. */
function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}
