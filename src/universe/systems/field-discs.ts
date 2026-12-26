import OLD from './field-discs.json';

export type FieldKind = keyof typeof OLD;
export interface FieldDisc { p: readonly number[]; gaps: readonly (readonly number[])[]; lum: number; teff: number }
export const FIELDS = OLD as Readonly<Record<FieldKind, FieldDisc>>;
export const isField = (x: unknown): x is FieldKind => typeof x === 'string' && Object.hasOwn(FIELDS, x);
