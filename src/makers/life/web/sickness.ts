import * as det from '../../../core/math/det';
import type { PlaceWeb } from '../biospheres/web';

export type Route = 'near' | 'water' | 'bite' | 'trade';
export const ROUTES: readonly Route[] = ['near', 'water', 'bite', 'trade'];
export interface Sickness {
  readonly hostId: string;
  readonly spread: Readonly<Record<Route, number>>;
  readonly main: Route;
  readonly newCases: number;
  readonly caughtShare: number;
  readonly stays: boolean;
}
export interface Travel { readonly areaM2: number; readonly tradersPerYear: number }

// source: Anderson & May 1979, a sickness spreads where each sick one makes more than one more; the rates of contact below are PRIOR
const NEAR = 0.5, WATER = 1.2, BITE = 1.5, TRADE = 0.02;
// source: Bartlett 1960, measles dies out in towns under some 250 000 to 500 000; wild hosts in the same way, the number is PRIOR
const ENOUGH_HOSTS = 3e4;

// source: Kermack & McKendrick 1927, the share of a herd that catches it in the end
export function finalShare(spread: number): number {
  if (spread <= 1) return 0;
  let share = 1 - 1 / spread;
  for (let i = 0; i < 40; i++) share = 1 - det.exp(-spread * share);
  return share;
}

export function sicknessIn(web: PlaceWeb, travel: Travel = { areaM2: 1e10, tradersPerYear: 0 }): Sickness[] {
  const wet = Boolean(web.place.wet || web.place.fresh);
  const biters = web.species.filter(s => s.record.role !== 'producer' && s.record.media.feeds.air > 0 && s.record.body.massKg.value < 0.05).reduce((a, s) => a + s.densityPerKm2, 0);
  return web.species.filter(s => s.record.role === 'eater' || s.record.role === 'hunter').map((s): Sickness => {
    const herd = Math.log1p(s.groupSize), crowd = Math.min(1, s.densityPerKm2 / 20);
    const spread: Record<Route, number> = {
      near: NEAR * herd * (0.5 + crowd),
      water: wet && s.record.media.feeds.water > 0 ? WATER * s.record.media.feeds.water * (0.5 + crowd) : wet ? WATER * 0.2 * crowd : 0,
      bite: BITE * Math.min(1, biters / 100) * (s.record.media.feeds.water > 0.95 ? 0.1 : 1),
      trade: TRADE * Math.log1p(travel.tradersPerYear),
    };
    const main = ROUTES.reduce((best, r) => spread[r] > spread[best] ? r : best);
    const newCases = ROUTES.reduce((a, r) => a + spread[r], 0), hosts = s.densityPerKm2 * travel.areaM2 / 1e6;
    return { hostId: s.record.id, spread, main, newCases, caughtShare: finalShare(newCases), stays: newCases > 1 && hosts >= ENOUGH_HOSTS };
  });
}
