import { len, sub, type Vector3 } from '../../../core/math/vec';
import type { FlatRows } from '../debug-picture/rows';
import type { FlatView } from '../debug-picture/view';
import { FACET_WORDS, FACETS, GROUND_CELL_M, SHELL_AT, SOIL_WORDS } from '../matter/surface/soil';
import { sight, type Sight } from '../picture/projection';
import type { RowChunk } from '../picture/work-bounds';
import type { PageRun } from './draws';

interface Ball { readonly centreM: Vector3; readonly radiusM: number }
const balls = new WeakMap<Uint32Array, Ball>();

// source: soil.ts soilRows, the middle of each facet and the length of one of its sides, which is no shorter than half of the longest
export function pageBall(rows: Uint32Array): Ball {
  const known = balls.get(rows);
  if (known) return known;
  const floats = new Float32Array(rows.buffer, rows.byteOffset, rows.length), cells = new Int32Array(rows.buffer, rows.byteOffset, rows.length);
  const middles = Array.from({ length: FACETS }, (_, i): Vector3 => [0, 1, 2].map(k => cells[FACET_WORDS * i + 4 + k]! * GROUND_CELL_M + floats[FACET_WORDS * i + k]!) as Vector3);
  const centreM = [0, 1, 2].map(k => middles.reduce((sum, at) => sum + at[k]!, 0) / FACETS) as Vector3;
  const ball = { centreM, radiusM: Math.max(...middles.map((at, i) => len(sub(at, centreM)) + 2 * floats[FACET_WORDS * i + 11]!)) };
  balls.set(rows, ball);
  return ball;
}

/** The first and the last row of the picture that each page of ground can touch, by its slot. */
export type PageRows = Float32Array;
// source: OURS, the look through another place of the pixel, and the rounding of 32 bits
const MARGIN_PX = 2;

export function pageRows({ soil, soilSlots }: { readonly soil: FlatRows; readonly soilSlots: ReadonlyMap<Uint32Array, number> }, view: FlatView, height: number): PageRows {
  const out = new Float32Array(2 * soil.count), eyes = new Map<number, { eye: Sight; metres: number; focalPx: number }>(), { floats, stride } = view.rows;
  for (let slot = 0; slot < soil.count; slot++) out.set([-Infinity, Infinity], 2 * slot);
  for (const [rows, slot] of soilSlots) {
    const at = slot * SOIL_WORDS, frame = soil.words[at + 3]!;
    let seen = eyes.get(frame);
    if (!seen) eyes.set(frame, seen = { eye: sight(view, frame), metres: floats[frame * stride + 15]!, focalPx: floats[frame * stride + 11]! });
    const { centreM, radiusM } = pageBall(rows), { eye, metres, focalPx } = seen;
    const [, down, ahead] = eye.camera([0, 1, 2].map(k => centreM[k]! - eye.eye[k]! * metres) as Vector3);
    const reachM = radiusM + Math.max(Math.abs(soil.floats[at + SHELL_AT]!), Math.abs(soil.floats[at + SHELL_AT + 1]!));
    if (ahead <= reachM) continue;
    const edge = (y: number, outward: number) => height / 2 + focalPx * y / (ahead - Math.sign(y) * outward * reachM);
    out.set([edge(down - reachM, -1) - MARGIN_PX, edge(down + reachM, 1) + MARGIN_PX], 2 * slot);
  }
  return out;
}

// source: OURS, a few pages off the strip cost less than a draw of their own
const GAP_PAGES = 8;

export function runsIn(runs: readonly PageRun[], rows: PageRows, { rowStart, rowCount }: RowChunk): PageRun[] {
  const out: PageRun[] = [];
  for (const { firstPage, pages, vertices } of runs) for (let slot = firstPage; slot < firstPage + pages; slot++) {
    if (rows[2 * slot]! >= rowStart + rowCount || rows[2 * slot + 1]! <= rowStart) continue;
    const last = out.at(-1), end = last && last.firstPage + last.pages;
    if (last && last.vertices === vertices && last.firstPage >= firstPage && slot - end! <= GAP_PAGES) last.pages = slot + 1 - last.firstPage;
    else out.push({ firstPage: slot, pages: 1, vertices });
  }
  return out;
}
