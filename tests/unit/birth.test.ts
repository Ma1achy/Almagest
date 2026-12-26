import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { coarseNumbers, finishOf, flyOf, mapOf, readFlow, rowOf, sceneNumbers, SEED, THREADS } from '../../src/photometric/body/birth/core';
import { optics, planetLight, sizes, starSpec } from '../../src/photometric/body/birth/optics';
import { bodies, birthOf, type BirthKind, type Cells, type Flow } from '../../src/photometric/body/birth/record';

/** Discs in which planets form, held against the old program (tools/birth/reference.py on cloud/planet-discs-3). */
interface Ref { cells: number[]; values: number[]; filled: number; sum: number[]; star: number[]; planets: number[][]; at?: number[]; gas?: number[]; sand?: number[]; jshape: number[]; jat: number[]; j: number[] }
const ref = JSON.parse(readFileSync(new URL('./birth.reference.json', import.meta.url), 'utf8')) as { shape: Cells['shape']; octaves: number; um: number[]; packets: number; optics: Record<string, number[]>; sand: number[]; planet: number[]; planet2: number[]; kinds: Record<BirthKind, Ref> };
const flow = (n?: string): Flow | null => { if (!n) return null; const b = readFileSync(new URL(`../../src/photometric/body/birth/flow/${n}.flow`, import.meta.url)); return readFlow(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer); };
const off = (a: ArrayLike<number>, b: ArrayLike<number>) => Array.from(a, (x, i) => Math.abs(x - b[i]!) / Math.max(Math.abs(b[i]!), 1e-30));
const near = (a: ArrayLike<number>, b: ArrayLike<number>, share: number) => { expect(a.length).toBe(b.length); expect(Math.max(...off(a, b))).toBeLessThan(share); };

test('grains take and scatter light as the old tables say', () => {
  for (const [um, o] of Object.entries(ref.optics)) near(optics(Number(um)).flat(), o, 1e-6);
  near(sizes(1250, 2000), ref.sand, 1e-6);
  near(planetLight([...ref.um, 21, 12.8, 7.7]), ref.planet, 2e-4); near(planetLight([...ref.um, 21, 12.8, 7.7], true), ref.planet2, 2e-4);
});

const [nr, nt, nf] = ref.shape;
/** Their flows were kept in 32 bits; here all are half floats. */
const ROUNDED = ['giants', 'vortex', 'companion'];
describe.each(Object.entries(ref.kinds) as [BirthKind, Ref][])('%s', (kind, q) => {
  const coarse = ROUNDED.includes(kind), b = birthOf(kind), cells: Cells = { shape: ref.shape, octaves: ref.octaves, by: b.second ? [9, 4, 16] : [6, 3, 8] }, f = flow(b.flow), numbers = sceneNumbers(b, cells, f), rows = Array.from({ length: nt }, (_, j) => rowOf(numbers, j, nr, 0, cells.by, nf));
  test('its star and planets', () => { near(starSpec(b, [...ref.um, 21, 12.8, 7.7]), q.star, 2e-4); near((b.planets ? bodies(b, f!) : []).flatMap(p => [...p.pos, p.disc]).map(x => x + 1e3), q.planets.flat().map(x => x + 1e3), 1e-9); });
  test('its dust and the columns to its star', () => {
    const got: number[] = []; for (let i = 0; i < q.cells.length; i += 3) { const [r, t, p] = q.cells.slice(i, i + 3) as [number, number, number], o = 4 * (r * nf + p); got.push(...rows[t]!.cells.slice(o, o + 4)); }
    near(got, q.values, coarse ? 2e-3 : 1e-6);
    if (q.at) for (const w of ['gas', 'sand'] as const) { /* Half floats cannot tell the emptiest places of a map apart. */ const m = mapOf(numbers, w).map, c = m.length / f!.nr; q[w]!.forEach((x, i) => expect(Math.abs(m[q.at![2 * i]! * c + q.at![2 * i + 1]!]! - x)).toBeLessThan(5e-4 * x + 3e-5)); }
  });
  test('light scattered many times', () => {
    const c = coarseNumbers(b, cells, rows.map(r => r.sums)), n = 4 * q.jshape.reduce((a, x) => a * x), all = new Float64Array(3 * n);
    ref.um.forEach((um, k) => { const o = optics(um).flat(); for (let t = 0; t < THREADS; t++) flyOf(c, o, ref.packets / THREADS, SEED + t).forEach((x, i) => { all[k * n + i]! += x; }); });
    const j = finishOf(c, all, ref.packets, !!b.second), got: number[] = []; for (let i = 0; i < q.jat.length; i += 3) { const [r, t, p] = q.jat.slice(i, i + 3) as [number, number, number], o = 6 * ((r * q.jshape[1]! + t) * q.jshape[2]! + p); got.push(...j.slice(o, o + 6)); }
    const d = got.map((x, i) => Math.abs(x - q.j[i]!)).sort((x, y) => x - y);
    // ln of light and shares of flux. Where a packet took another way for the last bit of a number, noise of so few packets shows.
    expect(d[d.length >> 1]).toBeLessThan(1e-3); expect(d[d.length - 1]).toBeLessThan(coarse ? 2e-2 : 1e-3);
  });
});
