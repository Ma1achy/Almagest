import type { LightField } from '../pattern.dev.mjs';
export interface DarkPiece { readonly of: string; readonly x: number; readonly y: number; readonly widthPx: number; readonly heightPx: number; readonly areaPx: number }
export function findDark(field: LightField, kinds: ArrayLike<number>, options?: { readonly air?: boolean }): DarkPiece[];
export function shareOfThings(place: { readonly x: number; readonly y: number; readonly widthPx: number; readonly heightPx: number }, kinds: ArrayLike<number>, wide: number): number;
