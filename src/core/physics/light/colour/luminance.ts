import { observer } from '../cie.ts';
import { planckUm } from '../planck.ts';

// source: CIE photopic luminosity, 683 lm/W, sampled at 5 nm.
const stepNm = 5;
export const photopicBands = Array.from({ length: (780 - 380) / stepNm }, (_, i) => {
  const nm = 380 + i * stepNm;
  return { um: nm / 1000, weight: observer(nm)[1] * 683 * stepNm / 1000 };
});

export function luminance(temperatureK: number): number {
  let sum = 0;
  for (const band of photopicBands) sum += band.weight * planckUm(band.um, temperatureK);
  return sum;
}
