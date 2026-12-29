import { assert, expect, it } from 'vitest';
import { parse, asText, wordsOf } from '../../../../../src/ui/verbs.mjs';
import { facesFor } from '../../../../../src/session/plug/faces';
import { verbNamed } from '../../../../../src/session/plug/register';
import { NONE } from '../../../../../src/universe/common';
import { bandMean } from '../../../../../src/core/physics/light/gas/recombination';
import { buildGivesReading } from '../../../../../src/makers/shared/light/reading';
import { bandWidthHz, TWELVE_BANDS } from '../../../../../src/core/physics/light/spectrum/bands';

const universe = { seed: 42, how: NONE };
const { plug, card } = verbNamed('spectrum')!;
const take = facesFor([plug], universe)(plug);
async function query(line: string) {
  const request = parse(wordsOf('spectrum ' + line));
  const answer = await card.answer({ ...request, ...universe, moment: 0n, address: null, take });
  assert.isTrue(answer.ok, asText(answer));
  return JSON.parse(asText(answer.value));
}

it('offers the wavelength legend, an RGB composite and instrument curves through the command parser', async () => {
  expect((await query('filters')).filters).toContainEqual(expect.objectContaining({ id: 'galex.fuv', response: 'photon' }));
  const trio = 'mid-ir,visible,soft-xray';
  const range = await query('legend --band ' + trio);
  expect(range.bands[1]).toEqual(TWELVE_BANDS.find(band => band.id === 'visible'));
  const rgb = await query('composite sky --band ' + trio);
  expect(rgb.rgbWatts).toEqual(rgb.bands.map((band: { totalWatts: number }) => band.totalWatts));
  expect(await query('why sky --band microwave')).toMatchObject({ bands: [{ parts: [{ mechanism: expect.any(String) }] }] });
});

it('mixes the measured filter means with the camera palette and preserves the contributors', async () => {
  const answer = await query('composite sky --filter galex.fuv,sdss.u --palette 00ffff,ff0000');
  const [a, b] = answer.filters;
  expect(answer.rgbWattsPerHz).toEqual([b.meanWattsPerHz, a.meanWattsPerHz, a.meanWattsPerHz]);
  expect(answer.channels[0]).toEqual([{ bandId: 'sdss.u', weight: 1 }]);
  expect(answer.filters[0].darkBecause).toMatch(/^Dark, because/);
  const { measureFilter } = await import('../../../../../src/makers/shared/light/inspect/filters');
  const measured = measureFilter('galex.fuv', band => {
    const watts = 2 * bandWidthHz(band);
    return buildGivesReading({ address: '', family: 'first-light', areaM2: 1, moment: 0n, band,
      parts: [{ family: 'first-light', name: 'Flat', direction: 'isotropic', basis: 'theory', source: 'Test', mechanism: 'Constant', watts }] });
  });
  assert.isTrue(measured.ok);
  expect(measured.value.meanWattsPerHz).toBeCloseTo(bandMean('galex.fuv', () => 2), 12);
  expect(measured.value.parts[0]!.meanWattsPerHz).toBe(measured.value.meanWattsPerHz);
});

it('rejects unknown filters, malformed colours and ambiguous spectral choices', async () => {
  const invalid: Record<string, string>[] = [{ filter: 'constructor' }, { filter: 'sdss.u', palette: 'abc' }, { band: 'visible' }];
  for (const flags of invalid) {
    const result = await card.answer({ ...universe, args: ['composite', 'sky'], flags, address: null, moment: 0n, take });
    expect(result).toMatchObject({ ok: false, error: { kind: 'usage' } });
  }
});
