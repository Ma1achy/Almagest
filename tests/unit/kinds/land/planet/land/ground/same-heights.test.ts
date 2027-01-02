import { expect, it } from 'vitest';
import { cross, dot, scale, sub, unit } from '../../../../../../../src/core/math/vec';
import { faceOf } from '../../../../../../../src/core/math/geometry/cube';
import type { Vec3 } from '../../../../../../../src/core/physics/frames/coordinates';
import { RowRoom } from '../../../../../../../src/engine/render/debug-picture/rows/places';
import type { PageName } from '../../../../../../../src/kinds/land/planet/land/page/table';
import { FlatGround } from '../../../../../../../src/session/things/ground';
import { heightM, pageOf, seamsOf } from './seams';

const R = 1e6, WIDE = 2, FINEST = 11, base = unit([.3, .2, 1]) as Vec3, FRAME_S = 1 / 60;
interface Inside { agreed: { stored: readonly (readonly { held: { ripe: number } }[] | undefined)[] }; answers: object[]; table: { find(name: PageName): number } }

function world() {
  const back = unit(sub(scale(base, .3), unit(cross([0, 1, 0], base)))), right = unit(cross(base, back)), down = scale(cross(back, right), -1);
  const view = { eye: scale(base, (R + heightM(R, base, 12, 1) + 600) / 1000), axes: [right, down, back] as [Vec3, Vec3, Vec3], focalPx: 130, widthPx: 150, heightPx: 90 };
  const ground = new FlatGround({ seed: 1, gravity: 9, oldestGyr: 1 }, R, () => {}, { stop() {}, ask: (job, done) => { if (job.level < WIDE) done(pageOf(R, job, !!job.relief, 1) as never, 0); } });
  const inside = ground as unknown as Inside;
  // the place in the middle of the picture
  const place = unit(sub(scale(view.eye, 1000), scale(back, 600 / dot(back, base)))) as Vec3, { face, u, v } = faceOf(place);
  let nowS = 0;
  const picture = () => { ground.askRoots(1); const shown = ground.select(view, false, nowS += FRAME_S, new RowRoom(1 << 30)).filter(({ slot }) => slot >= 0); ground.end(); return shown; };
  // the four pages of each level round that place, all in one picture
  const bring = (from: number, to: number, stage = 1) => {
    for (let level = from; level <= to; level++) {
      const at = (x: number) => Math.floor((x + 1) / 2 * 2 ** level) >> 1 << 1;
      for (let q = 0; q < 4; q++) { const name = { ball: 0, face, level, i: at(u) + (q & 1), j: at(v) + (q >> 1) }; inside.answers.push({ name, page: pageOf(R, name, true, stage), ms: 0 }); }
    }
  };
  const shares = (to: number) => Array.from({ length: to - WIDE + 1 }, (_, n) => {
    const level = WIDE + n, slot = inside.table.find({ ball: 0, face, level, i: Math.floor((u + 1) / 2 * 2 ** level), j: Math.floor((v + 1) / 2 * 2 ** level) });
    return slot < 0 ? undefined : inside.agreed.stored[slot]?.map(({ held }) => held.ripe);
  }).flatMap(of => of ?? []);
  const look = () => { const shown = picture(), seams = seamsOf(ground, shown, R); return { ...seams, m: seams.on(place.map(c => c / Math.max(...place.map(Math.abs))) as Vec3)!.h }; };
  for (let n = 0; n < 90; n++) picture();
  return { ground, inside, face, u, v, bring, shares, look };
}

it('has nothing to pass where new ground comes with the heights that stand there, and stands whole in that picture', () => {
  const { ground, inside, bring, shares, look, face, u, v } = world();
  for (let level = WIDE; level <= FINEST; level++) {
    const at = (x: number) => Math.floor((x + 1) / 2 * 2 ** level) >> 1 << 1;
    for (let q = 0; q < 4; q++) { const name = { ball: 0, face, level, i: at(u) + (q & 1), j: at(v) + (q >> 1) }; inside.answers.push({ name, page: { ...pageOf(R, name, true, 1), stage: 'climate' }, ms: 0 }); }
  }
  // each level passes in once the wider one is whole
  for (let n = 0; n < 15 * (FINEST - WIDE + 1); n++) look();
  expect(new Set(shares(FINEST))).toEqual(new Set([1]));
  const stood = look().m;
  bring(WIDE, FINEST);
  const { m, gaps } = look();
  expect(new Set(shares(FINEST))).toEqual(new Set([1]));
  expect(ground.passing).toBe(false);
  expect([m, gaps]).toEqual([stood, 0]);
  ground.close();
});
