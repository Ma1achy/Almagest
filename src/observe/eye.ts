import { ARCSEC, ARCSEC2_PER_SR, clamp, dex, log10 } from './light';

// source: Schaefer 1990
export const eyeLimit = (mu: number) => 7.93 - 5 * log10(dex(4.316 - mu / 5) + 1);
// source: Crumey 2014 (field factor 1.4 keen, 2.4 ordinary)
export const eyeLimitCrumey = (mu: number, field = 2) => .426 * mu - 2.365 - 2.5 * log10(field);

// source: ESTIMATE, 0.05 large-end contrast from Blackwell 1946
export function contrastNeeded(mu: number, widthDeg: number) {
  const area = Math.PI / 4 * (widthDeg * 3600) ** 2, star = dex(-.4 * (eyeLimit(mu) - mu));
  return star / area + .05 * clamp(1 + (21 - mu) * -.1, .5, 2);
}
export type Sight = 'plain' | 'faint' | 'not seen';
export function seesPatch(mu: number, patch: number, widthDeg: number): { sight: Sight; times: number } {
  const times = dex(-.4 * (patch - mu)) / contrastNeeded(mu, widthDeg);
  return { sight: times > 3 ? 'plain' : times > 1 ? 'faint' : 'not seen', times };
}
export function seesStar(mu: number, v: number): { sight: Sight; times: number } {
  const times = dex(.4 * (eyeLimit(mu) - v));
  return { sight: times > 3 ? 'plain' : times > 1 ? 'faint' : 'not seen', times };
}
export { ARCSEC, ARCSEC2_PER_SR };
