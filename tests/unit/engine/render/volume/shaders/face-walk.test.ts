import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import traverse from '../../../../../../src/engine/render/volume/shaders/vt-traverse.wgsl?raw';
import { VT_FRAME_ROWS, VT_NO_SLOT, VT_SYSTEM_ROWS, VtNodeWord, packSlotWord } from '../../../../../../src/engine/render/volume/layout';
import { VtTree } from '../../../../../../src/engine/render/volume/tree/index';
import { vtCellSize, vtRootLevel } from '../../../../../../src/universe/web/lattice';

type V3 = [number, number, number];
const tree = new VtTree();
const half = 3.2, rootLevel = vtRootLevel(half), th = 0.3, c = Math.cos(th), s = Math.sin(th);
tree.addSystem({
  rotation: [c, -s, 0, s * 0.96, c * 0.96, -0.28, s * 0.28, c * 0.28, 0.96],
  scale: 1.25, translation: [0.4, -0.3, 0.05],
  aabbLo: [-half, -half, -0.8], aabbHi: [half, half, 0.8], rootLevel, maxLevel: rootLevel + 4, kpcPerUnit: 4.7,
  tableRow: VT_FRAME_ROWS, eyeRow: VT_FRAME_ROWS + VT_SYSTEM_ROWS,
});
const root = tree.roots[0]!, E = vtCellSize(root.level);
let slot = 0;
for (let i = 0; i < root.dims[0] * root.dims[1] * root.dims[2]; i++) tree.setWord(root.first + i, VtNodeWord.dust, packSlotWord(slot++, { resident: true }));
const ca = tree.split(root.first + 5), cb = tree.split(root.first + 6), flatSlot = slot++;
for (let o = 0; o < 8; o++) {
  const n = ca + o;
  if (o < 3) tree.setWord(n, VtNodeWord.dust, packSlotWord(flatSlot, { sub: o, flat: true, resident: true }));
  else if (o === 3) tree.setWord(n, VtNodeWord.dust, packSlotWord(slot++, { resident: false }));
  else if (o === 4) tree.setWord(n, VtNodeWord.dust, packSlotWord(slot++, { resident: true }));
  else tree.setWord(n, VtNodeWord.dust, packSlotWord(VT_NO_SLOT));
}
const cc = tree.split(cb + 2);
for (let o = 0; o < 8; o++) tree.setWord(cc + o, VtNodeWord.dust, packSlotWord(o % 2 ? VT_NO_SLOT : slot++, { resident: true }));
const systems = tree.systemBuffer(), nodes = tree.nodeBuffer().slice();
const mid = [0, 1, 2].map(a => E * (root.lo[a]! + Math.floor(root.dims[a]! / 2))) as V3, size = root.dims.map(n => n * E), from = root.lo.map(x => x * E);
const MAX = 400;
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
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', rays.length, { 0: [out, input], 1: [systems.slice(), nodes.slice()] });
  return rays.map((_, i) => ({ spans: out[8 * i]!, least: out[8 * i + 1]!, sum: out[8 * i + 2]!, end: out[8 * i + 3]!, same: out[8 * i + 4]! }));
}
const along = (a: number, on: number[], s: number, sign: number, off: number): { o: V3; d: V3; t0: number; t1: number } => {
  const d: V3 = [0, 0, 0], at: V3 = [0, 0, 0]; d[a] = sign; at[a] = mid[a]! + 0.37 * E;
  for (let k = 0; k < 3; k++) if (k !== a) { at[k] = on.includes(k) ? mid[k]! + off : mid[k]! + 0.31 * E; d[k] = on.includes(k) ? s * (k % 2 ? 1 : -1) : 0; }
  const far = 40, t0 = far + (sign > 0 ? from[a]! - at[a]! : at[a]! - from[a]! - size[a]!) + 1e-3, t1 = far + (sign > 0 ? from[a]! + size[a]! - at[a]! : at[a]! - from[a]!) - 1e-3;
  return { o: at.map((x, k) => x - far * d[k]!) as V3, d, t0, t1 };
};

describe('a walk past the faces of the octree', () => {
  const slopes = [0, 1e-7, 3e-6, 3e-5, 1e-3, 0.3].flatMap(s => [s, -s]), rays = [0, 1, 2].flatMap(a => [[(a + 1) % 3], [(a + 2) % 3], [(a + 1) % 3, (a + 2) % 3]].flatMap(on => slopes.flatMap(s => [1, -1].flatMap(sign => [0, 1e-6, -1e-6].map(off => along(a, on, s, sign, off))))));
  for (const x of [1, -1]) for (const y of [1, -1]) for (const z of [1, -1]) for (const off of [0, 1e-6]) { const d = [x, y, z].map(v => v / Math.sqrt(3)) as V3, R = 0.9 * E; rays.push({ o: mid.map((v, k) => v - R * d[k]! + (k ? 0 : off)) as V3, d, t0: 0, t1: 2 * R }); }
  const now = walk(rays), was = walk(rays, false);

  it('goes on by a real step: no span is a sliver, no node is entered twice running, and the whole way is covered', () => {
    now.forEach((w, i) => { const r = rays[i]!, name = JSON.stringify(r);
      expect(w.end, name).toBeCloseTo(r.t1, 3); expect(w.sum, name).toBeCloseTo(r.t1 - r.t0, 3);
      expect(w.same, name).toBe(0); expect(w.spans, name).toBeLessThan(40); expect(w.least, name).toBeGreaterThan(5e-4 * E / 2 ** 4);
    });
  });
  it('gives the same nodes as before to rays that cross faces squarely', () => {
    const square = rays.map((r, i) => ({ r, i })).filter(({ r }) => Math.min(...r.d.filter(x => x).map(Math.abs)) > 0.2 && r.t0 > 0); expect(square.length).toBeGreaterThan(20);
    for (const { i } of square) expect(Math.abs(now[i]!.spans - was[i]!.spans)).toBeLessThanOrEqual(2);
  });
});
