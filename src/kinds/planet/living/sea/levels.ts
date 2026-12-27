import froth from '../../shaders/sea-froth.wgsl?raw';
import common from '../../shaders/sea-common.wgsl?raw';
import read from '../../shaders/sea-read.wgsl?raw';
import { resolveWgslModule } from '../../../../engine/gpu/wgsl-modules';

export const FOAM_CELLS = 512, FOAM_PAGES = 4, WINDOW_S = 11;
export const frothCode = () => resolveWgslModule('sea-froth.wgsl', { 'sea-froth.wgsl': froth, 'sea-common.wgsl': common, 'sea-read.wgsl': read });
const LOW_M = [30, 150, 700, 3000], HIGH_M = [400, 1600, 6400];
export const AGES: readonly number[] = (() => { const a: number[] = []; for (let t = 0; t < WINDOW_S; t += t < 3 ? 0.15 : 0.45) a.push(t); return a.reverse(); })();
/** Steps of a new window in one frame; the longest step of the clock that still carries the pages on; and the shortest that is worth one, s. */
export const AT_ONCE = 3;
const LONGEST_S = 0.6, SHORTEST_S = 0.05;

export type Page = readonly [x: number, y: number, half: number];
export interface FoamWant { /** The eye on the plane, and its height, m. */ at: readonly [number, number]; high: number;   ahead: readonly [number, number] | null; seconds: number;   waves: string }
interface Pages { slot: 0 | 1; at: number; pages: readonly Page[]; key: string; waves: string }
export interface FoamStep { slot: 0 | 1; seconds: number; dt: number; first: boolean; show: boolean; pages: readonly Page[] }

export class FoamClock {
  shown: Pages | null = null; private build: Pages & { from: number; done: number } | null = null; private want: FoamWant | null = null; private turn = NaN; private high = false;
  get making() { return !!this.build; }
  private pagesOf(w: FoamWant): readonly Page[] {
    this.high = w.high > (this.high ? 360 : 440);
    if (!w.ahead) this.turn = NaN; else { const a = Math.atan2(w.ahead[1], w.ahead[0]) / (Math.PI / 4); if (!(Math.abs(((a - this.turn) % 8 + 12) % 8 - 4) < 0.8)) this.turn = Math.round(a); }
    const c = Number.isNaN(this.turn) ? [0, 0] : [Math.cos(this.turn * Math.PI / 4), Math.sin(this.turn * Math.PI / 4)];
    return (this.high ? HIGH_M : LOW_M).map(h => { const grid = h / 4; return [Math.round((w.at[0] + 0.8 * h * c[0]!) / grid) * grid, Math.round((w.at[1] + 0.8 * h * c[1]!) / grid) * grid, h] as const; });
  }
  ask(w: FoamWant | null): void {
    this.want = w; if (!w) { this.shown = this.build = null; return; }
    const t = w.seconds, s = this.shown, b = this.build; if (s && (s.waves !== w.waves || t < s.at - 1e-3 || t - s.at > LONGEST_S)) this.shown = null;
    if (b && (b.waves !== w.waves || t < b.from - 1e-3 || t - Math.max(b.from, b.at) > 30)) this.build = null;
    const pages = this.pagesOf(w), key = JSON.stringify(pages);
    if (!this.build && this.shown?.key !== key) this.build = { slot: this.shown?.slot === 0 ? 1 : 0, at: -Infinity, pages, key, waves: w.waves, from: t, done: 0 };
  }
  steps(): FoamStep[] {
    const o: FoamStep[] = [], w = this.want, b = this.build; if (!w) return o;
    if (b) for (let i = 0; i < AT_ONCE && this.build; i++) {
      const first = b.done === 0, seconds = b.done < AGES.length ? b.from - AGES[b.done]! : Math.min(b.at + 0.15, w.seconds), dt = first ? 0 : seconds - b.at; b.at = seconds; b.done++;
      const show = b.done >= AGES.length && b.at >= w.seconds - 1e-3; o.push({ slot: b.slot, seconds, dt, first, show, pages: b.pages }); if (show) { this.shown = b; this.build = null; }
    }
    const s = this.shown; if (s && w.seconds - s.at >= SHORTEST_S) { o.push({ slot: s.slot, seconds: w.seconds, dt: w.seconds - s.at, first: false, show: true, pages: s.pages }); s.at = w.seconds; }
    return o;
  }
}

export interface Levels { from: number; step: number; winds: number; of: Float32Array }
export const levelsOf = (b: ArrayBuffer): Levels => { const f = new Float32Array(b); return { from: f[0]!, step: f[1]!, winds: f[2]!, of: f.subarray(6) }; };
/** The state of the foam and its levels, as old-foam.wgsl reads them: 6 rows and 40. `pages`: null, the water alone; `tall`: height of the sea, m, kept with the last page. */
export function foamRows(l: Levels, sg: number, wind: number, way: readonly [number, number], seconds: number, pages: readonly Page[] | null, tall: number): Float32Array<ArrayBuffer> {
  const o = new Float32Array(4 * 46), row = Math.min(Math.max((wind - 5) / 4, 0), 1), kinds = pages?.length === HIGH_M.length ? [4, 5, 6] : [0, 1, 2, 3], x = Math.min(Math.max((wind - l.from) / l.step, 0), l.winds - 1.001), i = Math.floor(x), f = x - i;
  o.set([sg, row * row * (3 - 2 * row), wind, pages ? 2 : 1, ...way, seconds, FOAM_CELLS]); pages?.forEach((p, k) => o.set(p, 8 + 4 * k)); o[23] = tall;
  kinds.forEach((kind, k) => { for (let s = 0; s < 32; s++) { const at = (w: number) => l.of[(w * 7 + kind) * 32 + s]!; o[24 + 32 * k + s] = sg * (at(i) * (1 - f) + at(i + 1) * f); } });
  o.set(l.of.subarray(l.winds * 7 * 32, l.winds * 7 * 32 + 32), 24 + 128); return o;
}
