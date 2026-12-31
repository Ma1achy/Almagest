import { expect, it } from 'vitest';
import { mixedWindows, type FilterWindow } from '../../../../../src/core/physics/light/filters/windows';
import { narrowLineShare } from '../../../../../src/core/physics/light/spectrum/bands';
import { nuOfUm } from '../../../../../src/core/physics/light/spectrum/domain';

const through = (windows: readonly FilterWindow[], light: (um: number) => number) =>
  windows.reduce((sum, { band, weight }) => sum + weight * (band.nuHiHz - band.nuLoHz) * light((band.umLo + band.umHi) / 2), 0);
const line = (windows: readonly FilterWindow[], um: number) => windows.reduce((sum, { band, weight }) => sum + weight * narrowLineShare(band, nuOfUm(um), 0), 0);

it('takes the light beside the lines off a filter that is asked for its lines alone', () => {
  const whole = through(mixedWindows('hst.acs.f814w', 1, false), () => 1);
  for (const power of [0, 1.5, -2]) expect(Math.abs(through(mixedWindows('hst.acs.f658n', 1, true), um => (um / .656) ** power)) / whole).toBeLessThan(.002);
});

it('still passes the lines themselves, whole', () => {
  const alone = mixedWindows('hst.acs.f658n', 1, true), all = mixedWindows('hst.acs.f658n', 1, false);
  for (const um of [.65628, .65835]) expect(line(alone, um) / line(all, um)).toBeCloseTo(1, 2);
});
