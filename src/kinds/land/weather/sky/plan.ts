import { SKY_BUFFER_BYTES } from '../../../../engine/render/memory/room';
import { BILLOW_SIDE, BLURRED_SIDE } from './layer';
import { inSteps } from '../../../../engine/render/level/disc';
import { PAGE_WORDS } from '../../../../engine/render/volume/clouds/page-blocks';
import type { SkySeen } from '../../../../engine/render/volume/clouds/gives';

export interface PagePlan { readonly halfKm: number; readonly size: number; readonly aheadKm: number; readonly cutKm?: number }
// source: OURS, a page that a finer one will follow keeps patterns half as wide as its cells: cut at the whole cell the sky over low Earth was 12 % darker than in its last page, so it is 3 %
export const roughly = (page: PagePlan): PagePlan => ({ ...page, cutKm: page.halfKm / page.size });
export interface DepthPlan { readonly halfKm: number; readonly cells: number; readonly levels: number; readonly topKm: number; readonly aheadKm: number }
export interface TowerPlan { readonly halfKm: number; readonly cells: number; readonly topKm: number }
export interface SkyPlan {
  readonly fineWide: number;
  readonly fineReachKm: number;
  readonly pages: readonly PagePlan[];
  readonly depths: readonly DepthPlan[];
  readonly heaps?: TowerPlan;
  readonly storms?: TowerPlan & { readonly reachKm: number };
}

// source: cloud/planet-clouds-4 sheets4.sh, the pages, star depths, grown heaps and grown storms of storm-day, plane, trade, low-orbit and globe-full
interface Set_ { readonly underKm: number; readonly pages: readonly PagePlan[]; readonly depths: readonly DepthPlan[]; readonly heaps?: TowerPlan; readonly storms?: TowerPlan & { readonly reachKm: number } }
const SETS: readonly Set_[] = [
  { underKm: 3, pages: [{ halfKm: 60, size: 1900, aheadKm: 0 }, { halfKm: 400, size: 1500, aheadKm: 0 }],
    depths: [{ halfKm: 60, cells: 450, levels: 56, topKm: 17, aheadKm: 0 }, { halfKm: 380, cells: 420, levels: 36, topKm: 18, aheadKm: 0 }],
    heaps: { halfKm: 13, cells: 520, topKm: 4 }, storms: { halfKm: 26, cells: 440, topKm: 17.5, reachKm: 90 } },
  { underKm: 60, pages: [{ halfKm: 110, size: 2600, aheadKm: 70 }, { halfKm: 500, size: 1700, aheadKm: 200 }],
    depths: [{ halfKm: 110, cells: 560, levels: 40, topKm: 16, aheadKm: 70 }, { halfKm: 500, cells: 400, levels: 36, topKm: 18, aheadKm: 200 }],
    heaps: { halfKm: 28, cells: 700, topKm: 4.5 }, storms: { halfKm: 26, cells: 440, topKm: 17.5, reachKm: 90 } },
  // source: cinematic-light orbit.sh, the pages of orbit-sunrise reach beyond the limb
  { underKm: 3000, pages: [{ halfKm: 700, size: 2400, aheadKm: 1000 }, { halfKm: 1900, size: 2000, aheadKm: 1300 }],
    depths: [{ halfKm: 1900, cells: 800, levels: 40, topKm: 18, aheadKm: 1300 }] },
  { underKm: Infinity, pages: [{ halfKm: 9000, size: 2900, aheadKm: 0 }], depths: [] },
];
// source: OURS, a sketch of the pages alone, laid in a tenth of a second, goes before the towers
// source: OURS, millions of words for the pages, the grown clouds and the star depths of a sky: the first stands within seconds, and the last leaves half of the 128 MB that a chip must bind to all other matter
export const SHARPNESS = [{ pages: 0.08, grown: 0, depths: 0.02 }, { pages: 0.6, grown: 1.2, depths: 0.2 }, { pages: 2.5, grown: 3, depths: 0.6 }, { pages: 6, grown: 5.5, depths: 1.2 }] as const;
// source: OURS, a chip that binds 384 MB and more holds a sky two and a half times as large
export const ROOMY_BYTES = 384 << 20;
const ROOMY = 2.5;
const HALVES_A_WORD = 2, MILLION = 1e6;
const LEAST_CELLS = 64, SKETCH_CELLS = 40, FINE_WIDE = [128, 256, 512, 1024] as const, WHOLE_WIDE = [64, 256, 512, 512] as const;

const eighths = (cells: number, least = LEAST_CELLS) => Math.max(least, 8 * Math.floor(cells / 8));
const total = (words: readonly number[]) => words.reduce((sum, x) => sum + x, 0);
const fitting = (words: number, millions: number, across: 2 | 3) => Math.min(1, (millions * MILLION / Math.max(words, 1)) ** (1 / across));

export const setAt = (heightKm: number) => SETS.findIndex(({ underKm }) => heightKm < underKm);
export const looksAhead = (set: number) => SETS[set]!.pages.some(({ aheadKm }) => aheadKm > 0);

// source: clouds/pages.wgsl, page_cloud_at, the widest lumps of a page are 3.4 km and are gone where a pixel is 1.55 km; no grown clouds stand in a sky seen from so far
const LUMPS_GONE_KM = 2;
export const needsLumps = ({ texelKm = 0 }: Pick<SkySeen, 'texelKm'>) => texelKm < LUMPS_GONE_KM;

type Asked = Pick<SkySeen, 'set' | 'roomy' | 'texelKm'>;
const LAST = SHARPNESS.length - 1;
const same = (a: SkyPlan, b: SkyPlan) => JSON.stringify(a) === JSON.stringify(b);
// source: OURS, a cell of a page is no wider than a pixel where the world is nearest, so its clouds lie within half a pixel of their place
export function texelFor(seen: Omit<Asked, 'texelKm'>, radiusKm: number, pixelKm: number, before?: number): number | undefined {
  if (!(pixelKm > 0)) return;
  const texelKm = inSteps(pixelKm, before);
  if (!same(skyPlan({ ...seen, sharp: LAST, texelKm }, radiusKm), skyPlan({ ...seen, sharp: LAST }, radiusKm))) return texelKm;
  return needsLumps({ texelKm }) ? undefined : LUMPS_GONE_KM;
}
export function lastSharp(seen: Asked, radiusKm: number): number {
  const finest = skyPlan({ ...seen, sharp: LAST }, radiusKm);
  return SHARPNESS.findIndex((_, sharp) => same(skyPlan({ ...seen, sharp }, radiusKm), finest));
}

export function wholeDisc({ set }: Asked): boolean {
  const { pages, depths } = SETS[set]!;
  return pages.length === 1 && !depths.length;
}

const hasTowers = ({ heaps, storms }: Pick<SkyPlan, 'heaps' | 'storms'>) => !!heaps || !!storms;
// source: OURS, a page is laid by many hands at a quarter, a half and the whole of its cells, each shown as it comes; those of a sky with grown clouds need the clouds first and are laid by one
const SHARES = [0.25, 0.5, 1] as const;
export function sharesOf(plan: SkyPlan, sketch: SkyPlan): number[] {
  if (hasTowers(plan)) return [];
  const before = SHARES.slice(0, -1).filter(share => plan.pages.some(({ size }, i) => size * share > 1.5 * sketch.pages[i]!.size));
  return before.length ? [...before, 1] : [];
}
export const pagesAt = ({ pages }: SkyPlan, share: number): readonly PagePlan[] => share === 1 ? pages
  : pages.map(page => roughly({ ...page, size: eighths(page.size * share) }));

export function nextSharp({ set }: Asked, sharp: number, last: number): number {
  return sharp >= 0 && !hasTowers(SETS[set]!) ? last : sharp + 1;
}

export function skyPlan({ set: chosen, sharp, roomy, texelKm = 0 }: Asked & Pick<SkySeen, 'sharp'>, radiusKm: number): SkyPlan {
  const set = SETS[chosen]!, base = SHARPNESS[sharp]!, towers = [set.heaps, set.storms].filter(plan => plan !== undefined);
  const large = roomy && sharp === LAST ? ROOMY : 1;
  const noiseWords = 2 * (needsLumps({ texelKm }) ? BILLOW_SIDE : BLURRED_SIDE) ** 3;
  // source: spanCount(1888) takes 1,919,808 bytes. Reserve 2 MiB per page including headers and per tower plan for its footprint and outer layers.
  const overheadBytes = (set.pages.length + towers.length) * (2 << 20);
  const available = ((SKY_BUFFER_BYTES - overheadBytes) / 4 - noiseWords) / MILLION;
  const grownRoom = large * base.grown, depthRoom = large * base.depths;
  const pagesRoom = Math.min(large * base.pages + (towers.length ? 0 : grownRoom), available - (towers.length ? grownRoom : 0) - (set.depths.length ? depthRoom : 0));
  const mostKm = 0.5 * Math.PI * radiusKm;
  const pageShare = fitting(total(set.pages.map(({ size }) => PAGE_WORDS * size ** 2)), pagesRoom, 2);
  const grownShare = fitting(total(towers.map(({ cells, halfKm, topKm }) => cells ** 3 * topKm / (2 * halfKm))), grownRoom, 3);
  const depthShare = fitting(total(set.depths.map(({ cells, levels }) => cells ** 2 * levels / HALVES_A_WORD)), depthRoom, 3);
  const grown = <T extends TowerPlan>(plan: T | undefined) => grownRoom && plan ? { ...plan, cells: eighths(plan.cells * grownShare) } : undefined;
  // source: OURS, a page is cut in eighths, so eight cells more than are seen
  const seenCells = (halfKm: number) => texelKm ? 2 * Math.min(halfKm, mostKm) / texelKm + 8 : Infinity;
  const seenWide = WHOLE_WIDE.find(wide => 2 * Math.PI * radiusKm / wide <= texelKm) ?? Infinity;
  const last = sharp < SHARPNESS.length - 1 ? skyPlan({ set: chosen, sharp: SHARPNESS.length - 1, roomy, texelKm }, radiusKm).pages : undefined;
  const pages = set.pages.map((page, i) => {
    const own = { ...page, halfKm: Math.min(page.halfKm, mostKm), size: eighths(Math.min(page.size * pageShare, seenCells(page.halfKm))) };
    return last && last[i]!.size > own.size ? roughly(own) : own;
  });
  const depths = set.depths.map(depth => ({ ...depth, halfKm: Math.min(depth.halfKm, mostKm), cells: eighths(Math.min(depth.cells * depthShare, seenCells(depth.halfKm)), sharp ? LEAST_CELLS : SKETCH_CELLS), levels: Math.max(12, Math.round(depth.levels * depthShare)) }));
  const farKm = Math.max(...pages.map(({ halfKm, aheadKm }) => Math.SQRT2 * halfKm + aheadKm));
  const whole = 2 * farKm > mostKm;
  return { pages, depths, heaps: grown(set.heaps), storms: grown(set.storms),
    fineWide: whole ? Math.min(WHOLE_WIDE[sharp]!, seenWide) : FINE_WIDE[sharp]!, fineReachKm: whole ? Math.PI * radiusKm : 1.1 * farKm + 2 * Math.PI * radiusKm / FINE_WIDE[sharp]! * 3 };
}
