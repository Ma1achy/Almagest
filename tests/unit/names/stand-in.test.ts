import { expect, it } from 'vitest';
import { failed, succeeded } from '../../../src/core/result';
import type { PlaceAsked } from '../../../src/universe/address/faces';
import { standIns } from './stand-in';

it('takes the words of a face in a stand-in and refuses others in the types, and says which face is missing', async () => {
  const take = standIns({ ground: { at: () => succeeded({ rockId: 'basalt', reliefM: 25 }) } });
  // @ts-expect-error the ground tells its relief over the figure of its world, and no longer a height
  standIns({ ground: { at: () => succeeded({ rockId: 'basalt', heightM: 25 }) } });
  // @ts-expect-error the same of the one that tells the relief alone
  standIns({ ground: { heightAt: () => succeeded(3) } });
  // @ts-expect-error a stand-in face still refuses words the face does not tell
  standIns({ ground: { of: async () => succeeded({ at: () => succeeded({ heightM: 25 }) }) } });
  expect((await take('ground')).ok).toBe(true);
  expect(await take('crust')).toEqual({ ok: false, error: { kind: 'not-in-yet', face: 'crust', asker: 'a test' } });
});

it('puts stand-in faces in front of a take that answers the rest', async () => {
  const asked: PlaceAsked = { address: 'a', moment: 7n };
  const base = standIns({
    ground: { at: () => succeeded({ rockId: 'basalt', reliefM: 25 }) },
    crust: { at: () => succeeded({ heatWm2: 0.1 }) },
  });
  const missing = failed({ kind: 'part-not-in-yet', what: 'dated crust' });
  const layered = standIns({
    ground: ({ moment }: PlaceAsked) => ({ at: () => succeeded({ rockId: 'granite', reliefM: Number(moment) }) }),
    crust: { of: async () => missing },
  }, undefined, base);
  const ground = await layered('ground');
  expect(ground.ok).toBe(true);
  if (ground.ok) {
    const place = await ground.value.of(asked);
    expect(place.ok && place.value.at({ direction: [1, 0, 0], cellM: 1 })).toEqual(succeeded({ rockId: 'granite', reliefM: 7 }));
  }
  const crust = await layered('crust');
  expect(crust.ok).toBe(true);
  if (crust.ok) expect(await crust.value.of(asked)).toEqual(missing);
  const unchanged = standIns({ waters: { at: () => succeeded({ surfacePresent: false }) } }, undefined, base);
  const fromRest = await unchanged('ground');
  expect(fromRest.ok).toBe(true);
  if (fromRest.ok) {
    const place = await fromRest.value.of(asked);
    expect(place.ok && place.value.at({ direction: [1, 0, 0], cellM: 1 })).toEqual(succeeded({ rockId: 'basalt', reliefM: 25 }));
  }
  expect(await unchanged('climate')).toEqual({ ok: false, error: { kind: 'not-in-yet', face: 'climate', asker: 'a test' } });
});
