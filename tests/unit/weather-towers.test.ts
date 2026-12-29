import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import field from '../../src/weather/march/field.wgsl?raw';
import towers from '../../src/weather/march/towers.wgsl?raw';
import { TOWER_BYTES, towerWords } from '../../src/weather/towers';
import { fieldCode, frameAt, inFrame, marchCode, type V3 } from '../../src/weather/march/sky';
import { Weather } from '../../src/weather/core';

const BRICKS: { lo: V3; n: V3 } = { lo: [-16, -16, 0], n: [32, 32, 3] };
const R = 6371, unit = (v: readonly number[]) => { const l = Math.hypot(...v); return v.map(x => x / l) as unknown as V3; };
it('the settings hold what the shader reads', () => {
  const n = [...towers.slice(towers.indexOf('struct Grown {'), towers.indexOf('struct Towers')).matchAll(/(\w+): (?:array<vec4f, (\d+)>|vec4f)|, (\w): vec4f/g)].reduce((s, m) => s + Number(m[2] ?? 1), 0); expect(n).toBe(5 + 7); expect(TOWER_BYTES).toBe(2 * n * 16 + 16);
});
it('a place in a block is found where the core puts it, east, north and up of its middle', () => {
  const Z = unit([0.3, -0.7, 0.4]), c = unit([0.302, -0.698, 0.401]), flow: V3 = [20, -11, 4], b = { c, half: 28, cells: 500, levels: 42 }, w = towerWords({ radiusKm: R, hours: 50, eye: Z, flow, altKm: 1, pix: 1e-3, blocks: [{ ...b, bricks: BRICKS }] }), [e, n] = frameAt(c), dot = (a: readonly number[], q: readonly number[]) => a.reduce((s, x, i) => s + x * q[i]!, 0);
  for (const [x, y, h] of [[3, -5, 1.2], [-20, 14, 3.9], [0.2, 0.1, 0.4]] as const) {
    const s = Math.hypot(x, y) / R, k = Math.sin(s) / s / R, d = unit(c.map((v, i) => v * Math.cos(s) + e[i]! * x * k + n[i]! * y * k)), p = inFrame(Z, R, d, h), g = [0, 1, 2].map(a => dot(w.subarray(4 * a, 4 * a + 3) as unknown as number[], p) + w[4 * a + 3]!), l = Math.hypot(g[1]!, g[2]!), along = Math.atan2(l, g[0]!) / l * R;
    expect(g[1]! * along).toBeCloseTo(x, 2); expect(g[2]! * along).toBeCloseTo(y, 2);
  }
});
it('the lobes stand still in the air: two eyes find the same one at a place', () => {
  const at = (Z: V3, d: V3) => { const w = towerWords({ radiusKm: R, hours: 51.3, eye: Z, flow: [20, -11, 4], altKm: 1, pix: 1e-3, blocks: [{ c: Z, half: 28, cells: 500, levels: 42, bricks: BRICKS }] }), p = inFrame(Z, R, d, 2), [E, N] = frameAt(Z), body = [0, 1, 2].map(i => E[i]! * p[0] + N[i]! * p[1] + Z[i]! * p[2]);
    return [0, 1, 2, 3].map(k => { const L = w.subarray(16 + 4 * k, 20 + 4 * k), q = [L[0]! + (0.8 * body[0]! + 0.6 * body[1]!) * L[3]!, L[1]! + (0.8 * body[1]! - 0.6 * body[0]!) * L[3]!, L[2]! + body[2]! * L[3]!]; return q.map(x => ((x % 16) + 16) % 16); }); };
  const d = unit([0.3, -0.7, 0.4]), a = at(unit([0.301, -0.7, 0.4]), d), b = at(unit([0.3, -0.699, 0.402]), d); a.forEach((v, k) => v.forEach((x, i) => { const u = Math.abs(x - b[k]![i]!); expect(Math.min(u, 16 - u), `size ${k}`).toBeLessThan(0.01); }));
});
it('a world without towers has the shaders it had', () => {
  for (const code of [fieldCode(), marchCode()]) expect(code).not.toMatch(/grown_|t_grown|towers\./); expect(marchCode(true)).toContain('fn grown_way('); expect(marchCode(true).split('fn cloud_at(').length).toBe(2);
});
it('the core grows a block and hands it over whole, the same each time', () => {
  const like = [6.371e6, 7.29e-5, 9.81, 101325, 0] as const, w = 32, land = new Float32Array(w * w / 2 * 6).map((_, i) => i % 6 === 0 ? -3000 : 0), end = <T>(g: Generator<number, T>) => { for (;;) { const s = g.next(); if (s.done) return s.value; } };
  const maker = new Weather(), history = end(new Weather().history(end(new Weather().climate(land, like, 1, 32, 1)), like, 32, 1)); maker.sky(history, land, like, 48, undefined, 32, 64);
  // Somewhere on this sea stand heaps.
  const places = Array.from({ length: 12 }, (_, i) => { const a = (30 * i) * Math.PI / 180, b = (i % 3 - 1) * 0.12; return unit([Math.cos(a) * Math.cos(b), Math.sin(a) * Math.cos(b), Math.sin(b)]); });
  const q = places.map(c => ({ c, half: 6, cells: 60, topKm: 4, storms: false })).find(x => maker.grow(x).count > 0); expect(q, 'no heaps anywhere').toBeTruthy();
  const a = maker.grow(q!), b = maker.grow(q!); expect(a.levels).toBe(21); expect(a.words).toHaveLength(60 * 60 * 21); expect(a.foot).toHaveLength(3600); expect(a.reachKm).toBeCloseTo(5.4, 4); expect(Buffer.from(a.words.buffer).equals(Buffer.from(b.words.buffer))).toBe(true);
  const inside = a.words.reduce((n, x) => n + Number(!(x & 0x8000) && (x & 0x7fff) > 0), 0); expect(inside).toBeGreaterThan(0); expect(inside).toBeLessThan(0.5 * a.words.length);
}, 120000);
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
const cut = (from: string, to: string) => { const i = field.indexOf(from), j = field.indexOf(to, i); expect(i, from).toBeGreaterThanOrEqual(0); return field.slice(i, j); };
// towers-old.bin: 200 places in and round heaps of the solved Earth (112 m a cell) and 200 at the towers of storms (118 m). Of each: storms or heaps, the block's middle, half its width, cells, levels, the wind; the way to
// the place, its height, the size seen; the cell it lies in, the foot there, eight cells of two numbers; and what the core reads there, drops and ice. The shader's text runs here, on those cells.
it('reads a tower as the core reads it', () => {
  const b = readFileSync(new URL('../fixtures/weather/towers-old.bin', import.meta.url)), v = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)), n = v.length / 37, block = new Weather().lumps(); expect(n).toBe(400);
  const text = towers.replace(/@group\(0\) @binding\(\d+\) var t_grown[^\n]*\n/g, '').replace('@group(0) @binding(17) var<uniform> towers', '@group(0) @binding(1) var<storage, read> towers')
    .replace(/@group\(0\) @binding\((?:18|19|29)\)[^\n]*\n/g, '').replace(/fn brick_tap[^\n]*\n/, '').replace(/fn brick_where[^\n]*\n/, 'fn brick_where(at: vec3i) -> vec2u { return vec2u(0x8000u); }\n')
    .replace(/fn brick_read[^\n]*\n/, 'fn brick_read(word: u32, cell_: vec3f) -> vec2f { let u = cell_ + vec3f(0.5 * towers.block[0].k.z, 0.5 * towers.block[0].k.z, 0.0) - 0.5; let low = floor(u); let f = u - low; let q = vec3i(low) - vec3i(told[0].xyz); if (any(q < vec3i(0)) || any(q > vec3i(0))) { return vec2f(777.0); } var s = vec2f(0.0); for (var a = 0; a < 8; a++) { let o = vec3f(f32(a & 1), f32((a >> 1u) & 1), f32(a >> 2u)); let w = mix(1.0 - f, f, o); s += w.x * w.y * w.z * told[2 + a].xy; } return s; }\n').replace(/fn grown_foot[^\n]*\n/, 'fn grown_foot(b: u32, i: vec2i) -> f32 { return told[0].w; }\n');
  const exec = new WgslExec(new WgslParser().parse(apart(`struct Sky { r: f32, body: array<vec4f, 3> }
@group(0) @binding(0) var<storage, read> billows: array<vec4f>; @group(0) @binding(2) var<storage, read> told: array<vec4f>; @group(0) @binding(3) var<storage, read_write> asked: array<vec4f>; @group(0) @binding(4) var<storage, read> sky: Sky;
${cut('fn sm(', '\n')}\n${cut('fn height_of(', '\n')}\n${cut('fn on_body(', '\n')}\n${cut('fn billow_at(', '\n')}\n${cut('fn billow(', '\n}')}\n}
${text}
@compute @workgroup_size(1) fn main() { let q = asked[0]; asked[0] = vec4f(grown_at(q.xyz, q.w), grown_way(q.xyz), 0.0, 0.0); }`)));
  let bad = 0, worst = 0, cloud = 0; const say: string[] = [];
  for (let k = 0; k < n; k++) {
    const r = v.subarray(37 * k, 37 * k + 37), c = unit([r[1]!, r[2]!, r[3]!]), d = unit([r[10]!, r[11]!, r[12]!]), Z = unit([c[0] + 0.003, c[1] - 0.002, c[2] + 0.001]), [E, N] = frameAt(Z);
    const words = towerWords({ radiusKm: R, hours: 48, eye: Z, flow: [r[7]!, r[8]!, r[9]!], altKm: 1, pix: 1e-3, blocks: [{ c, half: r[4]!, cells: r[5]!, levels: r[6]!, bricks: BRICKS }] }), told = new Float32Array(40); told.set(r.subarray(15, 19)); for (let i = 0; i < 8; i++) told.set(r.subarray(19 + 2 * i, 21 + 2 * i), 8 + 4 * i);
    const asked = new Float32Array([...inFrame(Z, R, d, r[13]!), r[14]!]); exec.dispatchWorkgroups('main', [1, 1, 1], { 0: { 0: block, 1: words, 2: told, 3: asked, 4: new Float32Array([R, 0, 0, 0, ...E, 0, ...N, 0, ...Z, 0]) } });
    const off = Math.abs(asked[0]! - r[35]!) / 140; if (r[35]! > 0) { cloud++; expect(asked[1], 'a way through cloud').toBe(0); } worst = Math.max(worst, off); if (off > 0.02) { bad++; say.push(`${r[0] ? 'storm' : 'heap'} size ${r[14]!.toFixed(2)} z ${r[13]!.toFixed(2)} ours ${asked[0]!.toFixed(2)} core ${r[35]!.toFixed(2)}`); }
  }
  if (process.env.SHOW) console.log('TOWERS', n, 'places,', cloud, 'in cloud,', bad, 'off by more than 2 %, worst', worst, '\n' + say.slice(0, 14).map(x => `OFF ${x}`).join('\n'));
  expect(cloud).toBeGreaterThan(200); expect(bad / n).toBeLessThan(0.01);
}, 300000);
