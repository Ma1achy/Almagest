import { astronomicalUnitM } from '../../../core/physics/constants';
import { elementFitAt, type ElementFit } from '../../../core/physics/orbits/planet-elements';
import type { Orbit } from '../record';
import { J2000_TO_ZERO_TT_S, JULIAN_CENTURY_S } from '../../time/julian';

const RAD_PER_DEG = Math.PI / 180;

export function fittedOrbit(fit: ElementFit, validCenturies: readonly [number, number] = [-2, .51]): Orbit {
  const epoch = J2000_TO_ZERO_TT_S / JULIAN_CENTURY_S;
  const [aAu, e, incDeg, meanLongitudeDeg, periLongitudeDeg, nodeDeg] = elementFitAt(fit, epoch);
  const [aRate, eRate, incRate, meanLongitudeRate, periLongitudeRate, nodeRate] = fit[1];
  const meanTurn = (meanLongitudeDeg - periLongitudeDeg) / 360;
  return { a: aAu * astronomicalUnitM, e, inc: incDeg * RAD_PER_DEG, node: nodeDeg * RAD_PER_DEG,
    peri: (periLongitudeDeg - nodeDeg) * RAD_PER_DEG, phase: meanTurn - Math.floor(meanTurn),
    secular: { fromCentury: validCenturies[0] - epoch, toCentury: validCenturies[1] - epoch, aMPerCentury: aRate * astronomicalUnitM, ePerCentury: eRate,
      incRadPerCentury: incRate * RAD_PER_DEG, nodeRadPerCentury: nodeRate * RAD_PER_DEG,
      periRadPerCentury: (periLongitudeRate - nodeRate) * RAD_PER_DEG,
      periodS: JULIAN_CENTURY_S * 360 / (meanLongitudeRate - periLongitudeRate) } };
}
