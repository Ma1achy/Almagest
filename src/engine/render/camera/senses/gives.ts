import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import type { Answer } from '../../../../universe/address/faces';
import type { Bands8 } from '../../../../makers/shared/sound/wave/bands';
import type { Pictures, View } from './picture';

export type Sense = 'echo' | 'warmth' | 'laser';
export interface SenseRange { readonly reachM: number; readonly cellM: number; readonly heightM: number }
export interface Sensed {
  readonly atM: Vec3;
  readonly what: string;
  readonly value: number;
  readonly unit: 'm' | 'W/m²' | 'share';
  readonly delayS: number;
  readonly returnedByBand?: Bands8;
}
export interface Senses {
  along(sense: Sense, fromM: Vec3, direction: Vec3, range: SenseRange): Promise<Answer<Sensed | null>>;
  picture(view: View): Promise<Answer<Pictures>>;
}

declare module '../../../../universe/address/faces' {
  interface Faces { readonly senses: Face<Senses> }
}
