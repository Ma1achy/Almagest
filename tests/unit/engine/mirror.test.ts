// The mirror in still water (surface/mirror.wgsl) and the list of bodies that rays may meet (surface/rays.ts, rays.wgsl), run by the wgsl_reflect interpreter.
import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import mirrorWgsl from '../../../src/engine/surface/mirror.wgsl?raw';
import raysWgsl from '../../../src/engine/surface/rays.wgsl?raw';
import { RAY_ROW, RAY_THINGS, rayRowCode, rayRows, rayThings } from '../../../src/engine/surface/rays';
import { FramesNow, seen } from '../../../src/engine/items';
import { Things } from '../../../src/engine/things';
import { template } from '../../../src/kinds/template/index';
import { stage } from './stage';

type V = readonly [number, number, number];
const W = 60, H = 400, FOCAL = 480, EYE = 1.6e-3, WALL = 20e-3, HIGH = 3e-3;
/** A pixel's ray on the view's axes: right, down the picture, back. */
const ray = (x: number, y: number): V => { const v = [(x + 0.5 - W / 2) / FOCAL, (y + 0.5 - H / 2) / FOCAL, -1], l = Math.hypot(...v); return v.map(q => q / l) as unknown as V; };
/** km along a ray from `from` to the wall, 3 m high, that stands 20 m away on the water; null: over it. */
const wall = (from: V, d: V): number | null => { const t = (-WALL - from[2]) / d[2]; if (!(t > 0)) return null; const y = from[1] + d[1] * t; return y <= EYE + 1e-9 && y >= EYE - HIGH ? t : null; };
const dist = new Float32Array(W * H), water = new Uint32Array(W * H);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const d = ray(x, y), sea = d[1] > 0 ? EYE / d[1] : Infinity, w = wall([0, 0, 0], d) ?? Infinity;
  if (Math.min(sea, w) < 1) dist[y * W + x] = Math.min(sea, w);
  if (sea < w) water[y * W + x] = 1;
}
const functions = mirrorWgsl.slice(mirrorWgsl.indexOf('const MIRROR_STEPS'), mirrorWgsl.indexOf('// Light of a thing of the list'))
  .replaceAll(/textureLoad\(water_mirror, vec2u\(q\), 0\)\.x/g, 'wet[u32(q.y) * WIDE + u32(q.x)]').replaceAll(/textureLoad\(drawn_dist, vec2u\(q\), 0\)\.x/g, 'dist[u32(q.y) * WIDE + u32(q.x)]')
  .replace(/fn mirror_way\(.*\n/, '');

describe('the mirror', () => {
  it('finds in the picture what stands behind the water, where a flat mirror shows it', () => {
    const out = new Float32Array(W * H * 4);
    new WgslExec(new WgslParser().parse(`struct View { size: vec2f, focal: f32, omega: f32 }
const WIDE = ${W}u;
@group(0) @binding(0) var<storage, read> dist: array<f32>;
@group(0) @binding(1) var<storage, read> wet: array<u32>;
@group(0) @binding(2) var<storage, read_write> out: array<vec4f>;
@group(0) @binding(3) var<uniform> view: View;
${functions}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.y * WIDE + id.x;
  if (wet[i] == 0u) { return; }
  let q = vec2f(id.xy) + 0.5;
  let d = vec3f((q - 0.5 * view.size) / view.focal, -1.0) / mirror_len(q);
  let s = mirror_drawn(d * dist[i], vec3f(d.x, -d.y, d.z), id.xy);
  out[i] = vec4f(vec2f(s.q), s.share, 1.0);
}`)).dispatchWorkgroups('main', [W, H, 1], { 0: { 0: dist, 1: water, 2: out, 3: new Float32Array([W, H, FOCAL, 1]) } });
    const lost: number[][] = []; let should = 0, found = 0, wrong = 0, off = 0, most = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (!water[i] || dist[i]! > 1) continue;
      const d = ray(x, y), p = d.map(v => v * dist[i]!) as unknown as V, r: V = [d[0], -d[1], d[2]], t = wall(p, r), share = out[4 * i + 2]!;
      if (t === null) { if (share > 0) wrong++; continue; }
      const at = p.map((v, k) => v + r[k]! * t), u = at[0]! / -at[2]! * FOCAL + W / 2, v = at[1]! / -at[2]! * FOCAL + H / 2;
      // Seen in the picture itself?
      if (u < 1 || u > W - 1 || v < 1 || v > H - 1) continue;
      should++;
      if (share <= 0) { lost.push([x, y, Math.round(v)]); continue; }
      found++; const e = Math.hypot(out[4 * i]! + 0.5 - u, out[4 * i + 1]! + 0.5 - v); off += e; most = Math.max(most, e);
    }
    console.log(`${should} pixels should show the wall, ${found} do, ${wrong} show it wrongly; off by ${(off / found).toFixed(2)} pixels, at most ${most.toFixed(1)}`);
    // Only the wall's upper edge may be passed over, by a step.
    for (const [, , v] of lost) expect(v).toBeLessThan(H / 2 - 1.4 / 20 * FOCAL + 5);
    expect(should).toBeGreaterThan(500); expect(found / should).toBeGreaterThan(0.94); expect(wrong / should).toBeLessThan(0.01); expect(off / found).toBeLessThan(1);
  });
});

describe('the list for rays', () => {
  const ask = (rows: Uint32Array, count: number, rays: readonly (readonly [V, V])[]) => {
    const out = new Float32Array(rays.length * 4), given = new Float32Array(rays.length * 8); rays.forEach(([o, d], i) => { given.set(o, 8 * i); given.set(d, 8 * i + 4); });
    new WgslExec(new WgslParser().parse(`@group(0) @binding(0) var<storage, read> pool: array<u32>;
@group(0) @binding(1) var<storage, read> given: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> out: array<vec4f>;
fn ray_count() -> u32 { return ${count}u; }
${rayRowCode()}
${raysWgsl}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let h = things_hit(given[2u * id.x].xyz, given[2u * id.x + 1u].xyz, vec3f(0.0, -1.0, 0.0), 0u, 1000.0); out[id.x] = vec4f(h.t, f32(h.row), h.share, h.n.z); }`))
      .dispatchWorkgroups('main', [rays.length, 1, 1], { 0: { 0: rows, 1: given, 2: out } });
    return rays.map((_, i) => [...out.subarray(4 * i, 4 * i + 4)] as [number, number, number, number]);
  };
  it('meets an upright body where it stands, passes beside and over it, and never the one the ray begins in', () => {
    const rows = new Uint32Array(RAY_THINGS * RAY_ROW.words), put = (i: number, at: V, across: number, along: number, filled: number) => RAY_ROW.write({ at, across, along, filled, mat: 0, body: 0 }, rows, i * RAY_ROW.words, () => 0);
    put(0, [0, 0, -50], 2, 10, 1); put(1, [0, 0, -30], 1, 1, 0.5);
    const [ahead, high, over, beside, inside, back] = ask(rows, 2, [[[0, 0, 0], [0, 0, -1]], [[0, -8, 0], [0, 0, -1]], [[0, -10.5, 0], [0, 0, -1]], [[2.1, 0, 0], [0, 0, -1]], [[0, 0, -50], [0, 0, -1]], [[0, 0, -60], [0, 0, 1]]]) as [number, number, number, number][];
    // Half of the ray gets past the small one, and the solid one behind it stops all: its colour counts.
    expect(ahead![0]).toBeCloseTo(48, 3); expect(ahead![1]).toBe(0); expect(ahead![2]).toBeCloseTo(1, 5); expect(ahead![3]).toBeCloseTo(1, 3);
    expect(high![1]).toBe(0); expect(high![0]).toBeCloseTo(50 - 2 * Math.sqrt(1 - 0.64), 2);
    for (const x of [over, beside, inside]) expect([x![0], x![2]]).toEqual([-1, 0]);
    expect(back![0]).toBeCloseTo(8, 3);
  });
  it('takes the colour of what stops most of the ray, not of a grazed edge before it, and passes what stands on another world', () => {
    const rows = new Uint32Array(RAY_THINGS * RAY_ROW.words), put = (i: number, at: V, body: number) => RAY_ROW.write({ at, across: 2, along: 2, filled: 1, mat: 0, body }, rows, i * RAY_ROW.words, () => 0);
    put(0, [1.95, 0, -20], 0); put(1, [0, 0, -40], 0); put(2, [0, 0, -10], 1);
    const [h] = ask(rows, 3, [[[0, 0, 0], [0, 0, -1]]]); expect(h![1]).toBe(1); expect(h![0]).toBeCloseTo(38, 3); expect(h![2]).toBeCloseTo(1, 5);
  });
  it('lets nobody enter or leave a full list at once while the eye moves', () => {
    const s = stage(20), x = new Things(); x.index.put(s.cell, template, Array.from({ length: RAY_THINGS + 12 }, (_, i) => s.ball(i, (i - 70) * 2.3)));
    const all = [...x.index.all()].map(e => seen(e, new FramesNow(s.camera, s.frames))!), ends = [all[0]!.at, all[all.length - 1]!.at], long = Math.hypot(...ends[1]!.map((q, k) => q - ends[0]![k]!)), way = ends[1]!.map((q, k) => (q - ends[0]![k]!) / long), after = (m: number) => new Map(rayThings(all.map(v => ({ ...v, at: v.at.map((q, k) => q - m * way[k]!) as unknown as V }))).map(r => [r.seen.entry.key, r.held]));
    let was = after(0), changes = 0, most = 0; for (let m = 0.05; m < 12; m += 0.05) { const now = after(m); for (const k of new Set([...was.keys(), ...now.keys()])) { most = Math.max(most, Math.abs((now.get(k) ?? 0) - (was.get(k) ?? 0))); changes += +(was.has(k) !== now.has(k)); } was = now; }
    expect(changes).toBeGreaterThan(4); expect(most).toBeLessThan(0.02);
  });
  it('holds what looks largest from the eye, the same whichever way it looks, and lets a new thing come in slowly', () => {
    const s = stage(20), x = new Things(); x.index.put(s.cell, template, Array.from({ length: 200 }, (_, i) => s.ball(i, (i % 20) * 3)));
    const now = new FramesNow(s.camera, s.frames), all = [...x.index.all()].map(e => seen(e, now)!), list = rayThings(all);
    expect(list).toHaveLength(RAY_THINGS); for (let i = 1; i < list.length; i++) expect(list[i]!.size).toBeLessThanOrEqual(list[i - 1]!.size);
    // The eye turns: every place turns with it, no distance changes.
    const turned = all.map(v => ({ ...v, at: [v.at[2], v.at[1], -v.at[0]] as const, axes: v.axes.map(a => [a[2], a[1], -a[0]] as const) as unknown as typeof v.axes }));
    expect(rayThings(turned).map(r => r.seen.entry.key)).toEqual(list.map(r => r.seen.entry.key));
    const filled = RAY_ROW.fields.find(f => f.name === 'filled')!.at, at = (there: number) => new Float32Array(rayRows(list, () => 0, () => there, () => 0).buffer)[filled]!;
    expect(at(0)).toBe(0); expect(at(0.5)).toBeCloseTo(at(1) / 2, 6); expect(RAY_ROW.words).toBe(8);
  });
});
