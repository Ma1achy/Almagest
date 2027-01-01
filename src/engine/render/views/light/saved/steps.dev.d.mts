import type { LightField } from '../pattern.dev.mjs';
export interface Step { readonly x: number; readonly y: number; readonly widthPx: number; readonly heightPx: number; readonly levels: number; readonly longPx: number }
export function findBands(field: LightField): Omit<Step, 'longPx'>[];
export function findSteps(field: LightField): Step[];
