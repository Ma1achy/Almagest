import type { GrownBody } from '../../../life/creatures/growth/types';
import type { Answer } from '../../../../universe/address/faces';

export type Role = 'field' | 'water' | 'workshop' | 'mill' | 'works' | 'orbit' | 'market' | 'road' | 'watch' | 'home' | 'child' | 'elder';
export type Doing = 'rest' | 'field' | 'water' | 'workshop' | 'mill' | 'works' | 'orbit' | 'market' | 'road' | 'watch' | 'home' | 'play' | 'learn' | 'feast';
export interface Garment { readonly stuff: string; readonly layers: number }
export interface Dweller {
  readonly address: string;
  readonly town: string;
  readonly number: number;
  readonly ageYears: number;
  readonly sex: 'female' | 'male';
  readonly home: number;
  readonly kin: readonly number[];
  readonly role: Role;
  readonly trade: string | null;
  readonly dress: Garment;
  readonly tools: readonly string[];
  readonly doing: Doing;
  readonly atM: readonly [number, number];
  readonly carried: string | null;
}
export interface CrowdMark { readonly doing: Doing; readonly role: Role; readonly heads: number }
export interface Dwellers {
  one(town: string, number: number): Answer<Dweller>;
  body(town: string, number: number): Answer<GrownBody>;
  crowd(town: string): Answer<readonly CrowdMark[]>;
}
