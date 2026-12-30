import type { CosmicNumbers } from '../../core/physics/cosmology';
import type { Common } from '../common';

export type GalaxyCauses = Pick<Common, 'mergers' | 'gas' | 'cooling'> & { readonly cosmology?: CosmicNumbers };
export function galaxiesOf({ mergers, gas, cooling }: GalaxyCauses): GalaxyCauses | undefined {
  return mergers === undefined && gas === undefined && cooling === undefined ? undefined : { mergers, gas, cooling };
}
