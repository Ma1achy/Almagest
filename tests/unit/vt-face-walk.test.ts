// A walk past the faces, edges and corners of the octree: the shader's own vt_enter, run by the interpreter. That counts in double
// precision, so what rounding does is tried on a model of the same lines that rounds after every step.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import traverse from '../../src/shaders/photometric/volume/vt-traverse.wgsl?raw';
import { VtTwin, type V3 } from '../../src/photometric/volume/sample-twin';
import { buildFixture } from './vt-fixture';

const { twin: data, tree } = buildFixture(), root = tree.roots[0]!, E = VtTwin.edge(root.level);
const mid = [0, 1, 2].map(a => E * (root.lo[a]! + Math.floor(root.dims[a]! / 2))) as V3, size = root.dims.map(n => n * E), from = root.lo.map(x => x * E);
const MAX = 400;
/** Walks each ray through the root grid: [spans, shortest but the last, sum of their lengths, end, nodes entered twice running]. */
function walk(rays: { o: V3; d: V3; t0: number; t1: number }[], enter = true) {
  const out = new Float32Array(8 * rays.length).fill(NaN), input = new Float32Array(8 * rays.length);
  rays.forEach((r, i) => input.set([...r.o, r.t0, ...r.d, r.t1], 8 * i));
  const code = `${traverse.replace(/atomic<u32>/g, 'u32')}
@group(0) @binding(0) var<storage, read_write> result: array<f32>;
@group(0) @binding(1) var<storage, read> ray: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let a = ray[2u * id.x]; let b = ray[2u * id.x + 1u];
  let o = a.xyz; let d = b.xyz;
  let reach = length(o) / length(d);
  var t = a.w; var node = VT_NONE; var last = VT_NONE; var spans = 0u; var least = 1e30; var sum = 0.0; var same = 0u;
  for (var it = 0u; it < ${MAX}u; it++) {
    if (t >= b.w) { break; }
    let tq = t + max((abs(t) + reach) * 4e-6, 1e-9);
    var leave = 0.0;
    ${enter ? 'let at = vt_enter(0u, node, o, d, tq, 9); node = at.node; leave = at.t_exit;' : 'node = vt_locate(0u, node, o + d * tq, 9); if (node != VT_NONE) { leave = vt_exit(vt_nodes[node], o, d); }'}
    if (node == VT_NONE) { break; }
    let end = max(min(leave, b.w), tq);
    if (node == last) { same += 1u; }
    last = node;
    if (end < b.w) { least = min(least, end - t); }
    sum += end - t; spans += 1u; t = end;
  }
  result[8u * id.x] = f32(spans); result[8u * id.x + 1u] = least; result[8u * id.x + 2u] = sum; result[8u * id.x + 3u] = t; result[8u * id.x + 4u] = f32(same);
}`;
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', rays.length, { 0: [out, input], 1: [data.systems.slice(), data.nodes.slice()] });
  return rays.map((_, i) => ({ spans: out[8 * i]!, least: out[8 * i + 1]!, sum: out[8 * i + 2]!, end: out[8 * i + 3]!, same: out[8 * i + 4]! }));
}
/** Rays along axis `a` that cross the planes in `on` in the middle of the grid at slopes of `s`: a face for one plane, an edge for two. */
const along = (a: number, on: number[], s: number, sign: number, off: number): { o: V3; d: V3; t0: number; t1: number } => {
  const d: V3 = [0, 0, 0], at: V3 = [0, 0, 0]; d[a] = sign; at[a] = mid[a]! + 0.37 * E;
  for (let k = 0; k < 3; k++) if (k !== a) { at[k] = on.includes(k) ? mid[k]! + off : mid[k]! + 0.31 * E; d[k] = on.includes(k) ? s * (k % 2 ? 1 : -1) : 0; }
  const far = 40, t0 = far + (sign > 0 ? from[a]! - at[a]! : at[a]! - from[a]! - size[a]!) + 1e-3, t1 = far + (sign > 0 ? from[a]! + size[a]! - at[a]! : at[a]! - from[a]!) - 1e-3;
  return { o: at.map((x, k) => x - far * d[k]!) as V3, d, t0, t1 };
};

describe('a walk past the faces of the octree', () => {
  const slopes = [0, 1e-7, 3e-6, 3e-5, 1e-3, 0.3].flatMap(s => [s, -s]), rays = [0, 1, 2].flatMap(a => [[(a + 1) % 3], [(a + 2) % 3], [(a + 1) % 3, (a + 2) % 3]].flatMap(on => slopes.flatMap(s => [1, -1].flatMap(sign => [0, 1e-6, -1e-6].map(off => along(a, on, s, sign, off))))));
  // Through corners: every diagonal, exactly and a little beside.
  for (const x of [1, -1]) for (const y of [1, -1]) for (const z of [1, -1]) for (const off of [0, 1e-6]) { const d = [x, y, z].map(v => v / Math.sqrt(3)) as V3, R = 0.9 * E; rays.push({ o: mid.map((v, k) => v - R * d[k]! + (k ? 0 : off)) as V3, d, t0: 0, t1: 2 * R }); }
  const now = walk(rays), was = walk(rays, false);

  it('goes on by a real step: no span is a sliver, no node is entered twice running, and the whole way is covered', () => {
    now.forEach((w, i) => { const r = rays[i]!, name = JSON.stringify(r);
      expect(w.end, name).toBeCloseTo(r.t1, 3); expect(w.sum, name).toBeCloseTo(r.t1 - r.t0, 3); // what is passed over is in the next span
      expect(w.same, name).toBe(0); expect(w.spans, name).toBeLessThan(40); expect(w.least, name).toBeGreaterThan(5e-4 * E / 2 ** 4);
    });
  });
  it('gives the same nodes as before to rays that cross faces squarely', () => {
    const square = rays.map((r, i) => ({ r, i })).filter(({ r }) => Math.min(...r.d.filter(x => x).map(Math.abs)) > 0.2 && r.t0 > 0); expect(square.length).toBeGreaterThan(20);
    for (const { i } of square) expect(Math.abs(now[i]!.spans - was[i]!.spans)).toBeLessThanOrEqual(2);
  });
  it('is the step of every walk in the march', () => {
    const src = ['dust-volume-march', 'volume/vt-sample'].map(f => readFileSync(new URL(`../../src/shaders/photometric/${f}.wgsl`, import.meta.url), 'utf8')).join('\n');
    expect(src.match(/vt_enter\(/g)).toHaveLength(5); expect(src).not.toMatch(/vt_exit\(/); expect(src).not.toMatch(/vt_locate\([^;]*\btq\b/);
  });
});

describe('the same walk in single precision', () => {
  const f = Math.fround, e = f(1.6), add = (a: number, b: number) => f(f(a) + f(b)), mul = (a: number, b: number) => f(f(a) * f(b));
  const cellOf = (p: V3) => p.map(x => Math.floor(f(x / e))) as V3;
  /** vt_enter (now) or vt_locate and vt_exit (before) on a grid of cells of 1.6, line for line. */
  function enter(o: V3, d: V3, tq: number, now: boolean): [V3, number] {
    let p = o.map((x, a) => add(x, mul(d[a]!, tq))) as V3, n = cellOf(p), leave = tq;
    for (let i = 0; i < 6; i++) {
      const lo = n.map(c => mul(c, e)), t = d.map((x, a) => Math.abs(x) < 1e-30 ? 1e30 : mul(add(x > 0 ? add(lo[a]!, e) : lo[a]!, -o[a]!), f(1 / x))), near = add(tq, f(mul(1e-3, e) / f(Math.hypot(...d))));
      leave = Math.min(...t); if (!now || leave > near) break;
      p = p.map((x, a) => t[a]! > near ? x : d[a]! > 0 ? add(add(lo[a]!, e), mul(add(Math.abs(lo[a]!), e), 5e-7)) : add(lo[a]!, -mul(add(Math.abs(lo[a]!), e), 5e-7))) as V3; n = cellOf(p);
    }
    return [n, leave];
  }
  function walk(o: V3, d: V3, t0: number, t1: number, now: boolean) {
    const reach = f(f(Math.hypot(...o)) / f(Math.hypot(...d))), cells: string[] = [], ends: number[] = []; let t = f(t0);
    while (t < t1 && cells.length < 5000) { const tq = add(t, Math.max(mul(add(Math.abs(t), reach), 4e-6), 1e-9)), [n, leave] = enter(o, d, tq, now); t = Math.max(Math.min(leave, t1), tq); cells.push(n.join()); ends.push(t); }
    return { cells, ends, least: Math.min(...ends.slice(0, -1).map((x, i) => x - (i ? ends[i - 1]! : t0))) };
  }
  // Face on: an eye 1e5 away, so rays lean by some 3e-5; the ray starts near the disc, 4 before its middle, which it crosses at a face.
  const rays: { o: V3; d: V3 }[] = [];
  for (const axis of [0, 1, 2]) for (const sign of [1, -1]) for (const [u, v] of [[1, 0], [0, 1], [1, 1], [1, -1], [-1, 1]]) for (const face of [-3.2, -1.6, 0, 1.6, 3.2, 4.8]) for (const lean of [1e-5, 3.2e-5, -3.2e-5, 5e-4]) for (const at of [-1.13, 0.021, 0.5]) {
    const d: V3 = [0, 0, 0], o: V3 = [0, 0, 0], a = (axis + 1) % 3, b = (axis + 2) % 3; d[axis] = sign; o[axis] = f(-4 * sign);
    d[a] = u ? f(u * lean) : 0; o[a] = u ? f(face - (4 + at) * d[a]!) : 0.7; d[b] = v ? f(v * lean) : 0; o[b] = v ? f(face - (4 + at) * d[b]!) : 0.7; rays.push({ o, d });
  }
  it('has no slivers, never turns back, and crosses each cell once, where the old one went on by nudges', () => {
    let before = 0, bad = 0;
    for (const { o, d } of rays) {
      const now = walk(o, d, 2.3, 5.7, true), was = walk(o, d, 2.3, 5.7, false), name = JSON.stringify({ o, d });
      expect(now.cells.length, name).toBeLessThanOrEqual(6); expect(new Set(now.cells).size, name).toBe(now.cells.length); expect(now.least, name).toBeGreaterThan(5e-4 * 1.6); expect(now.ends.at(-1), name).toBeCloseTo(5.7, 5);
      before = Math.max(before, was.cells.length); if (was.cells.length > 6) bad++;
      // Every span lies in its cell, counted exactly: along the way to a thousandth of the edge, sideways to what the lean makes of that and rounding.
      now.cells.forEach((c, i) => { for (const t of [i ? now.ends[i - 1]! : 2.3, now.ends[i]!]) c.split(',').forEach((n, a) => { const x = o[a]! + t * d[a]!, room = 2e-3 * Math.abs(d[a]!) + 3e-6; expect(x, name).toBeGreaterThan(+n * 1.6 - room); expect(x, name).toBeLessThan((+n + 1) * 1.6 + room); }); });
    }
    console.log(`${rays.length} rays along faces and edges: longest walk before ${before} spans, ${bad} rays of more than 6; now ${Math.max(...rays.map(r => walk(r.o, r.d, 2.3, 5.7, true).cells.length))}`);
    expect(before).toBeGreaterThan(40);
  });
});
