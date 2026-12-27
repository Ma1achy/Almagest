/**
 * Residency (BRICKS.md section 6): which nodes exist and which own a brick
 * is a pure function of the predicted views and the content, never of what
 * happens to be resident. A node refines while its voxel exceeds the
 * footprint any predicted eye can read it at, down to its content level
 * (where the field stops varying: the gas maps' texel, or a coarse level
 * away from the sheets). Every content node a view can read is filled before
 * the frame that reads it (VtFill), so a miss is a bug (contentMiss gate 0).
 */
import { vtCellSize, vtVoxel } from '../../../universe/web/lattice';
import {
  VT_EMPTY, VT_FLAT, VT_NO_SLOT, VtNodeWord, packSlotWord,
} from '../layout';
import type { VtPool, VtSlot } from './pool';
import type { VtTree } from './index';
import { walkOctree, type BrickBranch, type TreeEye } from '../../../universe/web/octree';

export type V3 = [number, number, number];
/**
 * A predicted eye in a system's local frame; pix = footprint per unit
 * distance (local). Display eyes are omnidirectional (turning never needs
 * new content); a readback eye (VtResidency.complete, 6.3) carries its view
 * cone, outside which it needs nothing finer than the coarse levels.
 */
export type VtEye = TreeEye;
export interface VtFillJob { node: number; slot: number; kind: number; system: number }

/** Content description of one system (closed-form bounds; fill-tables computes it from the gas tables). */
export interface VtContent {
  /** Deepest level the content needs over a box (the field's own resolution there). */
  level(lo: V3, edge: number): number;
  /** Whether a box can hold dust at all (else the node is empty). */
  holds(lo: V3, edge: number): boolean;
  /** Full bricks where more than one sheet can cross (several components); else flat. */
  full(lo: V3, edge: number): boolean;
}

export interface VtSelectStats { nodes: number; bricks: number; flat: number; full: number; empty: number; overflow: number; maxLevel: number }

interface BrickRequest { system: number; nodes: number[]; stats: VtSelectStats }

export interface VtSelectOptions {
  /** Frame index for least-recently-used eviction (6.1: only nodes no predicted view needs). */
  frame?: number;
}

const Known = { seen: 1, holds: 2, full: 4 } as const;

export class VtResidency {
  private slots = new Map<number, VtSlot>();
  /** Last frame each slot-owning node was wanted by a predicted view. */
  private touched = new Int32Array(0);
  private known = new Uint8Array(0);
  private finest = new Int8Array(0);
  /** Nodes wanted but left without a brick (pool exhausted after eviction): the CPU side of contentMiss. */
  missed = 0;
  evicted = 0;
  /** Nodes the last select wanted but could not give a dust brick (diagnostics). */
  missing = { dust: new Set<number>() };
  stats: VtSelectStats = { nodes: 0, bricks: 0, flat: 0, full: 0, empty: 0, overflow: 0, maxLevel: 0 };
  constructor(readonly tree: VtTree, readonly pool: Pick<VtPool, 'alloc' | 'free' | 'dustUsed'>, readonly maxLevel: number) {}

  /** Forget a system's nodes and give back their bricks, before the tree takes it out. */
  drop(system: number): void {
    for (const n of this.tree.nodesOf(system)) {
      const s = this.slots.get(n);
      if (s) { this.pool.free(s); this.slots.delete(n); }
      this.missing.dust.delete(n);
      if (n < this.known.length) { this.known[n] = 0; this.touched[n] = -1; }
    }
  }

  private reserve(n: number) {
    if (n <= this.known.length) return;
    const size = Math.max(4096, 2 * n);
    const grow = <T extends Int32Array | Uint8Array | Int8Array>(a: T, b: T) => { b.set(a); return b; };
    this.touched = grow(this.touched, new Int32Array(size).fill(-1));
    this.known = grow(this.known, new Uint8Array(size));
    this.finest = grow(this.finest, new Int8Array(size));
  }
  private learn(n: number, content: VtContent) {
    const { lo, edge } = this.tree.box(n);
    this.known[n] = Known.seen;
    if (!content.holds(lo, edge)) return;
    this.known[n] = Known.seen | Known.holds | (content.full(lo, edge) ? Known.full : 0);
    this.finest[n] = Math.max(-128, Math.min(127, content.level(lo, edge)));
  }

  /** Free the least recently wanted slot not wanted in `frame`; false if none. */
  private evict(frame: number): boolean {
    const map = this.slots;
    let best = -1, bestAt = Infinity;
    for (const n of map.keys()) {
      const at = this.touched[n]!;
      if (at < frame && at < bestAt) { best = n; bestAt = at; }
    }
    if (best < 0) return false;
    this.pool.free(map.get(best)!);
    map.delete(best);
    this.tree.setWord(best, VtNodeWord.dust, packSlotWord(VT_NO_SLOT));
    this.evicted++;
    return true;
  }
  private allocate(flat: boolean, frame: number): VtSlot | null {
    for (;;) {
      const s = this.pool.alloc('dust', flat);
      if (s) return s;
      if (!this.evict(frame)) return null;
    }
  }

  branch(system: number, content: VtContent, eyes: VtEye[]): BrickRequest & BrickBranch {
    const nodes: number[] = [];
    const stats: VtSelectStats = { nodes: 0, bricks: 0, flat: 0, full: 0, empty: 0, overflow: 0, maxLevel: 0 };
    return { system, nodes, stats,
      root: this.tree.roots[system]!, eyes,
      finest: (n, level) => {
        stats.nodes++;
        stats.maxLevel = Math.max(stats.maxLevel, level);
        this.reserve(n + 1);
        if (!this.known[n]) this.learn(n, content);
        if (!(this.known[n]! & Known.holds)) {
          this.tree.setWord(n, VtNodeWord.dust, packSlotWord(VT_NO_SLOT, { empty: true }));
          stats.empty++;
          return level;
        }
        nodes.push(n);
        return Math.min(this.maxLevel, this.finest[n]!);
      },
      split: n => this.tree.split(n),
    };
  }

  select(system: number, content: VtContent, eyes: VtEye[], opt: VtSelectOptions = {}): VtFillJob[] {
    const batch = this.branch(system, content, eyes);
    walkOctree(undefined, [batch]);
    return this.fill([batch], opt.frame ?? 0);
  }

  fill(requests: readonly BrickRequest[], frame: number): VtFillJob[] {
    const jobs: VtFillJob[] = [];
    if (requests[0]?.system === 0) this.missing.dust.clear();
    const st = this.stats = { nodes: 0, bricks: 0, flat: 0, full: 0, empty: 0, overflow: 0, maxLevel: 0 };
    for (const batch of requests) {
      st.nodes += batch.stats.nodes;
      st.empty += batch.stats.empty;
      st.maxLevel = Math.max(st.maxLevel, batch.stats.maxLevel);
      this.claim(batch, frame, jobs);
    }
    return jobs;
  }

  private claim({ system, nodes }: BrickRequest, frame: number, jobs: VtFillJob[]) {
    const st = this.stats;
    for (const n of nodes) {
      const known = this.known[n]!;
      this.touched[n] = frame;
      let s = this.slots.get(n);
      if (!s) {
        const flat = !(known & Known.full);
        s = this.allocate(flat, frame) ?? undefined;
        if (!s) { st.overflow++; this.missed++; this.missing.dust.add(n); } else {
          this.slots.set(n, s);
          const word = packSlotWord(s.slot, { sub: s.sub, flat });
          // Not resident until its fill lands (vt_node_apply sets the bit).
          this.tree.setWord(n, VtNodeWord.dust, word);
          jobs.push({ node: n, slot: word, kind: 0, system });
        }
      }
      if (s) { st.bricks++; if (s.flat) st.flat++; else st.full++; }
    }
  }

  slotOf(node: number) { return this.slots.get(node); }
}

/** Closed-form content of an isolated disc from its gas tables (local = canonical frame). */
export function discContent(o: {
  rMin: number; lnSpan: number; nR: number; nPhi: number; rMax: number;
  /** Warm HI rms height and lifted scale height at radius r (local units). */
  heights(r: number): { warm: number; lifted: number };
  /** z extent of the circumgalactic dust (halo ellipsoid), and its in-plane radius. */
  haloZ: number; haloR: number;
  /** Mid-plane z range over radii [r0, r1] (warp, corrugation; VtGasMaps.midplaneRange). */
  midplane(r0: number, r1: number): readonly [number, number];
  /** Solar blend ring: centre and inner radius (0 = none). */
  ring?: { centre: V3; radius: number };
  coarse: number;
  components?: number;
}): VtContent {
  const texel = Math.max(o.lnSpan / o.nR, 2 * Math.PI / o.nPhi);
  const rRange = (lo: V3, e: number) => {
    const dx = Math.max(lo[0] - 0, 0, 0 - lo[0] - e), dy = Math.max(lo[1] - 0, 0, 0 - lo[1] - e);
    const fx = Math.max(Math.abs(lo[0]), Math.abs(lo[0] + e)), fy = Math.max(Math.abs(lo[1]), Math.abs(lo[1] + e));
    return [Math.hypot(dx, dy), Math.hypot(fx, fy)] as const;
  };
  // Height of the box above (below) the mid-plane's range at its radii.
  const zMin = (lo: V3, e: number) => {
    const [r0, r1] = rRange(lo, e), [a, b] = o.midplane(r0, r1);
    return Math.max(lo[2] - b, 0, a - lo[2] - e);
  };
  return {
    holds(lo, e) {
      const [r0] = rRange(lo, e);
      if (r0 > Math.max(o.rMax, o.haloR)) return false;
      return zMin(lo, e) < Math.max(o.haloZ, 0);
    },
    level(lo, e) {
      const [r0, r1] = rRange(lo, e);
      // Away from every sheet only the smooth halo and lifted tails remain.
      const h = o.heights(Math.min(Math.max(r0, o.rMin), o.rMax));
      // sech^2 at 3 rms is under 1e-3 of its peak, the exponential at 2 scale
      // heights 14%: beyond both, refinement below the coarse level cannot
      // change kappa by tol_content.
      if (zMin(lo, e) > Math.max(3 * h.warm, 2 * h.lifted) || r0 > o.rMax) return o.coarse;
      // The maps' texel at the box's inner radius (log-polar: finer inward).
      let need = Math.max(r0, o.rMin) * texel;
      if (o.ring && o.ring.radius > 0) {
        const c = o.ring.centre, d = Math.hypot(Math.max(lo[0] - c[0], 0, c[0] - lo[0] - e), Math.max(lo[1] - c[1], 0, c[1] - lo[1] - e));
        if (d < 2.5 * o.ring.radius) need = Math.min(need, o.ring.radius / 2);
      }
      void r1;
      let l = 1 - 64;
      while (vtVoxel(l) > need && l < 64) l++;
      return l;
    },
    full() { return (o.components ?? 1) > 1; },
  };
}

export { VT_EMPTY, VT_FLAT, vtCellSize };
