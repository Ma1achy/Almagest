import * as det from '../../../../../../core/math/det';
import { params as p } from '../../data/params';
import { normalise } from './azimuth';

const molecular = (x: number) => { const q = x > 0 ? det.pow(x, SHIELD_INDEX) : 0; return q / (1 + q); };
/**
 * H2 / HI grows as (column / shielding column)^1.3: simulations that follow
 * the H2 chemistry (Gnedin & Draine 2014 arXiv:1406.4129, eq. 9:
 * 1 + 0.7 s^0.5 / (1 + s), s = (0.001 + 0.1 U)^0.7, which is 1.26 at the
 * Sun's ultraviolet field and 1.35 at ten times it). Fitted at 0.5 kpc
 * and coarser; its use on 0.1 kpc cells is an assumption.
 */
export const shielding = { SHIELD_INDEX: 1.3, SHIELD_STEPS: 8 } as const;
export const { SHIELD_INDEX } = shielding;
const { SHIELD_STEPS } = shielding;
function equalColumn(total: Float64Array, ratio: number) {
  let log = det.log(total.reduce((a, x) => a + x, 0) / total.length) - det.log(ratio) / SHIELD_INDEX;
  for (let k = 0; k < SHIELD_STEPS; k++) {
    const scale = det.exp(-log);
    let dense = 0, rest = 0, slope = 0;
    for (const x of total) { const f = molecular(x * scale); dense += x * f; rest += x * (1 - f); slope += x * f * (1 - f); }
    if (!(dense > 0 && rest > 0)) break;
    log += (det.log(dense / rest) - det.log(ratio)) / (SHIELD_INDEX * slope * (1 / dense + 1 / rest));
  }
  return det.exp(log);
}
export function shield(HI: Float64Array, H2: Float64Array, hi: number, h2: number) {
  if (!(hi > 0 && h2 > 0)) return 0;
  const total = HI.map((x, i) => hi * x + h2 * H2[i]!), column = equalColumn(total, h2 / hi);
  for (const [i, x] of total.entries()) {
    const f = molecular(x / column);
    H2[i] = x * f / h2;
    HI[i] = x * (1 - f) / hi;
  }
  normalise(HI);
  normalise(H2);
  return column;
}
export function cloudShare(H2: Float64Array) {
  const column = equalColumn(H2, (1 - p.diffuseH2) / p.diffuseH2), out = H2.map((x) => x * molecular(x / column));
  normalise(out);
  return out;
}
