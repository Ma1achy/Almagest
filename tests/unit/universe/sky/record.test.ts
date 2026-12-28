import { valueOf } from '../../names/value';
import { expect, it } from 'vitest';
import { HOME } from '../../../../src/universe/address/home';
import { openCatalogue, placeOf } from '../../../../src/universe/catalogue';
import { TODAY } from '../../../../src/universe/time/now';

it('distinguishes an absent halo from light that cannot have arrived', async () => {
  const sky = openCatalogue(), absent = { ...HOME, path: [-1] };
  const origin = placeOf([TODAY.eta * 2, 0, 0]);
  await expect(sky.record(absent, TODAY.eta)).resolves.toMatchObject({ ok: false, error: { kind: 'halo', address: absent } });
  await expect(sky.record(HOME, TODAY.eta, false, origin)).resolves.toMatchObject({ ok: false, error: { kind: 'light-cone', address: HOME, origin } });
  await expect(sky.record({ ...HOME, path: [...HOME.path, -1] }, TODAY.eta)).resolves.toMatchObject({ ok: false, error: { kind: 'member', slot: -1 } });
  await expect(sky.record(HOME, TODAY.eta)).resolves.toEqual({ ok: true, value: valueOf(sky.recordNow(HOME, TODAY.eta)) });
});

it('reports the same refusal before populating a cache or packing a tile', async () => {
  const sky = openCatalogue(), outside = { ...HOME, cell: [2 ** 31, 0, 0] as [number, number, number] };
  const record = sky.recordNow(outside, TODAY.eta);
  expect(record).toMatchObject({ ok: false, error: { kind: 'cell', index: 2 ** 31, address: outside } });
  expect(await sky.record(outside, TODAY.eta)).toEqual(record);
  expect(await sky.tile(outside)).toMatchObject({ ok: false, error: { kind: 'cell' } });
  expect(sky.tiles.size).toBe(0);
});
