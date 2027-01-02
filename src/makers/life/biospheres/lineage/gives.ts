import type { Answer } from '../../../../universe/address/faces';
import type { BranchAt } from './branch';
import type { Stepped } from './knockon';
import type { LineageWorld } from './planet/setting';
import type { Occupancy } from './tree';

export interface Lineage {
  readonly world: LineageWorld;
  living(ageGyr: number): { readonly occupied: Occupancy; readonly living: readonly { readonly id: string }[] };
  branch(id: string, ageGyr: number): Answer<BranchAt>;
  changed(ageGyr: number): readonly Stepped[];
}

declare module '../../../../universe/address/faces' {
  interface Faces { readonly lineage: Face<Lineage> }
}
