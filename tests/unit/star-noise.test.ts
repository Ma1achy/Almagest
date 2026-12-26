/** The noise and the web of the Sun off the card, at the places the shader is held to (tools/star/known.txt, made by the study's own kernels). */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import type { V3 } from '../../src/photometric/body/light';
import { starCanopy, starNetwork, starNoise, starWall } from '../../src/photometric/body/star-noise';
const rows = readFileSync(new URL('../../tools/star/known.txt', import.meta.url), 'utf8').split('\n').map(l => l.trim().split(/\s+/)), of = (k: string) => rows.filter(r => r[0] === k).map(r => r.slice(1).map(Number)), star = of('star')[0]!;
it('is the noise of the study, and its cells', () => { for (const r of of('noise')) { expect(Math.abs(starNoise(r[0]!, r[1]!, r[2]!, 77) - r[3]!)).toBeLessThan(5e-5); expect(Math.abs(starWall(r[0]!, r[1]!, r[2]!, 77, .37) - r[6]!)).toBeLessThan(5e-5); } expect(of('noise').length).toBeGreaterThan(10); });
it('is the web of the study', () => {
  // star: m (1 to 3), source surface, seed, hours, Mm, granule, spread, life, supergranule.
  let most = 0, seen = 0; for (const r of of('surface')) { const l = Math.hypot(r[0]!, r[1]!, r[2]!), a = starNetwork([r[0]! / l, r[1]! / l, r[2]! / l], .16, star[5]!, star[11]!, star[6]!); most = Math.max(most, Math.abs(a - r[12]!)); seen = Math.max(seen, r[12]!); }
  expect(seen).toBeGreaterThan(.3); expect(most).toBeLessThan(1e-3);
});
it('is the low field of the study, over quiet places and beside spots', () => {
  const k = JSON.parse(readFileSync(new URL('./data-star-canopy.json', import.meta.url), 'utf8')) as { m: V3; rss: number; seed: number; size: number; net: number; h: number; poles: number[][]; at: V3[]; field: number[][] }, f = { m: k.m, rss: k.rss, poles: k.poles.map(p => ({ at: p.slice(0, 3) as V3, q: p[3]! })) };
  k.at.forEach((p, i) => { const mine = starCanopy(f, p, k.h, k.seed, k.size, k.net), old = k.field[i]!; expect(Math.hypot(...mine.map((x, j) => x - old[j]!)) / Math.hypot(...old), `place ${i}`).toBeLessThan(2e-3); });
});
