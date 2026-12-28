import type { Bands } from '../../../core/physics/light/emission/bands';
import { radiance } from '../../../core/physics/light/planck';

export const bandRadiance = (bands: Bands, c: number, temperatureK: number) =>
  bands.channels[c]!.reduce((sum, [um, weight]) => sum + weight * radiance(temperatureK, um, bands.z), 0);

export function planckTable(bands: Bands, steps: number, fromK: number, span: number, logFloor: number) {
  const out = new Float32Array(4 * steps);
  for (let i = 0; i < steps; i++) {
    const temperatureK = fromK * span ** (i / (steps - 1));
    for (let c = 0; c < 3; c++) out[4 * i + c] = Math.max(logFloor, Math.log(bandRadiance(bands, c, temperatureK)));
  }
  return out;
}
