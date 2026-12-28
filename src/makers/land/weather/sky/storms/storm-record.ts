import type { Vector3 } from '../../../../../core/physics/light/sunlight';
import type { Moment } from '../../../../../universe/time/clock';
import { drawUnit, windowSeed } from '../../math';

export type StormKind =
  | 'extratropical-low'
  | 'anticyclone'
  | 'tropical-cyclone'
  | 'dust-storm'
  | 'giant-vortex';

export interface StormRecord {
  readonly id: string;
  readonly name: string;
  readonly kind: StormKind;
  readonly slot: number;
  readonly windowNumber: bigint;
  readonly birthMoment: Moment;
  readonly deathMoment: Moment;
  readonly ageShare: number;
  readonly centerDir: Vector3;
  readonly radiusM: number;
  readonly peakWindMS: number;
  readonly centralPressureAnomalyPa: number;
  readonly hemisphereSign: 1 | -1;
  readonly steeringEastMS: number;
  readonly steeringNorthMS: number;
  readonly frontStrength: number;
  readonly strength: number;
}

const LEAD_SYLLABLES = [
  'Al', 'Bel', 'Cor', 'Dan', 'El', 'Fen', 'Gal', 'Hal', 'Ir', 'Jor', 'Kal', 'Lin',
  'Mar', 'Nor', 'Or', 'Pel', 'Quin', 'Ren', 'Sol', 'Tal', 'Ul', 'Val', 'Wen', 'Zor',
] as const;

const MID_SYLLABLES = [
  'a', 'e', 'i', 'o', 'an', 'en', 'ir', 'on', 'ar', 'el', 'is', 'or',
] as const;

const END_SYLLABLES = [
  'a', 'en', 'is', 'on', 'ra', 'us', 'ia', 'or', 'el', 'an', 'os', 'in',
] as const;

export function stormName(worldSeed: number, kind: StormKind, slot: number, windowNumber: bigint): string {
  const seed = windowSeed(worldSeed, `weather.name.${kind}`, windowNumber, slot);
  const first = LEAD_SYLLABLES[Math.floor(drawUnit(seed, 0) * LEAD_SYLLABLES.length)]!;
  const mid = MID_SYLLABLES[Math.floor(drawUnit(seed, 1) * MID_SYLLABLES.length)]!;
  const end = END_SYLLABLES[Math.floor(drawUnit(seed, 2) * END_SYLLABLES.length)]!;
  return drawUnit(seed, 3) < 0.45 ? `${first}${end}` : `${first}${mid}${end}`;
}
