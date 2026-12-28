import type { CameraState } from '../../../../core/camera/state';
import { eyeNearby } from '../../../../makers/galaxy/scene/units';
import type { ProceduralGalaxyParams } from '../../../../makers/galaxy/types';
import type { ObsState } from '../../../../makers/galaxy/obs';
import { heatObs } from './heat';
import { nightObs } from './night/palette';

export const seenObs = (p: ProceduralGalaxyParams, c: CameraState, o: ObsState): ObsState =>
  nightObs(heatObs(o.redshiftZ && eyeNearby(p, c, o) ? { ...o, redshiftZ: 0 } : o));
