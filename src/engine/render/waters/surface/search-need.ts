import type { Metres } from '../../../../core/units';

// source: find.wgsl, a wave is drawn where it is longer than 1.2 widths of a pixel on the water, and the lace of the foam where a pixel is under 31/4 m wide
const WAVE_PX = 1.2, LACE_FOOT_M = 31 / 4;
// source: OURS, the table of what is found stands before the eye can see the first wave in it
const AHEAD = 2;

export interface SeaBelow { readonly altitudeM: Metres; readonly longestM: Metres; readonly focalPx: number; readonly hasShore: boolean }
// source: OURS, water straight under the eye has the narrowest pixels of all, and where those are wider than its longest wave the corners tell all that a search would
export const needsSearch = ({ altitudeM, longestM, focalPx, hasShore }: SeaBelow): boolean =>
  hasShore || altitudeM / focalPx < AHEAD * Math.max(longestM / WAVE_PX, LACE_FOOT_M);
