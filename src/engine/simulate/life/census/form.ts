import type { Habit, Leafage } from './season';

export type CrowdGroup = 'tree' | 'bush' | 'herb' | 'moss' | 'lichen' | 'fungus' | 'fruit-body' | 'seaweed' | 'reef' | 'microbe' | 'insect' | 'spider' | 'reptile' | 'amphibian' | 'swimmer' | 'beast' | 'cloud-life' | 'rock-life';
export type CrowdMedium = 'ground' | 'sea-floor' | 'water' | 'soil' | 'air' | 'rock';
export type Motion = 'rooted' | 'creeps' | 'walks' | 'swims' | 'drifts' | 'flies';

export interface CrowdForm {
  readonly id: string;
  readonly name: string;
  readonly group: CrowdGroup;
  readonly medium: CrowdMedium;
  readonly motion: Motion;
  readonly habit: Habit;
  readonly heightM: number;
  readonly widthM: number;
  readonly company: number;
  readonly patchM: number;
  readonly lifeYr: number;
  readonly fallenYr: number;
}

export interface CensusEntry {
  readonly form: CrowdForm;
  readonly perM2: number;
  readonly cover: number;
  readonly leaf: Leafage;
  readonly why: string;
}

export interface CensusAt {
  readonly entries: readonly CensusEntry[];
  readonly why: string;
}
