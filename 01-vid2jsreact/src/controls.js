/**
 * Minimal slider panel for tuning the particle wave against the reference
 * frames. Every control maps 1:1 to an option of `createParticleWave`.
 */

/** Slider definitions grouped by what they affect. */
export const CONTROL_SCHEMA = Object.freeze([
  // sheet lattice
  { group: 'Sheet', key: 'sheetColumns', label: 'columns (rays)', min: 20, max: 400, step: 1 },
  { group: 'Sheet', key: 'sheetRows', label: 'rows (depth)', min: 8, max: 160, step: 1 },
  { group: 'Sheet', key: 'sheetAngleDeg', label: 'fan half-angle', min: 20, max: 85, step: 0.5 },
  { group: 'Sheet', key: 'sheetNearZ', label: 'near depth', min: 0.6, max: 8, step: 0.05 },
  { group: 'Sheet', key: 'sheetFarZ', label: 'far depth', min: 8, max: 70, step: 0.5 },
  { group: 'Sheet', key: 'sheetJitter', label: 'cell jitter', min: 0, max: 0.6, step: 0.01 },

  // camera
  { group: 'Camera', key: 'cameraHeight', label: 'camera height', min: 0.01, max: 1, step: 0.01 },
  { group: 'Camera', key: 'pitchDeg', label: 'pitch °', min: 0, max: 30, step: 0.5 },
  { group: 'Camera', key: 'horizonY', label: 'horizon Y', min: 0, max: 0.9, step: 0.01 },
  { group: 'Camera', key: 'focal', label: 'focal', min: 0.3, max: 2.6, step: 0.01 },

  // sheet particles
  { group: 'Sheet dots', key: 'sheetDotRadius', label: 'dot radius (world)', min: 0.002, max: 0.06, step: 0.001 },
  { group: 'Sheet dots', key: 'sheetMinPx', label: 'min dot px', min: 0.2, max: 3, step: 0.05 },
  { group: 'Sheet dots', key: 'sheetMaxPx', label: 'max dot px', min: 2, max: 40, step: 0.5 },
  { group: 'Sheet dots', key: 'sheetBrightness', label: 'brightness', min: 0.1, max: 1.6, step: 0.01 },
  { group: 'Sheet dots', key: 'sheetVariation', label: 'brightness spread', min: 0, max: 1, step: 0.01 },
  { group: 'Sheet dots', key: 'sheetFogStart', label: 'fog start', min: 2, max: 45, step: 0.5 },
  { group: 'Sheet dots', key: 'sheetFogEnd', label: 'fog end', min: 4, max: 90, step: 0.5 },
  { group: 'Sheet dots', key: 'twinkle', label: 'twinkle', min: 0, max: 1, step: 0.01 },

  // wave
  { group: 'Wave', key: 'swellAmplitude', label: 'swell amplitude', min: 0, max: 2, step: 0.01 },
  { group: 'Wave', key: 'swellCyclesX', label: 'swell crests / width', min: 0, max: 8, step: 0.1 },
  { group: 'Wave', key: 'swellCyclesPerLoop', label: 'swell cycles / loop', min: 0, max: 6, step: 1 },
  { group: 'Wave', key: 'rippleAmplitude', label: 'ripple amplitude', min: 0, max: 0.8, step: 0.01 },
  { group: 'Wave', key: 'rippleCyclesX', label: 'ripple crests / width', min: 0, max: 16, step: 0.1 },
  { group: 'Wave', key: 'rippleCyclesPerLoop', label: 'ripple cycles / loop', min: 0, max: 8, step: 1 },
  { group: 'Wave', key: 'depthSwellAmplitude', label: 'depth swell amp', min: 0, max: 0.8, step: 0.01 },
  { group: 'Wave', key: 'depthSwellCyclesPerLoop', label: 'depth cycles / loop', min: 0, max: 6, step: 1 },
  { group: 'Wave', key: 'phaseSpread', label: 'phase spread', min: -1.5, max: 1.5, step: 0.01 },
  { group: 'Wave', key: 'heightNoise', label: 'height noise', min: 0, max: 0.3, step: 0.005 },

  // radial fan
  { group: 'Fan', key: 'fanRays', label: 'rays', min: 8, max: 200, step: 1 },
  { group: 'Fan', key: 'fanRings', label: 'rings', min: 3, max: 40, step: 1 },
  { group: 'Fan', key: 'fanCenterY', label: 'centre Y', min: 0, max: 1, step: 0.01 },
  { group: 'Fan', key: 'fanInnerRadius', label: 'inner radius', min: 0.002, max: 0.2, step: 0.002 },
  { group: 'Fan', key: 'fanOuterRadius', label: 'outer radius', min: 0.3, max: 2.5, step: 0.02 },
  { group: 'Fan', key: 'fanInnerDotPx', label: 'inner dot px', min: 0.2, max: 6, step: 0.1 },
  { group: 'Fan', key: 'fanOuterDotPx', label: 'outer dot px', min: 2, max: 60, step: 0.5 },
  { group: 'Fan', key: 'fanBrightness', label: 'brightness', min: 0, max: 1.2, step: 0.01 },
  { group: 'Fan', key: 'fanDensity', label: 'density (keep)', min: 0.05, max: 1, step: 0.01 },
  { group: 'Fan', key: 'fanWavePx', label: 'wave push px', min: 0, max: 120, step: 1 },
  { group: 'Fan', key: 'fanWaveFalloff', label: 'wave falloff', min: 0, max: 1, step: 0.01 },
  { group: 'Fan', key: 'fanSwayDeg', label: 'sway °', min: 0, max: 6, step: 0.1 },
  { group: 'Fan', key: 'fanJitter', label: 'jitter', min: 0, max: 1, step: 0.01 },

  // look
  { group: 'Look', key: 'glow', label: 'glow', min: 0, max: 1, step: 0.01 },
]);

/**
 * Build the slider panel.
 *
 * @param {HTMLElement} panel
 * @param {{ setOptions: Function, getOptions: Function }} wave
 * @param {ReadonlyArray<{group:string,key:string,label:string,min:number,max:number,step:number}>} [schema]
 */
export function createControls(panel, wave, schema = CONTROL_SCHEMA) {
  const values = wave.getOptions();
  panel.replaceChildren();
  panel.append(heading('Particle wave', 1));

  let group = '';
  for (const item of schema) {
    if (item.group !== group) {
      group = item.group;
      panel.append(heading(group, 3));
    }
    panel.append(buildRow(item, values[item.key], (value) => {
      wave.setOptions({ [item.key]: value });
    }));
  }

  const footer = document.createElement('footer');
  footer.textContent = 'H toggles panel · ?t=0.42&still=1 renders a still';
  panel.append(footer);
}

function heading(text, level) {
  const element = document.createElement(level === 1 ? 'h1' : 'h3');
  element.textContent = text;
  if (level !== 1) {
    element.style.cssText = 'margin:10px 0 2px;font-size:11px;color:#4fb3a6;letter-spacing:.08em;text-transform:uppercase';
  }
  return element;
}

function buildRow(item, value, onChange) {
  const row = document.createElement('label');
  const name = document.createElement('span');
  name.textContent = item.label;
  const readout = document.createElement('span');
  readout.textContent = format(value, item.step);

  const input = document.createElement('input');
  input.type = 'range';
  input.min = String(item.min);
  input.max = String(item.max);
  input.step = String(item.step);
  input.value = String(value);
  input.addEventListener('input', () => {
    const next = Number(input.value);
    readout.textContent = format(next, item.step);
    onChange(next);
  });

  row.append(name, readout, input);
  return row;
}

function format(value, step) {
  const decimals = step >= 1 ? 0 : String(step).split('.')[1]?.length ?? 2;
  return Number(value).toFixed(decimals);
}
