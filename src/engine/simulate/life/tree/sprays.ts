import * as det from '../../../../core/math/det';
import { STANDS } from './form';
import rows from './sprays.json';

export const SPRAY_STEPS = [96, 600, 2400, 9600, 48000] as const;
export type SpraySize = readonly [side: number, above: number];
interface Row { readonly size: readonly (readonly (readonly number[])[])[]; readonly off: readonly number[]; readonly unfit?: readonly number[]; readonly first: readonly number[]; readonly share?: number; readonly lit?: readonly number[]; readonly blossom?: number }
// source: MEASURED by tools/build/tables/tree-sprays.ts beside grown trees of four ages: how much larger than its share of the leaves a spray must be for the crown to hide as much from the side and from above, how far its shape and cover are off, in radii of the crown, which steps do not keep the look of the grown tree, what share of its place a spray covers, how much brighter it is for the crown to send as much light, and how much of what is seen of leaves and blossom is blossom
const known: Readonly<Record<string, Row>> = rows, sizeOf = ([side = 1, above = 1]: readonly number[] = []): SpraySize => [side, above];
// source: MEASURED on 146 kinds of tree (1 January 2027), a tree that is not in the table yet has the middle of their sizes and tells the error of the worst of them, so that it keeps its finer steps
const MIDDLE: Row = { size: STANDS.map(() => [[0.976, 0.939], [1.06, 1.03], [1.11, 1.08], [1.25, 1.25]] as const), off: [0.118, 0.0644, 0.0551, 0.0528], first: [1.28, 1.34], share: 0.5 };
export const sprayLight = (species: string): readonly number[] => SPRAY_STEPS.map((_, i) => known[species]?.lit?.[i] ?? 1);
export const blossomOf = (species: string): number | undefined => known[species]?.blossom;
export const isMeasured = (species: string): boolean => species in known;
const rowOf = (species: string): Row => known[species] ?? MIDDLE;
const AGES = STANDS.map(({ age }) => age);
export const sprayShare = (species: string): number => rowOf(species).share ?? 1;
export const markSize = (species: string): SpraySize => sizeOf(rowOf(species).first);
export function spraySizes(species: string, age: number): readonly SpraySize[] {
  const row = rowOf(species);
  const k = Math.max(1, AGES.findIndex(one => one <= age)), [old, young] = age <= AGES.at(-1)! ? [AGES.length - 2, AGES.length - 1] : [k - 1, k], t = Math.min(1, Math.max(0, (AGES[old]! - age) / (AGES[old]! - AGES[young]!)));
  return SPRAY_STEPS.map((_, i) => { const a = sizeOf(row.size[old]![i]), b = sizeOf(row.size[young]![i]); return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]; });
}
// source: OURS, a spray stands for many leaves, so a crown is off by half its side, where the sprays lay the ground of the crown four times over, beside what its outline is off; the two are not alike and add as squares
export const halfSide = (sprays: number): number => Math.sqrt(Math.PI / sprays);
// source: OURS, a step that does not keep the look of its tree tells no less than the coarser one, so the next finer one stands in its place as far as the coarser one begins; where there is none, more than the whole crown
const UNFIT = 2, AGAIN = 0.9999;
export function sprayError(species: string, sprays: number): number {
  const row = rowOf(species), at = SPRAY_STEPS.indexOf(sprays as never), own = det.hypot(halfSide(sprays), row.off[at] ?? 0);
  return row.unfit?.includes(sprays) ? Math.max(own, at ? AGAIN * sprayError(species, SPRAY_STEPS[at - 1]!) : UNFIT) : own;
}
// source: boughs.ts, a spray six times as long as wide has its tip so many of its sides from its place
const CORNER = 1.75, TURNS = 90;
// source: ESTIMATE, kinds/life/tree/spray.wgsl gives sprays at the rim up to 1.25 of their size by lot, and a dense crown has more leaf to lay on each
const LARGER = 1.6;
export function spraysReachM([radiusM, baseM, topM]: readonly [number, number, number], species: string, age: number): number {
  const half = (topM - baseM) / 2, cornerM = 2 * halfSide(SPRAY_STEPS[0]) * CORNER * LARGER * Math.max(1, ...spraySizes(species, age)[0]!) * radiusM;
  let most = 0;
  for (let i = 0; i <= TURNS; i++) { const a = i / TURNS * Math.PI; most = Math.max(most, det.hypot(radiusM * det.sin(a), baseM + half * (1 + det.cos(a)))); }
  return most + cornerM;
}
// source: ESTIMATE, a ball in place of a crown is off by a tenth of its radius at the least
export const ballError = (sprays: number): number => Math.max(halfSide(sprays), 0.1);
