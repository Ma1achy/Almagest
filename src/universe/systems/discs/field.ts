import { gravityM3KgS2 } from '../../../core/physics/orbits/period';
import { AU, SUN_KG } from '../record';
import type { Rim } from '../../births/grains';
import OLD from './field.json';

export type FieldKind = keyof typeof OLD;
export interface FieldDisc { p: readonly number[]; gaps: readonly (readonly number[])[]; lum: number; teff: number; rim?: Rim }
const YEAR_S = 3.15576e7;
// source: ../stars/young.ts, each star by its name: suns, and years since it began to gather
const GATHERED: Partial<Record<FieldKind, readonly [suns: number, years: number]>> = { 'class-0': [.5, 8e4], 'class-1': [.5, 3.5e5], outburst: [.5, 3.5e5], 'age-0.1': [.5, 1e5] };
// source: src/kinds/cosmos/birth-disc/rust/src/field.rs, where its numbers stand
const DENSE = 16, LANDS = 17;
// source: Ulrich 1976, gas that falls in at a rate M' is M' / (4 pi sqrt(G M r^3)) dense; the rate is what the star has gathered over its age, and a hundredth is dust. The old table held twenty to fifty times as much
const fallen = (kind: FieldKind, { p, ...rest }: FieldDisc): FieldDisc => {
  const told = GATHERED[kind];
  if (!told) return { p, ...rest };
  const [suns, years] = told, kg = suns * SUN_KG, gasKgM3 = kg / (years * YEAR_S) / (4 * Math.PI * Math.sqrt(gravityM3KgS2 * kg * (p[LANDS]! * AU) ** 3));
  return { ...rest, p: p.map((x, i) => i === DENSE ? .01 * gasKgM3 / 1000 : x) };
};
export const FIELDS = Object.fromEntries(Object.entries(OLD as Readonly<Record<FieldKind, FieldDisc>>).map(([kind, field]) => [kind, fallen(kind as FieldKind, field)])) as unknown as Readonly<Record<FieldKind, FieldDisc>>;
export const isField = (x: unknown): x is FieldKind => typeof x === 'string' && Object.hasOwn(FIELDS, x);
