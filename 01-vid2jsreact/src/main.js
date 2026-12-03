/**
 * Demo entry point.
 *
 * URL parameters:
 *   t=0.42      start at this loop phase (0..1)
 *   still=1     render a single frame and do not animate (tools/capture.py)
 *   ui=0        hide the slider panel and the transport bar (capture mode)
 *   debug=1     show frame time and tick count in the transport readout
 *   <option>=N  any numeric option from DEFAULT_OPTIONS,
 *               e.g. ?maxDpr=1&glow=0.8&swellAmplitude=0.2
 *
 * Playback is entirely client side: `wave.play()` drives requestAnimationFrame
 * (with a watchdog for throttled tabs). There is no API call involved.
 */

import { createParticleWave, DEFAULT_OPTIONS } from './particleWave.js';
import { createControls } from './controls.js';

const canvas = document.querySelector('#stage');
const panel = document.querySelector('#controls');
const transport = document.querySelector('#transport');
const playButton = document.querySelector('#playpause');
const phaseLabel = document.querySelector('#phase');
const fpsLabel = document.querySelector('#fps');
const badge = document.querySelector('#badge');
const hint = document.querySelector('#hint');

const params = new URLSearchParams(window.location.search);
const captureMode = params.get('ui') === '0';
const escapeHatch = params.get('still') === '1';
const debug = params.get('debug') === '1';

const wave = createParticleWave(canvas, parseOverrides(params));

if (params.has('t')) {
  const requested = Number(params.get('t'));
  if (Number.isFinite(requested)) wave.renderAt(requested);
}
if (!escapeHatch) wave.play();

createControls(panel, wave);

if (captureMode) {
  panel.hidden = true;
  transport.hidden = true;
  hint.hidden = true;
} else {
  if (wave.getState().reducedMotion) {
    console.info(
      '[particle-wave] prefers-reduced-motion is on — playing anyway. Press Space to pause.',
    );
  }
  playButton.addEventListener('click', togglePlayback);
  window.addEventListener('keydown', onKeyDown);
  window.setInterval(updateTransport, 200);
  updateTransport();
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    wave.pause();
  } else if (!escapeHatch) {
    wave.play();
  }
  updateTransport();
});

// Handles for headless capture (tools/capture.py) and console debugging.
Object.assign(window, { __wave: wave, __ready: true });

function togglePlayback() {
  if (wave.getState().playing) {
    wave.pause();
  } else {
    wave.play();
  }
  updateTransport();
}

/**
 * @param {KeyboardEvent} event
 */
function onKeyDown(event) {
  if (event.target instanceof HTMLInputElement) return; // never fight a slider
  if (event.code === 'Space') {
    event.preventDefault();
    togglePlayback();
    return;
  }
  if (event.key === 'h' || event.key === 'H') {
    panel.hidden = !panel.hidden;
  }
  if (event.key === 'p' || event.key === 'P') {
    wave.pause();
    updateTransport();
  }
}

function updateTransport() {
  if (captureMode) return;
  const state = wave.getState();
  playButton.textContent = state.playing ? '❚❚' : '▶';
  playButton.setAttribute('aria-label', state.playing ? 'Pause' : 'Play');
  playButton.setAttribute('aria-pressed', String(state.playing));
  phaseLabel.textContent = debug
    ? `t ${state.t01.toFixed(3)} · ${state.lastFrameMs.toFixed(1)} ms · ${state.ticks} ticks`
    : `t ${state.t01.toFixed(2)}`;
  fpsLabel.textContent = state.fps ? `${state.fps.toFixed(0)} fps` : '-- fps';
  badge.hidden = !state.reducedMotion;
}

/**
 * @param {URLSearchParams} search
 * @returns {Record<string, number|string>}
 */
function parseOverrides(search) {
  const patch = {};
  for (const [key, raw] of search.entries()) {
    if (!Object.hasOwn(DEFAULT_OPTIONS, key)) continue;
    const fallback = DEFAULT_OPTIONS[key];
    if (typeof fallback === 'number') {
      const value = Number(raw);
      if (Number.isFinite(value)) patch[key] = value;
    } else if (typeof fallback === 'string' && raw.trim()) {
      patch[key] = raw.trim();
    }
  }
  return patch;
}
