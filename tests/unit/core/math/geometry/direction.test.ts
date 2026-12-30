import { expect, it } from 'vitest';
import { dirAsked } from '../../../../../src/core/math/geometry/direction';

it('converts latitude and longitude degrees into a unit sphere direction', () => {
  const prime = dirAsked(['0', '0']);
  expect(prime.ok && prime.value).toEqual([1, 0, 0]);
  const east = dirAsked(['0', '90']);
  expect(east.ok).toBe(true);
  if (east.ok) {
    expect(east.value[0]).toBeCloseTo(0, 12);
    expect(east.value[1]).toBeCloseTo(1, 12);
    expect(east.value[2]).toBeCloseTo(0, 12);
  }
  const north = dirAsked(['90', '45']);
  expect(north.ok).toBe(true);
  if (north.ok) {
    expect(north.value[0]).toBeCloseTo(0, 12);
    expect(north.value[1]).toBeCloseTo(0, 12);
    expect(north.value[2]).toBeCloseTo(1, 12);
  }
});

it('rejects out-of-range latitude, non-finite longitude or wrong argument counts', () => {
  expect(dirAsked(['91', '0'])).toMatchObject({ ok: false, error: { kind: 'usage' } });
  expect(dirAsked(['0', 'NaN'])).toMatchObject({ ok: false, error: { kind: 'usage' } });
  expect(dirAsked(['0'])).toMatchObject({ ok: false, error: { kind: 'usage' } });
});
