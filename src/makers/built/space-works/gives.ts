import type { StarSystem } from '../../../universe/systems/record';
import type { SystemSpaceWorks } from './levels';

import type { Answer } from '../../../universe/address/faces';
import type { ShipFlight, ShipNeed } from './ship';
import type { WorksLight } from './light';

export interface Works extends SystemSpaceWorks {
  readonly system: StarSystem;
  readonly light: WorksLight;
  ship(need: ShipNeed): Promise<Answer<ShipFlight>>;
}

declare module '../../../universe/address/faces' {
  interface Faces { readonly works: Face<Works> }
}
