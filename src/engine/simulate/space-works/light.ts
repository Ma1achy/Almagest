import { openLight } from '../../../makers/shared/light/sources/open';
import type { Take, UniverseAsked } from '../../../universe/address/faces';

export const openWorkedLight = (take: Take, universe: UniverseAsked) => openLight(take, universe, true);
