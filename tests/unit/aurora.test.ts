/** The light of an aurora along a ray (src/kinds/aurora, engine/body/shaders/aurora.wgsl), run by the wgsl_reflect interpreter, against rays of the old program's own march (cloud/planet-aurora, render.py `sky`). */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import shader from '../../src/engine/body/shaders/aurora.wgsl?raw';
import { auroraSource, auroraTables, axesAt, CURTAINS, LAMP, LAMP_WAYS, SORTS, GLOBES, globeTables, type CurtainName, type Globe, type GlobeName } from '../../src/kinds/aurora/index';
import { auroraWords, globeWords } from '../../src/engine/body/aurora';
import type { V3 } from '../../src/core/sunlight';

const old = JSON.parse(readFileSync(new URL('../fixtures/aurora-rays.json', import.meta.url), 'utf8')) as { lines: Record<string, V3> } & Record<CurtainName, { alt: number; dirs: [number, number][]; light: V3[] }>;
/** The interpreter multiplies whole numbers in doubles, which loses low bits. */
const text = shader.replace(/fn aurora_hash[\s\S]*?\n}\n/, `fn aurora_mul(a: u32, b: u32) -> u32 { let ah = (a >> 16u) & 65535u; let bh = (b >> 16u) & 65535u; let lo = (a & 65535u) * (b & 65535u); let hi = (ah * (b & 65535u) + (a & 65535u) * bh) & 65535u; return lo + hi * 65536u; }
fn aurora_cut(a: u32, n: u32) -> u32 { return (a >> n) & ((1u << (32u - n)) - 1u); }
fn aurora_hash(i: i32, j: i32, s: u32) -> f32 { var n = aurora_mul(bitcast<u32>(i), 374761393u) + aurora_mul(bitcast<u32>(j), 668265263u) + aurora_mul(s, 1274126177u); n = aurora_mul(n ^ aurora_cut(n, 13u), 1274126177u); n = aurora_mul(n ^ aurora_cut(n, 16u), 2246822519u); return f32((n ^ aurora_cut(n, 15u)) & 16777215u) / 16777216.0; }
`).replace('f32(w >> 27u)', 'f32(aurora_cut(w, 27u))')
  // In the trace its words lie in the air's store; here they stand alone.
  .replace(/fn aurora_w\(.*\n/, '@group(0) @binding(34) var<storage, read> aurora: array<u32>;\nfn aurora_w(i: u32) -> u32 { return aurora[i]; }\n');
it.each(['snow', 'orbit'] as const)('%s: rays gather the old light', show => {
  const maps = ([0, 1, 2] as const).map(map => auroraSource.jobs.map.run({ show, map })) as unknown as Parameters<typeof auroraWords>[0], tables = auroraTables(undefined!, um => old.lines[String(um)]!), words = auroraWords(maps, tables), f = new Float32Array(words.buffer), { alt, dirs, light } = old[show], M = axesAt(CURTAINS[show].at);
  f.set(M.map(m => m[2]! * (6371.0003 + alt)), 0); f[3] = 6371; f[7] = 0.21; f[15] = CURTAINS[show].t; f.set([1, 0, 0], 4); f.set([0, 1, 0], 8); f.set([0, 0, 1], 12); words[11] = 0;
  const r = Math.PI / 180, points = new Float32Array(dirs.flatMap(([a, e]) => { const d = [Math.sin(a * r) * Math.cos(e * r), Math.cos(a * r) * Math.cos(e * r), Math.sin(e * r)]; return [...M.map(m => m[0]! * d[0]! + m[1]! * d[1]! + m[2]! * d[2]!), 0]; })), out = new Float32Array(points.length);
  new WgslExec(new WgslParser().parse(`${text}
@group(0) @binding(0) var<storage, read> points: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> out: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { out[id.x] = vec4f(aurora_on(points[id.x].xyz, 1e-3), 0.0); }`)).dispatchWorkgroups('main', [dirs.length, 1, 1], { 0: { 34: words, 0: points, 1: out } });
  const off = light.map((l, i) => l.map((x, c) => out[4 * i + c]! / x - 1)); console.log(show, off.map((o, i) => `${dirs[i]}: ${light[i]![1].toExponential(2)} ${o.map(x => (100 * x).toFixed(1)).join(' ')} %`).join('\n'));
  // The light on level ground by the lamps, beside the mean of the sky's.
  let e = 0; for (const m of maps.slice(1)) for (let w = 0; w < LAMP_WAYS; w++) for (let q = 0; q < SORTS; q++) e += m.lamps[LAMP * w + 3 + q]! * tables.sums[3 * q + 1]!; console.log('light from all ways, cd m-2 sr', e);
  for (const o of off) for (const x of o.slice(0, 2)) expect(Math.abs(x)).toBeLessThan(0.03);
}, 600000);
type OldGlobe = { star: V3; cam: V3; ax: V3; off: V3; rays: V3[]; light: V3[]; feet: [number, number, number, number][] };
const half = (x: number) => { const e = x >> 10; return e ? (1 + (x & 1023) / 1024) * 2 ** (e - 15) : (x & 1023) * 2 ** -24; };
it.each(Object.keys(GLOBES) as GlobeName[])('%s: the oval lies where it lay, and sends the old light', name => {
  const was = (old as unknown as { globes: Record<GlobeName, OldGlobe> }).globes[name], g: Globe = GLOBES[name], m = auroraSource.jobs.globe.run({ globe: name }), nx = Math.round(Math.sqrt(2 * m.words.length));
  g.star.forEach((x, i) => expect(x).toBeCloseTo(was.star[i]!, 6)); g.cam.forEach((x, i) => expect(x).toBeCloseTo(was.cam[i]!, 6)); m.ax.forEach((x, i) => expect(x).toBeCloseTo(was.ax[i]!, 5)); m.off.forEach((x, i) => expect(x).toBeCloseTo(was.off[i]!, 5));
  const off = was.feet.map(([j, i, f, e]) => { const w = m.words[j * nx + i]!; return [half(w & 65535) - f, half(w >>> 16) - e, f]; }), most = Math.max(...was.feet.map(f => f[2])); console.log(name, 'flux up to', most.toFixed(0), 'off', off.map(o => (100 * o[0]! / Math.max(o[2]!, 0.01 * most)).toFixed(2)).join(' '), '%');
  const words = globeWords(g, m, globeTables(g, undefined!, um => old.lines[String(um)] ?? [0, 0, 0])), f = new Float32Array(words.buffer); f.set(g.cam.map(x => x * g.radiusKm), 0); f[3] = g.radiusKm; f.set([1, 0, 0], 4); f.set([0, 1, 0], 8); f.set([0, 0, 1], 12);
  const out = new Float32Array(4 * was.rays.length);
  new WgslExec(new WgslParser().parse(`${text}
@group(0) @binding(0) var<storage, read> points: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> out: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { out[id.x] = vec4f(aurora_on(points[id.x].xyz, 1e-3), 0.0); }`)).dispatchWorkgroups('main', [was.rays.length, 1, 1], { 0: { 34: words, 0: new Float32Array(was.rays.flatMap(r => [...r, 0])), 1: out } });
  console.log(name, was.light.map((l, i) => `${l[1].toExponential(2)} ${(100 * (out[4 * i + 1]! / l[1] - 1)).toFixed(1)}%`).join('; '));
  const top = Math.max(...was.light.map(l => l[1])); for (const o of off) { expect(Math.abs(o[0]!)).toBeLessThan(0.01 * Math.max(o[2]!, 0.01 * most)); expect(Math.abs(o[1]!)).toBeLessThan(0.01); } was.light.forEach((l, i) => expect(Math.abs(out[4 * i + 1]! - l[1])).toBeLessThan(0.02 * l[1] + 1e-5 * top));
}, 600000);
