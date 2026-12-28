import * as det from '../../core/math/det';
import { broken } from '../../core/result';
import { draw, inSpace } from '../../core/random/chain';
import { seconds, steps, window, words, type Moment } from '../time/clock';
import { share, type Common } from '../common';
import { streamOf } from '../../core/stream/index';

type V3 = readonly [number, number, number];
export interface Law {   name: string; cellPc: number; windowS: number;   many: number }
export interface Origin { seed: number; /** pc from the galaxy's middle, on its scene's axes. */ at: [number, number, number]; born: Moment }
const MOST_CELLS = 2e5, CHANCES = 4;

export function origins(galaxy: number, law: Law, near: V3, reachPc: number, now: Moment, agoS: number, how: Common): Origin[] {
  const common = share(how.imagined); if (!common || !(reachPc > 0) || !(agoS > 0)) return [];
  const { cellPc, windowS, many } = law; if (!(cellPc > 0 && windowS > 0 && many > 0 && many <= 8)) broken('Not a law of origins', RangeError);
  const long = steps(windowS), last = window(now, long).number, first = window(now - steps(agoS), long).number, lo = near.map(x => Math.floor((x - reachPc) / cellPc)), hi = near.map(x => Math.floor((x + reachPc) / cellPc)), n = Math.max(1, Math.ceil(CHANCES * many)), bar = common * many / n;
  if ((hi[0]! - lo[0]! + 1) * (hi[1]! - lo[1]! + 1) * (hi[2]! - lo[2]! + 1) * Number(last - first + 1n) > MOST_CELLS) broken('Too wide or too long a look for origins', RangeError);
  const out: Origin[] = [];
  for (let x = lo[0]!; x <= hi[0]!; x++) for (let y = lo[1]!; y <= hi[1]!; y++) for (let z = lo[2]!; z <= hi[2]!; z++) {
    const cell = inSpace(galaxy, 'place', LATTICE, x, y, z);
    for (let w = first; w <= last; w++) {
      const [a, b] = words(w), here = streamOf(streamOf(cell, WINDOW_LOW, a), WINDOW_HIGH, b);
      for (let i = 0; i < n; i++) {
        if (draw(here, `${law.name}.is`, i) >= bar) continue;
        const at = [x, y, z].map((c, k) => (c + draw(here, `${law.name}.at`, 3 * i + k)) * cellPc) as Origin['at'], born = w * long + steps(draw(here, `${law.name}.born`, i) * windowS);
        if (born > now || seconds(now - born) > agoS || det.hypot(at[0] - near[0], at[1] - near[1], at[2] - near[2]) > reachPc) continue;
        out.push({ seed: streamOf(here, SEED, i), at, born });
      }
    }
  }
  return out.sort((p, q) => p.born < q.born ? -1 : p.born > q.born ? 1 : p.seed - q.seed);
}
const LATTICE = 900, WINDOW_LOW = 0x77696e6c, WINDOW_HIGH = 0x77696e68, SEED = 0x6f726967;
