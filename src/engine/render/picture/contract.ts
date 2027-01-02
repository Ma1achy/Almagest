import { broken } from '../../../core/result';
import type { Vector3 } from '../../../core/math/vec';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import type { Bands } from '../../../core/physics/light/emission/bands';
import type { Answer } from '../../../universe/address/faces';
import { encodeWithin, type WithinHit } from '../light/within/hit';
import type { Channels } from './bands';
import type { VolumeBlock } from './volume-store';
import type { WebBands } from '../web/spectrum';

export const SURFACE_HIT_FLOATS = 20;

export interface Projection {
  readonly width: number;
  readonly height: number;
  readonly focalPx: number;
}

export interface Bounds {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

export type SurfaceShape =
  | { readonly type: 'hit'; readonly distanceM: number; readonly bounds?: Bounds }
  | { readonly type: 'sphere'; readonly centreM: Vector3; readonly radiusM: number; readonly sunDir?: Vector3; readonly albedoScale?: number }
  | { readonly type: 'triangle'; readonly aM: Vector3; readonly bM: Vector3; readonly cM: Vector3 };

export interface SurfaceGiver {
  readonly kind: 'surface';
  readonly address: string;
  readonly emitterId?: number;
  readonly shape: SurfaceShape;
  readonly emittedWm2Sr: Vec3;
  readonly reflectedWm2Sr: Vec3;
  readonly transmission: Vec3;
  readonly normal?: Vector3;
  readonly motionPx?: readonly [number, number];
}

export type VolumeShape =
  | { readonly type: 'box'; readonly frame: number; readonly least: Vector3; readonly edge: number; readonly unitM: number; readonly most?: Vector3; readonly frameLocal?: boolean }
  | { readonly type: 'sphere'; readonly centreM: Vector3; readonly radiusM: number }
  | { readonly type: 'slab'; readonly fromM: number; readonly toM: number; readonly bounds?: Bounds };

export interface VolumeGiver {
  readonly kind: 'volume';
  readonly address: string;
  readonly emitterId?: number;
  readonly shape: VolumeShape;
  readonly emissionWm3Sr: Vec3;
  readonly extinctionPerM: Vec3;
  readonly scatteringWm3Sr: Vec3;
  readonly scatteringPerM?: Vec3;
  readonly asymmetryG?: number;
  readonly motionPx?: readonly [number, number];
}

export interface PointGiver {
  readonly kind: 'point';
  readonly address: string;
  readonly emitterId?: number;
  readonly centreM: Vector3;
  readonly radiusM: number;
  readonly irradianceWm2: Vec3;
  readonly transparent?: boolean;
  readonly lampOnly?: boolean;
  readonly motionPx?: readonly [number, number];
}

export interface FramePointGiver {
  readonly kind: 'frame-point';
  readonly address: string;
  readonly emitterId?: number;
  readonly frame: number;
  readonly position: Vector3;
  readonly unitM: number;
  readonly radiusM: number;
  readonly powerW: Vec3;
  readonly transparent?: boolean;
  readonly volumeWhenResolved?: boolean;
  readonly perSr?: number;
  readonly motionPx?: readonly [number, number];
}

export interface PackedFramePointBatch {
  readonly count: number;
  readonly data: Float32Array;
  readonly hasOpaque: boolean;
  readonly generalCandidates: number;
  readonly key?: string;
  readonly id?: object;
  readonly edits?: RowEdits;
}

export const FRAME_POINT_WORDS = 12;
export const WEB_POINT_FLAG = 32;

export interface WebLightUpdate {
  readonly revision: number;
  readonly generalCandidates: number;
  readonly count?: number;
  readonly rows?: Float32Array<ArrayBuffer>;
  readonly runs?: readonly RowRun[];
  readonly bands?: WebBands;
}

export interface RowRun { readonly first: number; readonly count: number }

export interface RowEdits { readonly since: number; readonly turn: number; readonly runs: readonly (RowRun & { readonly turn: number })[] }

export interface PackedWebLight extends PackedFramePointBatch {
  readonly revision: number;
  readonly bands: WebBands;
}

export interface CustomVolumeGiver {
  readonly kind: 'custom-volume';
  readonly address: string;
  readonly emitterId?: number;
  readonly frame: number;
  readonly least: Vector3;
  readonly edge: number;
  readonly unitM: number;
  readonly hookId: number;
  readonly params: readonly [number, number, number, number];
  readonly more?: readonly [number, number, number, number];
  readonly blocks?: readonly VolumeBlock[];
  // source: OURS, where this volume changes the surface hits change too, and its rays are renewed by those
  readonly bySurface?: true;
  readonly kept?: readonly VolumeBlock[];
  readonly beside?: VolumeBlock;
  readonly inside?: readonly { readonly key: string; readonly at: Vector3; readonly radius: number }[];
  rows?(first: (key: string) => number | undefined): VolumeBlock;
}

export interface VolumeMeasure {
  readonly modules: readonly string[];
  readonly piece: string;
  readonly pieces: number;
  readonly groups: number;
  readonly raysEach: number;
  readonly sum: string;
  readonly blend: string;
  readonly answerFloat: number;
  readonly knownFloat: number;
}

export type Space = 'deep' | 'body';

export interface FillStep { readonly entry: string; readonly first: number; readonly order: number; readonly groups: number }

export interface VolumeFill {
  readonly modules: readonly string[];
  readonly workBytes: number;
  readonly steps: readonly FillStep[];
  readonly bandsFrom: number;
}

export interface VolumeShaderPart {
  readonly id: string;
  readonly space: Space;
  readonly hookId: number;
  readonly modules: readonly string[];
  readonly spanFn: string;
  readonly goFn: string;
  readonly peakFn?: string;
  readonly beginFn: string;
  readonly readingFn: string;
  readonly measure?: VolumeMeasure;
  readonly fill?: VolumeFill;
}

export type Clouded = 'cloudless' | 'steamy' | 'clouded';
export interface BodyShaderPart extends VolumeShaderPart {
  readonly space: 'body';
  readonly cloudless?: VolumeShaderPart & { readonly space: 'body' };
  readonly steamy?: VolumeShaderPart & { readonly space: 'body' };
}

export interface FarLightGiver {
  readonly kind: 'far';
  readonly address: string;
  readonly radianceWm2Sr: Vec3;
}

export interface LampGiver {
  readonly address: string;
  readonly emitterId?: number;
  readonly positionM?: Vector3;
  readonly direction?: Vector3;
  readonly powerW?: Vec3;
  readonly irradianceWm2?: Vec3;
}

export type LightGiver =
  | SurfaceGiver
  | VolumeGiver
  | PointGiver
  | FramePointGiver
  | CustomVolumeGiver
  | FarLightGiver;

export interface SurfaceHitSample {
  readonly within?: WithinHit;
  readonly distanceM: number;
  readonly normal?: Vector3;
  readonly emittedWm2Sr: Vec3;
  readonly reflectedWm2Sr: Vec3;
  readonly transmission: Vec3;
  readonly emitterId?: number;
  readonly motionPx?: readonly [number, number];
}

export interface SurfaceHitGrid {
  readonly width: number;
  readonly height: number;
  readonly data: Float32Array;
  readonly strideFloats?: 16 | 20;
}

export function createSurfaceHitGrid(width: number, height: number): SurfaceHitGrid {
  return { width, height, strideFloats: SURFACE_HIT_FLOATS, data: new Float32Array(width * height * SURFACE_HIT_FLOATS) };
}

export function writeSurfaceHit(grid: SurfaceHitGrid, x: number, y: number, hit: SurfaceHitSample): void {
  if (x < 0 || y < 0 || x >= grid.width || y >= grid.height) return;
  const stride = grid.strideFloats ?? SURFACE_HIT_FLOATS;
  const base = stride * (y * grid.width + x);
  const f = grid.data;
  const u = new Uint32Array(f.buffer, f.byteOffset, f.length);
  if (hit.within && (stride !== SURFACE_HIT_FLOATS || !hit.emitterId || !hit.normal)) {
    return broken('Write scattering hits with a surface ID and normal into the 20-word grid.');
  }
  const within = hit.within && encodeWithin(hit.within, hit.reflectedWm2Sr);
  const flags = (within?.flags ?? 0) | (hit.motionPx ? 1 : 0) | (hit.normal ? 2 : 0);
  f[base] = hit.distanceM;
  f[base + 1] = hit.motionPx?.[0] ?? 0;
  f[base + 2] = hit.motionPx?.[1] ?? 0;
  u[base + 3] = (hit.emitterId ?? 0) >>> 0;
  if (stride === 20) {
    f[base + 4] = hit.normal?.[0] ?? 0;
    f[base + 5] = hit.normal?.[1] ?? 0;
    f[base + 6] = hit.normal?.[2] ?? 0;
    u[base + 7] = flags >>> 0;
    f[base + 8] = hit.emittedWm2Sr[0]!;
    f[base + 9] = hit.emittedWm2Sr[1]!;
    f[base + 10] = hit.emittedWm2Sr[2]!;
    u[base + 11] = within?.redGreen ?? 0;
    f[base + 12] = hit.reflectedWm2Sr[0]!;
    f[base + 13] = hit.reflectedWm2Sr[1]!;
    f[base + 14] = hit.reflectedWm2Sr[2]!;
    u[base + 15] = within?.bluePitch ?? 0;
    f[base + 16] = hit.transmission[0]!;
    f[base + 17] = hit.transmission[1]!;
    f[base + 18] = hit.transmission[2]!;
    f[base + 19] = within?.thicknessM ?? 0;
  } else {
    f[base + 4] = hit.emittedWm2Sr[0]!;
    f[base + 5] = hit.emittedWm2Sr[1]!;
    f[base + 6] = hit.emittedWm2Sr[2]!;
    u[base + 7] = flags >>> 0;
    f[base + 8] = hit.reflectedWm2Sr[0]!;
    f[base + 9] = hit.reflectedWm2Sr[1]!;
    f[base + 10] = hit.reflectedWm2Sr[2]!;
    f[base + 11] = 0;
    f[base + 12] = hit.transmission[0]!;
    f[base + 13] = hit.transmission[1]!;
    f[base + 14] = hit.transmission[2]!;
    f[base + 15] = 0;
  }
}

export interface MeterRecord {
  readonly whiteQuantile: number;
  readonly midQuantile: number;
  readonly latitudeStops: number;
}

export interface NeutralFilmRecord {
  readonly grey: number;
  readonly contrast: number;
  readonly latitude: number;
  readonly toe: number;
}

export interface Exposure {
  readonly gain: number;
  readonly referenceWm2Sr?: number;
  readonly meter?: MeterRecord;
}

export interface CameraChain<Optical, Signal, Developed, Scene = unknown, Output = Uint8Array<ArrayBuffer>> {
  optics(scene: Scene): Answer<Optical>;
  sensor(image: Optical, exposure: Exposure): Answer<Signal>;
  film(signal: Signal): Answer<Developed>;
  look(image: Developed): Answer<Output>;
}

export interface LateBody { readonly address: string; readonly what: string; readonly waitsFor: readonly string[] }

export class LightScene {
  readonly surfaces: SurfaceGiver[] = [];
  readonly volumes: VolumeGiver[] = [];
  readonly points: PointGiver[] = [];
  readonly framePoints: FramePointGiver[] = [];
  readonly framePointBatches: PackedFramePointBatch[] = [];
  webLight?: PackedWebLight;
  readonly customVolumes: CustomVolumeGiver[] = [];
  readonly far: FarLightGiver[] = [];
  readonly lamps: LampGiver[] = [];
  surfaceHits?: SurfaceHitGrid;
  // source: OURS, whom the chip itself lays as hits: their own points are not counted beside them
  readonly hitEmitters = new Set<number>();
  // source: OURS, whom a ball or its own ground stands for wherever they are as wide as a pixel: there they have no point of light at all
  readonly solidEmitters = new Set<number>();
  readonly late: LateBody[] = [];
  standing?: (hookId: number, address: string) => CustomVolumeGiver | undefined;
  cloudsShown?: (frame: number) => number;
  // source: Born and Wolf, no mirror and no lens shows a source brighter than it is: the brightest disc that lights the bodies here, in the fullest band
  brightestWm2Sr = 0;
  private readonly ids = new Map<string, number>();

  constructor(readonly view: Projection, readonly bands: Bands, readonly channels: Channels) {}

  emitterId(address: string): number {
    let id = this.ids.get(address);
    if (id === undefined) {
      id = this.ids.size + 1;
      this.ids.set(address, id);
    }
    return id;
  }

  // source: OURS, a body whose next blocks are not there yet stands as it stood in the table before, and holds up nothing but itself
  comesLate(hookId: number, body: LateBody): void {
    this.late.push(body);
    const before = this.standing?.(hookId, body.address);
    if (before) this.customVolumes.push(before);
  }

  add(giver: LightGiver): void {
    switch (giver.kind) {
      case 'surface': this.surfaces.push(giver); break;
      case 'volume': this.volumes.push(giver); break;
      case 'point': this.points.push(giver); break;
      case 'frame-point': this.framePoints.push(giver); break;
      case 'custom-volume': this.customVolumes.push(giver); break;
      case 'far': this.far.push(giver); break;
    }
  }

  addFramePointBatch(batch: PackedFramePointBatch): void {
    if (batch.count > 0) this.framePointBatches.push(batch);
  }

  addLamp(lamp: LampGiver): void {
    this.lamps.push(lamp);
  }
}
