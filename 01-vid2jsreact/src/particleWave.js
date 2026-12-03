/**
 * Perspective particle-wave field.
 *
 * Reverse engineered from the Vecteezy reference clip
 * "Abstract digital particle wave loop animation background 4K resolution"
 * (item 8704537). See ../ANALYSIS.md for the measurements this is fitted to and
 * ../README.md for the option reference.
 *
 * Two structures are visible in the footage and both are reproduced here:
 *
 *  1. SHEET - a dense lattice of tiny teal dots lying on a plane that the camera
 *     sees almost edge-on (camera height <= wave amplitude). Its rows compress
 *     into the bright horizontal band; the travelling wave lifts crests above
 *     the vanishing line and dips troughs below it.
 *     Columns are angular rays (`x = z * tan(angle)`), which is why the lattice
 *     stays full-width at every depth instead of funnelling into a point.
 *
 *  2. FAN - a screen-space radial grid of larger, out-of-focus dots centred on
 *     the vanishing point. Radius maps to "distance from the focus plane", so
 *     dots grow and blur with radius (the bokeh blobs in the corners), and the
 *     same wave pushes them vertically, more strongly near the centre.
 *
 * All temporal terms use integer cycles per loop, so the animation loops
 * seamlessly. Zero dependencies; time comes from the caller (`renderAt`) or the
 * built-in player (`play`), which keeps every render deterministic.
 */

/** Default look, fitted to the reference: 1024x540, 25 fps, 10 s loop. */
export const DEFAULT_OPTIONS = Object.freeze({
  // loop + palette
  loopSeconds: 10,
  maxDpr: 2, // device-pixel-ratio cap; lower it on software-rendered machines
  background: '#000000',
  dotColor: '#1ed0b8',
  coreColor: '#d8fff8',
  glow: 0.55,

  // wave (world units for the sheet, pixels for the fan)
  swellAmplitude: 0.1,
  swellCyclesX: 1.6,
  swellCyclesPerLoop: 2,
  rippleAmplitude: 0.11,
  rippleCyclesX: 9,
  rippleCyclesPerLoop: 5,
  depthSwellAmplitude: 0.28,
  depthSwellCyclesPerLoop: 1,
  phaseSpread: 0.35,
  heightNoise: 0.02,

  // camera
  cameraHeight: 0.1, // grazing view: the sheet collapses into a thin band
  pitchDeg: 5,
  horizonY: 0.46, // vanishing line, as a fraction of canvas height
  focal: 1.0,

  // sheet lattice
  sheetColumns: 240,
  sheetRows: 44,
  sheetAngleDeg: 52,
  sheetNearZ: 2.0,
  sheetFarZ: 34,
  sheetDotRadius: 0.05,
  sheetMinPx: 0.8,
  sheetMaxPx: 16,
  sheetBrightness: 0.85,
  sheetJitter: 0.22,
  sheetVariation: 0.8, // per-dot brightness spread
  sheetFogStart: 16,
  sheetFogEnd: 40,
  twinkle: 0.12,

  // radial fan
  fanRays: 30,
  fanRings: 26,
  fanCenterY: 0.56, // where the fan rays converge (fraction of height)
  fanInnerRadius: 0.03, // fraction of canvas height, at the vanishing point
  fanOuterRadius: 1.35,
  fanInnerDotPx: 1.0,
  fanOuterDotPx: 24,
  fanBrightness: 0.6,
  fanDensity: 0.9, // keep probability per lattice cell (sparser = more scattered)
  fanWavePx: 20, // vertical wave push at the vanishing point
  fanWaveFalloff: 0.55, // how much the push decays towards the outer rings
  fanSwayDeg: 1.1, // slow rotation of the whole fan per loop
  fanJitter: 0.9,
});

const TAU = Math.PI * 2;

/**
 * Create a particle-wave animation bound to a canvas.
 *
 * @param {HTMLCanvasElement} canvas
 * @param {Partial<typeof DEFAULT_OPTIONS>} [options]
 * @returns {{
 *   renderAt: (t01: number) => void,
 *   play: () => void,
 *   pause: () => void,
 *   resize: () => void,
 *   setOptions: (patch: Partial<typeof DEFAULT_OPTIONS>) => void,
 *   getOptions: () => typeof DEFAULT_OPTIONS,
 *   dispose: () => void,
 * }}
 */
export function createParticleWave(canvas, options = {}) {
  if (!canvas || typeof canvas.getContext !== 'function') {
    throw new TypeError('createParticleWave expects an HTMLCanvasElement');
  }

  const context = canvas.getContext('2d', { alpha: false });
  if (!context) {
    throw new Error('2D canvas context unavailable');
  }

  let settings = { ...DEFAULT_OPTIONS, ...options };
  let layer = buildLayer(settings);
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
    drawFrame(context, view, settings, layer, sprites, lastT01);
  }

  function renderAt(t01) {
    const wrapped = Number.isFinite(t01) ? ((t01 % 1) + 1) % 1 : 0;
    lastT01 = wrapped;
    drawFrame(context, view, settings, layer, sprites, wrapped);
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
    const layerKeys = [
      'sheetColumns', 'sheetRows', 'sheetAngleDeg', 'sheetNearZ', 'sheetFarZ',
      'sheetJitter', 'fanRays', 'fanRings', 'fanJitter', 'fanInnerRadius', 'fanOuterRadius',
    ];
    const rebuild = layerKeys.some((key) => next[key] !== settings[key]);
    settings = next;
    if (rebuild) layer = buildLayer(settings);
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
 * Canvas size in device pixels plus camera constants for the current settings.
 *
 * @param {HTMLCanvasElement} canvas
 * @param {typeof DEFAULT_OPTIONS} settings
 */
function computeView(canvas, settings) {
  const dpr = Math.min(globalThis.devicePixelRatio || 1, Math.max(0.5, settings.maxDpr));
  const cssWidth = canvas.clientWidth || 1024;
  const cssHeight = canvas.clientHeight || 540;
  const width = Math.max(1, Math.round(cssWidth * dpr));
  const height = Math.max(1, Math.round(cssHeight * dpr));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const focal = settings.focal * height;
  // `cy` is the point the camera axis hits, chosen so that the vanishing line
  // (depth -> infinity) lands on `horizonY` of the frame.
  const cy = height * settings.horizonY + focal * Math.tan(rad(settings.pitchDeg));
  return { width, height, cx: width / 2, cy, focal };
}

/**
 * Pre-compute both particle layers.
 *
 * @param {typeof DEFAULT_OPTIONS} settings
 */
function buildLayer(settings) {
  return { sheet: buildSheet(settings), fan: buildFan(settings) };
}

/**
 * Sheet lattice: one dot per (row, column) with its ray angle, depth and seed.
 *
 * Columns are angles (so rays stay full width at every depth), rows are
 * geometric in depth, which reproduces the perspective compressing into a band.
 *
 * @param {typeof DEFAULT_OPTIONS} settings
 */
function buildSheet(settings) {
  const columns = clampInt(settings.sheetColumns, 2, 2000);
  const rows = clampInt(settings.sheetRows, 2, 400);
  const amax = rad(settings.sheetAngleDeg);
  const count = columns * rows;
  const tanA = new Float32Array(count);
  const z = new Float32Array(count);
  const seed = new Float32Array(count);
  const random = seededRandom(0x5eed1e);
  const angleStep = (2 * amax) / (columns - 1);
  const growth = settings.sheetFarZ / settings.sheetNearZ;

  let index = 0;
  for (let row = 0; row < rows; row += 1) {
    const rowZ = settings.sheetNearZ * Math.pow(growth, row / (rows - 1));
    for (let column = 0; column < columns; column += 1) {
      const jitter = (random() - 0.5) * angleStep * settings.sheetJitter;
      const angle = clamp(-amax + column * angleStep + jitter, -amax, amax);
      tanA[index] = Math.tan(angle);
      z[index] = rowZ * (1 + (random() - 0.5) * 0.1 * settings.sheetJitter);
      seed[index] = random();
      index += 1;
    }
  }

  const referenceDepth = Math.sqrt(settings.sheetNearZ * settings.sheetFarZ);
  return {
    columns,
    rows,
    tanA,
    z,
    seed,
    referenceDepth,
    spanX: 2 * referenceDepth * Math.tan(amax),
  };
}

/**
 * Radial fan: rays at fixed angles, dots at geometric radii around the
 * vanishing point. `ringT` (0 inner .. 1 outer) drives size and blur.
 *
 * @param {typeof DEFAULT_OPTIONS} settings
 */
function buildFan(settings) {
  const rays = clampInt(settings.fanRays, 3, 2048);
  const rings = clampInt(settings.fanRings, 2, 400);
  const count = rays * rings;
  const angle = new Float32Array(count);
  const radius = new Float32Array(count);
  const ringT = new Float32Array(count);
  const seed = new Float32Array(count);
  const random = seededRandom(0xfa4a11);
  const angleStep = Math.PI / (rays - 1); // spans -90..+90 deg: the upward fan
  const growth = settings.fanOuterRadius / settings.fanInnerRadius;

  let index = 0;
  for (let ring = 0; ring < rings; ring += 1) {
    const t = ring / (rings - 1);
    const ringRadius = settings.fanInnerRadius * Math.pow(growth, t);
    for (let ray = 0; ray < rays; ray += 1) {
      angle[index] = -Math.PI / 2 + ray * angleStep + (random() - 0.5) * angleStep * settings.fanJitter;
      radius[index] = ringRadius * (1 + (random() - 0.5) * 0.45 * settings.fanJitter);
      ringT[index] = t;
      seed[index] = random();
      index += 1;
    }
  }
  return { rays, rings, angle, radius, ringT, seed };
}

/**
 * Soft radial sprite shared by both layers; additive drawing gives the bloom
 * where dots overlap (the clipped white cores in the reference).
 *
 * @param {typeof DEFAULT_OPTIONS} settings
 */
function buildSprites(settings) {
  const size = 64;
  const sprite = document.createElement('canvas');
  sprite.width = size;
  sprite.height = size;
  const context = sprite.getContext('2d');
  const radius = size / 2;
  const gradient = context.createRadialGradient(radius, radius, 0, radius, radius, radius);
  gradient.addColorStop(0, withAlpha(settings.coreColor, 1));
  gradient.addColorStop(0.16, withAlpha(settings.dotColor, 0.95));
  gradient.addColorStop(0.42, withAlpha(settings.dotColor, clamp(settings.glow, 0, 1) * 0.4));
  gradient.addColorStop(1, withAlpha(settings.dotColor, 0));
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  return { sprite, size };
}

/**
 * Wave phases and wave numbers for one frame.
 *
 * @param {typeof DEFAULT_OPTIONS} settings
 * @param {ReturnType<typeof buildSheet>} sheet
 * @param {number} t01 normalised loop position in [0, 1)
 */
function waveState(settings, sheet, t01) {
  const phase = t01 * TAU;
  return {
    phase,
    kSwell: (TAU * settings.swellCyclesX) / sheet.spanX,
    kRipple: (TAU * settings.rippleCyclesX) / sheet.spanX,
    kDepth: (TAU * settings.depthSwellCyclesPerLoop) / Math.max(1e-6, sheet.referenceDepth * 2),
    phaseSwell: phase * settings.swellCyclesPerLoop,
    phaseRipple: phase * settings.rippleCyclesPerLoop,
    phaseDepth: phase * settings.depthSwellCyclesPerLoop,
  };
}

/**
 * Sheet height at world position (x, z): a travelling swell plus finer ripples
 * plus a slow depth swell that sweeps crests towards the camera.
 *
 * @param {typeof DEFAULT_OPTIONS} settings
 * @param {ReturnType<typeof waveState>} wave
 * @param {number} x world x
 * @param {number} z world depth
 */
function sheetHeight(settings, wave, x, z) {
  return (
    settings.swellAmplitude *
      Math.sin(wave.phaseSwell + x * wave.kSwell + settings.phaseSpread * z * wave.kSwell) +
    settings.rippleAmplitude * Math.sin(wave.phaseRipple + x * wave.kRipple) +
    settings.depthSwellAmplitude * Math.sin(wave.kDepth * z + wave.phaseDepth)
  );
}

/**
 * Vertical push applied to the fan dots, in normalised -1..1 units.
 *
 * @param {number} u horizontal position normalised to the canvas (-0.5 .. 0.5)
 * @param {ReturnType<typeof waveState>} wave
 * @param {typeof DEFAULT_OPTIONS} settings
 */
function fanWave(u, wave, settings) {
  return (
    0.7 * Math.sin(wave.phaseSwell + u * TAU * settings.swellCyclesX) +
    0.3 * Math.sin(wave.phaseRipple + u * TAU * settings.rippleCyclesX)
  );
}

/**
 * Paint one frame of the loop: background, radial fan, then the sheet on top.
 *
 * @param {CanvasRenderingContext2D} context
 * @param {{width:number,height:number,cx:number,cy:number,focal:number}} view
 * @param {typeof DEFAULT_OPTIONS} settings
 * @param {ReturnType<typeof buildLayer>} layer
 * @param {ReturnType<typeof buildSprites>} sprites
 * @param {number} t01 normalised loop position in [0, 1)
 */
function drawFrame(context, view, settings, layer, sprites, t01) {
  context.globalCompositeOperation = 'source-over';
  context.globalAlpha = 1;
  context.fillStyle = settings.background;
  context.fillRect(0, 0, view.width, view.height);
  context.globalCompositeOperation = 'lighter';

  const wave = waveState(settings, layer.sheet, t01);
  drawFan(context, view, settings, layer.fan, sprites, wave);
  drawSheet(context, view, settings, layer.sheet, sprites, wave);

  context.globalAlpha = 1;
  context.globalCompositeOperation = 'source-over';
}

/**
 * Out-of-focus radial grid around the vanishing point.
 *
 * @param {CanvasRenderingContext2D} context
 * @param {{width:number,height:number,cx:number,cy:number,focal:number}} view
 * @param {typeof DEFAULT_OPTIONS} settings
 * @param {ReturnType<typeof buildFan>} fan
 * @param {ReturnType<typeof buildSprites>} sprites
 * @param {ReturnType<typeof waveState>} wave
 */
function drawFan(context, view, settings, fan, sprites, wave) {
  const { width, height, cx } = view;
  const fanCy = height * settings.fanCenterY;
  const sway = rad(settings.fanSwayDeg) * Math.sin(wave.phase);
  const { angle, radius, ringT, seed } = fan;

  for (let index = 0; index < angle.length; index += 1) {
    const t = ringT[index];
    const theta = angle[index] + sway;
    const r = radius[index] * height;
    const sx = cx + r * Math.sin(theta);
    const u = (sx - cx) / width;
    const push = settings.fanWavePx * (1 - settings.fanWaveFalloff * t) * fanWave(u, wave, settings);
    const sy = fanCy - r * Math.cos(theta) + push;

    const size =
      settings.fanInnerDotPx +
      (settings.fanOuterDotPx - settings.fanInnerDotPx) * Math.pow(t, 2.1);
    if (seed[index] > settings.fanDensity) continue;
    if (sx < -size || sx > width + size || sy < -size || sy > height + size) continue;

    // Dots far from the focus plane are dimmer and blurrier, and the lower
    // hemisphere is only faintly lit in the reference.
    const hemisphere = sy > fanCy ? 0.35 : 1;
    const alpha =
      settings.fanBrightness * hemisphere * (1 - 0.45 * t) * (0.45 + 0.55 * seed[index]);
    context.globalAlpha = clamp(alpha, 0, 1);
    const drawn = size * (1 + 0.9 * t);
    context.drawImage(sprites.sprite, sx - drawn, sy - drawn, drawn * 2, drawn * 2);
  }
}

/**
 * Dense sheet of dots on the waving plane.
 *
 * @param {CanvasRenderingContext2D} context
 * @param {{width:number,height:number,cx:number,cy:number,focal:number}} view
 * @param {typeof DEFAULT_OPTIONS} settings
 * @param {ReturnType<typeof buildSheet>} sheet
 * @param {ReturnType<typeof buildSprites>} sprites
 * @param {ReturnType<typeof waveState>} wave
 */
function drawSheet(context, view, settings, sheet, sprites, wave) {
  const { width, height, cx, cy, focal } = view;
  const pitch = rad(settings.pitchDeg);
  const cosPitch = Math.cos(pitch);
  const sinPitch = Math.sin(pitch);
  const camH = settings.cameraHeight;
  const { columns, rows, tanA, z, seed } = sheet;
  const radiusPx = focal * settings.sheetDotRadius;
  const nearFadeIn = settings.sheetNearZ * 0.8;
  const nearFadeOut = settings.sheetNearZ * 2.5;

  // Far rows first so nearer dots paint over what is behind them.
  for (let row = rows - 1; row >= 0; row -= 1) {
    const base = row * columns;
    for (let column = 0; column < columns; column += 1) {
      const index = base + column;
      const depthZ = z[index];
      const x = depthZ * tanA[index];
      const y = sheetHeight(settings, wave, x, depthZ) +
        (seed[index] - 0.5) * 2 * settings.heightNoise;

      const depth = depthZ * cosPitch + (camH - y) * sinPitch;
      if (depth < 0.08) continue;

      const up = (y - camH) * cosPitch + depthZ * sinPitch;
      const sx = cx + (focal * x) / depth;
      const sy = cy - (focal * up) / depth;
      const size = Math.min(
        settings.sheetMaxPx,
        Math.max(settings.sheetMinPx, radiusPx / depth),
      );
      if (sx < -size || sx > width + size || sy < -size || sy > height + size) continue;

      const fog = 1 - smoothstep(settings.sheetFogStart, settings.sheetFogEnd, depth);
      if (fog <= 0.01) continue;

      const focus = smoothstep(nearFadeIn, nearFadeOut, depth);
      const spread = 1 - settings.sheetVariation + settings.sheetVariation * seed[index];
      const twinkle =
        1 - settings.twinkle * (0.5 + 0.5 * Math.sin(wave.phase * 3 + seed[index] * TAU));
      context.globalAlpha = clamp(settings.sheetBrightness * fog * focus * spread * twinkle, 0, 1);
      if (size < 1.6) {
        // Sub-pixel dots stay crisp as single pixels; the soft sprite would wash
        // them out and turn the band into a haze.
        const dot = Math.max(1, Math.round(size * 1.4));
        context.fillStyle = settings.coreColor;
        context.fillRect(sx - dot / 2, sy - dot / 2, dot, dot);
      } else {
        context.drawImage(sprites.sprite, sx - size, sy - size, size * 2, size * 2);
      }
    }
  }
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

/** Hermite easing between two edges: 0 before `edge0`, 1 after `edge1`. */
function smoothstep(edge0, edge1, value) {
  if (edge1 === edge0) return value < edge0 ? 0 : 1;
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** `#rrggbb` -> `rgba(r, g, b, alpha)`. */
function withAlpha(hex, alpha) {
  const value = hex.replace('#', '');
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Small deterministic PRNG so every load builds the same lattice. */
function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}
