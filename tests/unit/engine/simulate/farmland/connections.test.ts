import { expect, it } from 'vitest';
import { failed, succeeded } from '../../../../../src/core/result';
import { accessTo, irrigationAt } from '../../../../../src/engine/simulate/farmland/connections';
import type { FarmRegion, FieldBoundary } from '../../../../../src/makers/built/farmland/gives';
import { localToSphereDir } from '../../../../../src/makers/built/settlements/world';
import type { WayBetween } from '../../../../../src/makers/built/ways/gives';
import { placeKey } from '../../../../../src/universe/address/place-key';
import type { Take } from '../../../../../src/universe/address/faces';

const place = { galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17] as const, body: 'A1' };
const asked = { address: placeKey(place), moment: 0n };
const region: FarmRegion = { address: placeKey({ ...place, thing: 'region/0' }), centre: [0, 0, 1], spanM: 400, cellM: 40, cells: [] };
const plot: FieldBoundary = {
  address: placeKey({ ...place, thing: 'region/0/farmland/0/0' }), settlement: placeKey({ ...place, thing: 'region/0/settlement/0' }),
  settlementCentreM: [-60, 7], ringM: [[-20, -20], [20, -20], [20, 20], [-20, 20]], centreM: [0, 0], planAreaM2: 1600,
  pattern: 'survey plots', use: 'grain', soilFertility: 0.9, grade: 0, distanceToFreshWaterM: 80,
};

it('asks the existing route finder for a way to the field edge using the chosen mover', async () => {
  const radiusM = 6_371_000;
  const take = (async () => succeeded({ of: async () => succeeded({ between: async (query: WayBetween) => {
    expect(query).toEqual({ from: localToSphereDir(region.centre, -60, 7, radiusM),
      to: localToSphereDir(region.centre, -20, 7, radiusM), mover: 'walker', layer: 'ground' });
    return succeeded({ totalDistanceM: 42 });
  } }) })) as unknown as Take;
  expect(await accessTo(take, asked, region, plot, radiusM, 'walker')).toMatchObject({
    ok: true, value: { entryM: [-20, 7], route: { totalDistanceM: 42 } },
  });
});

it('reports only the solved flows delivered to the addressed field and retains missing readings', async () => {
  const nets = [{ id: 'water', unit: 'L/s', nodes: [
    { id: 'plot', role: 'user', childScopeAddress: plot.address },
    { id: 'town', role: 'user', childScopeAddress: plot.settlement },
  ] }];
  const fault = failed({ kind: 'part-not-in-yet', what: 'the dated canal flow' });
  const take = (async () => succeeded({ of: async () => succeeded({
    nets: () => succeeded(nets), flow: () => succeeded({
      nodeFlows: { plot: { delivered: 6, shortfall: 2 }, town: { delivered: 30, shortfall: 0 } },
      linkFlows: { canal: { toNodeId: 'plot', fromNodeId: 'well', flowOut: 6 } },
    }),
  }) })) as unknown as Take;
  expect(await irrigationAt(take, asked, plot.address)).toMatchObject({ ok: true, value: [
    { net: 'water', inlet: 'plot', deliveredLps: 6, shortfallLps: 2, links: [{ toNodeId: 'plot', flowOut: 6 }] },
  ] });
  const unavailable = (async () => succeeded({ of: async () => succeeded({ nets: () => succeeded(nets), flow: () => fault }) })) as unknown as Take;
  expect(await irrigationAt(unavailable, asked, plot.address)).toEqual(fault);
  expect(await irrigationAt(take, asked, plot.address + '/missing')).toMatchObject({ ok: false, error: { kind: 'part-not-in-yet' } });
});
