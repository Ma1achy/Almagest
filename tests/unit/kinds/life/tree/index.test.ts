import { valueOf } from '../../../names/value';
import { expect, it, vi } from 'vitest';
import { LEDGER_BYTES, ledger } from '../../../../../src/core/memory/ledger';
import { ofBunches, ofSprays, ofTimber, ofWood, offFrom, seenBySize, seenFrom } from '../../../../../tools/measure/trees/shows';
import { boughs, sprays } from '../../../../../src/engine/simulate/life/tree/boughs';
import { limbSurface, spraySurface } from '../../../../../src/engine/simulate/life/tree/drawn';
import * as sprayLaw from '../../../../../src/engine/simulate/life/tree/spray.twin';
import { partsOf } from '../../../../../src/engine/simulate/life/tree/parts';
import { sprayShare, SPRAY_STEPS, spraySizes } from '../../../../../src/engine/simulate/life/tree/sprays';
import { STANDS, formOf, leaves, standingLeaves, timber, placeOf, speciesOf } from '../../../../../src/engine/simulate/life/tree/form';
import { LEAVES } from '../../../../../src/engine/simulate/life/tree/detail';
import { CORNER } from '../../../../../src/makers/life/flora/pack';
import { grow } from '../../../../../src/makers/life/flora/grow';
import { cover, tree } from '../../../../../src/kinds/life/tree/world';
import { library } from '../../../../../src/kinds/life/fern/frond';
import { fern } from '../../../../../src/kinds/life/fern/world';
import { SPECIES, suits } from '../../../../../src/makers/life/flora/species';
import { fieldsWith, LEVEL_GROUND } from '../../../../../src/engine/run/fields/near';
import type { Made } from '../../../../../src/makers/shared/records/things';

type P = [number, number, number];
const keys = STANDS.map((_, stand) => ({ species: 'oak', stand, g: 10 }) as const);
const unfold = (w: number): P => { const s = (v: number) => (v << 16 >> 16) / 32767, x = s(w & 0xffff), y = s(w >>> 16), z = 1 - Math.abs(x) - Math.abs(y), q = z < 0 ? [(1 - Math.abs(y)) * (x < 0 ? -1 : 1), (1 - Math.abs(x)) * (y < 0 ? -1 : 1)] : [x, y], l = Math.hypot(q[0]!, q[1]!, z); return [q[0]! / l, q[1]! / l, z / l]; };
function blades(m: Made, see: (a: P, b: P, c: P, lit: number) => void, places = Infinity): void {
  const w = m.words, f = new Float32Array(w.buffer), [most, , lists, corners, puts, n] = w as unknown as [number, number, number, number, number, number];
  for (let i = 0; i < Math.min(n, places); i++) {
    const o = puts + i * 6, last = w[o + 5]!, size = (last & 0xffff) / 65535 * 4, form = last >>> 16 & 255; if (!size) continue;
    const z = unfold(w[o + 3]!), x = unfold(w[o + 4]!), y: P = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]], at = (c: number): P => [0, 1, 2].map(k => f[o + k]! + size * (x[k]! * f[c]! + y[k]! * f[c + 1]! + z[k]! * f[c + 2]!)) as P;
    for (let t = 0; t < most; t += 3) { const c = [0, 1, 2].map(k => corners + w[lists + form * most + t + k]! * CORNER); if ((w[c[0]! + 4]! & 255) <= 127) see(at(c[0]!), at(c[1]!), at(c[2]!), last >>> 28 & 15); }
  }
}
const area = (a: P, b: P, c: P) => { const u = b.map((x, i) => x - a[i]!), v = c.map((x, i) => x - a[i]!); return Math.hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!) / 2; };
it('forms are trees of a sensible size, in bunches that lie close together, and fit the pool', () => {
  for (const key of keys) {
    const f = formOf(key); expect(f.K.H).toBeGreaterThan(10); expect(f.K.H).toBeLessThan(30); const r = f.bunches.map(b => b.reachM).sort((a, b) => a - b); expect(r[r.length >> 1]).toBeLessThan(3); expect(r[r.length - 1]).toBeLessThan(6); expect(f.puts.filter(Boolean).length).toBe(grow(valueOf(speciesOf(key.species)), placeOf(key)).at.length);
    let bytes = 0; for (let l: number = LEAVES.first; l <= LEAVES.last; l++) for (const m of [timber(key, l), leaves(key, l)]) { bytes += m.index.byteLength + m.words.byteLength; expect(m.index.length).toBeLessThan(2e6); } expect(bytes).toBeLessThan(16 * 2 ** 20);
  }
});
it('near leaves keep their area from level to level', () => {
  const sums = [3, 4, 5, 6, 7].map(l => { let sum = 0; blades(leaves(keys[1]!, l), (a, b, c) => { sum += area(a, b, c); }, 40 * 64); return sum; }); for (const x of sums) { expect(x / sums[4]!).toBeGreaterThan(.7); expect(x / sums[4]!).toBeLessThan(1.3); }
});
it('a crown of sprays covers as much of the sky as the grown one, from the side and from above', () => {
  for (const key of [keys[0]!, keys[2]!]) {
    const told = sprays(key), { crown } = partsOf(key), { reachM } = formOf(key), { age } = STANDS[key.stand]!, sizes = spraySizes(key.species, age), limbs = ofWood(limbSurface(told)), full = seenFrom([ofBunches(standingLeaves(key, 6)), ofTimber(timber(key, 6))], reachM, 400);
    for (const n of [600, 2400, 9600] as const) {
      const { sides, top } = offFrom(full, seenBySize(size => [ofSprays(spraySurface(told, crown, n), size, sprayShare(key.species)), show => show(limbs)], sizes[SPRAY_STEPS.indexOf(n)]!, reachM, 400), reachM), said = `${n} sprays of stand ${key.stand}: ${sides.toFixed(3)} from the side, ${top.toFixed(3)} from above`;
      console.log(said);
      for (const share of [sides, top]) expect(Math.abs(share - 1), said).toBeLessThan(.12);
    }
  }
});
it('evaluates the basis once for the six corners of each spray', () => {
  const key = keys[0]!, made = boughs(key), { crown } = partsOf(key);
  const count = SPRAY_STEPS[0], basis = vi.spyOn(sprayLaw, 'treeSprayBasis');
  try {
    const surface = spraySurface(made, crown, count).held(1);
    expect(surface.p).toHaveLength(18 * count);
    expect(surface.f).toHaveLength(6 * count);
    expect(basis).toHaveBeenCalledTimes(count);
  } finally { basis.mockRestore(); }
});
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

it('keeps a grown tree until its bytes are wanted for something else', () => {
  const grown = (seed: number) => formOf({ species: 'beech', stand: 0, g: 10, as: { age: 0.6, crowd: 0.5, seed } });
  const first = grown(1);
  expect(first.K.at).toHaveLength(0);
  expect(grown(1)).toBe(first);
  const others = ledger.map<string, string>('others', () => LEDGER_BYTES);
  others.set('a', '');
  others.delete('a');
  expect(grown(1)).not.toBe(first);
});
