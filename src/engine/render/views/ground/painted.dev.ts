import type { GroundRead } from './decode.dev';
import { NO_PAGE } from './picture.dev';
import { findCracks } from './cracks.dev';
import { groundReport, type GroundFault } from './report.dev';
import { findSeams, LIGHT_STEP } from './seams.dev';
import { groundTruth } from './truth.dev';

export type GroundPaint = 'cracks' | 'light-seams' | 'shaded-by' | 'ground-faults';
export interface PaintedGround { readonly widthPx: number; readonly heightPx: number; readonly pixels: Float32Array<ArrayBuffer>; readonly faults?: readonly GroundFault[] }
// source: OURS, a find is one pixel, so what is painted of it reaches this far to each side
const AROUND_PX = 2;
const NO_RELIEF = [1, 0, 1] as const;

export function paintGround(read: GroundRead, what: GroundPaint): PaintedGround {
  const { picture, ground, eye } = read, { widthPx, heightPx, page } = picture, pixels = new Float32Array(4 * page.length);
  const put = (n: number, value: number, colour?: readonly number[]) => { pixels.set([...colour ?? [-1, 0, 0], value], 4 * n); };
  const ring = (n: number, value: number) => {
    const x = n % widthPx, y = Math.floor(n / widthPx);
    for (let v = Math.max(0, y - AROUND_PX); v <= Math.min(heightPx - 1, y + AROUND_PX); v++) for (let u = Math.max(0, x - AROUND_PX); u <= Math.min(widthPx - 1, x + AROUND_PX); u++)
      if (Math.max(Math.abs(u - x), Math.abs(v - y)) === AROUND_PX) put(v * widthPx + u, value);
  };
  for (let n = 0; n < page.length; n++) put(n, what === 'cracks' && page[n] !== NO_PAGE ? 0 : -1);
  switch (what) {
    case 'cracks': {
      const truth = groundTruth(picture, ground, eye);
      for (const { pixel, gapPx } of truth.gaps()) if (gapPx > pixels[4 * pixel + 3]!) put(pixel, gapPx);
      for (let n = 0; n < page.length; n++) if (page[n] === NO_PAGE && truth.through(n)) put(n, 2);
      for (const { pixel, widePx } of findCracks(picture, truth.says).found) { put(pixel, widePx); ring(pixel, widePx); }
      break;
    }
    case 'light-seams':
      findSeams(picture, [{ name: 'light', unit: 'share of the mean', values: picture.light, shareOfMean: true, leastStep: LIGHT_STEP }], (pixel, border, of, step) => {
        if (of === 'light' && border !== 'inside' && step > pixels[4 * pixel + 3]!) put(pixel, step);
      });
      break;
    case 'shaded-by': {
      const { pages, shadedBy } = picture;
      if (shadedBy) for (let n = 0; n < page.length; n++) if (page[n] !== NO_PAGE && shadedBy[n] !== NO_PAGE) {
        const seen = pages[page[n]!]!, by = pages[shadedBy[n]!]!;
        put(n, Math.max(0, seen.level - by.level), by.relief === false ? NO_RELIEF : undefined);
      }
      break;
    }
    case 'ground-faults': {
      const { worst } = groundReport(read, 'all', Infinity);
      for (const { x, y, of } of worst) ring(y * widthPx + x, { crack: 2, seam: 1, light: 0 }[of]);
      return { widthPx, heightPx, pixels, faults: worst };
    }
  }
  return { widthPx, heightPx, pixels };
}
