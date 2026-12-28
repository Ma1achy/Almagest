import type { CameraState } from '../flight/state';
import { eyeNearby } from '../grid';
import type { ProceduralGalaxyParams } from '../../../../makers/cosmos/galaxy/types';
import type { ObsState } from '../../../../makers/cosmos/galaxy/obs';
import { heatObs } from './heat';
import { nightObs } from './night/palette';

export const seenObs = (p: ProceduralGalaxyParams, c: CameraState, o: ObsState): ObsState =>
  nightObs(heatObs(o.redshiftZ && eyeNearby(p, c, o) ? { ...o, redshiftZ: 0 } : o));
