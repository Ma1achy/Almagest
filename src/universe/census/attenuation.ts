// source: integral of mixed slab (1-exp(-t))/t at t = central depth * exp(-R/gasScale) / cos(i),
// weighted by R exp(-R/discScale) dR and uniform cos(i). Substituting cos(i) = u² resolves edge-on rays.
import * as det from '../../core/math/det';
export const GAS_TO_DISC = 1.25;
const STEPS = 128, LOG_RANGE = 24;
const transmission = new Float64Array(2 * LOG_RANGE * STEPS + 1);
function integrated(i: number) {
  if (transmission[i]) return transmission[i]!;
  const depth = det.exp(i / STEPS - LOG_RANGE);
  let total = 0;
  for (let j = 0; j < 128; j++) {
    const inner = j / 4, outer = inner + .25;
    const weight = (1 + inner) * det.exp(-inner) - (1 + outer) * det.exp(-outer);
    const local = depth * det.exp(-(inner + outer) / (2 * GAS_TO_DISC));
    for (let k = 0; k < 32; k++) {
      const u = (k + .5) / 32, t = local / (u * u);
      total -= weight * (2 * u / 32) * det.expm1(-t) / t;
    }
  }
  return transmission[i] = total;
}

export function discTransmission(centralDepth: number) {
  if (!centralDepth) return 1;
  const at = (det.log(centralDepth) + LOG_RANGE) * STEPS;
  if (at <= 0) return 1;
  if (at >= transmission.length - 1) return 0;
  const i = Math.floor(at);
  const lo = integrated(i);
  return lo + (at - i) * (integrated(i + 1) - lo);
}
