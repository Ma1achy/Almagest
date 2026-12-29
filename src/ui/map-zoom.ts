/** The map's one zoom, from a world out to its galaxy: how far the eye is says what it looks at. Plain numbers, m. */
import { between, type Rows, type V3 } from './travel';

/** Steps the arrows go by; the wheel passes through all between them. */
export type Step = 0 | .5 | 1 | 2 | 3;
export const STEP_NAMES: Record<Step, string> = { 0: 'World', .5: 'Moons', 1: 'Star system', 2: 'Stars near', 3: 'Galaxy' };
/** A step: its middle, and from how far it fills the picture. */
export interface Stop { step: Step; centre: V3; far: number; /** How the eye stands there by itself. */ rows: Rows }

/** What the eye looks at from so far. Between two steps the middle goes over evenly with the distance, so what one leaves never leaps out of the picture. */
export function middleAt(stops: readonly Stop[], far: number): V3 {
  const i = stops.findIndex(s => s.far >= far); if (i === 0) return stops[0]!.centre; if (i < 0) return stops[stops.length - 1]!.centre;
  const a = stops[i - 1]!, b = stops[i]!, k = (far - a.far) / (b.far - a.far); return a.centre.map((x, j) => x + (b.centre[j]! - x) * k) as V3;
}
/** How the eye stands so far off, for who has not turned the map: from one step's stand over to the next one's, by ratios of distance. */
export function standAt(stops: readonly Stop[], far: number): Rows {
  const i = stops.findIndex(s => s.far >= far); if (i === 0) return stops[0]!.rows; if (i < 0) return stops[stops.length - 1]!.rows;
  const a = stops[i - 1]!, b = stops[i]!, t = Math.log(far / a.far) / Math.log(b.far / a.far); return between(a.rows, b.rows, t * t * (3 - 2 * t));
}
/** The step one is nearest to, by ratios. */
export const stepAt = (stops: readonly Stop[], far: number): Step => stops.reduce((a, b) => Math.abs(Math.log(b.far / far)) < Math.abs(Math.log(a.far / far)) ? b : a).step;
/** As far as the wheel may go: from close over the first to somewhat past the last. */
export const held = (stops: readonly Stop[], far: number) => Math.min(2.5 * stops[stops.length - 1]!.far, Math.max(.45 * stops[0]!.far, far));
/** A round length near `about`: 1, 2 or 5 and noughts. */
export function round125(about: number): number { const p = 10 ** Math.floor(Math.log10(about)), m = about / p; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p; }
