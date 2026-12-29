import { STORE } from '../../../../core/math/geometry/cube';
import { mix, sat } from '../../terrain/noise';
import type { Surface } from '../land/ground/skin';
import type { Page } from '../land/pack';
import { PAINTED, PAINT_UM } from '../land/paint';
import { reflectance } from '../land/spectra';
import { BRIGHT, madeList, type MadeWorld } from './index';

export function weatheredPage(page: Page, skin: Surface, made: MadeWorld, shares?: Float64Array) {
  const spectra = shares && madeList(made).map(name => PAINT_UM.map(um => reflectance(name, um)));
  page.names = [PAINTED, 0, 0, 0, 0];
  for (let k = 0; k < STORE * STORE; k++) {
    const index = (1 + Math.floor(k / STORE)) * (STORE + 2) + k % STORE + 1;
    const share = skin.share[index]!;
    for (let c = 0; c < 3; c++) {
      const base = spectra && shares
        ? spectra.reduce((total, colours, i) => total + colours[c]! * shares[k * spectra.length + i]!, 0) * BRIGHT
        : (page.share[4 * k + c]! / 255) ** 2;
      const sent = mix(base, skin.sent[3 * index + c]!, share);
      page.share[4 * k + c] = Math.round(255 * Math.sqrt(sat(sent)));
    }
    if (shares) page.state[4 * k + 3] = page.state[4 * k + 1]!;
    page.state[4 * k + 1] = Math.round(255 * skin.wet[index]! * share);
  }
}
