import type { Site } from '../alien/biochemistry/chem';

export type Medium = 'ground' | 'sea' | 'rock' | 'air' | 'ice';
export type Element = 'C' | 'H' | 'N' | 'O' | 'P' | 'S';
export const ELEMENTS: readonly Element[] = ['C', 'H', 'N', 'O', 'P', 'S'];

export interface Place {
  readonly name: string;
  readonly medium: Medium;
  readonly site: Site;
  readonly stuff: Readonly<Partial<Record<Element, number>>>;
  readonly liquidGyr: number;
  readonly liquidNow: boolean;
  readonly activity: number;
  readonly stayDays: number;
  readonly gradient: number;
  readonly lit: boolean;
  readonly facts: Readonly<Record<string, number>>;
}
