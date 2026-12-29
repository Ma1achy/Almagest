import type { Common } from '../common';

export type GalaxyCauses = Pick<Common, 'mergers' | 'gas' | 'cooling'>;
export function galaxiesOf({ mergers, gas, cooling }: GalaxyCauses): GalaxyCauses | undefined {
  return mergers === undefined && gas === undefined && cooling === undefined ? undefined : { mergers, gas, cooling };
}
