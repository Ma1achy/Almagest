/** Work of a young disc's core off the page: rows of its dust, the maps of its flow, flights of light and the table of light. The two blocks of numbers it needs are told beforehand. */
import type { JobSource } from '../../../engine/jobs';
import { fieldColumns, fieldFly, fieldLight, fieldRow, fieldSoft, fieldWarm, fieldWarmed, finishOf, flyOf, mapOf, rowOf, wedgeRow, type Room } from './core';
import type { Cells } from './record';
import type { Wedge } from './wedge';

/** Densities and columns are kept as half floats of this many times themselves. The largest is a depth of some ten thousand an au: more cannot be seen. */
export const SCALE = 65536;
type Topic = 'system' | 'copy' | 'field' | 'cells' | 'star';
const held: Partial<Record<Topic, Float64Array>> = {}, TOPICS: readonly string[] = ['system', 'copy', 'field', 'cells', 'star'];
export const tell = (topic: string, value: unknown): void => { if (TOPICS.includes(topic)) held[topic as Topic] = value as Float64Array; };
const the = (what: Topic) => { const v = held[what]; if (!v) throw new Error(`A young disc's ${what} was not told`); return v; };
export interface RowAsk { j: number; kept: number; by: Cells['by']; wide: number }
export const BIRTH_JOBS: JobSource = { id: 'birth', jobs: {
  row: { estimateMs: 3000, run: (a: RowAsk) => rowOf(the('system'), a.j, a.kept, SCALE, a.by, a.wide) },
  wedge: { estimateMs: 6000, run: (a: { wedge: Wedge; j: number }) => ({ cells: wedgeRow(the('system'), a.wedge, a.j, SCALE) }) },
  sand: { estimateMs: 300, run: () => mapOf(the('system'), 'sand') },
  fly: { estimateMs: 20000, run: (a: { optics: number[]; packets: number; seed: number }) => ({ flown: flyOf(the('copy'), a.optics, a.packets, a.seed) }) },
  finish: { estimateMs: 2000, run: (a: { flown: Float64Array; packets: number; second: boolean }) => ({ table: finishOf(the('copy'), a.flown, a.packets, a.second) }) },
  // the discs of field.ts: their numbers, cells and star are told
  cells: { estimateMs: 500, run: (a: { room: Room; ns: number; i: number }) => ({ rho: fieldRow(the('field'), a.room, a.ns, a.i) }) },
  columns: { estimateMs: 1000, run: (a: { n: number; m: number; nf: number; seg: number; j: number }) => ({ ln: fieldColumns(the('field'), a.n, a.m, a.nf, a.seg, a.j) }) },
  warm: { estimateMs: 20000, run: (a: { room: Room; t: Float64Array | null; packets: number; seed: number }) => ({ flown: fieldWarm(the('field'), the('cells'), a.room, the('star'), a.t, a.packets, a.seed) }) },
  warmed: { estimateMs: 500, run: (a: { room: Room; flown: Float64Array; packets: number; least: number }) => ({ t: fieldWarmed(the('field'), the('cells'), a.room, the('star'), a.flown, a.packets, a.least) }) },
  soft: { estimateMs: 100, run: (a: { room: Room; t: Float64Array }) => ({ t: fieldSoft(a.t, a.room) }) },
  scatter: { estimateMs: 60000, run: (a: { room: Room; optics: number[]; packets: number; seed: number }) => ({ flown: fieldFly(the('field'), the('cells'), a.room, a.optics, a.packets, a.seed) }) },
  lit: { estimateMs: 1000, run: (a: { room: Room; flown: Float64Array; packets: number }) => ({ table: fieldLight(the('field'), the('cells'), a.room, a.flown, a.packets) }) },
} };
