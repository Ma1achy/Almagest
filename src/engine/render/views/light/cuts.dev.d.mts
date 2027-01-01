import type { LightField } from './pattern.dev.mjs';
export interface Cut { readonly of: 'row' | 'column'; readonly line: number; readonly side: string; readonly pieces: number; readonly longPx: number; readonly from: number; readonly to: number }
export function findCuts(field: LightField): Cut[];
