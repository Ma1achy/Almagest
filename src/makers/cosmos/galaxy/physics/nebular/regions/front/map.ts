import * as det from '../../../../../../../core/math/det';
import { type FrontMap } from './index';

export const HiiChannel = { lnR: 0, spread2: 1, K: 2, absorbed: 3, w: 4, lnSwept: 5, wall: 6, closed: 7 } as const;
export const HII_CHANNELS = 8;
export interface HiiLevel { n: number; data: Float32Array }
export interface HiiMap { levels: HiiLevel[]; meanR: number; maxR: number; qH: number }

export function packFrontMap(m: FrontMap): HiiMap {
  const levels: HiiLevel[] = [];
  let n = m.n, solid = Float64Array.from(m.solid);
  let data = new Float32Array(n * n * HII_CHANNELS), maxR = 0;
  for (let t = 0; t < n * n; t++) {
    const l = det.log(m.R[t]! / m.meanR);
    maxR = Math.max(maxR, m.R[t]!);
    data.set([l, 0, m.K[t]!, m.absorbed[t]!, m.w[t]!, det.log(m.swept[t]! + 1e15), m.wall[t]! / m.R[t]!, m.closed[t]!], t * HII_CHANNELS);
  }
  for (;;) {
    levels.push({ n, data });
    if (n <= 2) return { levels, meanR: m.meanR, maxR, qH: m.qH };
    const h = n >> 1, next = new Float32Array(h * h * HII_CHANNELS), ns = new Float64Array(h * h);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) ns[(i >> 1) + h * (j >> 1)]! += solid[i + n * j]!;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const s = i + n * j, o = (i >> 1) + h * (j >> 1), w = solid[s]! / ns[o]!;
      const l = data[s * HII_CHANNELS]!;
      for (let c = 0; c < HII_CHANNELS; c++) next[o * HII_CHANNELS + c]! += w * (data[s * HII_CHANNELS + c]! + (c === 1 ? l * l : 0));
    }
    for (let o = 0; o < h * h; o++) next[o * HII_CHANNELS + 1] = Math.max(0, next[o * HII_CHANNELS + 1]! - det.whole(next[o * HII_CHANNELS]!, 2));
    n = h; data = next; solid = ns;
  }
}

export const hiiTexel = (m: HiiMap) => Math.sqrt(4 * Math.PI) / m.levels[0]!.n;
