import { expect, it } from 'vitest';
import { len } from '../../../../../../../src/core/math/vec';
import { FlatGround, SIDE, type Patch } from '../../../../../../../src/session/things/ground';
import type { PageMaker } from '../../../../../../../src/kinds/land/planet/land/page/maker';
import { over, patchFrom, picture } from '../ground/under';

it('restricts a complete family without texels to its parent and leaves the original height under an unfinished family', () => {
  const radiusM = 10000, view = over([1, 0, 0], 12000, radiusM);
  const measure = (omit: number) => {
    const ground = new FlatGround({ seed: 2, gravity: 1, oldestGyr: 1, planet: { giant: {} } } as never, radiusM, () => {}, {
      stop() {}, ask(job, done) {
        const q = (job.i & 1) + 2 * (job.j & 1);
        if (job.level > 1 || job.level && q === omit) return;
        const page = patchFrom((_, level, u, v) => level * 10 * (u * u + v * v), { ...job, ball: 0 });
        done(page, 0);
      },
    } as PageMaker<Patch>);
    for (let i = 0; i < 4; i++) picture(ground, view);
    const root = ground.select(view).find(p => p.name.level === 0 && p.name.face === 0)!;
    const points = ground.page(root)!.pointsM;
    ground.close();
    return len(points[SIDE / 2 * (SIDE + 2)]!) - radiusM;
  };
  expect(measure(3)).toBeCloseTo(0);
  const meanM = 10 / (SIDE * SIDE);
  expect(measure(-1)).toBeCloseTo(meanM, 8);
});
