import { expect, it } from 'vitest';
import { AutoSize, type Change, type Dots } from '../../../../src/ui/drawing/auto-size';

/** A machine that takes `ms` for a picture, at most 60 a second, and a view that is moved and stands. Gives every change. */
function visit(full: number, ms: (d: Dots) => number, runs = false) {
  const a = new AutoSize(() => full), out: (Change & { moving: boolean })[] = []; let now = 0, pose = 0, left = 0;
  const go = (seconds: number, moving: boolean) => { for (const end = now + 1000 * seconds; now < end;) {
    now += Math.max(1000 / 60, ms(a.now)); if (moving) { pose++; left = 5; } const drew = moving || runs || left-- > 0;
    const c = a.step(now, String(pose), drew, !moving && !runs && left <= 0); if (c) { out.push({ ...c, moving }); left = 5; }
  } };
  a.step(0, '0', false, false); return { a, go, out };
}
const marched = (per: number, rest = 0) => (d: Dots) => rest * d.picture ** 2 + per * d.march ** 2;

it('begins with the dots of the screen, and a march of one a point', () => { expect(new AutoSize(() => 2).now).toEqual({ picture: 2, march: 1 }); expect(new AutoSize(() => 1).now).toEqual({ picture: 1, march: 1 }); });
it('ends a view that stands with all dots for the march too, unless one picture of it would take too long', () => {
  const { a, go, out } = visit(2, marched(80)); go(3, true); go(3, false); expect(a.now).toEqual({ picture: 2, march: 2 }); expect(out.at(-1)!.stand).toBe(true);
  const slow = visit(2, marched(900)); slow.go(20, true); slow.go(20, false); expect(slow.a.now.march).toBe(1); const mid = visit(2, marched(500)); mid.go(20, true); mid.go(20, false); expect(mid.a.now).toEqual({ picture: 2, march: 1.5 });
});
it('lets the march go down first in motion, and the picture only when that is not enough', () => {
  const { go, out } = visit(2, marched(20, 1)); for (let i = 0; i < 8; i++) { go(2, true); go(2, false); }
  for (const c of out) { expect(c.picture).toBe(2); expect(c.march).toBeGreaterThanOrEqual(1); expect(c.stand).toBe(!c.moving); }
  const slow = visit(2, marched(20, 12)); for (let i = 0; i < 4; i++) { slow.go(2, true); slow.go(2, false); } slow.go(1, true); expect(slow.a.now).toEqual({ picture: 1, march: 1 }); slow.go(3, false); expect(slow.a.now).toEqual({ picture: 2, march: 2 });
});
it('keeps everything in motion too on a machine that draws it in time', () => {
  const { a, go, out } = visit(2, () => 5); for (let i = 0; i < 4; i++) { go(2, true); go(2, false); } const n = out.length;
  for (let i = 0; i < 4; i++) { go(2, true); expect(a.now).toEqual({ picture: 2, march: 2 }); go(2, false); } expect(out).toHaveLength(n);
});
it('takes no more in motion than the machine can draw, and does not go to and fro', () => {
  const { a, go, out } = visit(2, marched(10)); for (let i = 0; i < 10; i++) { go(2, true); go(2, false); }
  go(1, true); expect(a.now.march).toBeLessThan(2); const moving = out.filter(c => c.moving).slice(3).map(c => c.march); expect(new Set(moving).size).toBeLessThanOrEqual(1);
});
it('sharpens a scene that never rests as far as there is time for', () => {
  const fast = visit(2, () => 5, true); fast.go(8, false); expect(fast.a.now.march).toBe(2); const slow = visit(2, marched(28), true); slow.go(8, false); expect(slow.a.now).toEqual({ picture: 2, march: 1 });
});
it('leaves a screen of one dot a point alone', () => { const { a, go, out } = visit(1, () => 60); go(3, true); go(3, false); expect([a.now, out.length]).toEqual([{ picture: 1, march: 1 }, 0]); });
