/** Lays the pieces round the eye, away from the page: some seconds, for one place in one ring at one moment. */
import { spawn } from '../core/spawn';
import { crowd, shares, spot, swarm, type Spot } from './core';
import { ICE, type About, type IceKind, type Wanted } from './kinds';

export interface IceJob { kind: IceKind; depth: number; about: About; r: number; way: 1 | -1; want: Wanted; t: number }
/** `words`: pieces, tree, shapes, shares too small to draw, map of the ropes, one behind the other; `at`: where each begins; `side`, `wide`: places along the map and metres. */
export interface IceMade { spot: Spot; words: Uint32Array<ArrayBuffer>; at: { pieces: number; tree: number; shapes: number; small: number; ropes: number }; nodes: number; side: number; wide: number }
/** Places along a side of the map of ropes; a rope takes five of them. */
const SIDE = 384;
export function layIce(j: IceJob): IceMade {
  const s = spot(j.kind, j.depth, j.about, j.r, j.way), m = swarm(s.words, j.want, j.t), small = shares(s.words, j.want), lam = ICE[j.kind].lam, side = ICE[j.kind].wake > 0 ? SIDE : 0, wide = side * lam / 5;
  let ropes = new Float32Array(0);
  if (side) {
    const x = new Float64Array(side * side), y = new Float64Array(side * side);
    for (let b = 0, i = 0; b < side; b++) for (let a = 0; a < side; a++, i++) { x[i] = j.want.eye[0] + ((a + .5) / side - .5) * wide; y[i] = j.want.eye[1] + ((b + .5) / side - .5) * wide; }
    ropes = crowd(s.words, x, y, j.t) as Float32Array<ArrayBuffer>;
  }
  const parts = [m.pieces, m.nodes, m.shapes, new Uint32Array(small.buffer), new Uint32Array(ropes.buffer)], words = new Uint32Array(parts.reduce((a, p) => a + p.length, 0)), at: number[] = [];
  let o = 0; for (const p of parts) { at.push(o); words.set(p, o); o += p.length; }
  return { spot: s, words, at: { pieces: at[0]!, tree: at[1]!, shapes: at[2]!, small: at[3]!, ropes: at[4]! }, nodes: m.nodes.length / 8, side, wide };
}
let worker: Worker | null = null, last = 0; const waits = new Map<number, { done: (d: IceMade) => void; lost: (e: Error) => void }>();
export function iceLaid(j: IceJob): Promise<IceMade> {
  if (typeof Worker === 'undefined') return Promise.resolve().then(() => layIce(j));
  if (!worker) {
    worker = spawn('ring ice', () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }), why => { const all = [...waits.values()]; waits.clear(); worker?.terminate(); worker = null; for (const w of all) w.lost(Error(why)); });
    worker.onmessage = ({ data }: MessageEvent<{ id: number; made?: IceMade; fault?: string }>) => { const w = waits.get(data.id); waits.delete(data.id); if (data.fault) w?.lost(Error(data.fault)); else w?.done(data.made!); };
  }
  return new Promise((done, lost) => { const id = ++last; waits.set(id, { done, lost }); worker!.postMessage({ id, job: j }); });
}
