import type { Result } from '../../core/result';
import type { Vec3 } from '../../core/physics/frames/coordinates';
import type { Common } from '../common';
import type { Moment } from '../time/clock';
import type { PlaceKey, WHOLE_UNIVERSE } from './place-key';

export interface Faces {}
export type FaceName = keyof Faces;
export type FaceFault =
  | { readonly kind: 'not-in-yet'; readonly face: string; readonly asker: string }
  | { readonly kind: 'off'; readonly face: string; readonly giver: string }
  | { readonly kind: 'circle'; readonly path: readonly string[] }
  | { readonly kind: 'not-loaded'; readonly face: string; readonly why: string };
export type AnswerFault = FaceFault
  | { readonly kind: 'part-not-in-yet'; readonly what: string }
  | { readonly kind: 'nothing-there'; readonly address: string; readonly what: string }
  | { readonly kind: 'outside-law'; readonly law: string; readonly says: string };
export type Answer<T> = Result<T, AnswerFault>;

export interface PlaceAsked { readonly address: PlaceKey | typeof WHOLE_UNIVERSE; readonly moment: Moment }
export type TurningUnit = Vec3;
export interface Spot { readonly direction: TurningUnit; readonly heightM?: number; readonly cellM: number }
export interface Box { readonly leastM: Vec3; readonly mostM: Vec3 }
export interface Face<T> {
  of(asked: PlaceAsked): Promise<Answer<T>>;
  moved?(hear: (addresses: readonly string[]) => void): () => void;
}

export interface UniverseAsked { readonly seed: number; readonly how: Common }
export type Take = <F extends FaceName>(face: F) => Promise<Result<Faces[F], FaceFault>>;
