import type { Bands } from '../../../core/physics/light/emission/bands';
import { radiance } from '../../../core/physics/light/planck';
import type { Vector3 } from '../../../core/physics/light/sunlight';

// source: cloud/ringed-giants ringmodel.py (PDS/Cassini tables)
export const LAM = [.40, .44, .48, .52, .56, .60, .64, .69] as const;
// source: CIE 1931 luminosity weights on LAM
export const BRIGHT = [0.000768386, 0.0105731, 0.0733674, 0.259362, 0.354598, 0.224445, 0.0690963, 0.00779076] as const;

export type Past = (um: number) => number;
export interface Sums { channels: readonly (readonly number[])[]; bright: readonly number[]; white: readonly number[] }
export type Sends = (star: number, eye: number, between: number, sinLatitude: number) => Vector3;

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
