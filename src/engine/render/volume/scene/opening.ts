import { smoothstep01 } from '../../../../core/math/smooth';
import type { Pixels, UnitInterval } from '../../../../core/units';
import { OPEN_PX } from '../../level/galaxies';

// source: OURS, half as wide again as where a galaxy opens: its dot has given all its light to its map by then
const OPENED_PX = 1.5 * OPEN_PX;

export const ownShare = (radiusPx: Pixels, come: UnitInterval): UnitInterval => smoothstep01(OPEN_PX, OPENED_PX, radiusPx) * smoothstep01(0, 1, come);
