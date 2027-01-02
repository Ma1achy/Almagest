import { exp } from '../det';
import { smoothstep01 } from '../smooth';
import { normalCdf } from './erf';

const density = (z: number) => exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);

// source: integration by parts using the standard normal density derivative -z φ(z). Moments of the normal on the cubic part of smoothstep, with both tails included.
export function normalStep(start: number, end: number, mean: number, spread: number, floor = -Infinity): number {
  if (spread === 0 || floor >= end) return smoothstep01(start, end, Math.max(floor, mean));
  const width = end - start, centre = (mean - start) / width, sigma = spread / width;
  const low = Math.max(0, (floor - start) / width);
  const a = (low - centre) / sigma, b = (1 - centre) / sigma;
  const below = normalCdf(a), above = normalCdf(-b);
  if (below === 1) return smoothstep01(0, 1, low);
  if (above === 1) return 1;
  const left = sigma * density(a), right = sigma * density(b);
  const mass = 1 - below - above;
  const first = centre * mass + left - right;
  const second = centre * first + sigma * sigma * mass + low * left - right;
  const third = centre * second + 2 * sigma * sigma * first + low * low * left - right;
  return Math.min(1, Math.max(0, above + below * smoothstep01(0, 1, low) + 3 * second - 2 * third));
}
