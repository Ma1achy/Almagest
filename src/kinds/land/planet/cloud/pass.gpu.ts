import { noteFault } from '../../../../core/workers/spawn';
import { Planet as CloudPasses } from '../layer.gpu';
import { type Camera } from '../settings';
import { skipMaps, type PageData } from '../data';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import { unit } from '../../../../makers/land/terrain-processes/noise';
import type { SunWay } from '../living/air/fog';
import type { Globe } from '../../../../makers/land/planet-sites/living/globe';
import type { LifeAsk } from '../requests';
import type { Planet } from '../../../../makers/land/planet-sites/living/record';
import { CLOUD_PAGES, WEATHER_STEP_H, aimed, strideFor, widthKm } from '../living/air/weather';
import { COSTS, cloudSources, cloudAir, type CloudView } from './atmosphere';

const cellKey = (place: { at: readonly Vector3[]; finest: number; side: number; way: SunWay }, step: number, page: number) => JSON.stringify([step, page, page < 0 ? place.at : place.at[page], place.finest, place.side, place.way]);
export class LivingClouds {
  passes: CloudPasses | null = null;
  private building = false; private key = ''; private airKey = ''; private pages: PageData[] = []; private job = false; private n = 0; private stood = 0; private last = ''; private asked = '';
  private planet: Planet | null = null; private failed = false;
  constructor(private readonly device: GPUDevice, private readonly store: { ask<T>(job: LifeAsk): Promise<T> }, private readonly again: () => void) {}

  get settling() { return !this.failed && (this.building || this.job || !this.shown || this.shown.stride !== this.stride || this.steps < this.shown.step || this.steps > this.shown.step + this.shown.stride || !this.passes || this.stood < COSTS[this.grade].settle); }
  get seen() { return this.ready && !this.building && !this.job && this.stood > 0; }
  get grade(): keyof typeof COSTS { const c = this.planet?.clouds; return c && c !== 'off' ? c : 'usual'; }
  get ready() { return !!this.passes && this.pages.length === CLOUD_PAGES; }

  update(p: Planet, globe: Globe, radiusM: number, v: CloudView, air: () => Float32Array, airKey: string, ground: Vector3): boolean {
    this.planet = p;
    const cost = COSTS[this.grade], R = radiusM / 1e3, w = Math.max(1, Math.round(v.width * cost.scale)), h = Math.max(1, Math.round(v.height * cost.scale)), key = JSON.stringify([w, h, this.grade, radiusM, p.gravity]);
    this.want(p, globe, radiusM, v, cost.side);
    if (key !== this.key || !this.passes) {
      if (this.pages.length === CLOUD_PAGES && !this.building && !(this.failed && key === this.asked)) {
        this.building = true; this.asked = key; this.failed = false;
        const top = 13.5 * Math.min(Math.max(9.81 / p.gravity, 0.5), 2);
        const light = cloudAir(air(), R, ground), pages = [...this.pages];
        (block ? Promise.resolve({ lumps: block }) : this.store.ask<{ lumps: Int8Array }>({ planet: p, radiusM, lumps: true })).then(({ lumps }) => CloudPasses.create(this.device, cloudSources(), light, pages, block = lumps, w, h, { ...cost.set, top })).then(result => {
          this.building = false;
          if (!result.ok) { this.failed = true; noteFault(result.error.message); this.again(); return; }
          const x = result.value;
          if (this.gone || this.globeOf !== globe || x.pageSide !== this.pages[0]?.size) { x.destroy(); this.again(); return; }
          this.passes?.destroy(); this.passes = x; x.setStates(this.pages, this.states!); this.key = key; this.airKey = airKey; this.n = 0; this.last = ''; this.fresh = true; this.darken(); this.again();
        }, e => { this.building = false; this.failed = true; noteFault('The clouds cannot be drawn.', String(e)); this.again(); });
      }
      if (!this.passes || key !== this.key) return false;
    }
    if (airKey !== this.airKey) { this.airKey = airKey; this.passes.setAir(cloudAir(air(), R, ground)); this.stood = 0; }
    const now = JSON.stringify([v.at, v.altKm, v.right, v.fwd, v.focalPx, v.sun, v.hours]);
    this.passes.setShare(this.share);
    if (now !== this.last) { this.still = false; this.stood = 0; } else this.still = true;
    const sun = JSON.stringify([v.sun, v.hours]); if (sun !== this.sunOf) { this.sunOf = sun; this.darken(); }
    this.last = now;
    this.view = v;
    const fresh = this.fresh; this.fresh = false;
    if (this.settling) this.again();
    return fresh || this.ready;
  }
  private sunOf = '';
  private shading = 0;
  private darken() { const s = COSTS[this.grade].set; this.shading = Math.ceil(s.lightSlices * CLOUD_PAGES / s.lightPerFrame); this.stood = 0; }
  private fresh = false; private still = false; private view: CloudView | null = null; private gone = false;

  private cells = new Map<string, PageData>(); private shown: { key: string; step: number; stride: number } | null = null; private steps = NaN; private stride = 1; private speed = 0;
  private lie(R: number, v: CloudView, side: number): { at: Vector3[]; finest: number; side: number; way: SunWay } {
    const climb = v.fwd.reduce((a, x, i) => a + x * v.at[i]!, 0), flat = v.fwd.map((x, i) => x - climb * v.at[i]!), long = Math.hypot(...flat), { turn: ahead, finest } = aimed(v.altKm, climb, Math.atan(Math.max(v.width, v.height) / 2 / v.focalPx), R, side);
    const middle = long > 1e-4 ? v.at.map((x, i) => x * Math.cos(ahead) + flat[i]! / long * Math.sin(ahead)) : v.at, turn = 2 * Math.PI, rate = v.turn ?? 0, noon = Math.atan2(v.sun[1], v.sun[0]) - rate * v.hours;
    const way = { noon: Math.round((noon - turn * Math.floor(noon / turn)) * 100) / 100, high: Math.round(Math.asin(Math.min(Math.max(v.sun[2], -1), 1)) * 100) / 100, turn: rate };
    return { finest, side, way, at: Array.from({ length: CLOUD_PAGES }, (_, i) => { const step = i === CLOUD_PAGES - 1 ? 0.08 : 0.25 * widthKm(i, R, side, finest) * side / 2 / R; return unit((i === CLOUD_PAGES - 1 ? v.at : middle).map(x => Math.round(x / step) * step) as Vector3); }) };
  }
  private show(place: ReturnType<LivingClouds['lie']>, step: number, stride: number, R: number): boolean {
    const key = stride + cellKey(place, step, -1); if (this.shown?.key === key) return true;
    const both = [step, step + stride].map(k => place.at.map((_, i) => this.cells.get(cellKey(place, k, i)))) as [PageData[], PageData[]];
    if (both.some(b => b.some(x => !x))) return false;
    this.pages = both[0].map((a, i) => { const b = both[1][i]!; return { ...a, lo: a.lo.map((x, q) => Math.min(x, b.lo[q]!)), hi: a.hi.map((x, q) => Math.max(x, b.hi[q]!)) }; }); skipMaps(this.pages, R);
    this.states = both; this.shown = { key, step, stride };
    if (this.passes && this.passes.radius === R && this.passes.pageSide === place.side) this.passes.setStates(this.pages, both);
    this.darken(); this.again();
    return true;
  }
  private states: [PageData[], PageData[]] | null = null;
  private get share() { return this.shown ? Math.min(Math.max((this.steps - this.shown.step) / this.shown.stride, 0), 1) : 0; }

  private want(p: Planet, globe: Globe, radiusM: number, v: CloudView, side: number): void {
    const R = radiusM / 1e3, place = this.lie(R, v, side), was = this.steps;
    this.steps = v.hours / WEATHER_STEP_H;
    const gone = this.steps - was, on = Number.isFinite(gone) && gone !== 0 && v.seconds !== undefined && v.seconds > 0 && Number.isFinite(v.seconds);
    const now = on ? gone * WEATHER_STEP_H / v.seconds! : 0; this.speed = on && this.speed ? this.speed + (now - this.speed) * 0.1 : now;
    const stride = this.stride = strideFor(this.speed), step = Math.floor(this.steps / stride) * stride;
    if (globe !== this.globeOf) {
      this.globeOf = globe; this.cells.clear(); this.shown = null; this.pages = []; this.states = null;
      this.failed = false; this.refusedPages = ''; this.last = '';
    }
    const there = this.show(place, step, stride, R);
    if (this.job) return;
    const states = [step, step + stride, ...there && gone > 0 ? [step + 2 * stride] : there && gone < 0 ? [step - stride] : []], wanted = states.flatMap(k => place.at.map((_, i) => ({ step: k, page: i, key: cellKey(place, k, i) })));
    const keep = new Set(wanted.map(c => c.key)); for (const k of this.cells.keys()) if (!keep.has(k)) this.cells.delete(k);
    const missing = wanted.filter(c => !this.cells.has(c.key));
    if (!missing.length) return;
    const request = JSON.stringify(missing.map(x => x.key));
    if (request === this.refusedPages) return;
    if (this.refusedPages) { this.failed = false; this.refusedPages = ''; }
    this.job = true;
    this.store.ask<{ pages: PageData[] }>({ planet: p, radiusM, pages: { ...place, cells: missing.map(({ step, page }) => ({ step, page })) } }).then(({ pages }) => {
      this.job = false;
      if (globe !== this.globeOf) { this.again(); return; }
      missing.forEach((c, i) => this.cells.set(c.key, pages[i]!));
      this.show(place, step, stride, R); this.again();
    }).catch((e: unknown) => {
      this.job = false;
      if (globe === this.globeOf) {
        this.refusedPages = request; this.failed = true;
        noteFault('The clouds of the living planet could not be laid out.', String(e));
      }
      this.again();
    });
  }
  private refusedPages = '';
  private globeOf: Globe | null = null;

  encode(enc: GPUCommandEncoder): void {
    const v = this.view, x = this.passes; if (!v || !x) return;
    const cam: Camera = { at: v.at, alt: v.altKm, fwd: v.fwd, up: v.up, axes: [v.right, v.up], fov: 2 * Math.atan(v.width / 2 / v.focalPx) };
    if (this.still && this.stood === 1) { x.cut(); this.n = 0; }
    this.n++;
    x.frame(enc, cam, v.sun, this.n, this.still && this.stood > 1, false);
    if (this.shading > 0) { this.shading--; return; }
    this.stood++;
  }
  planes() { return this.passes!.history(this.n + 1); }
  get number() { return this.n; }
  suns(axes: readonly Vector3[]): Float32Array<ArrayBuffer> {
    const o = new Float32Array(60), cost = COSTS[this.grade], on = (v: Vector3) => axes.map(a => a[0] * v[0] + a[1] * v[1] + a[2] * v[2]);
    this.pages.forEach((p, i) => { o.set([...on(p.e), p.texel * p.size / 2], 12 * i); o.set([...on(p.n), i], 12 * i + 4); o.set([...on(p.c), 0], 12 * i + 8); });
    const top = 13.5 * Math.min(Math.max(9.81 / this.planet!.gravity, 0.5), 2);
    o.set([this.pages.length, cost.set.lightSide, cost.set.lightSlices, top], 48);
    return o;
  }
  destroy() { this.gone = true; this.passes?.destroy(); this.passes = null; }
}
let block: Int8Array | null = null;
