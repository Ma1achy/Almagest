import { unhandled, type Result } from '../../core/result';
import type { Vec3 } from '../../core/physics/frames/coordinates';
import type { Common } from '../common';
import type { Moment } from '../time/clock';
import type { PlaceKey, WHOLE_UNIVERSE } from './place-key';

// source: OURS, the name of the edits of a place that has none
export const AS_MADE = 'as made';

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

const isString = (value: unknown): value is string => typeof value === 'string';

export function asAnswerFault(value: object): AnswerFault | undefined {
  if (!('kind' in value) || !isString(value.kind)) return undefined;
  switch (value.kind) {
    case 'not-in-yet':
      return 'face' in value && isString(value.face) && 'asker' in value && isString(value.asker)
        ? { kind: 'not-in-yet', face: value.face, asker: value.asker } : undefined;
    case 'off':
      return 'face' in value && isString(value.face) && 'giver' in value && isString(value.giver)
        ? { kind: 'off', face: value.face, giver: value.giver } : undefined;
    case 'circle':
      return 'path' in value && Array.isArray(value.path) && value.path.every(isString)
        ? { kind: 'circle', path: value.path } : undefined;
    case 'not-loaded':
      return 'face' in value && isString(value.face) && 'why' in value && isString(value.why)
        ? { kind: 'not-loaded', face: value.face, why: value.why } : undefined;
    case 'part-not-in-yet':
      return 'what' in value && isString(value.what)
        ? { kind: 'part-not-in-yet', what: value.what } : undefined;
    case 'nothing-there':
      return 'address' in value && isString(value.address) && 'what' in value && isString(value.what)
        ? { kind: 'nothing-there', address: value.address, what: value.what } : undefined;
    case 'outside-law':
      return 'law' in value && isString(value.law) && 'says' in value && isString(value.says)
        ? { kind: 'outside-law', law: value.law, says: value.says } : undefined;
    default: return undefined;
  }
}

export function sayFault(fault: AnswerFault): string {
  switch (fault.kind) {
    case 'not-in-yet': return `Not in yet: ${fault.face}, which ${fault.asker} reads`;
    case 'off': return `${fault.giver} is off in this universe, so there is no ${fault.face}`;
    case 'circle': return 'These read each other: ' + fault.path.join(', ');
    case 'not-loaded': return `${fault.face} did not load: ${fault.why}`;
    case 'part-not-in-yet': return `Not in yet: ${fault.what}`;
    case 'nothing-there': return `There is no ${fault.what} at ${fault.address}`;
    case 'outside-law': return `${fault.law}: ${fault.says}`;
    default: return unhandled(fault);
  }
}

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
