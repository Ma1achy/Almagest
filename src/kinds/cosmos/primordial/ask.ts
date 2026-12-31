import { broken } from '../../../core/result';
import type { Job, JobSource } from '../../../engine/run/jobs/queue';
import { EARLY_MAKER, type Slab } from './core';
const elsewhere = (): never => { broken('This is worked out in a worker'); };
const asked = (estimateMs: number, keep?: string): Job => keep ? { estimateMs, keep, run: elsewhere } : { estimateMs, run: elsewhere };
export const TIMES = { sky: 90000, spin: 90000, bend: 120000, patch: 120000, bake: 60000, cluster: 60000 } as const;
export const EARLY: JobSource = { id: 'early', jobs: Object.fromEntries(Object.entries(TIMES).map(([k, ms]) => [k, asked(ms, EARLY_MAKER)])) };
export const WEB = { id: 'primordial/web', jobs: {
  block: asked(20000, 'primordial-block-1'),
  people: asked(60000, 'primordial-people-1'),
  lit: asked(120000, 'primordial-lit-1'),
  young: asked(30000, 'primordial-young-1'),
  dark: asked(60000, 'primordial-dark-1'),
  beam: asked(60000, EARLY_MAKER),
} } satisfies JobSource;

export interface PieceAsk { seed: number; from: readonly [number, number, number]; row: number; col: number }
export interface PatchAsk { seed: number; from: readonly [number, number, number]; axis: readonly [number, number, number]; x: number; y: number }
export interface BakeAsk { seed: number; slab: Slab; i: number; j: number }
export const PIECE = { rows: 128, cols: 256 } as const, PART = { w: 120, h: 108 } as const, BAKED = 48;
export const slabSize = (s: Slab): [number, number] => [Math.floor(2 * s.half[0] / s.du) + 1, Math.floor(2 * s.half[1] / s.du) + 1];
