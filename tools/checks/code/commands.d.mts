import type { Place } from '../rules.mjs';
export const COMMAND_SAYS: Record<'launch' | 'by-name', string>;
export function commandPlaces(files: ReadonlyMap<string, string>): Place[];
