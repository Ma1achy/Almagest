import type { LightField } from './pattern.dev.mjs';
export interface LoneSquare { readonly kind: 'black' | 'white'; readonly x: number; readonly y: number; readonly widthPx: number; readonly heightPx: number; readonly around: number }
export function findSquares(field: LightField): LoneSquare[];
