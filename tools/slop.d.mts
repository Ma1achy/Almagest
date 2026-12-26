export type Counts = Record<string, Record<string, number>>;
export interface Sloppy { rule: string; file: string; line: number; key?: string }
export interface Change { key: string; rule: string; may: number; has: number }
export const LIMITS: Record<string, number>;
export const SLOP_SAYS: Record<string, string>;
export function slopPlaces(file: string, text: string, searched?: ReadonlySet<string>): Sloppy[];
export function repeatedPlaces(files: Iterable<[string, string]>): Sloppy[];
export function slopCounts(files: ReadonlyMap<string, string>, searched?: ReadonlySet<string>): { counts: Counts; found: Sloppy[] };
export function slopAgainst(allowed: Counts, counts: Counts): { worse: Change[]; better: Change[] };
