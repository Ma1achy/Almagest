// The families, kinds and laws of matter: what holds at every distance, and what years do.
import { describe, expect, it } from 'vitest';
import type { Bands } from '../../../src/photometric/body/frame';
import { matterAt } from '../../../src/engine/matter/compose';
import { FAMILIES } from '../../../src/engine/matter/families/index';
import { KINDS, type KindOfMatter } from '../../../src/engine/matter/kinds';
import * as L from '../../../src/engine/matter/laws';
import { matterSkin } from '../../../src/engine/matter/light';
import { packMaterial, unpackMaterial } from '../../../src/engine/matter/row';
import { SUBSTANCES } from '../../../src/engine/matter/substances';
import { NONE, type Cause, type MaterialRow, type V3 } from '../../../src/engine/matter/types';

let state = 11;
const random = () => (state = (state * 48271) % 2147483647) / 2147483647;
const EYE: Bands = { channels: [[[.61, 1]], [[.55, 1]], [[.465, 1]]], z: 0 };
const names = Object.keys(KINDS) as KindOfMatter[], row = (k: KindOfMatter, seed = 1) => unpackMaterial(packMaterial(KINDS[k](seed)));
const lying = new Set<KindOfMatter>(['shingle', 'scree', 'seabed sand', 'soil', 'snow', 'ice', 'leaf', 'gravel', 'dune sand', 'lava rubble', 'asphalt', 'salt crust', 'dry mud', 'old snow', 'blue ice', 'cobbles', 'dark floor']), steep = new Set(names.filter(k => !lying.has(k)));
/** Means over a square `wide` m across, N x N looks with pixels of fp: light sent back, how open, and the whole spread of slope. */
function means(r: MaterialRow, wall: boolean, fp: number, wide: number, N: number, c: Cause) {
  const out = [0, 0, 0, 0, 0], n: V3 = wall ? [0, 1, 0] : [0, 0, 1];
  for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) {
    const u = (a + random()) * wide / N, v = (b + random()) * wide / N, m = matterAt(r, wall ? [u, 0, v] : [u, v, 0], n, fp, c), s = matterSkin(m, EYE), z = Math.max(L.dot(m.n, n), .05);
    [s.sent[0] + s.mirror[0], s.sent[1] + s.mirror[1], s.sent[2] + s.mirror[2], m.open, m.rough ** 2 + 1 / z ** 2 - 1].forEach((x, i) => { out[i]! += x / N / N; });
  }
  return out;
}

describe('the laws', () => {
  it('know their own spread', () => {
    let g = 0;
    const N = 40000, at = (): V3 => [200 * random(), 200 * random(), 200 * random()];
    for (let i = 0; i < N; i++) { const w = L.wave3(at(), 5); g += (w[0] ** 2 + w[1] ** 2) / N; }
    expect(Math.abs(g / L.WAVE_SLOPE2 - 1)).toBeLessThan(.04);
    for (const q of [.03, .1, .3, .5, .8, .95]) { let s = 0; for (let i = 0; i < N; i++) s += L.patches(at(), 1, q, .001, 3) / N; expect(Math.abs(s - q), `share ${q}`).toBeLessThan(.03); }
  });
  it('have the slope of the noise right', () => { for (let i = 0; i < 200; i++) { const p: V3 = [9 * random(), 9 * random(), 9 * random()], w = L.wave3(p, 2), e = 1e-5; for (let k = 0; k < 3; k++) { const q = [...p] as [number, number, number]; q[k]! += e; expect((L.wave3(q, 2)[3] - w[3]) / e).toBeCloseTo(w[k]!, 2); } } });
  it('give a line its true share of a pixel', () => { for (const [wide, fp] of [[.01, .1], [.1, .01], [.05, .05]] as const) { let s = 0; for (let i = 0; i < 20000; i++) s += L.lineOf(Math.abs((i + .5) / 20000 - .5), wide, fp) / 20000; expect(s).toBeCloseTo(wide, 4); } });
});

/** Their patterns are large: a wide look to have enough of them. */
const WIDE = new Set<KindOfMatter>(['ice', 'blue ice', 'salt crust', 'concrete', 'ashlar']);
describe.each(names)('%s', k => {
  it('keeps its light, its shade and its roughness from 0.1 mm to 30 m a pixel', () => {
    for (const age of [0, .7]) {
      const c: Cause = { edge: 0, own: .5, up: steep.has(k) ? 0 : 1, age }, wide = k === 'leaf' ? .08 : WIDE.has(k) ? 80 : 12, r = row(k), far = means(r, steep.has(k), 30, wide, 60, c);
      for (const fp of [1e-4, 3e-3, .03, .3]) {
        const near = means(r, steep.has(k), fp, wide, 60, c);
        for (let i = 0; i < 3; i++) expect(Math.abs(near[i]! - far[i]!) / Math.max(far[i]!, .04), `age ${age}, ${fp} m, channel ${i}: ${near[i]} for ${far[i]}`).toBeLessThan(.08);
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

describe('years', () => {
  const at = (k: KindOfMatter, c: Partial<Cause>) => means(row(k), steep.has(k), .002, 3, 50, { edge: 0, own: .5, up: 0, age: 0, ...c });
  it('are one cause for colour and roughness: a touched edge is lighter and smoother', () => {
    const r = row('laid stone'), of = (edge: number) => { let sent = 0, rough = 0; for (let i = 0; i < 900; i++) { const m = matterAt(r, [i % 30 * .1, 0, Math.floor(i / 30) * .1], [0, 1, 0], .01, { edge, own: .5, up: 0, age: .8 }); sent += matterSkin(m, EYE).sent[1]; rough += m.rough; } return [sent, rough] as const; };
    expect(of(1)[0]).toBeGreaterThan(1.05 * of(0)[0]); expect(of(1)[1]).toBeLessThan(.95 * of(0)[1]);
  });
  it('rust steel, grey wood, dirty plaster; and leave new things clean', () => {
    const steel = [at('worn steel', {}), at('worn steel', { age: 1 })], wood = [at('planks', {}), at('planks', { age: 1 })], wall = [at('plaster', {}), at('plaster', { age: 1 })];
    expect(steel[1]![1]).toBeLessThan(.8 * steel[0]![1]!); expect(steel[1]![0]! / steel[1]![2]!).toBeGreaterThan(1.15 * steel[0]![0]! / steel[0]![2]!);
    expect(wood[1]![0]! / wood[1]![2]!).toBeLessThan(.8 * wood[0]![0]! / wood[0]![2]!); expect(wall[1]![1]).toBeLessThan(.95 * wall[0]![1]!);
    for (const k of names) { const r = row(k), m = matterAt(r, [1, 2, 3], [0, 0, 1], .01, { edge: 1, own: 1, up: 1, age: 0 }); if (r.film !== NONE) expect(m.filmUm).toBeCloseTo(0, 9); }
  });
  it('grow without a step', () => { for (const k of names) { let was: number[] | undefined; for (let a = 0; a <= 1.0001; a += .1) { const now = means(row(k), steep.has(k), .3, 5, 12, { edge: .2, own: .5, up: .3, age: Math.min(a, 1) }); if (was && a > .15) for (let i = 0; i < 3; i++) expect(Math.abs(now[i]! - was[i]!), `${k} ${a}`).toBeLessThan(.13); was = now; } } });
});

it('no family is without a kind but plain', () => { expect(FAMILIES.map((f, i) => i && !names.some(k => row(k).family === i) ? f.id : '').filter(Boolean)).toEqual([]); });
