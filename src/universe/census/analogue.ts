import { log10 } from '../../core/math/det';
import type { Wish } from '../interface';

// source: the requested Milky Way analogue census bounds
export const MILKY_WAY_WISH: Wish = {
  kinds: ['barred spiral'],
  logStars: [log10(4e10), log10(7e10)],
  sfrSolarPerYear: [1, 3],
  bulgeShare: [0.1, 0.3],
  arms: [4, 2],
  merging: false,
};
