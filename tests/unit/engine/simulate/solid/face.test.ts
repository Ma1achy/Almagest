import { expect, it } from 'vitest';
import { failed, succeeded } from '../../../../../src/core/result';
import type { Face, Take } from '../../../../../src/universe/address/faces';
import type { Waters } from '../../../../../src/makers/land/waters/gives';
import type { Things } from '../../../../../src/engine/run/things/gives';
import plug from '../../../../../src/engine/simulate/solid/plug';
import type { ContactGround } from '../../../../../src/engine/simulate/solid/gives';
import { placeKey } from '../../../../../src/universe/address/place-key';
import { NONE } from '../../../../../src/universe/common';
import { STILL, visitor } from '../../../../../src/engine/simulate/solid/visitor';
import type { WaterReading } from '../../../../../src/makers/land/waters/face';

const address = placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17], body: 'A1' });
const asked = { address, moment: 12n };

it('queries placed solids and preserves a missing shape rather than reporting a free sweep', async () => {
  const radiusM = 1000;
  const contactGround: ContactGround = {
    relief: { radiusM, most: 0, least: 0, top: () => 0, heights: (_face, _level, _x, _y, n) => new Float64Array((n + 1) ** 2) },
    nearby: () => succeeded({ groups: [], caves: [] }),
  };
  const missingWater = { kind: 'part-not-in-yet', what: 'water surface' } as const;
  let river: WaterReading | undefined;
  const waters: Face<Waters> = { of: async () => succeeded({ at: () => river ? succeeded(river) : failed(missingWater) }) };
  const missingTrunk = { kind: 'part-not-in-yet', what: 'trunk' } as const;
  const mesh = { p: new Float32Array(), f: new Uint32Array(), cones: Float32Array.of(0, 0, 0, 0, 0, 4, 0.5, 0.5) };
  let pending = false;
  const ground = { radiusM, contactGround, at: (spot: import('../../../../../src/universe/address/faces').Spot) =>
    succeeded({ reliefM: 0, figureRiseM: 0, normal: spot.direction, rockId: 'rock', looseM: 0 }) };
  const things: Face<Things> = { of: async () => succeeded({ ground, near: () => succeeded([]),
    solids: () => pending ? failed(missingTrunk) : succeeded([{
      name: 'tree', what: 'trunk', atM: [0, 0, radiusM], basis: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
      mesh, size: 1, stuff: 'oak bark', pieces: [{ name: 'tree', part: 0 }],
    }]),
  }) };
  const changes: import('../../../../../src/universe/address/faces').Faces['changes'] = {
    of: async () => succeeded({ state: 'as made', version: 0, records: [], value: () => undefined, tile: () => undefined }),
  };
  const faces = { changes, things, waters };
  const take = (async (name: keyof typeof faces) => succeeded(faces[name])) as Take;
  const face = await plug.gives.contact.open(take);
  const contact = await face.of(asked);
  if (!contact.ok) expect.fail(JSON.stringify(contact.error));
  expect(contact.value.sweep([-3, 0, radiusM + 1], [6, 0, 0], 0.2)).toMatchObject({ ok: true, value: { what: 'trunk', stuffId: 'oak bark' } });
  const toolTake = (async () => succeeded(face)) as Take;
  await expect(plug.verbs[0]!.answer({
    args: ['sweep-at', address, '-3', '0', String(radiusM + 1), '6', '0', '0', '0.2'], flags: {},
    seed: 9, how: NONE, moment: asked.moment, address: null, take: toolTake,
  })).resolves.toMatchObject({ ok: true, value: { what: 'trunk' } });
  expect(contact.value.waterAt({ direction: [0, 0, 1], cellM: 1 })).toEqual(failed(missingWater));
  const bank = visitor([8, 0, radiusM + 2], [1, 0, 0]);
  expect(contact.value.step(bank, STILL, 9.81)).toEqual(failed(missingWater));
  river = { surfacePresent: true, surfaceLevelM: 2, flowVectorBodyMS: [1, 0, 0] } as WaterReading;
  const afloat = contact.value.step(bank, STILL, 9.81);
  if (!afloat.ok) expect.fail(JSON.stringify(afloat.error));
  expect(afloat.value.swims).toBe(true);
  expect(afloat.value.v[0]).toBeGreaterThan(0);
  expect(bank.swims).toBe(false);
  pending = true;
  expect(contact.value.sweep([-3, 0, radiusM + 1], [6, 0, 0], 0.2)).toEqual(failed(missingTrunk));
});
