import { expect, it } from 'vitest';
import { failed, succeeded } from '../../../../../src/core/result';
import type { GroundMeasurements } from '../../../../../src/kinds/land/planet/land/ground/face';
import type { Ground } from '../../../../../src/kinds/land/planet/land/ground/gives';
import { template } from '../../../../../src/kinds/shared/template/world';
import type { Face } from '../../../../../src/universe/address/faces';
import { standIns } from '../../../names/stand-in';
import { placeKey, placeParts } from '../../../../../src/universe/address/place-key';
import { changesFace } from '../../../../../src/names/change/face';
import { UniverseChanges } from '../../../../../src/names/change/updates';
import { openThings } from '../../../../../src/session/things/face';
import type { ThingGround } from '../../../../../src/engine/run/things/gives';
import { inCell } from '../../../../../src/engine/run/things/place';
import type { AnyKind } from '../../../../../src/engine/run/things/kind';
import { NONE } from '../../../../../src/universe/common';
import plug from '../../../../../src/session/things/plug';

const radiusM = 100, moment = 1n;
const place = { galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17] as [number, number, number, number, number], body: 'A1' };
const address = placeKey(place);
const placementReads: boolean[] = [];
const kind: AnyKind = {
  ...template,
  id: 'test-trunk', wanted: () => ({}), reachM: () => 2, heightM: () => 3,
  levels: [{ error: () => ({ lengthM: 2, light: 0 }), bytes: () => 0, corners: 3 }, { error: () => ({ lengthM: 0, light: 0 }), bytes: () => 0, corners: 3 }],
  place: { layers: [{ cellM: 20, reachM: 30 }], *items(ctx, cell) {
    placementReads.push(!!ctx.forContact);
    const direction = inCell(cell, 0.5, 0.5);
    yield { n: 0, data: { seed: ctx.seed }, place: { frame: cell.frame,
      offset: [direction[0] * radiusM, direction[1] * radiusM, direction[2] * radiusM], turn: [0, 0, 0, 1] } };
  } },
  solid: { estimateMs: 1, faces: () => ({ p: new Float32Array(), f: new Uint32Array(), cones: Float32Array.of(0, 0, 0, 0, 0, 3, 0.5, 0.5) }) },
};

it('uses the seeded placement maker for the same thing and shape at different picture scales', async () => {
  const ground: Ground & ThingGround & Pick<GroundMeasurements, 'reliefAt'> = {
    radiusM, reliefAt: () => succeeded(0),
    at: () => failed({ kind: 'part-not-in-yet', what: 'material at the placement site' }),
    thingGround: { ground: { body: 'A1', frame: 'ground', gravity: 10, seed: 9, radiusM }, scene: { time: moment, spheres: [] }, metresPerUnit: 1 },
  };
  const groundFace: Face<Ground> = { of: async () => succeeded(ground) };
  const store = new UniverseChanges();
  const changes = changesFace(store);
  const take = standIns({ ground: groundFace, changes });
  const face = await openThings(take, [kind]);
  const things = await face.of({ address, moment });
  if (!things.ok) expect.fail(JSON.stringify(things.error));
  const direction = [...inCell({ frame: 'ground', level: 3, at: [0, 4, 4] }, 0.5, 0.5)] as [number, number, number];
  const close = things.value.near({ direction, cellM: 1 }, 4, 2), wide = things.value.near({ direction, cellM: 3 }, 4, 2);
  if (!close.ok || !wide.ok) expect.fail('The planted maker should answer at both scales');
  expect(close.value).toHaveLength(1);
  expect(close.value[0]).toMatchObject({ kind: kind.id, heightM: 3, level: 1, item: wide.value[0]!.item });
  expect(wide.value[0]).toMatchObject({ address: close.value[0]!.address, level: 0 });
  expect(placeParts(close.value[0]!.address)).toMatchObject({ ok: true, value: { body: 'A1', ground: { face: 0, level: 3, i: 4, j: 4 } } });
  expect(things.value.solids([direction[0] * radiusM, direction[1] * radiusM, direction[2] * radiusM], 4))
    .toMatchObject({ ok: true, value: [{ what: kind.id, name: close.value[0]!.address }] });
  const fresh = await face.of({ address, moment });
  if (!fresh.ok) expect.fail(JSON.stringify(fresh.error));
  placementReads.length = 0;
  expect(fresh.value.solids([direction[0] * radiusM, direction[1] * radiusM, direction[2] * radiusM], 4))
    .toMatchObject({ ok: true, value: [{ what: kind.id, name: close.value[0]!.address }] });
  expect(new Set(placementReads)).toEqual(new Set([true]));
  placementReads.length = 0;
  expect(fresh.value.near({ direction, cellM: 1 }, 4, 2)).toEqual(close);
  expect(new Set(placementReads)).toEqual(new Set([false]));
  const toolTake = standIns({ things: face });
  await expect(plug.verbs[0]!.answer({
    args: [address, ...direction.map(String), '4', '1', '2'], flags: {},
    seed: 9, how: NONE, moment, address: null, take: toolTake,
  })).resolves.toEqual(close);

  const removed = { galaxy: { level: 10, cell: [273, 448, 247] as [number, number, number], path: [0] },
    star: { in: place.star, seed: 1, at: [0, 0, 0] as [number, number, number], age: 4, metals: 0, light: 1 },
    body: place.body, ground: { face: 0, level: 3, i: 4, j: 4 }, thing: 'test-trunk:0:0' };
  store.clock = () => moment + 1n;
  store.takeAway(removed);
  const before = await face.of({ address, moment });
  const after = await face.of({ address, moment: moment + 1n });
  if (!before.ok || !after.ok) expect.fail('The planned placements should answer at both clock times');
  expect(before.value.near({ direction, cellM: 1 }, 4, 2)).toEqual(close);
  expect(after.value.near({ direction, cellM: 1 }, 4, 2)).toEqual(succeeded([]));
});
