import { clamp } from '../../../../core/math/vec';
import type { SkySeen } from '../../../../engine/render/volume/clouds/gives';

export interface PagePlan { readonly halfKm: number; readonly size: number; readonly aheadKm: number }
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
    heaps: { halfKm: 13, cells: 520, topKm: 4 }, storms: { halfKm: 26, cells: 440, topKm: 17.5, reachKm: 48 } },
  { underKm: 60, pages: [{ halfKm: 110, size: 2600, aheadKm: 70 }, { halfKm: 500, size: 1700, aheadKm: 200 }],
    depths: [{ halfKm: 110, cells: 560, levels: 40, topKm: 16, aheadKm: 70 }, { halfKm: 500, cells: 400, levels: 36, topKm: 18, aheadKm: 200 }],
    heaps: { halfKm: 28, cells: 700, topKm: 4.5 }, storms: { halfKm: 26, cells: 440, topKm: 17.5, reachKm: 90 } },
  { underKm: 3000, pages: [{ halfKm: 540, size: 2600, aheadKm: 440 }, { halfKm: 1900, size: 2000, aheadKm: 900 }],
    depths: [{ halfKm: 540, cells: 700, levels: 40, topKm: 18, aheadKm: 440 }, { halfKm: 1900, cells: 500, levels: 30, topKm: 18, aheadKm: 900 }] },
  { underKm: Infinity, pages: [{ halfKm: 9000, size: 2900, aheadKm: 0 }], depths: [] },
];
// source: OURS, the first sky is laid at a sixth of the width so that it stands within seconds, the next at a half, the last whole
export const SHARPNESS = [1 / 6, 1 / 2, 1] as const;
const LEAST_CELLS = 64, FINE_WIDE = [256, 512, 1024] as const;

const eighths = (cells: number) => Math.max(LEAST_CELLS, 8 * Math.round(cells / 8));

export const setAt = (heightKm: number) => SETS.findIndex(({ underKm }) => heightKm < underKm);
export const looksAhead = (set: number) => SETS[set]!.pages.some(({ aheadKm }) => aheadKm > 0);

export function skyPlan({ set: chosen, sharp }: Pick<SkySeen, 'set' | 'sharp'>, radiusKm: number): SkyPlan {
  const set = SETS[chosen]!, share = SHARPNESS[sharp]!;
  const mostKm = 0.5 * Math.PI * radiusKm;
  const grown = <T extends TowerPlan>(plan: T | undefined) => plan && { ...plan, cells: eighths(plan.cells * Math.max(share, 0.4)) };
  const pages = set.pages.map(page => ({ ...page, halfKm: Math.min(page.halfKm, mostKm), size: eighths(page.size * share) }));
  const depths = set.depths.map(depth => ({ ...depth, halfKm: Math.min(depth.halfKm, mostKm), cells: eighths(depth.cells * clamp(share, 0.3, 1)), levels: Math.max(12, Math.round(depth.levels * Math.max(share, 0.5))) }));
  const farKm = Math.max(...pages.map(({ halfKm, aheadKm }) => Math.SQRT2 * halfKm + aheadKm));
  const whole = 2 * farKm > mostKm;
  return { pages, depths, heaps: grown(set.heaps), storms: grown(set.storms),
    fineWide: whole ? Math.min(FINE_WIDE[sharp]!, 512) : FINE_WIDE[sharp]!, fineReachKm: whole ? Math.PI * radiusKm : 1.1 * farKm + 2 * Math.PI * radiusKm / FINE_WIDE[sharp]! * 3 };
}
