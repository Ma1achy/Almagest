import { findCracks, type Cracks } from './cracks.dev';
import { findLightFaults, type LightFaults } from './light.dev';
import type { GroundRead } from './decode.dev';
import { groundTruth } from './truth.dev';
import { NO_PAGE } from './picture.dev';
import { shadeSources } from './shade.dev';
import { findSeams, type Seams, type Spread } from './seams.dev';

export const PARTS = ['all', 'cracks', 'seams', 'light'] as const;
export type Part = typeof PARTS[number];
export interface GroundFault {
  readonly of: 'crack' | 'seam' | 'light';
  readonly kind: string;
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly unit: string;
  readonly pages: readonly string[];
  readonly levels: readonly number[];
  readonly longPx?: number;
}
export interface GroundReport {
  readonly summary: Readonly<Record<string, number>>;
  readonly steps?: Seams['steps'];
  readonly worst: readonly GroundFault[];
  readonly lines: readonly string[];
}
const short = (x: number) => Number.isFinite(x) ? Number(x.toPrecision(3)) : x;
export const say = ({ of, kind, x, y, size, unit, levels, pages, longPx }: GroundFault) =>
  `${kind} at ${x} ${y}: ${size === Infinity ? 'no ground behind' : short(size) + ' ' + unit}${longPx ? (of === 'light' ? ' over ' : ' along ') + longPx + ' px' : ''}${pages.length ? `, levels ${levels.join(' and ')}, pages ${pages.join(' and ')}` : ''}`;
const row = (name: string, s: Spread) => s.pairs ? `${name}: median ${short(s.median)}, 1 in 100 over ${short(s.per100)}, 1 in 1000 over ${short(s.per1000)}, worst ${short(s.worst)}, ${s.pairs} pairs` : `${name}: none in the picture`;

export function groundReport({ picture, ground: drawn, eye }: Pick<GroundRead, 'picture' | 'ground' | 'eye'>, part: Part = 'all', most = 10): GroundReport {
  const { widthPx, page, pages } = picture, faults: GroundFault[] = [], summary: Record<string, number> = {}, lines: string[] = [];
  let ground = 0;
  for (const p of page) if (p !== NO_PAGE) ground++;
  summary.groundPixels = ground;
  const at = (pixel: number) => ({ x: pixel % widthPx, y: Math.floor(pixel / widthPx) });
  const sides = (all: readonly number[]) => ({ pages: all.map(p => pages[p]!.address), levels: all.map(p => pages[p]!.level) });
  let steps: Seams['steps'] = {};
  if (part === 'all' || part === 'cracks') {
    const truth = groundTruth(picture, drawn, eye), gaps = truth.gaps(), { found, judged, aslant, crests }: Cracks = findCracks(picture, truth.says);
    summary['crests that look like cracks'] = crests;
    const holes: number[] = [];
    for (let n = 0; n < page.length; n++) if (page[n] === NO_PAGE && truth.through(n)) holes.push(n);
    summary['sky where the ground stands'] = holes.length;
    if (holes.length) { const { x, y } = at(holes[holes.length >> 1]!); faults.push({ of: 'crack', kind: 'sky where the ground stands', x, y, size: holes.length, unit: 'pixels in the picture', pages: [], levels: [] }); }
    summary['rims seen'] = gaps.length;
    summary['rims open by over a tenth of a pixel'] = gaps.filter(({ gapPx }) => gapPx > .1).length;
    const hidden = drawn.hiddenRims();
    summary['rims of pages under finer ones'] = hidden.pairs;
    summary['widest of them, in texels'] = short(hidden.worstTexels);
    for (const { pixel, gapPx, slots } of gaps) if (gapPx > .1) faults.push({ of: 'crack', kind: 'two pages apart at their rim', ...at(pixel), size: gapPx, unit: 'px', ...sides(slots) });
    for (const kind of ['sky', 'behind', 'before'] as const) summary['cracks ' + kind] = found.filter(c => c.kind === kind).length;
    summary['cracks not judged, too aslant'] = aslant;
    summary['cracks judged'] = judged;
    for (const { kind, pixel, gapM, beside } of found) faults.push({ of: 'crack', kind: { sky: 'sky through the ground', behind: 'gap onto ground behind', before: 'sliver before the ground' }[kind], ...at(pixel), size: gapM, unit: 'm', ...sides(beside.map(b => page[b]!)) });
  }
  if (part === 'all' || part === 'seams') {
    const seams = findSeams(picture, picture.open ? [{ name: 'open sky', unit: 'share', values: picture.open, leastStep: .02 }] : []);
    steps = { ...seams.steps };
    addSeams(seams);
  }
  if (part === 'all' || part === 'light') {
    const { dots, wrong, shade, lit }: LightFaults = findLightFaults(picture);
    for (const kind of ['shadow of the ground', 'shadow of stones or grain', 'turned from the sun', 'light missing'] as const) summary['dark dots, ' + kind] = dots.filter(d => d.kind === kind).length;
    if (picture.shadedBy) {
      const { shaded, tooWide, withoutRelief, worst: pairs } = shadeSources({ ...picture, shadedBy: picture.shadedBy });
      summary['pixels in the shade of the ground'] = shaded;
      summary['of them by a page more than one level wider'] = tooWide;
      summary['of them by a page without relief'] = withoutRelief;
      for (const { pixel, seen, by, levelsWider, relief, pixels } of pairs) faults.push({ of: 'light', kind: relief ? 'shade of a page too wide' : 'shade of a page without relief', ...at(pixel), size: levelsWider, unit: 'levels wider', longPx: pixels, pages: [seen, by], levels: [Number(seen.split('/')[1]), Number(by.split('/')[1])] });
    }
    summary['light that cannot be'] = wrong.length;
    for (const { kind, pixel, share, beside } of dots) faults.push({ of: 'light', kind: 'dark dot, ' + kind, ...at(pixel), size: share, unit: 'of the light beside it', ...sides(beside.map(b => page[b]!)) });
    for (const { kind, pixel } of wrong) faults.push({ of: 'light', kind, ...at(pixel), size: NaN, unit: '', ...sides([page[pixel]!]) });
    steps = { ...steps, 'light in shade': shade.steps.light!, 'light in the sun': lit.steps.light! };
    addSeams(shade, ' in shade');
    addSeams(lit, ' in the sun');
  }
  function addSeams({ found }: Seams, where = '') {
    for (const border of ['facet', 'page', 'level'] as const) for (const of of new Set(['height', 'turn', 'light', 'open sky'])) {
      const n = found.filter(s => s.border === border && s.of === of).length;
      if (n) summary[`seams of ${of}${where} at a ${border} edge`] = n;
    }
    for (const s of found) faults.push({ of: 'seam', kind: `step of ${s.of}${where} at a ${s.border} edge`, ...at(s.pixel), size: s.step, unit: s.unit, longPx: s.longPx, pages: s.beside.map(p => pages[p]!.address), levels: s.levels });
  }
  // source: OURS, the first of each kind before the second of any, so that one long list hides no other
  const ranks = new Map<string, number>(), ranked = faults.map(fault => ({ fault, rank: 0 }));
  ranked.sort((a, b) => (b.fault.longPx ?? 1) * weight(b.fault) - (a.fault.longPx ?? 1) * weight(a.fault));
  for (const r of ranked) { r.rank = ranks.get(r.fault.kind) ?? 0; ranks.set(r.fault.kind, r.rank + 1); }
  const worst = ranked.sort((a, b) => a.rank - b.rank).slice(0, most).map(({ fault }) => fault);
  for (const [name, value] of Object.entries(summary)) lines.push(name + ': ' + value);
  for (const [name, by] of Object.entries(steps)) for (const [kind, spread] of Object.entries(by)) if (spread.pairs) lines.push(row(`${name}, ${kind}`, spread));
  lines.push(...worst.map(say));
  return { summary, steps, worst, lines };
}
const weight = ({ of, size }: GroundFault) => of === 'light' ? 1 - (Number.isFinite(size) ? size : 0) : size === Infinity ? Number.MAX_VALUE / 1e6 : size;
