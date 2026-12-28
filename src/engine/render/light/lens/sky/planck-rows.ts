import type { Bands } from '../../../../../core/physics/light/bands';
import { radiance } from '../../../../../core/physics/light/planck';

export const HEATS = 2048, HEAT_FROM = 300, HEAT_SPAN = 1e6;
export const sum = (bands: Bands, c: number, T: number) => bands.channels[c]!.reduce((a, [um, w]) => a + w * radiance(T, um, bands.z), 0);
export function planckRows(bands: Bands): Float32Array<ArrayBuffer> {
  const out = new Float32Array(4 * HEATS);
  for (let i = 0; i < HEATS; i++) for (let c = 0; c < 3; c++) out[4 * i + c] = Math.log(Math.max(sum(bands, c, HEAT_FROM * HEAT_SPAN ** (i / (HEATS - 1))), 1e-37));
  return out;
}
