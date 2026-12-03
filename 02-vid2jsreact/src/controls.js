/**
 * Minimal slider panel for tuning the network sphere against the reference
 * frames. Every control maps 1:1 to an option of `createNetworkSphere`.
 */

/** Slider definitions grouped by what they affect. */
export const CONTROL_SCHEMA = Object.freeze([
  // globe mesh
  { group: 'Globe', key: 'globeNodes', label: 'nodes', min: 80, max: 2000, step: 10 },
  { group: 'Globe', key: 'globeNeighbours', label: 'links / node', min: 1, max: 6, step: 1 },
  { group: 'Globe', key: 'globeNodePx', label: 'node px', min: 0.4, max: 4, step: 0.1 },
  { group: 'Globe', key: 'globeNodeBrightness', label: 'node brightness', min: 0.1, max: 1.4, step: 0.01 },
  { group: 'Globe', key: 'globeLimbBoost', label: 'limb boost', min: 0, max: 4, step: 0.1 },
  { group: 'Globe', key: 'globeBackDim', label: 'back hemisphere', min: 0, max: 1, step: 0.01 },
  { group: 'Globe', key: 'globeLinkAlpha', label: 'link alpha', min: 0, max: 0.8, step: 0.01 },
  { group: 'Globe', key: 'globeLinkWidth', label: 'link width', min: 0.3, max: 3, step: 0.05 },
  { group: 'Globe', key: 'globeRotationCycles', label: 'spin / loop', min: 0, max: 4, step: 1 },
  { group: 'Globe', key: 'globeWobbleDeg', label: 'axis wobble °', min: 0, max: 8, step: 0.1 },
  { group: 'Globe', key: 'globeShellJitter', label: 'shell jitter', min: 0, max: 0.1, step: 0.002 },
  { group: 'Globe', key: 'rimAlpha', label: 'rim glow', min: 0, max: 1, step: 0.01 },

  // arcs
  { group: 'Arcs', key: 'arcCount', label: 'arcs', min: 0, max: 120, step: 1 },
  { group: 'Arcs', key: 'arcAlpha', label: 'alpha', min: 0, max: 1, step: 0.01 },
  { group: 'Arcs', key: 'arcWidth', label: 'width', min: 0.3, max: 3, step: 0.05 },
  { group: 'Arcs', key: 'arcSegments', label: 'segments', min: 6, max: 90, step: 1 },

  // ember core
  { group: 'Core', key: 'coreRadius', label: 'radius (× globe)', min: 0, max: 1, step: 0.01 },
  { group: 'Core', key: 'coreOffsetX', label: 'offset x', min: -0.4, max: 0.4, step: 0.01 },
  { group: 'Core', key: 'coreOffsetY', label: 'offset y', min: -0.4, max: 0.4, step: 0.01 },
  { group: 'Core', key: 'coreNodes', label: 'nodes', min: 20, max: 800, step: 10 },
  { group: 'Core', key: 'coreNeighbours', label: 'links / node', min: 1, max: 4, step: 1 },
  { group: 'Core', key: 'coreNodePx', label: 'node px', min: 0.3, max: 4, step: 0.1 },
  { group: 'Core', key: 'coreNodeBrightness', label: 'node brightness', min: 0, max: 1.4, step: 0.01 },
  { group: 'Core', key: 'coreLinkAlpha', label: 'link alpha', min: 0, max: 1, step: 0.01 },
  { group: 'Core', key: 'coreSparks', label: 'sparks', min: 0, max: 3000, step: 25 },
  { group: 'Core', key: 'sparkPx', label: 'spark px', min: 0.3, max: 3, step: 0.05 },
  { group: 'Core', key: 'sparkBrightness', label: 'spark brightness', min: 0, max: 1.4, step: 0.01 },
  { group: 'Core', key: 'sparkDrift', label: 'spark drift', min: 0, max: 0.3, step: 0.005 },
  { group: 'Core', key: 'coreRotationCycles', label: 'spin / loop', min: 0, max: 6, step: 1 },
  { group: 'Core', key: 'corePulse', label: 'pulse depth', min: 0, max: 0.8, step: 0.01 },
  { group: 'Core', key: 'corePulseCycles', label: 'pulse / loop', min: 1, max: 6, step: 1 },
  { group: 'Core', key: 'coreGlowAlpha', label: 'haze alpha', min: 0, max: 1, step: 0.01 },
  { group: 'Core', key: 'coreGlowRadius', label: 'haze radius', min: 0.2, max: 1.4, step: 0.01 },

  // fibres
  { group: 'Fibres', key: 'fibreCount', label: 'strands', min: 0, max: 900, step: 10 },
  { group: 'Fibres', key: 'fibreInnerRadius', label: 'inner radius (× globe)', min: 0, max: 1.5, step: 0.01 },
  { group: 'Fibres', key: 'fibreLengthMin', label: 'length min', min: 0, max: 1.5, step: 0.01 },
  { group: 'Fibres', key: 'fibreLengthMax', label: 'length max', min: 0.1, max: 2.5, step: 0.01 },
  { group: 'Fibres', key: 'fibreAlpha', label: 'alpha', min: 0, max: 1, step: 0.01 },
  { group: 'Fibres', key: 'fibreWidth', label: 'width', min: 0.3, max: 3, step: 0.05 },
  { group: 'Fibres', key: 'fibreFlowCycles', label: 'flow / loop', min: 1, max: 6, step: 1 },
  { group: 'Fibres', key: 'fibreBend', label: 'bend', min: 0, max: 0.6, step: 0.01 },
  { group: 'Fibres', key: 'fibreBiasDeg', label: 'fan bias °', min: -90, max: 90, step: 1 },

  // bokeh
  { group: 'Bokeh', key: 'bokehCount', label: 'blobs', min: 0, max: 120, step: 1 },
  { group: 'Bokeh', key: 'bokehRadiusMin', label: 'radius min', min: 2, max: 40, step: 1 },
  { group: 'Bokeh', key: 'bokehRadiusMax', label: 'radius max', min: 6, max: 140, step: 1 },
  { group: 'Bokeh', key: 'bokehAlpha', label: 'alpha', min: 0, max: 0.8, step: 0.01 },
  { group: 'Bokeh', key: 'bokehEmberShare', label: 'ember share', min: 0, max: 1, step: 0.01 },
  { group: 'Bokeh', key: 'bokehStretch', label: 'stretch', min: 1, max: 6, step: 0.1 },
  { group: 'Bokeh', key: 'bokehBars', label: 'bar share', min: 0, max: 1, step: 0.01 },
  { group: 'Bokeh', key: 'bokehDriftPx', label: 'drift px', min: 0, max: 60, step: 1 },
  { group: 'Bokeh', key: 'hotspotCount', label: 'hot capsules', min: 0, max: 30, step: 1 },
  { group: 'Bokeh', key: 'hotspotAlpha', label: 'capsule alpha', min: 0, max: 1.5, step: 0.01 },

  // camera
  { group: 'Camera', key: 'centreX', label: 'centre x', min: 0, max: 1, step: 0.01 },
  { group: 'Camera', key: 'centreY', label: 'centre y', min: 0, max: 1, step: 0.01 },
  { group: 'Camera', key: 'sphereRadius', label: 'radius (× height)', min: 0.1, max: 0.7, step: 0.005 },
  { group: 'Camera', key: 'cameraSwayPx', label: 'sway x px', min: 0, max: 60, step: 1 },
  { group: 'Camera', key: 'cameraSwayY', label: 'sway y px', min: 0, max: 60, step: 1 },
  { group: 'Camera', key: 'cameraZoom', label: 'zoom ±', min: 0, max: 0.15, step: 0.002 },
  { group: 'Camera', key: 'cameraZoomCycles', label: 'zoom / loop', min: 1, max: 6, step: 1 },
  { group: 'Camera', key: 'rollDeg', label: 'roll °', min: 0, max: 4, step: 0.05 },
  { group: 'Camera', key: 'tiltDeg', label: 'axis tilt °', min: -60, max: 60, step: 1 },
  { group: 'Camera', key: 'perspective', label: 'perspective', min: 1.5, max: 20, step: 0.1 },

  // look
  { group: 'Look', key: 'glow', label: 'glow', min: 0, max: 1, step: 0.01 },
  { group: 'Look', key: 'vignette', label: 'vignette', min: 0, max: 1.5, step: 0.01 },
  { group: 'Look', key: 'bloom', label: 'bloom', min: 0, max: 1, step: 0.01 },
  { group: 'Look', key: 'haloAlpha', label: 'atmosphere', min: 0, max: 1.5, step: 0.01 },
  { group: 'Look', key: 'haloRadius', label: 'atmosphere radius', min: 0.5, max: 3, step: 0.05 },

  // chamber
  { group: 'Chamber', key: 'gantryCount', label: 'pylons', min: 0, max: 16, step: 1 },
  { group: 'Chamber', key: 'gantryAlpha', label: 'pylon alpha', min: 0, max: 1.5, step: 0.01 },
]);

/**
 * Build the slider panel.
 *
 * @param {HTMLElement} panel
 * @param {{ setOptions: Function, getOptions: Function }} sphere
 * @param {ReadonlyArray<{group:string,key:string,label:string,min:number,max:number,step:number}>} [schema]
 */
export function createControls(panel, sphere, schema = CONTROL_SCHEMA) {
  const values = sphere.getOptions();
  panel.replaceChildren();
  panel.append(heading('Network sphere', 1));

  let group = '';
  for (const item of schema) {
    if (item.group !== group) {
      group = item.group;
      panel.append(heading(group, 3));
    }
    panel.append(buildRow(item, values[item.key], (value) => {
      sphere.setOptions({ [item.key]: value });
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
    element.style.cssText = 'margin:10px 0 2px;font-size:11px;color:#4f9db3;letter-spacing:.08em;text-transform:uppercase';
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
