import type { CameraState, FlightFrames } from '../core/camera';
import type { MapNote } from '../kinds/planet/living/relief';
import type { CameraStarfieldStats, OctreeCellDebugBox } from '../makers/galaxy/subsystems/camera-starfield';
import type { GalaxyStructureContext } from '../makers/galaxy/subsystems/galaxy-field';
import type { DebugOverlayConfig, ProceduralGalaxyParams } from '../makers/galaxy/types';
import type { BodyScene } from './body/scene';
import type { GroundDelivery } from './flat-ground';
import type { FlatEdits } from './flat-rows';
import type { BitmapFont, FlatSpace } from './flat-scene';
import type { FlatItems } from './flat-things';
import type { VtDebugNode } from './volume/scene';

export interface BareRequest {
  epoch: number;
  viewChanged: boolean;
  params?: ProceduralGalaxyParams;
  font?: BitmapFont;
  camera: CameraState;
  frames: FlightFrames;
  debug: DebugOverlayConfig;
  empty: boolean;
  catalogue?: Float64Array;
  bodies?: BodyScene | null;
  items?: FlatItems;
}
export interface BareAnswer {
  spaces: FlatSpace[];
  edits: (FlatEdits | undefined)[];
  stars?: CameraStarfieldStats;
  boxes?: readonly OctreeCellDebugBox[];
  nodes?: VtDebugNode[];
  rootLevel: number;
  structure?: GalaxyStructureContext;
  base?: Float32Array;
  dynamic?: Float32Array;
  visited: number;
  galaxies: number;
  patches: number;
  things: number;
  late: number;
  error: string;
  workerMs: number;
}
export type BareMessage = BareAnswer | { wake: true; page?: GroundDelivery; map?: MapNote };
