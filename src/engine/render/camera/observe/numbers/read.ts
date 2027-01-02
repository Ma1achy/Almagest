import type { NumberRamp } from '../../../../../makers/cosmos/galaxy/obs';
import { darkRamp, shown, type RGB } from '../dark-matter-look';

export const NUMBER_RAMPS: Record<NumberRamp, (t: number) => RGB> = {
  embers: t => shown(.06 + .91 * t, .23 * Math.sin(Math.PI * (.12 + .8 * t)), 15 + 85 * t),
  sea: t => shown(.07 + .9 * t, .16 * Math.sin(Math.PI * (.12 + .82 * t)), 275 - 130 * t),
  violet: darkRamp,
  grey: t => shown(.04 + .94 * t, 0, 0),
  rainbow: t => shown(.28 + .62 * t, .2 * Math.sin(Math.PI * (.2 + .7 * t)), 300 - 230 * t),
  'two-sided': t => { const u = 2 * t - 1, a = Math.abs(u); return shown(.14 + .78 * a, .3 * a * (1 - .62 * a), u < 0 ? 235 : 45); },
};
