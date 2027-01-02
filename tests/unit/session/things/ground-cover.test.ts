import { expect, it } from 'vitest';
import type { PageName } from '../../../../src/kinds/land/planet/land/page/table';
import type { PageMaker } from '../../../../src/kinds/land/planet/land/page/maker';
import { RowRoom } from '../../../../src/engine/render/debug-picture/rows/places';
import { FlatGround, type Patch } from '../../../../src/session/things/ground';
import { over, patchFrom, rough } from '../../kinds/land/planet/land/ground/under';

const R = 1e6;
it('brings what grows in by even steps, though each choice of ground takes several pictures', () => {
  const height = rough(R), view = { ...over([1, .2, .1], 12_000, R), focalPx: 150, widthPx: 250, heightPx: 155 };
  const ground = new FlatGround({ seed: 1, gravity: 9.8, oldestGyr: 4 }, R, () => {}, { stop() {}, ask: (job, done) => { done(patchFrom(height, job as unknown as PageName), 0); } } as PageMaker<Patch>);
  const inner = ground as unknown as { bareShare: number; growsFromS?: number; clothed: boolean };
  let nowS = 1;
  for (let k = 0; k < 20 || !ground.whole; k++) { ground.selectWithin(view, nowS += 1 / 60, new RowRoom(), undefined, Infinity); ground.end(); }
  inner.clothed = true; inner.bareShare = 1; inner.growsFromS = nowS;
  const bare = [1];
  let went = 0;
  for (let k = 0; k < 60; k++) {
    // the eye goes on, so that every choice is a new one, and no time is left for more than one step of it in a picture
    ground.selectWithin({ ...view, eye: view.eye.map(x => x * (1 + 1e-6 * k)) as typeof view.eye }, nowS += 1 / 60, new RowRoom(), undefined, k % 3 === 2 ? Infinity : 0);
    went += Number(k % 3 !== 2 && ground.passing);
    bare.push(ground.bareShare);
  }
  const steps = bare.slice(1).map((share, k) => bare[k]! - share);
  console.log('most of a step', Math.max(...steps), 'least', Math.min(...steps));
  expect(went).toBeGreaterThan(20);
  expect(bare.at(-1)).toBe(0);
  expect(Math.min(...steps), 'never back').toBeGreaterThanOrEqual(0);
  expect(Math.max(...steps)).toBeLessThan(.04);
});
