import { log10, pow10 } from '../../core/math/det';

// source: Sagan 1973, continuous Kardashev scale for positive power.
export const kardashev = (powerW: number): number => (log10(powerW) - 6) / 10;
export const powerAtKardashevW = (index: number): number => pow10(10 * index + 6);
