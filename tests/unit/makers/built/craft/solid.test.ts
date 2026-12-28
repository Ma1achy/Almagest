import { expect, it } from 'vitest';
import { madeAt } from '../../../../../src/makers/built/craft/pieces';
import { Solid, TAU, frameAt, face, needed, transformPoint } from '../../../../../src/makers/built/craft/solid';

it('a piece is turned as its frame says', () => {
  const t = face([1, 2, 3], [.3, -.5, .8], [0, 1, .2]), { at: p, turn: q } = madeAt(t), v = [.4, -1.1, .7] as const;
  const c = (a: readonly number[], b: readonly number[]) => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!], k = c(q, v).map(x => 2 * x), w = c(q, k);
  transformPoint(t, v).forEach((x, i) => expect(p[i]! + v[i]! + q[3] * k[i]! + w[i]!).toBeCloseTo(x, 6));
});
it('a simpler line stays as near as asked, and keeps its ends', () => {
  const p = Array.from({ length: 41 }, (_, i) => [Math.cos(i / 40 * Math.PI), Math.sin(i / 40 * Math.PI)] as const);
  for (const off of [.2, .02, .002]) {
    const q = needed(p, off); expect(q[0]).toBe(p[0]); expect(q.at(-1)).toBe(p[40]);
    for (let i = 1; i < q.length; i++) expect(1 - Math.hypot(q[i]![0] + q[i - 1]![0], q[i]![1] + q[i - 1]![1]) / 2).toBeLessThan(off * 1.05);
  }
  expect(needed(p, .02).length).toBeLessThan(needed(p, .002).length);
});
it('faces look outward: a closed body holds the volume its corners say', () => {
  const volume = (draw: (m: Solid) => void) => { const m = new Solid(0); draw(m); const { index, words } = m.made(), f = new Float32Array(words.buffer), p = (i: number) => f.subarray(6 * index[i]!, 6 * index[i]! + 3); let v = 0;
    for (let i = 0; i < index.length; i += 3) { const [a, b, c] = [p(i), p(i + 1), p(i + 2)]; v += (a[0]! * (b[1]! * c[2]! - b[2]! * c[1]!) + a[1]! * (b[2]! * c[0]! - b[0]! * c[2]!) + a[2]! * (b[0]! * c[1]! - b[1]! * c[0]!)) / 6; } return v; };
  expect(volume(m => m.block(frameAt([5, 1, 2]), [1, 2, 3], 0, 0))).toBeCloseTo(6, 4);
  expect(volume(m => m.block(frameAt([5, 1, 2]), [1, 2, 3], .1, 0))).toBeGreaterThan(5.8);
  expect(volume(m => m.rod([1, 1, 0], [1, 1, 4], .5, 96, 0))).toBeCloseTo(Math.PI, 2);
  expect(volume(m => m.ball([3, 0, 0], 1, 96, 0))).toBeCloseTo(4 / 3 * Math.PI, 1);
  expect(volume(m => m.ring(frameAt([0, 0, 0]), 2, .5, 96, 48, 0))).toBeCloseTo(TAU * 2 * Math.PI * .25, 0);
});
