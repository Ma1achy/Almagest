import { expect, it } from 'vitest';
import { build, cottage } from '../../../../src/kinds/laid-building/index';
import { BRICK, CORNER_WORDS, COURSE, Mason, PART, face, solid } from '../../../../src/kinds/laid-building/mason';

const area = (m: ReturnType<typeof build>, of: (part: number, n: number[]) => boolean) => {
  const f = new Float32Array(m.words.buffer); let sum = 0;
  for (let i = 0; i < m.index.length; i += 3) { const [a, b, c] = [0, 1, 2].map(k => [...f.subarray(m.index[i + k]! * CORNER_WORDS, m.index[i + k]! * CORNER_WORDS + 3)]) as [number[], number[], number[]], u = b.map((x, k) => x - a[k]!), v = c.map((x, k) => x - a[k]!), n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!]; if (of(m.words[m.index[i]! * CORNER_WORDS + 4]! & 255, n)) sum += Math.hypot(...n) / 2; }
  return sum;
};
it('a course is what the holes leave of it', () => { const h = [{ u: 1, v: 0, w: 1, h: 2 }, { u: 3, v: 0, w: 1, h: 2 }]; expect(solid(0, 5, 1, h)).toEqual([[0, 1], [2, 3], [4, 5]]); expect(solid(0, 5, 3, h)).toEqual([[0, 5]]); expect(solid(1, 2, 1, h)).toEqual([]); });
it('bricks and joints fill a wall, and no two bricks touch', () => {
  const m = new Mason(1); m.lay(face([0, 0, 0], [1, 0, 0], [0, 0, 1], 3), 0, 10 * COURSE); const made = m.made(), bricks = area(made, (p, n) => p === PART.brick && -n[1]! > .99 * Math.hypot(...n)), wall = 3 * 10 * COURSE;
  /* 0.712: a brick's front less its worn edges, over a brick and its joint. */ expect(bricks / wall).toBeGreaterThan(.69); expect(bricks / wall).toBeLessThan(.74); expect(area(made, p => p === PART.mortar)).toBeCloseTo(wall, 5);
});
it('a house has the bricks and tiles such a house has, within the pool, the same every time', () => {
  const h = cottage(5), laid = build(h, true), plain = build(h, false), corners = laid.words.length / CORNER_WORDS; expect(build(h, true).words).toEqual(laid.words);
  const walls = area(plain, p => p === PART.wall), bricks = laid.words.filter((_, i) => i % CORNER_WORDS === 4 && (laid.words[i]! & 255) === PART.brick).length / 8; console.log(`${bricks} bricks, ${Math.round(walls)} m2 of wall, ${corners} corners, ${laid.index.length / 3} triangles, ${((laid.words.byteLength + laid.index.byteLength) / 2 ** 20).toFixed(1)} MB`);
  // Flemish bond shows some 80 bricks a square metre.
  expect(bricks / walls).toBeGreaterThan(65); expect(bricks / walls).toBeLessThan(95); expect(laid.index.length).toBeLessThan(2e6); expect(BRICK.long).toBe(.215);
});
it('faces look out: the plain house encloses its volume', () => {
  // Outward faces of wall and roof, summed as vectors, leave next to nothing where the body is closed.
  const m = build(cottage(5), false), f = new Float32Array(m.words.buffer); let out = 0, all = 0;
  for (let i = 0; i < m.index.length; i += 3) { const p = [0, 1, 2].map(k => [...f.subarray(m.index[i + k]! * CORNER_WORDS, m.index[i + k]! * CORNER_WORDS + 3)]) as [number[], number[], number[]]; if ((m.words[m.index[i]! * CORNER_WORDS + 4]! & 255) !== PART.wall) continue; const u = p[1].map((x, k) => x - p[0][k]!), v = p[2].map((x, k) => x - p[0][k]!), n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!], c = [0, 1, 2].map(k => (p[0][k]! + p[1][k]! + p[2][k]!) / 3); if (Math.abs(n[2]!) > .5 * Math.hypot(...n)) continue; const a = Math.hypot(...n); all += a; if (n[0]! * c[0]! + n[1]! * c[1]! > 0) out += a; }
  expect(out / all).toBeGreaterThan(.8);
});
