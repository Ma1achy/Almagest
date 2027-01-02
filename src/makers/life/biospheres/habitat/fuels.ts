import { failed, succeeded, type Result } from '../../../../core/result';
import { seconds, YEAR_S, YEAR_STEPS, type Moment } from '../../../../universe/time/clock';
import type { Dir3 } from './barriers';
import type { ConditionsFault } from './conditions';
import type { PlaceWeb } from '../web';

export interface FuelBed { readonly fromYr: number; readonly toYr: number; readonly buriedAt: string; readonly kgCM2: number; readonly laidIn: 'land' | 'water'; readonly now: 'peat' | 'brown coal' | 'coal' | 'mud' | 'oil and gas' }
export interface Fuels { readonly livingKgCM2: number; readonly beds: readonly FuelBed[]; readonly buriedKgCM2: number }

const SPANS_YR = [0, 1e4, 1e6, 1e7, 5e7, 1e8, 2e8, 4e8, 7e8, 1e9, 2e9, 4e9, 8e9];
// source: Garrels & Mackenzie 1971, half of the beds of an age are worn away again in some 250 million years (rounded)
const HALF_LEFT_YR = 2.5e8;
// source: PRIOR for warmth and depth not asked for: Levine 1993, peat to brown coal in about a million years, to coal in some fifty; oil from mud in some ten (Tissot & Welte 1984)
const becomes = (laidIn: FuelBed['laidIn'], ageYr: number): FuelBed['now'] => laidIn === 'land' ? ageYr < 1e6 ? 'peat' : ageYr < 5e7 ? 'brown coal' : 'coal' : ageYr < 1e7 ? 'mud' : 'oil and gas';

export interface BurialWindow { readonly fromYr: number; readonly toYr: number; readonly buriedAt: Moment }
type BurialSample = Pick<PlaceWeb, 'species'> & { readonly matter: Pick<PlaceWeb['matter'], 'buriedByRealm'> };

export function burialWindows(date: Moment, since: Moment, changes: readonly Moment[] = []): BurialWindow[] {
  const windows: BurialWindow[] = [];
  if (since >= date) return windows;
  const boundaries = [...new Set([date, since, ...SPANS_YR.map(year => date - YEAR_STEPS * BigInt(year)), ...changes])]
    .filter(at => at >= since && at <= date).sort((a, b) => a > b ? -1 : a < b ? 1 : 0);
  for (let i = 1; i < boundaries.length; i++) {
    const earlier = boundaries[i]!, later = boundaries[i - 1]!;
    windows.push({ fromYr: seconds(date - earlier) / YEAR_S, toYr: seconds(date - later) / YEAR_S, buriedAt: earlier + (later - earlier) / 2n });
  }
  return windows;
}

export function fuelsAt(
  webAt: (dir: Dir3, date: Moment) => Result<BurialSample, ConditionsFault>, dir: Dir3, date: Moment,
  windows = burialWindows(date, date - YEAR_STEPS * BigInt(SPANS_YR.at(-1)!)),
): Result<Fuels, ConditionsFault> {
  const today = webAt(dir, date);
  if (!today.ok) return today;
  const beds: FuelBed[] = [];
  for (const { fromYr, toYr, buriedAt } of windows) {
    const midYr = (fromYr + toYr) / 2, then = webAt(dir, buriedAt);
    if (!then.ok) { if (then.error.kind === 'before-the-world') break; return failed(then.error); }
    const carbonKgPerGramYear = (fromYr - toYr) / 1000 * 0.5 ** (midYr / HALF_LEFT_YR);
    for (const [laidIn, realm] of [['land', 'dry'], ['water', 'wet']] as const) {
      const kgCM2 = then.value.matter.buriedByRealm[realm].C * carbonKgPerGramYear;
      if (kgCM2 > 0) beds.push({ fromYr, toYr, buriedAt: String(buriedAt), kgCM2, laidIn, now: becomes(laidIn, midYr) });
    }
  }
  // source: a tenth of a living body is carbon, nearly half of a tree's (Bar-On, Phillips & Milo 2018)
  const livingKgCM2 = today.value.species.reduce((a, s) => a + s.biomassKgKm2 / 1e6 * (s.record.role === 'producer' && s.record.body.heightM.value > 0.3 ? 0.45 : 0.1), 0);
  return succeeded({ livingKgCM2, beds, buriedKgCM2: beds.reduce((a, b) => a + b.kgCM2, 0) });
}
