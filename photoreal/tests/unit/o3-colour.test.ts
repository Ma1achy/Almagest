import { expect, it } from 'vitest';
import { defaultSessionState } from '../../src/session/renderer-session';
import { nebularGroupLight } from '../../src/photometric/spectra';
import { SURVEY_PRESETS } from '../../src/photometric/generated/config';

const rows = (id: 'alexa65_rgb' | 'hst_acs_bvi') => {
  const { obs } = defaultSessionState(640, 360, 'milky_way'), p = SURVEY_PRESETS[id];
  return nebularGroupLight({ ...obs, surveyPreset: id, bandIds: [...p.bandIds] as [string, string, string], bandWavelengthsUm: [...p.wavelengthsUm] as [number, number, number], filmDevice: undefined } as typeof obs);
};
it('draws [O III] blue-green through a colour camera, not green alone, and leaves survey filters as measured', () => {
  const [r, g, b] = rows('alexa65_rgb');
  console.info('camera [O III] row', r, g, b);
  expect(b! / g!).toBeGreaterThan(0.25); expect(b! / g!).toBeLessThan(0.9); expect(r! / g!).toBeLessThan(0.3);
  const hst = rows('hst_acs_bvi');
  expect(hst[2]! / hst[1]!).toBeLessThan(0.35);
});
