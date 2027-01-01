import { dot } from '../../../../core/math/vec';
import { NO_PAGE, normalOf, offSlopeM, rayOf, slopeAt, type GroundPicture } from './picture.dev';

export interface Channel { readonly name: string; readonly unit: string; readonly values: Float32Array; readonly shareOfMean?: true; readonly leastStep: number }
export type BorderKind = 'inside' | 'facet' | 'page' | 'level';
export interface Spread { readonly pairs: number; readonly median: number; readonly per100: number; readonly per1000: number; readonly worst: number }
export interface Seam {
  readonly of: string;
  readonly unit: string;
  readonly border: BorderKind;
  readonly step: number;
  readonly longPx: number;
  readonly pixel: number;
  readonly beside: readonly [number, number];
  readonly levels: readonly [number, number];
}
export interface Seams { readonly steps: Readonly<Record<string, Readonly<Record<BorderKind, Spread>>>>; readonly found: readonly Seam[] }

// source: ESTIMATE, a border shorter than this is told from the grain of the ground by nothing
const LEAST_LONG_PX = 8;
// source: Student 1908, a mean four of its own errors from nothing is chance once in some ten thousand
const SURE = 4;
// source: ESTIMATE, a slope that shows under a twentieth of its breadth moves by more than its pixel from ray to ray
const LEAST_FACING = .05;
// source: ESTIMATE, a crest bends the ground about as much two pixels beside a border as on it; a seam stands out by some times that
const OVER_NEAR = 4;
// source: OURS, ground a pixel or more behind the slope before it is one hill behind another; wider steps between pages are told by truth.dev.ts gaps from their heights
const ONE_LAND_PX = 1;
const KINDS = ['inside', 'facet', 'page', 'level'] as const;

export function spreadOf(steps: readonly number[]): Spread {
  const sorted = Float64Array.from(steps).sort(), at = (share: number) => sorted[Math.max(0, Math.ceil(share * sorted.length) - 1)] ?? 0;
  return { pairs: sorted.length, median: at(.5), per100: at(.99), per1000: at(.999), worst: at(1) };
}

// source: Weber 1834, Fechner 1860: a hundredth of the light beside it is the least step an eye tells
export const LIGHT_STEP = .02, HEIGHT_STEP_PX = .5, TURN_STEP_DEG = 1;

interface Line { sum: number; squares: number; before: number; after: number; n: number; pixel: number; largest: number; border: BorderKind; beside: readonly [number, number] }

export function findSeams(picture: GroundPicture & { readonly facet?: Int32Array }, channels: readonly Channel[] = [], each?: (pixel: number, border: BorderKind, of: string, step: number) => void): Seams {
  const { widthPx, heightPx, page, facet, pages, awayM } = picture;
  const means = channels.map(({ values, shareOfMean }) => {
    if (!shareOfMean) return 1;
    let sum = 0, n = 0;
    for (let i = 0; i < page.length; i++) if (page[i] !== NO_PAGE && values[i]! > 0) { sum += values[i]!; n++; }
    return n ? sum / n : 1;
  });
  const told = [{ name: 'height', unit: 'px', leastStep: HEIGHT_STEP_PX }, { name: 'turn', unit: 'degrees', leastStep: TURN_STEP_DEG }, ...channels];
  const steps = told.map(() => ({ inside: [] as number[], facet: [] as number[], page: [] as number[], level: [] as number[] }));
  const lines = told.map(() => new Map<string, Line>());
  const inOne = (a: number, b: number) => page[a] === page[b] && (!facet || facet[a] === facet[b]);
  for (const [dx, dy] of [[1, 0], [0, 1]] as const) for (let y = 3 * dy; y < heightPx - 4 * dy; y++) for (let x = 3 * dx; x < widthPx - 4 * dx; x++) {
    const along = dy * widthPx + dx, a = y * widthPx + x, b = a + along;
    if (page[a] === NO_PAGE || page[b] === NO_PAGE || ![1, 2, 3].every(k => inOne(a - k * along, a) && inOne(b, b + k * along))) continue;
    const there = slopeAt(picture, a, b), back = slopeAt(picture, b, a);
    if (Math.min(there.facing, back.facing) < LEAST_FACING) continue;
    const apartPx = Math.max(Math.abs(there.awayM - awayM[b]!) / there.pixelM, Math.abs(back.awayM - awayM[a]!) / back.pixelM);
    if (apartPx > ONE_LAND_PX) continue;
    const kind: BorderKind = page[a] !== page[b] ? pages[page[a]!]!.level !== pages[page[b]!]!.level ? 'level' : 'page' : facet && facet[a] !== facet[b] ? 'facet' : 'inside';
    const flip = kind !== 'inside' && (page[a]! > page[b]! || page[a] === page[b] && facet![a]! > facet![b]!), sign = flip ? -1 : 1;
    const beside = flip ? [page[b]!, page[a]!] as const : [page[a]!, page[b]!] as const;
    const wideM = awayM[a]! / picture.focalPx, beyond = (at: (p: number) => number, from = a) => at(from + along) - at(from) - (at(from) - at(from - along) + at(from + 2 * along) - at(from + along)) / 2;
    const eye = rayOf(picture, a);
    const turnAt = (p: number) => Math.acos(Math.min(1, Math.max(-1, -dot(normalOf(picture, p), eye)))) * 180 / Math.PI;
    const riseAt = (p: number) => (offSlopeM(picture, p, p + along) - offSlopeM(picture, p + along, p)) / 2 / wideM;
    told.forEach((_, k) => {
      const of = k === 1 ? turnAt : (p: number) => channels[k - 2]!.values[p]! / means[k - 2]!, stepAt = (from: number) => k === 0 ? riseAt(from) : beyond(of, from), step = stepAt(a);
      if (!Number.isFinite(step)) return;
      steps[k]![kind].push(Math.abs(step));
      each?.(a, kind, told[k]!.name, Math.abs(step));
      if (kind === 'inside') return;
      const key = beside.join('/') + (kind === 'facet' ? '/' + Math.min(facet![a]!, facet![b]!) + '/' + Math.max(facet![a]!, facet![b]!) : '') + (dx ? 'x' : 'y');
      const line = lines[k]!.get(key) ?? { sum: 0, squares: 0, before: 0, after: 0, n: 0, pixel: a, largest: 0, border: kind, beside };
      line.sum += sign * step; line.squares += step * step; line.n++;
      // source: OURS, two pixels off, the nearest steps that do not cross the border
      line.before += sign * stepAt(a - 2 * along);
      line.after += sign * stepAt(a + 2 * along);
      if (Math.abs(step) > line.largest) { line.largest = Math.abs(step); line.pixel = a; }
      lines[k]!.set(key, line);
    });
  }
  const found: Seam[] = [];
  told.forEach(({ name, unit, leastStep }, k) => {
    for (const { sum, squares, before, after, n, pixel, border, beside } of lines[k]!.values()) {
      if (n < LEAST_LONG_PX) continue;
      const step = Math.abs(sum / n), error = Math.sqrt(Math.max(0, squares / n - step * step) / n);
      if (step < leastStep || step < SURE * error || step < OVER_NEAR * Math.max(Math.abs(before), Math.abs(after)) / n) continue;
      found.push({ of: name, unit, border, step, longPx: n, pixel, beside, levels: [pages[beside[0]]!.level, pages[beside[1]]!.level] });
    }
  });
  found.sort((p, q) => q.step * q.longPx - p.step * p.longPx);
  const table = Object.fromEntries(told.map(({ name }, k) => [name, Object.fromEntries(KINDS.map(kind => [kind, spreadOf(steps[k]![kind])])) as Record<BorderKind, Spread>]));
  return { steps: table, found };
}
