/**
 * Finer lists of a node's prims. A node is some hundred pixels wide where it is read, and a ray would try every prim on it. Its box is cut into
 * CELLS cells a side, each with the prims that can be met in it. A ray handles a prim only in the cell where it passes nearest to its centre
 * (clamped to its way through the node), so each counts once, as from the whole list.
 */
import { VT_PRIM_FLOATS, VtNodeWord, VtPrimKind, VtPrimRows } from './layout';
import { vtVoxel } from './lattice';
import type { VtTree } from './tree';

export const CELLS = 8;
/** A node with fewer is tried whole. */
export const LEAST = 24;
/** The record after a node's last prim while it has no lists: of no kind that anybody draws. */
export const NO_CELLS = 0;

/** Where a prim can be met: a ball round its centre, for a pixel of width `fp`. Infinite: a column without an end. As ks_node_hits_prim and the march have it, never less. */
export function primReach(P: Float32Array, i: number, fp: number): number {
  const b = i * VT_PRIM_FLOATS, kind = new Uint32Array(P.buffer, P.byteOffset)[b + VtPrimRows.float('centre', 'kind')]! & 255, p = b + VtPrimRows.float('params'), r = b + VtPrimRows.float('frame'), soft = .25 * fp * fp;
  if (kind === VtPrimKind.SUM) return Math.sqrt(30 * (Math.max(P[p]!, P[p + 1]!) + soft));
  // A region's own light spreads over pixels and does not end at its attach radius (vt_hii_glow); params2 has its widths, as a sum's params.
  if (kind === VtPrimKind.HII) { const w = b + VtPrimRows.float('params2'); return Math.max(P[p + 2]!, Math.sqrt(30 * (Math.max(P[w]!, P[w + 1]!) + soft))); }
  if (kind === VtPrimKind.SHELL || kind === VtPrimKind.STUDY) return P[p + 2]!;
  if (kind === VtPrimKind.PN) return Math.sqrt(P[p + 2]! ** 2 + 30 * soft);
  if (kind === VtPrimKind.CLOUD || kind === VtPrimKind.CLUSTER) {
    // Widest axis: one over the smallest singular value, bounded from the inverse of the frame's rows, which are orthogonal.
    const wide = Math.max(...[0, 1, 2].map(k => 1 / Math.hypot(P[r + 4 * k]!, P[r + 4 * k + 1]!, P[r + 4 * k + 2]!)));
    return kind === VtPrimKind.CLOUD ? Math.sqrt(30) * wide : Math.sqrt(30 * (wide * wide + soft));
  }
  return Infinity;
}

/** The lists of one node into `out` at `at` (floats): CELLS^3 + 1 starts, then the prims' numbers in order. Returns the floats written, or 0 where they do not fit or the node has few. `fp`: widest pixel the node is read with. */
export function cellLists(tree: VtTree, node: number, P: Float32Array, fp: number, out: Float32Array, at: number): number {
  const w = tree.word(node, VtNodeWord.prims), first = w & 0xfffff, n = (w >>> 20) - 1, G = CELLS, heads = G ** 3 + 1;
  if (n < LEAST || at + heads > out.length) return 0;
  const { lo, edge } = tree.box(node), c = edge / G, counts = new Uint32Array(heads), met: number[] = [];
  const clamp = (x: number) => Math.min(G - 1, Math.max(0, Math.floor(x)));
  for (let i = first; i < first + n; i++) {
    // A little more than its reach: the shader's cells are found in single precision.
    const r = primReach(P, i, fp) * 1.0001 + 1e-5 * edge, o = i * VT_PRIM_FLOATS, q = [P[o]! - lo[0], P[o + 1]! - lo[1], P[o + 2]! - lo[2]], a = q.map(x => clamp((x - r) / c)), b = q.map(x => clamp((x + r) / c));
    for (let z = a[2]!; z <= b[2]!; z++) { const dz = Math.max(z * c - q[2]!, 0, q[2]! - (z + 1) * c) ** 2; for (let y = a[1]!; y <= b[1]!; y++) { const dy = dz + Math.max(y * c - q[1]!, 0, q[1]! - (y + 1) * c) ** 2; if (dy > r * r) continue;
      for (let x = a[0]!; x <= b[0]!; x++) if (dy + Math.max(x * c - q[0]!, 0, q[0]! - (x + 1) * c) ** 2 <= r * r) { const k = x + G * (y + G * z); counts[k + 1]!++; met.push(k, i); } } }
  }
  const total = met.length / 2;
  if (at + heads + total > out.length) return 0;
  for (let k = 1; k < heads; k++) counts[k]! += counts[k - 1]!;
  out.set(counts, at);
  const next = counts.slice();
  for (let j = 0; j < met.length; j += 2) out[at + heads + next[met[j]!]!++] = met[j + 1]!;
  return heads + total;
}

/** What the shader does (prim-cells in glow.wgsl): the prims a ray handles on its way from t0 to t1 through a node, each once. `tries`: how many it looked at. */
export function* cellWalk(tree: VtTree, node: number, P: Float32Array, lists: Float32Array, at: number, o: readonly number[], d: readonly number[], t0: number, t1: number, seen: { tries: number }): Generator<number> {
  const { lo, edge } = tree.box(node), G = CELLS, c = edge / G, heads = G ** 3 + 1, dd = d[0]! * d[0]! + d[1]! * d[1]! + d[2]! * d[2]!;
  const step = d.map(x => x < 0 ? -1 : 1), cell = o.map((x, k) => Math.min(G - 1, Math.max(0, Math.floor((x + d[k]! * t0 - lo[k]!) / c))));
  for (let ta = t0, it = 0; it < 3 * G; it++) {
    const ends = cell.map((q, k) => Math.abs(d[k]!) < 1e-30 ? Infinity : (lo[k]! + c * (q + (step[k]! > 0 ? 1 : 0)) - o[k]!) / d[k]!), axis = ends[0]! <= ends[1]! && ends[0]! <= ends[2]! ? 0 : ends[1]! <= ends[2]! ? 1 : 2;
    const out = cell[axis]! + step[axis]!, last = ends[axis]! >= t1 || out < 0 || out >= G, tb = last ? t1 : Math.max(ends[axis]!, ta);
    const k = at + cell[0]! + G * (cell[1]! + G * cell[2]!);
    for (let j = lists[k]!; j < lists[k + 1]!; j++) {
      const i = lists[at + heads + j]!, b = i * VT_PRIM_FLOATS; seen.tries++;
      const near = Math.min(t1, Math.max(t0, -((o[0]! - P[b]!) * d[0]! + (o[1]! - P[b + 1]!) * d[1]! + (o[2]! - P[b + 2]!) * d[2]!) / dd));
      if (near >= ta && (near < tb || last)) yield i;
    }
    if (last) return;
    cell[axis] = out; ta = tb;
  }
}

/**
 * The finer lists of all nodes that have enough prims, in numbers from the start of the table's own part, and each node's last prim told where its lists
 * are. They hold for pixels up to the node's own voxel (attachPrims merges light for the same), so they do not hang on where the eye is.
 */
export function cellRows(tree: VtTree, P: Float32Array, base: number, room: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(room), words = new Uint32Array(P.buffer, P.byteOffset);
  let used = 0;
  for (let n = 0; n < tree.count; n++) {
    const w = tree.word(n, VtNodeWord.prims), count = w >>> 20;
    if (count <= LEAST) continue;
    const last = ((w & 0xfffff) + count - 1) * VT_PRIM_FLOATS, wrote = cellLists(tree, n, P, vtVoxel(tree.level(n)), out, used);
    words[last + VtPrimRows.float('centre', 'kind')] = wrote ? VtPrimKind.CELLS : NO_CELLS;
    P[last + VtPrimRows.float('params')] = wrote ? base + used : 0;
    used += wrote;
  }
  return out.slice(0, 4 * Math.ceil(used / 4));
}
