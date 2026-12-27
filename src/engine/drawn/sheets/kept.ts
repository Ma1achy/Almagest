/**
 * Runs of its mergers that were made before (tools/drawn/keep-mergers.ts): where every star stands at the scene's own moment and at the end of its time. The stars' pull on one another takes the
 * processor a quarter of a minute, where the first engine's card did it at once. A merger that was changed, or whose time goes on, is run.
 */
import type { Params } from '../lines/params';
import { mergerParamsOf } from './merger/sim';

export interface Kept { chosen: Float32Array; horizon: Float32Array }
/** Whole numbers of 16 bits, three a star, the two ends one after the other; `step`: the length of one; `at`: where a run begins, in numbers. */
export interface KeptIndex { [run: string]: { at: number; stars: number; step: number } }
/** A run's name: all that it follows from. */
export function runName(P: Params): string { let h = 2166136261; for (const c of JSON.stringify(Object.entries(mergerParamsOf(P)).sort(([a], [b]) => a < b ? -1 : 1))) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h.toString(16).padStart(8, '0'); }
export function recalled(P: Params, index: KeptIndex, all: Int16Array): Kept | undefined {
  const r = index[runName(P)]; if (!r || all.length < r.at + 6 * r.stars) return; const end = (from: number) => { const out = new Float32Array(4 * r.stars); for (let i = 0; i < r.stars; i++) for (let c = 0; c < 3; c++) out[4 * i + c] = r.step * all[from + 3 * i + c]!; return out; };
  return { chosen: end(r.at), horizon: end(r.at + 3 * r.stars) };
}
