import { expect, it } from 'vitest';
import type { PageMaker } from '../../../../../../../src/kinds/land/planet/land/page/maker';
import type { PageName } from '../../../../../../../src/kinds/land/planet/land/page/table';
import { FlatGround, type Patch } from '../../../../../../../src/session/things/ground';
import { type Height, patchFrom, rough, type Drawn, picture, over, breathe } from '../ground/under';
import { tops } from '../ground/tops';

it('changes no more than a twentieth of the picture at once, coming down and going up in small steps', async () => {
  const R = 1e6, due: { px: () => number; answer: () => void }[] = [], hills = rough(R), height: Height = (face, level, u, v) => .02 * hills(face, level, u, v);
  const ground = new FlatGround({ seed: 1, gravity: 9.8, oldestGyr: 4 }, R, () => {}, { stop() {}, ask: (job, done, _failed, _reason, px = () => 0) => { due.push({ px, answer: () => done(patchFrom(height, job as unknown as PageName), 0) }); } } as PageMaker<Patch>);
  const ups: number[] = [];
  for (let up = 3e6; up > 500; up /= 1.02) ups.push(up);
  let before: Map<string, Drawn> | undefined, worst = 0;
  const step = (up: number) => {
    const view = over([1, .2, .1], up, R);
    // source: engine/run/jobs/priority.ts compare, the greatest lack first
    for (const { answer } of due.sort((a, b) => b.px() - a.px()).splice(0, 24)) answer();
    const drawn = picture(ground, view);
    if (before) {
      const was = tops(before, view, R), now = tops(drawn, view, R);
      worst = Math.max(worst, now.filter((level, k) => level !== was[k]).length / now.length);
    }
    before = drawn;
  };
  for (let i = 0; i < 100; i++) step(ups[0]!);
  worst = 0;
  for (const up of [...ups, ...[...ups].reverse()]) { step(up); await breathe(); }
  console.log('Most of the picture changed at once', worst);
  expect(worst).toBeLessThan(.05);
  ground.close();
});
