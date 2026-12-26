/** Looks for good places to stand away from the frame (arrive.ts). A job holds all that the answer depends on; the suns come as their ways at even steps of the day. */
import { heightsOf, stand, type Ground, type Stand, type Sun } from './arrive';
import type { V3 } from './light';
import { STEEP, clearing, growthOf, slopeAt } from '../../flora/sites/grown';
import { world, type Land } from './land/relief';
import { wet } from './living/record';
import { takeMap, type MapNote } from './living/relief';

export interface StandJob extends Omit<Ground, 'suns' | 'height'> { land: Land | null; /** of each sun, from now over a day, first and last the same place */ ways: V3[][]; lights: number[]; most: number }
/** Between two steps the way is taken straight and made of length one again: 193 steps a day are right to 0.02 degrees. */
export function sunsOf(job: Pick<StandJob, 'ways' | 'lights' | 'dayS'>): (t: number) => Sun[] {
  return t => job.ways.map((w, k) => { const x = Math.min(Math.max(t / job.dayS, 0), 1) * (w.length - 1) || 0, i = Math.min(Math.floor(x), Math.max(w.length - 2, 0)), a = w[i]!, b = w[Math.min(i + 1, w.length - 1)]!, v = [0, 1, 2].map(c => a[c]! + (b[c]! - a[c]!) * (x - i)), l = Math.hypot(...v); return { way: v.map(c => c / l) as V3, light: job.lights[k]! }; });
}
/** One stands on the sea, not on its bed. */
const dry = (land: Land, height: Ground['height']): Ground['height'] => land.planet && wet(land.planet) ? (d, cellM) => Math.max(0, height(d, cellM)) : height;
export function answer(job: StandJob): Stand[] {
  const w = job.land && !job.relief ? world(job.land, job.radiusM) : null, all = (most: number) => stand({ ...job, suns: sunsOf(job), height: w ? dry(job.land!, heightsOf(w, job.radiusM)) : () => 0 }, most);
  if (!w?.living?.grown) return all(job.most);
  // The drafts know neither water inland nor trees nor how one stands: where things grow, one steps aside from all three, and a view from the middle of a lake, or from a wall, gives way to the next.
  const g = growthOf(w.living), high = heightsOf(w, job.radiusM), out: Stand[] = [], steep: Stand[] = [];
  for (const s of all(job.most + 3)) { const place = s.high < 10 ? clearing(g, s.place, high) : s.place; if (place) (s.high < 10 && slopeAt(g, place, high) > STEEP ? steep : out).push({ ...s, place }); if (out.length === job.most) break; }
  return [...out, ...steep].slice(0, job.most);
}
if (typeof self !== 'undefined' && 'postMessage' in self && typeof document === 'undefined') self.onmessage = ({ data }: MessageEvent<StandJob | MapNote>) => { if ('map' in data) takeMap(data); else self.postMessage(answer(data)); };
