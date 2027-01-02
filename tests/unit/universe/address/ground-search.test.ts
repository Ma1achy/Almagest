import { expect, it, vi } from 'vitest';
import { failed, succeeded } from '../../../../src/core/result';
import { firstGroundMatch } from '../../../../src/universe/address/ground-search';

const candidate: Parameters<typeof firstGroundMatch>[0] = {
  address: '10/273/448/247/0>8/12/3/0/17>A1', atPc: [1, 2, 3], body: { radius: 6.2e6 },
};

it('reads each root in order and returns only the first match at its ground address', async () => {
  const sample = { radiusM: 4, cover: 0.5, why: 'Sampled cover' };
  const inspect = vi.fn().mockResolvedValueOnce(succeeded(undefined)).mockResolvedValue(succeeded(sample));
  expect(await firstGroundMatch(candidate, inspect)).toEqual(succeeded([{
    ...sample, address: candidate.address + '>ground 1/0/0/0', atPc: [1, 2, 3], size: 'ground',
  }]));
  expect(inspect.mock.calls.map(([spot]) => spot.direction)).toEqual([[1, 0, 0], [-1, 0, 0]]);
});

it('passes on a failed sample and refuses an unreadable address before sampling', async () => {
  const fault = failed({ kind: 'nothing-there', address: candidate.address, what: 'ground' } as const);
  const inspect = vi.fn(() => fault);
  expect(await firstGroundMatch(candidate, inspect)).toEqual(fault);
  expect(inspect).toHaveBeenCalledTimes(1);
  expect(await firstGroundMatch({ ...candidate, address: '' }, inspect)).toEqual(failed({ kind: 'nothing-there', address: '', what: 'world address' }));
  expect(inspect).toHaveBeenCalledTimes(1);
});
