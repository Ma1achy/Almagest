import { expect, it, vi } from 'vitest';
import { succeeded } from '../../../../src/core/result';
import { nebulaAt } from '../../../../src/session/inquiry/nebula';
import { flightTarget } from '../../../../src/session/flight/address';
import { interstellarJobs } from '../../../../src/engine/render/volume/scene/jobs';

const galaxy = '10/273/448/247/0', address = galaxy + '>0/3/0/0/744266696>dark-cloud', universe = { seed: 1, how: {} } as never;
const cloud = { address, atPc: [1, 2, 3], radiusPc: 4 };

it('takes a nebula from the work that the picture of its galaxy asks for, and names one that is not there', async () => {
  const request = vi.fn(async () => ({ result: succeeded([{ ...cloud, address: 'another' }, cloud]) }));
  expect(await nebulaAt(universe, { address, galaxy, moment: 0n }, { request } as never)).toEqual(succeeded(cloud));
  expect(request).toHaveBeenCalledWith(interstellarJobs, 'regions', { seed: 1, how: {}, address: galaxy, ticks: '0', revision: 0, leastShare: 0 }, 'standing');
  expect(await nebulaAt(universe, { address: galaxy + '>0/3/0/0/1>dark-cloud', galaxy, moment: 0n }, { request } as never)).toMatchObject({ ok: false, error: { kind: 'nothing-there' } });
  expect(await nebulaAt(universe, { address, galaxy, moment: 0n }, { request: async () => { throw Error('gone'); } } as never)).toMatchObject({ ok: false, error: { kind: 'not-loaded' } });
});

it('flies to a nebula without opening a face on the thread of the page', async () => {
  const take = vi.fn(), nebulaOf = vi.fn(async () => succeeded({ atPc: [1, 2, 3] as [number, number, number], radiusPc: 4 }));
  const found = await flightTarget(take, universe, { address, moment: 0n }, undefined, nebulaOf);
  expect(found).toMatchObject({ ok: true, value: { kind: 'space', address, galaxy, atPc: [1, 2, 3] } });
  expect(nebulaOf).toHaveBeenCalledWith({ address, galaxy, moment: 0n });
  expect(take).not.toHaveBeenCalled();
});
