import { BoundedMap } from '../../../../core/memory/cache';
import type { LiquidRecord } from '../liquids';
import { bandOpticsPerM, CONE_SHARES, VISIBLE_BAND_COUNT, type DissolvedMatter } from './optics';

export const BUBBLE_ROWS = 16;

// source: src/makers/land/sea/rust/water/src/lib.rs optics_by plume, two flows through a layer of bubbles 0.4 to 1.8 m thick; what it sends out over the water's own return, and what it lets down and up again against clear water
export function bubbleRows(liquid: LiquidRecord, matter: DissolvedMatter): (readonly [number, number, number, number])[] {
  const bands = Array.from({ length: VISIBLE_BAND_COUNT }, (_, i) => bandOpticsPerM(liquid, matter, i));
  return Array.from({ length: BUBBLE_ROWS }, (_, row) => {
    const much = row / (BUBBLE_ROWS - 1), backPerM = 0.8 * much ** 2, thicknessM = 0.4 + 1.4 * much;
    const out: [number, number, number, number] = [0, 0, 0, 0];
    bands.forEach(({ absorptionPerM, backscatteringPerM }, i) => {
      const scatters = backPerM && backscatteringPerM + backPerM;
      const takes = 1.6 * absorptionPerM + 0.02 * much;
      const loses = Math.sqrt((takes + scatters) ** 2 - scatters ** 2);
      const deep = scatters && scatters / (takes + scatters + loses);
      const gone = Math.exp(-2 * loses * thicknessM);
      const back = 0.52 * deep * (1 - gone) / (1 - deep ** 2 * gone);
      const lets = ((1 - deep ** 2) / (1 - deep ** 2 * gone)) ** 2 * Math.exp(2 * (takes - loses) * thicknessM);
      CONE_SHARES.forEach((shares, cone) => {
        out[cone]! += shares[i]! * back;
        out[3] += shares[i]! * lets / 3;
      });
    });
    return out;
  });
}

// source: src/makers/land/sea/rust/water/src/lib.rs optics_by scatter, light turned aside in a metre, in the bands of the cones
export function scatteringPerM(liquid: LiquidRecord, matter: DissolvedMatter): readonly [number, number, number] {
  const out: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < VISIBLE_BAND_COUNT; i++) {
    const each = bandOpticsPerM(liquid, matter, i).scatteringPerM;
    CONE_SHARES.forEach((shares, cone) => { out[cone]! += shares[i]! * each; });
  }
  return out;
}

export interface BubbleLight { readonly rows: ReturnType<typeof bubbleRows>; readonly turned: ReturnType<typeof scatteringPerM> }
const known = new BoundedMap<string, BubbleLight>(1024);

export function bubbleLight(liquid: LiquidRecord, matter: DissolvedMatter): BubbleLight {
  const { chlorophyllMgM3, cdomPerM, siltGM3, chalkPerM, anoxicPurpleShare = 0 } = matter;
  return known.getOrMake([liquid.id, chlorophyllMgM3, cdomPerM, siltGM3, chalkPerM, anoxicPurpleShare].join('/'),
    () => ({ rows: bubbleRows(liquid, matter), turned: scatteringPerM(liquid, matter) }));
}
