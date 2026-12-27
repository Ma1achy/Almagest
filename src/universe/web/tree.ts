// The octree of the web: field tiles, their peaks, and what is kept of them.
import { TILE, type Vec3 } from '../interface';
import { above, COARSEST, pack, parentBox, region, sample, secondOrder, spacing, TIDE, tileBox, type Packed } from '../address/field';
import { findPeaks, judge, nearOf, patches, pullOn, type Chain, type Patch, type Peaks } from './peaks';

/** Finest level whose haloes are peaks: from 2.6e12 Suns. Smaller ones follow a law (crowd.ts). */
export const FINEST = 9;

/** All a tile's children and its own haloes need. */
export interface Knot {
  level: number; cell: Vec3; chain: Chain; peaks: Peaks; patches: Patch[];
  /** Pull of each patch, first and second order, Mpc at growth 1. */ pull: Float64Array; pull2: Float64Array;
  /** Density and pull. */ total: Packed;
  /** Density in the smallest ball of this level, only on the finest. */ ground?: Packed;
  /** Second-order pull; from level 8 on the parent's. */ tide: Packed;
  /** Density and pull of the level above, without the finest waves. */ calm: Packed;
  bytes: number;
}
const key = (level: number, c: Vec3) => `${level}/${c[0]}/${c[1]}/${c[2]}`;
const sizeOf = (p: Packed) => p.data.reduce((s, d) => s + d.byteLength, 0);

/** Makes knots and keeps the last few, each with its whole line of parents. */
export class Web {
  readonly held = new Map<string, Knot>();
  bytes = 0; made = 0; seconds = 0; readonly byLevel = new Array(FINEST + 1).fill(0) as number[];
  constructor(readonly seed: number, public room = 30e6) {}

  knot(level: number, cell: Vec3): Knot {
    const k = key(level, cell), old = this.held.get(k);
    if (old) {
      // its whole line is as fresh as it is, or a parent would be made again for the next child
      for (let l = level, c = cell; l >= COARSEST; l--, c = c.map(v => Math.floor(v / 2)) as Vec3) { const q = key(l, c), v = this.held.get(q); if (v) { this.held.delete(q); this.held.set(q, v); } }
      return old;
    }
    const parent = level > COARSEST ? this.knot(level - 1, cell.map(c => Math.floor(c / 2)) as Vec3) : undefined;
    const t0 = performance.now(), made = this.make(level, cell, parent);
    this.seconds += (performance.now() - t0) / 1000; this.made++; this.byLevel[level]!++;
    this.held.set(k, made); this.bytes += made.bytes;
    for (const [q, v] of this.held) { if (this.bytes <= this.room || v === made || v === parent) break; this.held.delete(q); this.bytes -= v.bytes; }
    return made;
  }
  forget() { this.held.clear(); this.bytes = 0; }

  private make(level: number, cell: Vec3, parent: Knot | undefined): Knot {
    const box = tileBox(level, cell), p = parentBox(box.lo, box.n);
    const r = region(this.seed, level, box.lo, box.n, parent?.total ?? above(this.seed, level - 1, p.lo, p.n), true);
    const peaks = findPeaks(r, level, cell, this.seed), chain = [...parent?.chain ?? [], nearOf(peaks)];
    judge(chain);
    // children read 16 cells beyond the edge; the finest is read just past it
    const m = level < FINEST ? 16 : 14, lo = cell.map(c => c * TILE - m) as Vec3, total = pack(r.total, box.lo, box.n, lo, TILE + 2 * m);
    let tide = parent?.tide;
    if (level <= TIDE) { const s = secondOrder(r, level); tide = pack(s.fields, s.lo, s.n, s.lo, s.n); }
    const own = patches(chain), h = spacing(level), scale = h / spacing(Math.min(level, TIDE));
    const pull = new Float64Array(3 * own.length), pull2 = new Float64Array(3 * own.length);
    for (let i = 0; i < peaks.count; i++) if (peaks.real[i]) peaks.pull.set(pullOn(total, peaks, i, cell), 3 * i);
    own.forEach(({ i }, q) => {
      pull.set(peaks.pull.subarray(3 * i, 3 * i + 3), 3 * q);
      const at = [peaks.x[i]!, peaks.y[i]!, peaks.z[i]!].map((v, a) => (v / h + cell[a]! * TILE) * scale) as Vec3;
      for (let a = 0; a < 3; a++) pull2[3 * q + a] = sample(tide!, a, ...at);
    });
    const ground = level === FINEST ? pack([r.smooth[0]!], box.lo, box.n, cell.map(c => c * TILE) as Vec3, TILE) : undefined;
    const bytes = sizeOf(total) + (level <= TIDE ? sizeOf(tide!) : 0) + (ground ? sizeOf(ground) : 0) + peaks.count * 114;
    return { level, cell, chain, peaks, patches: own, pull, pull2, total, ground, tide: tide!, calm: parent?.total ?? total, bytes };
  }
}
