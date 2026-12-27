import { expect, it } from 'vitest';
import { onLine, type Bands } from '../../../../src/core/light/bands';
import { channelBands, channelWidths } from '../../../../src/makers/galaxy/spectrum/spectra';
import { scenarioState } from '../../engine/config/scenario-state';

const HA = .65628, SOLAR = 5e-5 / HA;   // a filter of .05 nm

it('tells a filter on a line from a broad one at the same wavelength', () => {
  const at = (width: number | null, um = HA, z = 0): Bands => ({ channels: [[[um, 1]], [[.55, 1]], [[.45, 1]]], z, widths: [width, null, null] });
  expect(onLine(at(SOLAR), 0, HA, 2 * SOLAR)).toBe(true);
  expect(onLine(at(.1), 0, HA, 2 * SOLAR)).toBe(false);
  expect(onLine(at(null), 0, HA, 2 * SOLAR)).toBe(false);
  expect(onLine({ channels: at(null).channels, z: 0 }, 0, HA, 2 * SOLAR)).toBe(false);
  // Beside the line, and on it again when the source moves away.
  expect(onLine(at(SOLAR, HA * 1.001), 0, HA, 2 * SOLAR)).toBe(false);
  expect(onLine(at(SOLAR, HA * 1.001, .001), 0, HA, 2 * SOLAR)).toBe(true);
});

it('hands the bodies the widths of a custom observation only', () => {
  const { obs } = scenarioState(640, 480, 'milky_way'), set = { ...obs, bandWavelengthsUm: [HA, .55, .45] as [number, number, number], bandWidths: [SOLAR, null, null] as [number, null, null] };
  expect(channelWidths(obs)).toBeUndefined();
  expect(channelWidths({ ...set, surveyPreset: 'custom_lambda', filmDevice: undefined })).toEqual([SOLAR, null, null]);
  expect(channelBands({ ...set, surveyPreset: 'custom_lambda', filmDevice: undefined, presentMode: 2 })[0]).toEqual([[HA, 1]]);
  expect(channelWidths({ ...set, surveyPreset: 'custom_lambda', filmDevice: 'portra', presentMode: 1 })).toBeUndefined();
});
