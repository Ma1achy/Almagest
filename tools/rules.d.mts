export type Rule = 'layer' | 'place' | 'kinds' | 'chance' | 'clock' | 'storage' | 'size';
export interface Listed { rule: Rule; key: string; size?: number }
export interface Place extends Listed { file: string; line: number; what: string }
export const LAYERS: string[][];
export const MOST: number;
export const SAYS: Record<Rule, string>;
export function places(files: ReadonlyMap<string, string>): Place[];
export function against<F extends Listed>(list: readonly Listed[], found: readonly F[]): { fresh: F[]; mended: Listed[] };
export function slimmer(list: readonly Listed[], found: readonly Listed[]): Listed[];
export function read(root: string): Map<string, string>;
