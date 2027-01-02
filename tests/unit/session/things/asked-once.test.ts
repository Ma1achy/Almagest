import { expect, it } from 'vitest';
import { cross, scale, unit } from '../../../../src/core/math/vec';
import type { Vec3 } from '../../../../src/core/physics/frames/coordinates';
import { RowRoom } from '../../../../src/engine/render/debug-picture/rows/places';
import type { PageMaker } from '../../../../src/kinds/land/planet/land/page/maker';
import { FlatGround, type Patch } from '../../../../src/session/things/ground';
import { heightM, pageOf } from '../../kinds/land/planet/land/ground/seams';

// source: the Moon on the chip, 2 January 2027: some two and a half pictures a second
const R = 1_737_400, FRAME_S = .4, MADE_A_FRAME = 24;
type Ask = PageMaker<Patch>['ask'];
interface Wish { readonly job: Parameters<Ask>[0]; readonly done: Parameters<Ask>[1]; readonly px: () => number; given?: true }

it.each([['3,301 km', 3_301_060, { focalPx: 1483, widthPx: 1920, heightPx: 1080 }], ['174 km', 173_740, { focalPx: 700, widthPx: 900, heightPx: 510 }]] as const)('asks for each page once from %s up, while the ranks of more wishes change than one picture may send', (_, overM, look) => {
  const back = unit([.3, .2, 1]) as Vec3, right = unit(cross([0, 1, 0], back)) as Vec3, down = scale(cross(back, right), -1) as Vec3, asked = new Map<string, number>(), begun = new Map<string, number>();
  const waits = new Map<string, Wish>(), inHand = new Map<string, Wish>(), count = (of: Map<string, number>, name: string) => { of.set(name, (of.get(name) ?? 0) + 1); };
  const ground = new FlatGround({ seed: 1, gravity: 1.6, oldestGyr: 4 }, R, () => {}, { stop() {}, ask: (job, done, _failed, _reason, px = () => 0) => {
    const name = [job.face, job.level, job.i, job.j, !!job.relief].join('/'), one: Wish = { job, done, px };
    count(asked, name);
    waits.set(name, one);
    return () => { one.given = true; if (waits.get(name) === one) waits.delete(name); };
  } } as PageMaker<Patch>);
  const view = { eye: scale(back, (R + heightM(R, back, 12, 1) + overM) / 1000) as Vec3, axes: [right, down, back] as [Vec3, Vec3, Vec3], ...look };
  for (let n = 1; n <= 80; n++) {
    for (const { job, done, given } of inHand.values()) if (!given) done(pageOf(R, job, !!job.relief, 1) as never, 1);
    inHand.clear();
    for (const [name, one] of [...waits].sort(([, a], [, b]) => b.px() - a.px()).slice(0, MADE_A_FRAME)) { waits.delete(name); inHand.set(name, one); count(begun, name); }
    ground.select(view, true, n * FRAME_S, new RowRoom(1 << 30));
    ground.end();
  }
  const times = [...asked.values()].reduce((sum, n) => sum + n, 0);
  expect(ground.passing).toBe(false);
  expect(asked.size).toBeGreaterThan(900);
  expect([...begun.values()].filter(n => n > 1), 'pages made twice').toEqual([]);
  expect(times / asked.size).toBeLessThan(1.01);
  ground.close();
}, 60_000);
