/** The moving surface of rivers, lakes and falls in the shader (kinds/planet/living/shaders/stream.wgsl, stream-tiles.wgsl), run by the wgsl_reflect interpreter, against the old program's own (src/makers/ground/rivers/src/stretch.rs, Skin::at) at the same places and moments. */
import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import mistWgsl from '../../src/engine/body/shaders/mist.wgsl?raw';
import streamWgsl from '../../src/kinds/planet/living/shaders/stream.wgsl?raw';
import netWgsl from '../../src/kinds/planet/living/shaders/stream-net.wgsl?raw';
import tilesWgsl from '../../src/kinds/planet/living/shaders/stream-tiles.wgsl?raw';
import { STREAMS } from '../../src/makers/ground/streams';
import { exact } from './river-wgsl';
import { aboutPlace, lookOf, netOf, riverMaps, streamOf, type Maker, type Waves } from '../../src/makers/ground/core';
import { SIDE, WIDE_M, beside, fours, halves, phasesOf, tableOf } from '../../src/kinds/planet/living/stream';
import { riverOf, type River } from '../../src/kinds/planet/living/river';

/** The skin's own text with the noise it shares with falling water. */
const skin = mistWgsl.slice(mistWgsl.indexOf('fn stream_mul'), mistWgsl.indexOf('// One drop of a fall')) + streamWgsl;
const TURNS = 37, FULL = 2 * Math.PI;
/** The four tiles as the pass leaves them: the sum of their waves, along x and then along y; four numbers a point. */
function tilesAt(w: Waves, t: number): Float32Array {
  const a = phasesOf(w, t), out = new Float32Array(4 * 4 * SIDE * SIDE), cos = Float64Array.from({ length: SIDE }, (_, i) => Math.cos(FULL * i / SIDE)), sin = Float64Array.from({ length: SIDE }, (_, i) => Math.sin(FULL * i / SIDE)), at = (k: number, x: number) => ((k * x) % SIDE + SIDE) % SIDE;
  for (let b = 0; b < 4; b++) {
    const rows = new Float64Array(TURNS * SIDE * 4);
    for (let j = 0; j < TURNS; j++) for (let i = 0; i < TURNS; i++) { const o = 2 * ((b * TURNS + j) * TURNS + i), re = a[o]!, im = a[o + 1]!; if (!re && !im) continue; const k = i - 18, s = k * FULL / w.sides[b]!; for (let x = 0; x < SIDE; x++) { const q = at(k, x), c = cos[q]!, n = sin[q]!, u = re * c - im * n, v = re * n + im * c, r = 4 * (j * SIDE + x); rows[r]! += u; rows[r + 1]! += v; rows[r + 2]! -= v * s; rows[r + 3]! += u * s; } }
    for (let y = 0; y < SIDE; y++) for (let j = 0; j < TURNS; j++) { const k = j - 18, q = at(k, y), c = cos[q]!, n = sin[q]!, s = k * FULL / w.sides[b]!; for (let x = 0; x < SIDE; x++) { const r = 4 * (j * SIDE + x), o = 4 * ((b * SIDE + y) * SIDE + x), im = rows[r]! * n + rows[r + 1]! * c; out[o]! += rows[r]! * c - rows[r + 1]! * n; out[o + 1]! += rows[r + 2]! * c - rows[r + 3]! * n; out[o + 2]! -= im * s; } }
  }
  return out;
}
/** The maps read from plain arrays, as the chip's sampler does. */
const READS = `fn from_map(layer: u32, uv: vec2f) -> vec4f { let p = uv * ${SIDE}.0 - 0.5; let c = floor(p); let f = p - c; let i = vec2i(c) + ${8 * SIDE}; let a = vec2u(i) % ${SIDE}u; let b = (a + 1u) % ${SIDE}u; let l = layer * ${SIDE * SIDE}u;
  return mix(mix(maps[l + a.y * ${SIDE}u + a.x], maps[l + a.y * ${SIDE}u + b.x], f.x), mix(maps[l + b.y * ${SIDE}u + a.x], maps[l + b.y * ${SIDE}u + b.x], f.x), f.y); }
fn stream_map(layer: u32, uv: vec2f) -> vec4f { return from_map(layer, uv); }
fn stream_wide(uv: vec2f) -> vec4f { return from_map(2u, clamp(uv, vec2f(0.001), vec2f(0.999))); }
fn stream_tile(band: u32, uv: vec2f) -> vec3f { return from_map(3u + band, uv + 0.5 / ${SIDE}.0).xyz; }
fn from_foam(level: u32, uv: vec2f) -> vec3f { var first = 0u; var side = ${2 * SIDE}u; for (var k = 0u; k < level; k++) { first += side * side; side = side / 2u; } let p = uv * f32(side) - 0.5; let c = floor(p); let f = p - c; let i = vec2i(c) + 1024 * i32(side); let a = vec2u(i) % side; let b = (a + 1u) % side;
  return mix(mix(foam[first + a.y * side + a.x], foam[first + a.y * side + b.x], f.x), mix(foam[first + b.y * side + a.x], foam[first + b.y * side + b.x], f.x), f.y).xyz; }
fn stream_foam(uv: vec2f, wide: f32) -> vec3f { let lod = min(max(log2(max(wide * ${2 * SIDE}.0, 1.0)), 0.0), 7.999); let l = u32(lod); return mix(from_foam(l, uv), from_foam(l + 1u, uv), lod - f32(l)); }
`;
/** The maps of one moment as those arrays hold them. */
function laid(r: River, tiles: Float32Array): { maps: Float32Array; foam: Float32Array } {
  const { flow, wide, lace } = r.maps, all = SIDE * SIDE, maps = new Float32Array(4 * 7 * all), levels: Float32Array[] = [fours(lace, 3)];
  maps.set(fours(flow, 4, 4, 7)); maps.set(beside(fours(flow, 3, 8, 7), r.maps.open), 4 * all); maps.set(fours(wide, 2), 8 * all); maps.set(tiles, 12 * all);
  for (let side = 2 * SIDE; side > 4; side >>= 1) { const v = levels.at(-1)!, h = side >> 1, w = new Float32Array(4 * h * h); for (let y = 0; y < h; y++) for (let x = 0; x < h; x++) for (let c = 0; c < 3; c++) { const o = 4 * (2 * y * side + 2 * x) + c; w[4 * (y * h + x) + c] = 0.25 * (v[o]! + v[o + 4]! + v[o + 4 * side]! + v[o + 4 * side + 4]!); } levels.push(w); }
  const foam = new Float32Array(levels.reduce((a, l) => a + l.length, 0)); let o = 0; for (const l of levels) { foam.set(l, o); o += l.length; }
  return { maps, foam };
}
/** The shader's surface at places x, y: seven numbers each, in the order of `lookOf`. */
function shown(r: River, tiles: Float32Array, points: readonly number[], fp: number, t: number, care: 0 | 1): Float32Array {
  const tab = tableOf(r, care), n = points.length / 2, out = new Float32Array(8 * n), { maps, foam } = laid(r, tiles); tab[24] = t;
  const at = new Float32Array(4 * n); for (let i = 0; i < n; i++) at.set(points.slice(2 * i, 2 * i + 2), 4 * i);
  new WgslExec(new WgslParser().parse(`${exact(skin)}
@group(0) @binding(0) var<storage, read> tab: array<vec4f>;
@group(0) @binding(1) var<storage, read> maps: array<vec4f>;
@group(0) @binding(2) var<storage, read> foam: array<vec4f>;
@group(0) @binding(3) var<storage, read> at: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> out: array<vec4f>;
${READS}@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let k = stream_look(at[id.x].xy, ${fp}); out[2u * id.x] = vec4f(k.rise, k.foam, k.air, k.spread); out[2u * id.x + 1u] = vec4f(k.lump, k.slope.x, k.slope.y, 0.0); }`)).dispatchWorkgroups('main', [n, 1, 1], { 0: { 0: tab, 1: maps, 2: foam, 3: at, 4: out } });
  return Float32Array.from({ length: 7 * n }, (_, i) => out[8 * Math.floor(i / 7) + i % 7]!);
}
/** The slope of the steady waves at x, y, which the old program left to its mesh, as the shader takes it from the flow map; x or y. Well inside the map, where it counts whole. */
function steady(r: River, x: number, y: number, c: 0 | 1): number {
  const f = r.maps.flow, dx = f[1]!, rise = (x: number, y: number) => { const u = (x - f[2]!) / dx, v = (y - f[3]!) / dx, i = Math.floor(u), j = Math.floor(v), at = (a: number, b: number) => f[4 + 7 * ((j + b) * SIDE + i + a) + 3]!; return (at(0, 0) * (1 - u + i) + at(1, 0) * (u - i)) * (1 - v + j) + (at(0, 1) * (1 - u + i) + at(1, 1) * (u - i)) * (v - j); };
  return c ? (rise(x, y + dx) - rise(x, y - dx)) / (2 * dx) : (rise(x + dx, y) - rise(x - dx, y)) / (2 * dx);
}
/** Places on the water before the eye of the old picture, within its flow map. */
function before(m: Maker, r: River, n: number): number[] { const { at } = r.stream, f = r.maps.flow, side = f[0]! * f[1]!, out: number[] = []; for (let i = 1; out.length < 2 * n && i < 4000; i++) { const x = at[0] + (i * 0.618034 % 1 - 0.5) * 0.7 * side, y = at[1] + (i * 0.754878 % 1 - 0.5) * 0.7 * side, k = Math.round((y - f[3]!) / f[1]!) * SIDE + Math.round((x - f[2]!) / f[1]!); if (f[4 + 7 * k]! > 0.05) out.push(x, y); } expect(out.length, m).toBe(2 * n); return out; }

it.each([['river gravel', 0.004], ['river torrent', 0.01], ['river braided', 0.06], ['falls plunge', 0.02], ['lake trough', 0.01]] as const)('%s moves as the old program moved it', (m, fp) => {
  const r = riverOf(m, riverMaps(m, SIDE, WIDE_M)), n = 40, at = before(m, r, n), t = 5, tiles = tilesAt(r.waves, t), a = lookOf(m, at, fp, t, 1), b = shown(r, tiles, at, fp, t, 1), names = ['rise', 'foam', 'air', 'spread', 'lump', 'slope x', 'slope y'];
  // The old height has ripples, foam and boils in it, for its mesh; the shader has slopes instead: those of the ripples are compared, with their sharper crests (a second term, a tenth of the first) let be.
  for (let i = 0; i < n; i++) for (const c of [0, 1] as const) b[7 * i + 5 + c]! -= steady(r, at[2 * i]!, at[2 * i + 1]!, c);
  const rms = names.map((_, c) => Math.sqrt(Array.from({ length: n }, (_v, i) => a[7 * i + c]! ** 2).reduce((x, y) => x + y, 0) / n)), off = names.map((_, c) => { const d = Array.from({ length: n }, (_v, i) => Math.abs(a[7 * i + c]! - b[7 * i + c]!)).sort((x, y) => x - y); return [d[n >> 1]!, d[Math.floor(0.9 * n)]!, d[n - 1]!] as const; });
  console.log(m, names.map((x, c) => `${x} ${rms[c]!.toPrecision(3)}: ${off[c]!.map(v => v.toPrecision(2)).join(' ')}`).slice(1).join('; '));
  expect(off[1]![1], 'foam').toBeLessThan(0.02); expect(off[1]![2], 'foam').toBeLessThan(0.15); expect(off[2]![2], 'air').toBeLessThan(1e-3); expect(off[3]![2], 'spread').toBeLessThan(1e-5 + 0.02 * rms[3]!); expect(off[4]![2], 'lumps').toBeLessThan(0.1);
  for (const c of [5, 6]) { expect(off[c]![0], names[c]).toBeLessThan(0.12 * rms[c]! + 1e-4); expect(off[c]![1], names[c]).toBeLessThan(0.4 * rms[c]! + 1e-3); }
}, 600000);
it('sums its waves to the same tiles', () => {
  const m = 'river gravel', w = riverOf(m, { flow: new Float32Array(4), wide: new Float32Array(2), lace: new Float32Array(3), beaten: new Float32Array(48), open: new Float32Array(0) }).waves, t = 7.3, tiles = tilesAt(w, t), waves = phasesOf(w, t);
  for (const band of [0, 3]) {
    const rows = new Float32Array(TURNS * SIDE * 4), got = new Float32Array(64 * 4), code = tilesWgsl.replace(/@workgroup_size\([^)]*\)/g, '@workgroup_size(1)').replace('var tiles: texture_storage_2d_array<rgba16float, write>', 'var<storage, read_write> tiles: array<vec4f>').replace('textureStore(tiles, id.xy, 3u + ask.band, vec4f(o, 0.0));', 'tiles[id.y * 8u + id.x] = vec4f(o, 0.0);'), exec = new WgslExec(new WgslParser().parse(code)), bound = { 0: { 0: new Uint32Array([band, 0, 0, 0]), 1: waves, 2: rows, 3: got, 4: new Float32Array(w.sides) } };
    exec.dispatchWorkgroups('along_x', [8, TURNS, 1], bound); exec.dispatchWorkgroups('along_y', [8, 8, 1], bound);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) for (let c = 0; c < 3; c++) expect(got[4 * (8 * y + x) + c]).toBeCloseTo(tiles[4 * ((band * SIDE + y) * SIDE + x) + c]!, 4);
  }
  expect(streamOf(m).speed).toBeGreaterThan(1); expect(aboutPlace(m).water).toBeCloseTo(0, 0);
}, 300000);
it('writes halves as the graphics chip reads them', () => {
  const read = (h: number) => { const e = h >> 10 & 31, m = h & 1023; return (h & 0x8000 ? -1 : 1) * (e ? 2 ** (e - 15) * (1 + m / 1024) : 2 ** -14 * m / 1024); }, v = Float32Array.from([0, 1, -1, 0.1, -3.7e-4, 1234.5, 6e-5, 3e-6, 1e-9, 65504, 1e6]), h = halves(v);
  v.forEach((x, i) => expect(Math.abs(read(h[i]!) - Math.min(x, 65504))).toBeLessThanOrEqual(Math.max(Math.abs(x) / 2048, 3.1e-8)));
});

it.each([['river gravel', 0.01, 0.98], ['river torrent', 0.012, 0.98], ['river braided', 0.02, 0.98]] as const)('the net of sunlight on the bed of %s is cast as the old program cast it', (m, dx, least) => {
  const r = riverOf(m, riverMaps(m, SIDE, WIDE_M)), n = 48, t = 5, tab = tableOf(r, 1), { maps, foam } = laid(r, tilesAt(r.waves, t)), [x, y] = before(m, r, 1) as [number, number], at: [number, number] = [x - n / 2 * dx, y - n / 2 * dx], want = netOf(m, n, at, dx, t); tab[24] = t;
  const { sun, index } = STREAMS[m]!, ask = new Float32Array([...at, dx, index, ...sun, 0]), fell = new Uint32Array(n * n), out = new Float32Array(n * n), text = netWgsl.slice(netWgsl.indexOf('const NET =')).replace('1300u', `${n}u`).replaceAll(/@workgroup_size\([^)]*\)/g, '@workgroup_size(1)').replace(/@compute[^@]*fn net_keep[\s\S]*$/, '');
  const code = `${exact(skin)}
@group(0) @binding(0) var<storage, read> tab: array<vec4f>;
@group(0) @binding(1) var<storage, read> maps: array<vec4f>;
@group(0) @binding(2) var<storage, read> foam: array<vec4f>;
@group(0) @binding(3) var<uniform> net: NetAsk;
@group(0) @binding(4) var<storage, read_write> fell: array<atomic<u32>>;
@group(0) @binding(5) var<storage, read_write> out: array<f32>;
@group(0) @binding(6) var<storage, read_write> high: array<f32>;
struct NetAsk { at: vec2f, dx: f32, eta: f32, sun: vec4f }
${READS}fn stream_tilt() -> vec2f { return vec2f(tab[9].w, tab[10].w); }
${text}
@compute @workgroup_size(1) fn softened(@builtin(global_invocation_id) id: vec3u) { out[id.y * NET + id.x] = net_soft(vec2i(id.xy)); }`, on = { 0: { 0: tab, 1: maps, 2: foam, 3: ask, 4: fell, 5: out, 6: new Float32Array(n * n) } };
  for (const pass of ['net_high', 'net_cast', 'softened']) new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups(pass, [n, n, 1], on);
  // Rays from outside the grid are missing near its edge in both.
  const off: number[] = []; for (let j = 4; j < n - 4; j++) for (let i = 4; i < n - 4; i++) { off.push(Math.abs(out[j * n + i]! - want[j * n + i]!)); }
  const at2 = (v: ArrayLike<number>) => { const o: number[] = []; for (let j = 4; j < n - 4; j++) for (let i = 4; i < n - 4; i++) o.push(v[j * n + i]!); const mean = o.reduce((a, b) => a + b, 0) / o.length; return { mean, spread: Math.sqrt(o.reduce((a, b) => a + (b - mean) ** 2, 0) / o.length), o }; };
  const a = at2(want), b = at2(out), like = a.o.reduce((s, x, i) => s + (x - a.mean) * (b.o[i]! - b.mean), 0) / a.o.length / a.spread / b.spread; off.sort((a, b) => a - b);
  console.log(m, 'mean', a.mean.toFixed(3), b.mean.toFixed(3), 'spread', a.spread.toFixed(3), b.spread.toFixed(3), 'likeness', like.toFixed(3), 'off: middle', off[off.length >> 1]!.toFixed(3));
  expect(a.spread, 'there is a net').toBeGreaterThan(0.3); expect(b.mean).toBeCloseTo(a.mean, 1); expect(Math.abs(b.spread / a.spread - 1)).toBeLessThan(0.05); expect(like).toBeGreaterThan(least);
}, 300000);
