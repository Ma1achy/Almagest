import { type Page, shareOf } from './page';
import { STORE } from '../../../../core/math/geometry/cube';
import { PAINTED } from '../../../../makers/land/planet-sites/made/placed';

export const SOILS = 8;
export function mixOf(page: Page): Float32Array {
  const o = new Float32Array(SOILS), n = STORE / 8;
  for (let a = 0; a < 64; a++) {
    const k = Math.floor((a >> 3) * n + n / 2) * STORE + Math.floor((a & 7) * n + n / 2);
    if (page.names[0] === PAINTED) { for (let c = 0; c < 3; c++) o[c]! += (page.share[4 * k + c]! / 255) ** 2 / 64; continue; }
    let rest = 1; page.names.forEach((q, c) => { const v = shareOf(page, k, c); o[q]! += v / 64; rest -= v; });
    page.rest.forEach((v, q) => { o[q]! += Math.max(rest, 0) * v / 64; });
  }
  return o;
}
