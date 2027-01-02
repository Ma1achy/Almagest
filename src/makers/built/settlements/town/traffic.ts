import { MOVER_SPECS, type MoverKey } from '../records';
import type { Metres } from '../units';

export function streetWidths(movers: readonly MoverKey[]): { readonly laneM: Metres; readonly arterialM: Metres } {
  const roads: readonly MoverKey[] = ['foot', 'pack', 'cart', 'car', 'lorry'];
  const laneM = roads.reduce((width, mover) => movers.includes(mover) ? Math.max(width, MOVER_SPECS[mover].widthM) : width,
    MOVER_SPECS.foot.widthM);
  return { laneM, arterialM: 2 * laneM };
}
