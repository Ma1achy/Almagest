import { FRICTION_SOUND_SHARE } from '../wave/power';
import type { SoundRecord } from './form';

// source: PRIOR: RMS fluctuating pressure coefficient for an exposed edge or flue opening.
export const EDGE_LOAD_RMS = 0.2;
const source = 'PRIOR: dimensions, loads and motions are illustrative. Resonances and damping follow the material and medium.';
const atHand = { kind: 'world', medium: 'earth-air', heardAtM: 1, source } as const;
const struck = (id: string, material: string): SoundRecord => ({
  ...atHand, id, summary: `A tap on ${material}`, stuffs: { body: material, tool: 'steel' },
  causes: {
    radiusM: { value: 0.14, min: 0.04, max: 1, unit: 'm' },
    thicknessM: { value: 0.006, min: 0.001, max: 0.04, unit: 'm' },
    speedMs: { value: 0.6, min: 0.01, max: 4, unit: 'm/s' },
  },
  parts: [{
    name: 'tap', law: 'strike', on: 'strike', struck: 'body', striker: 'tool', shape: 'plate',
    numbers: { strikerKg: 0.024, strikerRadiusM: 0.009, periodS: 1.4, jitter: 0.55, modeCount: 8 },
    follows: { speedMs: { cause: 'speedMs', times: 1 }, sizeM: { cause: 'radiusM', times: 1 }, thicknessM: { cause: 'thicknessM', times: 1 } },
  }],
});

const rub = (id: string, summary: string, body: string, against: string, lengthM: number, thicknessM: number): SoundRecord => ({
  ...atHand, id, summary, stuffs: { body, against },
  causes: {
    loadN: { value: 140, min: 1, max: 10000, unit: 'N' },
    speedMs: { value: 0.012, min: 0.001, max: 1, unit: 'm/s' },
  },
  parts: [{
    name: 'slip', law: 'rub', on: 'strike', shape: 'bar', struck: 'body', striker: 'against',
    numbers: { sizeM: lengthM, thicknessM, periodS: 2.4, durationS: 0.86, peakShare: 0.34, jitter: 0.4 },
    follows: { loadN: { cause: 'loadN', times: 1 }, speedMs: { cause: 'speedMs', times: 1 } },
  }],
});

export const OBJECT_SOUNDS: readonly SoundRecord[] = [
  {
    ...atHand, id: 'drive', kind: 'craft', summary: 'A rotating drive and the air behind it',
    source: 'PRIOR: half the acoustic work in the shaft and half in the wake. One imbalance per revolution.',
    causes: {
      shaftHz: { value: 32, min: 0.001, max: 10000, unit: 'Hz' },
      workW: { value: 800, min: 0, max: 1e12, unit: 'W' },
      speedMs: { value: 12, min: 0, max: 3000, unit: 'm/s' },
      widthM: { value: 2, min: 0.01, max: 1000, unit: 'm' },
    },
    parts: [
      { name: 'shaft', law: 'cycle', numbers: { soundShare: FRICTION_SOUND_SHARE / 2, runoutTurns: 0.08, rumbleShare: 0 },
        follows: { pitchHz: { cause: 'shaftHz', times: 1 }, workW: { cause: 'workW', times: 1 } } },
      { name: 'wake', law: 'turbulence', numbers: { soundShare: FRICTION_SOUND_SHARE / 2, gustShare: 0 },
        follows: { speedMs: { cause: 'speedMs', times: 1 }, widthM: { cause: 'widthM', times: 1 }, workW: { cause: 'workW', times: 1 } } },
    ],
  },
  struck('metal-strike', 'steel'), struck('glass-strike', 'window glass'),
  struck('pottery-strike', 'fired clay'), struck('wood-strike', 'planks'),
  rub('hinge', 'A pin turning in a hinge', 'steel', 'worn steel', 0.19, 0.012),
  rub('rope', 'Fibre slipping over a post', 'planks', 'hemp fibre', 0.52, 0.06),
  {
    ...atHand, id: 'sail', summary: 'Wind and snaps in a tensioned sail', stuffs: { sheet: 'canvas', line: 'hemp fibre' },
    causes: { windMs: { value: 8, min: 0.5, max: 35, unit: 'm/s' }, tensionNm: { value: 520, min: 30, max: 3000, unit: 'N/m' } },
    parts: [
      { name: 'edge', law: 'edge', numbers: { widthM: 0.016, spanM: 0.52, loadRms: EDGE_LOAD_RMS, gustShare: 0.32 }, follows: { speedMs: { cause: 'windMs', times: 1 } } },
      { name: 'snap', law: 'strike', shape: 'membrane', struck: 'sheet', striker: 'line',
        numbers: { sizeM: 0.52, thicknessM: 0.0006, strikerKg: 0.035, strikerRadiusM: 0.012, rateHz: 3, pitchSpread: 0.42 },
        follows: { speedMs: { cause: 'windMs', times: 0.3 }, rateHz: { cause: 'windMs', at: 8, power: 1 }, tensionNm: { cause: 'tensionNm', times: 1 } } },
    ],
  },
];
