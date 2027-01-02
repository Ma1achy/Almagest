import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { expect, it } from 'vitest';
import { cross, scale, unit } from '../../../../src/core/math/vec';
import type { Vec3 } from '../../../../src/core/physics/frames/coordinates';
import { RowRoom } from '../../../../src/engine/render/debug-picture/rows/places';
import type { PageMaker } from '../../../../src/kinds/land/planet/land/page/maker';
import { cornerHeights, cornersOf } from '../../../../src/kinds/land/planet/land/page/samples';
import { groundJobs } from '../../../../src/kinds/land/planet/land/page/work';
import { FlatGround, type Patch } from '../../../../src/session/things/ground';
import { heightM, pageOf } from '../../kinds/land/planet/land/ground/seams';

setFlagsFromString('--expose-gc');
const gc = runInNewContext('gc') as () => void;

const R = 1_737_400, FRAME_S = .4;
type Ask = PageMaker<Patch>['ask'];

function stood(withSheets: boolean) {
  const back = unit([.3, .2, 1]) as Vec3, right = unit(cross([0, 1, 0], back)) as Vec3, down = scale(cross(back, right), -1) as Vec3, waits = new Set<() => void>(), pages: Patch[] = [];
  const ground = new FlatGround({ seed: 1, gravity: 1.6, oldestGyr: 4 }, R, () => {}, { stop() {}, ask: (job: Parameters<Ask>[0], done: Parameters<Ask>[1]) => {
    const give = () => {
      const page = pageOf(R, job, !!job.relief, 1) as unknown as Patch;
      if (withSheets) { page.sheet = cornersOf(R, job.level, cornerHeights(page), { names: page.names, shares: page.shares, rows: new Uint32Array(1 << 14) }); pages.push(page); }
      done(page, 1);
    };
    waits.add(give);
    return () => { waits.delete(give); };
  } } as PageMaker<Patch>);
  const view = { eye: scale(back, (R + heightM(R, back, 12, 1) + 3_301_060) / 1000) as Vec3, axes: [right, down, back] as [Vec3, Vec3, Vec3], focalPx: 500, widthPx: 640, heightPx: 360 };
  let shown: ReturnType<FlatGround['select']> = [];
  const look = (pictures: number, from: number) => { for (let n = 1; n <= pictures; n++) {
    for (const give of [...waits].slice(0, 24)) { waits.delete(give); give(); }
    shown = ground.select(view, true, from + n * FRAME_S, new RowRoom(1 << 30));
    ground.end();
  } };
  look(60, 0);
  return { ground, pages, look, reliefs: () => new Map(shown.filter(({ slot }) => slot >= 0).map(patch => [Object.values(patch.name).join('/'), ground.page(patch)?.relief])) };
}

it('keeps no ground between the corners of a page whose own texels stand whole, and lays none of them anew for it', () => {
  const { ground, pages, look, reliefs } = stood(true), fine = pages.filter(page => 'relief' in page && page.relief), before = reliefs();
  expect(ground.passing).toBe(false);
  expect(fine.length).toBeGreaterThan(50);
  expect(fine.filter(({ sheet }) => sheet).length / fine.length, 'sheets of corners still held').toBeLessThan(.05);
  look(5, 60);
  const after = reliefs();
  expect(after.size).toBe(before.size);
  for (const [name, relief] of after) expect(relief === before.get(name), name).toBe(true);
  const alone = stood(false);
  expect([...after.keys()].sort()).toEqual([...alone.reliefs().keys()].sort());
  ground.close();
  alone.ground.close();
}, 60_000);

it('holds nothing of a page that was made whole but its relief', async () => {
  const whole: WeakRef<object>[] = [], land = { seed: 1, gravity: 1.6, oldestGyr: 4 };
  const ground = new FlatGround(land, R, () => {}, { stop() {}, ask: (job: Parameters<Ask>[0], done: Parameters<Ask>[1]) => {
    const { page } = groundJobs.page.run({ ...job, land, radiusM: R, side: undefined });
    whole.push(new WeakRef(page));
    done(page as Patch, 1);
  } } as PageMaker<Patch>);
  const view = { eye: [3 * R / 1000, 0, 0] as Vec3, axes: [[0, 1, 0], [0, 0, 1], [1, 0, 0]] as [Vec3, Vec3, Vec3], focalPx: 100, widthPx: 160, heightPx: 90 };
  for (let n = 1; n <= 20; n++) { ground.askRoots(1); ground.select(view, true, n * FRAME_S, new RowRoom(1 << 30)); ground.end(); }
  await new Promise(done => setTimeout(done, 20));
  gc();
  expect(whole.length).toBeGreaterThan(5);
  expect(whole.filter(page => page.deref()).length).toBe(0);
  ground.close();
}, 60_000);
