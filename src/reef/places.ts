/** Where the living reefs are seen from: their pictures by place, without their makers, for the page. */
import views from './views.json';

/** The pictures, by their maker's names. An eighth, `bleached`, waits for the sizes of its two thousand shapes (tools/reef/shapes.ts bleached). */
export const REEF_VIEWS = ['garden-10m', 'garden-2m', 'garden-20cm', 'reef-wall', 'fish-school', 'kelp-forest', 'seagrass-bank', 'vent-colony', 'drifters'] as const;
export type ReefView = typeof REEF_VIEWS[number];
/** Five grounds, two of them in the deep, each with its pictures, the first where none is asked for. */
export const REEFS = { 'reef-garden': ['garden-10m', 'garden-2m', 'garden-20cm', 'reef-wall', 'fish-school'], 'reef-kelp': ['kelp-forest'], 'reef-grass': ['seagrass-bank'], 'reef-vents': ['vent-colony'], 'reef-drift': ['drifters'] } as const satisfies Readonly<Record<string, readonly ReefView[]>>;
export type ReefId = keyof typeof REEFS;
export const REEF_IDS = Object.keys(REEFS) as readonly ReefId[];
export const isReef = (id: string): id is ReefId => id in REEFS;
export const reefOf = (id: ReefId, cam?: string): ReefView => (REEFS[id] as readonly ReefView[]).find(v => v === cam) ?? REEFS[id][0];
/** Eye and what it looks at, m, z from the level of the sea; width of the view and the sun's azimuth from x to y and height, degrees; living pigment, mg/m3, silt, g/m3, and brown matter of its water, 1/m. Made by tools/reef/shapes.ts. */
export interface ReefSeen { eye: [number, number, number]; look: [number, number, number]; fov: number; sun: [number, number]; sea: readonly number[] }
export const reefSeen = (v: ReefView): ReefSeen => (views as unknown as Record<ReefView, ReefSeen>)[v];
