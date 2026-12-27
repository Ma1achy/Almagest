/** Yellow giants that swell and shrink (Cepheids): radius and heat over one beat, from cloud/stars-look-3 (stars-look/scenes.py, `cepheid`): hottest and brightest as it begins to swell, a slow fall, a fast rise. */
import * as det from '../../det';
import { phase, rate, type Moment } from '../../time/clock';
import { draw } from '../../../core/chain';
import { DAY, luminosity, SUN_K, SUN_M, type Body } from '../record';

const AT = [0, .08, .18, .3, .45, .6, .72, .82, .9, .96, 1], HEAT = [6650, 6480, 6180, 5900, 5680, 5540, 5500, 5580, 5950, 6480, 6650], WIDE = [.968, .985, 1.012, 1.036, 1.048, 1.036, 1.008, .975, .953, .955, .968];
const read = (v: readonly number[], x: number) => { let i = 0; while (i < AT.length - 2 && AT[i + 1]! < x) i++; return v[i]! + (v[i + 1]! - v[i]!) * (x - AT[i]!) / (AT[i + 1]! - AT[i]!); };
const even = (v: readonly number[]) => { let s = 0; for (let i = 0; i < 1000; i++) s += read(v, (i + .5) / 1000) / 1000; return s; }, MEAN_HEAT = even(HEAT), MEAN_WIDE = even(WIDE);
/** Seconds a beat, or null for a star that stands still. It beats where its heat lies between 5400 and 6700 K and it shines as over 400 suns; the brighter, the slower: L = 316 suns (days)^1.15 [M, from memory]. */
export function beatOf(b: Body): number | null {
  if (b.make !== 'star' || b.temperature < 5400 || b.temperature > 6700) return null;
  const suns = luminosity(b) / (4 * Math.PI * SUN_M ** 2 * 5.670374419e-8 * det.whole(SUN_K, 4)); return suns < 400 ? null : DAY * det.pow(suns / 316, 1 / 1.15);
}
/** Factors on its radius and its heat at a moment. */
export function beat(b: Body, seed: number, t: Moment): { wide: number; heat: number } {
  const p = beatOf(b); if (p === null) return { wide: 1, heat: 1 }; const x = (phase(t, rate(p)) + draw(seed, 'pulse.at')) % 1; return { wide: read(WIDE, x) / MEAN_WIDE, heat: read(HEAT, x) / MEAN_HEAT };
}
