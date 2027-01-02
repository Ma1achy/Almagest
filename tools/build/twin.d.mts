type Buffers = Record<string, string[]>;
export const TWINS: Record<string, { from: string; functions: string[]; common?: string | string[]; wide?: boolean; uses?: Record<string, string>; samples?: Record<string, string>; buffers?: Buffers; inputs?: Record<string, string> }>;
export function declaration(text: string, name: string): string | null;
export function translate(source: string, functions: string[], buffers?: Buffers, inputs?: Record<string, string>, uses?: Record<string, string>, wide?: boolean, samples?: Record<string, string>): string;
export function write(root: string, path: string): string;
export function camel(name: string): string;
