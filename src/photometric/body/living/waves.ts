/** The wave passes of planet/sea.ts in the engine: one sea state a planet, turned to the wind of the place below the eye, on a plane that touches the sea there. */
import fft from '../../../shaders/photometric/planet/sea-fft.wgsl?raw';
import mips from '../../../shaders/photometric/planet/sea-mips.wgsl?raw';
import patch from '../../../shaders/photometric/planet/sea-patch.wgsl?raw';
import common from '../../../shaders/photometric/planet/sea-common.wgsl?raw';
import { cameraPlace, type CameraState, type FlightFrames } from '../../../core/camera';
import { PC_PER_KM, convert } from '../../../core/frames';
import { seconds } from '../../../universe/clock';
import { resolveWgslModule } from '../../gpu/wgsl-modules';
import { SeaRender, type SeaSky } from '../../planet/sea';
import { viewAxes } from '../frame';
import type { V3 } from '../light';
import type { BodyScene, Sphere } from '../scene';
import { cross, dot, unit } from '../land/noise';
import { SHEET_SQUARES, WINDS, type Made, type Sheet } from '../../../sea-maker/plan';
import type { LivingStore } from './living';
import { FOAM_ROWS, WIND_ROWS } from './compose';
import { FOAM_PAGES, foamRows, levelsOf, LivingFoam, type Levels } from './foam';
import { A, eastOf, readAt, type Globe } from './globe';
import type { Planet } from './record';
import { seaPlan, windPage } from './sea';

const files = { 'sea-common.wgsl': common, 'sea-fft.wgsl': fft, 'sea-mips.wgsl': mips, 'sea-patch.wgsl': patch }, code = (n: keyof typeof files) => resolveWgslModule(n, files);
const HOUR = 3600n << 32n;
/** The old pictures' own sea (core/water `SEA`). */
const OLD_WATER = { chl: 0.12, silt: 0, chalk: 0, cdom: 0 };
/** Waves are drawn below this height, km: from higher up none is as wide as a pixel. */
const HIGHEST_KM = 60, STEP_KM = 6;

/** The plane the waves are worked out in: its ways (view axes), the eye's place on it (m), and the wind there: steady and gusty strength (m/s), and its way. */
export interface WavePlane { east: V3; north: V3; at: [number, number]; wind: [number, number, number, number] }

export class LivingWaves {
  /** Other textures than before: bind again. */
  changed = false;
  private render: SeaRender | null = null; private key = ''; private failed = false; private gone = false; private on = false; private time = 0; private wind?: Uint16Array<ArrayBuffer>; private windOf = '';
  /** Asked for and not there yet. */
  get building() { return !!this.key && !this.render && !this.failed && !this.gone || !!this.foam?.clock.making && !this.foam.clock.shown; }
  /** Height of the waves about the eye, m, as sailors tell it: the mean of the highest third, foot to crest. 0: none are drawn. */
  tallM = 0;
  private anchor: V3 | null = null; private last = NaN;
  private readonly table: GPUBuffer; private readonly blank: { buffer: GPUBuffer; one: GPUTexture; tile: GPUSampler };
  constructor(private readonly device: GPUDevice, private readonly store: Pick<LivingStore, 'ask'>, private readonly again: () => void) {
    this.table = device.createBuffer({ label: 'sea by wind', size: WIND_ROWS * 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.blank = { buffer: device.createBuffer({ label: 'sea, none', size: 1024, usage: GPUBufferUsage.UNIFORM }), one: device.createTexture({ label: 'sea tile, none', size: [1, 1, 2], format: 'rgba16float', usage: GPUTextureUsage.TEXTURE_BINDING }),
      tile: device.createSampler({ minFilter: 'linear', magFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat', maxAnisotropy: 8 }) };
  }
  get bytes() { return (this.render?.bytes ?? 0) + (this.foam?.bytes ?? 0); }
  /** The old sea's foam and water (foam.ts), on a planet with the old makers' weather: what it goes by, and whether all of its tables are there. */
  private foam: LivingFoam | null = null; private levels: Levels | null = null; private sheet = false; private made: { table: Float32Array; tall: number[]; sg: number } | null = null; private planet: Planet | null = null;
  /** Shares of 31 bands in the channels of the picture; and those the table has. */
  shares: number[][] | null = null; private lit = ''; private litAsked = '';
  /** Height of the sea under a steady wind, m. */
  private tall(u: number): number { const { table, tall } = this.made!, x = Math.min(2 * u, WINDS - 1.001), i = Math.floor(x); return 4 * Math.sqrt(tall.reduce((s, v, b) => s + v * (table[b * WINDS + i]! * (1 - x + i) + table[b * WINDS + i + 1]! * (x - i)) ** 2, 0)); }
  /** Asks for what the old water needs and says whether it is all there. */
  private furnished(): boolean {
    const shares = this.shares, key = JSON.stringify(shares); if (!shares || !this.made || !this.planet) return false;
    if (key !== this.litAsked) {
      this.litAsked = key; this.store.ask<{ rows: Float32Array }>({ planet: this.planet, radiusM: 1, light: { water: OLD_WATER, shares } }).then(({ rows }) => {
        if (this.gone || this.litAsked !== key) return;
        const o = new Float32Array(4 * rows.length / 3); for (let i = 0; i < rows.length / 3; i++) o.set(rows.subarray(3 * i, 3 * i + 3), 4 * i); this.device.queue.writeBuffer(this.table, 16 * FOAM_ROWS.water, o); this.lit = key; this.again();
      }, (e: unknown) => { console.error('The light of the water did not come.', e); });
    }
    return this.sheet && !!this.levels && this.lit === key;
  }
  private furnish(r: SeaRender, planet: Planet, key: string) {
    const here = () => !this.gone && this.key === key; this.sheet = false;
    this.store.ask<{ sheet: Sheet }>({ planet, radiusM: 1, sheet: true }).then(({ sheet }) => {
      if (!here()) return;
      const texture = r.tiles.tiles, at = r.spare + 4 * FOAM_PAGES, put = (d: Uint16Array<ArrayBuffer>, side: number, layer: number, mipLevel: number, n: number) => { this.device.queue.writeTexture({ texture, mipLevel, origin: [0, 0, layer] }, d, { bytesPerRow: 8 * side, rowsPerImage: side }, [side, side, n]); };
      sheet.squares.forEach((d, z) => { if (z < 6) put(d, 256 >> z, at, z, 16); else put(d, 256, at + 16, 0, 1); }); const l = new Float32Array(4 * Math.ceil(sheet.level.length / 4)); l.set(sheet.level); this.device.queue.writeBuffer(this.table, 16 * FOAM_ROWS.lace, l); this.sheet = true; this.again();
    }, (e: unknown) => { console.error('The lace of the foam did not come.', e); });
    if (!this.levels) fetch(new URL('../../../sea-maker/worlds/foam-levels.bin', import.meta.url)).then(x => { if (!x.ok) throw new Error(`${x.status}`); return x.arrayBuffer(); }).then(b => { this.levels = levelsOf(b); this.again(); }, (e: unknown) => { console.error('The levels of the foam did not come.', e); });
  }
  update(p: Planet, g: Globe, ball: Sphere, scene: BodyScene, camera: CameraState, frames: FlightFrames): WavePlane | null {
    this.on = false; this.tallM = 0;
    const solid = frames.solid!.find(x => x.frame.id === `${scene.frame.id}/${ball.id}`)!.ground, k = solid.unitPc / PC_PER_KM, eye = convert(cameraPlace(camera, frames), solid).offset.map(x => x * k) as V3, far = Math.hypot(...eye), at = eye.map(x => x / far) as V3, R = ball.radiusM / 1e3;
    if (far - R > HIGHEST_KM) return null;
    const key = JSON.stringify([p.seed, p.gravity, ball.radiusM]);
    if (key !== this.key) {
      this.key = key; this.render?.destroy(); this.render = null; this.foam?.destroy(); this.foam = null; this.made = null; this.planet = p; this.litAsked = ''; this.failed = false; this.changed = true;
      const none = new Uint16Array(8), radiusM = ball.radiusM;
      const sky: SeaSky = { dome: { w: 1, h: 1, mips: [none.slice(0, 4)] }, haze: { w: 1, h: 1, data: none, reach: 1 }, share: { n: 1, data: none.slice(0, 4), mean: 1 }, sun: [0, 0, 0], sky: [0, 0, 0], radius: 0, star: [0, 0, 1] };
      // Open sea under a steady 9 m/s for two days; other winds go by its table.
      this.store.ask<{ made: Made }>({ planet: p, radiusM, sea: { gravity: p.gravity, wind: 9, fetchM: 5e5, hours: 48, depthM: 1e9, seed: p.seed } }).then(({ made }) => {
        const plan = seaPlan(made, p.gravity, 7.4e-5, radiusM), rows = new Float32Array(WIND_ROWS * 4);
        if (this.key === key && !this.gone) { rows.set(plan.table); const long = made.bands.slice(0, plan.foamBands); this.made = { table: made.table, tall: made.tall, sg: Math.sqrt(long.reduce((s, b) => s + b.up + b.side, 0)) }; this.device.queue.writeBuffer(this.table, 0, rows); }
        return SeaRender.create(this.device, { 'sea-fft': code('sea-fft.wgsl'), 'sea-mips': code('sea-mips.wgsl'), 'sea-patch': code('sea-patch.wgsl'), 'sea-foam': '', 'sea-mesh': '', 'sea-light': '' }, plan, sky, 1, 1, 3, true, p.weather ? 4 * FOAM_PAGES + SHEET_SQUARES : 0);
      }).then(r => {
        if (this.gone || this.key !== key) { r.destroy(); return; }
        if (p.weather) { this.foam = new LivingFoam(this.device, r, this.made!.sg, this.again); this.furnish(r, p, key); }
        this.render = r; this.changed = true; this.windOf = ''; this.last = NaN; this.again();
      }, e => { this.failed = true; console.error('The waves cannot be drawn.', e); this.again(); });
    }
    if (!this.render || this.failed) return null;
    // The plane touches the sea at the nearest point of a lattice, so waves keep their places, and the same place always has the same ones.
    this.anchor = unit(at.map(x => Math.round(x * R / STEP_KM) * STEP_KM / R) as V3);
    const e = eastOf(this.anchor), n = cross(this.anchor, e), to = at.map((x, i) => (x - this.anchor![i]!) * R * 1e3) as V3, U = Math.max(1.25 * Math.hypot(readAt(g.east, A, at), readAt(g.north, A, at)) + 2, 2), w = [Math.round(2 * U) / 2, Math.round(4 * readAt(g.east, A, this.anchor)) / 4, Math.round(4 * readAt(g.north, A, this.anchor)) / 4] as const, name = JSON.stringify([w, this.anchor]);
    if (this.made) this.tallM = this.tall(w[0]);
    if (name !== this.windOf) { this.windOf = name; this.wind = windPage(...w); }
    const axes = viewAxes(camera, frames, solid), up = at, flat = (v: V3) => { const a = dot(v, up); return unit(v.map((x, i) => x - a * up[i]!) as V3); }, view = (v: V3) => axes.map(a => dot(a, v)) as V3;
    this.time = seconds((scene.time % HOUR + HOUR) % HOUR); this.on = true;
    if (this.foam) {
      const ahead = axes[2]!.map(x => -x) as V3, there = this.mirrors && this.furnished(), down = dot(ahead, up) < -0.866, x = dot(ahead, e), y = dot(ahead, n), l = Math.hypot(x, y) || 1, turn = Math.hypot(w[1], w[2]) || 1;
      this.foam.clock.ask(there && w[0] > 3.5 ? { at: [dot(to, e), dot(to, n)], high: (far - R) * 1e3, ahead: down ? null : [x / l, y / l], seconds: this.time, waves: `${key} ${name}` } : null);
      this.state = there ? () => foamRows(this.levels!, this.made!.sg, w[0], [w[1] / turn, w[2] / turn], this.time, this.foam!.clock.shown?.pages ?? null, this.tall(w[0])) : null;
    }
    return { east: view(flat(e)), north: view(flat(n)), at: [dot(to, e), dot(to, n)], wind: [w[0], 1.15 * w[0], w[1] / (Math.hypot(w[1], w[2]) || 1), w[2] / (Math.hypot(w[1], w[2]) || 1)] };
  }
  /** The sky the water mirrors, and the one that lies with the tiles now. */
  dome: GPUTexture | null = null; private laid: { dome: GPUTexture; by: SeaRender } | null = null;
  /** The dome will lie with the tiles when the trace runs. */
  get mirrors(): boolean { return !!this.dome && !!this.render && this.on && this.render.fits(this.dome); }
  /** Whether there was anything to do. */
  encode(enc: GPUCommandEncoder, between?: () => void): boolean {
    const drew = this.lay(enc); if (!this.foam || !this.on || !this.render) return drew;
    this.foam.encode(enc, this.time, between); if (this.foam.clock.making && this.foam.here) this.again();
    this.device.queue.writeBuffer(this.table, 16 * FOAM_ROWS.state, this.state?.() ?? new Float32Array(4)); return true;
  }
  /** What old-foam.wgsl goes by after this frame's steps; null: the old water is not there. */
  private state: (() => Float32Array<ArrayBuffer>) | null = null;
  private lay(enc: GPUCommandEncoder): boolean {
    if (this.mirrors && (this.laid?.dome !== this.dome || this.laid?.by !== this.render)) { this.render!.mirror(enc, this.dome!); this.laid = { dome: this.dome!, by: this.render! }; }
    if (!this.on || !this.render || this.time === this.last && !this.wind) return false;
    this.render.waves(enc, this.time, this.wind); this.wind = undefined; this.last = this.time;
    return true;
  }
  /** As sea-common.wgsl and sea-read.wgsl have them, in the trace's fourth group, or in their place a river's (stream.ts) or the piece of a ball of gas, which has no sea (giants/store.ts); the wind's texture and its sampler are not read there (compose.ts). */
  entries(other: { map: GPUTexture; tab?: GPUBuffer } | null = null): GPUBindGroupEntry[] {
    const t = this.render?.tiles, b = this.blank, view = (x: GPUTexture) => x.createView({ dimension: '2d-array' }), a = [t?.patch, t?.tiles].map(x => view(x ?? b.one));
    return [{ binding: 0, resource: { buffer: t?.uniform ?? b.buffer } }, { binding: 2, resource: b.tile }, { binding: 4, resource: { buffer: other?.tab ?? this.table } }, ...a.map((resource, i) => ({ binding: 5 + i, resource: i === 1 && other ? view(other.map) : resource }))];
  }
  destroy(): void { this.gone = true; this.foam?.destroy(); this.foam = null; this.render?.destroy(); this.render = null; this.table.destroy(); this.blank.buffer.destroy(); this.blank.one.destroy(); }
}
