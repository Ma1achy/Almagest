import { assert, expect, it } from 'vitest';
import { YEAR_STEPS } from '../../../../../src/universe/time/clock';
import { TWELVE_BANDS, takes, resolveLightAddress, inspectPointerSpectrum } from '../../../../../src/makers/shared/light';

it('uses the same galaxy epoch in absorption and the pointer spectrum', () => {
  const options = { seed: 42 };
  const address = 'galaxy:10/14/-56/9/0';
  const band = TWELVE_BANDS[5]!;
  const moment = -1000000000n * YEAR_STEPS;
  const record = resolveLightAddress(address, moment, options);
  assert.isTrue(record.ok);
  const then = takes(address, moment, band, options);
  assert.isTrue(then.ok);
  expect(then).toEqual(takes(record.value, moment, band));
  expect(then).not.toEqual(takes(address, 0n, band, options));
  const pointer = inspectPointerSpectrum(address, moment, [band], options);
  assert.isTrue(pointer.ok);
  expect(pointer.value.bands[0]!.takes.letThrough).toBe(then.value.letThrough);
});

it('does not reuse a galaxy spectrum after its physical scale changes', () => {
  const original = resolveLightAddress('sample:galaxy:spiral', 0n);
  assert.isTrue(original.ok);
  const galaxy = original.value;
  assert('kind' in galaxy && galaxy.kind === 'the-web');
  const band = TWELVE_BANDS[5]!;
  const read = (kpcPerUnit: number) => {
    const record = { ...galaxy, galaxyParams: { ...galaxy.galaxyParams!, kpcPerUnit } };
    const result = inspectPointerSpectrum(record, 0n, [band]);
    assert.isTrue(result.ok);
    return result.value.sumAcrossBandsWatts;
  };
  const compact = read(1);
  expect(read(5)).not.toEqual(compact);
  expect(read(1)).toEqual(compact);
});
