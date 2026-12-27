/** Light of radio jets in the engine's bands (flow-spectra.ts RADIO, spectra.ts flowLineRows): a continuum stored at three frequencies. */
import { expect, it } from 'vitest';
import { FLOW_SPECTRA, flowSpectrumIndex, RADIO, radioWeights } from '../../../../../../../src/makers/galaxy/physics/gas/flow/spectra';
import { flowLineRows } from '../../../../../../../src/makers/galaxy/spectrum/spectra';
import { INITIAL_SCENARIO } from '../../../../../../../src/engine/config/initial-scenario';
import { scenarioState } from '../../../../../engine/config/scenario-state';
const um = (ghz: number) => 299792.458 / ghz, state = scenarioState(800, 500, INITIAL_SCENARIO), kinds = Object.keys(FLOW_SPECTRA).length;
const rows = (at: [number, number, number], redshiftZ = 0) => flowLineRows({ ...state.obs, presentMode: 2, surveyPreset: 'custom_lambda', bandWavelengthsUm: at, redshiftZ } as never), row = (r: Float32Array, kind: 'shock' | 'radio', k: number, c: number) => r[4 * (3 * flowSpectrumIndex(kind) + k) + c]!;
it('reads each stored frequency as it is, and a power law of the fresh slope unbent between and past them', () => {
  RADIO.ghz.forEach((g, i) => radioWeights(um(g)).forEach((w, k) => expect(w).toBeCloseTo(+(i === k), 9)));
  for (const g of [.05, .15, .4, 1.4, 3, 8, 20]) expect(radioWeights(um(g)).reduce((s, w, k) => s + w * RADIO.ghz[k]! ** -RADIO.slope, 0) / g ** -RADIO.slope).toBeCloseTo(1, 9);
  for (const x of [.55, 2.2, 24, 850, NaN]) expect(radioWeights(x)).toEqual([0, 0, 0]);
});
it('gives a channel at a stored frequency that light alone, and leaves lines out of radio and radio out of the visible', () => {
  const r = rows([um(.15), um(1.4), um(8)]), v = rows([.65, .55, .45]); expect(kinds).toBe(2);
  for (const c of [0, 1, 2]) for (const k of [0, 1, 2]) { const x = row(r, 'radio', k, c); if (c === k) expect(x).toBeGreaterThan(0); else expect(Math.abs(x)).toBeLessThan(1e-6 * row(r, 'radio', c, c)); expect(row(v, 'radio', k, c)).toBe(0); }
  expect(row(r, 'radio', 0, 0) / row(r, 'radio', 2, 2)).toBeCloseTo(1, 5); expect(Math.max(...[0, 1, 2].flatMap(k => [0, 1, 2].map(c => row(v, 'shock', k, c))))).toBeGreaterThan(0); expect(r.every(Number.isFinite)).toBe(true);
});
