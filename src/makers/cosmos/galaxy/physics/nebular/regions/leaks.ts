
// source: fit to first 100 MW front maps with HII_FADE (within 1%)
import * as det from '../../../../../../core/math/det';
export function regionPhotons(c: { q: number; ageMyr: number }) {
  return leftByDust(c.q) * (1 - escaping(c.ageMyr));
}
export const leftByDust = (q: number) => q * Math.max(0.3, 0.8 - 0.13 * det.log10(q / 1e49));
const escaping = (ageMyr: number) => 0.1 + 0.5 / (1 + det.whole((3.2 / Math.max(ageMyr, 0.01)), 4));
export const leakedPhotons = (c: { q: number; ageMyr: number }) => leftByDust(c.q) * escaping(c.ageMyr);
