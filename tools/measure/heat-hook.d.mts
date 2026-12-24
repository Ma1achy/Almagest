export const ACROSS: number;
export const DOWN: number;
export const heatShaders: Record<string, (code: string) => string>;
export function heatHook(): import("vite").Plugin;
