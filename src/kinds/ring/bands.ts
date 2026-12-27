/** Spectra known at the eight wavelengths of the old makers (systems.ts LAM), summed to the channels of the picture. */
import type { Bands } from '../../core/light/bands';
import { radiance } from '../../core/light/planck';
import { sentAt } from '../../engine/worlds/scene';
import { LAM } from './systems';
import type { Sums } from './table';

/** How bright each wavelength of sunlight looks (CIE 1931 on LAM; sums to 1). */
export const BRIGHT = [0.000768386, 0.0105731, 0.0733674, 0.259362, 0.354598, 0.224445, 0.0690963, 0.00779076] as const;
/** Past the ends of LAM a spectrum goes on as one it knows: `past(um)`, its light over that at the nearer end. */
export type Past = (um: number) => number;
/** By channel, over the light of a star of `kelvin`: how much each of LAM counts. White is 1 inside LAM. */
export function sumsOf(bands: Bands, kelvin: number, past: Past): Sums {
  const channels = [0, 1, 2].map(c => {
    const out = LAM.map(() => 0); let all = 0;
    for (const [um, w] of bands.channels[c]!) {
      const light = w * radiance(kelvin, um, bands.z), own = um / (1 + bands.z), n = LAM.length - 1; all += light;
      if (own <= LAM[0]) out[0]! += light * past(own); else if (own >= LAM[n]!) out[n]! += light * past(own);
      else { const i = LAM.findIndex(l => l > own) - 1, f = (own - LAM[i]!) / (LAM[i + 1]! - LAM[i]!); out[i]! += light * (1 - f); out[i + 1]! += light * f; }
    }
    return all ? out.map(x => x / all) : out;
  });
  return { channels, bright: BRIGHT, white: channels.map(c => c.reduce((a, b) => a + b, 0)) };
}
/** Light sent back by water ice of the rings, round numbers (PRIOR). */
const ICE = [[.2, .2], [.35, .5], [.4, .6], [.48, .78], [.55, .88], [.65, .94], [.9, .95], [1.2, .9], [1.5, .35], [2, .2], [3, .05], [5, .05]] as const;
export const pastIce: Past = um => um < LAM[0] ? sentAt(ICE, um) / sentAt(ICE, LAM[0]) : um > .69 ? sentAt(ICE, um) / sentAt(ICE, .69) : 1;
