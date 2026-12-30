import { cross, len, scale, unit, add, type Vector3 } from '../../../core/math/vec';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import type { Answer, AnswerFault, Face, Faces } from '../../../universe/address/faces';
import type { PlaceKey } from '../../../universe/address/place-key';
import type { Moment } from '../../../universe/time/clock';
import type { Life } from '../../../makers/life/biospheres/gives';
import type { Waters } from '../../../makers/land/waters/gives';
import type { Weather } from '../../../makers/land/weather/gives';
import type { Peoples } from '../../../makers/built/settlements/gives';
import type { Vehicles } from '../../../makers/built/vehicles/gives';
import type { Contact } from '../../simulate/solid/gives';
import type { SoundKind, SoundMake } from '../room/faces';

type Given<F extends keyof Faces> = Faces[F] extends Face<infer T> ? T : never;
export type Substances = Given<'substances'>;
export type Ground = Given<'ground'>;

export interface Walker {
  readonly atM: Vec3;
  readonly forward: Vec3;
  readonly up: Vec3;
  readonly speedMps: number;
}

export interface Around {
  readonly address: PlaceKey;
  readonly moment: Moment;
  readonly seed: number;
  readonly walker: Walker;
  readonly radiusM: number;
  readonly groundM: (direction: Vec3) => Answer<number>;
  readonly waters: Answer<Waters>;
  readonly weather: Answer<Weather>;
  readonly life: Answer<Life>;
  readonly ground: Answer<Ground>;
  readonly contact: Answer<Contact>;
  readonly peoples: Answer<Peoples>;
  readonly vehicles: Answer<Vehicles>;
  readonly substances: Answer<Substances>;
}

export interface Sounding {
  readonly address: string;
  readonly kind: SoundKind;
  readonly atM: Vec3;
  readonly make: SoundMake;
  readonly reachM: number;
  readonly why: string;
}
export interface Silent { readonly layer: string; readonly why: string }
export interface Layer { readonly sounding: readonly Sounding[]; readonly silent: readonly Silent[] }

export const quiet = (layer: string, why: string): Layer => ({ sounding: [], silent: [{ layer, why }] });
export const heard = (sounding: readonly Sounding[], silent: readonly Silent[] = []): Layer => ({ sounding, silent });

export function saidOf(fault: AnswerFault): string {
  switch (fault.kind) {
    case 'part-not-in-yet': return `not in yet: ${fault.what}`;
    case 'nothing-there': return `nothing there: ${fault.what}`;
    case 'outside-law': return `${fault.law}: ${fault.says}`;
    case 'not-in-yet': return `${fault.face} is not in yet`;
    case 'off': return `${fault.face} is off in this universe`;
    case 'circle': return `the faces ask in a circle: ${fault.path.join(', ')}`;
    case 'not-loaded': return `${fault.face} did not load: ${fault.why}`;
  }
}

export interface Level { readonly east: Vector3; readonly north: Vector3; readonly up: Vector3 }
export function levelAt(atM: Vec3): Level {
  const up = unit(atM), lean: Vector3 = Math.abs(up[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const east = unit(cross(lean, up));
  return { east, north: cross(up, east), up };
}
export function directionAway(here: Around, bearingRad: number, farM: number): Vector3 {
  const { east, north, up } = levelAt(here.walker.atM);
  const flat = add(scale(east, Math.sin(bearingRad) * farM), scale(north, Math.cos(bearingRad) * farM));
  return unit(add(scale(up, here.radiusM), flat));
}
export const placedM = (here: Around, direction: Vec3, heightM: number): Vector3 => scale(unit(direction), here.radiusM + heightM);
export const farM = (here: Around, atM: Vec3): number => len(add(atM, here.walker.atM, -1));

// source: an even scatter over a ring from a to b has a mean of 1 / r^2 of 2 ln(b / a) / (b^2 - a^2).
export const ringFarM = (nearM: number, outM: number): number => Math.sqrt((outM ** 2 - nearM ** 2) / (2 * Math.log(outM / nearM)));
