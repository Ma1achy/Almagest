import { steps } from '../../../../../src/universe/time/clock';
import { expect, it } from 'vitest';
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
  // source: session/waters/landfall.test.ts, C5 at the shore on the day of Fenoel.
  const take = facesFor(plugs, { seed: 11, how: NONE })(clearPlug);
  const address = '10/263/248/270/0>0/0/0/0/24222>C5>ground 5/20/90656/325625';
  const response = await measureClear({ args: ['column', address], flags: { distance: '10' }, address, moment: steps(43200), take });
  expect(response).toMatchObject({ ok: true, value: {
    address, cellM: 10, depthM: expect.any(Number), iceThicknessM: expect.any(Number),
    surfaceBlueGreenRedWm2: expect.any(Array), bedBlueGreenRedWm2: expect.any(Array),
  } });
}, 120_000);
