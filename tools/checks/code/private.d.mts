import type { Place } from '../rules.mjs';
export const PRIVATE_SAYS: Record<'private-path' | 'private-address' | 'scratch' | 'credential', string>;
export function privateIn(text: string): Generator<[rule: 'private-path' | 'private-address' | 'scratch' | 'credential', at: number, what: string]>;
export function privatePlaces(files: ReadonlyMap<string, string>): Place[];
export function privateCommits(root: string, range: string): Array<{ commit: string; rule: string; what: string }>;
