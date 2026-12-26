export type Rule = 'layer' | 'place' | 'kinds' | 'chance' | 'clock' | 'storage' | 'bare' | 'stage' | 'frame';
export interface Listed { rule: Rule; key: string }
export interface Place extends Listed { file: string; line: number; what: string }
export const LAYERS: string[][];
export const SAYS: Record<Rule, string>;
export function places(files: ReadonlyMap<string, string>): Place[];
export function against<F extends Listed>(list: readonly Listed[], found: readonly F[]): { fresh: F[]; mended: Listed[] };
export function read(root: string): Map<string, string>;
export function barePage(files: ReadonlyMap<string, string>): { bytes: number; files: string[]; violations: Place[] };
