/**
 * Where and when something that spreads from star to star began: points of a galaxy and moments of its clock, the same whichever star asks and at whatever hour. Space is cut into cells and time into windows, and each
 * cell in each window has its own chances from the galaxy's seed, so nothing need be followed from the beginning. None where imagined life is set to 0; a higher setting adds beginnings and moves none.
 *
 * How a thing spreads, how fast, over which stars, is its maker's to say: from an origin, a star's distance and the time since. Two stars that ask alike agree, for they see the same origins.
 */
import { draw, inSpace } from '../../core/chain';
import { seconds, steps, window, words, type Moment } from '../time/clock';
import { share, type Common } from '../common';
import { streamOf } from '../../core/stream/index';

type V3 = readonly [number, number, number];
/** One law for each thing that spreads, held in one place by its maker: a change of any number draws all its origins anew. */
export interface Law { /** Of its own, as streams are named: 'star-life.origins'. */ name: string; /** Side of a cell, pc, and length of a window, s: about how far apart origins stand and how long after each other they come. */ cellPc: number; windowS: number; /** Origins a cell and window at the setting 1, on the average; at most 8. */ many: number }
export interface Origin { seed: number; /** pc from the galaxy's middle, on its scene's axes. */ at: [number, number, number]; born: Moment }
const MOST_CELLS = 2e5, CHANCES = 4;

/** Those within `reachPc` of a place that began in the last `agoS` seconds before `now`, the oldest first. `galaxy`: its seed (universe/address/index.ts). */
export function origins(galaxy: number, law: Law, near: V3, reachPc: number, now: Moment, agoS: number, how: Common): Origin[] {
  const common = share(how.imagined); if (!common || !(reachPc > 0) || !(agoS > 0)) return [];
  const { cellPc, windowS, many } = law; if (!(cellPc > 0 && windowS > 0 && many > 0 && many <= 8)) throw new RangeError('Not a law of origins');
  const long = steps(windowS), last = window(now, long).number, first = window(now - steps(agoS), long).number, lo = near.map(x => Math.floor((x - reachPc) / cellPc)), hi = near.map(x => Math.floor((x + reachPc) / cellPc)), n = Math.max(1, Math.ceil(CHANCES * many)), bar = common * many / n;
  if ((hi[0]! - lo[0]! + 1) * (hi[1]! - lo[1]! + 1) * (hi[2]! - lo[2]! + 1) * Number(last - first + 1n) > MOST_CELLS) throw new RangeError('Too wide or too long a look for origins');
  const out: Origin[] = [];
  for (let x = lo[0]!; x <= hi[0]!; x++) for (let y = lo[1]!; y <= hi[1]!; y++) for (let z = lo[2]!; z <= hi[2]!; z++) {
    const cell = inSpace(galaxy, 'place', LATTICE, x, y, z);
    for (let w = first; w <= last; w++) {
      const [a, b] = words(w), here = streamOf(streamOf(cell, WINDOW_LOW, a), WINDOW_HIGH, b);
      for (let i = 0; i < n; i++) {
        if (draw(here, `${law.name}.is`, i) >= bar) continue;
        const at = [x, y, z].map((c, k) => (c + draw(here, `${law.name}.at`, 3 * i + k)) * cellPc) as Origin['at'], born = w * long + steps(draw(here, `${law.name}.born`, i) * windowS);
        if (born > now || seconds(now - born) > agoS || Math.hypot(at[0] - near[0], at[1] - near[1], at[2] - near[2]) > reachPc) continue;
        out.push({ seed: streamOf(here, SEED, i), at, born });
      }
    }
  }
  return out.sort((p, q) => p.born < q.born ? -1 : p.born > q.born ? 1 : p.seed - q.seed);
}
/** Apart from the levels of the star field's cells. */
const LATTICE = 900, WINDOW_LOW = 0x77696e6c, WINDOW_HIGH = 0x77696e68, SEED = 0x6f726967;
