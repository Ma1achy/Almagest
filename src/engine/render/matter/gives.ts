import type { DesignSky } from '../../../makers/shared/light/sources/design';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import type { Cause, MaterialRow } from '../../../core/physics/matter/types';
import type { TileAt } from '../../../universe/address/place-key';
import type { Answer, Spot } from '../../../universe/address/faces';

export interface GroundSamples {
  readonly relief?: Float32Array;
  readonly detailShare?: number;
  readonly datum?: import('../../../makers/land/planet-sites/land/ground/datum').Datum;
  readonly rows?: Uint32Array;
  readonly missing?: string;
  readonly tile: TileAt;
  readonly above?: TileAt;
  readonly radiusM: number;
  readonly pointsM: readonly Vec3[];
  readonly law?: string;
  readonly painted?: true;
  readonly names: readonly string[];
  readonly shares: Float32Array;
}

export interface GroundSky {
  horizonSine(sun: Vec3): number;
  readonly returns: readonly { triangle: number; share: number }[];
}

export interface SurfaceHere {
  readonly page?: GroundSamples;
  readonly triangle?: number;
  readonly groundFields?: {
    shares: Record<string, number>;
    wet: number;
    kelvin?: number;
    pebbles: number;
    water: number;
  };
  readonly sky?: GroundSky;
  readonly source?: 'ground' | 'substance' | 'recipe';
  readonly weather?: { wet: number; kelvin: number };
  readonly waterReturn?: readonly [number, number, number];
  readonly stuffId: string;
  readonly normal: Vec3;
  readonly roughness: number;
  readonly coveredM: number;
  readonly cause?: Cause;
  readonly pointM?: Vec3;
  readonly heightM?: number;
  readonly placement?: { index: number; reason: string };
  readonly recipe?: MaterialRow;
}
export interface PictureOf {
  rockAt?(spot: Spot): Promise<Answer<import('../../../makers/land/terrain/rock-look/records').RockFaceRecord>>;
  readonly design?: DesignSky;
  palette?(names: readonly string[]): Answer<{ rows: readonly (MaterialRow | null)[]; age: number }>;
  surface(spot: Spot, page?: GroundSamples): Answer<SurfaceHere>;
  // source: OURS, ground that is drawn brings its own page, so its answer waits for no map of its world; ground that is read where none is drawn is made from that map
  mapSoon?(): Promise<Answer<unknown>>;
}

declare module '../../../universe/address/faces' {
  interface Faces { readonly picture: Face<PictureOf> }
}
