import type { Patch } from '../../../kinds/land/planet/land/ground/patch';

// source: ESTIMATE, water of less than a metre is a pool or a river, and may be finer than a pixel
const WET_M = 1;

// source: OURS, how much of the ground that stands in the picture its own pages know to lie under open water; ice over it hides it by right
export function wetShare(pages: readonly Pick<Patch, 'heightM' | 'waterDepthM' | 'ice'>[]): number {
  let places = 0, wet = 0;
  for (const { heightM, waterDepthM, ice } of pages) {
    places += heightM.length;
    waterDepthM?.forEach((depthM, n) => { if (depthM > WET_M && !ice?.[n]) wet++; });
  }
  return places ? wet / places : 0;
}
