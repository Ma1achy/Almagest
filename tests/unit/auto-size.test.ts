import { expect, it } from 'vitest';
import { AutoSize } from '../../src/ui/auto-size';

/** A machine that takes `ms(ratio)` for a picture, at most 60 a second. `turn`: seconds of motion, then of rest; gives every change. */
function visit(full: number, ms: (ratio: number) => number, runs = false) {
  const a = new AutoSize(() => full), out: { at: number; ratio: number; stand: boolean; moving: boolean }[] = []; let now = 0, pose = 0, left = 0;
  const go = (seconds: number, moving: boolean) => { for (const end = now + 1000 * seconds; now < end;) {
    now += Math.max(1000 / 60, ms(a.ratio)); if (moving) { pose++; left = 5; } const drew = moving || runs || left-- > 0;
    const c = a.step(now, String(pose), drew, !moving && !runs && left <= 0); if (c) { out.push({ at: now, ...c, moving }); left = 5; }
  } };
  a.step(0, '0', false, false); return { a, go, out };
}
it('ends a view that stands at the dots of the screen, unless one picture of it would take too long', () => {
  const { a, go, out } = visit(2, r => 80 * r * r); go(3, true); go(3, false); expect(a.ratio).toBe(2); expect(out).toHaveLength(1); expect(out[0]!.stand).toBe(true);
  const slow = visit(2, r => 900 * r * r); slow.go(20, true); slow.go(20, false); expect(slow.a.ratio).toBe(1); const mid = visit(2, r => 500 * r * r); mid.go(20, true); mid.go(20, false); expect(mid.a.ratio).toBe(1.5);
});
it('never goes under one dot a point, and changes only as a motion begins or under a view that stands', () => {
  const { go, out } = visit(2, r => 80 * r * r); for (let i = 0; i < 6; i++) { go(2, true); go(2, false); }
  for (const c of out) { expect(c.ratio).toBeGreaterThanOrEqual(1); expect(c.stand).toBe(!c.moving); }
  expect(new Set(out.filter(c => c.moving).map(c => c.ratio))).toEqual(new Set([1]));
});
it('keeps the full size in motion too on a machine that draws it in time', () => {
  const { a, go, out } = visit(2, () => 5); for (let i = 0; i < 4; i++) { go(2, true); go(2, false); } const n = out.length;
  for (let i = 0; i < 4; i++) { go(2, true); expect(a.ratio).toBe(2); go(2, false); } expect(out).toHaveLength(n);
});
it('takes no more in motion than the machine can draw, and does not go to and fro', () => {
  const { a, go, out } = visit(2, r => 10 * r * r); for (let i = 0; i < 10; i++) { go(2, true); go(2, false); }
  go(1, true); expect(a.ratio).toBeLessThan(2); const moving = out.filter(c => c.moving).slice(3).map(c => c.ratio); expect(new Set(moving).size).toBeLessThanOrEqual(1);
});
it('sharpens a scene that never rests as far as there is time for', () => {
  const fast = visit(2, () => 5, true); fast.go(8, false); expect(fast.a.ratio).toBe(2); const slow = visit(2, () => 50, true); slow.go(8, false); expect(slow.a.ratio).toBe(1);
});
it('leaves a screen of one dot a point alone', () => { const { a, go, out } = visit(1, () => 60); go(3, true); go(3, false); expect([a.ratio, out.length]).toEqual([1, 0]); });
