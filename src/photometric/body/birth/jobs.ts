/** Work of a young disc's core off the page: rows of its dust, the maps of its flow, flights of light and the table of light. The two blocks of numbers it needs are told beforehand. */
import type { JobSource } from '../../../engine/jobs';
import { finishOf, flyOf, mapOf, rowOf } from './core';
import type { Cells } from './record';

/** Densities and columns are kept as half floats of this many times themselves. The largest is a depth of some ten thousand an au: more cannot be seen. */
export const SCALE = 65536;
const held: { system?: Float64Array; copy?: Float64Array } = {};
export const tell = (topic: string, value: unknown): void => { if (topic === 'system' || topic === 'copy') held[topic] = value as Float64Array; };
const the = (what: 'system' | 'copy') => { const v = held[what]; if (!v) throw new Error(`A young disc's ${what} was not told`); return v; };
export interface RowAsk { j: number; kept: number; by: Cells['by']; wide: number }
export const BIRTH_JOBS: JobSource = { id: 'birth', jobs: {
  row: { estimateMs: 3000, run: (a: RowAsk) => rowOf(the('system'), a.j, a.kept, SCALE, a.by, a.wide) },
  sand: { estimateMs: 300, run: () => mapOf(the('system'), 'sand') },
  fly: { estimateMs: 20000, run: (a: { optics: number[]; packets: number; seed: number }) => ({ flown: flyOf(the('copy'), a.optics, a.packets, a.seed) }) },
  finish: { estimateMs: 2000, run: (a: { flown: Float64Array; packets: number; second: boolean }) => ({ table: finishOf(the('copy'), a.flown, a.packets, a.second) }) },
} };
