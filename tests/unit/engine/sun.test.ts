// The sun view (src/engine/light): its squares lie still under a moving eye, and a shadow's edge is as wide as the sun's angle makes it. view_share is run by the wgsl_reflect
// interpreter on a plate drawn here; the two calls it cannot do are put in by hand. No graphics chip has run it.
import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import struct from '../../../src/engine/light/view-struct.wgsl?raw';
import view from '../../../src/engine/light/view.wgsl?raw';
import carried from '../../../src/engine/light/carried.wgsl?raw';
import { DEEP_M, SQUARES, TEXELS, inSquare, leftOf, middle, type Before, noView, sunAxes, viewWords } from '../../../src/engine/light/view';
import { CARRIED_BYTES, carriedWords } from '../../../src/engine/light/carried';
import { cellsRound } from '../../../src/engine/place';
import type { V3 } from '../../../src/engine/matter/types';

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** Shares at `points` under a plate `high` m above the plane z = 0 that covers x < 0, the sun straight above. The depth lookups run on that plate itself. */
function shares(points: V3[], wide: number, high: number, src = 0, words?: Float32Array<ArrayBuffer>): Float32Array {
  const a = sunAxes([0, 0, 1]), eye: V3 = [0, 0, 0], u = words ?? viewWords(0, wide, a, SQUARES.map(w => middle(eye, a, w)), eye, v => v, 0, false), out = new Float32Array(points.length);
  const code = view.replace(/textureLoad\(sun_depth, t, i32\(k\), 0\)/, 'plate((vec2f(t) + 0.5) / SUN_TEXELS, k)').replace(/textureSampleCompareLevel\(sun_depth, sun_near, (.*), i32\(k\), depth\)/g, 'compare($1, k, depth)');
  expect(code).not.toMatch(/\((sun_depth|sun_near)/);
  new WgslExec(new WgslParser().parse(`${struct}
@group(0) @binding(0) var<storage, read> words: array<u32>;
@group(0) @binding(1) var<storage, read> points: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> out: array<f32>;
var<private> sun_view: SunView;
const SUN_TEXELS_HERE = 1024.0;
fn at_plate(place: vec2f, k: u32) -> f32 {
  let s = sun_view.squares[k]; let l = (place * 2.0 - 1.0) * s.w + s.xy;
  let x = l.x * sun_view.x.x + l.y * sun_view.y.x;
  return select(0.0, 0.5 + 0.5 * (${high.toFixed(4)} - s.z) / sun_view.deep, x < 0.0);
}
fn plate(place: vec2f, k: u32) -> f32 { return at_plate(place, k); }
// Four texels, each compared, then joined: what a comparison sampler does.
fn compare(place: vec2f, k: u32, depth: f32) -> f32 {
  let t = place * SUN_TEXELS_HERE - 0.5; let o = floor(t); let f = t - o; var s = 0.0;
  for (var i = 0u; i < 4u; i++) { let c = vec2f(f32(i & 1u), f32(i >> 1u)); let w = mix(1.0 - f, f, c); s += w.x * w.y * select(0.0, 1.0, depth >= at_plate((o + c + 0.5) / SUN_TEXELS_HERE, k)); }
  return s;
}
${code.replaceAll('0xffffffffu', '0xffff00u')}
fn f(i: u32) -> f32 { return bitcast<f32>(words[i]); }
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  sun_view.x = vec3f(f(0u), f(1u), f(2u)); sun_view.src = words[3]; sun_view.y = vec3f(f(4u), f(5u), f(6u)); sun_view.wide = f(7u); sun_view.z = vec3f(f(8u), f(9u), f(10u)); sun_view.deep = f(11u);
  for (var k = 0u; k < 3u; k++) { sun_view.squares[k] = vec4f(f(12u + 4u * k), f(13u + 4u * k), f(14u + 4u * k), f(15u + 4u * k)); }
  sun_view.most = vec4f(f(24u), 0.0, 0.0, 0.0); sun_view.moon = vec4f(f(28u), f(29u), f(30u), f(31u));
  out[id.x] = view_share(points[id.x].xyz, vec3f(0.0, 0.0, 1.0), ${src}u);
}`)).dispatchWorkgroups('main', [points.length, 1, 1], { 0: { 0: new Uint32Array(u.buffer), 1: new Float32Array(points.flatMap(p => [...p, 0])), 2: out } });
  return out;
}

describe('the squares', () => {
  it('lie still while the eye moves a little, and move in whole texels', () => {
    const a = sunAxes([.6, 0, .8]); expect(Math.abs(dot(a.x, a.y)) + Math.abs(dot(a.x, a.z))).toBeLessThan(1e-12); expect(Math.hypot(...a.y)).toBeCloseTo(1, 12);
    const far = [3.39e6, 1234.5, -77.7] as const; let moves = 0;
    for (const w of SQUARES) { let last = middle(far, a, w); for (let i = 1; i < 200; i++) { const eye = [far[0], far[1] + i * w / 800, far[2]] as const, m = middle(eye, a, w), d = m.map((x, k) => (x - last[k]!) / (w / TEXELS)); for (const x of d) expect(Math.abs(x - Math.round(x))).toBeLessThan(1e-3); if (d.some(Boolean)) moves++; expect(Math.abs(dot(eye, a.x) - m[0])).toBeLessThanOrEqual(w / 32 + 1e-6); last = m; } }
    expect(moves).toBeGreaterThan(3); expect(moves).toBeLessThan(30);
  });
  it('hold what may throw a shadow into them', () => { expect(inSquare([17, 0, 0], 2, 32)).toBe(true); expect(inSquare([19, 0, 0], 2, 32)).toBe(false); expect(inSquare([0, 0, DEEP_M + 1], 2, 32)).toBe(true); expect(inSquare([0, 0, 0], .01, 2048)).toBe(false); });
});

describe('what the ground carries', () => {
  it('is asked for by the same place as the cells are named by, and only where no body stands', () => {
    const R = 6e6, eye = [.3 * R, -.8 * R, .5 * R] as [number, number, number], g = { body: 'a', frame: 'g', radiusM: R, gravity: 9, seed: 1, eyeM: eye.map(x => x * (R + 2) / Math.hypot(...eye)) as typeof eye }, cells = cellsRound(g, 200, 700), level = cells[0]!.level, full = cells.filter((_, i) => i % 3), w = carriedWords([{ level, cells: full }, { level, cells: [] }], g.eyeM), at = cells.map(c => { const n = 2 ** level; return [c.at[0], 2 * (c.at[1] + .3) / n - 1, 2 * (c.at[2] + .6) / n - 1, 0]; });
    expect(w.byteLength).toBe(CARRIED_BYTES); const out = new Float32Array(3 * at.length), words = new Uint32Array(32 + w.length); words.set(w, 32);
    new WgslExec(new WgslParser().parse(`struct Carried { window: vec4u, rows: array<vec4u, 8> }
@group(0) @binding(0) var<storage, read> words: array<u32>; @group(0) @binding(1) var<storage, read> points: array<vec4f>; @group(0) @binding(2) var<storage, read_write> out: array<f32>;
fn window(l: u32) -> vec4u { let o = 32u + l * 36u; return vec4u(words[o], words[o + 1u], words[o + 2u], words[o + 3u]); }
${carried.slice(carried.indexOf('fn carried_there')).replace('sun_view.carried[layer].window', 'window(layer)').replace(/  let row = .*\n/, '').replace('row[u32(cell.y) % 4u]', 'words[32u + layer * 36u + 4u + u32(cell.y)]')}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let p = points[id.x]; for (var l = 0u; l < 3u; l++) { out[3u * id.x + l] = select(0.0, 1.0, carried_there(l, u32(p.x), p.yz)); } }`)).dispatchWorkgroups('main', [at.length, 1, 1], { 0: { 0: words, 1: new Float32Array(at.flat()), 2: out } });
    cells.forEach((c, i) => expect([...out.subarray(3 * i, 3 * i + 3)], c.at.join()).toEqual([i % 3 ? 1 : 0, 0, 0]));
  });
});

describe('the share of the sun', () => {
  const line = (n: number, half: number): V3[] => Array.from({ length: n }, (_, i) => [((i + .5) / n * 2 - 1) * half, .013, 0]);
  it('is none under a plate, all beside it, and all for another source or without a view', () => {
    const p: V3[] = [[-3, 0, 0], [3, 0, 0], [-300, 5, 0], [300, 5, 0]]; const s = shares(p, .0047, 5); [0, 1, 0, 1].forEach((x, i) => expect(s[i]).toBeCloseTo(x, 6)); expect([...shares(p, .0047, 5, 1)]).toEqual([1, 1, 1, 1]); expect([...shares(p, .0047, 5, 0, noView())]).toEqual([1, 1, 1, 1]);
  });
  // From full shade to full light a straight edge takes the sun's whole width times its height above the ground.
  it.each([[.0047, 20], [.0047, 60], [.02, 10], [.02, 40]])('goes from shade to light over the sun\'s width: %f rad, plate at %f m', (wide, high) => {
    const half = 3 * wide * high, n = 240, s = shares(line(n, half), wide, high), mid = s.findIndex(x => x >= .5) / n * 2 * half - half; let from = 0, to = n - 1; while (s[from]! < .1) from++; while (s[to]! > .9) to--;
    // A disc's straight cut goes from 10 to 90 % of its area over 1.38 of its radius.
    const got = (to - from) / n * 2 * half, want = 1.38 * wide * high; expect(got / want).toBeGreaterThan(.6); expect(got / want).toBeLessThan(1.5); expect(Math.abs(mid)).toBeLessThan(.35 * wide * high + 2 * SQUARES[0] / TEXELS);
    for (let i = 1; i < n; i++) expect(s[i]! - s[i - 1]!).toBeGreaterThan(-.02);
  });
  it('is that of the crescent that a moon leaves', () => {
    const a = sunAxes([0, 0, 1]), eye: V3 = [0, 0, 0], wide = .0047, high = 40, half = 1.6 * wide * high, seen = (b: Before | null) => shares(line(60, half), wide, high, 0, viewWords(0, wide, a, SQUARES.map(w => middle(eye, a, w)), eye, v => v, 0, false, b));
    // The plate covers what lies at x < 0; its edge crosses a sun whose left part is hidden, or whose right part is, on the ground's own x.
    const x = (b: V3) => a.x[0] * b[0] + a.x[1] * b[1], y = (b: V3) => a.y[0] * b[0] + a.y[1] * b[1], off = (s: number): Before => [x([s, 0, 0]), y([s, 0, 0]), 1], at = (s: Float32Array) => s.findIndex(v => v >= .5) / 60 * 2 * half - half;
    const whole = at(seen(null)), left = at(seen(off(-.5))), right = at(seen(off(.5)));
    // A place sees past the edge by what the sun has to the right: with only that left, the light begins sooner.
    expect(left).toBeLessThan(whole - .25 * wide * high); expect(right).toBeGreaterThan(whole + .25 * wide * high);
    // Nothing left of it: there is no light to share out.
    expect([...seen([0, 0, 1.1])].every(v => v === 1)).toBe(true); expect([...seen([9, 0, 0])]).toEqual([...seen(null)]);
  });
  it('knows how much of a disc another one leaves', () => { expect(leftOf([3, 0, 1])).toBe(1); expect(leftOf([0, 0, 1.1])).toBe(0); expect(leftOf([.1, 0, .5])).toBeCloseTo(.75, 9); expect(leftOf([1, 0, 1])).toBeCloseTo(1 - .39100, 4); });
});
