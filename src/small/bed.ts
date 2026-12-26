/**
 * Which sand lies at a place: its grains follow from the soils the ground has there, the life near its water and the world's seed, so any beach, dune or rock's foot of any world has its own
 * and has it again on the next visit. The shares are round numbers from textbooks on sediment (PRIOR); each soil is told as what it breaks down to.
 */
import type { Substance } from '../photometric/body/land/spectra';
import { hash } from './noise';
import type { Bed } from './sand';

type Six = readonly [quartz: number, feldspar: number, scraps: number, shell: number, dark: number, garnet: number];
const BASALT: Six = [.02, .25, .43, 0, .28, .02], LUNAR: Six = [.02, .40, .20, 0, .38, 0], HIGH: Six = [.02, .75, .15, 0, .08, 0], EARTH: Six = [.60, .16, .19, 0, .04, .01];
/** Null: it does not make sand (ice, snow). */
const FROM: Readonly<Record<Substance, Six | null>> = {
  basalt: BASALT, sandstone: [.83, .09, .045, 0, .025, .01], dust: [.12, .30, .38, 0, .20, 0], 'stained soil': [.55, .20, .17, 0, .07, .01], 'dark sand': [.05, .22, .33, 0, .38, .02], shale: [.30, .15, .50, 0, .05, 0], leaves: EARTH, snow: null,
  highland: HIGH, 'lunar plain': LUNAR, 'fresh rock': HIGH, 'grey-red rock': BASALT, 'dry ice': null, 'old ice': null, 'ice stain': null, 'blue ice': null, 'lava rock': BASALT, gravel: [.40, .20, .35, 0, .04, .01], 'sulphur ash': [.03, .10, .60, 0, .27, 0],
  'first grey-red rock': BASALT, 'first dust': [.12, .30, .38, 0, .20, 0], 'first ice stain': null, shade: null,
};
/** What the ground is at a place: soils and their shares, or where its maker gives colours only, the light it sends back at 610, 550 and 465 nm. */
export interface Soil { of?: readonly (readonly [Substance, number])[]; sent?: readonly [number, number, number]; /** Share of it under fresh water. */ water: number }
/** Every sand of rock has a little quartz: the way inward ends in a grain of it. */
const LEAST = .02;
/** `shore`: 0 to 1, how near a sea with life in it. Null where there is no sand: ice, snow, open water. */
export function bedOf(soil: Soil, seed: number, shore = 0): Bed | null {
  if (soil.water > .5) return null;
  const sum = [0, 0, 0, 0, 0, 0]; let made = 0, all = 0;
  const add = (s: Six | null, w: number) => { all += w; if (s) { made += w; s.forEach((x, i) => { sum[i]! += w * x; }); } };
  for (const [name, w] of soil.of ?? []) if (name !== 'shade') add(FROM[name], w);
  if (soil.sent) {
    const [r, g, b] = soil.sent, light = (r + g + b) / 3;
    // White in all three: snow or ice. Else the darker, the more of basalt's minerals; green is soil under plants.
    if (light > .6 && b > .88 * r) return null;
    const dark = Math.min(1, Math.max(0, Math.log(.34 / Math.max(light, 1e-3)) / Math.log(.34 / .07))); if (g > 1.08 * r) add(EARTH, 1); else { add(FROM.sandstone, 1 - dark); add(FROM['dark sand'], dark); }
  }
  if (!(made > .5 * all)) return null;
  // Shells, more of them the nearer the water; on most coasts a few in a hundred grains, on some a fifth (PRIOR).
  const shell = shore * (.03 + .17 * ((hash(seed, 5) >>> 0) / 4294967296) ** 3), q = sum.map((x, i) => x / made * (1 - shell) + (i === 3 ? shell : 0)); q[0] = Math.max(q[0]!, LEAST);
  // Whole thousandths: the bed's name is short and the same on every device.
  const t = q.map(x => Math.round(1e3 * x / q.reduce((a, y) => a + y, 0))); t[t.indexOf(Math.max(...t))]! += 1e3 - t.reduce((a, x) => a + x, 0);
  return { seed, share: t.map(x => x / 1e3) as unknown as Bed['share'] };
}
