// source: ESTIMATE, sediment textbook grain shares
import type { LandSubstance as Substance, Soil } from '../../../../core/physics/matter/substances/land-light';
import { hash } from '../noise';
import type { Bed } from '../../../../makers/shared/small/ladder';

type Six = readonly [quartz: number, feldspar: number, scraps: number, shell: number, dark: number, garnet: number];
const BASALT: Six = [.02, .25, .43, 0, .28, .02], LUNAR: Six = [.02, .40, .20, 0, .38, 0], HIGH: Six = [.02, .75, .15, 0, .08, 0], EARTH: Six = [.60, .16, .19, 0, .04, .01];
const FROM: Readonly<Record<Substance, Six | null>> = {
  basalt: BASALT, sandstone: [.83, .09, .045, 0, .025, .01], dust: [.12, .30, .38, 0, .20, 0], 'stained soil': [.55, .20, .17, 0, .07, .01], 'dark sand': [.05, .22, .33, 0, .38, .02], shale: [.30, .15, .50, 0, .05, 0], leaves: EARTH, snow: null,
  highland: HIGH, 'lunar plain': LUNAR, 'titanium plain': LUNAR, 'young plain': LUNAR, 'young highland': HIGH, 'fresh rock': HIGH, 'grey-red rock': BASALT, 'rust dust': BASALT, 'rusty soil': BASALT, 'rusty sand': BASALT, 'rusty rock': BASALT, 'dusty rock': BASALT, 'rusty beds': BASALT, 'dry ice': null, 'old ice': null, 'ice stain': null, 'blue ice': null, 'lava rock': BASALT, gravel: [.40, .20, .35, 0, .04, .01], 'sulphur ash': [.03, .10, .60, 0, .27, 0],
  'first grey-red rock': BASALT, 'first dust': [.12, .30, .38, 0, .20, 0], 'first ice stain': null, shade: null,
};
const LEAST = .02;
export function bedOf(soil: Soil, seed: number, shore = 0): Bed | null {
  if (soil.water > .5) return null;
  const sum = [0, 0, 0, 0, 0, 0]; let made = 0, all = 0;
  const add = (s: Six | null, w: number) => { all += w; if (s) { made += w; s.forEach((x, i) => { sum[i]! += w * x; }); } };
  for (const [name, w] of soil.of ?? []) if (name !== 'shade') add(FROM[name], w);
  if (soil.sent) {
    const [r, g, b] = soil.sent, light = (r + g + b) / 3;
    if (light > .6 && b > .88 * r) return null;
    const dark = Math.min(1, Math.max(0, Math.log(.34 / Math.max(light, 1e-3)) / Math.log(.34 / .07))); if (g > 1.08 * r) add(EARTH, 1); else { add(FROM.sandstone, 1 - dark); add(FROM['dark sand'], dark); }
  }
  if (!(made > .5 * all)) return null;
  // source: ESTIMATE, coastal shell grain fraction
  const shell = shore * (.03 + .17 * ((hash(seed, 5) >>> 0) / 4294967296) ** 3), q = sum.map((x, i) => x / made * (1 - shell) + (i === 3 ? shell : 0)); q[0] = Math.max(q[0]!, LEAST);
  const t = q.map(x => Math.round(1e3 * x / q.reduce((a, y) => a + y, 0))); t[t.indexOf(Math.max(...t))]! += 1e3 - t.reduce((a, x) => a + x, 0);
  return { seed, share: [t[0]! / 1e3, t[1]! / 1e3, t[2]! / 1e3, t[3]! / 1e3, t[4]! / 1e3, t[5]! / 1e3] };
}
