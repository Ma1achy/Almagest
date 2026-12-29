/**
 * The picture's rays through a space-time that only the core can trace: worked out in workers, some 30 microseconds a ray, coarse places of the net first, then every pixel. A new eye starts anew; what there is stays till the first
 * coarse net of the new one has come. At rest it ends whole, after 10 to 50 s for 1600 x 900.
 */
import { spawn } from '../../core/spawn';
import { kerr, SPACES, STUDIES, type SpaceView } from './metric';
import type { V3 } from './path';
import type { Bent } from './scene';
import { SPEEDS, speedOf } from './films';
import type { BubbleAsk, BubbleTold, SpaceAsk, SpaceTold } from './space-worker';

export interface SpaceNet { key: string; width: number; height: number; step: number; rays: Float32Array<ArrayBuffer> }
interface Picture { right: V3; up: V3; fwd: V3; width: number; height: number; pixel: number }
const STEPS = [16, 4, 1], ROWS = 24;
/** Of the space, as the core is asked. */
export const spaceViewOf = (b: Extract<Bent, { kind: 'space' }>): SpaceView => {
  const e = b.beside; if (e) return { space: kerr(e.spin, e.stand === 'fall' ? -1 : 1), r: b.r, above: b.above, stand: e.stand, rate: 1 / (b.r ** 1.5 + e.spin) };
  const t = STUDIES.find(x => x.id === b.id); if (t) return { space: t.space, r: b.r, above: b.above, ...t.view };
  const s = SPACES.find(x => x.id === b.id) ?? SPACES[0]!; return { space: b.fall && s.space.kind === 0 ? { ...s.space, p: s.space.p.map((v, i) => i === 1 ? -1 : v) } : s.space, disc: b.fall ? undefined : s.disc, r: b.r, above: b.above, stand: b.fall ? 'fall' : 'rest' };
};
/** Directions of rows [from, from + rows) of a net, one ray every `step` pixels, through the middle of its square. */
export function netWays(p: Picture, step: number, from: number, rows: number): Float64Array<ArrayBuffer> {
  const w = Math.ceil(p.width / step), out = new Float64Array(3 * w * rows);
  for (let j = 0; j < rows; j++) for (let i = 0; i < w; i++) { const x = ((i + .5) * step - p.width / 2) * p.pixel, y = (p.height / 2 - (from + j + .5) * step) * p.pixel, d = [0, 1, 2].map(k => p.fwd[k]! + x * p.right[k]! + y * p.up[k]!), l = Math.hypot(...d); for (let k = 0; k < 3; k++) out[3 * (j * w + i) + k] = d[k]! / l; }
  return out;
}
export class SpaceMap {
  private workers: Worker[] = []; private idle: Worker[] = []; private key = ''; private net: SpaceNet | null = null; private next: { net: SpaceNet; row: number; left: number } | null = null;
  private asked: { view: SpaceView; picture: Picture } | null = null; private stage = 0; private readonly jobs = new Map<number, { key: string; row: number }>(); private id = 0;
  constructor(private readonly ready: () => void) {}
  get busy() { return !!this.next; }
  at(b: Extract<Bent, { kind: 'space' }>, p: Picture): SpaceNet | null {
    const key = JSON.stringify([b.id, b.r, b.above, !!b.fall, b.beside, p]);
    if (key !== this.key) { this.key = key; this.asked = { view: spaceViewOf(b), picture: p }; this.stage = 0; this.begin(); }
    return this.net;
  }
  private begin(): void {
    const step = STEPS[this.stage]!, { picture: p } = this.asked!, width = Math.ceil(p.width / step), height = Math.ceil(p.height / step);
    this.next = { row: 0, left: height, net: { key: `${this.key} ${step}`, width, height, step, rays: new Float32Array(8 * width * height) } };
    if (!this.workers.length) { this.workers = Array.from({ length: Math.min(4, Math.max(1, (globalThis.navigator?.hardwareConcurrency ?? 2) - 1)) }, () => { const w = spawn('space-time', () => new Worker(new URL('./space-worker.ts', import.meta.url), { type: 'module' }), () => { this.next = null; }); w.onmessage = (e: MessageEvent<SpaceTold>) => this.told(w, e.data); return w; }); this.idle = [...this.workers]; }
    this.feed();
  }
  private feed(): void {
    while (this.next && this.next.row < this.next.net.height && this.idle.length) {
      const w = this.idle.pop()!, { net, row } = this.next, rows = Math.min(ROWS, net.height - row), id = this.id++; this.next.row += rows; this.jobs.set(id, { key: net.key, row });
      const ways = netWays(this.asked!.picture, net.step, row, rows), ask: SpaceAsk = { id, view: this.asked!.view, ways }; w.postMessage(ask, [ways.buffer]);
    }
  }
  private told(w: Worker, { id, rays }: SpaceTold): void {
    this.idle.push(w); const job = this.jobs.get(id)!, n = this.next; this.jobs.delete(id);
    if (n && job.key === n.net.key) {
      if (rays) n.net.rays.set(rays, 8 * job.row * n.net.width); n.left -= Math.min(ROWS, n.net.height - job.row);
      if (n.left <= 0) { this.net = n.net; this.next = null; if (++this.stage < STEPS.length) this.begin(); this.ready(); return; }
    }
    this.feed();
  }
  destroy(): void { for (const w of this.workers) w.terminate(); this.workers = []; this.next = null; }
}
/** A warp bubble's tables at all its speeds: some 5 s of work, begun when a trip is first seen; two workers, gone when it is done. */
export class BubbleMap {
  private workers: Worker[] = []; private rows: Float32Array[] = []; private next = 0; private left = SPEEDS; private lost = false;
  constructor(private readonly ready: () => void) {}
  get busy() { return this.workers.length > 0; }
  /** All rows, or null while they are made. */
  all(): readonly Float32Array[] | null {
    if (!this.left) return this.rows;
    if (!this.workers.length && !this.lost) for (let i = 0; i < 2; i++) { const w = spawn('warp bubble', () => new Worker(new URL('./space-worker.ts', import.meta.url), { type: 'module' }), () => { this.lost = true; this.destroy(); }); w.onmessage = (e: MessageEvent<BubbleTold>) => { this.rows[e.data.bubble] = e.data.row; if (!--this.left) { this.destroy(); this.ready(); } else this.feed(w); }; this.workers.push(w); this.feed(w); }
    return null;
  }
  private feed(w: Worker): void { if (this.next < SPEEDS) { const ask: BubbleAsk = { bubble: this.next, speed: speedOf(this.next) }; this.next++; w.postMessage(ask); } }
  destroy(): void { for (const w of this.workers) w.terminate(); this.workers = []; }
}
