export type Vector3 = [number, number, number];
/** One of a study's lights: where it lies in the spectrum (um, share of its energy) and what a column of 1 gives, in the study's own unit of light. */
export interface ChannelSpec { name: string; at: [number, number][]; strength: number }
export type StudyKind = 'debris' | 'planetary' | 'net' | 'edge';
export interface StudyBuild {
  kind: StudyKind; seed: number;
  steps: number;
  /** Radius of the ball that holds it, in its own unit, and that unit in pc. */
  reach: number; pcPerUnit: number;
  /** erg/s/pc^2 that a column of 1 gives in a channel of strength 1. */
  brightness: number;
  own: Float32Array<ArrayBuffer>;
  channels: ChannelSpec[];
  view: Vector3; up: Vector3; right: Vector3; half: number;
  nebula?: import('./planetary/map').WholeNebula;
  edge?: true;
  net?: import('./net/channels').NetName;
}
