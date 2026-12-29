import { expect, it } from 'vitest';
import { solveBodyEnvironment } from '../../../../../src/makers/cosmos/magnetism/face';
import stellar from '../../../../../src/kinds/cosmos/star/plug';
import type { Plug } from '../../../../../src/session/plug/contract';
import { facesFor } from '../../../../../src/session/plug/faces';
import { failed } from '../../../../../src/core/result';
import { placeKey } from '../../../../../src/universe/address/place-key';
import { sunSystem } from '../../../../../src/universe/systems/stars/suns';
import { steps, YEAR_S } from '../../../../../src/universe/time/clock';

async function sunFace() {
  const address = placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17], body: 'A' });
  const system = sunSystem({ seed: 23, mass: 1, age: 4.6, metals: 0, compact: 'sun' });
  const source: Plug = { id: 'field-fixture', name: 'Magnetic field', ticket: 'test-field', gives: {
    magnetism: { open: async () => ({
      of: async ({ moment }) => {
        const magnetic = solveBodyEnvironment(system, 'A', moment);
        return magnetic.ok ? magnetic : failed({ kind: 'outside-law', law: 'magnetism', says: magnetic.error.kind });
      },
    }) },
  } };
  const how = { imagined: 0, peoples: 0 };
  const take = facesFor([stellar, source], { seed: 23, how })(stellar);
  const face = await take('stars');
  if (!face.ok) throw Error(face.error.kind);
  return { face: face.value, take, address, how, system };
}

it('gives the dated stellar activity, its surface and its wind', async () => {
  const { face, take, address, how } = await sunFace();
  const moment = steps(YEAR_S);
  const earlier = await face.of({ address, moment: 0n });
  const later = await face.of({ address, moment });
  if (!earlier.ok || !later.ok) throw Error('Expected stellar readings');
  expect(later.value.pole).not.toEqual(earlier.value.pole);
  expect(later.value.skin({ direction: [0, 0, 1], cellM: 100 })).toMatchObject({ ok: true, value: { temperatureK: expect.any(Number), fieldT: expect.any(Number) } });

  const verb = await stellar.verbs[0]!.answer({ address, moment, seed: 23, args: ['surface'], flags: {}, how, take });
  expect(verb).toMatchObject({ ok: true, value: {
    address, moment, pole: later.value.pole, activity: { spotCoverShare: expect.any(Number) },
    spot: { temperatureK: expect.any(Number) }, wind: { speedMS: expect.any(Number), kgM3: expect.any(Number) }, why: expect.stringMatching(/spots/),
  } });
});

it('one star from a system away down to a single cell, with nothing swapped', async () => {
  const { face, address } = await sunFace();
  const read = await face.of({ address, moment: 0n });
  if (!read.ok) throw Error(read.error.kind);
  const star = read.value as import('../../../../../src/kinds/cosmos/star/surface-reading').StellarSurface;
  const spot = star.activity.spots[0]!, radiusM = star.radiusM;
  const at = (cellM: number, direction = spot.plusDir) => {
    const skin = star.skin({ direction, cellM });
    if (!skin.ok) throw Error(skin.error.kind);
    return skin.value;
  };
  const whole = at(2 * Math.PI * radiusM), umbra = at(1000);
  expect(Math.abs(whole.temperatureK - star.activity.quietTemperatureK)).toBeLessThan(30);
  expect(umbra.temperatureK).toBeLessThan(.8 * whole.temperatureK);
  expect(umbra.fieldT).toBeGreaterThan(whole.fieldT);
  let last = whole.temperatureK;
  for (let cellM = 2 * Math.PI * radiusM; cellM > 1000; cellM /= 1.05) {
    const next = at(cellM).temperatureK;
    expect(Math.abs(next - last)).toBeLessThan(150);
    last = next;
  }
  const cell = star.cellAt([1, 0, 0]);
  if (!cell.ok) throw Error(cell.error.kind);
  expect(cell.value.sizeM).toBeGreaterThan(5e5);
  expect(cell.value.sizeM).toBeLessThan(3e6);
  const quiet = Array.from({ length: 400 }, (_, i) => at(1e3, [Math.cos(i * .01), Math.sin(i * .01), .9]));
  const warm = quiet.map(q => q.temperatureK), up = quiet.map(q => q.upMS);
  expect(Math.max(...warm) - Math.min(...warm)).toBeGreaterThan(100);
  expect(Math.min(...up)).toBeLessThan(0);
  expect(Math.max(...up)).toBeGreaterThan(0);
  expect(at(1000, [0, 0, 1])).toEqual(at(1000, [0, 0, 1]));
  const near = star.wind(2 * radiusM), far = star.wind(215 * radiusM);
  if (!near.ok || !far.ok) throw Error('no wind');
  expect(near.value.kgM3).toBeGreaterThan(100 * far.value.kgM3);
  expect(far.value.speedMS).toBeGreaterThan(2e5);
  expect(far.value.speedMS).toBeLessThan(2e6);
  expect(star.wind(radiusM / 2)).toMatchObject({ ok: false, error: { kind: 'outside-law' } });
  expect(star.skin({ direction: [0, 0, 1], cellM: 1000, heightM: 2e7 })).toMatchObject({ ok: true, value: { temperatureK: expect.any(Number) } });
});
