import type { ClimateSample } from './sample';
import type { ClimateSky } from '../../../universe/systems/air/climate/sky';
import type { ClimateMean } from '../weather/records';
import type { Answer, Spot } from '../../../universe/address/faces';

export interface Climate {
  readonly sky: ClimateSky;
  readonly forcing: ClimateMean;
  readonly referenceWarmthK?: number;
  readonly meanSeaLevelK?: number;
  at(spot: Spot): Answer<ClimateSample>;
  yearAt?(spot: Spot): Answer<readonly ClimateSample[]>;
  groundM?(spot: Spot): Answer<number>;
}

declare module '../../../universe/address/faces' {
  interface Faces { readonly climate: Face<Climate> }
}
