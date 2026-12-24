/** What the trace reads of the one living planet in the picture: its record in the bands of the moment, its weather, and the planes of the cloud and wave passes. */
import type { CameraState, FlightFrames } from '../../../core/camera';
import { seconds } from '../../../universe/clock';
import { gasScaleM } from '../air';
import { viewAxes, type Bands, type BodyFrame } from '../frame';
import type { V3 } from '../light';
import { radiance, type BodyScene, type Sphere } from '../scene';
import { reflectAt, tops } from './giant';
import { reflectance } from '../land/spectra';
import { airWarmth, depthAt, drops, soaks, takenAt } from './gas';
import { lapse, type Globe } from './globe';
import { molar, wet, type Planet } from './record';
import { hold, held, keyOf } from './relief';
import { MAP, weatherMap } from './weather';
import type { LifeJob } from './worker';

const YEAR = 31536000n << 32n, DAY = 86400n << 32n, HOUR = 3600n << 32n;
export const LIVING_BYTES = 16 * 19, TAB = 64, SUN_BYTES = 5 * 48;
export type LivingBall = Sphere & { planet: Planet };
/** Light sent back by pale sand of beaches and deserts, round numbers (PRIOR). */
const QUARTZ = [[0.35, 0.08], [0.42, 0.13], [0.48, 0.19], [0.55, 0.27], [0.62, 0.34], [0.68, 0.38], [0.75, 0.41], [0.86, 0.45], [1.03, 0.5], [1.25, 0.54], [1.65, 0.58], [2.2, 0.55], [2.9, 0.08], [3.7, 0.2], [5, 0.09]] as const;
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

export class LivingStore {
  readonly uniform: GPUBuffer; readonly suns: GPUBuffer; readonly weather: GPUTexture; readonly tab: GPUTexture; readonly wrap: GPUSampler;
  readonly blank: { cloud: GPUTexture; place: GPUTexture; sun: GPUTexture };
  /** The planet in the picture and its slow map, once that is made. */
  ball: LivingBall | null = null; globe: Globe | null = null;
  private asked = ''; private tabOf = ''; private weatherOf: Globe | null = null; private worker: Worker | null = null; private waits = new Map<number, (d: unknown) => void>(); private last = 0;
  readonly data = new Float32Array(LIVING_BYTES / 4);

  constructor(private readonly device: GPUDevice, private readonly onMap: () => void) {
    const T = GPUTextureUsage.TEXTURE_BINDING, D = GPUTextureUsage.COPY_DST, U = GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST;
    this.uniform = device.createBuffer({ label: 'living', size: LIVING_BYTES, usage: U });
    this.suns = device.createBuffer({ label: 'living suns', size: SUN_BYTES, usage: U });
    this.weather = device.createTexture({ label: 'weather map', size: [MAP[0], MAP[1], 2], format: 'rgba8unorm', usage: T | D });
    this.tab = device.createTexture({ label: 'living tables', size: [TAB, 3], format: 'rgba32float', usage: T | D });
    this.wrap = device.createSampler({ addressModeU: 'repeat', magFilter: 'linear', minFilter: 'linear' });
    this.blank = { cloud: device.createTexture({ size: [1, 1], format: 'rgba16float', usage: T }), place: device.createTexture({ size: [1, 1], format: 'r32uint', usage: T }), sun: device.createTexture({ size: [1, 1, 1], dimension: '3d', format: 'rgba8unorm', usage: T }) };
  }
  /** Asks the worker; where there is none (tests), the answer is made here. */
  ask<T>(job: Omit<LifeJob, 'id'>): Promise<T> {
    if (!this.worker) {
      this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = ({ data }: MessageEvent<{ id: number }>) => { const done = this.waits.get(data.id); this.waits.delete(data.id); done?.(data); };
      this.worker.onerror = e => console.error('The planet\'s map cannot be made.', e.message);
    }
    return new Promise(done => { const id = ++this.last; this.waits.set(id, done as (d: unknown) => void); this.worker!.postMessage({ id, ...job }); });
  }
  get waiting() { return !!this.ball && !this.ball.planet.giant && !this.globe; }

  /** The living planet of a scene is the one that is largest to the eye. */
  choose(f: BodyFrame): void {
    let best = 0, ball: LivingBall | null = null;
    f.order.forEach((s, i) => { const size = s.radiusM / Math.hypot(...f.eyeKm[i]!); if (isAlive(s) && size > best) { best = size; ball = s; } });
    this.ball = ball;
    if (!ball) return;
    const { planet, radiusM } = ball as LivingBall, k = keyOf(planet, radiusM), have = held(planet, radiusM) ?? null;
    if (have) { this.globe = have; this.asked = k; return; }
    if (this.asked === k) return;
    this.asked = k; this.globe = null;
    if (planet.giant) return;
    void this.ask<{ globe: Globe }>({ planet, radiusM }).then(({ globe }) => { hold(k, globe); if (this.asked === k) { this.globe = globe; this.onMap(); } });
  }

  write(scene: BodyScene, camera: CameraState, frames: FlightFrames, f: BodyFrame, bands: Bands, clouds: boolean, waves: { east: V3; north: V3; at: [number, number] } | null): void {
    const b = this.ball, u = this.data, words = new Uint32Array(u.buffer);
    u.fill(0); words[0] = 0xffffffff;
    if (b) {
      const p = b.planet, row = f.order.indexOf(b), solid = frames.solid!.find(x => x.frame.id === `${scene.frame.id}/${b.id}`)!.ground, topM = p.pressure > 0 ? 8 * gasScaleM(b.air ?? { temperatureK: p.warmth, molarKg: molar(p.gases) } as never, p.gravity) : 1e4;
      words.set([row, Number(!!p.giant), Number(clouds), Number(!!waves)]);
      if (waves) u.set([...waves.east, waves.at[0], ...waves.north, waves.at[1]], 64);
      viewAxes(camera, frames, solid).forEach((a, k) => u.set(a, 4 + 4 * k));
      const sea = wet(p), a = passes(bands, soaks, 2);
      // Bits of life and air in clear sea: a few hundredths a metre at the blue end; what is sent back goes with the inverse of the wavelength.
      const back = three(bands, um => um < 20 ? 0.0019 * (0.5 / um) ** 4.3 + 0.0012 * (0.55 / um) : 0), alive = three(bands, um => um < 3 ? 0.022 * Math.exp(-(((um - 0.44) / 0.07) ** 2)) + 0.008 : 0);
      u.set([...a.map((x, c) => x + alive[c]!), sea ? mean(bands, 1, um => um > 1000 ? 1.34 + 5 * Math.min(1, Math.log10(um / 1000)) : 1.34) : 0], 16);
      u.set([...back, 271.3], 20);
      const d = [0, 1, 2].map(c => ({ depth: mean(bands, c, um => drops(um).depth), keeps: mean(bands, c, um => drops(um).keeps) }));
      u.set([...d.map(x => Math.max(x.depth, 1e-6)), topM / 1e3], 24);
      u.set([...d.map(x => Math.max(x.keeps, 0)), p.gravity / 9.81], 28);
      u.set([b.radiusM / 1e3, Number(!sea || p.clouds === 'off'), p.warmth, 1e3 * lapse(p)], 32);
      const t = scene.time;
      u.set([seconds((t % DAY + DAY) % DAY), seconds((t % HOUR + HOUR) % HOUR), 0, 0], 36);
      if (p.giant) {
        // Round once in some 60 days against the inside; the pattern is taken as born on the clock's day, so that it stays wound as much as real ones look.
        u.set([p.seed % 1024, 0, 0, 2 + 0.6 * Math.sin(2 * Math.PI * seconds(((t % YEAR) + YEAR) % YEAR) / 31536000)], 40);
        const top = tops(p); for (const [k, tint] of [top.pale, top.dark, top.red].entries()) u.set(three(bands, um => reflectAt(tint, um)), 44 + 4 * k);
        u[47] = p.warmth;
      }
      const ring = b.ringed, day = f.days.find(x => x.sphere === b)?.day, pole = day ? viewAxes(camera, frames, scene.frame).map(a => a[0] * day.pole[0] + a[1] * day.pole[1] + a[2] * day.pole[2]) : [0, 0, 1];
      u.set([...pole, b.radiusM / 1e3], 56);
      if (ring) u.set([ring.inner / b.radiusM, ring.outer / b.radiusM, ring.depth, 1], 60);
      u.set(three(bands, um => depthAt(QUARTZ, um) - reflectance('sandstone', um)), 72);
      const key = JSON.stringify([p, bands, topM]);
      if (key !== this.tabOf) { this.tabOf = key; this.device.queue.writeTexture({ texture: this.tab }, tableOf(p, bands, topM), { bytesPerRow: TAB * 16 }, [TAB, 3]); }
      if (this.globe && this.weatherOf !== this.globe) { this.weatherOf = this.globe; this.device.queue.writeTexture({ texture: this.weather }, weatherMap(p, this.globe), { bytesPerRow: MAP[0] * 4, rowsPerImage: MAP[1] }, [MAP[0], MAP[1], 2]); }
    }
    this.device.queue.writeBuffer(this.uniform, 0, u);
  }
  destroy(): void {
    this.worker?.terminate(); this.worker = null; this.waits.clear();
    for (const t of [this.weather, this.tab, ...Object.values(this.blank)]) t.destroy();
    this.uniform.destroy(); this.suns.destroy();
  }
}
