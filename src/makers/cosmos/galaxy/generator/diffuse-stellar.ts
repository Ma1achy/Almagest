// source: commit f69cebb74
import * as det from '../../../../core/math/det';
import { SCALE, stellarML, discAge } from './budget';
import { barHookDeriv } from '../subsystems/galaxy-field';

function barDensity(au: number, taper: number) {
  return det.hypot(1, barHookDeriv(au)) * (1 - taper * det.whole(au, 6));
}

function barOffset(bLen: number, barWidth: number | undefined, lens: number, gLat: number) {
  const barHalfWidth = bLen * (Math.max(.04, Math.min(.25, barWidth ?? .066)) + .016 * lens);
  return barHalfWidth * (gLat + lens * (1.6 * det.tanh(.85 * gLat) - gLat));
}

export const catalogueStars = { stellarML, discAge, barDensity, barOffset, scale: SCALE };
