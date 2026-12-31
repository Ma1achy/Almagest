import { expect, it } from 'vitest';
import type { PageJob } from '../../../../../src/kinds/land/planet/land/page/work';
import type { Patch } from '../../../../../src/kinds/land/planet/land/ground/patch';
import { FACES } from '../../../../../src/kinds/land/planet/land/page/first';
import { SIDE } from '../../../../../src/kinds/land/planet/land/ground/under';
import { FlatGround } from '../../../../../src/session/things/ground';

const R = 1e6;
const land = { seed: 1, gravity: 9, oldestGyr: 1, made: { site: 'dunes-star-ground', radiusM: R, gravity: 9 } } as const;
const pageOf = (heightM: number, coarse: boolean): Patch => {
  const n = (SIDE + 1) ** 2;
  return { ...coarse && { stage: 'coarse' as const }, heightM: new Float64Array(n).fill(heightM), lowM: heightM, highM: heightM, names: ['dust'], shares: new Float32Array(n).fill(1), waters: new Float32Array(n) };
};

it('stands on the coarse form of a slow place at once, solves it once, and then takes every page from what was solved', async () => {
  const asked: PageJob[] = [];
  let solves = 0, solved = () => {};
  const ground = new FlatGround(land, R, () => {}, {
    stop() {},
    first: () => Promise.resolve({ map: undefined, coarse: true, pages: FACES.map(() => pageOf(9, true)) }),
    solve: () => { solves++; return new Promise<void>(done => { solved = done; }); },
    ask: (job, done) => { asked.push(job); done(pageOf(job.coarse ? 9 : 20, !!job.coarse), 0); },
  });
  const view = { eye: [0, 0, R / 1000 + 2] as [number, number, number], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as [[number, number, number], [number, number, number], [number, number, number]], focalPx: 400, widthPx: 480, heightPx: 270 };
  let nowS = 0;
  const look = (times: number) => { let patches: ReturnType<FlatGround['select']> = []; for (let k = 0; k < times; k++) if (ground.prepare(400, view, nowS += .1)) patches = ground.select(view, false, nowS); return patches.filter(p => p.slot >= 0); };
  look(1);
  await new Promise(done => { setTimeout(done); });
  const heights = () => new Set(look(1).map(patch => Math.round(Math.hypot(...ground.page(patch)!.pointsM[0]!) - R)));
  look(40);
  expect(ground.whole).toBe(true);
  expect(asked.length).toBeGreaterThan(10);
  expect(asked.every(job => job.coarse)).toBe(true);
  expect([...heights()]).toEqual([9]);

  asked.length = 0;
  look(5);
  expect(asked, 'nothing is asked again while the place is being solved').toEqual([]);

  solved();
  await new Promise(done => { setTimeout(done); });
  look(60);
  expect(solves).toBe(1);
  expect(asked.length).toBeGreaterThan(10);
  expect(asked.some(job => job.coarse)).toBe(false);
  expect([...heights()]).toEqual([20]);
});
