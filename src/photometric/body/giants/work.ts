/** Long work for giants and rings, away from the page: a ring's sheets and what is the same for every height of the eye (rings/table.ts), and a map of weather with its smaller rows (pack.ts). */
import { spawn } from '../../../core/spawn';
import type { Ring } from '../../../universe/systems/record';
import { ringsOf } from '../rings/record';
import { slabs, type Slabs } from '../rings/slab';
import { readDebris, readLine, type Debris, type LineDebris } from '../rings/debris';
import type { Rings } from '../rings/systems';
import { common, ready, type Ready, type Sums } from '../rings/table';
import { atOnce } from '../../slices';
import { levels, pieceLevels, unpack, unpackPiece, type PieceHead } from './pack';

export interface RingJob { ring: Ring; radiusM: number; sums: Sums; /** Stretches of the first sheet and of the others. */ across: readonly [number, number]; /** Heights of the suns over the ring, cosines: those that cast its shadow, and how many of them light it. */ mu0s: readonly number[]; lit: number }
export interface RingWork { rings: Rings; sheets: Ready[]; commons: Float32Array<ArrayBuffer>[]; slabs: Slabs[] }
export interface MapJob { file: ArrayBuffer; radiusKm: number; steep: number }
/** `mean`: cloud and dye on their axes, a pair for each of MEANS latitudes from the south. */
export interface MapWork { rows: number; levels: ReturnType<typeof levels>; mean: Float32Array<ArrayBuffer> }
export const MEANS = 45;
export interface PieceWork { head: PieceHead; levels: ReturnType<typeof pieceLevels> }

export function layRings(j: RingJob): RingWork {
  const rings = ringsOf(j.ring, j.radiusM), sheets = rings.sheets.map((s, i) => ready(s, j.sums, j.across[i ? 1 : 0]));
  return { rings, sheets, commons: sheets.map(r => common(r, j.mu0s)), slabs: j.mu0s.slice(0, j.lit).map(m => atOnce(slabs(m))) };
}
export async function layMap(j: MapJob): Promise<MapWork> {
  const m = await unpack(j.file), w = 2 * m.rows, mean = new Float32Array(2 * MEANS);
  for (let k = 0; k < MEANS; k++) { let a = 0, b = 0, n = 0; for (let y = Math.floor(k * m.rows / MEANS); y < Math.floor((k + 1) * m.rows / MEANS); y++) for (let x = 0; x < w; x += 8) { a += m.data[y * w + x]!; b += m.data[w * m.rows + y * w + x]!; n++; } mean[2 * k] = a / n / 255 * m.cloud; mean[2 * k + 1] = b / n / 255 * m.dye; }
  return { rows: m.rows, levels: levels(m, j.radiusKm, j.steep), mean };
}
export async function layPiece(file: ArrayBuffer): Promise<PieceWork> { const { data, ...head } = await unpackPiece(file); return { head, levels: pieceLevels({ ...head, data }) }; }
/** Every buffer in it once, to hand it over and not to copy it. */
export function buffersOf(x: unknown, out = new Set<ArrayBuffer>()): ArrayBuffer[] {
  if (ArrayBuffer.isView(x)) out.add(x.buffer as ArrayBuffer); else if (x && typeof x === 'object') for (const v of Object.values(x)) buffersOf(v, out);
  return [...out];
}

let worker: Worker | null = null, last = 0; const waits = new Map<number, { done: (d: unknown) => void; lost: (e: Error) => void }>();
/** Asks the worker; where there is none, the work is done here. */
function ask<T>(job: { rings?: RingJob; map?: MapJob; piece?: ArrayBuffer; debris?: ArrayBuffer; line?: ArrayBuffer }): Promise<T> {
  if (typeof Worker === 'undefined') return (async (): Promise<unknown> => job.rings ? layRings(job.rings) : job.piece ? layPiece(job.piece) : job.debris ? readDebris(job.debris) : job.line ? readLine(job.line) : layMap(job.map!))() as Promise<T>;
  if (!worker) {
    worker = spawn('giants', () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }), why => { const all = [...waits.values()]; waits.clear(); worker?.terminate(); worker = null; for (const w of all) w.lost(Error(why)); });
    worker.onmessage = ({ data }: MessageEvent<{ id: number; made?: unknown; fault?: string }>) => { const w = waits.get(data.id); waits.delete(data.id); if (data.fault) w?.lost(Error(data.fault)); else w?.done(data.made); };
  }
  return new Promise((done, lost) => { const id = ++last; waits.set(id, { done: done as (d: unknown) => void, lost }); worker!.postMessage({ id, ...job }); });
}
export const ringsLaid = (j: RingJob) => ask<RingWork>({ rings: j }), mapLaid = (j: MapJob) => ask<MapWork>({ map: j }), pieceLaid = (piece: ArrayBuffer) => ask<PieceWork>({ piece }), debrisLaid = (debris: ArrayBuffer) => ask<Debris>({ debris }), lineLaid = (line: ArrayBuffer) => ask<LineDebris>({ line });
