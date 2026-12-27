/** Looks for good places to stand away from the frame (arrive.ts). A job holds all that the answer depends on; the suns come as their ways at even steps of the day. */
import { heightsOf, world, type Land } from '../../kinds/planet/land/relief';
import { stand, type Stand, type StandJob } from './standing';
import type { V3 } from '../../core/sunlight';
import { STEEP, clearing, growthOf, slopeAt } from '../../makers/flora/sites/grown';
import { faceOf } from '../../core/cube';
import { sunsOf, dry } from '../../kinds/planet/living/record';

/** So much of the ground makes a place part of such a land. */
const LAND_OF = .3;
const unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export function answer(job: StandJob<Land>): Stand[] {
  const w = job.land && !job.relief ? world(job.land, job.radiusM) : null, all = (most: number) => stand({ ...job, suns: sunsOf(job), height: w ? dry(job.land!, heightsOf(w, job.radiusM)) : () => 0 }, most);
  if (!w?.living?.grown) return all(job.most);
  // The drafts know neither water inland nor trees nor how one stands: where things grow, one steps aside from all three, and a view from the middle of a lake, or from a wall, gives way to the next.
  const g = growthOf(w.living), high = heightsOf(w, job.radiusM), out: Stand[] = [], steep: Stand[] = [], strays: Stand[] = [];
  // Who comes down in a land of the world's imagined life stays in it: a finer view beyond its border is another place.
  const share = (d: V3) => { const f = faceOf([...d]), [x, y] = g.causes.onFace(f.face, f.u, f.v); return g.claimed(f.face, x, y); }, theirs = !!g.alien && share(job.near) > LAND_OF;
  for (const s of all(job.most + 3)) { const place = s.high < 10 ? clearing(g, s.place, high) : s.place; if (place) (theirs && share(place) <= LAND_OF ? strays : s.high < 10 && slopeAt(g, place, high) > STEEP ? steep : out).push({ ...s, place }); if (out.length === job.most) break; }
  // None there: the same views from the spot one aimed at.
  if (theirs && !out.length) { const place = clearing(g, unit(job.near), high); if (place && share(place) > LAND_OF) out.push(...strays.slice(0, 1).map(s => ({ ...s, place }))); }
  return [...out, ...steep, ...strays].slice(0, job.most);
}
