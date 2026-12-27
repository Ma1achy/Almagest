import { expect, it } from 'vitest';
import { displayStretch } from '../../../../../src/makers/galaxy/spectrum/spectra';
import { SURVEY_PRESETS } from '../../../../../src/makers/galaxy/spectrum/survey-presets.gen';
import { scenarioState } from '../../../engine/config/scenario-state';

// Mean f_nu of a black body through the ideal camera's three filters (nm).
const bands = (k: number) => [[550, 710], [465, 615], [400, 550]].map(([lo, hi]) => {
  let sum = 0;
  for (let i = 0; i < 80; i++) { const l = lo! + (hi!-lo!)*(i+.5)/80; sum += 1/(l**3*Math.expm1(1.4387769e7/(l*k))); }
  return sum;
});

it('balances the ideal camera for its own filters, not the Hubble BVI set', () => {
  const { obs } = scenarioState(800, 500);
  const white = (w: readonly number[], k: number) => { const c = bands(k).map((v, i) => v*w[i]!); return c[2]!/c[0]!; };
  const w = displayStretch(obs).displayWeightsRgb;
  expect(white(w, 5900)).toBeCloseTo(1, 1);
  expect(white(SURVEY_PRESETS.hst_true_halpha.displayWeightsRgb, 5900)).toBeGreaterThan(1.4);
  // The survey itself keeps its weights.
  obs.bandIds = [...SURVEY_PRESETS.hst_true_halpha.bandIds];
  expect(displayStretch(obs).displayWeightsRgb).toEqual(SURVEY_PRESETS.hst_true_halpha.displayWeightsRgb);
});
