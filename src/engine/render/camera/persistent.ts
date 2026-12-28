import type { CameraState } from './flight/state';
import type { ObsState } from '../../../makers/cosmos/galaxy/obs';
import type { ProceduralGalaxyParams } from '../../../makers/cosmos/galaxy/types';

export interface PersistentGalaxyState {
  whole?: 1;
  version:
    | 'galaxy-jepa-s0-v2'
    | 'galaxy-jepa-s0-v3'
    | 'galaxy-jepa-s0-v4'
    | 'galaxy-jepa-s0-v5';
  params: ProceduralGalaxyParams;
  camera: CameraState;
  obs: ObsState;
}
