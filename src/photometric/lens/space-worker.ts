/** Rays through a space-time of metric/index.ts, off the page: a part of the picture's net at a time (space-map.ts). */
import { bubbleRow } from './films';
import { HITS, ON_BALL, ROW, spaceRays, type SpaceView } from './metric';

export interface SpaceAsk { id: number; view: SpaceView; ways: Float64Array<ArrayBuffer> }
/** Or a warp bubble's table at one speed (films.ts). */
export interface BubbleAsk { bubble: number; speed: number }
export interface BubbleTold { bubble: number; row: Float32Array<ArrayBuffer> }
export interface SpaceTold { id: number; rays: Float32Array<ArrayBuffer> | null }
/** Hottest a disc could be, K, at the flux 1 of the core's table: the same for all, so that colours can be compared (draw.py, Disc). */
const DISC_K = 38000;
/** Two rows of four a ray: way and frequency ratio; how it ended, the heat seen of what it met first (0: nothing), its share, none. */
export function spacePixels(view: SpaceView, ways: ArrayLike<number>): Float32Array<ArrayBuffer> | null {
  const got = spaceRays(view, ways); if (!got) return null;
  const { rays, disc } = got, n = rays.length / ROW, out = new Float32Array(8 * n), rows = disc.length / 2, inner = disc[0]!, outer = disc[2 * rows - 2]!;
  for (let i = 0; i < n; i++) {
    const r = i * ROW, o = 8 * i; out.set([rays[r + 1]!, rays[r + 2]!, rays[r + 3]!, rays[r + 4]!, rays[r]!], o);
    for (let j = 0; j < HITS; j++) {
      const at = rays[r + 5 + 3 * j]!, phi = rays[r + 6 + 3 * j]!, g = rays[r + 7 + 3 * j]!; if (!(at > inner && at < outer)) continue;
      let a = 0, b = rows - 1; while (b - a > 1) { const m = a + b >> 1; if (disc[2 * m]! > at) b = m; else a = m; }
      const f = (at - disc[2 * a]!) / (disc[2 * b]! - disc[2 * a]!), T = DISC_K * (disc[2 * a + 1]! ** .25 * (1 - f) + disc[2 * b + 1]! ** .25 * f);
      // A faint spiral carried by the orbit, only to make the mapping readable.
      out[o + 5] = g * T * (1 + .035 * Math.sin(18 * Math.log(Math.max(at, .1)) + 2 * phi) + .02 * Math.sin(23 * Math.log(Math.max(at, .1)) + 1)); out[o + 6] = Math.min(Math.max((outer - at) / 1.5, 0), 1); break;
    }
    if (!out[o + 5] && rays[r] === ON_BALL) {
      const la = Math.asin(rays[r + 3]!) * 180 / Math.PI, lo = Math.atan2(rays[r + 2]!, rays[r + 1]!) * 180 / Math.PI, line = (x: number) => Math.abs(((x + 7.5) % 15 + 15) % 15 - 7.5) < .8; out[o + 5] = 9000 * rays[r + 4]!; out[o + 6] = line(la) || line(lo) ? .25 : 1;
    }
  }
  return out;
}
const here = globalThis as unknown as { document?: unknown; postMessage?: (m: SpaceTold | BubbleTold, t: Transferable[]) => void; onmessage?: (e: MessageEvent<SpaceAsk | BubbleAsk>) => void };
if (!here.document && typeof here.postMessage === 'function') here.onmessage = e => { if ('bubble' in e.data) { const row = bubbleRow(e.data.speed); here.postMessage!({ bubble: e.data.bubble, row }, [row.buffer]); return; } const rays = spacePixels(e.data.view, e.data.ways); here.postMessage!({ id: e.data.id, rays }, rays ? [rays.buffer] : []); };
