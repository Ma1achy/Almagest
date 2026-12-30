import latticeWgsl from '../../../../../../../src/core/random/lattice.wgsl?raw';
// The interpreter loses the top bit of whole numbers: the hash is worked out here in halves of 16 bits, and held to the shader's own text by its numbers.
import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import phaseWgsl from '../../../../../../../src/engine/render/shaders/phase.wgsl?raw';
import lace from '../../../../../../../src/engine/render/waters/foam/lace.wgsl?raw';
import froth from '../../../../../../../src/engine/render/waters/foam/froth.wgsl?raw';
import rest from '../../../../../../../src/kinds/land/planet/living/sea/lace.wgsl?raw';
import { answer, seaCore } from '../../../../../../../src/makers/land/sea/core';

const text = froth + lace + rest;
const words = (h: number) => `vec2u(${h & 65535}u, ${h >>> 16}u)`;
const halves = `fn hh_mul(ma: vec2u, mb: vec2u) -> vec2u { let lo = ma.x * mb.x; let hi = (lo >> 16u) + ((ma.y * mb.x) & 65535u) + ((ma.x * mb.y) & 65535u); return vec2u(lo & 65535u, hi & 65535u); }
fn hh_xor(xa: vec2u, xb: vec2u) -> vec2u { return vec2u(xa.x ^ xb.x, xa.y ^ xb.y); }
fn hh_down(da: vec2u, dn: u32) -> vec2u { return vec2u((da.x >> dn) | ((da.y << (16u - dn)) & 65535u), da.y >> dn); }
fn hh_turn(ta: vec2u, tn: u32) -> vec2u { return vec2u(((ta.x << tn) & 65535u) | (ta.y >> (16u - tn)), ((ta.y << tn) & 65535u) | (ta.x >> (16u - tn))); }
fn hh_part(px: i32) -> vec2u { var hi = floor(f32(px) / 65536.0); let lo = f32(px) - hi * 65536.0; if (hi < 0.0) { hi += 65536.0; } return vec2u(u32(lo), u32(hi)); }
fn foam_top(hx: i32, hy: i32, hz: i32, hs: u32) -> u32 {
  let ha = hh_mul(hh_part(hx), ${words(0x9E3779B1)}); let hb = hh_turn(hh_mul(hh_part(hy), ${words(0x85EBCA77)}), 13u); let hc = hh_turn(hh_mul(hh_part(hz), ${words(0xC2B2AE3D)}), 7u); let hd = hh_mul(vec2u(hs, 0u), ${words(0x27D4EB2F)});
  var h = hh_xor(hh_xor(ha, hb), hh_xor(hc, hd)); h = hh_xor(h, hh_down(h, 15u)); h = hh_mul(h, ${words(0x2C1B3C6D)}); h = hh_xor(h, hh_down(h, 12u)); h = hh_mul(h, ${words(0x297A2D39)}); h = hh_xor(h, hh_down(h, 15u)); return h.y >> 12u;
}`;
const from = text.indexOf('fn foam_hash('), own = text.slice(from, text.indexOf('\n}', from) + 2);
const body = text.replace(own, halves).replace(/foam_hash\((.*?)\) >> 28u/g, 'foam_top($1)');
const NO_WATER = 'fn sea_row(rk: u32) -> vec3f { return vec3f(0.0); }', at = (main: string, foam: string, water = NO_WATER) => `@group(0) @binding(0) var<storage, read> page_: array<f32>; @group(0) @binding(1) var<storage, read> level_: array<f32>; @group(0) @binding(2) var<storage, read_write> out: array<f32>;\n${phaseWgsl}\n${water}\n${body.replace('const FOAM_RATE', `${foam}\nconst FOAM_RATE`)}\n${main}`;

it('has the hash of the core', () => {
  for (const c of ['0x9E3779B1u', '0x85EBCA77u', '0xC2B2AE3Du', '0x27D4EB2Fu', '0x2C1B3C6Du', '0x297A2D39u', '(b << 13u) | (b >> 19u)', '(c << 7u) | (c >> 25u)']) expect(latticeWgsl).toContain(c);
  expect(own).toContain('lattice_water(u32(x), u32(y), u32(z), s)');
  expect(body).not.toContain('foam_hash');
});
it('reads the same foam from the same pages', () => {
  const N = 96, wind = 21, way = 0.6, c = seaCore.own(); c.sea(9.81, wind, way, 5e5, 48, 1e9, 7, 128, 4, 0.05); c.foam(60, wind, wind, way, 30, 150, 700, 0, 0.6, 0.8, N, 0.6);
  const [sg, rows] = answer(c) as unknown as [number, number], own = answer(c).slice(3), level = new Float32Array(160), pages = new Float32Array(6 * N * N); level.set(own.subarray(0, 96)); level.set(own.subarray(96), 128); expect(own.length).toBe(128); for (const k of [0, 1, 2]) { c.foam_page(k); pages.set(answer(c), 2 * N * N * k); }
  const M = 40, rows_ = [[-20, 9, 1.3, 0.4, 0.1], [-300, 90, 31, -7, 3], [500, 300, 15, 35, 6], [500, -2900, 60, 35, 6], [-28, -28, 1.4, 1.4, 0.4]] as const; let seen = 0;
  for (const [x, y, dx, dy, fp] of rows_) {
    c.froth(x, y, dx, dy, M, fp); const old = answer(c), out = new Float32Array(4 * M);
    const code = at(`fn foam_cell(fq: u32, fc: vec2i) -> vec2f { let fo = 2u * (fq * ${N * N}u + u32(fc.y) * ${N}u + u32(fc.x)); return vec2f(page_[fo], page_[fo + 1u]); }
fn foam_level(fk: u32) -> f32 { return level_[fk]; } fn lace_cell(fz: u32, fc: vec2i) -> vec3f { return vec3f(0.0); } fn lace_level(fk: u32) -> f32 { return 0.0; }
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let m0 = froth_at(vec2f(${x}.0 + ${dx} * f32(id.x), ${y}.0 + ${dy} * f32(id.x)), ${wind}.0, ${fp}); let mo = id.x * 4u; out[mo] = m0.life; out[mo + 1u] = m0.fresh; out[mo + 2u] = m0.plume; out[mo + 3u] = m0.drawn; }`,
      `const foam = FoamState(${sg}, ${rows}, ${wind}.0, 1.0, vec2f(${Math.cos(way)}, ${Math.sin(way)}), 60.0, ${N}.0, ${[30, 150, 700, 0].map(h => `vec4f(${0.6 * 0.8 * h}, ${0.8 * 0.8 * h}, ${h}.0, 0.0)`).join(', ')});`);
    new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', [M, 1, 1], { 0: { 0: pages, 1: level, 2: out } });
    const off = out.reduce((m, v, i) => Math.max(m, Math.abs(v - old[i]!)), 0); seen = Math.max(seen, ...old.filter((_, i) => i % 4 === 0)); if (process.env.SHOW) console.log('FOAM', x, fp, off, Math.max(...old.filter((_, i) => i % 4 === 0))); expect(off, `${x}`).toBeLessThan(1e-3);
  }
  expect(seen).toBeGreaterThan(0.3);
});
function laceOf(c: ReturnType<typeof seaCore.own>) {
  c.lace(); const all = answer(c), level = all.slice(0, 891), one = all.slice(891); expect(one.length).toBe(3 * 1024 * 1024);
  const parts = [one]; for (let n = 1024; n > 4; n /= 2) { const a = parts.at(-1)!, m = n / 2, b = new Float32Array(3 * m * m); for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) for (let k = 0; k < 3; k++) b[3 * (j * m + i) + k] = 0.25 * (a[3 * (2 * j * n + 2 * i) + k]! + a[3 * (2 * j * n + 2 * i + 1) + k]! + a[3 * ((2 * j + 1) * n + 2 * i) + k]! + a[3 * ((2 * j + 1) * n + 2 * i + 1) + k]!); parts.push(b); }
  const starts: number[] = []; let size = 0; for (const p of parts) { starts.push(size); size += p.length; } const map = new Float32Array(size); parts.forEach((p, i) => map.set(p, starts[i]!)); return { level, map, readers: `const starts = array<u32, ${starts.length}>(${starts.map(s => s + 'u').join(', ')}); fn foam_cell(fq: u32, fc: vec2i) -> vec2f { return vec2f(0.0); } fn foam_level(fk: u32) -> f32 { return 0.0; }
fn lace_cell(fz: u32, fc: vec2i) -> vec3f { let fo = starts[fz] + 3u * (u32(fc.y) * (1024u >> fz) + u32(fc.x)); return vec3f(page_[fo], page_[fo + 1u], page_[fo + 2u]); } fn lace_level(fk: u32) -> f32 { return level_[fk]; }` };
}
it('opens it into the same lace', () => {
  const c = seaCore.own(), { level, map, readers } = laceOf(c), M = 40;
  for (const [life, fp] of [[0.4, 0.05], [0.12, 0.3], [0.7, 2]] as const) {
    c.cover(3, -8, 0.21, 0.13, M, life, fp); const old = answer(c), out = new Float32Array(2 * M);
    const code = at(`${readers}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let m0 = lace_cover(vec2f(3.0 + 0.21 * f32(id.x), -8.0 + 0.13 * f32(id.x)), ${life}, ${Number.isInteger(fp) ? fp + '.0' : fp}); out[id.x * 2u] = m0.x; out[id.x * 2u + 1u] = m0.y; }`,
      'const foam = FoamState(0.1, 0.0, 9.0, 1.0, vec2f(1.0, 0.0), 0.0, 96.0, vec4f(0.0), vec4f(0.0), vec4f(0.0), vec4f(0.0));');
    new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', [M, 1, 1], { 0: { 0: map, 1: level, 2: out } });
    const off = out.reduce((m, v, i) => Math.max(m, Math.abs(v - old[i]!)), 0); if (process.env.SHOW) console.log('LACE', life, fp, off); expect(off, `${life} ${fp}`).toBeLessThan(1e-3);
  }
});
it('sends the same light out of the water, through the crests and off the foam', () => {
  const c = seaCore.own(), { level, map, readers } = laceOf(c), N = 120, el = 0.35, az = 0.7, given = new Float32Array(14 * N); let state = 41; const rnd = () => (state = (state * 48271) % 2147483647) / 2147483647;
  for (const wind of [8, 21]) {
    c.water(0.12, 0, 0, 0, 1); const rows = answer(c);
    for (let i = 0; i < N; i++) { const up = 0.03 + 0.9 * rnd(), a = i % 2 ? az + Math.PI + 0.8 * (rnd() - 0.5) : 2 * Math.PI * rnd(); given.set([0.5 * (rnd() - 0.5), 0.5 * (rnd() - 0.5), Math.cos(up) * Math.cos(a), Math.cos(up) * Math.sin(a), Math.sin(up), 200 * (rnd() - 0.5), 200 * (rnd() - 0.5), 4 * (rnd() - 0.4), i % 3 ? 0 : rnd(), rnd(), rnd(), 0.05 + rnd(), i % 5 ? 90 : 1500, 0], 14 * i); }
    new Float32Array(c.memory.buffer, c.room(given.length), given.length).set(given); c.lit(el, az, wind); const old = answer(c), out = new Float32Array(3 * N), [hs] = old.subarray(6) as unknown as [number], v3 = (o: number) => `vec3f(${old[o]}, ${old[o + 1]}, ${old[o + 2]})`, tables = new Float32Array([...level, ...rows, ...given, ...old]);
    const L = level.length, G = L + rows.length, O = G + given.length + 7;
    const code = at(`${readers}
fn cs(ci: u32) -> f32 { return level_[ci]; }
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let q = ${G}u + 14u * id.x; let r = ${O}u + 7u * id.x; let fr0 = Froth(cs(q + 8u), cs(q + 9u), cs(q + 10u), 0.0); let mir0 = vec4f(cs(r), cs(r + 1u), cs(r + 2u), cs(r + 3u)); let g0 = vec2f(cs(q), cs(q + 1u)); let v0 = vec3f(cs(q + 2u), cs(q + 3u), cs(q + 4u)); let x0 = vec2f(cs(q + 5u), cs(q + 6u));
  let m0 = old_wet(mir0, g0, v0, vec3f(${Math.cos(el) * Math.cos(az)}, ${Math.cos(el) * Math.sin(az)}, ${Math.sin(el)}), x0, cs(q + 7u), fr0, ${v3(0)}, ${v3(3)}, ${hs}, cs(q + 11u), cs(q + 12u)); out[id.x * 3u] = m0.x; out[id.x * 3u + 1u] = m0.y; out[id.x * 3u + 2u] = m0.z; }`,
      `const foam = FoamState(0.1, 0.0, ${wind}.0, 1.0, vec2f(1.0, 0.0), 0.0, 96.0, vec4f(0.0), vec4f(0.0), vec4f(0.0), vec4f(0.0));`, `fn sea_row(rk: u32) -> vec3f { return vec3f(level_[${L}u + 3u * rk], level_[${L + 1}u + 3u * rk], level_[${L + 2}u + 3u * rk]); }`);
    new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', [N, 1, 1], { 0: { 0: map, 1: tables, 2: out } });
    let worst = 0, beyond = 0; for (let i = 0; i < N; i++) { const o = 7 + 7 * i, want = old.subarray(o + 4, o + 7), green = Math.max(want[1]!, 1e-6); for (let k = 0; k < 3; k++) worst = Math.max(worst, Math.abs(out[3 * i + k]! - want[k]!) / green); beyond = Math.max(beyond, Math.abs(want[1]! - old[o + 1]!) / green); }
    if (process.env.SHOW) console.log('LIT', wind, 'hs', hs, 'off', worst, 'share not mirrored', beyond); expect(beyond).toBeGreaterThan(0.5); expect(worst, `${wind}`).toBeLessThan(0.01);
  }
});
