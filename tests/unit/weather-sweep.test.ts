import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import old from '../../src/weather/march/sweep.wgsl?raw';
import half from '../../src/weather/march/sweep-half.wgsl?raw';

// One pass of the light grid by the old shader, whole, and by ours in 16 bits, on the same block: broken cloud up to 60 a km between clear air, light from outside, a star low in the sky.
const N = [6, 5, 7] as const, CELL = [0.3, 0.3, 0.2], EDGE = 7, CELLS = N[0] * N[1] * N[2], STAR = [0.9, 0.3, 0.316];
let seed = 7; const any = () => (seed = seed * 16807 % 2147483647) / 2147483647;
const T = new Float32Array(CELLS * 12), Q0 = new Float32Array(CELLS * 4), Q1 = new Float32Array(CELLS * 4), L = new Float32Array(CELLS * 16), OUT = new Float32Array(4 * (24 * N[2] + N[0] * N[1])).map(() => 0.02 + 0.03 * any());
for (let o = 0; o < CELLS; o++) {
  const cloud = any() < 0.5 ? 60 * any() ** 2 : 0;
  for (let b = 0; b < 4; b++) { const t = 0.02 + 0.01 * b + cloud; T[12 * o + b] = t; T[12 * o + 4 + b] = 0.98 * t; T[12 * o + 8 + b] = 3 * 0.4 * 0.98 * t; Q0[4 * o + b] = t * 0.05 * any(); Q1[4 * o + b] = 1.2 * Q0[4 * o + b]!; const m = 0.03 + 0.05 * any(); L[16 * o + b] = m; for (let a = 1; a < 4; a++) L[16 * o + 4 * a + b] = m * 0.3 * (any() - 0.5); }
}
/** The interpreter lets a parameter overwrite a variable of the caller that has its name, which no chip does: the old shader's two helpers get names of their own here. */
const reference = old.replace('fn cell(i: vec3u) -> u32 { return (i.z * B.n.y + i.y) * B.n.x + i.x; }', 'fn cell(i_: vec3u) -> u32 { return (i_.z * B.n.y + i_.y) * B.n.x + i_.x; }')
  .replace('fn even(o: u32) -> vec4f { let t = max(medium[3 * o], vec4f(1e-9)); return (medium[3 * o + 1] * light[4 * o] + first[4 * o]) / t; }', 'fn even(o_: u32) -> vec4f { return (medium[3 * o_ + 1] * light[4 * o_] + first[4 * o_]) / max(medium[3 * o_], vec4f(1e-9)); }');
const float16 = (x: number) => { const f = new Float32Array([x]), u = new Uint32Array(f.buffer)[0]!, s = u >>> 16 & 0x8000, a = Math.abs(f[0]!); if (a < 2 ** -14) return s | Math.round(a * 2 ** 24); const e = Math.floor(Math.log2(a)), m = Math.round((a / 2 ** e - 1) * 1024); return s | (e + 15 << 10) + m; };
const tight = (v: Float32Array) => { const o = new Uint32Array(v.length / 2); for (let i = 0; i < o.length; i++) o[i] = (float16(v[2 * i]!) | float16(v[2 * i + 1]!) << 16) >>> 0; return o; };
const wide = (v: Uint32Array) => { const o = new Float32Array(2 * v.length), one = (h: number) => { const e = h >> 10 & 31, m = h & 1023, a = e ? (1 + m / 1024) * 2 ** (e - 15) : m * 2 ** -24; return h & 0x8000 ? -a : a; }; v.forEach((x, i) => { o[2 * i] = one(x & 0xffff); o[2 * i + 1] = one(x >>> 16); }); return o; };
function pass(code: string, first: string, groups: number[], buffers: Record<number, ArrayBufferView>, star: boolean) {
  const exec = new WgslExec(new WgslParser().parse(code)), block = (a: number, f: number, p: number) => { const u = new Uint32Array(star ? 16 : 12); u.set([...N, a, f, p, EDGE, 0]); new Float32Array(u.buffer).set([...CELL, 0, ...(star ? [...STAR, 0] : [])], 8); return u; };
  exec.dispatchWorkgroups(first, groups, { 0: { 0: block(0, 0, 0), ...buffers } });
  for (let a = 0; a < 3; a++) for (const f of [0, 1]) for (let i = 0; i < N[a]!; i++) exec.dispatchWorkgroups('plane', [1, 1, 1], { 0: { 0: block(a, f, f ? i : N[a]! - 1 - i), ...buffers } });
}
it('one pass of the light in 16 bits is that of the old shader', () => {
  const four = new Float32Array(CELLS * 16); for (let o = 0; o < CELLS; o++) for (let b = 0; b < 4; b++) { four[16 * o + b] = Q0[4 * o + b]!; for (let a = 0; a < 3; a++) four[16 * o + 4 * a + 4 + b] = -STAR[a]! * Q1[4 * o + b]!; }
  const want = new Float32Array(CELLS * 16); expect(reference).toContain('fn cell(i_:'); expect(reference).toContain('fn even(o_:'); pass(reference, 'emit', [2, 2, 2], { 1: T, 2: four, 3: L, 4: new Float32Array(CELLS * 28), 5: new Float32Array(48 * EDGE * EDGE * 4), 6: want, 7: OUT }, false);
  const two = new Float32Array(CELLS * 8); for (let o = 0; o < CELLS; o++) { two.set(Q0.subarray(4 * o, 4 * o + 4), 8 * o); two.set(Q1.subarray(4 * o, 4 * o + 4), 8 * o + 4); }
  const next = new Uint32Array(CELLS * 8); pass(half, 'clear_next', [Math.ceil(CELLS * 8 / 64), 1, 1], { 1: tight(T), 2: tight(two), 3: tight(L), 4: next, 5: new Float32Array(48 * EDGE * EDGE * 4), 6: OUT }, true);
  const got = wide(next); let worst = 0, most = 0; for (let o = 0; o < CELLS; o++) for (let k = 0; k < 16; k++) { const mean = want[16 * o + k % 4]!; most = Math.max(most, mean); worst = Math.max(worst, Math.abs(got[16 * o + k]! - want[16 * o + k]!) / mean); }
  if (process.env.SHOW) console.log('LIGHT worst', worst, 'of a cell\'s light; most', most); expect(most).toBeGreaterThan(0.01); expect(worst).toBeLessThan(4e-3);
}, 120000);
it('even light stays even where nothing stands in it', () => {
  const next = new Uint32Array(CELLS * 8); pass(half, 'clear_next', [Math.ceil(CELLS * 8 / 64), 1, 1], { 1: new Uint32Array(CELLS * 6), 2: new Uint32Array(CELLS * 4), 3: new Uint32Array(CELLS * 8), 4: next, 5: new Float32Array(48 * EDGE * EDGE * 4), 6: new Float32Array(OUT.length).fill(1) }, true);
  const got = wide(next); for (let o = 0; o < CELLS; o++) for (let k = 0; k < 16; k++) expect(Math.abs(got[16 * o + k]! - Number(k < 4)), `cell ${o}, ${k}`).toBeLessThan(4e-3);
}, 120000);
