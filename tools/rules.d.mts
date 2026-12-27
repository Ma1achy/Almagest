export type Rule = 'old-engine' | 'layer' | 'place' | 'kinds' | 'chance' | 'exact' | 'clock' | 'storage' | 'bare' | 'world' | 'stage' | 'frame' | 'short' | 'timer'
  | 'suffix' | 'gpu' | 'gpu-idle' | 'worker' | 'worker-idle' | 'worker-import' | 'worker-window' | 'gen' | 'gen-tool' | 'dev' | 'twin' | 'twin-idle' | 'twice' | 'hot' | 'hot-import'
  | 'plug' | 'plug-form' | 'swallow' | 'log-only' | 'throws' | 'result-type' | 'result-unread' | 'unwrap' | 'rust-swallow'
  | 'switch' | 'private-path' | 'private-address' | 'credential' | 'launch' | 'by-name' | 'stopwatch';
export interface Listed { rule: Rule; key: string; /** Who had the file when it was listed: it moves after that branch has joined. */ held?: string }
export interface Place extends Listed { file: string; line: number; what: string }
export const LAYERS: string[][];
export const PHYSICS: Record<string, ReadonlySet<string>>;
export const TIMERS: ReadonlySet<string>;
export const SAYS: Record<Rule, string>;
export function oldImports(files: ReadonlyMap<string, string>, names?: readonly string[]): Place[];
export function oldSources(files: ReadonlyMap<string, string>, table: string): { snapshot: string[]; missing: string[] };
export function places(files: ReadonlyMap<string, string>, bare?: ReturnType<typeof barePage>, tables?: ReadonlyMap<string, string>): Place[];
export function against<F extends Listed>(list: readonly Listed[], found: readonly F[]): { fresh: F[]; mended: Listed[] };
export function hiddenSources(root: string): string[];
export function read(root: string): Map<string, string>;
export function worldOfKinds(files: ReadonlyMap<string, string>): { bytes: number; files: string[]; violations: Place[] };
export function barePage(files: ReadonlyMap<string, string>): { bytes: number; files: string[]; violations: Place[] };
