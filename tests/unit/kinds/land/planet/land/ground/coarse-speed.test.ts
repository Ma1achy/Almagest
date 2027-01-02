import { describe, expect, it } from 'vitest';
import { childOf } from '../../../../../../../src/core/random/chain';
import { slices } from '../../../../../../../src/engine/run/memory/slices';
import { Jobs, type Crew } from '../../../../../../../src/engine/run/jobs/queue';
import { groundJobs, pageOf, pageSteps, type PageJob } from '../../../../../../../src/kinds/land/planet/land/page/work';
import { drawnMaker, type PageMaker } from '../../../../../../../src/kinds/land/planet/land/page/maker';
import { SIDE } from '../../../../../../../src/kinds/land/planet/land/ground/under';
import { FlatGround, type Patch } from '../../../../../../../src/session/things/ground';
import { planetPlan } from '../../../../../../../src/kinds/land/planet/requests';
import { stuffOf } from '../../../../../../../src/makers/cosmos/small-bodies/substance';
import type { SmallBody } from '../../../../../../../src/makers/cosmos/small-bodies/form';
import type { Land } from '../../../../../../../src/makers/land/planet-sites/land/ground/relief';
import { over } from './under';

function makeComet(radiusM: number): Land {
  const body: SmallBody = {
    seed: childOf(490385, 'body', 0),
    radiusM,
    massKg: (4 / 3) * Math.PI * radiusM ** 3 * 520,
    dayS: 12 * 3600,
    ageGyr: 1.459,
    from: 'comet',
    icy: true,
  };
  return {
    seed: 490385,
    gravity: 6.6743e-11 * body.massKg / radiusM ** 2,
    oldestGyr: 1.459,
    small: { body, stuff: stuffOf(body, 90) },
  };
}

describe('coarsest globe speed and worker job slicing', () => {
  it('builds coarsest level-0 globe faces from few numbers in slices for small and made worlds', async () => {
    const run = slices([{ id: planetPlan.id, jobs: groundJobs }]);
    const cases: { name: string; land: Land; radiusM: number }[] = [
      { name: 'comet Ac2', land: makeComet(1959.14), radiusM: 1959.14 },
      { name: 'grown moon', land: { seed: 11, gravity: 1.158, oldestGyr: 1.313, made: { grown: 'moon', radiusM: 1059720, gravity: 1.158, age: 1.313, star: { T: 4293, flux: 103300, radius: 0.07332 } } }, radiusM: 1059720 },
      { name: 'grown ice', land: { seed: 22, gravity: 0.782, oldestGyr: 1.313, made: { grown: 'ice', radiusM: 1095680, gravity: 0.782, age: 1.313, star: { T: 4293, flux: 5703, radius: 0.01721 } } }, radiusM: 1095680 },
      { name: 'grown lava', land: { seed: 33, gravity: 4.974, oldestGyr: 0.5, made: { grown: 'lava', radiusM: 5494740, gravity: 4.974, age: 0.5, star: { T: 3440, flux: 33.27, radius: 0.002047 } } }, radiusM: 5494740 },
    ];

    let id = 1;
    for (const c of cases) {
      let totalMs = 0;
      let maxSliceMs = 0;
      let pauses = 0;
      for (let face = 0; face < 6; face++) {
        const callId = id++;
        const data: PageJob = { land: c.land, radiusM: c.radiusM, face, level: 0, i: 0, j: 0, side: SIDE };
        let t0 = performance.now();
        let res = await run({ id: callId, source: planetPlan.id, job: 'patch', data, slices: true });
        let dt = performance.now() - t0;
        totalMs += dt;
        maxSliceMs = Math.max(maxSliceMs, dt);
        while (res && 'paused' in res.reply) {
          pauses++;
          t0 = performance.now();
          res = await run({ id: callId, step: 'resume' });
          dt = performance.now() - t0;
          totalMs += dt;
          maxSliceMs = Math.max(maxSliceMs, dt);
        }
        expect(res && 'made' in res.reply).toBe(true);
        const made = (res!.reply as { made: ReturnType<typeof pageOf> }).made;
        const direct = pageOf(data);
        expect(made.page).toEqual(direct.page);
      }
      console.log(`${c.name} 6xL0: total=${Math.round(totalMs)}ms, maxSlice=${Math.round(maxSliceMs)}ms, pauses=${pauses}`);
      expect(pauses, 'one before each page, one for each row after the first, and one before its sheet').toBe(6 * (SIDE + 2));
      expect(Number.isFinite(totalMs)).toBe(true);
      expect(Number.isFinite(maxSliceMs)).toBe(true);
    }
  });

  it('slices finer makePage jobs and supports clean cancellation via drop', async () => {
    const run = slices([{ id: planetPlan.id, jobs: groundJobs }]);
    const dry: Land = { seed: 4, gravity: 3.71, oldestGyr: 3.85 };
    const data: PageJob = { land: dry, radiusM: 3389500, face: 0, level: 1, i: 0, j: 0 };

    let pauses = 0;
    let res = await run({ id: 100, source: planetPlan.id, job: 'page', data, slices: true });
    while (res && 'paused' in res.reply) {
      pauses++;
      res = await run({ id: 100, step: 'resume' });
    }
    expect(pauses).toBeGreaterThanOrEqual(8);
    expect(res && 'made' in res.reply).toBe(true);
    expect((res!.reply as { made: ReturnType<typeof pageOf> }).made.page).toEqual(pageOf(data).page);

    const first = await run({ id: 101, source: planetPlan.id, job: 'page', data, slices: true });
    expect(first && 'paused' in first.reply).toBe(true);
    const dropped = await run({ id: 101, step: 'drop' });
    expect(dropped).toBeUndefined();
  });

  it('routes level-0 made worlds through coarse patch and level>0 through full page', async () => {
    const seen: { job: string; data: PageJob }[] = [];
    const crew: Crew = {
      size: 2,
      run(_s, job, data) {
        seen.push({ job, data: data as PageJob });
        return Promise.resolve({ page: { heightM: new Float64Array(25), lowM: 0, highM: 0, names: [], shares: new Float32Array(0), waters: new Float32Array(25) }, ms: 1 });
      },
      stop() {},
    };
    const jobs = new Jobs(crew);
    const maker = drawnMaker(SIDE, jobs);
    const lava: Land = { seed: 33, gravity: 4.974, oldestGyr: 0.5, made: 'lava' };
    await new Promise<void>((resolve, reject) => {
      maker.ask({ land: lava, radiusM: 5.5e6, face: 0, level: 0, i: 0, j: 0 }, () => resolve(), e => reject(new Error(e)));
    });
    await new Promise<void>((resolve, reject) => {
      maker.ask({ land: lava, radiusM: 5.5e6, face: 0, level: 1, i: 0, j: 0 }, () => resolve(), e => reject(new Error(e)));
    });
    maker.stop();
    jobs.stop();
    expect(seen.map(s => [s.job, s.data.side])).toEqual([['patch', SIDE], ['page', undefined]]);
    const l0 = pageSteps({ land: lava, radiusM: 5.5e6, face: 0, level: 0, i: 0, j: 0, side: SIDE });
    expect(l0.next().done).toBe(false);
  });

  it('wakes immediately when a coarsest level-0 patch arrives even while sibling faces are pending', () => {
    const comet = makeComet(1959.14);
    const callbacks: ((p: Patch, ms: number) => void)[] = [];
    const maker: PageMaker<Patch> = {
      stop() {},
      ask(_job, done) { callbacks.push(done); },
    };
    let wakes = 0;
    const ground = new FlatGround(comet, 1959.14, () => { wakes++; }, maker);
    const view = over([1, 0, 0], 1000, 1959.14);
    const patches = ground.select(view);
    for (const p of patches) ground.flat({ space: () => 0, triangle() {}, line() {} } as never, 0, p, view);
    expect(callbacks.length).toBe(6);
    const dummy: Patch = {
      heightM: new Float64Array((SIDE + 1) ** 2),
      lowM: -10,
      highM: 10,
      names: ['basalt'],
      shares: new Float32Array((SIDE + 1) ** 2).fill(1),
      waters: new Float32Array((SIDE + 1) ** 2),
    };
    callbacks[0]!(dummy, 1);
    expect(wakes).toBe(1);
    ground.close();
  });
});
