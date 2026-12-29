/** Where the maps of cloud and the blocks of star depth lie for an eye: the settings of the old pictures (planet-clouds sheets3.sh) by the height they were made for. Lengths in km. */
import type { SheetAt, V3, VolAt } from './march/sky';

interface Set_ { /** Up to this height of the eye. */ under: number; name: string; /** half, cells, ahead */ pages: readonly (readonly [number, number, number])[]; /** half, cells, levels, top, ahead */ vols: readonly (readonly [number, number, number, number, number])[] }
export const SETS: readonly Set_[] = [
  { under: 2, name: 'ground-noon', pages: [[42, 2800, 24], [300, 1300, 100]], vols: [[42, 560, 60, 7, 24], [250, 500, 36, 18, 80]] },
  { under: 60, name: 'plane', pages: [[110, 3600, 80], [500, 1700, 200]], vols: [[110, 760, 50, 8, 80], [500, 500, 36, 18, 200]] },
  { under: 3000, name: 'low-orbit', pages: [[540, 3600, 440], [1900, 2400, 900]], vols: [[540, 900, 40, 18, 440], [1900, 700, 30, 18, 900]] },
  { under: Infinity, name: 'globe-full', pages: [[11000, 6000, 0]], vols: [] },
];
/**
 * Share of the hills' height at which air and cloud end over them. The old pictures from orbit had no hills (sheets3.sh, no --relief): rays went on to the smooth sphere. Lower down the hills must
 * stand in the air. Between the plane's settings and the height of the old low orbit the share falls evenly with the logarithm of the height, so that a descent shows no step.
 */
export const hillsAt = (altKm: number) => { const x = Math.min(Math.max(Math.log(altKm / 60) / Math.log(380 / 60), 0), 1); return altKm > 0 ? 1 - x * x * (3 - 2 * x) : 1; };
export const setFor = (altKm: number) => SETS.find(s => altKm < s.under)!;
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (v: V3): V3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
/** The eye's way over the ground; north where it looks straight down. */
export function onward(at: V3, fwd: V3): V3 { const k = dot(at, fwd), v: V3 = [fwd[0] - k * at[0], fwd[1] - k * at[1], fwd[2] - k * at[2]]; if (Math.hypot(...v) > 1e-3) return unit(v); const n: V3 = [-at[2] * at[0], -at[2] * at[1], 1 - at[2] * at[2]]; return Math.hypot(...n) > 1e-6 ? unit(n) : [1, 0, 0]; }
/** Cells are a multiple of 8, so that the clear table's blocks are whole. */
const whole = (n: number) => Math.max(8 * Math.round(n / 8), 64);
/** `share`: cells a side over those of the old pictures. */
export function placed(at: V3, fwd: V3, altKm: number, radiusKm: number, share = 1): { name: string; sheets: SheetAt[]; vols: VolAt[] } {
  const s = setFor(altKm), on = onward(at, fwd), ahead = (km: number): V3 => { const a = km / radiusKm; return unit([0, 1, 2].map(i => at[i]! * Math.cos(a) + on[i]! * Math.sin(a)) as unknown as V3); };
  return { name: s.name, sheets: s.pages.map(([half, size, a]) => ({ c: ahead(a), half, size: whole(size * share) })), vols: s.vols.map(([half, cells, levels, top, a]) => ({ c: ahead(a), half, cells, levels, top })) };
}
/** Largest share of the old size whose maps fit in so many bytes, 32 a cell. */
export function shareFor(altKm: number, bytes: number): number { const s = setFor(altKm), all = s.pages.reduce((t, p) => t + 32 * p[1] ** 2, 0); return Math.min(1, Math.sqrt(bytes / all) * 0.995); }
