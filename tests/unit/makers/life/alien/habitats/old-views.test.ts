import { expect, it } from 'vitest';
import { broken } from '../../../../../../src/core/result';
import { view } from '../../../../../../src/makers/life/alien/habitats/views';
import type { Scene } from '../../../../../../src/makers/life/alien/living-ground/kit';
import { VIEWS } from '../../../../../../src/makers/life/alien/island-ecology/views';
import { WORLDVIEWS } from '../../../../../../src/makers/life/alien/island-ecology/worlds';
import old from './old-views.reference.json';

interface Seen { scene: Scene; view: Record<string, unknown> }
const long = it.runIf(!!process.env.ALIEN_LONG);
const made = (name: string): Seen => {
  if (name in WORLDVIEWS) return WORLDVIEWS[name]!({});
  if (name in VIEWS) return VIEWS[name]!({});
  const result = view(name, {});
  return result.ok ? result.value : broken(`No view ${name}`);
};
// source: cloud/wild-worlds a1f5b459d, whose alien-lands is the later copy; a rock the old scene put as an instance is now kept as a record
function holds(name: keyof typeof old): void {
  const was = old[name], now = made(name), put: number[][] = [];
  now.scene.instances((_o, m) => put.push([m[3]!, m[7]!, m[11]!]));
  for (const r of now.scene.rocks) put.push([r.stand.x, r.stand.y, r.stand.z]);
  (now.view.eye as number[]).forEach((x, i) => expect(x).toBeCloseTo(was.eye[i]!, 2));
  (now.view.look as number[]).forEach((x, i) => expect(x).toBeCloseTo(was.look[i]!, 2));
  expect(Math.abs(put.length - was.count)).toBeLessThanOrEqual(5);
  let found = 0;
  for (const p of was.some) if (put.some(q => Math.abs(q[0]! - p[0]!) < 0.05 && Math.abs(q[1]! - p[1]!) < 0.05 && Math.abs(q[2]! - p[2]!) < 0.05)) found++;
  expect(found, `${name}: of ${was.some.length} old places`).toBeGreaterThanOrEqual(196);
}

it('fungus stands as the old program set it out', () => holds('fungus'));
it('vesper stands as the old program set it out', () => holds('vesper'));
it('salina-eye stands as the old program set it out', () => holds('salina-eye'));
long('salina-wide stands as the old program set it out', () => holds('salina-wide'));
long('tethra-eye stands as the old program set it out', () => holds('tethra-eye'));
long('umbra stands as the old program set it out', () => holds('umbra'));
long('floor-night stands as the old program set it out', () => holds('floor-night'));
