import { expect, it } from 'vitest';
import { STANDS, crown, formOf, leaves, timber, placeOf, speciesOf } from '../../../src/kinds/tree/form';
import { grow } from '../../../src/makers/flora/grow';
import { cover, handOverM, tree } from '../../../src/kinds/tree/index';
import { library } from '../../../src/kinds/fern/frond';
import { fern } from '../../../src/kinds/fern/index';
import { SPECIES, suits } from '../../../src/makers/flora/species';
import { fieldsWith, LEVEL_GROUND } from '../../../src/engine/fields/near';
import { inPixels, wanted } from '../../../src/engine/choose';
import { MOST_CORNERS } from '../../../src/engine/surface/draws';
import type { Made } from '../../../src/engine/kind';

type P = [number, number, number];
const keys = STANDS.map((_, stand) => ({ species: 'oak', stand, g: 10 }) as const), dot = (a: P, b: P) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unfold = (w: number): P => { const s = (v: number) => (v << 16 >> 16) / 32767, x = s(w & 0xffff), y = s(w >>> 16), z = 1 - Math.abs(x) - Math.abs(y), q = z < 0 ? [(1 - Math.abs(y)) * (x < 0 ? -1 : 1), (1 - Math.abs(x)) * (y < 0 ? -1 : 1)] : [x, y], l = Math.hypot(q[0]!, q[1]!, z); return [q[0]! / l, q[1]! / l, z / l]; };
/** Every leaf triangle of the first `most` places, read from the words as flora.wgsl does. */
function blades(m: Made, see: (a: P, b: P, c: P, lit: number) => void, places = Infinity): void {
  const w = m.words, f = new Float32Array(w.buffer), [most, , lists, corners, puts, n] = w as unknown as [number, number, number, number, number, number];
  for (let i = 0; i < Math.min(n, places); i++) {
    const o = puts + i * 6, last = w[o + 5]!, size = (last & 0xffff) / 65535 * 4, form = last >>> 16 & 255; if (!size) continue;
    const z = unfold(w[o + 3]!), x = unfold(w[o + 4]!), y: P = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]], at = (c: number): P => [0, 1, 2].map(k => f[o + k]! + size * (x[k]! * f[c]! + y[k]! * f[c + 1]! + z[k]! * f[c + 2]!)) as P;
    for (let t = 0; t < most; t += 3) { const c = [0, 1, 2].map(k => corners + w[lists + form * most + t + k]! * 5); if ((w[c[0]! + 4]! & 255) <= 127) see(at(c[0]!), at(c[1]!), at(c[2]!), last >>> 28 & 15); }
  }
}
const area = (a: P, b: P, c: P) => { const u = b.map((x, i) => x - a[i]!), v = c.map((x, i) => x - a[i]!); return Math.hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!) / 2; };
/** Share of a square of 26 m about the crown that is covered, seen from far away along `to`, and how much sky the leaves see that are in front. */
function covered(m: Made, to: P): { share: number; lit: number } {
  const N = 260, side = 26, z = new Float64Array(N * N).fill(-1e9), lit = new Float32Array(N * N), l = Math.hypot(...to), d = to.map(x => x / l) as P, h = Math.hypot(d[0], d[1]), r: P = h > 1e-6 ? [d[1] / h, -d[0] / h, 0] : [1, 0, 0], u: P = [r[1] * d[2] - r[2] * d[1], r[2] * d[0] - r[0] * d[2], r[0] * d[1] - r[1] * d[0]];
  blades(m, (a, b, c, open) => { const q = [a, b, c].map(p => { const e: P = [p[0], p[1], p[2] - 12]; return [(dot(e, r) / side + .5) * N, (dot(e, u) / side + .5) * N, -dot(e, d)] as P; }), A = (q[1]![0] - q[0]![0]) * (q[2]![1] - q[0]![1]) - (q[2]![0] - q[0]![0]) * (q[1]![1] - q[0]![1]); if (!A) return;
    for (let y = Math.max(0, Math.ceil(Math.min(q[0]![1], q[1]![1], q[2]![1]) - .5)); y < N && y + .5 <= Math.max(q[0]![1], q[1]![1], q[2]![1]); y++) for (let x = Math.max(0, Math.ceil(Math.min(q[0]![0], q[1]![0], q[2]![0]) - .5)); x < N && x + .5 <= Math.max(q[0]![0], q[1]![0], q[2]![0]); x++) { const e = (i: number, j: number) => ((q[j]![0] - q[i]![0]) * (y + .5 - q[i]![1]) - (q[j]![1] - q[i]![1]) * (x + .5 - q[i]![0])) / A, s = e(1, 2), t = e(2, 0), g = e(0, 1); if (s < 0 || t < 0 || g < 0) continue; const w = s * q[0]![2] + t * q[1]![2] + g * q[2]![2]; if (w > z[y * N + x]!) { z[y * N + x] = w; lit[y * N + x] = open / 15; } } });
  let n = 0, sum = 0; z.forEach((v, i) => { if (v > -1e8) { n++; sum += lit[i]!; } }); return { share: n / N / N, lit: sum / n };
}

it('forms are trees of a sensible size, in bunches that lie close together, and fit the pool', () => {
  for (const key of keys) {
    const f = formOf(key); expect(f.K.H).toBeGreaterThan(10); expect(f.K.H).toBeLessThan(30); const r = f.bunches.map(b => b.reachM).sort((a, b) => a - b); expect(r[r.length >> 1]).toBeLessThan(3); expect(r[r.length - 1]).toBeLessThan(6); expect(f.puts.filter(Boolean).length).toBe(grow(speciesOf(key.species), placeOf(key)).at.length);
    let bytes = 0; for (let l = 1; l <= 7; l++) for (const m of [timber(key, l), l < 4 ? crown(key, l) : leaves(key, l)]) { bytes += m.index.byteLength + m.words.byteLength; expect(m.index.length).toBeLessThan(2e6); } expect(bytes).toBeLessThan(16 * 2 ** 20);
  }
}, 60000);
it('near leaves keep their area from level to level', () => {
  const sums = [4, 5, 6, 7].map(l => { let sum = 0; blades(leaves(keys[1]!, l), (a, b, c) => { sum += area(a, b, c); }, 40 * 64); return sum; }); for (const x of sums) { expect(x / sums[3]!).toBeGreaterThan(.7); expect(x / sums[3]!).toBeLessThan(1.3); }
}, 60000);
it('the far crown covers as much of the sky as the near one, and shows leaves that lie as open', () => {
  const said: string[] = [];
  for (const key of [keys[0]!, keys[2]!]) for (const to of [[1, 0, .1], [0, 1, .1], [.5, .5, 1.5]] as P[]) {
    const near = covered(leaves(key, 5), to), far = [3, 2, 1].map(l => covered(crown(key, l), to)); said.push(`stand ${key.stand}: near ${near.share.toFixed(3)} (${near.lit.toFixed(2)}), far ${far.map(x => `${x.share.toFixed(3)} (${x.lit.toFixed(2)})`).join(' ')}`);
    for (const x of far) expect(Math.abs(x.share / near.share - 1), said.join('; ')).toBeLessThan(.12);
  }
  console.log(said.join('\n'));
}, 120000);
it('a closed wood is drawn whole: no tree need be left out', () => {
  // Corners of a picture 60 degrees wide with a tree on every 13 m of a level plain, by the kind's own levels; leaves of near trees by bunches.
  const focal = 1700, tallM = 20, key = keys[1]!, f = formOf(key), made = [0, 1, 2, 3, 4, 5, 6, 7].map(l => ({ wood: l ? timber(key, l).index.length : 24, leaf: l === 0 ? 240 : l < 4 ? crown(key, l).index.length : leaves(key, l).index.length })); let sum = 0, trees = 0; const by = new Array(8).fill(0);
  for (let x = -455; x <= 455; x += 13) for (let y = 6; y <= 455; y += 13) { if (Math.hypot(x, y) > 450 || Math.abs(x) > y * .577 + 8) continue; trees++;
    // Farther off it is far wood, with some 200 blades.
    if (Math.hypot(x, y) > handOverM(tallM)) { sum += 1212; by[0] += 1212; continue; }
    const whole = wanted(tree.levels, { tallM }, inPixels(Math.max(.02, Math.hypot(x, y) - f.reachM), focal, 1)); if (whole < 4) { const n = made[whole]!.wood + made[whole]!.leaf; sum += n; by[whole] += n; continue; } sum += made[Math.min(whole, 6)]!.wood; for (const b of f.bunches) { const l = Math.max(4, wanted(tree.levels, { tallM }, inPixels(Math.max(.02, Math.hypot(x + b.at[0], y + b.at[1], b.at[2] - 1.7) - b.reachM), focal, 1))); sum += made[l]!.leaf; by[l] += made[l]!.leaf; } }
  console.log(`${trees} trees in the picture, ${(sum / 1e6).toFixed(1)} million corners; by level, far to near, in millions: ${by.map(x => (x / 1e6).toFixed(2)).join(' ')}`); expect(sum).toBeLessThan(.7 * MOST_CORNERS);
}, 60000);
it('an oak likes a mild wet year, and neither desert nor frost', () => {
  const year = (C: number, mm: number) => Array.from({ length: 12 }, () => ({ kelvin: C + 273.15, rainMm: mm })), n = SPECIES.oak.niche; expect(suits(n, year(10, 2))).toBeGreaterThan(.8); expect(suits(n, year(25, .3))).toBeLessThan(.01); expect(suits(n, year(-10, 2))).toBe(0); expect(suits(n, year(-60, 0))).toBe(0);
});
it('trees own the cover: woods and clearings, dark under the one and light in the other; without trees it is open everywhere', () => {
  const R = 6e6, f = fieldsWith([tree, fern], LEVEL_GROUND), share: number[] = []; expect(f.who('cover')).toBe('tree');
  for (let i = 0; i < 2000; i++) { const p = [.6, i * 20 / R, .8], l = Math.hypot(...p), c = f.at('cover', { body: 'a', dir: p.map(x => x / l) as unknown as P, radiusM: R }); expect(c.share).toBeGreaterThanOrEqual(0); expect(c.share).toBeLessThanOrEqual(.95); expect(c.light).toBeCloseTo(1 - .93 * c.share, 9); share.push(c.share); }
  const most = Math.max(...share); expect(most).toBeGreaterThan(.4); expect(Math.min(...share)).toBeLessThan(.1 * most); for (let i = 1; i < share.length; i++) expect(Math.abs(share[i]! - share[i - 1]!)).toBeLessThan(.6 * most);
  expect(fieldsWith([fern], LEVEL_GROUND).at('cover', { body: 'a', dir: [0, 0, 1], radiusM: R })).toEqual({ share: 0, heightM: 0, light: 1 }); void cover;
});
it('ferns fit a submission each and the pool together', () => { const m = [library(2), library(1), library(0)]; for (const x of m) expect(x.index.length).toBeLessThan(5e5); expect(m.reduce((a, x) => a + x.index.byteLength + x.words.byteLength, 0)).toBeLessThan(14 * 2 ** 20); });

it('keeps a bounded weight of grown trees, not a number of them', () => {
  const grown = (seed: number) => formOf({ species: 'beech', stand: 0, g: 10, as: { age: 0.6, crowd: 0.5, seed } });
  const first = grown(1);
  expect(first.K.at).toHaveLength(0);
  expect(grown(1)).toBe(first);
  for (let seed = 2; seed < 12; seed++) grown(seed);
  expect(grown(11)).toBe(grown(11));
  expect(grown(1)).not.toBe(first);
}, 60_000);
