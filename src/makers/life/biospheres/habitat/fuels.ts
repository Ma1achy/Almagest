import { failed, succeeded, type Result } from '../../../../core/result';
import { steps, YEAR_S, type Moment } from '../../../../universe/time/clock';
import type { Dir3 } from './barriers';
import type { ConditionsFault } from './conditions';
import type { PlaceWeb } from '../web';

export interface FuelBed { readonly fromYr: number; readonly toYr: number; readonly kgCM2: number; readonly laidIn: 'land' | 'water'; readonly now: 'peat' | 'brown coal' | 'coal' | 'mud' | 'oil and gas' }
export interface Fuels { readonly livingKgCM2: number; readonly beds: readonly FuelBed[]; readonly buriedKgCM2: number }

const SPANS_YR = [0, 1e4, 1e6, 1e7, 5e7, 1e8, 2e8, 4e8, 7e8, 1e9, 2e9, 4e9, 8e9];
// source: Garrels & Mackenzie 1971, half of the beds of an age are worn away again in some 250 million years (rounded)
const HALF_LEFT_YR = 2.5e8;
// source: PRIOR for warmth and depth not asked for: Levine 1993, peat to brown coal in about a million years, to coal in some fifty; oil from mud in some ten (Tissot & Welte 1984)
const becomes = (laidIn: FuelBed['laidIn'], ageYr: number): FuelBed['now'] => laidIn === 'land' ? ageYr < 1e6 ? 'peat' : ageYr < 5e7 ? 'brown coal' : 'coal' : ageYr < 1e7 ? 'mud' : 'oil and gas';

export function fuelsAt(webAt: (dir: Dir3, date: Moment) => Result<PlaceWeb, ConditionsFault>, dir: Dir3, date: Moment): Result<Fuels, ConditionsFault> {
  const today = webAt(dir, date);
  if (!today.ok) return today;
  const beds: FuelBed[] = [];
  for (let k = 1; k < SPANS_YR.length; k++) {
    const fromYr = SPANS_YR[k]!, toYr = SPANS_YR[k - 1]!, midYr = (fromYr + toYr) / 2, then = webAt(dir, date - steps(YEAR_S) * BigInt(Math.round(midYr)));
    if (!then.ok) { if (then.error.kind === 'before-the-world') break; return failed(then.error); }
    const kgCM2 = then.value.matter.buried.C / 1000 * (fromYr - toYr) * 0.5 ** (midYr / HALF_LEFT_YR), laidIn = then.value.place.landShare > 0.5 ? 'land' as const : 'water' as const;
    if (kgCM2 > 0) beds.push({ fromYr, toYr, kgCM2, laidIn, now: becomes(laidIn, midYr) });
  }
  // source: a tenth of a living body is carbon, nearly half of a tree's (Bar-On, Phillips & Milo 2018)
  const livingKgCM2 = today.value.species.reduce((a, s) => a + s.biomassKgKm2 / 1e6 * (s.record.role === 'producer' && s.record.body.heightM.value > 0.3 ? 0.45 : 0.1), 0);
  return succeeded({ livingKgCM2, beds, buriedKgCM2: beds.reduce((a, b) => a + b.kgCM2, 0) });
}
