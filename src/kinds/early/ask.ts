/** What the page itself needs of the work in jobs.ts: names and times. The makers, and with them the universe, load in the workers only. */
import type { Job, JobSource } from '../../engine/jobs';
import { EARLY_MAKER, type Slab } from './core';
const elsewhere = (): never => { throw new Error('This is worked out in a worker'); };
const asked = (estimateMs: number, keep?: string): Job => keep ? { estimateMs, keep, run: elsewhere } : { estimateMs, run: elsewhere };
export const TIMES = { sky: 90000, spin: 90000, bend: 120000, patch: 120000, bake: 60000, cluster: 60000 } as const, WEB_TIMES = { block: 20000, people: 60000, lit: 120000, young: 30000, dark: 60000, beam: 60000 } as const;
export const EARLY: JobSource = { id: 'early', jobs: Object.fromEntries(Object.entries(TIMES).map(([k, ms]) => [k, asked(ms, EARLY_MAKER)])) };
export const WEB: JobSource = { id: 'web', jobs: Object.fromEntries(Object.entries(WEB_TIMES).map(([k, ms]) => [k, asked(ms, k === 'beam' ? EARLY_MAKER : undefined)])) };

export interface PieceAsk { seed: number; from: readonly [number, number, number]; row: number; col: number }
export interface PatchAsk { seed: number; from: readonly [number, number, number]; axis: readonly [number, number, number]; x: number; y: number }
export interface BakeAsk { seed: number; slab: Slab; i: number; j: number }
/** Points of one piece of the whole sky, and of one of the patch and of the slab. */
export const PIECE = { rows: 128, cols: 256 } as const, PART = { w: 120, h: 108 } as const, BAKED = 48;
/** Columns and rows of a slab. */
export const slabSize = (s: Slab): [number, number] => [Math.floor(2 * s.half[0] / s.du) + 1, Math.floor(2 * s.half[1] / s.du) + 1];
