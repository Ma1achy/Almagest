import { MINERAL_UM, intimateSent, type Mineral, type MineralShares } from '../../../../core/physics/matter/substances/tables/minerals/light';
import { crustOf } from './crust';
import type { Inventory } from '../../../../universe/elements';
import { eye, VISIBLE } from '../../../../core/physics/light/filters/visible';
export { eye, VISIBLE };

export type RGB = [number, number, number];
export const VISIBLE_BANDS = VISIBLE.length, EYE_WEIGHTS = eye(() => 1);
export const toRgb = (f: (um: number) => number): RGB => { const o: RGB = [0, 0, 0]; for (let j = 0; j < 3; j++) for (let i = 0; i < VISIBLE_BANDS; i++) o[j]! += EYE_WEIGHTS[j * VISIBLE_BANDS + i]! * f(VISIBLE[i]!); return o.map(v => Math.max(v, 0.0005)) as RGB; };
const spectra = new WeakMap<readonly number[], readonly number[]>();
export const spectrumOf = (colour: readonly number[]) => spectra.get(colour);
export function blend(of: MineralShares, size = 1): RGB {
  const colour = toRgb(um => intimateSent(of, um, size));
  spectra.set(colour, MINERAL_UM.map(um => intimateSent(of, um, size)));
  return colour;
}

export function parentRock(crust: Inventory | undefined, stone: Partial<Record<Mineral, number>>) {
  const rock = crust && crustOf(crust);
  return blend(rock ? rock.minerals : stone, 1.6);
}
