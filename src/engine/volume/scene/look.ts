/** Looking into a scene of the brick tree from outside: the octree's overlay, the cursor, the counters. */
import { VT_STATS_BYTES, VtStatsWord } from '../bindings';
import { VT_EMPTY, VtNodeWord, VtPrimKind } from '../layout';
import { vtLevel } from '../../../universe/web/lattice';
import type { V3 } from '../tree/residency';
import type { VtDebugNode, VtScene } from './index';

import type { OctreeChannel } from '../../../makers/galaxy/types';
import type { Frame } from '../../../core/camera/frames';
import { vtCellSize } from '../../../universe/web/lattice';
import type { TreeCell } from '../../../universe/web/octree';
import { treeUse, type TreeUse } from '../tree/budget';

/** The outer box of a galaxy's roots, in its own frame. */
export interface CellBounds { place: Frame; low: V3; high: V3 }
export interface TreePicture {
  nodes: readonly VtDebugNode[];
  bounds?: readonly CellBounds[];
  used: TreeUse;
  room: TreeUse;
}
type Tree = Pick<VtScene, 'tree' | 'frames'>;
export interface TreeSource {
  debugTree(channel: 'dust' | 'gas' | 'ionised'): VtDebugNode[];
  wholeTree(): { nodes: VtDebugNode[]; bounds: CellBounds[] };
  poolStats(): { dustUsed: number; nodes: number } | null;
}

export function treePicture(channel: OctreeChannel, volume: TreeSource | null, points: { cells: readonly TreeCell[]; drawn: number }, room: TreeUse): TreePicture {
  const held = volume?.poolStats(), whole = channel === 'whole' ? volume?.wholeTree() : undefined;
  const nodes = channel === 'stars' ? points.cells : channel === 'whole' ? [...whole?.nodes ?? [], ...points.cells] : volume?.debugTree(channel) ?? [];
  return { nodes, bounds: whole?.bounds, room, used: treeUse(held?.nodes ?? 0, held?.dustUsed ?? 0, points.drawn) };
}

/** Every node there is, parents too, and the box of each galaxy's roots. */
export function wholeTree({ tree, frames }: Tree) {
  const nodes: VtDebugNode[] = [], bounds: CellBounds[] = [];
  frames.forEach((place, system) => {
    const { first, dims, lo, level } = tree.roots[system]!, edge = vtCellSize(level);
    const visit = (n: number) => {
      const child = tree.word(n, VtNodeWord.child);
      const holds = child ? 'cells' : tree.word(n, VtNodeWord.dust) & VT_EMPTY ? 'nothing' : undefined;
      nodes.push({ ...tree.box(n), level: tree.level(n), missing: false, owner: n, place, holds });
      if (child) for (let k = 0; k < 8; k++) visit(child + k);
    };
    for (let i = 0; i < dims[0] * dims[1] * dims[2]; i++) visit(first + i);
    const low = lo.map(x => x * edge) as V3;
    bounds.push({ place, low, high: low.map((x, a) => x + dims[a]! * edge) as V3 });
  });
  return { nodes, bounds };
}

export function debugTree(sc: Tree & Pick<VtScene, 'res'>, channel: 'dust' | 'gas' | 'ionised'): VtDebugNode[] {
  const t = sc.tree, out: VtDebugNode[] = [];
  const missing = sc.res.missing.dust;
  const regions = (1 << VtPrimKind.HII) | (1 << VtPrimKind.SUM);
  const held = (n: number, child: number) => {
    if (channel === 'ionised') return !!((t.primKinds[n]! & regions) || t.word(n, VtNodeWord.sum) || t.word(n, VtNodeWord.sumNext));
    if (channel === 'gas') return !child && !(t.word(n, VtNodeWord.dust) & VT_EMPTY);
    return !!sc.res.slotOf(n);
  };
  sc.frames.forEach((place, system) => {
    const root = t.roots[system]!;
    const visit = (n: number): boolean => {
      const child = t.word(n, VtNodeWord.child) || (channel === 'ionised' ? t.word(n, VtNodeWord.sumChild) : 0);
      let finer = false;
      if (child) for (let k = 0; k < 8; k++) finer = visit(child + k) || finer;
      const here = held(n, child);
      if ((here && !finer) || (channel === 'dust' && missing.has(n))) {
        out.push({ ...t.box(n), level: t.level(n), missing: !here, owner: n, place });
      }
      return here || finer;
    };
    for (let i = 0; i < root.dims[0] * root.dims[1] * root.dims[2]; i++) visit(root.first + i);
  });
  return out;
}

/**
 * What the march reads along one ray (diagnostics cursor): at the first
 * non-empty node it meets, the pixel-footprint level there (floor of
 * vt_level; the march's step footprint is max(that, cfg.x * step), not
 * modelled here) and the content level (the finest node holding a brick on
 * the descent to that level). `pix` is the footprint per unit distance.
 */
export function probe(sc: VtScene, o: V3, d: V3, pix: number) {
  let closest: ReturnType<typeof probeSystem> = null;
  for (const [system, place] of sc.places.entries()) {
    const r = place.rotation;
    const rotate = (v: V3) => [0,1,2].map(a => r[3*a]! * v[0] + r[3*a+1]! * v[1] + r[3*a+2]! * v[2]) as V3;
    const eye = rotate(o.map((x, a) => (x - place.centre[a]!) / place.scale) as V3);
    const hit = probeSystem(sc, system, eye, rotate(d), pix);
    if (!hit) continue;
    hit.distance *= place.scale;
    if (!closest || hit.distance < closest.distance) closest = hit;
  }
  return closest;
}

function probeSystem(sc: VtScene, system: number, o: V3, d: V3, pix: number): { distance: number; contentLevel: number; footprintLevel: number; rootLevel: number } | null {
  const t = sc.tree, root = t.roots[system]!;
  const len = Math.hypot(d[0], d[1], d[2]) || 1;
  const u = [d[0] / len, d[1] / len, d[2] / len];
  const r0 = t.box(root.first);
  const lo = r0.lo, hi = [0, 1, 2].map(k => lo[k]! + root.dims[k]! * r0.edge);
  let t0 = 0, t1 = Infinity;
  for (let k = 0; k < 3; k++) {
    const inv = 1 / (Math.abs(u[k]!) > 1e-12 ? u[k]! : 1e-12);
    const a = (lo[k]! - o[k]!) * inv, b = (hi[k]! - o[k]!) * inv;
    t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b));
  }
  if (!(t0 < t1)) return null;
  const rootLevel = t.level(root.first);
  const inBox = (p: number[], b: { lo: V3; edge: number }) => [0, 1, 2].every(k => p[k]! >= b.lo[k]! && p[k]! < b.lo[k]! + b.edge);
  for (let s = t0 + 1e-6 * (t1 - t0), k = 0; k < 8192 && s < t1; k++) {
    const p = [o[0] + u[0]! * s, o[1] + u[1]! * s, o[2] + u[2]! * s];
    const foot = Math.floor(vtLevel(pix * s, rootLevel, sc.maxLevel));
    let n = -1;
    for (let i = 0; i < root.dims[0] * root.dims[1] * root.dims[2]; i++) if (inBox(p, t.box(root.first + i))) { n = root.first + i; break; }
    if (n < 0) break;
    let content = sc.res.slotOf(n) ? n : -1;
    while (t.level(n) < foot) {
      const c = t.word(n, VtNodeWord.child);
      if (!c) break;
      const b = t.box(n), h = b.edge / 2;
      n = c + (p[0]! >= b.lo[0] + h ? 1 : 0) + (p[1]! >= b.lo[1] + h ? 2 : 0) + (p[2]! >= b.lo[2] + h ? 4 : 0);
      if (sc.res.slotOf(n)) content = n;
    }
    if ((t.word(n, VtNodeWord.dust) & VT_EMPTY) === 0 && content >= 0) {
      return { distance: s, contentLevel: t.level(content) - rootLevel, footprintLevel: foot - rootLevel, rootLevel };
    }
    s += t.box(n).edge * 0.25;
  }
  return null;
}

/** The GPU counters (bindings.ts VtStatsWord). */
export async function readStats(device: GPUDevice, stats: GPUBuffer): Promise<Record<keyof typeof VtStatsWord, number>> {
  const rb = device.createBuffer({ label: 'vt stats, read', size: VT_STATS_BYTES, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  const e = device.createCommandEncoder();
  e.copyBufferToBuffer(stats, 0, rb, 0, VT_STATS_BYTES);
  device.queue.submit([e.finish()]);
  await rb.mapAsync(GPUMapMode.READ);
  const s = new Uint32Array(rb.getMappedRange().slice(0));
  rb.destroy();
  return Object.fromEntries(Object.entries(VtStatsWord).map(([k, i]) => [k, s[i]!])) as Record<keyof typeof VtStatsWord, number>;
}
