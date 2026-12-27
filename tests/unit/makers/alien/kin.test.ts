/** What the imagined life of a world has in common (src/makers/alien/life/kin.ts). */
import { expect, it } from 'vitest';
import { kinOf } from '../../../../src/makers/alien/life/kin';

const many = Array.from({ length: 400 }, (_, i) => kinOf(Math.imul(i + 1, 2654435761) >>> 0, 5200));
it('is the same for the same seed and star, and another for another seed', () => { expect(kinOf(7, 5000)).toEqual(kinOf(7, 5000)); expect(kinOf(7, 5000)).not.toEqual(kinOf(8, 5000)); });
it('takes the light its star gives: only the pigment hangs on the star', () => {
  const [red, sun] = [kinOf(7, 3000), kinOf(7, 5772)]; expect(red.pigment.peakNm).toBeGreaterThan(sun.pigment.peakNm + 40); const { pigment: a, ...x } = red, { pigment: b, ...y } = sun; expect(x).toEqual(y); expect(a.lean).toBe(b.lean);
  // Under a sun like ours the main pigment sits at some 608 nm, 12 to either side.
  expect(Math.abs(sun.pigment.peakNm - 607.8)).toBeLessThan(12.1);
});
it('keeps every share between nothing and all, and has some of every build', () => {
  for (const k of many) for (const v of [...k.pigment.sent, ...k.skin, ...k.marks]) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(1); }
  expect(new Set(many.map(k => k.sides)).size).toBe(4); expect(new Set(many.map(k => k.frame)).size).toBe(3); expect(new Set(many.map(k => k.whorl)).size).toBe(4);
  const glow = many.filter(k => k.glowNm !== null).length / many.length; expect(glow).toBeGreaterThan(0.65); expect(glow).toBeLessThan(0.85);
});
