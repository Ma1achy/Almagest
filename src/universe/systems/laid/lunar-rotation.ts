import { cos, sin } from '../../../core/math/det';
import { J2000_TO_ZERO_TT_S } from '../../time/julian';
import { DAY } from '../record';

// source: Archinal et al. 2018, IAU 2015 rotation report, lunar arguments E1–E13 in degrees and degrees per day.
const ARGUMENTS = [
  [125.045, -.0529921], [250.089, -.1059842], [260.008, 13.0120009], [176.625, 13.3407154],
  [357.529, .9856003], [311.589, 26.4057084], [134.963, 13.0649930], [276.617, .3287146],
  [34.226, 1.7484877], [15.134, -.1589763], [119.743, .0036096], [239.961, .1643573], [25.053, 12.9590088],
] as const;

// source: Archinal et al. 2018, IAU 2015 rotation report, lunar pole and prime meridian.
const d = J2000_TO_ZERO_TT_S / DAY;
const century = d / 36525;
const angles = ARGUMENTS.map(([angleDeg, rateDegPerDay]) => (angleDeg + rateDegPerDay * d) * Math.PI / 180);
const sum = (coefficients: readonly number[], wave: (angle: number) => number) =>
  coefficients.reduce((total, coefficient, i) => total + coefficient * wave(angles[i]!), 0);

export const LUNAR_ROTATION = {
  raDeg: 269.9949 + .0031 * century + sum([-3.8787, -.1204, .07, -.0172, 0, .0072, 0, 0, 0, -.0052, 0, 0, .0043], sin),
  decDeg: 66.5392 + .013 * century + sum([1.5419, .0239, -.0278, .0068, 0, -.0029, .0009, 0, 0, .0008, 0, 0, -.0009], cos),
  meridianDeg: 38.3213 - 1.4e-12 * d * d + sum([3.561, .1208, -.0642, .0158, .0252, -.0066, -.0047, -.0046, .0028, .0052, .004, .0019, -.0044], sin),
  degreesPerDay: 13.17635815,
};
