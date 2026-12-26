/** Looking into a scene of the brick tree from outside: the octree's overlay, the cursor, the counters. */
import { VT_STATS_BYTES, VtStatsWord } from './bindings';
import { VT_EMPTY, VtNodeWord } from './layout';
import { vtLevel } from '../../universe/lattice';
import type { V3 } from './residency';
import type { VtDebugNode, VtScene } from './scene';

/**
 * The tree for the diagnostics overlay: every node holding content in
 * `channel`, with its level and whether it holds a brick (`held`: filled
 * for the display or a predicted eye, or kept by LRU) or was wanted
 * without a slot (`missing`). Dust and ionised gas share the dust brick
 * in S1; gas is read from the maps, so its nodes are the non-empty
 * leaves.
 */
export function debugTree(sc: VtScene, channel: 'dust' | 'gas' | 'ionised'): VtDebugNode[] {
  const t = sc.tree, out: VtDebugNode[] = [];
  const missing = sc.res.missing.dust;
  const held = (n: number) => {
    const empty = (t.word(n, VtNodeWord.dust) & VT_EMPTY) !== 0;
    return channel === 'gas' ? !empty && t.word(n, VtNodeWord.child) === 0 : !!sc.res.slotOf(n);
  };
  for (let i = 0; i < sc.frames.length; i++) for (const n of t.nodesOf(i)) {
    const h = held(n);
    if (!h && !missing.has(n)) continue;
    // The finest held node per region: the one the march reads there.
    const c = t.word(n, VtNodeWord.child);
    if (h && c) { let finer = false; for (let k = 0; k < 8 && !finer; k++) finer = held(c + k); if (finer) continue; }
    const { lo, edge } = t.box(n);
    out.push({ place: sc.frames[i], lo, edge, level: t.level(n), missing: !h });
  }
  return out;
}

/**
 * What the march reads along one ray (diagnostics cursor): at the first
 * non-empty node it meets, the pixel-footprint level there (floor of
 * vt_level; the march's step footprint is max(that, cfg.x * step), not
 * modelled here) and the content level (the finest node holding a brick on
 * the descent to that level). `pix` is the footprint per unit distance.
 */
export function probe(sc: VtScene, o: V3, d: V3, pix: number): { distance: number; contentLevel: number; footprintLevel: number; rootLevel: number } | null {
  const t = sc.tree, root = t.roots[0]!;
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
