// Grain has no line where two of the hash's numbers agree (film.wgsl hash).
import { expect, it } from 'vitest';
import film from '../../src/shaders/photometric/film.wgsl?raw';

type U3 = [number, number, number];
/** The shader's hash with the constants its text has. */
const [add] = [...film.matchAll(/var h = v\*1664525u\+vec3u\((\d+)u,(\d+)u,(\d+)u\);/g)].map(m => [+m[1]!, +m[2]!, +m[3]!] as U3);
function hash(v: U3, a: U3): U3 {
  let h = v.map((x, c) => Math.imul(x, 1664525) + a[c]! >>> 0) as U3;
  const last = () => { h = h.map(x => (x ^ x >>> 16) >>> 0) as U3; };
  h = h.map((x, c) => Math.imul(x ^ h[(c + 1) % 3]!, 2246822519) >>> 0) as U3;
  last(); h = h.map(x => Math.imul(x, 3266489917) >>> 0) as U3; last();
  return h;
}
const means = (a: U3) => { const n = 4000, s = [0, 0, 0]; for (let i = 0; i < n; i++) hash(hash([i, i, 7], a), a).forEach((x, c) => { s[c]! += x / 2 ** 32 / n; }); return s; };

it('hashes pixels on the diagonal like any others', () => {
  expect(film).toMatch(/h = \(h\^h\.yzx\)\*2246822519u;\s+h = \(h\^\(h>>vec3u\(16\)\)\)\*3266489917u;\s+return h\^\(h>>vec3u\(16\)\);/);
  for (const m of means(add!)) expect(Math.abs(m - .5)).toBeLessThan(.03);
  // One constant for all three, as it was, leaves a number that never changes there.
  expect(Math.min(...means([1013904223, 1013904223, 1013904223]))).toBe(0);
});
