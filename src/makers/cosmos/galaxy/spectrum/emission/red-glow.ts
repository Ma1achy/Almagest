import * as det from '../../../../../core/math/det';
import { lightSpeedUmS, solarLuminosityErgS } from '../../../../../core/physics/constants';
import { dLog, solarLnu, wavelengths } from './stellar-spectra';

/**
 * Red glow of dust in ultraviolet and blue light (extended red emission). Band: 0.644 um, 0.0968 um wide,
 * from light absorbed below 0.55 um (Gordon, Witt & Friedmann 1998, astro-ph/9712032). Yield, photons out over
 * photons absorbed: 0.10 +- 0.03 there (Pioneer, high latitude); 0.07 and 0.02 from the glow over all dust infrared,
 * .018 and .005 in the south and the north (Chellew+2022, 2201.01378, spectra of blank sky), on this model's .026
 * at .10. The middle one stands; it varies from place to place by a factor of a few.
 */
export const RED_GLOW = { um: .6441, width: .0968, yield: .07, below: .55 } as const;
export const RED_GLOW_SED = (() => {
  const v = wavelengths.map((um) => det.exp(-Math.PI * det.whole(((um - RED_GLOW.um) / RED_GLOW.width), 2)) * um * um);
  const sum = v.reduce((t, x, i) => t + x * lightSpeedUmS * dLog / wavelengths[i]!, 0);
  return v.map((x) => x * solarLuminosityErgS / (solarLnu * sum));
})();
