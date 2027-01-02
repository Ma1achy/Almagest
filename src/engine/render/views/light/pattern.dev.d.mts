export interface LightField { readonly widthPx: number; readonly heightPx: number; readonly values: ArrayLike<number> }
export interface Pattern { readonly x: number; readonly y: number; readonly widthPx: number; readonly heightPx: number; readonly periodPx: number; readonly strength: number; readonly most: number; readonly likeness: number; readonly share: number }
export const PERIODS: readonly number[];
export function findPatterns(field: LightField, options?: { readonly least?: number; readonly windowPx?: number }): Pattern[];
export function displayedLight(data: ArrayLike<number>, channels: number, widthPx: number, heightPx: number): LightField;
