// Finer lists inside a node: a ray meets the same prims as with the whole list, each once, and looks at far fewer.
import { expect, it } from 'vitest';
import { VT_PRIM_FLOATS, VtNodeWord, VtPrimKind } from '../../src/photometric/volume/layout';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import traverse from '../../src/shaders/photometric/volume/vt-traverse.wgsl?raw';
import types from '../../src/shaders/photometric/volume/sample/types.wgsl?raw';
import halo from '../../src/shaders/photometric/volume/sample/halo.wgsl?raw';
import near from '../../src/shaders/photometric/volume/sample/near.wgsl?raw';
import { CELLS, cellLists, cellRows, cellWalk, LEAST, primReach } from '../../src/photometric/volume/prim-cells';
import { sumRecord } from '../../src/photometric/volume/prims';
import { vtVoxel } from '../../src/photometric/volume/lattice';
import { packPrim, VtTree } from '../../src/photometric/volume/tree';

let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, V = (s: number) => [0, 1, 2].map(() => (rnd() - .5) * s) as [number, number, number];
function stage(n: number) {
  const tree = new VtTree(); tree.addSystem({ rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale: 1, translation: [0, 0, 0], aabbLo: [-.8, -.8, -.8], aabbHi: [.8, .8, .8], rootLevel: 0, maxLevel: 4, kpcPerUnit: 1, tableRow: 0, eyeRow: 0 });
  const node = tree.roots[0]!.first, { lo, edge } = tree.box(node), P = new Float32Array(n * VT_PRIM_FLOATS);
  for (let i = 0; i < n; i++) {
    const kind = [VtPrimKind.HII, VtPrimKind.SHELL, VtPrimKind.SUM, VtPrimKind.CLOUD, VtPrimKind.CLUSTER, VtPrimKind.PN, VtPrimKind.CAVITY][i ? i % 6 : 6]!, r = .002 + .06 * rnd() ** 3, s = [r / 3, r / 8, r / 5];
    packPrim(P, i, { kind, centre: lo.map(x => x + edge * (1.2 * rnd() - .1)) as [number, number, number], rows: [[1 / s[0]!, 0, 0], [0, 1 / s[1]!, 0], [0, 0, 1 / s[2]!]], params: kind === VtPrimKind.SUM ? [r * r / 30, r * r / 60, Math.sqrt(30 * (r * r / 30 + .25 * (edge / 16) ** 2)), 1] : [r, r, r, 0], params2: [r * r / 20, r * r / 90, 0, 0] });
  }
  // The record after the last is the node's own (cellRows).
  tree.setWord(node, VtNodeWord.prims, (n + 1) << 20);
  return { tree, node, lo, edge, P };
}

it('meets every prim within its reach once, and none is lost, from any side and from inside', () => {
  const { tree, node, lo, edge, P } = stage(400), fp = .002, out = new Float32Array(200000), used = cellLists(tree, node, P, fp, out, 100);
  expect(used).toBeGreaterThan(CELLS ** 3);
  let looked = 0, whole = 0, hits = 0;
  for (let k = 0; k < 4000; k++) {
    const inside = k % 4 === 0, to = lo.map(x => x + edge * rnd()), from = inside ? lo.map(x => x + edge * rnd()) : to.map((x, i) => x + V(6)[i]!), d = k % 7 ? to.map((x, i) => x - from[i]!) : [0, 0, k % 2 ? 1 : -1];
    let t0 = 0, t1 = Infinity; for (let a = 0; a < 3; a++) { if (Math.abs(d[a]!) < 1e-30) { if (from[a]! < lo[a]! || from[a]! > lo[a]! + edge) t1 = -1; continue; } const p = (lo[a]! - from[a]!) / d[a]!, q = (lo[a]! + edge - from[a]!) / d[a]!; t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q)); }
    if (!(t1 > t0)) continue;
    const seen = { tries: 0 }, got = [...cellWalk(tree, node, P, out, 100, from, d, t0, t1, seen)], dd = d.reduce((s, x) => s + x * x, 0); looked += seen.tries; whole += 400;
    expect(new Set(got).size).toBe(got.length);
    for (let i = 0; i < 400; i++) { const c = [0, 1, 2].map(a => P[i * VT_PRIM_FLOATS + a]!), t = Math.min(t1, Math.max(t0, -c.reduce((s, x, a) => s + (from[a]! - x) * d[a]!, 0) / dd)), off = Math.hypot(...c.map((x, a) => from[a]! + t * d[a]! - x)); if (off <= primReach(P, i, fp)) { hits++; expect(got, `ray ${k}, prim ${i}`).toContain(i); } }
  }
  expect(hits).toBeGreaterThan(4000); expect(looked).toBeLessThan(whole / 4);
});

it('leaves a node whole that has few, or whose lists have no room', () => {
  const few = stage(LEAST - 1), many = stage(200);
  expect(cellLists(few.tree, few.node, few.P, .001, new Float32Array(1e5), 0)).toBe(0);
  const tight = new Float32Array(CELLS ** 3 + 5); expect(cellLists(many.tree, many.node, many.P, .001, tight, 0)).toBe(0); expect(tight.every(x => x === 0)).toBe(true);
});

/** The shader's own walk (sample/near.wgsl), over rays through one node: what it collected, by ray, and whether it left the whole list standing. */
function shader(tree: VtTree, node: number, P: Float32Array, tables: Float32Array, rays: { o: number[]; d: number[]; t0: number; t1: number; fp: number }[]) {
  const strip = (s: string) => s.replace(/^\/\/\s*#import.*$/gm, ''), out = new Uint32Array(80 * rays.length), input = new Float32Array(12 * rays.length); rays.forEach((r, i) => { input.set([...r.o, r.t0, ...r.d, r.t1, r.fp], 12 * i); });
  const pick = (code: string, name: string) => { const m = new RegExp(`^(struct|fn) ${name}\\b[\\s\\S]*?^}`, 'm').exec(code); if (!m) throw Error(name); return m[0]; }, T = strip(traverse), line = (code: string, re: RegExp) => { const m = re.exec(code); if (!m) throw Error(String(re)); return m[0]; };
  const code = [line(T, /^const VT_INTERIOR.*$/m), line(T, /^const VT_CELL0.*$/m), line(T, /^const VT_LEVEL_BIAS.*$/m), ...['VtNode', 'VtSystem', 'VtPrim'].map(n => pick(T, n)),
    'struct VtRay { o: vec3f, d: vec3f, fp0: f32, fp_rate: f32 }\nstruct VtSpan { t0: f32, t1: f32, n: u32, sys: array<u32, 4>, node: array<u32, 4> }',
    '@group(0) @binding(0) var<storage, read_write> out: array<u32>;\n@group(0) @binding(1) var<storage, read> rays: array<vec4f>;',
    '@group(1) @binding(0) var<storage, read> vt_systems: array<VtSystem>;\n@group(1) @binding(1) var<storage, read> vt_nodes: array<VtNode>;\n@group(1) @binding(2) var<storage, read> vt_prims_buf: array<VtPrim>;\n@group(1) @binding(3) var<storage, read> vt_tables: array<vec4f>;',
    ...['vt_node_level', 'vt_local_per_world'].map(n => line(T, new RegExp(`^fn ${n}\\(.*$`, 'm'))), ...['vt_edge', 'vt_box_lo', 'vt_to_local', 'vt_dir_to_local'].map(n => line(T, new RegExp(`^fn ${n}\\(.*$`, 'm'))), pick(strip(halo), 'vt_prim_range'),
    ...['HII', 'SUM', 'SHELL', 'CELLS'].map(k => line(types, new RegExp(`^const VT_PRIM_${k}: .*$`, 'm'))), near,
    `@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
      let a = rays[3u * id.x]; let b = rays[3u * id.x + 1u]; let c = rays[3u * id.x + 2u];
      var s: VtSpan; s.t0 = a.w; s.t1 = b.w; s.n = 1u; s.sys[0] = 0u; s.node[0] = ${node}u;
      vt_near_begin(s, VtRay(a.xyz, b.xyz, c.x, 0.0));
      out[80u * id.x] = vt_near_whole; out[80u * id.x + 1u] = vt_near_n(0u);
      if (vt_near_whole == 0u) { for (var i = 0u; i < vt_near_n(0u); i++) { out[80u * id.x + 2u + i] = vt_near(0u, i); } }
    }`].join('\n');
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', rays.length, { 0: [out, input], 1: [tree.systemBuffer(), tree.nodes.slice(), P.slice(), tables] });
  return rays.map((_, i) => ({ whole: out[80 * i]! !== 0, got: [...out.subarray(80 * i + 2, 80 * i + 2 + (out[80 * i] ? 0 : out[80 * i + 1]!))] }));
}
/** A node whose prims end with the record of its lists, as attachPrims leaves it, and the table with them. */
function carded(n: number) {
  const s = stage(n), P = new Float32Array((n + 1) * VT_PRIM_FLOATS); new Uint32Array(P.buffer).set(new Uint32Array(s.P.buffer)); packPrim(P, n, { centre: [0, 0, 0], kind: 0 });
  const tables = new Float32Array(400000), lists = cellRows(s.tree, P, 64, 390000); tables.set(lists, 64); return { ...s, P, tables };
}
it('collects in the shader all that a ray can meet, each once, and says so where it cannot', () => {
  const { tree, node, lo, edge, P, tables } = carded(300), voxel = edge / 16, rays: { o: number[]; d: number[]; t0: number; t1: number; fp: number }[] = [];
  for (let k = 0; rays.length < 160; k++) {
    const to = lo.map(x => x + edge * rnd()), o = k % 3 ? to.map((x, i) => x + V(4)[i]!) : lo.map(x => x + edge * rnd()), d = k % 11 ? to.map((x, i) => x - o[i]!) : [0, k % 2 ? 1 : -1, 0]; let t0 = 0, t1 = Infinity;
    for (let a = 0; a < 3; a++) { if (!d[a]) { if (o[a]! < lo[a]! || o[a]! > lo[a]! + edge) t1 = -1; continue; } const p = (lo[a]! - o[a]!) / d[a]!, q = (lo[a]! + edge - o[a]!) / d[a]!; t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q)); }
    if (t1 > t0) rays.push({ o, d, t0, t1, fp: rays.length % 20 === 19 ? 1.5 * voxel : .4 * voxel });
  }
  const seen = shader(tree, node, P, tables, rays); let whole = 0, met = 0, kept = 0;
  seen.forEach(({ whole: all, got }, r) => {
    const { o, d, t0, t1, fp } = rays[r]!; if (all) { whole++; return; }
    expect(fp).toBeLessThan(voxel); expect(new Set(got).size).toBe(got.length); expect(got, 'in the order of the node\'s list').toEqual([...got].sort((p, q) => p - q)); kept += got.length; const dd = d.reduce((s, x) => s + x * x, 0);
    for (let i = 0; i < 300; i++) { const c = [0, 1, 2].map(a => P[i * VT_PRIM_FLOATS + a]!), t = Math.min(t1, Math.max(t0, -c.reduce((s, x, a) => s + (o[a]! - x) * d[a]!, 0) / dd)), off = Math.hypot(...c.map((x, a) => o[a]! + t * d[a]! - x)); if (off <= .999 * primReach(P, i, fp)) { met++; expect(got, `ray ${r}, prim ${i}`).toContain(i); } }
  });
  expect(rays.filter(r => r.fp > voxel).length).toBeGreaterThan(5); expect(whole).toBeGreaterThanOrEqual(rays.filter(r => r.fp > voxel).length); expect(whole).toBeLessThan(rays.length / 3);
  expect(met).toBeGreaterThan(300); expect(kept).toBeLessThan((rays.length - whole) * 300 / 8);
}, 60000);
it('lets the whole list stand in the shader where there are no lists', () => {
  const { tree, node, lo, edge, P } = carded(300), bare = P.slice(); new Uint32Array(bare.buffer)[300 * VT_PRIM_FLOATS + 3] = 0;
  const [r] = shader(tree, node, bare, new Float32Array(1000), [{ o: lo.map(x => x + .5 * edge), d: [1, 0, 0], t0: 0, t1: .4 * edge, fp: .001 }]); expect(r!.whole).toBe(true);
});

it('is told by the engine how far a merged light reaches, for every pixel its lists are used with', () => {
  for (const [radius, core] of [[.02, .001], [1e-4, .003], [0, 0]] as const) for (const level of [0, 3, 6]) {
    const voxel = vtVoxel(level), light = (x: number) => ({ at: [x, 0, 0] as [number, number, number], light: [1, 2, .5, .2, 3] as [number, number, number, number, number], radius, core, from: 0, own: false }), q = sumRecord([light(0), light(.3 * voxel)], voxel), P = new Float32Array(VT_PRIM_FLOATS);
    packPrim(P, 0, q); for (const fp of [voxel, .5 * voxel, 0]) expect(q.params![2]!).toBeGreaterThanOrEqual(primReach(P, 0, fp) * (1 - 1e-6));
  }
});
