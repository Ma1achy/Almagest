import { STANDS } from './form';
import rows from './sprays.json';

export const SPRAY_STEPS = [96, 600, 2400, 9600, 24000, 48000] as const;
interface Row { readonly lies: number; readonly onLeaves?: boolean; readonly size: readonly (readonly number[])[]; readonly off: readonly number[] }
// source: MEASURED by tools/build/tables/tree-sprays.ts beside grown trees of four ages: how flat the leaves lie, how much larger than its share of the leaves a spray must be for the crown to hide as much from the side, and how far its shape and cover are off, in radii of the crown
const known: Readonly<Record<string, Row>> = rows;
const AGES = STANDS.map(({ age }) => age), LIES = 0.5;
export const leavesLie = (species: string): number => known[species]?.lies ?? LIES;
export const laidOnLeaves = (species: string): boolean => !!known[species]?.onLeaves;
export function spraySizes(species: string, age: number): readonly number[] {
  const row = known[species];
  if (!row) return SPRAY_STEPS.map(() => 1);
  const k = Math.max(1, AGES.findIndex(one => one <= age)), [old, young] = age <= AGES.at(-1)! ? [AGES.length - 2, AGES.length - 1] : [k - 1, k], t = Math.min(1, Math.max(0, (AGES[old]! - age) / (AGES[old]! - AGES[young]!)));
  return SPRAY_STEPS.map((_, i) => row.size[old]![i]! + t * (row.size[young]![i]! - row.size[old]![i]!));
}
// source: OURS, a spray stands for many leaves, so a crown is off by half its side, where the sprays lay the ground of the crown four times over, beside what its outline is off; the two are not alike and add as squares
export const halfSide = (sprays: number): number => Math.sqrt(Math.PI / sprays);
export const sprayError = (species: string, sprays: number): number => Math.hypot(halfSide(sprays), known[species]?.off[SPRAY_STEPS.indexOf(sprays as never)] ?? 0);
// source: flora.wgsl flora_spray, its longest corner lies so many of its sides from its place
const CORNER = 1.2, TURNS = 90;
// source: ESTIMATE, kinds/life/tree/spray.wgsl gives sprays at the rim up to 1.25 of their size by lot, and a dense crown has more leaf to lay on each
const LARGER = 1.6;
export function spraysReachM([radiusM, baseM, topM]: readonly [number, number, number], species: string, age: number): number {
  const half = (topM - baseM) / 2, cornerM = 2 * halfSide(SPRAY_STEPS[0]) * CORNER * LARGER * Math.max(1, spraySizes(species, age)[0]!) * radiusM;
  let most = 0;
  for (let i = 0; i <= TURNS; i++) { const a = i / TURNS * Math.PI; most = Math.max(most, Math.hypot(radiusM * Math.sin(a), baseM + half * (1 + Math.cos(a)))); }
  return most + cornerM;
}
// source: ESTIMATE, a ball in place of a crown is off by a tenth of its radius at the least
export const ballError = (sprays: number): number => Math.max(halfSide(sprays), 0.1);
