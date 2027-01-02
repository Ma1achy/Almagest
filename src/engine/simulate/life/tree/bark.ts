import type { Vector3 } from '../../../../core/math/vec';
import barks from './bark.json';

// source: MEASURED by tools/build/tables/tree-bark.ts on the grown trees: furrow, crust, moss, and what the branches beyond the limbs cover beside the leaves
const known: Readonly<Record<string, readonly number[]>> = barks;
// source: OURS, a tree that is not in the table is half furrow, half ridge
export const barkMeans = (species: string, weathered?: object): Vector3 => { const one = weathered ? undefined : known[species]; return one ? [one[0]!, one[1]!, one[2]!] : [0.5, 0, 0]; };
export const branchShare = (species: string): number => known[species]?.[3] ?? 0;
