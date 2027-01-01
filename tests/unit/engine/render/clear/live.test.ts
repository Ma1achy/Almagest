import { direction } from '../../../../../src/core/math/geometry/cube';
import { steps } from '../../../../../src/universe/time/clock';
import { expect, it } from 'vitest';
import { atPlace } from '../../../../../src/engine/run/fields/addressed';
import { valueOf } from '../../../names/value';
import { checkClear, clearFields, measureClear } from '../../../../../src/engine/render/clear/measure';
import clearPlug from '../../../../../src/engine/render/clear/plug';
import { plugs } from '../../../../../src/session/plug/cards';
import { facesFor } from '../../../../../src/session/plug/faces';
import { NONE } from '../../../../../src/universe/common';

it('reads real seeded light face through clear why, doctor, and field', async () => {
  const take = facesFor(plugs, { seed: 1, how: NONE })(clearPlug);
  const starAddress = '10/297/449/222/0>14/11264/0/0/1>A';
  const why = await measureClear({ args: ['why', starAddress], flags: {}, address: starAddress, moment: 0n, take });
  expect(why.ok).toBe(true);
  if (why.ok) {
    const data = why.value as { sourceWatts: number[]; waterSnellWindowDeg: number };
    expect(data.sourceWatts[0]!).toBeGreaterThan(1e20);
    expect(data.waterSnellWindowDeg).toBeCloseTo(48.37, 1);
  }
  const doc = await checkClear({ address: starAddress, moment: 0n }, take);
  expect(doc?.state).toBe('healthy');
  const sampler = await clearFields[0]!.from({ address: starAddress, moment: 0n }, take);
  expect(sampler.ok && sampler.value()! > 0.5 && sampler.value()! < 1).toBe(true);
});

it('reports the dated column under a selected tile from the same waters face as the view', async () => {
  const take = facesFor(plugs, { seed: 1, how: NONE })(clearPlug);
  const body = '10/273/448/247/0>11/0/0/0/39>A1', moment = steps(43200), cellM = 10;
  const read = (address: string) => measureClear({ args: ['column', address], flags: { distance: String(cellM) }, address, moment, take });
  const waters = valueOf(await atPlace(take, 'waters', { address: body, moment }));
  const middles = Array.from({ length: 24 }, (_, tile) => {
    const face = tile >> 2, i = tile & 1, j = tile >> 1 & 1;
    const middle = direction(face, i - 0.5, j - 0.5), surface = waters.at({ direction: middle, cellM });
    return { address: `${body}>ground ${face}/1/${i}/${j}`, middle, surface: surface.ok ? surface.value : undefined };
  });
  const sea = middles.find(({ surface }) => surface && surface.depthM > 0), dry = middles.find(({ surface }) => !(surface && surface.depthM > 0));
  if (!sea?.surface || !dry) expect.fail('The world must have a tile with sea and a tile with land in its middle');
  expect(await read(dry.address)).toEqual({ ok: false, error: { kind: 'nothing-there', address: dry.address, what: 'water column' } });

  const { address, middle, surface } = sea;
  const bed = valueOf(waters.at({ direction: middle, cellM, heightM: -surface.depthM }));
  expect(surface.depthM).toBeGreaterThan(0);
  expect(await read(address)).toMatchObject({ ok: true, value: {
    address, cellM, depthM: surface.depthM, iceThicknessM: surface.iceThicknessM,
    surfaceBlueGreenRedWm2: surface.column.optics.blueGreenRedWm2,
    bedBlueGreenRedWm2: bed.column.optics.blueGreenRedWm2,
  } });
}, 120_000);
