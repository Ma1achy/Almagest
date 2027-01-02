import { pow } from '../../../core/math/det';
import { synchrotronG } from '../../../core/physics/light/spectrum/cosmic-rays';
import { integrateLog } from '../../../core/physics/light/spectrum/domain';

// source: jets-2/radio.py BANDS and ALPHA. jets-nuclei/synch.py j_nu, Jaffe–Perola ageing with isotropic pitch angles.
const bandsGHz = [.15, 1.4, 8];
const electronIndex = 2 * .65 + 1;

export function radioBands(breakGHz: number) {
  // source: cosmic-rays.ts synchrotronEmissivity, integrate over gamma / gammaRef. jets-nuclei/synch.py uses 1500 log samples.
  const share = (relative: number) => synchrotronG(1 / relative ** 2) * pow(relative, -electronIndex);
  const fresh = integrateLog(share, 1 / 30, 1e3, 1500);
  return bandsGHz.map(frequencyGHz => {
    const cutoff = Math.sqrt(breakGHz / frequencyGHz);
    const aged = integrateLog(relative => share(relative) * pow(Math.max(0, 1 - relative / cutoff), electronIndex - 2),
      1 / 30, Math.min(1e3, cutoff), 1500);
    return { frequencyGHz, fractionOfFresh: aged / fresh };
  });
}
