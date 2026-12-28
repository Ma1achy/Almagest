import type { FrameTelemetry } from './telemetry';
import type { CameraState } from '../../../core/camera/state';
import type { PointSourceBuffer } from '../points/buffer.gpu';
import type { ProceduralGalaxyParams } from '../../../makers/galaxy/types';
import type { ObsState } from '../../../makers/galaxy/obs';

export interface PhotographFrame {
  args: [params: ProceduralGalaxyParams, camera: CameraState, obs: ObsState,
    collectDebug?: boolean, showCritCaustics?: boolean, interactiveScrub?: boolean, paramsEpoch?: number,
    points?: PointSourceBuffer, snapshot?: boolean, previousOptics?: FrameTelemetry | null, progressive?: boolean, refineOnly?: boolean];
  result?: FrameTelemetry;
}
