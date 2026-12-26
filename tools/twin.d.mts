export const TWINS: Record<string, { from: string; functions: string[] }>;
export function translate(source: string, functions: string[]): string;
export function write(root: string, path: string): string;
