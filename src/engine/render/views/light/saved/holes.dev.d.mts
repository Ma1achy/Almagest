import type { LightField } from '../pattern.dev.mjs';
export interface Hole { readonly x: number; readonly y: number; readonly widthPx: number; readonly heightPx: number; readonly areaPx: number; readonly sides: number }
export function findHoles(field: LightField): Hole[];
