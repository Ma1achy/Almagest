/**
 * The cloud passes of planet/ (cloud-light, cloud-march, cloud-resolve) in the engine: fed from the weather of a living planet, with the light and the
 * air of the body pass, before the trace, which reads their planes. All of it is for a sun of one unit; the trace puts in the real one.
 */
import { noteFault } from '../../../core/spawn';
import cloudLight from '../../../shaders/photometric/planet/cloud-light.wgsl?raw';
import cloudMarch from '../../../shaders/photometric/planet/cloud-march.wgsl?raw';
import cloudResolve from '../../../shaders/photometric/planet/cloud-resolve.wgsl?raw';
import common from '../../../shaders/photometric/planet/common.wgsl?raw';
import airCommon from '../../../shaders/photometric/planet/air-common.wgsl?raw';
import cloudCommon from '../../../shaders/photometric/planet/cloud-common.wgsl?raw';
import { resolveWgslModule } from '../../gpu/wgsl-modules';
import { CHEAP, DEFAULT, Planet as CloudPasses, type Camera, type Settings, type Sources } from '../../planet/planet';
import { MEAN, PHASE, SUN, airless, half, type AirData, type PageData } from '../../planet/data';
import { DEPTH, DEPTHS, LATER, LATERS, SKIES, SKY, grains, ANGLES } from '../air';
import type { V3 } from '../light';
import { unit } from '../land/noise';
import type { Globe } from './globe';
import type { LivingStore } from './living';
import type { Planet } from './record';
import { CLOUD_PAGES, WEATHER_STEP_H, finestKm, widthKm, type CloudJob } from './weather';

/** `clouds` of the record: this names all that bounds their cost, and no pass takes more than a sixteenth of its rays or a few slices of shadow a frame. `still` breaks that rule: every ray at once, for tools that draw one picture in software. `scale`: planes over the picture; `settle`: still pictures until the view stands. */
export const COSTS: Record<'cheap' | 'usual' | 'fine' | 'still', { scale: number; side: number; settle: number; set: Settings }> = {
  cheap: { scale: 1 / 3, side: 256, settle: 32, set: { ...CHEAP, lightPerFrame: 4, part: true } },
  usual: { scale: 1 / 2, side: 384, settle: 48, set: { ...DEFAULT, lightPerFrame: 6, part: true } },
  fine: { scale: 1, side: 512, settle: 64, set: { ...DEFAULT, quality: 1.2, lightPerFrame: 6, part: true } },
  still: { scale: 1, side: 512, settle: 3, set: { ...DEFAULT, block: 1, quality: 1.2, lightPerFrame: 96, part: true } },
};
const files = { 'common.wgsl': common, 'air-common.wgsl': airCommon, 'cloud-common.wgsl': cloudCommon, 'cloud-light.wgsl': cloudLight, 'cloud-march.wgsl': cloudMarch, 'cloud-resolve.wgsl': cloudResolve };
export const cloudSources = (): Sources => ({ 'cloud-light': resolveWgslModule('cloud-light.wgsl', files), 'cloud-march': resolveWgslModule('cloud-march.wgsl', files), 'cloud-resolve': resolveWgslModule('cloud-resolve.wgsl', files), 'air-view': '', 'planet-frame': '' });

/** The light tables that the march reads, from the air's own (air.ts airTables), for a sun of one unit. */
export function cloudAir(t: Float32Array, radiusKm: number, ground: V3): AirData {
  const out = airless(radiusKm), top = t[1]!, scale = t[2]!, low = radiusKm + t[3]!, clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b);
  const read = (o: number, [n, m]: readonly [number, number], y: number, x: number, c: number) => { const i = Math.min(Math.floor(y), n - 2), j = Math.min(Math.floor(x), m - 2), a = y - i, b = x - j, p = o + 4 * (i * m + j) + c, q = p + 4 * m; return (t[p]! * (1 - b) + t[p + 4]! * b) * (1 - a) + (t[q]! * (1 - b) + t[q + 4]! * b) * a; };
  const beam = (h: number, mu: number, c: number) => { const r = Math.max(radiusKm + h, low), e = -Math.sqrt(Math.max(1 - (low / r) ** 2, 0)); return h >= top ? 1 : Math.exp(-read(DEPTHS, DEPTH, Math.sqrt((r - low) / (top - t[3]!)) * (DEPTH[0] - 1), Math.sqrt(clamp((mu - e) / (1 - e), 0, 1)) * (DEPTH[1] - 1), c)); };
  const sky = (h: number, mu: number, c: number) => read(SKIES, SKY, clamp(h / (3 * scale), 0, 1) * (SKY[0] - 1), clamp((mu + 0.3) / 1.3, 0, 1) * (SKY[1] - 1), c), later = (h: number, mu: number, c: number) => read(LATERS, LATER, Math.sqrt(clamp(h / top, 0, 1)) * (LATER[0] - 1), clamp((mu + 0.4) / 1.4, 0, 1) * (LATER[1] - 1), c);
  const put = (o: Uint16Array, i: number, v: number[]) => { for (let k = 0; k < 4; k++) o[i * 4 + k] = half(v[k] ?? 1); };
  for (let j = 0; j < SUN[1]; j++) for (let i = 0; i < SUN[0]; i++) {
    const z = top * (j / (SUN[1] - 1)) ** 2, r = radiusKm + z, x = 2.02 * ((i + 0.5) / SUN[0]) ** 2 - 0.0104, h = Math.sqrt(z * (z + 2 * radiusKm)) / r, s = clamp((x + 0.0052) / 0.0104, 0, 1), lit = s * s * (3 - 2 * s);
    put(out.sun, j * SUN[0] + i, [0, 1, 2].map(c => lit * beam(z, Math.min(1, x - h), c)));
  }
  // Mean light of a place without the beam: the sky above, and below it the sea, ground and lower cloud that send some back.
  for (let j = 0; j < MEAN[1]; j++) for (let i = 0; i < MEAN[0]; i++) {
    const z = top * (j / (MEAN[1] - 1)) ** 2, q = 2 * (i + 0.5) / MEAN[0] - 1, mu = Math.sign(q) * q * q, fade = Math.exp(-Math.max(z - 3 * scale, 0) / scale);
    put(out.mean, j * MEAN[0] + i, [0, 1, 2].map(c => Math.max(0.5 * sky(z, mu, c) / Math.PI * fade, 0.5 * later(z, mu, c)) + 0.5 * later(z, mu, c) + 0.5 * ground[c]! * (beam(0, mu, c) * Math.max(mu, 0) + sky(0, mu, c)) / Math.PI));
  }
  const drop = dropPhase();
  for (let i = 0; i < PHASE; i++) {
    const at = Math.PI * ((i + 0.5) / PHASE) ** 2, x = Math.sqrt(at / Math.PI) * (ANGLES - 1), a = Math.min(Math.floor(x), ANGLES - 2), hg = (g: number) => (1 - g * g) / (1 + g * g - 2 * g * Math.cos(at)) ** 1.5;
    // Ice: a sharp peak, a wide part, and the ring at 22 degrees that hexagonal columns make.
    const ice = 0.55 * hg(0.92) + 0.44 * hg(0.45) + 0.9 * Math.exp(-(((at * 180 / Math.PI - 22.4) / (at * 180 / Math.PI < 22.4 ? 0.5 : 2.2)) ** 2));
    put(out.phase, i, [1, 1, 1]); put(out.phase, PHASE + i, [drop[a]! * (1 - x + a) + drop[a + 1]! * (x - a), ice, 0]);
  }
  out.top = top;
  return out;
}
let phase: Float64Array | null = null;
/** Of drops of 9 um, times 4 pi: rainbow and glory follow by themselves (Mie). */
const dropPhase = () => phase ??= grains({ depth: 1, radiusUm: 9, variance: 0.12, index: 1.333, absorbs: [[0.3, 1e-8], [1, 1e-8]] }, 0.55).phase.map(x => 4 * Math.PI * x);

export interface CloudView { at: V3; altKm: number; right: V3; up: V3; fwd: V3; focalPx: number; width: number; height: number; /** Ground axes, unit. */ sun: V3; hours: number }
export class LivingClouds {
  passes: CloudPasses | null = null;
  private building = false; private key = ''; private airKey = ''; private pagesOf: (V3 | null)[] = []; private pages: PageData[] = []; private hours = NaN; private job = false; private n = 0; private stood = 0; private last = ''; private asked = '';
  private planet: Planet | null = null; private failed = false;
  constructor(private readonly device: GPUDevice, private readonly store: LivingStore, private readonly again: () => void) {}

  /** Still something to come: pages, shadows, or rays of a view that stands. */
  get settling() { return !this.failed && (this.building || this.job || !this.passes || this.stood < COSTS[this.grade].settle); }
  /** Seen at least once with all its pages: enough for a quick look. */
  get seen() { return this.ready && !this.building && !this.job && this.stood > 0; }
  get grade(): keyof typeof COSTS { const c = this.planet?.clouds; return c && c !== 'off' ? c : 'usual'; }
  get ready() { return !!this.passes && this.pages.length === CLOUD_PAGES; }

  /** Once a frame. True where the planes are new and must be bound again. */
  update(p: Planet, globe: Globe, radiusM: number, v: CloudView, air: () => Float32Array, airKey: string, ground: V3): boolean {
    this.planet = p;
    const cost = COSTS[this.grade], R = radiusM / 1e3, w = Math.max(1, Math.round(v.width * cost.scale)), h = Math.max(1, Math.round(v.height * cost.scale)), key = JSON.stringify([w, h, this.grade, radiusM, p.gravity]);
    this.want(p, globe, radiusM, v, cost.side);
    if (key !== this.key || !this.passes) {
      if (this.pages.length === CLOUD_PAGES && !this.building && !(this.failed && key === this.asked)) {
        this.building = true; this.asked = key; this.failed = false;
        const top = 13.5 * Math.min(Math.max(9.81 / p.gravity, 0.5), 2);
        const light = cloudAir(air(), R, ground), pages = [...this.pages];
        // A second and a half of work the first time: the worker does it.
        (block ? Promise.resolve({ lumps: block }) : this.store.ask<{ lumps: Int8Array }>({ planet: p, radiusM, lumps: true })).then(({ lumps }) => CloudPasses.create(this.device, cloudSources(), light, pages, block = lumps, w, h, { ...cost.set, top })).then(x => {
          this.building = false;
          if (this.gone) { x.destroy(); return; }
          this.passes?.destroy(); this.passes = x; this.key = key; this.airKey = airKey; this.n = 0; this.last = ''; this.fresh = true; this.darken(); this.again();
        }, e => { this.building = false; this.failed = true; console.error('The clouds cannot be drawn.', e); });
      }
      if (!this.passes || key !== this.key) return false;
    }
    if (airKey !== this.airKey) { this.airKey = airKey; this.passes.setAir(cloudAir(air(), R, ground)); this.stood = 0; }
    const now = JSON.stringify([v.at, v.altKm, v.right, v.fwd, v.focalPx, v.sun.map(x => Math.round(x * 2e4))]);
    if (now !== this.last) { this.still = false; this.stood = 0; } else this.still = true;
    // Another light: every slice of shadow is to be renewed.
    const sun = JSON.stringify(v.sun.map(x => Math.round(x * 2e4))); if (sun !== this.sunOf) { this.sunOf = sun; this.darken(); }
    this.last = now;
    this.view = v;
    const fresh = this.fresh; this.fresh = false;
    if (this.settling) this.again();
    return fresh || this.ready;
  }
  private sunOf = '';
  /** Frames until all shadows are of the pages and the sun of now: rays gathered before that would keep what was. */
  private shading = 0;
  private darken() { const s = COSTS[this.grade].set; this.shading = Math.ceil(s.lightSlices * CLOUD_PAGES / s.lightPerFrame); this.stood = 0; }
  private fresh = false; private still = false; private view: CloudView | null = null; private gone = false;

  private want(p: Planet, globe: Globe, radiusM: number, v: CloudView, side: number): void {
    if (this.job) return;
    const hours = Math.floor(v.hours / WEATHER_STEP_H) * WEATHER_STEP_H, all = hours !== this.hours || this.sideOf !== side || this.globeOf !== globe || finestKm(v.altKm, radiusM / 1e3, side) !== this.finest, R = radiusM / 1e3, finest = finestKm(v.altKm, R, side);
    // A page's middle is the nearest point of a lattice of its own: it hangs on where the eye is and not on how it came there.
    const at = Array.from({ length: CLOUD_PAGES }, (_, i): V3 | null => {
      const was = this.pagesOf[i], step = i === CLOUD_PAGES - 1 ? 0.08 : 0.25 * widthKm(i, R, side, finest) * side / 2 / R, c = unit(v.at.map(x => Math.round(x / step) * step) as V3);
      return all || !was || c.some((x, k) => x !== was[k]) ? c : null;
    });
    if (!at.some(Boolean)) return;
    this.job = true; this.finest = finest; this.sideOf = side; this.globeOf = globe;
    const pages: CloudJob = { hours, side, at, finest };
    this.store.ask<{ pages: (PageData | null)[] }>({ planet: p, radiusM, pages }).then(({ pages }) => {
      this.job = false; this.hours = hours;
      pages.forEach((x, i) => { if (x) { this.pages[i] = x; this.pagesOf[i] = at[i]!; } });
      if (this.passes && this.passes.radius === R) this.passes.setPages(pages);
      this.darken(); this.again();
    // `job` stays set: a worker that fails once is not asked again in every picture. The clouds stay as they are.
    }).catch((e: unknown) => { this.failed = true; noteFault('The clouds of the living planet could not be laid out.', String(e)); });
  }
  private sideOf = 0; private finest = 0; private globeOf: Globe | null = null;

  encode(enc: GPUCommandEncoder): void {
    const v = this.view, x = this.passes; if (!v || !x) return;
    const cam: Camera = { at: v.at, alt: v.altKm, fwd: v.fwd, up: v.up, axes: [v.right, v.up], fov: 2 * Math.atan(v.width / 2 / v.focalPx) };
    // A view that stands is gathered from nothing, in one order: what it ends as hangs on place and time only.
    if (this.still && this.stood === 1) { x.cut(); this.n = 0; }
    this.n++;
    x.frame(enc, cam, v.sun, this.n, this.still && this.stood > 1, false);
    if (this.shading > 0) { this.shading--; return; }
    this.stood++;
  }
  /** Of the frame now being drawn. */
  planes() { return this.passes!.history(this.n + 1); }
  get number() { return this.n; }
  /** For cloud-read.wgsl: pages on the view's axes. */
  suns(axes: readonly V3[]): Float32Array<ArrayBuffer> {
    const o = new Float32Array(60), cost = COSTS[this.grade], on = (v: V3) => axes.map(a => a[0] * v[0] + a[1] * v[1] + a[2] * v[2]);
    this.pages.forEach((p, i) => { o.set([...on(p.e), p.texel * p.size / 2], 12 * i); o.set([...on(p.n), i], 12 * i + 4); o.set([...on(p.c), 0], 12 * i + 8); });
    const top = 13.5 * Math.min(Math.max(9.81 / this.planet!.gravity, 0.5), 2);
    o.set([this.pages.length, cost.set.lightSide, cost.set.lightSlices, top], 48);
    return o;
  }
  destroy() { this.gone = true; this.passes?.destroy(); this.passes = null; }
}
let block: Int8Array | null = null;
