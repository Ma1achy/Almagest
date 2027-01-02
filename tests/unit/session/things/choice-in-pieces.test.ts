import { expect, it, vi } from 'vitest';
import { atOnce } from '../../../../src/makers/cosmos/galaxy/slices';
import { charterSteps } from '../../../../src/makers/land/planet-sites/living/globe';
import { WORLDS } from '../../../../src/makers/land/planet-sites/living/record';
import { Jobs } from '../../../../src/engine/run/jobs/queue';
import { drawnMaker } from '../../../../src/kinds/land/planet/land/page/maker';
import { groundJobs } from '../../../../src/kinds/land/planet/land/page/work';
import type { GroundView } from '../../../../src/kinds/land/planet/land/ground/ask';
import { FlatGround, SIDE } from '../../../../src/session/things/ground';
import { coverOf } from '../../../../src/engine/render/ground/relief';

it('draws the last choice whole while the next one is made in pieces, and ends with the same ground as a choice made in one piece', async () => {
  const planet = { ...WORLDS.wet, seed: 102953 }, radiusM = 6e6;
  const land = { seed: planet.seed, gravity: planet.gravity, oldestGyr: 3, planet }, charter = atOnce(charterSteps(planet, radiusM));
  const view: GroundView = { eye: [6020, 0, 0], axes: [[0, 1, 0], [0, 0, 1], [1, 0, 0]], focalPx: 400, widthPx: 600, heightPx: 400 };
  async function ground(ms: number) {
    const jobs = new Jobs({ size: 4, stop() {}, ahead: () => true, async run<T>(_: string, job: string, data: unknown) {
      if (job === 'charter') return charter as T;
      if (job === 'climate') return new Promise<T>(() => {});
      const { run } = groundJobs[job as 'preview' | 'feet'];
      return structuredClone(run(data as never)) as T;
    } });
    const ground = new FlatGround(land, radiusM, () => {}, drawnMaker(SIDE, jobs)), seen = (shown: ReturnType<FlatGround['select']>) => shown.filter(({ slot }) => slot >= 0).map(patch => ground.page(patch)!);
    let stood: ReturnType<FlatGround['select']> | undefined, nowS = 1, last: ReturnType<typeof seen> = [], between = 0, rested = 0;
    for (let k = 0; k < 6000 && rested < 3; k++) {
      let shown: ReturnType<FlatGround['select']> = [];
      if (ground.prepare(400, view, nowS += 1 / 60)) shown = ground.selectWithin(view, nowS, undefined, undefined, ms);
      if (!ground.whole && !shown.some(({ slot }) => slot >= 0)) ground.askRoots(400, view);
      const pages = seen(shown);
      if (shown.length && shown === stood) between++;
      stood = shown;
      if (last.length) expect(pages.length, 'no picture without ground').toBeGreaterThan(0);
      ground.end();
      last = pages;
      rested = last.length && !ground.late && !ground.passing ? rested + 1 : 0;
      await vi.dynamicImportSettled();
    }
    expect(rested).toBe(3);
    return { between, pages: last.map(({ tile, relief }) => [JSON.stringify(tile), relief?.slice(), relief && coverOf(relief).slice()] as const).sort(([a], [b]) => a < b ? -1 : 1) };
  }
  const pieces = await ground(0), whole = await ground(Infinity);
  expect(pieces.between).toBeGreaterThan(3);
  expect(pieces.pages.map(([tile]) => tile)).toEqual(whole.pages.map(([tile]) => tile));
  for (const [n, [tile, relief, cover]] of pieces.pages.entries()) { expect(relief, tile).toEqual(whole.pages[n]![1]); expect(cover, tile).toEqual(whole.pages[n]![2]); }
}, 240_000);
