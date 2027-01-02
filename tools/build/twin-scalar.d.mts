export function rewriteCalls(text: string, name: string, write: (...args: string[]) => string): string;
export function scalarLaw(source: string, functions: readonly string[], camel?: unknown, declaration?: unknown, path?: string): string;
export const RUST_LAWS: Readonly<Record<string, 'f32' | 'f64'>>;
export function rustFile(law: string): string;
export function rustLaw(law: string): string;
