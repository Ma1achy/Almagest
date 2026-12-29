import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import shine from '../../src/weather/march/shine.wgsl?raw';
import { Weather, type ShineAt, type Shone } from '../../src/weather/core';
import { SHINE_BYTES, shineWords } from '../../src/weather/shine-set';
import { inFrame, type V3 } from '../../src/weather/march/sky';

const R = 6371, unit = (v: readonly number[]) => { const l = Math.hypot(...v); return v.map(x => x / l) as unknown as V3; };
const table = (n: string) => { const b = readFileSync(new URL(`../../src/weather/worlds/${n}.bin`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const wide = (v: Uint32Array, each: 1 | 2) => { const one = (h: number) => { const e = h >> 10 & 31, m = h & 1023, a = e ? (1 + m / 1024) * 2 ** (e - 15) : m * 2 ** -24; return h & 0x8000 ? -a : a; }, o = new Float32Array(4 * v.length / each); for (let i = 0; i < v.length / each; i++) for (let k = 0; k < each; k++) { o[4 * i + 2 * k] = one(v[each * i + k]! & 0xffff); o[4 * i + 2 * k + 1] = one(v[each * i + k]! >>> 16); } return o; };
/** The interpreter lets a parameter overwrite a variable of the caller that has its name, which no chip does: here each has one of its own. */
function apart(code: string): string {
  let o = '', at = 0;
  for (const m of code.matchAll(/fn (\w+)\(([^)]*)\)[^{;]*\{/g)) {
    if (m.index < at) continue; let end = m.index + m[0].length; for (let deep = 1; deep; end++) deep += code[end] === '{' ? 1 : code[end] === '}' ? -1 : 0;
    let f = code.slice(m.index, end); if (!m[2]!.includes('@')) for (const [, name] of m[2]!.matchAll(/(\w+)\s*:/g)) f = f.replace(new RegExp(`(?<![.\\w])${name}\\b`, 'g'), `${m[1]}_${name}`);
    o += code.slice(at, m.index) + f; at = end;
  }
  return o + code.slice(at);
}
/** Heaps on a small made sea, and their light. */
function made(): { w: Weather; at: ShineAt; s: Shone } {
  const like = [6.371e6, 7.29e-5, 9.81, 101325, 0] as const, n = 32, land = new Float32Array(n * n / 2 * 6).map((_, i) => i % 6 === 0 ? -3000 : 0), end = <T>(g: Generator<number, T>) => { for (;;) { const s = g.next(); if (s.done) return s.value; } };
  const w = new Weather(), history = end(new Weather().history(end(new Weather().climate(land, like, 1, 32, 1)), like, 32, 1)); w.sky(history, land, like, 48, undefined, 32, 64);
  const places = Array.from({ length: 12 }, (_, i) => { const a = 30 * i * Math.PI / 180, b = (i % 3 - 1) * 0.12; return unit([Math.cos(a) * Math.cos(b), Math.sin(a) * Math.cos(b), Math.sin(b)]); }), c = places.find(c => w.grow({ c, half: 6, cells: 60, topKm: 4, storms: false }).count > 0)!;
  w.aside(); const e = unit([-c[1], c[0], 0]), at: ShineAt = { c, half: 6, cells: 16, topKm: 4, levels: 8, star: unit(c.map((x, i) => 0.35 * x + 0.9 * e[i]!)) };
  return { w, at, s: w.shine(at, [table('whole-earth-air'), table('whole-drops'), table('whole-earth-light')]) };
}
it('the settings hold what the shader reads', () => { const b = shine.slice(shine.indexOf('struct Shine {'), shine.indexOf('@group')); expect(b).toContain('cells: array<Cells, 2>'); expect(b).toContain('kind: array<vec4f, 6>'); expect(SHINE_BYTES).toBe(16 * 14); });
it('the light of a heap is read as the core reads it', () => {
  const { w, at, s } = made(), [a, b] = s.grids, dims = s.grids.map(g => [...g.shape.slice(0, 3)]); expect(s.passes[0]).toBeGreaterThan(2); expect(dims).toEqual([[16, 16, 8], [12, 12, 4]]);
  // Places in and about the clouds, by the way they scatter; each seen along a way of its own.
  let seed = 3; const any = () => (seed = seed * 16807 % 2147483647) / 2147483647, asked: number[] = []; for (let i = 0; i < 2400; i++) asked.push(11 * (any() - 0.5), 11 * (any() - 0.5), 0.3 + 3 * any(), ...unit([any() - 0.5, any() - 0.5, any() - 0.5]));
  const want = w.lookAt(new Float32Array(asked)), cut = shine.slice(shine.indexOf('struct Cells'), shine.indexOf('// From the grid\'s four bands')).replace(/@group\(0\) @binding\((2[2-8])\)[^\n]*\n/g, '').replace('@group(0) @binding(21) var<uniform> shine', '@group(0) @binding(0) var<storage, read> shine')
    .replace(/fn shine_tap[^\n]*\n/, 'fn shine_tap(l: u32, at: vec3f) -> vec4f { return lin(l, at); }\n').replace(/fn deep_tap[^\n]*\n/, 'fn deep_tap(l: u32, at: vec3f) -> vec2f { return lin(2u + l, at).xy; }\n').replace(/fn clear_row[^\n]*\n/, 'fn clear_row(col: i32, row_: i32) -> vec4f { return clear[row_ * 4 + col]; }\n').replace(/fn turns_tap[^\n]*\n/, 'fn turns_tap(at: vec2f) -> vec4f { return lin(4u, vec3f(at, 0.5)); }\n'); expect(cut).not.toMatch(/textureLoad|textureSample/);
  const size = [[16, 16, 40], [12, 12, 20], [32, 32, 16], [24, 24, 8], [256, 96, 1]], parts = [wide(a!.light, 2), wide(b!.light, 2), wide(a!.deep, 1), wide(b!.deep, 1), wide(s.turns, 2)], all = new Float32Array(parts.reduce((n, x) => n + x.length, 0)), from: number[] = []; let o = 0; for (const x of parts) { from.push(o / 4); all.set(x, o); o += x.length; }
  const clear = new Float32Array(a!.clear.length + b!.clear.length); clear.set(a!.clear); clear.set(b!.clear, a!.clear.length);
  const exec = new WgslExec(new WgslParser().parse(apart(`struct Sky { r: f32 } const PI = 3.14159265;
@group(0) @binding(1) var<storage, read> texels: array<vec4f>; @group(0) @binding(2) var<storage, read> clear: array<vec4f>; @group(0) @binding(3) var<storage, read> grids: array<vec4f>; @group(0) @binding(4) var<storage, read_write> asked: array<vec4f>; @group(0) @binding(5) var<storage, read> sky: Sky;
fn sm(a: f32, b: f32, x: f32) -> f32 { let t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
fn height_of(p: vec3f) -> f32 { let q = dot(p.xy, p.xy) + p.z * (p.z + 2.0 * sky.r); return q / (sqrt(max(q + sky.r * sky.r, 1.0)) + sky.r); }
fn lin(which: u32, at: vec3f) -> vec4f { let g = grids[which]; let u = clamp(at * g.xyz - 0.5, vec3f(0.0), g.xyz - 1.0); let low = floor(u); let f = u - low; var s = vec4f(0.0);
  for (var k = 0u; k < 8u; k++) { let c = vec3f(f32(k & 1u), f32((k >> 1u) & 1u), f32(k >> 2u)); let w = mix(1.0 - f.x, f.x, c.x) * mix(1.0 - f.y, f.y, c.y) * mix(1.0 - f.z, f.z, c.z); if (w > 0.0) { let i = low + c; s += w * texels[u32(g.w + (i.z * g.y + i.y) * g.x + i.x)]; } } return s; }
${cut}
@compute @workgroup_size(1) fn main() { let q = shine_arc(asked[0].xyz); let m = asked[1].xy; let t = shine_deep(q); let own = asked[2].xyz; let x = shine_sent(q, own, m, t.x + t.y, 1.0); let y = shine_sent(q, own, m, t.x + t.y, 0.0); let air = asked[3]; asked[0] = x.once_a * air + x.many_a; asked[1] = y.once_b * air + y.many_b; asked[2] = vec4f(t.x + t.y, q); }`)));
  let worst = 0, far = 0, seen = 0, deep = 0, bad = 0; const eye = unit([at.c[0] + 0.0004, at.c[1] - 0.0003, at.c[2] + 0.0002]), words = shineWords({ radiusKm: R, eye, at, shapes: s.grids.map(g => g.shape), kinds: s.kinds }), e = unit([-at.c[1], at.c[0], 0]), n = [at.c[1] * e[2] - at.c[2] * e[1], at.c[2] * e[0] - at.c[0] * e[2], at.c[0] * e[1] - at.c[1] * e[0]], say: string[] = [];
  for (let i = 0; i < 2400; i++) {
    const r = want.subarray(15 * i, 15 * i + 15), q = asked.slice(6 * i, 6 * i + 6) as [number, number, number, number, number, number]; if (r[8]! + r[9]! < 0.5) continue;
    const l = Math.hypot(q[0], q[1]) / R, k = Math.sin(l) / l / R, d = unit(at.c.map((x, j) => x * Math.cos(l) + (e[j]! * q[0] + n[j]! * q[1]) * k)), io = new Float32Array([...inFrame(eye, R, d, q[2]), 0, r[8]!, r[9]!, 0, 0, q[3], q[4], q[5], 0, r[11]!, r[12]!, r[13]!, r[14]!]);
    exec.dispatchWorkgroups('main', [1, 1, 1], { 0: { 0: words, 1: all, 2: clear, 3: new Float32Array(size.flatMap((g, j) => [...g, from[j]!])), 4: io, 5: new Float32Array([R]) } }); seen++;
    deep = Math.max(deep, Math.abs(io[8]! - r[10]!) / (1 + r[10]!)); let off = 0; for (let j = 0; j < 8; j++) off = Math.max(off, Math.abs(io[j]! - r[j]!) / Math.max(r[j]!, 1e-3 * (r[8]! + r[9]!))); worst = Math.max(worst, off); far += off; if (off > 0.02) { bad++; if (say.length < 10) say.push(`${q.slice(0, 3).map(x => x.toFixed(2)).join(' ')} deep ${io[8]!.toFixed(2)} ${r[10]!.toFixed(2)} ours ${[...io.slice(0, 8)].map(x => x.toPrecision(3)).join(' ')} core ${[...r.slice(0, 8)].map(x => x.toPrecision(3)).join(' ')}`); }
  }
  if (process.env.SHOW) console.log('SHINE', seen, 'places in cloud, worst', worst.toFixed(4), 'mean', (far / seen).toFixed(4), 'over 2 %:', bad, 'depth worst', deep.toFixed(4), '\n' + say.map(x => `OFF ${x}`).join('\n')); expect(seen).toBeGreaterThan(20); expect(deep).toBeLessThan(0.01); expect(bad / seen).toBeLessThan(0.02);
}, 600000);
