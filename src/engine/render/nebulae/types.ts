import type { ErgPerSecondPc2 } from '../../../core/units';
export type Vector3 = [number, number, number];
export interface ChannelSpec { name: string; at: [wavelengthUm: number, share: number][]; strength: number }
export type StudyKind = 'debris' | 'planetary' | 'net' | 'edge';
export interface StudyBuild {
  kind: StudyKind; seed: number;
  steps: number;
  reach: number; pcPerUnit: number;
  brightness: ErgPerSecondPc2;
  own: Float32Array<ArrayBuffer>;
  channels: ChannelSpec[];
  view: Vector3; up: Vector3; right: Vector3; half: number;
  nebula?: import('./planetary/map').WholeNebula;
  edge?: true;
  net?: import('./net/channels').NetName;
}
