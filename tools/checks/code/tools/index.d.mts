import type { Place } from '../../rules.mjs';

export const TOOL_SAYS: Record<'verb-example' | 'tool-verb' | 'apart-live' | 'tool-duplicate' | 'dead-handler', string>;
export function toolsPlaces(files: ReadonlyMap<string, string>): Place[];
