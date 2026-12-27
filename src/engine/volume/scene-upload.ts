/** The tree's nodes and prims on their way to the card. */
import { VT_NODE_WORDS, VtSystemFloat } from './layout';
import { attachPrims } from './prims';
import type { VtPrimSource } from './prim-source';
import type { V3 } from './residency';
import { MAX_NODES, VtTree } from './tree';
import type { VtScene } from './scene';

/** New nodes and changed node words. */
export function uploadNodes(Q: GPUQueue, nodes: GPUBuffer, t: VtTree): void {
  if (t.count > MAX_NODES) throw Error('vt: node capacity exceeded');
  if (t.count > t.uploaded) {
    Q.writeBuffer(nodes, t.uploaded * VT_NODE_WORDS * 4, t.nodes as Uint32Array<ArrayBuffer>, t.uploaded * VT_NODE_WORDS, (t.count - t.uploaded) * VT_NODE_WORDS);
    t.uploaded = t.count;
  }
  for (const n of t.renewed) Q.writeBuffer(nodes, 4 * n * VT_NODE_WORDS, t.nodes as Uint32Array<ArrayBuffer>, n * VT_NODE_WORDS, VT_NODE_WORDS);
  for (const i of t.dirty) if (!t.renewed.has(Math.floor(i / VT_NODE_WORDS))) Q.writeBuffer(nodes, 4 * i, t.nodes as Uint32Array<ArrayBuffer>, i, 1);
  t.renewed.clear();
  t.dirty.clear();
}

/** All prims of a scene, with the stored flows that lie in it, attached to its nodes. */
export function packPrims(sc: VtScene, flows: readonly VtPrimSource[], study: VtPrimSource | null = null): Float32Array {
  const t = sc.tree;
  let offset=0;
  const chunks=sc.prims.map((ps,i)=>{const a=attachPrims(t,i,[...ps,...flows.filter(f=>flowSystem(sc, f)===i).map(f=>flowBox(t.systems[i]!,f)),...(study&&!i?[study]:[])],offset);offset+=a.length/24;return a;});
  const pr=new Float32Array(offset*24);
  let at=0;
  for(const a of chunks){new Uint32Array(pr.buffer).set(new Uint32Array(a.buffer),at);at+=a.length;}
  return pr;
}

/** A stored flow belongs to the first galaxy whose box holds all of it (-1: none, and its light stays with its points). */
export function flowSystem(sc: VtScene | null, f: VtPrimSource): number {
  return sc ? sc.tree.systems.slice(0, sc.content.length).findIndex(m => {
    if (!m) return false;
    const q = flowBox(m, f);
    return q.lo.every((x, a) => x >= m[VtSystemFloat.aabbLo + a]!) && q.hi.every((x, a) => x <= m[VtSystemFloat.aabbHi + a]!);
  }) : -1;
}

/** Its bounding box in a system's frame. */
export function flowBox(m: Float32Array, f: VtPrimSource): VtPrimSource {
  const L = VtSystemFloat.localFromView, place = (p: V3) => [0, 1, 2].map(j => m[L + j]! * p[0] + m[L + j + 4]! * p[1] + m[L + j + 8]! * p[2] + m[L + j + 12]!) as V3;
  const lo: V3 = [Infinity, Infinity, Infinity], hi: V3 = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < 8; k++) {
    // Single precision places the box in the tree: allow for its rounding.
    place([0, 1, 2].map(a => (k >> a & 1 ? f.hi : f.lo)[a]!) as V3).forEach((x, a) => {
      const e = 1e-6 * (1 + Math.abs(x));
      lo[a] = Math.min(lo[a]!, x - e);
      hi[a] = Math.max(hi[a]!, x + e);
    });
  }
  return { ...f, centre: place(f.centre), lo, hi };
}
