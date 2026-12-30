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
  // source: the dated seed 11 waters face on C5.
  const take = facesFor(plugs, { seed: 11, how: NONE })(clearPlug);
  const body = '10/263/248/270/0>0/0/0/0/24222>C5', moment = steps(43200), cellM = 10;
  const read = (address: string) => measureClear({ args: ['column', address], flags: { distance: String(cellM) }, address, moment, take });
  const dry = body + '>ground 5/20/90656/325625';
  expect(await read(dry)).toEqual({ ok: false, error: { kind: 'nothing-there', address: dry, what: 'water column' } });

  const address = body + '>ground 0/0/0/0';
  const waters = valueOf(await atPlace(take, 'waters', { address: body, moment }));
  const surface = valueOf(waters.at({ direction: [1, 0, 0], cellM }));
  const bed = valueOf(waters.at({ direction: [1, 0, 0], cellM, heightM: -surface.depthM }));
  expect(surface.depthM).toBeGreaterThan(0);
  expect(await read(address)).toMatchObject({ ok: true, value: {
    address, cellM, depthM: surface.depthM, iceThicknessM: surface.iceThicknessM,
    surfaceBlueGreenRedWm2: surface.column.optics.blueGreenRedWm2,
    bedBlueGreenRedWm2: bed.column.optics.blueGreenRedWm2,
  } });
}, 120_000);
