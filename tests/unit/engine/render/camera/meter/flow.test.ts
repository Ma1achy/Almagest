import { expect, it } from 'vitest';
import { histogram, step, uniform, type Patch } from './planet';

const CARD = 4.7, KEY = 1.2, FAINT: Patch[] = [[.9, .7], [.08, 3], [.02, 9]];
function metered(how: number): Float32Array {
  const u = uniform({ world: 1 });
  u.set([CARD, .995, KEY, how], 52);
  return step(u, histogram(FAINT, u));
}

it('photographs a flow by its own faint light, where the light of a night would give way to the look of the sky', () => {
  const [own, night] = [metered(3 + 16), metered(3)];
  expect(own[146]).toBe(1);
  expect(own[148]! * KEY / 9).toBeGreaterThan(.8);
  expect(own[148]! * KEY / 9).toBeLessThan(2.5);
  expect(night[146]).toBeLessThan(.01);
});
