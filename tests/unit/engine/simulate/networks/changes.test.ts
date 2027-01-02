import { expect, it, vi } from 'vitest';
import { failed, succeeded } from '../../../../../src/core/result';
import { CLOSED_LINK } from '../../../../../src/engine/simulate/networks/changes';
import networkPlug from '../../../../../src/makers/built/networks/plug';
import { buildCivilisationFromRecord, deriveWorldPeople, momentAtElapsedYears } from '../../../../../src/makers/built/settlements';
import type { FaceName, PlaceAsked, Take } from '../../../../../src/universe/address/faces';
import { placeKey } from '../../../../../src/universe/address/place-key';
import { NONE } from '../../../../../src/universe/common';
import { sampleCauses } from '../settlements/causes';
import { LAND } from '../settlements/land';

it('makes a saved closure take effect at its date and leaves past network readings open', async () => {
  const address = placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17], body: 'A1' });
  const how = { ...NONE, peoples: 1 };
  const record = deriveWorldPeople(sampleCauses(101, { bodyAddress: address }), { peoplesRarity: 1 },
    { forcePresent: true, originMoment: 0n })!;
  const at = momentAtElapsedYears(0n, 2400);
  const people = { of: async ({ moment }: PlaceAsked) => succeeded({
    people: record, sites: () => succeeded([]),
    world: async () => succeeded(buildCivilisationFromRecord(record, moment, undefined, { ...LAND, regionCount: 1, gridSize: 64 })),
  }) };
  const records: { field: string; op: 'set'; value: string; since: string }[] = [];
  let networks: Awaited<ReturnType<typeof networkPlug.gives.networks.open>>;
  const take = (async (face: FaceName) => {
    if (face === 'peoples') return succeeded(people);
    if (face === 'networks') return succeeded(networks);
    if (face === 'changes') return succeeded({ of: async () => succeeded({ records }) });
    return failed({ kind: 'not-in-yet', face, asker: 'fixture' });
  }) as Take;
  const universe = { seed: 101, how };
  networks = await networkPlug.gives.networks.open(take, universe);
  const first = await networks.of({ address, moment: at - 1n });
  if (!first.ok) throw new Error(first.error.kind);
  const nets = first.value.nets('ways');
  if (!nets.ok) throw new Error(nets.error.kind);
  const region = nets.value.find(net => net.scale === 'region')!;
  const link = region.links.find(link => link.bearsNow > 0)!;
  expect(link).toBeDefined();
  const change = vi.fn((_at: string, field: string, value: string) => {
    records.push({ op: 'set', field, value, since: String(at) });
    return succeeded(undefined);
  });
  const close = await networkPlug.verbs[0]!.answer({ ...universe, take, flags: {}, moment: at, address,
    args: ['close', link.id], visit: { change } as never });
  expect(close).toMatchObject({ ok: true, value: { link: link.id, since: String(at) } });
  expect(change).toHaveBeenCalledExactlyOnceWith(address, CLOSED_LINK, link.id);

  const atDate = await networks.of({ address, moment: at });
  const earlier = await networks.of({ address, moment: at - 1n });
  if (!atDate.ok || !earlier.ok) throw new Error('Expected both network readings');
  expect(atDate.value.flow(region.id)).toMatchObject({ ok: true, value: { linkFlows: { [link.id]: { bearsNow: 0, state: 'failed' } } } });
  expect(earlier.value.flow(region.id)).toMatchObject({ ok: true, value: { linkFlows: { [link.id]: { bearsNow: link.bearsNow } } } });
});
