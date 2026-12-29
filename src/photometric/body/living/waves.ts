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
import { WIND_ROWS } from './compose';
import { A, eastOf, readAt, type Globe } from './globe';
import type { Planet } from './record';
import { seaPlan, windPage } from './sea';

const files = { 'sea-common.wgsl': common, 'sea-fft.wgsl': fft, 'sea-mips.wgsl': mips, 'sea-patch.wgsl': patch }, code = (n: keyof typeof files) => resolveWgslModule(n, files);
const HOUR = 3600n << 32n;
/** Waves are drawn below this height, km: from higher up none is as wide as a pixel. */
const HIGHEST_KM = 60, STEP_KM = 6;

/** The plane the waves are worked out in: its ways (view axes), the eye's place on it (m), and the wind there: steady and gusty strength (m/s), and its way. */
export interface WavePlane { east: V3; north: V3; at: [number, number]; wind: [number, number, number, number] }

export class LivingWaves {
  /** Other textures than before: bind again. */
  changed = false;
  private render: SeaRender | null = null; private key = ''; private failed = false; private gone = false; private on = false; private time = 0; private wind?: Uint16Array<ArrayBuffer>; private windOf = '';
  /** Asked for and not there yet. */
  get building() { return !!this.key && !this.render && !this.failed && !this.gone; }
  private anchor: V3 | null = null; private last = NaN;
  private readonly table: GPUBuffer; private readonly blank: { buffer: GPUBuffer; one: GPUTexture; tile: GPUSampler };
  constructor(private readonly device: GPUDevice, private readonly again: () => void) {
    this.table = device.createBuffer({ label: 'sea by wind', size: WIND_ROWS * 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.blank = { buffer: device.createBuffer({ label: 'sea, none', size: 1024, usage: GPUBufferUsage.UNIFORM }), one: device.createTexture({ label: 'sea tile, none', size: [1, 1, 2], format: 'rgba16float', usage: GPUTextureUsage.TEXTURE_BINDING }),
      tile: device.createSampler({ minFilter: 'linear', magFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat', maxAnisotropy: 8 }) };
  }
  get bytes() { return this.render?.bytes ?? 0; }
  update(p: Planet, g: Globe, ball: Sphere, scene: BodyScene, camera: CameraState, frames: FlightFrames): WavePlane | null {
    this.on = false;
    const solid = frames.solid!.find(x => x.frame.id === `${scene.frame.id}/${ball.id}`)!.ground, k = solid.unitPc / PC_PER_KM, eye = convert(cameraPlace(camera, frames), solid).offset.map(x => x * k) as V3, far = Math.hypot(...eye), at = eye.map(x => x / far) as V3, R = ball.radiusM / 1e3;
    if (far - R > HIGHEST_KM) return null;
    const key = JSON.stringify([p.seed, p.gravity, ball.radiusM]);
    if (key !== this.key) {
      this.key = key; this.render?.destroy(); this.render = null; this.failed = false; this.changed = true;
      const plan = seaPlan(p.seed, p.gravity, 7.4e-5, ball.radiusM), rows = new Float32Array(WIND_ROWS * 4), none = new Uint16Array(8);
      rows.set(plan.table); this.device.queue.writeBuffer(this.table, 0, rows);
      const sky: SeaSky = { dome: { w: 1, h: 1, mips: [none.slice(0, 4)] }, haze: { w: 1, h: 1, data: none, reach: 1 }, share: { n: 1, data: none.slice(0, 4), mean: 1 }, sun: [0, 0, 0], sky: [0, 0, 0], radius: 0, star: [0, 0, 1] };
      SeaRender.create(this.device, { 'sea-fft': code('sea-fft.wgsl'), 'sea-mips': code('sea-mips.wgsl'), 'sea-patch': code('sea-patch.wgsl'), 'sea-foam': '', 'sea-mesh': '', 'sea-light': '' }, plan, sky, 1, 1, 3, true).then(r => {
        if (this.gone || this.key !== key) { r.destroy(); return; }
        this.render = r; this.changed = true; this.windOf = ''; this.last = NaN; this.again();
      }, e => { this.failed = true; console.error('The waves cannot be drawn.', e); this.again(); });
    }
    if (!this.render || this.failed) return null;
    // The plane touches the sea at the nearest point of a lattice, so waves keep their places, and the same place always has the same ones.
    this.anchor = unit(at.map(x => Math.round(x * R / STEP_KM) * STEP_KM / R) as V3);
    const e = eastOf(this.anchor), n = cross(this.anchor, e), to = at.map((x, i) => (x - this.anchor![i]!) * R * 1e3) as V3, U = Math.max(1.25 * Math.hypot(readAt(g.east, A, at), readAt(g.north, A, at)) + 2, 2), w = [Math.round(2 * U) / 2, Math.round(4 * readAt(g.east, A, this.anchor)) / 4, Math.round(4 * readAt(g.north, A, this.anchor)) / 4] as const, name = JSON.stringify([w, this.anchor]);
    if (name !== this.windOf) { this.windOf = name; this.wind = windPage(...w); }
    const axes = viewAxes(camera, frames, solid), up = at, flat = (v: V3) => { const a = dot(v, up); return unit(v.map((x, i) => x - a * up[i]!) as V3); }, view = (v: V3) => axes.map(a => dot(a, v)) as V3;
    this.time = seconds((scene.time % HOUR + HOUR) % HOUR); this.on = true;
    return { east: view(flat(e)), north: view(flat(n)), at: [dot(to, e), dot(to, n)], wind: [w[0], 1.15 * w[0], w[1] / (Math.hypot(w[1], w[2]) || 1), w[2] / (Math.hypot(w[1], w[2]) || 1)] };
  }
  /** Whether there was anything to do. */
  encode(enc: GPUCommandEncoder): boolean {
    if (!this.on || !this.render || this.time === this.last && !this.wind) return false;
    this.render.waves(enc, this.time, this.wind); this.wind = undefined; this.last = this.time;
    return true;
  }
  /** As sea-common.wgsl and sea-read.wgsl have them, in the trace's fourth group, or a river's in their place (stream.ts), or the finer weather of a ball of gas, which has no sea (`piece`); the wind's texture and its sampler are not read there (compose.ts). */
  entries(river: { map: GPUTexture; tab: GPUBuffer } | null = null, piece?: GPUTexture | null): GPUBindGroupEntry[] {
    const t = this.render?.tiles, b = this.blank, view = (x: GPUTexture) => x.createView({ dimension: '2d-array' }), a = [t?.patch, piece ?? t?.tiles].map(x => view(x ?? b.one));
    return [{ binding: 0, resource: { buffer: t?.uniform ?? b.buffer } }, { binding: 2, resource: b.tile }, { binding: 4, resource: { buffer: river?.tab ?? this.table } }, ...a.map((resource, i) => ({ binding: 5 + i, resource: i === 1 && river ? view(river.map) : resource }))];
  }
  destroy(): void { this.gone = true; this.render?.destroy(); this.render = null; this.table.destroy(); this.blank.buffer.destroy(); this.blank.one.destroy(); }
}
