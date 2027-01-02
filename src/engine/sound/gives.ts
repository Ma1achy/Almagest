import type { Vec3 } from '../../core/physics/frames/coordinates';
import type { Answer, Spot } from '../../universe/address/faces';
import type { SoundWaterReading } from '../../makers/land/waters/givers';
import type { Span, Told } from '../../makers/shared/happenings/record';
import type { SoundRecord } from '../../makers/shared/sound/records/form';
import type { Bands8 } from '../../makers/shared/sound/wave/bands';
import type { Stopped } from '../simulate/solid/gives';
import type { LayeredMedium } from './medium';
import type { SoundMake } from './room/faces';
import type { SoundWorld } from './world';
import type { Around, Walker } from './around/here';
import type { MaterialRow } from '../../core/physics/matter/types';

export interface SoundSource { readonly address: string; readonly record: SoundRecord; readonly atM: Vec3; readonly powerW: number; readonly make: SoundMake }
export interface SoundSpot extends Spot { readonly areaM2?: number; readonly worldRadiusM?: number }
export interface SoundRay {
  readonly fromM: Vec3;
  readonly direction: Vec3;
  readonly reachM: number;
  readonly cellM: number;
}
export interface SoundHit extends Stopped { readonly distanceM: number }
export interface Echo { readonly hit: SoundHit; readonly delayS: number; readonly returnedByBand: Bands8 }
export interface Sound {
  readonly missing?: readonly string[];
  universe?(address: string): Promise<Answer<import('../../universe/address/faces').UniverseAsked>>;
  readonly world: Answer<SoundWorld>;
  ray(asked: SoundRay): Answer<SoundHit | null>;
  echo(asked: SoundRay, heightM: number): Answer<Echo | null>;
  medium(spot: Spot): Answer<LayeredMedium | null>;
  watersAt(spot: Spot): Answer<SoundWaterReading>;
  happenings(span: Span, kind?: string): Answer<Told>;
  sources(spot: SoundSpot, radiusM: number, most: number): Answer<readonly SoundSource[]>;
  around(walker: Walker): Promise<Answer<Around>>;
  echoOf(hit: SoundHit, asked: SoundRay, heightM: number): Answer<Echo | null>;
  matterOf(hit: SoundHit, heightM: number): Answer<MaterialRow>;
}

declare module '../../universe/address/faces' {
  interface Faces { readonly sound: Face<Sound> }
}
