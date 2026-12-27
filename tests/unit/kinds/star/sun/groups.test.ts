/** Magnetic pairs of a star against the study's own maker (cloud/stars-look-3, stars-close/star.py): the same seed, the same pairs. */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { groupOf, mirrored, pcg3, rand, starPairs, type Draw, type StarBelts } from '../../../../../src/makers/field/star/sun-groups';
const known = JSON.parse(readFileSync(new URL('../feeding/pairs.json', import.meta.url), 'utf8')) as { pcg: number[][]; rand: number[][]; stars: (StarBelts & { name: string; seed: number; at: { day: number; pairs: number[][] }[] })[] };
it('hashes as the study does', () => { for (const [a, b, c, ...o] of known.pcg) expect(pcg3(a!, b!, c!)).toEqual(o); for (const r of known.rand) expect(rand(r[0]!, ...r.slice(1, -1))).toBe(r.at(-1)); });
it.each(known.stars.flatMap(s => s.at.map(a => [`${s.name} on day ${a.day}`, s, a] as const)))('makes the pairs of the %s', (_, s, a) => {
  const mine = starPairs(s.seed, a.day, s); expect(mine).toHaveLength(a.pairs.length);
  mine.forEach((p, i) => [...p.plus, ...p.minus, p.q, p.age, p.life, p.area, p.lat, p.uid].forEach((x, k) => { const y = a.pairs[i]![k]!; expect(Math.abs(x - y), `pair ${i}, number ${k}`).toBeLessThanOrEqual(1e-9 * Math.max(1, Math.abs(y))); }));
});
it('breaks a pair into a group that keeps the flux of each sign, and into the kinds of pieces the study has', () => {
  const sun = known.stars[0]!, pairs = starPairs(sun.seed, sun.at[0]!.day, sun); let k = 0;
  // Any even source will do for what is checked here.
  const d: Draw = { u: () => rand(77, k++), n: () => Math.sqrt(-2 * Math.log(Math.max(rand(78, k++), 1e-9))) * Math.cos(2 * Math.PI * rand(79, k)) };
  for (const p of pairs) {
    const g = groupOf(p, d); expect(g).toHaveLength(1 + 3 + 4 + 7 + 6 + 2);
    for (const s of [1, -1]) expect(Math.abs(g.filter(x => Math.sign(x.q) === s).reduce((a, x) => a + x.q, 0) / (s * p.q * 1.06) - 1)).toBeLessThan(1e-9);
    g.forEach(x => { const r = Math.hypot(...x.at); expect(r).toBeLessThan(1 - 2.4e-3); expect(r).toBeGreaterThan(.6); });
  }
  const far = mirrored(pairs, 2.5); expect(far).toHaveLength(2 * pairs.length); far.forEach(x => expect(Math.hypot(...x.at)).toBeGreaterThan(2.5));
  expect(pairs.length * 23 + far.length).toBe(350);
});
