/** What the trace reads of the one living planet in the picture: its record in the bands of the moment, its weather, and the planes of the cloud and wave passes. */
import { Table } from '../../../engine/table';
import type { CameraState, FlightFrames } from '../../../core/camera';
import { noteFault, spawn } from '../../../core/spawn';
import { seconds } from '../../../universe/clock';
import { gasScaleM } from '../../../core/gas-scale';
import { viewAxes, type Bands, type BodyFrame } from '../../../engine/body/frame';
import type { V3 } from '../../../core/sunlight';
import { radiance } from '../../../core/planck';
import type { BodyScene, Sphere } from '../../../engine/body/scene';
import { GiantStore, type GiantRows } from '../giants/store';
import { reflectance } from '../land/spectra';
import { direction } from '../../../core/cube';
import { lieOf, paintIn, type PlacedLand } from '../land/placed';
import { isleRims } from '../../../makers/alien-seas/rims';
import { airWarmth, depthAt, drops, soaks, takenAt } from './gas';
import { seaIn, sentUp, waterOf } from './water';
import { lapse, type Globe } from './globe';
import { molar, wet, type Planet } from './record';
import { giveUp, hold, held, keyOf } from './relief';
import { MAP, weatherMap } from './weather';
import { oldSea } from './old-weather';
import type { LifeJob } from './worker';
import type { WavePlane } from './waves';
import { streamIn } from './stream';

const DAY = 86400n << 32n, HOUR = 3600n << 32n;
/** Struct Living of kinds/planet/living/shaders/world.wgsl; what each number is stands there. Its tables follow it. */
export const LivingRows = new Table('LIVING', {
  head: ['body:u32', 'giant:u32', 'clouds:u32', 'waves:u32'], axes: 3, soak: ['r', 'g', 'b', 'bends'], murk: ['r', 'g', 'b', 'freezes'], veil: ['r', 'g', 'b', 'top'], spent: ['r', 'g', 'b', 'gravity'],
  wind: ['radius', 'sky', 'warmth', 'lapse'], seconds: ['weather', 'waves', 'own'], band: ['turn', 'inv', 'relief', 'cast'], pale: ['r', 'g', 'b', 'warmth'], dark: ['r', 'g', 'b', 'far'], red: ['rows', 'clouds', 'dyes', 'steep'],
  gusts: ['steady', 'gusty', 'x', 'y'], eye: ['high', 'under'], east: ['x', 'y', 'z', 'at'], north: ['x', 'y', 'z', 'at'], sand: ['r', 'g', 'b', 'clears'], gas: ['day', 'night', 'shift', 'holes'], deep: ['r', 'g', 'b'], turquoise: ['r', 'g', 'b'], floe: ['r', 'g', 'b'], was: 3, moved: ['x', 'y', 'z', 'same'], over: 3, placeX: ['x', 'y', 'z', 'at'], placeY: ['x', 'y', 'z', 'at'], rims: 12,
} as const);
export const PLANET_BYTES = 16 * LivingRows.rows, TAB = 64, LIVING_BYTES = PLANET_BYTES + TAB * 3 * 16, SUN_BYTES = 5 * 48;
/** The old weather's picture as the eye of now has it (kinds/weather/layer.ts `carried`): its axes and place on those of the view; focal length, width and height, px. */
export interface Carried { axes: readonly (readonly number[])[]; moved: readonly number[]; size: readonly [number, number, number]; /** Share of what is seen that is this view's own. */ same: number; /** Of the sky's dome that its water mirrors: east, north and up. */ over?: readonly (readonly number[])[] }
export type LivingBall = Sphere & { planet: Planet };
/** Light sent back by pale sand of beaches and deserts, round numbers (PRIOR). */
const QUARTZ = [[0.35, 0.08], [0.42, 0.13], [0.48, 0.19], [0.55, 0.27], [0.62, 0.34], [0.68, 0.38], [0.75, 0.41], [0.86, 0.45], [1.03, 0.5], [1.25, 0.54], [1.65, 0.58], [2.2, 0.55], [2.9, 0.08], [3.7, 0.2], [5, 0.09]] as const;
const xyz = (v: ArrayLike<number>) => ({ x: v[0]!, y: v[1]!, z: v[2]! }), rgb = (v: ArrayLike<number>) => ({ r: v[0]!, g: v[1]!, b: v[2]! });
export const isAlive = (s: Sphere): s is LivingBall => !!s.planet;

const mean = (b: Bands, c: number, f: (um: number) => number) => { let s = 0, all = 0; for (const [um, w] of b.channels[c]!) { s += w * f(um / (1 + b.z)); all += w; } return all ? s / all : f(b.channels[c]![0]![0]); };
const three = (b: Bands, f: (um: number) => number) => [0, 1, 2].map(c => mean(b, c, f)) as V3;
/** What the gases take must be a mean of what passes: a channel with one clear wavelength is not dark. */
const passes = (b: Bands, f: (um: number) => number, over: number) => three(b, um => Math.exp(-Math.min(f(um) * over, 60))).map(x => -Math.log(Math.max(x, 1e-26)) / over) as V3;

/** The tables of world.wgsl for one planet and one set of bands. */
export function tableOf(p: Planet, bands: Bands, topM: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(TAB * 3 * 4), H = p.pressure > 0 ? gasScaleM({ pressurePa: p.pressure, temperatureK: 0.88 * p.warmth, molarKg: molar(p.gases) } as never, p.gravity) : 1;
  const light = (T: number, c: number) => Math.max(-80, Math.log(Math.max(bands.channels[c]!.reduce((a, [um, w]) => a + w * radiance(T, um, bands.z), 0), 1e-34)));
  for (let i = 0; i < TAB; i++) {
    const h = topM * (i / (TAB - 1)) ** 2, own = p.pressure > 0 ? passes(bands, um => takenAt(p, H, h, um), 0.3 * H) : [0, 0, 0], T = 100 + 320 * i / (TAB - 1);
    for (let c = 0; c < 3; c++) { out[4 * i + c] = 1e3 * own[c]!; out[4 * (TAB + i) + c] = light(airWarmth(p, lapse(p), h), c); out[4 * (2 * TAB + i) + c] = light(T, c); }
  }
  return out;
}

/** The weather map that came with each slow map from the worker: a tenth of a second of work. */
const maps = new WeakMap<Globe, Uint8Array<ArrayBuffer>>();
export class LivingStore {
  readonly uniform: GPUBuffer; readonly suns: GPUBuffer; readonly weather: GPUTexture; readonly wrap: GPUSampler;
  readonly blank: { cloud: GPUTexture; place: GPUTexture; sun: GPUTexture };
  /** The planet in the picture and its slow map, once that is made. */
  ball: LivingBall | null = null; globe: Globe | null = null;
  /** Of a ball of gas: its weather and its light. */
  readonly giant: GiantStore; private gas: GiantRows | null = null;
  private asked = ''; private tabOf = ''; private weatherOf: Globe | Uint8Array | null = null; /** The weather map in place of the globe's own: of the old weather (kinds/weather/surface.ts). */ own: Uint8Array<ArrayBuffer> | null = null; private worker: Worker | null = null; private waits = new Map<number, { done: (d: unknown) => void; lost: (e: Error) => void }>(); private last = 0;
  readonly data = new Float32Array(PLANET_BYTES / 4);

  constructor(private readonly device: GPUDevice, private readonly onMap: () => void) {
    this.giant = new GiantStore(device, onMap);
    const T = GPUTextureUsage.TEXTURE_BINDING, D = GPUTextureUsage.COPY_DST, U = GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST;
    this.uniform = device.createBuffer({ label: 'living', size: LIVING_BYTES, usage: U });
    this.suns = device.createBuffer({ label: 'living suns', size: SUN_BYTES, usage: U });
    this.weather = device.createTexture({ label: 'weather map', size: [MAP[0], MAP[1], 2], format: 'rgba8unorm', usage: T | D });
    this.wrap = device.createSampler({ addressModeU: 'repeat', magFilter: 'linear', minFilter: 'linear' });
    this.blank = { cloud: device.createTexture({ label: 'clouds, none', size: [1, 1], format: 'rgba16float', usage: T }), place: device.createTexture({ label: 'cloud place, none', size: [1, 1], format: 'r32uint', usage: T }), sun: device.createTexture({ label: 'cloud sun, none', size: [1, 1, 1], dimension: '3d', format: 'rgba8unorm', usage: T }) };
  }
  /** Asks the worker. When that fails, all that was asked of it is refused, and the next question starts another. */
  ask<T>(job: Omit<LifeJob, 'id'>): Promise<T> {
    if (!this.worker) {
      this.worker = spawn('living planet', () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }), why => { const all = [...this.waits.values()]; this.waits.clear(); this.worker?.terminate(); this.worker = null; for (const w of all) w.lost(Error(why)); });
      this.worker.onmessage = ({ data }: MessageEvent<{ id: number }>) => { const w = this.waits.get(data.id); this.waits.delete(data.id); w?.done(data); };
    }
    return new Promise((done, lost) => { const id = ++this.last; this.waits.set(id, { done: done as (d: unknown) => void, lost }); this.worker!.postMessage({ id, ...job }); });
  }
  get active() { return !!this.ball && new Uint32Array(this.data.buffer)[LivingRows.float('head')] !== 0xffffffff; }
  get missing() { return this.ball?.planet.giant ? !this.gas && this.giant.waits : this.waiting; }
  get waiting() { return !!this.ball && (this.ball.planet.giant ? this.giant.waits : !this.globe && this.refused !== this.asked); }
  private waterOf = ''; private water: { takes: number; sends: number }[] = [0, 1, 2].map(() => ({ takes: 1, sends: 0 }));
  /** The eye over the mean sea of the living planet, m. */
  eyeHighM = Infinity;
  private refused = '';

  /** The living planet of a scene is the one that is largest to the eye. */
  choose(f: BodyFrame): void {
    let best = 0, ball: LivingBall | null = null;
    f.order.forEach((s, i) => { const size = s.radiusM / Math.hypot(...f.eyeKm[i]!); if (isAlive(s) && size > best) { best = size; ball = s; } });
    this.ball = ball;
    if (!ball) return;
    const { planet, radiusM } = ball as LivingBall, k = keyOf(planet, radiusM), have = held(planet, radiusM) ?? null;
    if (have) { this.globe = have; this.asked = k; return; }
    if (this.asked === k) return;
    this.asked = k; this.refused = ''; this.globe = null;
    if (planet.giant) return;
    this.ask<{ globe: Globe; weather: Uint8Array<ArrayBuffer> }>({ planet, radiusM }).then(({ globe, weather }) => { maps.set(globe, weather); hold(k, globe); if (this.asked === k) { this.globe = globe; this.onMap(); } }).catch((e: unknown) => { if (this.asked === k) this.refused = k; giveUp(k); this.onMap(); noteFault('The living planet has no map; it is drawn without sea and weather.', String(e)); });
  }

  write(scene: BodyScene, camera: CameraState, frames: FlightFrames, f: BodyFrame, bands: Bands, clouds: 0 | 1 | 2, waves: WavePlane | null, was?: Carried): void {
    const b = this.ball, u = this.data, put = (v: Parameters<typeof LivingRows.writeSome>[0]) => { LivingRows.writeSome(v, u); };
    u.fill(0); put({ head: { body: 0xffffffff, giant: 0, clouds: 0, waves: 0 } });
    if (b) {
      const p = b.planet, row = f.order.indexOf(b), solid = frames.solid!.find(x => x.frame.id === `${scene.frame.id}/${b.id}`)!.ground, topM = p.pressure > 0 ? 8 * gasScaleM(b.air ?? { temperatureK: p.warmth, molarKg: molar(p.gases) } as never, p.gravity) : 1e4;
      put({ head: { body: row, giant: Number(!!p.giant), clouds, waves: Number(!!waves) * (streamIn(b) ? 2 : 1) } });
      if (clouds === 2) { const [deep, turquoise, floe] = oldSea(bands); put({ deep: rgb(deep!), turquoise: rgb(turquoise!), floe: rgb(floe!) }); }
      if (was) { was.axes.forEach((a, k) => u.set([...a, was.size[k]!], LivingRows.float('was') + 4 * k)); put({ moved: { ...xyz(was.moved), same: was.same } }); was.over?.forEach((a, k) => u.set([...a, 1], LivingRows.float('over') + 4 * k)); }
      if (waves) { put({ east: { ...xyz(waves.east), at: waves.at[0]! }, north: { ...xyz(waves.north), at: waves.at[1]! } }); u.set(waves.wind, LivingRows.float('gusts')); }
      viewAxes(camera, frames, solid).forEach((a, k) => u.set(a, LivingRows.float('axes') + 4 * k));
      const sea = wet(p), waterKey = JSON.stringify([p, bands]);
      // One water for the sea from above and from inside (water.ts). The shader's law for what a deep body sends back is .33 s / (a + s): s is set so that it gives the solved share.
      if (sea && waterKey !== this.waterOf) { this.waterOf = waterKey; this.water = seaIn(waterOf(p), (c, f) => mean(bands, c, f)).map(o => { const w = Math.min(sentUp(o), 0.3); return { takes: o.takes, sends: o.takes * w / (0.33 - w) }; }); }
      // The eye over the mean sea, m: 32 bits do not hold it at a planet's radius. `under`: near enough for waves to matter, or below.
      this.eyeHighM = (Math.hypot(...f.eyeKm[row]!) - b.radiusM / 1e3) * 1e3;
      put({ eye: { high: this.eyeHighM, under: Number(sea && this.eyeHighM < 12) } });
      // A liquid with a record of its own: both numbers so that the shader's depth and the light sent back are the record's (world.wgsl, water_light). A sea whose maker said what it takes has that and clear water's own light; any other has the one water of water.ts.
      const l = p.liquid, by = (v: readonly number[]) => three(bands, um => paintIn(um).reduce((s, w, c) => s + w * v[c]!, 0)), own = l?.takes && l.deep ? { takes: by(l.takes), deep: by(l.deep) } : null;
      // At three wavelengths, straight between them; past red the water's own takes over.
      const near = p.takes && three(bands, um => { const [r, g, v] = p.takes!; return um < 0.55 ? v + (g - v) * Math.min(1, Math.max(0, (um - 0.465) / 0.085)) : g + (r - g) * Math.min(1, (um - 0.55) / 0.06); });
      const lit = near ? passes(bands, soaks, 2).map((x, c) => ({ takes: Math.max(x, near[c]!), sends: mean(bands, c, um => um < 20 ? 0.0019 * (0.5 / um) ** 4.3 + 0.0012 * (0.55 / um) : 0) })) : this.water;
      put({ soak: { ...rgb(own ? own.takes.map((k, c) => k * (1 - own.deep[c]! / 0.33)) : lit.map(x => x.takes)), bends: p.liquid ? p.liquid.index : sea ? mean(bands, 1, um => um > 1000 ? 1.34 + 5 * Math.min(1, Math.log10(um / 1000)) : 1.34) : 0 }, murk: { ...rgb(own ? own.takes.map((k, c) => k * own.deep[c]! / 0.33) : lit.map(x => x.sends)), freezes: p.liquid?.freezes ?? 271.3 } });
      const d = [0, 1, 2].map(c => ({ depth: mean(bands, c, um => drops(um).depth), keeps: mean(bands, c, um => drops(um).keeps) }));
      put({ veil: { ...rgb(d.map(x => Math.max(x.depth, 1e-6))), top: topM / 1e3 }, spent: { ...rgb(d.map(x => Math.max(x.keeps, 0))), gravity: p.gravity / 9.81 },
        wind: { radius: b.radiusM / 1e3, sky: Number(!sea || p.clouds === 'off'), warmth: p.warmth, lapse: 1e3 * lapse(p) } });
      if (b.land?.place?.isle) this.rims(b.land.place, viewAxes(camera, frames, solid), f.eyeKm[row]!, u);
      const t = scene.time;
      put({ seconds: { weather: seconds((t % DAY + DAY) % DAY), waves: seconds((t % HOUR + HOUR) % HOUR), own: Number(!!own) } });
      this.gas = p.giant ? this.giant.update(b, f, bands) : null;
      const fine = this.gas && this.giant.near(b, f, viewAxes(camera, frames, solid) as V3[]);
      if (fine) for (const [k, v] of Object.entries(fine)) u.set(v, LivingRows.float(k as keyof typeof fine));
      if (this.gas) for (const [k, v] of Object.entries(this.gas)) u.set(v, LivingRows.float(k as keyof GiantRows));
      // Until its weather is here a ball of gas is the trace's plain sphere.
      else if (p.giant) put({ head: { body: 0xffffffff, giant: 0, clouds: 0, waves: 0 } });
      else put({ sand: { ...rgb(three(bands, um => p.ground ? 0 : depthAt(QUARTZ, um) - reflectance('sandstone', um))), clears: 0 } });
      const key = JSON.stringify([p, bands, topM]);
      if (p.giant) { this.tabOf = ''; this.device.queue.writeBuffer(this.uniform, PLANET_BYTES, this.giant.tabs); }
      else if (key !== this.tabOf) { this.tabOf = key; this.device.queue.writeBuffer(this.uniform, PLANET_BYTES, tableOf(p, bands, topM)); }
      const from = this.own ?? this.globe;
      if (from && this.weatherOf !== from) { this.weatherOf = from; this.device.queue.writeTexture({ texture: this.weather }, this.own ?? maps.get(this.globe!) ?? weatherMap(p, this.globe!), { bytesPerRow: MAP[0] * 4, rowsPerImage: MAP[1] }, [MAP[0], MAP[1], 2]); }
    }
    this.device.queue.writeBuffer(this.uniform, 0, u);
  }
  /** Islands that float on this sea (rims.wgsl), on the axes of their place. `axes`: the view's on the ground's; `middle`: of the ball from the eye on the view's, km. */
  private rims(place: PlacedLand, axes: readonly V3[], middle: readonly number[], u: Float32Array): void {
    const l = lieOf(place, direction), dot = (a: readonly number[], c: readonly number[]) => a[0]! * c[0]! + a[1]! * c[1]! + a[2]! * c[2]!, onView = (v: V3) => axes.map(a => dot(a, v)) as unknown as V3, x = onView(l.x), y = onView(l.y);
    LivingRows.writeSome({ placeX: { ...xyz(x), at: -1e3 * dot(x, middle) }, placeY: { ...xyz(y), at: -1e3 * dot(y, middle) } }, u);
    isleRims(place.isle!).forEach((r, i) => u.set([...r.at, Math.cos(r.yaw), Math.sin(r.yaw), ...r.half, r.bench, r.lip], LivingRows.float('rims') + 8 * i));
  }
  destroy(): void {
    this.worker?.terminate(); this.worker = null; this.waits.clear();
    for (const t of [this.weather, ...Object.values(this.blank)]) t.destroy();
    this.uniform.destroy(); this.suns.destroy(); this.giant.destroy();
  }
}
