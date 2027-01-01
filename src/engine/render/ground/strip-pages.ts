import { dot, len, sub, unit, type Vector3 } from '../../../core/math/vec';
import type { FlatRows } from '../debug-picture/rows';
import type { FlatView } from '../debug-picture/view';
import { FACET_WORDS, FACETS, GROUND_CELL_M, SHELL_AT, SOIL_WORDS } from '../matter/surface/soil';
import { sight, type Sight } from '../picture/projection';
import type { Strip } from '../things/hits/strips';
import type { PageRun } from './draws';

// source: OURS, a flat round box that holds the page and lies on the ball of its world
interface Disc { readonly centreM: Vector3; readonly up: Vector3; readonly wideM: number; readonly highM: number }
const discs = new WeakMap<Uint32Array, Disc>();

// source: soil.ts soilRows, the middle of each facet and the length of one of its sides, which is no shorter than half of the longest
export function pageDisc(rows: Uint32Array): Disc {
  const known = discs.get(rows);
  if (known) return known;
  const floats = new Float32Array(rows.buffer, rows.byteOffset, rows.length), cells = new Int32Array(rows.buffer, rows.byteOffset, rows.length);
  const middles = Array.from({ length: FACETS }, (_, i): Vector3 => [0, 1, 2].map(k => cells[FACET_WORDS * i + 4 + k]! * GROUND_CELL_M + floats[FACET_WORDS * i + k]!) as Vector3);
  const centreM = [0, 1, 2].map(k => middles.reduce((sum, at) => sum + at[k]!, 0) / FACETS) as Vector3;
  const up = unit(centreM), sideM = Math.max(...middles.map((_, i) => 2 * floats[FACET_WORDS * i + 11]!));
  const off = middles.map(at => { const way = sub(at, centreM), high = dot(way, up); return { high: Math.abs(high), wide: Math.sqrt(Math.max(0, len(way) ** 2 - high ** 2)) }; });
  const disc = { centreM, up, wideM: Math.max(...off.map(({ wide }) => wide)) + sideM, highM: Math.max(...off.map(({ high }) => high)) + sideM };
  discs.set(rows, disc);
  return disc;
}

// source: OURS, the first and the last row and column of the picture that each page can touch, by its slot; none where the page lies beside the picture or behind the eye
export type PageBoxes = Float32Array;
// source: OURS, the look through another place of the pixel, and the rounding of 32 bits
const MARGIN_PX = 2;
const CELL_PX = 32;
const NOWHERE = [Infinity, -Infinity, Infinity, -Infinity] as const;

export function pageBoxes({ soil, soilSlots }: { readonly soil: FlatRows; readonly soilSlots: ReadonlyMap<Uint32Array, number> }, view: FlatView, [width, height]: readonly [number, number]): PageBoxes {
  const out = new Float32Array(4 * soil.count), eyes = new Map<number, { eye: Sight; metres: number; focalPx: number }>(), { floats, stride } = view.rows;
  for (let slot = 0; slot < soil.count; slot++) out.set([-Infinity, Infinity, -Infinity, Infinity], 4 * slot);
  for (const [rows, slot] of soilSlots) {
    const at = slot * SOIL_WORDS, frame = soil.words[at + 3]!;
    let seen = eyes.get(frame);
    if (!seen) eyes.set(frame, seen = { eye: sight(view, frame), metres: floats[frame * stride + 15]!, focalPx: floats[frame * stride + 11]! });
    const { centreM: c, up, wideM, highM } = pageDisc(rows), { eye: { eye, camera }, metres, focalPx } = seen;
    const [right, down, ahead] = camera([c[0] - eye[0] * metres, c[1] - eye[1] * metres, c[2] - eye[2] * metres]), [upRight, upDown, upAhead] = camera(up);
    const thickM = highM + Math.max(Math.abs(soil.floats[at + SHELL_AT]!), Math.abs(soil.floats[at + SHELL_AT + 1]!));
    const reach = (along: number) => thickM * Math.abs(along) + wideM * Math.sqrt(Math.max(0, 1 - along * along)), aheadM = reach(upAhead);
    const nowhere = () => { for (let k = 0; k < 4; k++) out[4 * slot + k] = NOWHERE[k]!; };
    if (ahead < -aheadM) { nowhere(); continue; }
    // source: OURS, a page beside the eye has no edge on the plane of the picture; the planes through the eye and every so many pixels tell where it can be
    const near = ahead <= aheadM;
    for (const [k, middle, upAt, wholePx] of [[0, down, upDown, height], [2, right, upRight, width]] as const) {
      let first = Infinity, end = -Infinity;
      if (near) {
        const side = (px: number, sign: number) => {
          const t = (px - wholePx / 2) / focalPx, along = upAt - t * upAhead;
          return sign * (middle - t * ahead) + thickM * Math.abs(along) + wideM * Math.sqrt(Math.max(0, 1 + t * t - along * along)) >= 0;
        };
        for (let from = 0; from < wholePx; from += CELL_PX) if (side(from - MARGIN_PX, 1) && side(from + CELL_PX + MARGIN_PX, -1)) { first = Math.min(first, from); end = from + CELL_PX; }
      } else {
        const beside = reach(upAt), low = middle - beside, high = middle + beside;
        first = wholePx / 2 + focalPx * low / (ahead + Math.sign(low) * aheadM) - MARGIN_PX;
        end = wholePx / 2 + focalPx * high / (ahead - Math.sign(high) * aheadM) + MARGIN_PX;
      }
      if (first >= wholePx || end <= 0) { nowhere(); break; }
      out[4 * slot + k] = first;
      out[4 * slot + k + 1] = end;
    }
  }
  return out;
}

// source: OURS, a few pages off the strip cost less than a draw of their own
const GAP_PAGES = 8;

const touches = (boxes: PageBoxes, slot: number, { rowStart, rowCount, left, wide }: Strip) =>
  boxes[4 * slot]! < rowStart + rowCount && boxes[4 * slot + 1]! > rowStart && boxes[4 * slot + 2]! < left + wide && boxes[4 * slot + 3]! > left;

export function runsIn(runs: readonly PageRun[], boxes: PageBoxes, strip: Strip): PageRun[] {
  const out: PageRun[] = [];
  for (const { firstPage, pages, vertices } of runs) for (let slot = firstPage; slot < firstPage + pages; slot++) {
    if (!touches(boxes, slot, strip)) continue;
    const last = out.at(-1), end = last && last.firstPage + last.pages;
    if (last && last.vertices === vertices && last.firstPage >= firstPage && slot - end! <= GAP_PAGES) last.pages = slot + 1 - last.firstPage;
    else out.push({ firstPage: slot, pages: 1, vertices });
  }
  return out;
}

export function pagesIn(boxes: PageBoxes, strip: Strip): number {
  let pages = 0;
  for (let slot = 0; slot < boxes.length / 4; slot++) if (touches(boxes, slot, strip)) pages++;
  return pages;
}
