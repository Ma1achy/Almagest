import { vtCellSize, vtVoxel } from '../../../../universe/web/lattice';
import {
  VT_EMPTY, VT_FLAT, VT_NO_SLOT, VtNodeWord, packSlotWord,
} from '../layout';
import type { VtPool } from './pool.gpu';
import type { VtSlot } from './slots';
import type { VtTree } from './index';
import { walkOctree, type BrickBranch, type TreeEye } from '../../../../universe/web/octree';

export type Vector3 = [number, number, number];
export type VtEye = TreeEye;
export interface VtFillJob { node: number; slot: number; kind: number; system: number }

export interface VtContent {
  level(lo: Vector3, edge: number): number;
  holds(lo: Vector3, edge: number): boolean;
  full(lo: Vector3, edge: number): boolean;
}

export interface VtSelectStats { nodes: number; bricks: number; flat: number; full: number; empty: number; overflow: number; maxLevel: number }

interface BrickRequest { system: number; nodes: number[]; stats: VtSelectStats }

export interface VtSelectOptions {
  frame?: number;
}

const Known = { seen: 1, holds: 2, full: 4 } as const;

export class VtResidency {
  private slots = new Map<number, VtSlot>();
  private touched = new Int32Array(0);
  private known = new Uint8Array(0);
  private finest = new Int8Array(0);
  private unused?: number[];
  missed = 0;
  evicted = 0;
  missing = { dust: new Set<number>() };
  stats: VtSelectStats = { nodes: 0, bricks: 0, flat: 0, full: 0, empty: 0, overflow: 0, maxLevel: 0 };
  constructor(readonly tree: VtTree, readonly pool: Pick<VtPool, 'alloc' | 'free' | 'dustUsed'>, readonly maxLevel: number) {}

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

  private evict(frame: number): boolean {
    const { slots, touched } = this;
    this.unused ??= [...slots.keys()].filter(n => touched[n]! < frame).sort((a, b) => touched[b]! - touched[a]! || b - a);
    const oldest = this.unused.pop();
    if (oldest === undefined) return false;
    this.pool.free(slots.get(oldest)!);
    slots.delete(oldest);
    this.tree.setWord(oldest, VtNodeWord.dust, packSlotWord(VT_NO_SLOT));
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
    this.unused = undefined;
    for (const { nodes } of requests) for (const n of nodes) this.touched[n] = frame;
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
      let s = this.slots.get(n);
      if (!s) {
        const flat = !(known & Known.full);
        s = this.allocate(flat, frame) ?? undefined;
        if (!s) { st.overflow++; this.missed++; this.missing.dust.add(n); } else {
          this.slots.set(n, s);
          const word = packSlotWord(s.slot, { sub: s.sub, flat });
          this.tree.setWord(n, VtNodeWord.dust, word);
          jobs.push({ node: n, slot: word, kind: 0, system });
        }
      }
      if (s) { st.bricks++; if (s.flat) st.flat++; else st.full++; }
    }
  }

  slotOf(node: number) { return this.slots.get(node); }
}

export function discContent(o: {
  rMin: number; lnSpan: number; nR: number; nPhi: number; rMax: number;
  heights(r: number): { warm: number; lifted: number };
  haloZ: number; haloR: number;
  midplane(r0: number, r1: number): readonly [number, number];
  ring?: { centre: Vector3; radius: number };
  coarse: number;
  components?: number;
}): VtContent {
  const texel = Math.max(o.lnSpan / o.nR, 2 * Math.PI / o.nPhi);
  const rRange = (lo: Vector3, e: number) => {
    const dx = Math.max(lo[0] - 0, 0, 0 - lo[0] - e), dy = Math.max(lo[1] - 0, 0, 0 - lo[1] - e);
    const fx = Math.max(Math.abs(lo[0]), Math.abs(lo[0] + e)), fy = Math.max(Math.abs(lo[1]), Math.abs(lo[1] + e));
    return [Math.hypot(dx, dy), Math.hypot(fx, fy)] as const;
  };
  const zMin = (lo: Vector3, e: number) => {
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
      const h = o.heights(Math.min(Math.max(r0, o.rMin), o.rMax));
      if (zMin(lo, e) > Math.max(3 * h.warm, 2 * h.lifted) || r0 > o.rMax) return o.coarse;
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
