/** The gas of a fall into a fed or a starving hole against the relativity study's own program (tools/lens/truth_gas.py): its numbers, its structure and its march, the shaders' own text on the processor in 32 bits. */
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { fallRows, rPlus, type Carried } from '../../../src/photometric/lens/fall';
import { gasRows, gasWays, isco, LEVELS, ownMeasure, tileCode, WORDS } from '../../../src/photometric/lens/gas';
import gasWgsl from '../../../src/shaders/photometric/lens/gas.wgsl?raw';
import fallWgsl from '../../../src/shaders/photometric/lens/fall.wgsl?raw';
import { able, runNative } from '../made/native';

interface Shot { r: number; ref: number; pix: number; state: Carried; d: number[][]; dir: number[][]; clear: number[]; light: number[][]; clear40: number[]; light40: number[] }
const old = JSON.parse(readFileSync(new URL('./gas.json', import.meta.url), 'utf8')) as { tile: { seed: number; mean: number; at: number[]; v: number[]; coarse: number[][] }; bb: number[][]; falls: { a: number; th: number; tau: number; p: number[]; rows: number[][]; shots: Shot[] }[] };
const half = (h: number) => { const e = h >> 10 & 31, m = h & 1023; return (h & 0x8000 ? -1 : 1) * (e ? 2 ** (e - 15) * (1 + m / 1024) : m * 2 ** -24); };
const HEAD = 12000;
const alone = (entry: string) => tileCode.replace(/@compute @workgroup_size\(64\) fn (\w+)/g, (_, n: string) => n === entry ? '@compute @workgroup_size(1) fn main' : `fn ${n}_unused`).replace(/(fn \w+_unused\()@builtin\(global_invocation_id\) /g, '$1');
describe('the ways of the gas', () => { for (const f of old.falls) it(`spin ${f.a}`, () => {
  const w = gasWays(f.a); expect(isco(f.a)).toBeCloseTo(f.p[1]!, 10); expect(w.E).toBeCloseTo(f.p[2]!, 10); expect(w.L).toBeCloseTo(f.p[3]!, 10); const n = w.rows.length / 2;
  for (const [i, x, t, ph] of f.rows as [number, number, number, number][]) { expect(w.from + (w.to - w.from) * i / (n - 1)).toBeCloseTo(x, 8); expect(Math.abs(w.rows[2 * i]! - t)).toBeLessThan(1e-6 * (1 + Math.abs(t))); expect(Math.abs(w.rows[2 * i + 1]! - ph)).toBeLessThan(1e-6 * (1 + Math.abs(ph))); }
  for (const s of f.shots) expect(ownMeasure(s.r, rPlus(f.a))).toBeCloseTo(s.ref, 9);
}); });
describe.skipIf(!able)('the gas on the processor', () => {
  let store: Uint32Array<ArrayBuffer>;
  beforeAll(() => {
    const slice = (level: number) => { const b = new ArrayBuffer(32); new Uint32Array(b).set([0, LEVELS[level]! / 2, level, HEAD, old.tile.seed]); new Float32Array(b)[5] = old.tile.mean; return new Uint32Array(b); }; store = new Uint32Array(HEAD + WORDS);
    LEVELS.forEach((n, k) => { const o = runNative(alone(k ? 'half_main' : 'tile_main'), [slice(k), store], n / 2); store = new Uint32Array(o.buffer as ArrayBuffer); });
  }, 300000);
  const at = (i: number) => { const w = store[HEAD + (i >> 1)]!; return half(i & 1 ? w >>> 16 : w & 65535); };
  it('structure: threads and clumps where they were', () => {
    old.tile.at.forEach((i, k) => expect(Math.abs(at(i) / old.tile.v[k]! - 1), `${i}`).toBeLessThan(3e-3)); for (const [i, v] of old.tile.coarse as [number, number][]) expect(Math.abs(at(i) / v - 1), `${i}`).toBeLessThan(3e-3);
  });
  const CODE = `${fallWgsl}\n${gasWgsl}
@group(0) @binding(0) var<uniform> gas: Gas;
@group(0) @binding(1) var<uniform> bent_hole: Hole;
@group(0) @binding(2) var<storage, read> gas_store: array<u32>;
@group(0) @binding(3) var<storage, read> body_light: array<vec4f>;
@group(0) @binding(4) var<storage, read> ways: array<vec4f>;
@group(0) @binding(5) var<storage, read_write> told: array<vec4f>;
fn heat(T: f32) -> vec3f { let x = clamp(log(max(T, 300.0) / 300.0) / 8.1117280, 0.0, 1.0) * 399.0; let i = min(u32(x), 398u); return exp(mix(body_light[i].xyz, body_light[i + 1u].xyz, x - f32(i))); }
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let w = ways[id.x]; let s = fed_view(w.xyz, bent_hole, w.w, 0.5); told[2u * id.x] = vec4f(s.dir, s.E); told[2u * id.x + 1u] = vec4f(s.light, s.clear); }`;
  const body = new Float32Array(old.bb.flatMap(b => [...b.slice(1).map(v => Math.log(Math.max(v, 1e-37))), 0]));
  for (const f of old.falls) for (const s of f.shots) it(`${f.tau > 1 ? 'fed' : 'starving'} hole at r = ${s.r}`, () => {
    const ways = gasWays(f.a), u = Float32Array.from(gasRows(f.a, ways, { tau: f.tau }, 1, ownMeasure(s.r, rPlus(f.a)), s.state[0]![0])), mine = store.slice(); mine.set(new Uint32Array(ways.rows.buffer));
    const told = runNative(CODE, [u, Float32Array.from(fallRows(s.state, f.a, 28)), mine, body, Float32Array.from(s.d.flatMap(d => [...d, s.pix])), new Float32Array(8 * s.d.length)], s.d.length), top = Math.max(...s.light.map(l => l[1]!)), light: number[] = [], clear: number[] = [], way: number[] = []; let fate = 0;
    s.d.forEach((_, i) => { const o = s.dir[i]!, t = told.subarray(8 * i, 8 * i + 8); if (t[3]! > 0 !== o[3]! > 0) fate++; else if (o[3]! > 0) way.push(Math.hypot(t[0]! - o[0]!, t[1]! - o[1]!, t[2]! - o[2]!)); /* what never came from the sky has no sky to let through */ if (o[3]! > 0) clear.push(Math.abs(t[7]! - s.clear[i]!)); for (let c = 0; c < 3; c++) if (s.light[i]![1]! > 1e-4 * top) light.push(t[4 + c]! / s.light[i]![c]!); });
    const sort = (v: number[]) => v.sort((a, b) => a - b), q = (v: number[], x: number) => v.length ? v[Math.min(v.length - 1, Math.floor(x * v.length))]! : 0; sort(light); sort(clear); sort(way);
    console.log(f.a, s.r, 'rays', s.d.length, 'other fate', fate, 'way', q(way, .5).toExponential(1), q(way, .95).toExponential(1), 'light', [.02, .16, .5, .84, .98].map(x => q(light, x).toFixed(4)).join(' '), 'let through', q(clear, .9).toExponential(1), q(clear, 1).toExponential(1));
    expect(fate).toBeLessThanOrEqual(2); expect(q(way, .5)).toBeLessThan(2e-4); expect(Math.abs(q(light, .5) - 1)).toBeLessThan(.01); expect(q(light, .16)).toBeGreaterThan(.97); expect(q(light, .84)).toBeLessThan(1.03); expect(q(clear, .9)).toBeLessThan(.02);
  }, 120000);
});
