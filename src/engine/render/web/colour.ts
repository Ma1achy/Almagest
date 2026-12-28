import { levelColour } from '../debug-picture/cells';
import { LEAST } from '../../../universe/catalogue/hosts';
import { KIND_COUNT } from '../../simulate/web/moments';
import { LIGHT_TOP_SUN } from '../../simulate/web/entries';

const FORM_COLOURS = Array.from({ length: KIND_COUNT }, (_, i) => levelColour(i, 0, KIND_COUNT - 1));
// source: flight-marks.ts minimum light and logarithmic halo-mass floor/ceiling from universe/catalogue/hosts.ts
const DIMMEST = 0.12;
// source: universe/census/galaxy.ts r-band luminosity at LEAST[2] (4e9 Msun) and LEAST[0] (3e11 Msun)
const LIGHT_FLOOR_SUN = 1e7;

export function haloStrength(haloMassSun: number) {
  return Math.min(1, Math.log1p(haloMassSun / LEAST[2]) / Math.log1p(LEAST[0] / LEAST[2]));
}

export function lightStrength(lightSun: number) {
  return Math.min(1, Math.log1p(lightSun / LIGHT_FLOOR_SUN) / Math.log1p(LIGHT_TOP_SUN / LIGHT_FLOOR_SUN));
}

export function packFormColour(form: number, strength: number) {
  const ink = FORM_COLOURS[form] ?? FORM_COLOURS[0]!;
  const bright = DIMMEST + (1 - DIMMEST) * strength;
  const channel = (shift: number) => Math.round(((ink >> shift) & 255) * bright) << shift;
  return (0xff000000 | channel(16) | channel(8) | channel(0)) >>> 0;
}

export function mixFormColour(lightByForm: Float64Array, totalLight: number, strength: number) {
  const bright = DIMMEST + (1 - DIMMEST) * strength;
  if (!(totalLight > 0)) return packFormColour(0, strength);
  let r = 0, g = 0, b = 0;
  for (let f = 0; f < KIND_COUNT; f++) {
    const share = lightByForm[f]! / totalLight;
    if (!(share > 0)) continue;
    const ink = FORM_COLOURS[f]!;
    r += ((ink >> 0) & 255) * share;
    g += ((ink >> 8) & 255) * share;
    b += ((ink >> 16) & 255) * share;
  }
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(v * bright)));
  return (0xff000000 | (ch(b) << 16) | (ch(g) << 8) | ch(r)) >>> 0;
}
