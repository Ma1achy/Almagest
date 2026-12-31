import { type FileFault } from '../../../../../core/loading/held-file';
import { succeeded, type Result } from '../../../../../core/result';
import { work } from '../../../../../engine/run/jobs/index';
import type { Plan, Reason, Jobs } from '../../../../../engine/run/jobs/queue';
import type { KindName } from '../kinds';
import { levels, pieceLevels, unpack, unpackPiece, type PieceHead } from '../pack';

export interface MapJob { file: ArrayBuffer; radiusKm: number; steep: number }
export interface MapWork { rows: number; levels: ReturnType<typeof levels>; mean: Float32Array<ArrayBuffer> }
export const MEANS = 45;
export interface PieceWork { head: PieceHead; levels: ReturnType<typeof pieceLevels> }

export async function layMap(j: MapJob): Promise<Result<MapWork, FileFault>> {
  const map = await unpack(j.file);
  if (!map.ok) return map;
  const m = map.value, w = 2 * m.rows, mean = new Float32Array(2 * MEANS);
  for (let k = 0; k < MEANS; k++) { let a = 0, b = 0, n = 0; for (let y = Math.floor(k * m.rows / MEANS); y < Math.floor((k + 1) * m.rows / MEANS); y++) for (let x = 0; x < w; x += 8) { a += m.data[y * w + x]!; b += m.data[w * m.rows + y * w + x]!; n++; } mean[2 * k] = a / n / 255 * m.cloud; mean[2 * k + 1] = b / n / 255 * m.dye; }
  return succeeded({ rows: m.rows, levels: levels(m, j.radiusKm, j.steep), mean });
}
export async function layPiece(file: ArrayBuffer): Promise<Result<PieceWork, FileFault>> {
  const piece = await unpackPiece(file);
  if (!piece.ok) return piece;
  const { data, ...head } = piece.value;
  return succeeded({ head, levels: pieceLevels({ ...head, data }) });
}

export interface NamedMap extends MapJob { name: string }
export interface ColumnLight { name: KindName; channels: readonly (readonly number[])[] }
export interface NamedPiece { file: ArrayBuffer; name: string }
const move = (j: NamedPiece) => [j.file];

// source: tools/perf/arrivals.test.ts, Saturn
export const giantPlan = { id: 'giant-planets', jobs: {
  map: { estimateMs: 1100, keep: 'giant-map-1', key: (j: NamedMap) => JSON.stringify([j.name, j.radiusKm, j.steep]), move },
  piece: { estimateMs: 1100, keep: 'giant-piece-1', key: (j: NamedPiece) => j.name, move },
  light: { estimateMs: 400, keep: 'giant-light-2', key: (j: ColumnLight) => JSON.stringify([j.name, j.channels]) },
} } satisfies Plan;

type Gap = () => number;
export function mapLaid(j: NamedMap, reason: Reason, jobs?: Jobs, signal?: AbortSignal, gapPx?: Gap): Promise<Result<MapWork, FileFault>> {
  return jobs ? jobs.request(giantPlan, 'map', j, reason, signal, gapPx) : layMap(j);
}
export function pieceLaid(j: NamedPiece, gapPx?: Gap): Promise<Result<PieceWork, FileFault>> {
  return typeof Worker === 'undefined' ? layPiece(j.file) : work().request(giantPlan, 'piece', j, 'screen', undefined, gapPx);
}
