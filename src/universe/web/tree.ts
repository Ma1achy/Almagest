import { atOnce } from '../../core/workers/steps';
import { tileName } from '../rows';
import { profileMs } from '../../core/tape/profile';
import { TILE, type Vec3 } from '../interface';
import { aboveSteps, COARSEST, pack, parentBox, region, sample, secondOrder, spacing, TIDE, tileBox, type Packed } from '../address/field';
import { findPeaks, judge, nearOf, patches, pullOn, type Chain, type Patch, type Peaks } from './peaks';

export const FINEST = 9;

export interface Knot {
  level: number; cell: Vec3; chain: Chain; peaks: Peaks; patches: Patch[];
  /** Pull of each patch, first and second order, Mpc at growth 1. */ pull: Float64Array; pull2: Float64Array;
    total: Packed;
    ground?: Packed;
    tide: Packed;
    calm: Packed;
  bytes: number;
}
const sizeOf = (p: Packed) => p.data.reduce((s, d) => s + d.byteLength, 0);

export class Web {
  readonly held = new Map<string, Knot>();
  bytes = 0; made = 0; seconds = 0; readonly byLevel = new Array(FINEST + 1).fill(0) as number[];
  constructor(readonly seed: number, public room = 30e6, private readonly onMade?: () => void) {}

  knot(level: number, cell: Vec3): Knot {
    const k = tileName({ level, cell }), old = this.held.get(k);
    if (old) {
      for (let l = level, c = cell; l >= COARSEST; l--, c = c.map(v => Math.floor(v / 2)) as Vec3) { const q = tileName({ level: l, cell: c }), v = this.held.get(q); if (v) { this.held.delete(q); this.held.set(q, v); } }
      return old;
    }
    return atOnce(this.openSteps(level, cell));
  }
  // source: the arrival at bone-shore in the twin (1 January 2027), the first tile of a hand makes all fields above it, 1.1 to 1.6 s in one piece; each of them is copied out of the kernels' memory before the rest
  *openSteps(level: number, cell: Vec3): Generator<void, Knot> {
    const k = tileName({ level, cell }), old = this.held.get(k);
    if (old) return old;
    const parent = level > COARSEST ? yield* this.openSteps(level - 1, cell.map(c => Math.floor(c / 2)) as Vec3) : undefined;
    const box = tileBox(level, cell), p = parentBox(box.lo, box.n), over = parent?.total ?? (yield* aboveSteps(this.seed, level - 1, p.lo, p.n));
    const t0 = profileMs(), made = this.make(level, cell, box, parent, over);
    this.seconds += (profileMs() - t0) / 1000; this.made++; this.byLevel[level]!++;
    this.held.set(k, made); this.bytes += made.bytes; this.onMade?.();
    for (const [q, v] of this.held) { if (this.bytes <= this.room || v === made || v === parent) break; this.held.delete(q); this.bytes -= v.bytes; }
    yield;
    return made;
  }
  // source: OURS, a fine field serves the tiles of its own cell alone, those above it all that come later
  letOneGo(room: number): boolean {
    const held = [...this.held], [key, oldest] = held.find(([, { level }]) => level === FINEST) ?? (this.bytes > room ? held[0] : undefined) ?? [];
    if (key === undefined || !oldest) return false;
    this.held.delete(key);
    this.bytes -= oldest.bytes;
    return true;
  }
  forget() { this.held.clear(); this.bytes = 0; }

  private make(level: number, cell: Vec3, box: ReturnType<typeof tileBox>, parent: Knot | undefined, over: Packed | undefined): Knot {
    const r = region(this.seed, level, box.lo, box.n, over, true);
    const peaks = findPeaks(r, level, cell, this.seed), chain = [...parent?.chain ?? [], nearOf(peaks)];
    judge(chain);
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
