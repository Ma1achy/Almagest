/** Long work for giants and rings, away from the page: a ring's sheets and what is the same for every height of the eye (kinds/ring/table.ts), and a map of weather with its smaller rows (pack.ts). */
import { work } from '../../../../engine/jobs/index';
import type { Plan, Reason, Jobs } from '../../../../engine/jobs';
import type { Ring } from '../../../../universe/systems/record';
import { ringsOf } from '../../../ring/record';
import { slabs, type Slabs } from '../../../ring/slab';
import type { Rings } from '../../../ring/systems';
import { common, ready, type Ready, type Sums } from '../../../ring/table';
import { atOnce } from '../../../../makers/galaxy/slices';
import { levels, pieceLevels, unpack, unpackPiece, type PieceHead } from '../pack';

export interface RingJob { ring: Ring; radiusM: number; sums: Sums; /** Stretches of the first sheet and of the others. */ across: readonly [number, number]; /** Heights of the suns over the ring, cosines: those that cast its shadow, and how many of them light it. */ mu0s: readonly number[]; lit: number }
export interface RingWork { rings: Rings; sheets: Ready[]; commons: Float32Array<ArrayBuffer>[]; slabs: Slabs[] }
export interface MapJob { file: ArrayBuffer; radiusKm: number; steep: number }
/** `mean`: cloud and dye on their axes, a pair for each of MEANS latitudes from the south. */
export interface MapWork { rows: number; levels: ReturnType<typeof levels>; mean: Float32Array<ArrayBuffer> }
export const MEANS = 45;
export interface PieceWork { head: PieceHead; levels: ReturnType<typeof pieceLevels> }

export function layRings(j: RingJob): RingWork {
  return atOnce(ringSteps(j));
}
export function* ringSteps(j: RingJob): Generator<void, RingWork> {
  const rings = ringsOf(j.ring, j.radiusM), sheets: Ready[] = [], commons: RingWork['commons'] = [], layers: Slabs[] = [];
  for (const sheet of rings.sheets) {
    sheets.push(ready(sheet, j.sums, j.across[sheets.length ? 1 : 0]));
    yield;
  }
  for (const sheet of sheets) { commons.push(common(sheet, j.mu0s)); yield; }
  for (const cosine of j.mu0s.slice(0, j.lit)) layers.push(yield* slabs(cosine));
  return { rings, sheets, commons, slabs: layers };
}
export async function layMap(j: MapJob): Promise<MapWork> {
  const m = await unpack(j.file), w = 2 * m.rows, mean = new Float32Array(2 * MEANS);
  for (let k = 0; k < MEANS; k++) { let a = 0, b = 0, n = 0; for (let y = Math.floor(k * m.rows / MEANS); y < Math.floor((k + 1) * m.rows / MEANS); y++) for (let x = 0; x < w; x += 8) { a += m.data[y * w + x]!; b += m.data[w * m.rows + y * w + x]!; n++; } mean[2 * k] = a / n / 255 * m.cloud; mean[2 * k + 1] = b / n / 255 * m.dye; }
  return { rows: m.rows, levels: levels(m, j.radiusKm, j.steep), mean };
}
export async function layPiece(file: ArrayBuffer): Promise<PieceWork> { const { data, ...head } = await unpackPiece(file); return { head, levels: pieceLevels({ ...head, data }) }; }

export interface NamedMap extends MapJob { name: string }
export interface NamedPiece { file: ArrayBuffer; name: string }
const move = (j: NamedPiece) => [j.file];

// source: tools/perf/arrivals.test.ts, Saturn
export const giantPlan = { id: 'giants', jobs: {
  rings: { estimateMs: 400, remember: true },
  map: { estimateMs: 1100, key: (j: NamedMap) => JSON.stringify([j.name, j.radiusKm, j.steep]), move },
  piece: { estimateMs: 1100, key: (j: NamedPiece) => j.name, move },
} } satisfies Plan;

export async function ringsLaid(j: RingJob): Promise<RingWork> {
  return typeof Worker === 'undefined' ? layRings(j) : work().request(giantPlan, 'rings', j, 'screen');
}
export function mapLaid(j: NamedMap, reason: Reason, jobs?: Jobs, signal?: AbortSignal): Promise<MapWork> {
  return jobs ? jobs.request(giantPlan, 'map', j, reason, signal) : layMap(j);
}
export function pieceLaid(j: NamedPiece): Promise<PieceWork> {
  return typeof Worker === 'undefined' ? layPiece(j.file) : work().request(giantPlan, 'piece', j, 'screen');
}
