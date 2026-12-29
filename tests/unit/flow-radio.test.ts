/** Light of radio jets in the engine's bands (flow-spectra.ts RADIO, spectra.ts flowLineRows): a continuum stored at three frequencies. */
import { expect, it } from 'vitest';
import { FLOW_SPECTRA, continuumWeights, CONTINUA, flowSpectrumIndex, RADIO } from '../../src/photometric/physics/gas/flow-spectra';
import { flowLineRows } from '../../src/photometric/spectra';
import { INITIAL_SCENARIO } from '../../src/photometric/generated/config';
import { defaultSessionState } from '../../src/session/renderer-session';
const radioWeights = (at: number) => continuumWeights('radio', at), um = (ghz: number) => 299792.458 / ghz, state = defaultSessionState(800, 500, INITIAL_SCENARIO), kinds = Object.keys(FLOW_SPECTRA).length;
const rows = (at: [number, number, number], redshiftZ = 0) => flowLineRows({ ...state.obs, presentMode: 2, surveyPreset: 'custom_lambda', bandWavelengthsUm: at, redshiftZ } as never), row = (r: Float32Array, kind: 'shock' | 'radio' | 'synchrotron', k: number, c: number) => r[4 * (3 * flowSpectrumIndex(kind) + k) + c]!;
it('puts the law of fresh gas back once: equal shares give one power law through, between and past the stored frequencies', () => {
  RADIO.ghz.forEach((g, i) => radioWeights(um(g)).forEach((w, k) => expect(w).toBeCloseTo(k === i ? (1.4 / g) ** RADIO.slope : 0, 9)));
  for (const g of [.05, .15, .4, 1.4, 3, 8, 20]) expect(radioWeights(um(g)).reduce((s, w) => s + w, 0) / (1.4 / g) ** RADIO.slope).toBeCloseTo(1, 9);
  for (const x of [.55, 2.2, 24, 850, NaN]) expect(radioWeights(x)).toEqual([0, 0, 0]);
});
it('gives a channel at a stored frequency that light alone, and leaves lines out of radio and radio out of the visible', () => {
  const r = rows([um(.15), um(1.4), um(8)]), v = rows([.65, .55, .45]); expect(kinds).toBe(3);
  for (const c of [0, 1, 2]) for (const k of [0, 1, 2]) { const x = row(r, 'radio', k, c); if (c === k) expect(x).toBeGreaterThan(0); else expect(Math.abs(x)).toBeLessThan(1e-6 * row(r, 'radio', c, c)); expect(row(v, 'radio', k, c)).toBe(0); }
  expect(row(r, 'radio', 0, 0) / row(r, 'radio', 2, 2) / (8 / .15) ** RADIO.slope).toBeCloseTo(1, 5); expect(Math.max(...[0, 1, 2].flatMap(k => [0, 1, 2].map(c => row(v, 'shock', k, c))))).toBeGreaterThan(0); expect(r.every(Number.isFinite)).toBe(true);
});
it('shows the visible light of the same electrons in the visible alone, bluer bands fainter by the slope of the pieces', () => {
  const eye = CONTINUA.synchrotron, v = rows([um(eye.ghz[0]), um(eye.ghz[1]), um(eye.ghz[2])]), r = rows([um(.15), um(1.4), um(8)]);
  for (const c of [0, 1, 2]) for (const k of [0, 1, 2]) { if (c === k) expect(row(v, 'synchrotron', k, c)).toBeGreaterThan(0); else expect(Math.abs(row(v, 'synchrotron', k, c))).toBeLessThan(1e-6 * row(v, 'synchrotron', c, c)); expect(row(r, 'synchrotron', k, c)).toBe(0); }
  for (const x of [.1, 5, 100, 3000]) expect(continuumWeights('synchrotron', x)).toEqual([0, 0, 0]);
  expect(continuumWeights('synchrotron', 1).reduce((s, w) => s + w, 0) / (eye.ghz[1] / um(1)) ** eye.slope).toBeCloseTo(1, 9);
});
