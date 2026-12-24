/** What the ionising light of an H II region does: the gas maps (diffuse layer) and the regions themselves share this. */

/**
 * Ionising photons/s a region turns into lines: what its dust leaves (0.80 - 0.13 lg Q49) less what escapes
 * through its open side, by age. Fits [M] to the first 100 front maps of the Milky Way with the thinning in open
 * directions (HII_FADE in hii-march.wgsl), within 1% on the total (single regions scatter by 0.36); the maps
 * themselves decide what each region shows, this only what is left for the diffuse gas.
 */
export function regionPhotons(c: { q: number; ageMyr: number }) {
  return leftByDust(c.q) * (1 - escaping(c.ageMyr));
}
/** Ionising photons/s that a region's own dust leaves. */
export const leftByDust = (q: number) => q * Math.max(0.3, 0.8 - 0.13 * Math.log10(q / 1e49));
const escaping = (ageMyr: number) => 0.1 + 0.5 / (1 + (3.2 / Math.max(ageMyr, 0.01)) ** 4);
/** ... and those it leaks to the diffuse gas around. */
export const leakedPhotons = (c: { q: number; ageMyr: number }) => leftByDust(c.q) * escaping(c.ageMyr);
