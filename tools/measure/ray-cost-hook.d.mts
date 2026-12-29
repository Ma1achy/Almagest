export const ACROSS: number, DOWN: number, PLACES: number, TO_KPC: readonly number[], WORDS: readonly string[], pageHook: string;
export function put(code: string, from: string, to: string, all?: boolean): string;
export const rayShaders: Record<string, (code: string) => string>;
export function rayHook(): { name: string; enforce: 'pre'; load(id: string): string | undefined; transform(code: string, id: string): { map: null; code: string } | undefined };
