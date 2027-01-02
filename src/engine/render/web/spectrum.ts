import type { Vector3 } from '../../../core/math/vec';
import { lightSpeedUmS, solarLuminosityW } from '../../../core/physics/constants';
import type { Cosmology } from '../../../universe/cosmology';
import { planckHz } from '../../../core/physics/light/planck';
import { bandWidthHz } from '../../../core/physics/light/spectrum/bands';
import { mpcToMetres } from '../../simulate/web/entries';
import type { Channels } from '../picture/bands';

// source: Fukugita et al. (1995) PASP 107, 945 effective temperatures (K) across morphological kinds in universe/census/galaxy.ts KINDS order.
const KIND_TEMP_K = [5600, 5200, 4400, 4100, 7400, 8200, 7800, 6800, 5900] as const;
// source: universe/sky/index.ts r-band solar luminosity share and reference r-band wavelength (um).
const SUN_R_SHARE = 0.71;
const REF_R_HZ = lightSpeedUmS / 0.6166;
const MAX_REDSHIFT = 20;

// source: tests/unit/engine/render/web/spectrum.test.ts measures the interpolation against direct integration.
export const WEB_BAND_STEPS = 4096;
export const webLimitMpc = (law: Cosmology) => law.comovingMpc(MAX_REDSHIFT);
export const nearestWebMpc = 1e-6;
export const webForm = (form: number) => form >= 0 && form < KIND_TEMP_K.length ? form : 0;

export function webBandLuminosityW(channels: Channels, lightSun: number, form: number, redshift: number): Vector3 {
  const tempK = KIND_TEMP_K[webForm(form)]!;
  const refPlan = Math.max(1e-30, planckHz(REF_R_HZ, tempK));
  const unitWPerHz = (lightSun * SUN_R_SHARE * solarLuminosityW) / REF_R_HZ;
  const watts: Vector3 = [0, 0, 0];
  const onePlusZ = 1 + Math.max(0, redshift);
  for (const { band, weight, channel } of channels.windows) {
    const restNu = 0.5 * (band.nuLoHz + band.nuHiHz) * onePlusZ;
    const shape = planckHz(restNu, tempK) / refPlan;
    watts[channel]! += weight * unitWPerHz * shape * bandWidthHz(band) / onePlusZ;
  }
  return watts;
}

export interface WebBands {
  readonly rows: Float32Array<ArrayBuffer>;
  readonly limitM: number;
}

export function webBands(channels: Channels, law: Cosmology): WebBands {
  const limitMpc = webLimitMpc(law), limitM = mpcToMetres(limitMpc);
  const rows = new Float32Array(4 * (WEB_BAND_STEPS + 1) * KIND_TEMP_K.length);
  for (let index = 0; index <= WEB_BAND_STEPS; index++) {
    const z = law.redshiftAtComovingMpc(index * limitMpc / WEB_BAND_STEPS);
    // source: OURS, the light of one sun seen from the limit; a far stand's watts of 1e42 pass a 32-bit float as soon as the chip multiplies before it divides
    const scale = 1 / (4 * Math.PI * (limitM * (1 + z)) ** 2);
    for (let form = 0; form < KIND_TEMP_K.length; form++) {
      const watts = webBandLuminosityW(channels, 1, form, z);
      const at = 4 * (form * (WEB_BAND_STEPS + 1) + index);
      for (let channel = 0; channel < 3; channel++) rows[at + channel] = watts[channel]! * scale;
    }
  }
  return { rows, limitM };
}
