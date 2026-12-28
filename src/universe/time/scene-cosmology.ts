import * as det from '../../core/math/det';
import { broken } from '../../core/result';
import { hubbleOver100, lightSpeedKmS } from './cosmic-numbers';
// astropy.cosmology.Planck18 (Planck 2018 VI, Table 2, final column).
// Reproduce FlatLambdaCDM.efunc including the two massless species and
// Komatsu et al. (2011) fit for the 0.06 eV neutrino. Constants extracted
// from Planck18.{Ogamma0,Ode0,Om0,H0,Neff,_nu_info} at build time.
function inverseE(a: number) {
  const massive = det.pow(1 + det.pow(.3173 * 357.9121209673803 / a, 1.83), 1 / 1.83);
  const nu = .22710731766 * (3.046 / 3) * (2 + massive);
  return 1 / Math.sqrt(.6888463055445441 + .30966 * det.whole(a, 3) + 5.402015137139353e-5 * (1 + nu) * det.whole(a, 4));
}

// source: Hogg (astro-ph/9905116), eqs. 15 and 21
export function luminosityDistanceMpc(z: number): number {
  if (!(z >= 0 && Number.isFinite(z))) broken('Invalid redshift', RangeError);
  const n = 128;
  let sum = inverseE(1) + inverseE(1 + z);
  for (let i = 1; i < n; i++) sum += (i % 2 ? 4 : 2) * inverseE(1 + z * i / n);
  return (1 + z) * (lightSpeedKmS / (100 * hubbleOver100)) * z * sum / (3 * n);
}
