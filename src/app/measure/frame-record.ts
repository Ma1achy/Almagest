export interface PassRecord { name: string; pipelines: string[]; kind: 'compute' | 'render'; dispatches: number; draws: number; inFrame: boolean; begin: bigint; end: bigint; ok: boolean }
export interface CompileRecord { name: string; ms: number; background: boolean; at: number }
export interface FrameRecord {
  index: number; at: number; passes: PassRecord[]; compiles: CompileRecord[];
  bytes: Record<string, number>; uploads: number; uploadMs: number; submits: number; submitMs: number; encodeMs: number;
  dispatches: number; groups: number; draws: number; vertices: number; indirect: number;
  unstamped: number;
}
