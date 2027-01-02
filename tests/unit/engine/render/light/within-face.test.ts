import { expect, it } from 'vitest';
import { failed, succeeded } from '../../../../../src/core/result';
import { materialRow, NONE as noRow } from '../../../../../src/core/physics/matter/types';
import { substance } from '../../../../../src/core/physics/matter/substances';
import type { Plug } from '../../../../../src/session/plug/contract';
import { facesFor } from '../../../../../src/session/plug/faces';
import { plugs } from '../../../../../src/session/plug/cards';
import { NONE } from '../../../../../src/universe/common';
import { withinViews } from '../../../../../src/engine/render/light/within/hit';
import { surfaceProfile } from '../../../../../src/engine/render/light/within/surface';
import { inspectWithin } from '../../../../../src/engine/render/light/within/verb';
import card from '../../../../../src/engine/render/light/within/plug';

const address = '10/273/448/247/0>11/0/0/0/39>A1';
const moment = 0n;
const seed = 287;
const universe = { seed, how: NONE };
const missing = () => failed({ kind: 'part-not-in-yet', what: 'band power' });
const fixture: Plug = {
  id: 'fixture', ticket: '287', name: 'Test', gives: {
    picture: { open: async () => ({ of: async () => succeeded({
      surface: () => succeeded({ normal: [1, 0, 0], roughness: 0.5, coveredM: 1, stuffId: 'mixed',
        recipe: materialRow({ sub: [substance('dead leaf'), substance('leaf tissue'), noRow, noRow],
          share: [0.4, 0.6, 0, 0], thickM: 0.0002, film: substance('hydrocarbon wax'), filmUm: 20 }) }),
    }) }) },
    light: { open: async () => ({ of: async () => succeeded({
      daylight: missing, gives: missing, takes: missing, sources: missing, at: missing,
      incident: () => succeeded({ sun: [1, 0, 0], shadow: 0.5, angularRadiusRad: 0, directNmgy: [2, 2, 2], skyNmgy: [1, 1, 1],
        others: [{ sun: [-1, 0, 0], shadow: 0, angularRadiusRad: 0, directNmgy: [4, 4, 4] }] }),
    }) }) },
  },
};
const take = facesFor([card, fixture, ...plugs.filter(p => p.id === 'stuffs')], universe)(card);

it('reads distinct lamps, areas and coating layers through the plug', async () => {
  const face = await take('within');
  if (!face.ok) throw Error(JSON.stringify(face.error));
  const sample = await face.value.of({ address, moment });
  if (!sample.ok) throw Error(JSON.stringify(sample.error));
  const point = sample.value.at({ direction: [1, 0, 0], cellM: 1 });
  if (!point.ok) throw Error(JSON.stringify(point.error));
  expect(point.value.film!.thicknessM).toBeCloseTo(0.00002, 12);
  expect(point.value.parts.map(p => p.share)).toEqual([0.4, 0.6]);
  const { frontWm2, rearWm2 } = point.value.incident;
  expect(rearWm2).toEqual(frontWm2.map(x => 2 * x));
  const geometry = { thicknessM: point.value.thicknessM!, packets: 2048, cosine: 1 };
  const measured = surfaceProfile(point.value, geometry);
  expect(measured.ok).toBe(true);
  expect(surfaceProfile(point.value, geometry)).toEqual(measured);
  const bare = { ...point.value, film: undefined };
  const rear = surfaceProfile(point.value, { ...geometry, side: 'rear' });
  expect(rear.ok).toBe(true);
  expect(rear).not.toEqual(measured);
  expect(surfaceProfile(bare, geometry)).not.toEqual(measured);
  expect(surfaceProfile(bare, geometry)).toEqual(surfaceProfile(bare, { ...geometry, side: 'rear' }));
  expect(surfaceProfile(point.value, { ...geometry, thicknessM: 0.00001 }).ok).toBe(false);
  const field = (await card.fields.open())[0]!;
  const read = await field.from({ address, moment }, take);
  if (!read.ok) throw Error(JSON.stringify(read.error));
  expect(read.value({ body: () => ({ radius: 1 }), point: { dir: [1, 0, 0], groundLevel: 1 } })).toBeGreaterThan(0);
});

it('offers the same modes to the tool and shader and passes on missing faces', async () => {
  const ask = { take, seed, moment, address, args: ['why', '1', '0', '0', '1'] };
  expect(await inspectWithin(ask)).toMatchObject({ ok: true, value: { material: 'mixed', thicknessM: 0.0002 } });
  expect(await inspectWithin({ ...ask, args: ['views'] })).toMatchObject({ ok: true, value: { views: withinViews } });
  expect(card.views.map(v => v.id)).toEqual(withinViews.slice(1));
  expect(await inspectWithin({ ...ask, args: ['slab', '0.002', '32', 'marble'] })).toMatchObject({ ok: true, value: { packets: 32 } });
  expect(await inspectWithin({ ...ask, args: ['slab', '0.002', '32', 'unknown'] })).toMatchObject({ ok: false, error: { kind: 'part-not-in-yet' } });
  expect(await inspectWithin({ ...ask, args: ['why'] })).toMatchObject({ ok: false, error: { kind: 'usage' } });
  expect(await inspectWithin({ ...ask, take: facesFor([card], universe)(card) })).toMatchObject({ ok: false, error: { kind: 'not-in-yet', face: 'picture' } });
});

it('describes a missing face through the light plug doctor', async () => {
  const doctor = await card.doctor({ address, moment, seed, how: NONE }, facesFor([card], universe)(card));
  expect(doctor).toMatchObject({ state: 'late', says: expect.stringContaining('picture') });
});
