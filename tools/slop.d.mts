export type Counts = Record<string, Record<string, number>>;
export interface Sloppy { rule: string; file: string; line: number }
export interface Change { key: string; rule: string; may: number; has: number }
export const LIMITS: Record<string, number>;
export const SLOP_SAYS: Record<string, string>;
export function slopPlaces(file: string, text: string): Sloppy[];
export function repeatedPlaces(files: Iterable<[string, string]>): Sloppy[];
export function slopCounts(files: ReadonlyMap<string, string>): { counts: Counts; found: Sloppy[] };
export function slopAgainst(allowed: Counts, counts: Counts): { worse: Change[]; better: Change[] };
