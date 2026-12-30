import type { Vector3 } from '../../../core/math/vec';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import type { Bands } from '../../../core/physics/light/emission/bands';
import type { Answer } from '../../../universe/address/faces';
import type { LitBrick } from '../volume/clouds/samples';
import type { Channels } from './bands';
import type { RingPlace, RingSheet } from './ring';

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
  readonly motionPx?: readonly [number, number];
}

export type VolumeShape =
  | { readonly type: 'box'; readonly frame: number; readonly least: Vector3; readonly edge: number; readonly unitM: number; readonly most?: Vector3 }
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

export interface CloudBrickGiver {
  readonly kind: 'cloud';
  readonly address: string;
  readonly emitterId?: number;
  readonly frame: number;
  readonly brick: LitBrick;
}

export interface AtmosphereGiver {
  readonly kind: 'atmosphere';
  readonly address: string;
  readonly emitterId?: number;
  readonly centreM: Vector3;
  readonly radiusM: number;
  readonly scaleM: number;
  readonly topM?: number;
  readonly sunDir: Vector3;
  readonly sunFluxWm2: Vec3;
  readonly verticalTransmission: Vec3;
  readonly verticalScatter: Vec3;
  readonly asymmetryG: number;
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
  readonly ringShade?: number;
}

export interface RingGiver extends RingPlace {
  readonly kind: 'ring';
  readonly address: string;
  readonly emitterId?: number;
  readonly sheet: RingSheet;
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
  | CloudBrickGiver
  | AtmosphereGiver
  | PointGiver
  | FarLightGiver
  | RingGiver;

export interface SurfaceHitGrid {
  readonly width: number;
  readonly height: number;
  readonly data: Float32Array;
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

export class LightScene {
  readonly surfaces: SurfaceGiver[] = [];
  readonly volumes: VolumeGiver[] = [];
  readonly clouds: CloudBrickGiver[] = [];
  readonly atmospheres: AtmosphereGiver[] = [];
  readonly points: PointGiver[] = [];
  readonly rings: RingGiver[] = [];
  readonly far: FarLightGiver[] = [];
  readonly lamps: LampGiver[] = [];
  surfaceHits?: SurfaceHitGrid;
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

  add(giver: LightGiver): void {
    switch (giver.kind) {
      case 'surface': this.surfaces.push(giver); break;
      case 'volume': this.volumes.push(giver); break;
      case 'cloud': this.clouds.push(giver); break;
      case 'atmosphere': this.atmospheres.push(giver); break;
      case 'point': this.points.push(giver); break;
      case 'far': this.far.push(giver); break;
      case 'ring': this.rings.push(giver); break;
    }
  }

  addLamp(lamp: LampGiver): void {
    this.lamps.push(lamp);
  }
}
