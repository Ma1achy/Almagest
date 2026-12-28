type Buffers = Record<string, string[]>;
export const TWINS: Record<string, { from: string; functions: string[]; buffers?: Buffers; inputs?: Record<string, string> }>;
export function declaration(text: string, name: string): string | null;
export function translate(source: string, functions: string[], buffers?: Buffers, inputs?: Record<string, string>): string;
export function write(root: string, path: string): string;
