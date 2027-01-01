import * as det from '../../../../../core/math/det';
import { smoothstep01 } from '../../../../../core/math/smooth';

export const NEAR_REACH_KPC = 2;
export const inReach = (distanceKpc: number) => 1 - smoothstep01(.75, 1, distanceKpc / NEAR_REACH_KPC);

// source: distance modulus, M_sun,r = 4.65 (default_sed_v2.json), NearGroups' mean plane extinction 1.2 mag/kpc.
export const NEAR_LIMIT = 12;
const DIM = .4 * Math.LN10 * 1.2;
export const faintest = (distanceKpc: number, limit = NEAR_LIMIT) =>
  1e-6 * det.pow10((.4 * (14.65 - limit))) * Math.max((distanceKpc * distanceKpc), 1e-8) * det.exp(DIM * distanceKpc);

export function nearThreshold(distanceKpc: number, limit: number) {
  // source: smoothstep falls quadratically at the edge. Its square root tapers the flux used for selection linearly.
  return faintest(distanceKpc, limit) / Math.sqrt(inReach(distanceKpc));
}

export function shownToKpc(l: number, limit: number): number {
  let a = 0, b = NEAR_REACH_KPC;
  if (faintest(b, limit) < l) return b;
  for (let i = 0; i < 30; i++) { const m = (a + b) / 2; if (faintest(m, limit) < l) a = m; else b = m; }
  return b;
}

