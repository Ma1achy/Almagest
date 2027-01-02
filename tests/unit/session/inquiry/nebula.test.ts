import { expect, it, vi } from 'vitest';
import { ledger } from '../../../../src/core/memory/ledger';
import { failed, succeeded } from '../../../../src/core/result';
import { nebulaAt } from '../../../../src/session/inquiry/nebula';
import { flightTarget } from '../../../../src/session/flight/address';
import { interstellarJobs } from '../../../../src/engine/render/volume/scene/jobs';
import { childrenOf } from '../../../../src/makers/cosmos/galaxy/physics/nebular/children';
import { families } from '../../../../src/makers/cosmos/galaxy/physics/nebular/families';
import { catalogueGalaxyLaws } from '../../../../src/makers/cosmos/galaxy/laws/catalogue';
import { NONE } from '../../../../src/universe/common';
import { YEAR_STEPS } from '../../../../src/universe/time/clock';

const galaxy = '10/273/448/247/0', address = galaxy + '>0/3/0/0/744266696>dark-cloud', universe = { seed: 1, how: NONE };

it('asks for one nebula location and passes on both an absent address and a failed hand', async () => {
  const cloud = { atPc: [1, 2, 3], radiusPc: 4 };
  const request = vi.fn(async () => ({ result: succeeded(cloud) }));
  expect(await nebulaAt(universe, { address, galaxy, moment: 0n }, { request } as never)).toEqual(succeeded(cloud));
  expect(request).toHaveBeenCalledExactlyOnceWith(interstellarJobs, 'nebula-location', {
    seed: 1, how: NONE, address: galaxy, nebulaAddress: address, ticks: '0', revision: 0,
  }, 'standing');

  const absent = failed({ kind: 'nothing-there', address, what: 'nebula at this date' });
  expect(await nebulaAt(universe, { address, galaxy, moment: 0n }, { request: async () => ({ result: absent }) } as never)).toEqual(absent);
  expect(await nebulaAt(universe, { address, galaxy, moment: 0n }, { request: async () => { throw Error('gone'); } } as never)).toMatchObject({ ok: false, error: { kind: 'not-loaded' } });
});

it('opens twenty nebulae by address with the exact census position and radius at two seeds and dates', async () => {
  const request = vi.fn(async (_source: unknown, job: string, ask: Parameters<typeof interstellarJobs.jobs['nebula-location']['run']>[0]) => {
    expect(job).toBe('nebula-location');
    return interstellarJobs.jobs['nebula-location'].run(ask);
  });
  const forms = ['hii-region', 'wind-bubble', 'supernova-remnant', 'dark-cloud', 'planetary-nebula'] as const;
  for (const [seed, galaxyAddress, moment] of [[1, galaxy, 0n], [12, '10/252/234/254/0', 1000n * YEAR_STEPS]] as const) {
    const universe = { seed, how: NONE }, laws = await catalogueGalaxyLaws(universe).of({ address: galaxyAddress, moment });
    if (!laws.ok) throw Error(JSON.stringify(laws.error));
    const census = childrenOf(galaxyAddress, families(laws.value, moment));
    if (!census.ok) throw Error(JSON.stringify(census.error));
    for (const form of forms) {
      const matching = census.value.filter(nebula => nebula.form === form);
      const examples = form === 'wind-bubble'
        ? [matching.find(nebula => nebula.progenitorMassMsun !== undefined), matching.find(nebula => nebula.massMsun !== undefined)]
        : matching.slice(0, 2);
      expect(examples).toHaveLength(2);
      for (const example of examples) {
        expect(example).toBeDefined();
        const { address, atPc, radiusPc } = example!;
        const before = ledger.byOwner()['galaxy censuses'];
        expect(await nebulaAt(universe, { address, galaxy: galaxyAddress, moment }, { request } as never), address).toEqual(succeeded({ atPc, radiusPc }));
        expect(ledger.byOwner()['galaxy censuses']).toBe(before);
      }
    }
  }
  expect(request).toHaveBeenCalledTimes(20);
});

it('flies to a nebula without opening a face on the thread of the page', async () => {
  const take = vi.fn(), nebulaOf = vi.fn(async () => succeeded({ atPc: [1, 2, 3] as [number, number, number], radiusPc: 4 }));
  const found = await flightTarget(take, universe, { address, moment: 0n }, undefined, nebulaOf);
  expect(found).toMatchObject({ ok: true, value: { kind: 'space', address, galaxy, atPc: [1, 2, 3] } });
  expect(nebulaOf).toHaveBeenCalledWith({ address, galaxy, moment: 0n });
  expect(take).not.toHaveBeenCalled();
});
