import { dot, len, sub, unit, type Vector3 } from '../../../core/math/vec';
import type { FlatRows } from '../debug-picture/rows';
import type { FlatView } from '../debug-picture/view';
import { FACET_WORDS, FACETS, GROUND_CELL_M, HEADER, SHELL_AT } from '../matter/surface/soil';
import { sight, type Sight } from '../picture/projection';
import type { Strip } from '../things/hits/strips';
import type { PageRun } from './draws';

// source: OURS, a flat round box that holds the page and lies on the ball of its world
interface Disc { readonly centreM: Vector3; readonly up: Vector3; readonly wideM: number; readonly highM: number; readonly areaM2: number; readonly bodyM: number; readonly shellM: number; readonly frame: number }
interface Kept { readonly version: number; readonly disc: Disc | undefined }
// source: OURS, the page of the browser gets the rows of the soil and no list of who made them, and they are changed in place, so a disc is made when its row has gone out to the chip and kept until the next one has
const kept = new WeakMap<FlatRows, Kept[]>();

// source: soil.ts soilRows, the middle, the normal and the length of one side of each facet, no shorter than half of its longest; no corner lies further from the middle than two thirds of the longest, and it lies on the plane of the facet
const CORNER_SPANS = 4 / 3;
function discOf({ words, floats }: FlatRows, at: number): Disc | undefined {
  const cells = new Int32Array(words.buffer, words.byteOffset, words.length), first = at + HEADER;
  const middles = Array.from({ length: FACETS }, (_, i): Vector3 => { const f = first + FACET_WORDS * i; return [cells[f + 4]! * GROUND_CELL_M + floats[f]!, cells[f + 5]! * GROUND_CELL_M + floats[f + 1]!, cells[f + 6]! * GROUND_CELL_M + floats[f + 2]!]; });
  const centreM = [0, 1, 2].map(k => middles.reduce((sum, m) => sum + m[k]!, 0) / FACETS) as Vector3, up = unit(centreM);
  let sideM = 0, cornerM = 0, bodyM = 0, highM = 0;
  middles.forEach((middle, i) => {
    const way = sub(middle, centreM), high = dot(way, up);
    const f = first + FACET_WORDS * i, reachM = CORNER_SPANS * floats[f + 11]!, level = floats[f + 8]! * up[0] + floats[f + 9]! * up[1] + floats[f + 10]! * up[2];
    sideM = Math.max(sideM, reachM);
    bodyM = Math.max(bodyM, Math.abs(high));
    highM = Math.max(highM, Math.abs(high) + reachM * Math.sqrt(Math.max(0, 1 - level * level)));
    cornerM = Math.max(cornerM, Math.sqrt(Math.max(0, dot(way, way) - high * high)));
  });
  if (!(sideM > 0) || !Number.isFinite(cornerM + bodyM + sideM + len(centreM))) return undefined;
  return { centreM, up, wideM: cornerM + sideM, highM: highM * (1 + 1e-6), areaM2: 2 * (cornerM + .375 * sideM) ** 2, bodyM,
    shellM: Math.max(Math.abs(floats[at + SHELL_AT]!), Math.abs(floats[at + SHELL_AT + 1]!)), frame: words[at + 3]! };
}

export function pageDisc(soil: FlatRows, slot: number): Disc | undefined {
  let all = kept.get(soil);
  if (!all) kept.set(soil, all = []);
  const version = soil.writtenVersionOf(slot), known = all[slot];
  if (known?.version === version) return known.disc;
  // source: OURS, what the chip draws is then written over here already, and no bound can be read from it
  if (!version || soil.waits(slot)) return undefined;
  const disc = discOf(soil, slot * soil.stride);
  all[slot] = { version, disc };
  return disc;
}

// source: OURS, the first and the last row and column of the picture that each page can touch, by its slot, and the share of that rectangle that its box covers; none where the page lies beside the picture or behind the eye
export type PageBoxes = Float32Array;
// source: OURS, the look through another place of the pixel, and the rounding of 32 bits
const MARGIN_PX = 2;
const CELL_PX = 32;
const BOX = 5;
const ANYWHERE = [-Infinity, Infinity, -Infinity, Infinity, 1] as const;
const NOWHERE = [Infinity, -Infinity, Infinity, -Infinity, 0] as const;

export function pageBoxes(soil: FlatRows, view: FlatView, [width, height]: readonly [number, number]): PageBoxes {
  const out = new Float32Array(BOX * soil.count), eyes = new Map<number, { eye: Sight; metres: number; focalPx: number }>(), { floats, stride } = view.rows;
  for (let slot = 0; slot < soil.count; slot++) {
    const disc = pageDisc(soil, slot);
    if (!disc) { out.set(ANYWHERE, BOX * slot); continue; }
    const { frame } = disc;
    let seen = eyes.get(frame);
    if (!seen) eyes.set(frame, seen = { eye: sight(view, frame), metres: floats[frame * stride + 15]!, focalPx: floats[frame * stride + 11]! });
    if (!(seen.metres > 0) || !(seen.focalPx > 0)) {
      out.set(ANYWHERE, BOX * slot);
      continue;
    }
    const { centreM: c, up, wideM, highM, areaM2, bodyM, shellM } = disc, { eye: { eye, camera }, metres, focalPx } = seen;
    const [right, down, ahead] = camera([c[0] - eye[0] * metres, c[1] - eye[1] * metres, c[2] - eye[2] * metres]), [upRight, upDown, upAhead] = camera(up);
    const thickM = highM + shellM;
    const reach = (along: number) => thickM * Math.abs(along) + wideM * Math.sqrt(Math.max(0, 1 - along * along)), aheadM = reach(upAhead);
    const nowhere = () => { for (let k = 0; k < BOX; k++) out[BOX * slot + k] = NOWHERE[k]!; };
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
      out[BOX * slot + k] = first;
      out[BOX * slot + k + 1] = end;
    }
    const top = BOX * slot, farM = Math.max(len([right, down, ahead]), 1e-6), facing = Math.min(1, Math.abs((right * upRight + down * upDown + ahead * upAhead) / farM));
    const coveredPx = (focalPx / farM) ** 2 * (areaM2 * facing + 2 * (bodyM + shellM) * Math.sqrt(2 * areaM2 * (1 - facing * facing)));
    if (out[top + 1]! > out[top]!) out[top + 4] = Math.min(1, coveredPx / Math.max(1, (out[top + 1]! - out[top]!) * (out[top + 3]! - out[top + 2]!)));
  }
  return out;
}

// source: OURS, a few pages off the strip cost less than a draw of their own
const GAP_PAGES = 8;

const touches = (boxes: PageBoxes, slot: number, { rowStart, rowCount, left, wide }: Strip) =>
  boxes[BOX * slot]! < rowStart + rowCount && boxes[BOX * slot + 1]! > rowStart && boxes[BOX * slot + 2]! < left + wide && boxes[BOX * slot + 3]! > left;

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

const inRuns = (runs: readonly PageRun[], boxes: PageBoxes, strip: Strip, each: (slot: number) => number) => {
  let sum = 0;
  for (const { firstPage, pages } of runs) for (let slot = firstPage; slot < firstPage + pages; slot++) if (touches(boxes, slot, strip)) sum += each(slot);
  return sum;
};
// source: OURS, a row that no run draws may hold anything, so pages without a bound are counted among those drawn
export const unboundedIn = (runs: readonly Pick<PageRun, 'firstPage' | 'pages'>[], boxes: PageBoxes) =>
  runs.reduce((sum, { firstPage, pages }) => sum + Array.from({ length: pages }, (_, i) => Number(boxes[BOX * (firstPage + i)] === -Infinity && boxes[BOX * (firstPage + i) + 1] === Infinity)).reduce((a, b) => a + b, 0), 0);
export const pagesIn = (runs: readonly PageRun[], boxes: PageBoxes, strip: Strip) => inRuns(runs, boxes, strip, () => 1);

// source: OURS, a ray is walked for each pixel that the box of a page covers; a box is taken to cover its rectangle evenly
export const walksIn = (runs: readonly PageRun[], boxes: PageBoxes, strip: Strip) => inRuns(runs, boxes, strip, slot => {
  const at = BOX * slot, { rowStart, rowCount, left, wide } = strip;
  const rows = Math.min(boxes[at + 1]!, rowStart + rowCount) - Math.max(boxes[at]!, rowStart), columns = Math.min(boxes[at + 3]!, left + wide) - Math.max(boxes[at + 2]!, left);
  return rows * columns * boxes[at + 4]!;
});
