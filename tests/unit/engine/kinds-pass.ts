/** Checks that every named material passes, a third of them in each of kinds-*.test.ts, which run at once. */
import { describe, expect, it } from 'vitest';
import type { Bands } from '../../../src/photometric/body/frame';
import { matterAt } from '../../../src/engine/matter/compose';
import { KINDS, type KindOfMatter } from '../../../src/engine/matter/kinds';
import * as L from '../../../src/engine/matter/laws';
import { matterSkin } from '../../../src/engine/matter/light';
import { packMaterial, unpackMaterial } from '../../../src/engine/matter/row';
import { SUBSTANCES } from '../../../src/engine/matter/substances';
import { NONE, type Cause, type MaterialRow, type V3 } from '../../../src/engine/matter/types';

let state = 11;
export const random = () => (state = (state * 48271) % 2147483647) / 2147483647;
export const EYE: Bands = { channels: [[[.61, 1]], [[.55, 1]], [[.465, 1]]], z: 0 };
export const names = Object.keys(KINDS) as KindOfMatter[];
export const row = (k: KindOfMatter, seed = 1) => unpackMaterial(packMaterial(KINDS[k](seed)));
const lying: ReadonlySet<KindOfMatter> = new Set<KindOfMatter>(['shingle', 'scree', 'seabed sand', 'soil', 'snow', 'ice', 'leaf', 'gravel', 'dune sand', 'lava rubble', 'asphalt', 'salt crust', 'dry mud', 'old snow', 'blue ice', 'cobbles', 'dark floor']);
export const steep: ReadonlySet<KindOfMatter> = new Set(names.filter(k => !lying.has(k)));
/** Means over a square `wide` m across, N x N looks with pixels of fp: light sent back, how open, and the whole spread of slope. */
export function means(r: MaterialRow, wall: boolean, fp: number, wide: number, N: number, c: Cause) {
  const out = [0, 0, 0, 0, 0], n: V3 = wall ? [0, 1, 0] : [0, 0, 1];
  for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) {
    const u = (a + random()) * wide / N, v = (b + random()) * wide / N, m = matterAt(r, wall ? [u, 0, v] : [u, v, 0], n, fp, c), s = matterSkin(m, EYE), z = Math.max(L.dot(m.n, n), .05);
    [s.sent[0] + s.mirror[0], s.sent[1] + s.mirror[1], s.sent[2] + s.mirror[2], m.open, m.rough ** 2 + 1 / z ** 2 - 1].forEach((x, i) => { out[i]! += x / N / N; });
  }
  return out;
}

/** Their patterns are large: a wide look to have enough of them. */
const WIDE = new Set<KindOfMatter>(['ice', 'blue ice', 'salt crust', 'concrete', 'ashlar']);
export const kindsPass = (part: number): void => describe.each(names.filter((_, i) => i % 3 === part))('%s', k => {
  it('keeps its light, its shade and its roughness from 0.1 mm to 30 m a pixel', () => {
    for (const age of [0, .7]) {
      const c: Cause = { edge: 0, own: .5, up: steep.has(k) ? 0 : 1, age }, wide = k === 'leaf' ? .08 : WIDE.has(k) ? 80 : 12, r = row(k), 
        // One leaf has a few dead patches as large as a third of it: eight of them have a mean.
        look = (fp: number) => { if (k !== 'leaf') return means(r, steep.has(k), fp, wide, 60, c); const all = [1, 2, 3, 4, 5, 6, 7, 8].map(s => means(row(k, s), false, fp, wide, 40, c)); return all[0]!.map((_, i) => all.reduce((a, x) => a + x[i]!, 0) / 8); }, far = look(30);
      for (const fp of [1e-4, 3e-3, .03, .3]) {
        const near = look(fp);
        for (let i = 0; i < 3; i++) expect(Math.abs(near[i]! - far[i]!) / Math.max(far[i]!, .04), `age ${age}, ${fp} m, channel ${i}: ${near[i]} for ${far[i]}`).toBeLessThan(k === 'leaf' ? .12 : .08);
        expect(Math.abs(near[3]! - far[3]!), `age ${age}, ${fp} m, open ${near[3]} for ${far[3]}`).toBeLessThan(.06);
        expect(Math.sqrt(near[4]!) / Math.sqrt(far[4]!), `age ${age}, ${fp} m, rough`).toBeGreaterThan(.7); expect(Math.sqrt(near[4]!) / Math.sqrt(far[4]!)).toBeLessThan(1.4);
      }
    }
  });
  it('is a surface: shares add up, a normal of length 1, numbers in range', () => {
    for (let i = 0; i < 400; i++) {
      const z = 2 * random() - 1, a = 7 * random(), q = Math.sqrt(1 - z * z), r = row(k, i), m = matterAt(r, [90 * random(), 90 * random(), 90 * random()], [q * Math.cos(a), q * Math.sin(a), z], 10 ** (-5 + 6 * random()), { edge: random(), own: random(), up: z, age: random() });
      expect(m.share.reduce((x, y) => x + y, 0)).toBeCloseTo(1, 6); expect(Math.hypot(...m.n)).toBeCloseTo(1, 6);
      m.share.forEach((x, j) => { expect(x).toBeGreaterThan(-1e-9); if (m.sub[j] === NONE) expect(x).toBeLessThan(1e-9); });
      for (const x of [m.rough, m.open]) { expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThanOrEqual(1); }
      expect(m.shade).toBeGreaterThan(.3); expect(m.shade).toBeLessThan(1.7); expect(m.filmUm).toBeGreaterThanOrEqual(0); expect(m.thickM).toBeGreaterThanOrEqual(0);
    }
  });
  it('has relatives by seed', () => { const p: V3 = [.0313, .017, .0419], c: Cause = { edge: 0, own: .5, up: 1, age: .5 }, all = new Set(Array.from({ length: 12 }, (_, s) => JSON.stringify(matterAt(row(k, s + 1), p, [0, .6, .8], 1e-4, c)))); expect(all.size).toBe(12); });
  it('names films that are opaque where they are whole', () => { const r = row(k); if (r.film !== NONE) expect(2e-6 * r.filmUm * SUBSTANCES[r.film]!.scatterPerM!).toBeGreaterThan(2.8); });
});
