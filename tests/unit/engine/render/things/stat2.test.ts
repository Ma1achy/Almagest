import { it } from 'vitest';
import { plugs } from '../../../../../src/session/plug/cards';
import { facesFor } from '../../../../../src/session/plug/faces';
import { NONE } from '../../../../../src/universe/common';
import { steps } from '../../../../../src/universe/time/clock';
it('stat', async () => {
  const address = process.env.A ?? '10/273/448/247/0>11/0/0/0/39>A1', moment = steps(1748739);
  const take = facesFor(plugs, { seed: 1, how: NONE })(plugs.find(p => p.id === 'surface')!, ['things', 'ground', 'light'] as never);
  const t = performance.now();
  const face: any = await take('things' as never); const got: any = await face.value.of({ address, moment });
  if (!got.ok) return console.log('no', JSON.stringify(got.error));
  for (const d of [[-0.131944557565111, 0.243903639879515, 0.960781790097248], [0.3, 0.2, 0.93], [1, 0, 0.2], [0, 1, 0.5]]) {
    const near: any = got.value.near({ direction: d, cellM: 0.1 }, Number(process.env.R ?? 40), 5000);
    if (!near.ok) { console.log(d, JSON.stringify(near.error)); continue; }
    const by: Record<string, number> = {}; for (const x of near.value) by[x.kind] = (by[x.kind] ?? 0) + 1;
    console.log(d.map(x => x.toFixed(2)).join(), near.value.length, JSON.stringify(by), performance.now() - t | 0);
  }
}, 900000);
