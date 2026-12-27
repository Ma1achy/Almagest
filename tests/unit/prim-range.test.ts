import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { VtTree } from '../../src/engine/volume/tree';
import { attachPrims } from '../../src/engine/volume/prims';
import type { VtPrimSource } from '../../src/engine/volume/prim-source';
import { VT_PRIM_FLOATS, VtNodeWord, VtPrimKind, VtPrimRows } from '../../src/engine/volume/layout';
import halo from '../../src/engine/volume/shaders/sample/halo.wgsl?raw';
import gather from '../../src/engine/volume/shaders/gather.wgsl?raw';
import march from '../../src/kinds/nebula/shaders/hii-march.wgsl?raw';

it('reads only the interval covering H II regions, keeping order and both 12-bit indices across systems', () => {
  const { HII, CLOUD, PN } = VtPrimKind;
  const lists = [[], [CLOUD], [HII], [CLOUD, HII, PN, HII, PN], [...Array<number>(4094).fill(PN), HII]];
  const nodes = new Uint32Array(lists.length), flags: number[] = [];
  const ranges: number[] = [];
  for (const list of lists) {
    const tree = new VtTree();
    tree.addSystem({ rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale: 1, translation: [0, 0, 0], aabbLo: [0, 0, 0], aabbHi: [.01, .01, .01], rootLevel: -2, maxLevel: 4, kpcPerUnit: 4, tableRow: 0, eyeRow: 0 });
    const source = list.map((kind): VtPrimSource => ({ kind, centre: [0, 0, 0], lo: [0, 0, 0], hi: [.01, .01, .01] }));
    const packed = new Uint32Array(attachPrims(tree, 0, source, flags.length).buffer);
    nodes[ranges.length / 2] = tree.word(0, VtNodeWord.prims);
    const first = list.indexOf(HII);
    ranges.push(list.length ? flags.length + Math.max(0, first) : 0, first < 0 ? 0 : list.lastIndexOf(HII) - first + 1);
    const words = list.map((_, i) => packed[i * VT_PRIM_FLOATS + VtPrimRows.float('centre', 'kind')]!);
    expect(words.map(x => x & 255)).toEqual(list);
    flags.push(...words);
  }
  const code = `struct Node { prims: u32 }
struct Prim { kind_flags: u32 }
@group(0) @binding(0) var<storage, read> vt_nodes: array<Node>;
@group(0) @binding(1) var<storage, read> vt_prims_buf: array<Prim>;
@group(0) @binding(2) var<storage, read_write> out: array<vec2u>;
${halo.slice(halo.indexOf('fn vt_prim_range'), halo.indexOf('// Local Bubble cavity'))}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { out[id.x] = vt_hii_range(id.x); }`;
  const out = new Uint32Array(ranges.length).fill(999);
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', lists.length, { 0: [nodes, Uint32Array.from(flags), out] });
  expect([...out]).toEqual(ranges);
  for (const source of [gather, march]) expect(source).toContain('vt_hii_range(s.node[');
});
