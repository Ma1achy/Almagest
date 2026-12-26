/** Over an open page of a phone the thing one looks at is drawn beside the middle: no turn, the same lens, and the camera as it was afterwards. */
import { expect, it } from 'vitest';
import { rig } from './rig';

it('moves what is looked at, and gives the camera back to the last digit', () => {
  for (const scene of ['spiral', 'system:1719', 'two-suns']) {
    const r = rig(234, 507), e = r.engine, c = r.session.camera; r.m.attach(e); if (scene !== 'spiral') { e.loadScene(scene); r.run(20); } r.m.turn('orbit'); r.run(1);
    const at = e.system ? e.nearest()!.position : c.panGal.slice() as [number, number, number], from = e.project(at)!, lens = e.focal(), rows = JSON.stringify(e.axes()), was = JSON.stringify(c), back = e.asideBy(20, -150)!; expect(back, scene).toBeTruthy();
    const to = e.project(at)!; expect(to[0] - from[0], scene).toBeCloseTo(20, 0); expect(to[1] - from[1], scene).toBeCloseTo(-150, 0); expect(e.focal()).toBe(lens); expect(JSON.stringify(e.axes())).toBe(rows);
    back(); expect(JSON.stringify(c), scene).toBe(was); expect(e.asideBy(0, 0)).toBeNull(); r.m.turn('fly'); expect(e.asideBy(20, 20)).toBeNull();
  }
});
