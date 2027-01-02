export type Rule = 'layer' | 'engine-layer' | 'world-camera' | 'core-physics' | 'kepler' | 'cosmology' | 'srgb' | 'phase' | 'place' | 'cosmos' | 'kinds' | 'chance' | 'exact' | 'clock' | 'storage' | 'bare' | 'world' | 'stage' | 'frame' | 'short' | 'timer' | 'unchecked'
  | 'suffix' | 'gpu' | 'gpu-idle' | 'worker' | 'worker-idle' | 'worker-import' | 'worker-window' | 'gen' | 'gen-tool' | 'dev' | 'dev-only' | 'twin' | 'twin-idle' | 'twice' | 'hot' | 'hot-import'
  | 'plug' | 'plug-form' | 'swallow' | 'log-only' | 'throws' | 'result-type' | 'result-unread' | 'unwrap' | 'rust-swallow'
  | 'rust-mod-name' | 'crate-folder-size' | 'rust-dir-pure' | 'single-child-dir' | 'folder-name-budget' | 'no-src-imports-tools'
  | 'switch' | 'private-path' | 'private-address' | 'scratch' | 'credential' | 'launch' | 'by-name' | 'stopwatch' | 'mixed-operators' | 'retired-splat' | 'hook-twice' | 'cast-take' | 'thread-count'
  | 'verb-example' | 'tool-verb' | 'apart-live' | 'tool-duplicate' | 'dead-handler';
export interface Listed { rule: Rule; key: string; /** Who had the file when it was listed: it moves after that branch has joined. */ held?: string }
export interface Place extends Listed { file: string; line: number; what: string }
export const LAYERS: string[][];
export const PHYSICS: Record<string, ReadonlySet<string>>;
export const TIMERS: ReadonlySet<string>;
export const SAYS: Record<Rule, string>;
export function places(files: ReadonlyMap<string, string>, bare?: Omit<ReturnType<typeof barePage>, 'firstFiles'>, tables?: ReadonlyMap<string, string>): Place[];
export function against<F extends Listed>(list: readonly Listed[], found: readonly F[]): { fresh: F[]; mended: Listed[] };
export function hiddenSources(root: string): string[];
export function read(root: string): Map<string, string>;
export function worldOfKinds(files: ReadonlyMap<string, string>): { bytes: number; files: string[]; violations: Place[] };
export function barePage(files: ReadonlyMap<string, string>, roots?: readonly string[]): { bytes: number; firstFiles: string[]; files: string[]; violations: Place[] };
export function folderPlaces(files: ReadonlyMap<string, string>, paths?: ReadonlySet<string>, tree?: ReadonlyMap<string, string>): Place[];
