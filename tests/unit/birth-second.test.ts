/** The second pass's own discs, ten discs from seeds, and the finer piece of the grid about a near eye, held against the old programs (tools/birth/reference-3.py). */
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { readFlow, rowOf, sceneNumbers, wedgeRow } from '../../src/photometric/body/birth/core';
import { marchNumbers, MarchRows } from '../../src/photometric/body/birth/layer';
import { starSpec } from '../../src/photometric/body/birth/optics';
import { at, bodies, birthOf, type BirthKind, type Cells, type Flow } from '../../src/photometric/body/birth/record';
import { seededBirth, seedOfSheet } from '../../src/photometric/body/birth/seeded';
import { wedgeBytes, wedgeFor, wedgesIn, type Wedge } from '../../src/photometric/body/birth/wedge';
import marchWgsl from '../../src/shaders/photometric/body/birth/march.wgsl?raw';
import noiseWgsl from '../../src/shaders/photometric/body/birth/noise.wgsl?raw';
import { able, runNative } from './made/native';

interface Ref { cells: number[]; values: number[]; star: number[]; planets: number[][]; lum: number; teff: number; glow: [number, number[], number[]][]; mass?: number; incl?: number; flow?: string }
const ref = JSON.parse(readFileSync(new URL('./birth-second.json', import.meta.url), 'utf8')) as { shape: Cells['shape']; octaves: number; um: number[]; kinds: Record<string, Ref>; lumps: number[][]; wedge: { r1: number; r2: number; phi: number; half: number; lat: number; shape: [number, number, number]; octaves: number; cells: number[]; values: number[]; read: number[][] } };
const flow = (n?: string): Flow | null => { if (!n) return null; const b = readFileSync(new URL(`../../src/photometric/body/birth/flow/${n}.flow`, import.meta.url)); return readFlow(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer); };
const most = (a: ArrayLike<number>, b: ArrayLike<number>) => { expect(a.length).toBe(b.length); return Math.max(...Array.from(a, (x, i) => Math.abs(x - b[i]!) / Math.max(Math.abs(b[i]!), 1e-30))); }, e: [number, number, number] = [0, 0, 1];
describe.each(Object.entries(ref.kinds) as [BirthKind, Ref][])('%s', (kind, q) => {
  test('its star, planets, jet and wind', () => {
    const b = birthOf(kind), f = flow(b.flow); expect(b.lum / q.lum).toBeCloseTo(1, 9); expect(b.teff / q.teff).toBeCloseTo(1, 9); expect(most(starSpec(b, [...ref.um, 21, 12.8, 7.7]), q.star)).toBeLessThan(2e-4);
    expect(most((b.planets ? bodies(b, f!) : []).flatMap(p => [...p.pos, p.disc]).map(x => x + 1e3), q.planets.flat().map(x => x + 1e3))).toBeLessThan(1e-9);
    const { data } = marchNumbers(b, { dust: null, light: null, flow: f }, null, { channels: ref.um.map(u => [[u, 1]]) as [number, number][][], z: 0 } as never, { near: e, away: 1, right: e, up: e, fwd: e, pixel: 1, width: 1, height: 1 }), p = data.slice(MarchRows.float('painted'), MarchRows.float('painted') + 16);
    for (const [which, light, shape] of q.glow) { const o = 8 * (which - 1); expect(most(Array.from(p.slice(o, o + 3)).map(x => x + 1e-15), light.map(x => x + 1e-15))).toBeLessThan(1e-6); expect(most(p.slice(o + 3, o + 6), shape.slice(0, 3))).toBeLessThan(1e-6); }
    for (const which of [1, 2]) if (!q.glow.some(g => g[0] === which)) expect(Array.from(p.slice(8 * (which - 1), 8 * which - 5))).toEqual([0, 0, 0]);
  });
  test('its dust and the columns to its star', () => {
    const b = birthOf(kind), cells: Cells = { shape: ref.shape, octaves: ref.octaves, by: [9, 4, 16] }, numbers = sceneNumbers(b, cells, flow(b.flow)), rows = new Map<number, ArrayLike<number>>(), got: number[] = [];
    for (let i = 0; i < q.cells.length; i += 3) { const [r, t, p] = q.cells.slice(i, i + 3) as [number, number, number], o = 4 * (r * ref.shape[2] + p); if (!rows.has(t)) rows.set(t, rowOf(numbers, t, ref.shape[0], 0, cells.by, ref.shape[2]).cells); for (let k = 0; k < 4; k++) got.push(rows.get(t)![o + k]!); }
    const m = most(got, q.values); console.log(kind, 'dust, most off', m.toExponential(1)); expect(m).toBeLessThan(1e-5);
  });
});
test('a seed draws the old mass, flow and side', () => { for (let n = 1; n <= 10; n++) { const s = seededBirth(seedOfSheet(n)), q = ref.kinds[`seed-${n}`]!; expect(s.mass).toBeCloseTo(q.mass!, 9); expect(s.from).toBeCloseTo(q.incl!, 9); expect(s.birth.flow).toBe(q.flow); } });

const w = ref.wedge, wedge: Wedge = { r1: w.r1, r2: w.r2, mid: w.phi, half: w.half, lat: w.lat, shape: w.shape, octaves: w.octaves }, giants = birthOf('giants'), [nr, nt, nf] = w.shape;
const rows = () => { const numbers = sceneNumbers(giants, { shape: ref.shape, octaves: ref.octaves, by: [6, 3, 8] }, flow('giants')), all = new Float32Array(4 * nr * nt * nf); for (let j = 0; j < nt; j++) { const g = wedgeRow(numbers, wedge, j, 0) as Float32Array; for (let i = 0; i < nr; i++) all.set(g.subarray(4 * i * nf, 4 * (i + 1) * nf), 4 * (i * nt + j) * nf); } return all; };
test('a finer piece holds the old dust', () => {
  const all = rows(), dust: number[] = [], columns: number[] = []; for (let i = 0; i < w.cells.length; i += 3) { const [r, t, p] = w.cells.slice(i, i + 3) as [number, number, number], o = 4 * ((r * nt + t) * nf + p), v = w.values.slice(4 * i / 3, 4 * i / 3 + 4); for (const k of [0, 1]) dust.push(Math.abs(all[o + k]! - v[k]!) / Math.max(v[k]!, 1e-12)); for (const k of [2, 3]) columns.push(Math.abs(all[o + k]! / Math.max(v[k]!, 1e-30) - 1)); }
  dust.sort((a, b) => a - b); columns.sort((a, b) => a - b); console.log('wedge: dust off, middle', dust[dust.length >> 1]!.toExponential(1), 'most', dust.at(-1)!.toExponential(1), 'columns, middle', columns[columns.length >> 1]!.toExponential(1), '90 %', columns[Math.floor(.9 * columns.length)]!.toExponential(1)); expect(dust[Math.floor(.95 * dust.length)]).toBeLessThan(3e-3); expect(columns[columns.length >> 1]).toBeLessThan(.1);
});
test('a near eye has a finer piece where it looks, a far one none', () => {
  const r = 46.08, a = 4.732, P = (R: number, f: number, z: number): [number, number, number] => [R * Math.cos(f), R * Math.sin(f), z], eye = P(r + 2.6, a + .125, 3.3), to = P(r - 4, a - .055, -.9), q = wedgeFor(giants, eye, to.map((x, i) => x - eye[i]!) as [number, number, number])!;
  expect(q.r1).toBeLessThan(.75 * r); expect(q.r2).toBeGreaterThan(1.6 * r); expect(Math.abs(Math.sin(q.mid - a))).toBeLessThan(.2); expect(wedgeFor(giants, [0, -8000, 9000], [0, 1, -1])).toBeNull(); expect(at(giants, 'rd')).toBe(120);
  expect(wedgeFor(giants, eye.map(x => x * 1.0001) as [number, number, number], to.map((x, i) => x - eye[i]!) as [number, number, number])).toEqual(q);
});
test('a finer piece takes no more than a quarter of what is free, a quick one before it', () => {
  const GB = 2 ** 30; for (const free of [0, .1, .3, .5, 1, 1.5, 2, 3, 6]) for (const s of wedgesIn(free * GB)) expect(wedgeBytes(s.shape)).toBeLessThanOrEqual(free * GB / 4);
  expect(wedgesIn(.05 * GB)).toEqual([]); expect(wedgesIn(.5 * GB).length).toBe(1); expect(wedgesIn(2 * GB).map(s => s.shape[0])).toEqual([280, 452]); expect(wedgesIn(6 * GB).map(s => s.shape)).toEqual([[280, 140, 400], [560, 280, 800]]);
});
const cut = (name: string) => { const i = marchWgsl.search(new RegExp(`fn ${name}\\(`)); return marchWgsl.slice(i, marchWgsl.indexOf('\n}\n', i) + 3); };
describe.skipIf(!able)('the shader on the processor', () => {
  test('lumps finer than the grid', () => {
    const code = `const PI = 3.14159265;\n${noiseWgsl}\n${cut('lumps')}\n@group(0) @binding(0) var<storage, read> q: array<vec4f>;\n@group(0) @binding(1) var<storage, read_write> told: array<vec4f>;\n@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let a = q[2u * id.x]; told[id.x] = vec4f(lumps(a.x, a.y, a.z, a.w, q[2u * id.x + 1u].x, 3, 33)); }`;
    const told = runNative(code, [Float32Array.from(ref.lumps.flatMap(l => [...l.slice(0, 5), 0, 0, 0])), new Float32Array(4 * ref.lumps.length)], ref.lumps.length), off = ref.lumps.map((l, i) => Math.abs(told[4 * i]! - l[5]!)).sort((a, b) => a - b); console.log('lumps off, middle', off[off.length >> 1]!.toExponential(1), 'most', off.at(-1)!.toExponential(1)); expect(off[Math.floor(.9 * off.length)]).toBeLessThan(.02);
  });
  test('the finer piece is read as the old one', () => {
    const code = `const PI = 3.14159265;\nstruct March { wedge: vec4f, wedge_b: vec4f }\n@group(0) @binding(0) var<uniform> m: March;\n@group(0) @binding(1) var<storage, read> cells: array<vec4f>;\n@group(0) @binding(2) var<storage, read> q: array<vec4f>;\n@group(0) @binding(3) var<storage, read_write> told: array<vec4f>;
fn at_cell(p: vec3i) -> vec4f { return cells[(p.z * ${nt} + p.y) * ${nf} + p.x] * 65536.0; }
fn pick(at: vec3f) -> vec4f { let p = at * vec3f(${nf}.0, ${nt}.0, ${nr}.0) - 0.5; let i = vec3i(floor(p)); let f = p - floor(p); return mix(mix(mix(at_cell(i), at_cell(i + vec3i(1, 0, 0)), f.x), mix(at_cell(i + vec3i(0, 1, 0)), at_cell(i + vec3i(1, 1, 0)), f.x), f.y), mix(mix(at_cell(i + vec3i(0, 0, 1)), at_cell(i + vec3i(1, 0, 1)), f.x), mix(at_cell(i + vec3i(0, 1, 1)), at_cell(i + vec3i(1, 1, 1)), f.x), f.y), f.z); }
struct Wedge { v: vec4f, share: f32 }\n${cut('read_wedge').replace(/textureSampleLevel\(wedge, around, (.*?), 0\.0\)/, 'pick($1)')}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let a = q[id.x]; let g = read_wedge(a.x, a.y, a.z); told[2u * id.x] = g.v; told[2u * id.x + 1u] = vec4f(g.share); }`;
    const told = runNative(code, [Float32Array.of(w.r1, Math.log(w.r2 / w.r1) / nr, w.lat, w.phi, w.half, nr, nt, nf), rows(), Float32Array.from(w.read.flatMap(p => [...p.slice(0, 3), 0])), new Float32Array(8 * w.read.length)], w.read.length); let share = 0, inside = 0; const dust: number[] = [];
    w.read.forEach((p, i) => { share = Math.max(share, Math.abs(told[8 * i + 4]! - p[3]!)); if (p[3]! > 0) { inside++; if (p[4]! > 1e-9) dust.push(Math.abs(told[8 * i]! / p[4]! - 1)); } }); dust.sort((a, b) => a - b); console.log('read: inside', inside, 'share off', share.toExponential(1), 'dust, 90 %', dust[Math.floor(.9 * dust.length)]!.toExponential(1)); expect(inside).toBeGreaterThan(20); expect(share).toBeLessThan(1e-4); expect(dust[Math.floor(.9 * dust.length)]).toBeLessThan(5e-3);
  });
});
