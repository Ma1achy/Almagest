import type { Bands } from '../../../../../core/physics/light/emission/bands';
import { planckTable } from '../../planck-table';

export const HEATS = 2048, HEAT_FROM = 300, HEAT_SPAN = 1e6;
export function planckRows(bands: Bands): Float32Array<ArrayBuffer> {
  return planckTable(bands, HEATS, HEAT_FROM, HEAT_SPAN, Math.log(1e-37));
}
