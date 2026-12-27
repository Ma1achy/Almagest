import { smoothstep01 } from '../../../../core/math/smooth';

// NearGroups' 2 kpc sampling sphere, with its outer quarter given back to the field.
export const NEAR_REACH_KPC = 2;
export const inReach = (distanceKpc: number) => 1 - smoothstep01(.75, 1, distanceKpc / NEAR_REACH_KPC);

// source: distance modulus, M_sun,r = 4.65 (default_sed_v2.json), NearGroups' mean plane extinction 1.2 mag/kpc.
export const NEAR_LIMIT = 12;
const DIM = .4 * Math.LN10 * 1.2;
export const faintest = (distanceKpc: number, limit = NEAR_LIMIT) =>
  1e-6 * 10 ** (.4 * (14.65 - limit)) * Math.max(distanceKpc ** 2, 1e-8) * Math.exp(DIM * distanceKpc);

export function nearThreshold(distanceKpc: number, limit: number) {
  // source: smoothstep falls quadratically at the edge. Its square root tapers the flux used for selection linearly.
  return faintest(distanceKpc, limit) / Math.sqrt(inReach(distanceKpc));
}

/** How far a star of light l is a point, kpc. */
export function shownToKpc(l: number, limit: number): number {
  let a = 0, b = NEAR_REACH_KPC;
  if (faintest(b, limit) < l) return b;
  for (let i = 0; i < 30; i++) { const m = (a + b) / 2; if (faintest(m, limit) < l) a = m; else b = m; }
  return b;
}

