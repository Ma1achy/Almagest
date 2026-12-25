/** What the eye makes of it: the faintest star, and whether a soft patch stands out from its sky. */
import { ARCSEC, ARCSEC2_PER_SR, clamp, dex, log10 } from './light';

/** Faintest star straight before a sky of V surface brightness mu. Schaefer's 1990 fit as sky meters print it. */
export const eyeLimit = (mu: number) => 7.93 - 5 * log10(dex(4.316 - mu / 5) + 1);
/** The same by Crumey 2014 for dark skies; field factor 1.4 a keen eye, 2.4 an ordinary one. */
export const eyeLimitCrumey = (mu: number, field = 2) => .426 * mu - 2.365 - 2.5 * log10(field);

/** Contrast a patch needs against its sky: as light of a just seen star when small, a fixed step when large. OURS, simple: .05 for
 * the large end from memory of Blackwell's 1946 tables at this darkness. */
export function contrastNeeded(mu: number, widthDeg: number) {
  const area = Math.PI / 4 * (widthDeg * 3600) ** 2, star = dex(-.4 * (eyeLimit(mu) - mu));
  return star / area + .05 * clamp(1 + (21 - mu) * -.1, .5, 2);
}
export type Sight = 'plain' | 'faint' | 'not seen';
/** patch: extra V light over the sky, magnitudes a square arc second. */
export function seesPatch(mu: number, patch: number, widthDeg: number): { sight: Sight; times: number } {
  const times = dex(-.4 * (patch - mu)) / contrastNeeded(mu, widthDeg);
  return { sight: times > 3 ? 'plain' : times > 1 ? 'faint' : 'not seen', times };
}
export function seesStar(mu: number, v: number): { sight: Sight; times: number } {
  const times = dex(.4 * (eyeLimit(mu) - v));
  return { sight: times > 3 ? 'plain' : times > 1 ? 'faint' : 'not seen', times };
}
export { ARCSEC, ARCSEC2_PER_SR };
