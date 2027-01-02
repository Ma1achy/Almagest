import type { ParticleSourceRecord, Vector3M } from './types';
import type { Answer, AnswerFault, Faces, Face, Spot } from '../../../universe/address/faces';
import type { Moment } from '../../../universe/time/clock';
import type { SettledMatterReading } from './settled';

export interface ParticleSpot extends Spot {
  readonly contact?: Answer<Faces['contact'] extends Face<infer T> ? T : never>;
  readonly radiusM?: number;
  readonly gravityMS2?: number;
  readonly molarKgMol?: number;
}
export interface Strike {
  readonly fromM: Vector3M;
  readonly wayM: Vector3M;
  readonly radiusM: number;
  readonly moment: Moment;
  readonly durationS: number;
}
export interface ParticleReading {
  readonly sources: readonly ParticleSourceRecord[];
  readonly gaps: readonly AnswerFault[];
  readonly groundRateMmH?: number;
  readonly floodOffsetM?: number;
  readonly poolDepthM?: number;
  readonly flashRatePerKm2H?: number;
  readonly settled: readonly SettledMatterReading[];
}
export interface Particles {
  sources(spot: ParticleSpot, radiusM: number): Answer<readonly ParticleSourceRecord[]>;
  at?(spot: ParticleSpot, radiusM: number, strike?: Strike): Answer<ParticleReading>;
}

declare module '../../../universe/address/faces' {
  interface Faces { readonly particles: Face<Particles> }
}
