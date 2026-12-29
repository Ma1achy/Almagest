/** The old sea's foam (sea-maker/core/src/foam.rs) on the chip: pages of the last eleven seconds of breaking round the eye, made anew after a jump and carried on while the clock runs. Metres on the plane of the waves. */
import froth from '../../../shaders/photometric/planet/sea-froth.wgsl?raw';
import common from '../../../shaders/photometric/planet/sea-common.wgsl?raw';
import read from '../../../shaders/photometric/planet/sea-read.wgsl?raw';
import { computePipeline } from '../../gpu/pipelines';
import { resolveWgslModule } from '../../gpu/wgsl-modules';
import type { SeaRender } from '../../planet/sea';

export const FOAM_CELLS = 512, FOAM_PAGES = 4, WINDOW_S = 11;
export const frothCode = () => resolveWgslModule('sea-froth.wgsl', { 'sea-froth.wgsl': froth, 'sea-common.wgsl': common, 'sea-read.wgsl': read });
/** Half the sides of the pages, m, as the old views have them: from low down, and from over 400 m. */
const LOW = [30, 150, 700, 3000], HIGH = [400, 1600, 6400];
/** How long before now each step stands that makes the window: fine for the fronts, coarse for old foam (foam.rs `ages`). */
export const AGES: readonly number[] = (() => { const a: number[] = []; for (let t = 0; t < WINDOW_S; t += t < 3 ? 0.15 : 0.45) a.push(t); return a.reverse(); })();
/** Steps of a new window in one frame; the longest step of the clock that still carries the pages on; and the shortest that is worth one, s. */
const AT_ONCE = 3, LONGEST_S = 0.6, SHORTEST_S = 0.05;

export type Page = readonly [x: number, y: number, half: number];
export interface FoamWant { /** The eye on the plane, and its height, m. */ at: readonly [number, number]; high: number; /** The way it looks along the plane; none where it looks down. */ ahead: readonly [number, number] | null; seconds: number; /** Whatever makes these waves others: the sea, its wind, the place of its plane. */ waves: string }
interface Pages { slot: 0 | 1; at: number; pages: readonly Page[]; key: string; waves: string }
/** One step: the pages it makes, the moment, s since the step before; `first`: nothing is remembered; `show`: they are whole and are handed on. */
export interface FoamStep { slot: 0 | 1; seconds: number; dt: number; first: boolean; show: boolean; pages: readonly Page[] }

/** What has to be done when: no chip here. */
export class FoamClock {
  shown: Pages | null = null; private build: Pages & { from: number; done: number } | null = null; private want: FoamWant | null = null; private turn = NaN; private high = false;
  /** A window is being made. */
  get making() { return !!this.build; }
  /** Where the pages lie for an eye: a lattice, and eight ways to look, so that small steps change nothing. */
  private pagesOf(w: FoamWant): readonly Page[] {
    this.high = w.high > (this.high ? 360 : 440);
    if (!w.ahead) this.turn = NaN; else { const a = Math.atan2(w.ahead[1], w.ahead[0]) / (Math.PI / 4); if (!(Math.abs(((a - this.turn) % 8 + 12) % 8 - 4) < 0.8)) this.turn = Math.round(a); }
    const c = Number.isNaN(this.turn) ? [0, 0] : [Math.cos(this.turn * Math.PI / 4), Math.sin(this.turn * Math.PI / 4)];
    return (this.high ? HIGH : LOW).map(h => { const grid = h / 4; return [Math.round((w.at[0] + 0.8 * h * c[0]!) / grid) * grid, Math.round((w.at[1] + 0.8 * h * c[1]!) / grid) * grid, h] as const; });
  }
  /** `null`: no foam is wanted here. */
  ask(w: FoamWant | null): void {
    this.want = w; if (!w) { this.shown = this.build = null; return; }
    const t = w.seconds, s = this.shown, b = this.build; if (s && (s.waves !== w.waves || t < s.at - 1e-3 || t - s.at > LONGEST_S)) this.shown = null;
    if (b && (b.waves !== w.waves || t < b.from - 1e-3 || t - Math.max(b.from, b.at) > 30)) this.build = null;
    const pages = this.pagesOf(w), key = JSON.stringify(pages);
    // A window that is begun is finished, also when the eye has moved on: else a moving eye would never see one.
    if (!this.build && this.shown?.key !== key) this.build = { slot: this.shown?.slot === 0 ? 1 : 0, at: -Infinity, pages, key, waves: w.waves, from: t, done: 0 };
  }
  /** The steps of this frame, in order. */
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

/** The levels at which foam shows (sea-maker/core/examples/levels.rs), by wind and page, over the rms fold. */
export interface Levels { from: number; step: number; winds: number; of: Float32Array }
export const levelsOf = (b: ArrayBuffer): Levels => { const f = new Float32Array(b); return { from: f[0]!, step: f[1]!, winds: f[2]!, of: f.subarray(6) }; };
/** The state of the foam and its levels, as old-foam.wgsl reads them: 6 rows and 40. `pages`: null, the water alone; `tall`: height of the sea, m, kept with the last page. */
export function foamRows(l: Levels, sg: number, wind: number, way: readonly [number, number], seconds: number, pages: readonly Page[] | null, tall: number): Float32Array<ArrayBuffer> {
  const o = new Float32Array(4 * 46), row = Math.min(Math.max((wind - 5) / 4, 0), 1), kinds = pages?.length === HIGH.length ? [4, 5, 6] : [0, 1, 2, 3], x = Math.min(Math.max((wind - l.from) / l.step, 0), l.winds - 1.001), i = Math.floor(x), f = x - i;
  o.set([sg, row * row * (3 - 2 * row), wind, pages ? 2 : 1, ...way, seconds, FOAM_CELLS]); pages?.forEach((p, k) => o.set(p, 8 + 4 * k)); o[23] = tall;
  kinds.forEach((kind, k) => { for (let s = 0; s < 32; s++) { const at = (w: number) => l.of[(w * 7 + kind) * 32 + s]!; o[24 + 32 * k + s] = sg * (at(i) * (1 - f) + at(i + 1) * f); } });
  o.set(l.of.subarray(l.winds * 7 * 32, l.winds * 7 * 32 + 32), 24 + 128); return o;
}

/** Bytes of one step of one page in the buffer of steps: eight numbers, then the moment. */
const ROW = 256, MOST = (AT_ONCE + 1) * FOAM_PAGES + 1;
export class LivingFoam {
  readonly clock = new FoamClock(); bytes = 0;
  private readonly kept: GPUBuffer[] = []; private readonly given: GPUBuffer; private readonly rows: GPUBuffer; private groups: GPUBindGroup[] = []; private pipe: GPUComputePipeline | null = null; private gone = false; private readonly data = new Float32Array(MOST * ROW / 4);
  /** `sg`: rms fold of its long waves. */
  constructor(private readonly device: GPUDevice, private readonly sea: SeaRender, private readonly sg: number, ready: () => void) {
    const n = FOAM_CELLS, B = GPUBufferUsage, buf = (label: string, size: number, usage: number) => { this.bytes += size; return device.createBuffer({ label, size, usage }); };
    for (let i = 0; i < 2; i++) this.kept.push(buf('sea foam kept', FOAM_PAGES * n * n * 8, B.STORAGE)); this.given = buf('sea foam given', FOAM_PAGES * n * n * 8, B.STORAGE | B.COPY_SRC); this.rows = buf('sea foam steps', MOST * ROW, B.UNIFORM | B.COPY_DST | B.COPY_SRC);
    const C = GPUShaderStage.COMPUTE, own = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: C, buffer: { type: 'storage' } }, { binding: 1, visibility: C, buffer: { type: 'storage' } }, { binding: 2, visibility: C, buffer: { type: 'uniform', hasDynamicOffset: true, minBindingSize: 32 } }] });
    this.groups = this.kept.map(b => device.createBindGroup({ layout: own, entries: [{ binding: 0, resource: { buffer: b } }, { binding: 1, resource: { buffer: this.given } }, { binding: 2, resource: { buffer: this.rows, size: 32 } }] }));
    computePipeline(device, 'sea froth', { label: 'sea froth', layout: device.createPipelineLayout({ bindGroupLayouts: [...sea.reading.layouts, own] }), compute: { module: device.createShaderModule({ label: 'sea froth', code: frothCode() }), entryPoint: 'grow' } })
      .then(p => { if (!this.gone) { this.pipe = p; ready(); } }, (e: unknown) => { console.error('The foam cannot be drawn.', e); });
  }
  get here() { return !!this.pipe; }
  /** After the waves of the present moment are laid. */
  encode(enc: GPUCommandEncoder, now: number, between?: () => void): void {
    const steps = this.pipe ? this.clock.steps() : []; if (!steps.length) return;
    const f = this.data, put = (row: number, v: readonly number[]) => f.set(v, row * ROW / 4); let row = 0;
    for (const s of steps) for (let k = 0; k < s.pages.length; k++) put(row++, [s.dt, Number(s.first), this.sg, FOAM_CELLS, ...s.pages[k]!, k, s.seconds]); put(row, [0, 0, 0, 0, 0, 0, 0, 0, now]);
    this.device.queue.writeBuffer(this.rows, 0, f, 0, (row + 1) * ROW / 4); let at = 0, there = now;
    const go = (seconds: number, r: number) => { if (seconds !== there) { this.sea.moment(enc, this.rows, r * ROW + 32); there = seconds; } };
    for (const s of steps) {
      go(s.seconds, at);
      for (let k = 0; k < s.pages.length; k++) { const c = enc.beginComputePass({ label: 'sea froth' }); c.setPipeline(this.pipe!); this.sea.reading.groups.forEach((g, i) => c.setBindGroup(i, g)); c.setBindGroup(2, this.groups[s.slot]!, [(at + k) * ROW]); c.dispatchWorkgroups(FOAM_CELLS / 8, FOAM_CELLS / 8); c.end(); }
      at += s.pages.length; if (s.show) this.hand(enc, s.pages.length); between?.();
    }
    go(now, row);
  }
  /** The pages into the squares behind the waves, four a page. */
  private hand(enc: GPUCommandEncoder, pages: number): void {
    const n = FOAM_CELLS; for (let k = 0; k < pages; k++) for (let q = 0; q < 4; q++) enc.copyBufferToTexture({ buffer: this.given, offset: 8 * (k * n * n + (q >> 1) * 256 * n + (q & 1) * 256), bytesPerRow: 8 * n, rowsPerImage: 256 }, { texture: this.sea.tiles.tiles, origin: [0, 0, this.sea.spare + 4 * k + q] }, [256, 256, 1]);
  }
  destroy(): void { this.gone = true; for (const b of [...this.kept, this.given, this.rows]) b.destroy(); }
}
