/** The ground of one sphere on the graphics card: its pages, made by workers, and what turns substances into light. Layouts: body/land.wgsl. */
import { convertVector } from '../../../rosse-core/frames';
import type { CameraState, FlightFrames } from '../../../rosse-core/camera';
import { viewAxes, type Bands, type BodyFrame } from '../frame';
import { AU_M, radiance, systemFrames, type BodyScene, type Sphere } from '../scene';
import type { V3 } from '../light';
import { STORE, pageIndex, pagesTo } from './cube';
import { COLUMNS, ROWS, STEFAN, groundHeat } from './heat';
import { cross, dot, unit } from './noise';
import { shareOf, type Page } from './page';
import { BOTTOM_M, DRY, TOP_M } from './relief';
import { SUBSTANCES, reflectance, sentBack } from './spectra';
import type { PageJob } from './worker';

/** Pages a side of an atlas layer. */
const SIDE = 30, PER_LAYER = SIDE * SIDE, HEAD_FLOATS = 16, GLOWS = 64, COLDEST = 20, HOTTEST = 2500;
export type PageName = readonly [face: number, level: number, i: number, j: number];
/** Floats of the shader's LandData. */
const VIEW = 24, SUNS = 8, SOILS = 8, FLOATS = VIEW + SUNS * 4 + SOILS * 8 + GLOWS * 4 + ROWS * COLUMNS * 2 + 2;
const TILES = ['height', 'share', 'state', 'cover'] as const;

export class LandStore {
  /** Pages made, their milliseconds in a worker, and the longest wait from asking to showing, ms. */
  readonly made = { pages: 0, workMs: 0, longestMs: 0 };
  readonly levels: number;
  readonly data: GPUBuffer; readonly heads: GPUBuffer; readonly sampler: GPUSampler;
  readonly tiles: Record<typeof TILES[number], GPUTexture>;
  /** Highest ground (km) and steepest slope of a page and all pages under it: what a head says of them. */
  private readonly high: Float32Array; private readonly steep: Float32Array;
  private readonly sum = new Float64Array(DRY.length);
  private readonly workers: Worker[] = [];
  private readonly f32 = new Float32Array(FLOATS);
  private asked = 0; private readonly since = performance.now();
  private heatKey = '';

  private readonly jobs: PageJob[] = [];

  /** All pages down to `whole`, then those of `more`, [face, level, i, j]. */
  constructor(private readonly device: GPUDevice, private readonly sphere: Sphere | null, whole: number, more: readonly PageName[], private readonly onPage: () => void,
    /** Makes the pages here and now, without workers: for tests. */
    private readonly make?: (job: PageJob) => Page) {
    for (let level = 0; sphere && level <= whole; level++) for (let face = 0; face < 6; face++) for (let j = 0; j < 2 ** level; j++) for (let i = 0; i < 2 ** level; i++)
      this.jobs.push({ land: sphere.land!, radiusM: sphere.radiusM, face, level, i, j, slot: this.jobs.length });
    for (const [face, level, i, j] of sphere ? more : []) if (level > whole) this.jobs.push({ land: sphere!.land!, radiusM: sphere!.radiusM, face, level, i, j, slot: this.jobs.length });
    this.levels = this.jobs.reduce((a, q) => Math.max(a, q.level), 0);
    const count = sphere ? pagesTo(this.levels) : 1, layers = Math.ceil(this.jobs.length / PER_LAYER), side = sphere ? SIDE * STORE : 1;
    const texture = (label: string, format: GPUTextureFormat) => device.createTexture({ label: `ground ${label}`, format, size: [side, side, Math.max(layers, 1)],
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    this.tiles = { height: texture('height', 'rg16float'), share: texture('share', 'rgba8unorm'), state: texture('state', 'rgba8unorm'), cover: texture('cover', 'rgba8unorm') };
    this.data = device.createBuffer({ label: 'ground data', size: FLOATS * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.heads = device.createBuffer({ label: 'ground heads', size: count * HEAD_FLOATS * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.high = new Float32Array(count).fill(-1e9); this.steep = new Float32Array(count);
    this.sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    if (sphere) this.start();
    this.tell();
  }

  get ready() { return !this.sphere || this.made.pages === this.jobs.length; }

  /** For tools that wait for a finished picture. */
  private tell(): void { Object.assign(globalThis, { __landReady: this.ready, __landMade: this.made }); }

  private start(): void {
    const jobs = this.jobs;
    if (this.make) { for (const job of jobs) this.put(job, this.make(job)); return; }
    const count = Math.max(1, Math.min(4, (globalThis.navigator?.hardwareConcurrency ?? 4) - 3));
    for (let n = 0; n < count; n++) {
      const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      const next = () => { if (this.asked < jobs.length) worker.postMessage(jobs[this.asked++]!); else worker.terminate(); };
      worker.onmessage = ({ data }: MessageEvent<{ job: PageJob; page: Page; ms: number }>) => { this.put(data.job, data.page); this.made.workMs += data.ms; next(); };
      this.workers.push(worker);
      next();
    }
  }

  private put({ face, level, i, j, slot }: PageJob, page: Page): void {
    const index = pageIndex(face, level, i, j), at = [slot % SIDE * STORE, Math.floor(slot / SIDE) % SIDE * STORE, Math.floor(slot / PER_LAYER)] as const, q = this.device.queue;
    const texels = { height: halves(page.height), share: page.share, state: page.state, cover: page.cover };
    for (const name of TILES) q.writeTexture({ texture: this.tiles[name], origin: at }, texels[name] as Uint8Array<ArrayBuffer>, { bytesPerRow: STORE * 4 }, [STORE, STORE]);
    const head = new Float32Array(HEAD_FLOATS);
    head[0] = page.midM / 1e3;
    // Names count from 1: a head of zeros is a page not made yet, and its parent is shown.
    new Uint32Array(head.buffer)[1] = page.names.slice(0, 4).reduce((a, n, c) => a | (n + 1) << 8 * c, 0);
    head.set(page.rest, 4);
    new Uint32Array(head.buffer)[12] = slot;
    new Uint32Array(head.buffer)[13] = page.names[4];
    q.writeBuffer(this.heads, index * HEAD_FLOATS * 4, head);
    for (let l = level, a = i, b = j; l >= 0; l--, a >>= 1, b >>= 1) {
      const k = pageIndex(face, l, a, b);
      this.high[k] = Math.max(this.high[k]!, page.highM / 1e3 + 1e-4); this.steep[k] = Math.max(this.steep[k]!, page.steepest);
      q.writeBuffer(this.heads, (k * HEAD_FLOATS + 2) * 4, new Float32Array([this.high[k]!, this.steep[k]!]));
    }
    if (level === 0) for (let k = 0; k < STORE * STORE; k++) {
      let rest = 1;
      page.names.forEach((n, c) => { const v = shareOf(page, k, c); this.sum[n]! += v; rest -= v; });
      page.rest.forEach((v, n) => { this.sum[n]! += Math.max(rest, 0) * v; });
    }
    this.made.pages++;
    this.made.longestMs = Math.max(this.made.longestMs, performance.now() - this.since);
    this.tell();
    if (this.made.pages % 64 === 0 || this.ready) this.onPage();
  }

  /** Share of light the whole sphere sends back in each channel: what it has as a point. */
  mean(bands: Bands): V3 | null {
    const all = this.sum.reduce((a, b) => a + b, 0);
    return all ? [0, 1, 2].map(c => DRY.reduce((a, name, n) => a + this.sum[n]! / all * inBand(bands, c, um => reflectance(name, um)), 0)) as V3 : null;
  }

  write(scene: BodyScene, camera: CameraState, frames: FlightFrames, f: BodyFrame, bands: Bands, pixelAngle: number): void {
    const s = this.sphere;
    if (!s) return;
    const d = this.f32, id = `${scene.frame.id}/${s.id}`, ground = frames.solid!.find(x => x.frame.id === id)!.ground, on = (v: V3, to = ground) => unit(convertVector(v, scene.frame, to) as V3);
    viewAxes(camera, frames, ground).forEach((a, k) => d.set([...a, 0], 4 * k));
    const suns = f.sourceRow.map(r => f.order[r]!), to = suns.map(x => x.position.map((v, i) => v - s.position[i]!) as V3), pole = on(s.spin?.pole ?? [0, 0, 1]);
    const first = on(to[0] ?? [1, 0, 0]), level = unit([first[0] - dot(first, pole) * pole[0], first[1] - dot(first, pole) * pole[1], first[2] - dot(first, pole) * pole[2]]), side = cross(pole, level);
    d.set([...pole, s.radiusM / 1e3], 12);
    d.set([...level, TOP_M / 1e3], 16);
    d.set([BOTTOM_M / 1e3, pixelAngle, 0, 0], 20);
    new Uint32Array(d.buffer)[22] = this.levels;
    suns.slice(0, SUNS).forEach((x, k) => { d[VIEW + 4 * k] = STEFAN * x.temperatureK ** 4 * (x.radiusM / AU_M) ** 2 / Math.max(f.sources[8 * k + 1]!, 1e-30); });
    DRY.forEach((name, n) => {
      const sent = [0, 1, 2].map(c => inBand(bands, c, um => reflectance(name, um)));
      d.set([...sent, sentBack(name, suns[0]?.temperatureK ?? 5800), ...sent.map(x => 1 - x), Number(SUBSTANCES[name].rock)], VIEW + SUNS * 4 + 8 * n);
    });
    for (let n = 0; n < GLOWS; n++) {
      const T = COLDEST * (HOTTEST / COLDEST) ** (n / (GLOWS - 1));
      for (let c = 0; c < 3; c++) d[VIEW + SUNS * 4 + SOILS * 8 + 4 * n + c] = Math.max(-80, Math.log(bands.channels[c]!.reduce((a, [um, w]) => a + w * radiance(T, um, bands.z), 0)));
    }
    // Heat moves with the suns' heights and distances only: the columns count from the first one.
    const lit = suns.map((x, k) => {
      const v = on(to[k]!), l = Math.hypot(...to[k]!);
      return { sinLatitude: round(dot(v, pole)), longitude: round(Math.atan2(dot(v, side), dot(v, level))), watts: Math.round(STEFAN * x.temperatureK ** 4 * (x.radiusM / l) ** 2) };
    });
    const later = systemFrames({ ...scene, timeS: scene.timeS + 1e-3 * (s.spin?.periodS ?? 0) }).solid.find(x => x.frame.id === id)!.ground, moved = unit(convertVector(to[0] ?? [1, 0, 0], scene.frame, later) as V3);
    const period = s.spin?.periodS ?? Infinity, spin = -Math.sign(dot(moved, side)) * 2 * Math.PI / Math.min(period, 1e9), key = JSON.stringify([lit, spin]);
    if (key !== this.heatKey) { this.heatKey = key; d.set(groundHeat(lit, spin, [0.25, 0.15]), VIEW + SUNS * 4 + SOILS * 8 + GLOWS * 4); }
    this.device.queue.writeBuffer(this.data, 0, d);
  }

  destroy(): void {
    for (const w of this.workers) w.terminate();
    for (const name of TILES) this.tiles[name].destroy();
    this.data.destroy(); this.heads.destroy();
  }
}

const round = (x: number) => Math.round(x * 200) / 200;
/** Mean over a channel's wavelengths, where the ground is: before the shift to the red. */
const inBand = (b: Bands, c: number, f: (um: number) => number) => {
  let sum = 0, all = 0;
  for (const [um, w] of b.channels[c]!) { sum += w * f(um / (1 + b.z)); all += w; }
  return all ? sum / all : f(b.channels[c]![0]![0] / (1 + b.z));
};

const F = new Float32Array(1), U = new Uint32Array(F.buffer);
function halves(v: Float32Array): Uint16Array {
  const out = new Uint16Array(v.length);
  for (let i = 0; i < v.length; i++) {
    F[0] = v[i]!;
    const x = U[0]!, e = (x >>> 23 & 255) - 112, sign = x >>> 16 & 0x8000, m = x & 0x7fffff;
    // Rounded to the nearest; what is too small for a normal number is kept as a smaller one.
    out[i] = sign | (e >= 31 ? 0x7bff : e > 0 ? (e << 10) + (m + 0x1000 >>> 13) : e > -10 ? (m | 0x800000) + (1 << 13 - e) >>> 14 - e : 0);
  }
  return out;
}
