import { expect, it } from 'vitest';
import { askAt } from '../../../../../src/makers/land/terrain/crags';

const heapMB = (x: number, y: number) => askAt('valley', x, y, c => { c.ground(x, y, .02); c.tint(x, y, .02); return c.memory.buffer.byteLength / 2 ** 20; });
it('answers for the ground of the valley without laying its half a million things in every worker', () => {
  const far = heapMB(900, 2400), near = heapMB(1, 6);
  expect(far).toBeLessThan(300);
  expect(near).toBeGreaterThan(far);
  expect(near).toBeLessThan(600);
}, 120_000);
