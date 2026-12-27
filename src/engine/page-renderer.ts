import type { CameraGeometryPolicy, CameraState } from '../core/camera';
import type { BareRenderer } from './bare';
import type { BodyScene } from './body/scene';
import type { SessionLinearTap } from './camera/observe/stages';
import type { DrawnStage } from './drawn/stage';
import type { GpuContext } from './gpu/context';
import type { Part } from './gpu/losses';
import type { PointSourceBuffer } from './point-source-buffer.gpu';
import type { Near } from './solid/near';
import type { Things } from './things';
import type { probe, readStats, TreePicture } from './volume/scene-look';
import type { ClusterNebulaAnchor, GalaxyStructureContext } from '../makers/galaxy/subsystems/disc-pattern';
import type { ObsState, OctreeChannel, ProceduralGalaxyParams } from '../makers/galaxy/types';

type MarchStats = Awaited<ReturnType<typeof readStats>> & { cpuMissed: number; trouble: string | null; galaxies: number };

export interface PageRenderer {
  marchShare: number;
  readonly filmReading: string | undefined;
  readonly bodies: BodyScene | null;
  readonly bare: boolean;
  probeOctree(eye: [number, number, number], dir: [number, number, number], pix: number): ReturnType<typeof probe>;
  readonly gpu: GpuContext;
  getDebugOctree(channel: OctreeChannel): (TreePicture & { rootLevel: number }) | undefined;
  readonly things: Things;
  askFor(...parts: Part[]): void;
  sceneState(params: ProceduralGalaxyParams): 'shown' | 'none' | 'made';
  readonly ready: boolean;
  isGpuQueueSaturated(edit?: boolean): boolean;
  renderFilmPreview(params: ProceduralGalaxyParams, camera: CameraState, obs: ObsState): Promise<{ width: number; height: number; pixels: Uint8ClampedArray<ArrayBuffer>; cpuMs: number; }>;
  readFilmTap(): Promise<{ width: number; height: number; stride: number; data: Float32Array<ArrayBuffer>; }>;
  renderSceneLinearReadback(params: ProceduralGalaxyParams, camera: CameraState, obs: ObsState, stage?: SessionLinearTap, geometryPolicy?: CameraGeometryPolicy, points?: PointSourceBuffer): Promise<Float32Array<ArrayBufferLike>>;
  readonly drawing: DrawnStage | null;
  readonly telemetry: GpuContext['telemetry'] & { renderScale: number; requestedStars: number; actualStars: number; catalogueReduced: boolean };
  readonly flat: BareRenderer | undefined;
  readonly solids: Near | null;
  getStructureAnchors(): readonly ClusterNebulaAnchor[];
  readonly structure: GalaxyStructureContext | null;
  prepareBodies(): void;
  marchReport(draw?: () => Promise<unknown>): Promise<MarchStats | null>;
  heldStars(): Iterable<Float32Array>;
}
