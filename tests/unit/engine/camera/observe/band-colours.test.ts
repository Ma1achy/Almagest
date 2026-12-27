import { expect, it } from 'vitest';
import { whiteOf, GRADIENTS, MAX_BANDS, PALETTES, channelMixFor, gradientPalette, leadBands, mixOf, paletteOfSurvey, paletteProblems, type GradientId } from '../../../../../src/engine/camera/observe/band-colours';
import { compileBandLut, displaySupplements, displayStretch, transportKey } from '../../../../../src/makers/galaxy/spectrum/spectra';
import { REGISTERED_BANDS } from '../../../../../src/makers/galaxy/spectrum/bands.gen';
import { SURVEY_PRESETS } from '../../../../../src/makers/galaxy/spectrum/survey-presets.gen';
import { cameraSettings } from '../settings';
import { makeDefaultObs } from '../../../../../src/session/defaults';
import type { ObsState } from '../../../../../src/makers/galaxy/types';
import { scenarioState } from '../../config/scenario-state';

const custom = (bands: string[], bandPalette?: ObsState['bandPalette']): ObsState => ({ ...makeDefaultObs(), presentMode: 1, surveyPreset: 'custom_bands', halphaNarrowbandWeight: 0, bandIds: bands as ObsState['bandIds'], bandPalette });
const total = (lut: ArrayLike<number>, c: number) => { let s = 0; for (let i = 44 + c; i < lut.length; i += 4) s += lut[i]!; return s; };

it('changes nothing while no palette is set', () => {
  const o = makeDefaultObs();
  expect(o.bandPalette).toBeUndefined();
  expect(transportKey(o)).toBe(transportKey({ ...o, bandPalette: undefined }));
  for (const id of ['phangs_jwst', 'roman_wfi', 'sdss_opt'] as const) expect(channelMixFor({ surveyPreset: id })).toBe((SURVEY_PRESETS[id] as { channelMix?: unknown }).channelMix);
});
it('gives three bands in red, green and blue the picture they always gave', () => {
  const ids = ['sdss.i', 'sdss.r', 'sdss.g'], plain = compileBandLut(custom(ids));
  const mixed = compileBandLut(custom(ids, [{ band: ids[0]!, colour: [1, 0, 0] }, { band: ids[1]!, colour: [0, 1, 0] }, { band: ids[2]!, colour: [0, 0, 1] }]));
  expect(mixed.kExt).toEqual(plain.kExt);
  expect(Array.from(mixed.lut)).toEqual(Array.from(plain.lut));
});
it('adds every band to the picture and keeps a flat source white', () => {
  const six = PALETTES.cliffs.bands.map(b => ({ ...b })), mix = mixOf(six), o = custom(leadBands(six), six);
  for (const c of mix) expect(c.reduce((s, t) => s + t.weight, 0)).toBeCloseTo(1, 12);
  expect(new Set(mix.flat().map(t => t.bandId)).size).toBe(6);
  const { lut } = compileBandLut(o), without = compileBandLut(custom(leadBands(six), six.slice(0, 5))).lut;
  expect(total(lut, 2)).not.toBeCloseTo(total(without, 2), 6);
  // What goes through the telescope by itself is never more than the whole, and there are three such layers at most.
  const layers = displaySupplements(o);
  expect(layers.length).toBeLessThanOrEqual(3);
  for (let c = 0; c < 3; c++) expect(layers.reduce((s, l) => s + total(l.lut, c), 0)).toBeLessThan(total(lut, c));
  const twelve = gradientPalette(REGISTERED_BANDS.filter(b => b.id.startsWith('jwst.nircam')).slice(0, MAX_BANDS).map(b => b.id), 'spectrum').bands;
  expect(displaySupplements(custom(leadBands(twelve), twelve)).length).toBe(3);
});
it('leaves a channel black that no band has', () => {
  const only = [{ band: 'sdss.r', colour: [1, 0, 0] as const }], { lut } = compileBandLut(custom(leadBands(only), only));
  expect(total(lut, 0)).toBeGreaterThan(0); expect(total(lut, 1)).toBe(0); expect(total(lut, 2)).toBe(0);
});
it('takes the surveys\' own recipes and gradients of any bands', () => {
  for (const p of Object.values(PALETTES)) expect(paletteProblems(p.bands), p.name).toEqual([]);
  for (const id of ['phangs_jwst', 'roman_wfi', 'sdss_opt', 'euclid_ero', 'jwst_nircam'] as const) {
    const p = paletteOfSurvey(id)!, own = (SURVEY_PRESETS[id] as { channelMix?: { bandId: string; weight: number }[][]; bandIds: readonly string[] });
    expect(paletteProblems(p.bands), id).toEqual([]);
    const rows = own.channelMix ?? own.bandIds.map(bandId => [{ bandId, weight: 1 }]), mix = mixOf(p.bands);
    rows.forEach((r, c) => { const sum = r.reduce((s, t) => s + t.weight, 0); for (const t of r) expect(mix[c]!.find(x => x.bandId === t.bandId)!.weight, `${id} ${t.bandId}`).toBeCloseTo(t.weight / sum, 6); });
  }
  for (const g of Object.keys(GRADIENTS) as GradientId[]) {
    const p = gradientPalette(['sdss.z', 'sdss.u', 'sdss.r', 'sdss.g', 'sdss.i'], g);
    expect(p.bands.map(b => b.band)).toEqual(['sdss.u', 'sdss.g', 'sdss.r', 'sdss.i', 'sdss.z']);
    expect(paletteProblems(p.bands)).toEqual([]);
  }
});
it('says what is wrong with a palette and does not take it', () => {
  expect(paletteProblems([])).toHaveLength(1);
  expect(paletteProblems([{ band: 'nope', colour: [1, 0, 0] }])[0]).toMatch(/Unknown/);
  expect(paletteProblems([{ band: 'sdss.r', colour: [0, 0, 0] }])[0]).toMatch(/black/);
  expect(paletteProblems([{ band: 'sdss.r', colour: [2, 0, 0] }])[0]).toMatch(/0 to 1/);
  const s = cameraSettings(scenarioState(640, 480, 'spiral')), before = JSON.stringify(s.obs);
  expect(s.applyBandPalette([{ band: 'nope', colour: [1, 0, 0] }])).toHaveLength(1);
  expect(JSON.stringify(s.obs)).toBe(before);
  expect(s.applyBandPalette(PALETTES.cliffs.bands)).toEqual([]);
  expect(s.obs.bandPalette).toHaveLength(6); expect(s.obs.surveyPreset).toBe('custom_bands');
  s.applySurveyPreset('sdss_opt');
  expect(s.obs.bandPalette).toBeUndefined();
});
it('shows sunlike starlight white, and leaves the balance of a survey alone', () => {
  const six = PALETTES.cliffs.bands.map(b => ({ ...b })), w = whiteOf(six);
  // Webb's red channel has the faint end of starlight: it needs several times the blue one's weight.
  expect(w[0] / w[2]).toBeGreaterThan(3); expect(w[0] / w[2]).toBeLessThan(12);
  expect(displayStretch(custom(leadBands(six), six)).displayWeightsRgb).toEqual(w);
  // In the ideal camera's own bands it is that camera's balance.
  const own = whiteOf([{ band: 'hst.acs.f625w', colour: [1, 0, 0] }, { band: 'hst.acs.f555w', colour: [0, 1, 0] }, { band: 'hst.acs.f475w', colour: [0, 0, 1] }]);
  expect(own[0] / own[1]).toBeCloseTo(.828 / 1.009, 1); expect(own[2] / own[1]).toBeCloseTo(1.291 / 1.009, 1);
  expect(whiteOf([{ band: 'sdss.r', colour: [1, 0, 0] }]).slice(1)).toEqual([1, 1]);
  expect(displayStretch(custom(['sdss.i', 'sdss.r', 'sdss.g'])).displayWeightsRgb).toEqual([.88, 1, 1.18]);
});
