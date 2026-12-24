/** The star system's layer on the graphics card: what the galaxy's passes read of it (docs/planet-architecture.md 2.11, 3.3). */
import { computePipeline } from '../gpu/pipelines';
import { retire } from '../gpu/retired';
import traceWgsl from '../../shaders/photometric/body/trace.wgsl?raw';
import airWgsl from '../../shaders/photometric/body/air.wgsl?raw';
import landWgsl from '../../shaders/photometric/body/land.wgsl?raw';
import lightWgsl from '../../shaders/photometric/body/light.wgsl?raw';
import packedLightWgsl from '../../shaders/photometric/packed-light.wgsl?raw';
import { cameraFocalPx, cameraRotationMatrix, type CameraState, type FlightFrames } from '../../core/camera';
import { resolveWgslModule } from '../gpu/wgsl-modules';
import { AIR_FLOATS, airTables } from './air';
import { bodyFrame, starsFrom, type Bands, type BodyFrame } from './frame';
import { LandStore, type LandOptions } from './land/store';
import type { PageName } from './land/table';
import type { V3 } from './light';
import type { BodyScene } from './scene';
import { greyGlow } from './warm';
import { LivingPass } from './living/pass';
import { livingTrace } from './living/compose';
import { RingLayer, withRings } from './ring';
import { COLUMNS, ROWS } from './land/heat';

export const bodyTraceCode = () => resolveWgslModule('body/trace.wgsl', {
  'body/trace.wgsl': traceWgsl, 'body/light.wgsl': lightWgsl, 'body/air.wgsl': airWgsl, 'body/land.wgsl': landWgsl, 'packed-light.wgsl': packedLightWgsl,
});
const M_PER_PC = 3.0856775814913673e16, SR_PER_ARCSEC2 = (Math.PI / 648000) ** 2;
/** Strips the picture is traced in, a pass each, so that no single one holds the graphics card for long. */
const STRIPS = 8;
/** With a living planet a pixel may cost ten times as much. */
const LIVING_STRIPS = 32;
/** Pixels kept round a covered disc where the march still runs: the raster and the tent read that far. */
const MARGIN_PX = 8;

export class BodyPass {
  /** The system in the scene. Without one no pass runs, and every other pass draws as if this did not exist. */
  scene: BodyScene | null = null;
  frame: BodyFrame | null = null;
  light!: GPUTexture; through!: GPUTexture; dist!: GPUTexture;
  /** One texel: dust column and light in front of the system (front.wgsl). */
  readonly front: GPUTexture;
  /** For the observation uniform: on, scene units per km, where the star field starts (scene units). */
  readonly cfg = new Float32Array(4);
  /** Pixel of the nearest body and its depth from the eye, scene units. */
  readonly at = new Float32Array(3);
  /** Cones in which an opaque body near by hides the whole galaxy: direction on scene axes and cosine. */
  readonly hidden = new Float32Array(8);
  /** The grounds of all spheres that have any. */
  land: LandStore;
  private landOf: BodyScene | null = null; private landKey = ''; private landVersion = 0;
  /** Set by tests: pages of the ground kept besides those read. */
  keep: readonly PageName[] = [];
  /** Set by tests to make the pages here, without workers. */
  makePage?: LandOptions['make'];
  /** Layers of the store of ground pages: read when the first ground comes. */
  landLayers?: number;
  private made?: GPUComputePipeline;
  /** The trace with rings in it, made in the background at the first ring; until then planets are drawn without theirs. */
  private ringed?: GPUComputePipeline | null; private rings?: RingLayer; private drawsRings = false;
  /** Everything of a living planet: made with the first and only then. Until its shader is there the ball is drawn as it was without. */
  private life?: LivingPass; private alive = false;
  private readonly view: GPUBuffer;
  /** Light sent out by heat, a layer for each lit sphere, and what each layer holds. */
  private warm!: GPUTexture; private warmOf: string[] = [];
  private readonly air: GPUBuffer;
  private airOf = ''; private airNow = new Float32Array(4); private airGround: V3 = [0, 0, 0];
  private buffers: GPUBuffer[] = [];
  private bg: GPUBindGroup | null = null;
  private readonly strips: { rows: GPUBuffer; bg?: GPUBindGroup }[];

  constructor(private readonly device: GPUDevice, private readonly onLand: () => void = () => {}) {
    this.land = new LandStore(device, [], onLand);
    this.view = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.air = device.createBuffer({ label: 'air', size: AIR_FLOATS * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.strips = Array.from({ length: STRIPS }, () => this.strip());
    this.front = device.createTexture({ label: 'layer front', size: [1, 1], format: 'rgba32float',
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING });
    this.size(1, 1);
  }

  private get plan(): GPUComputePipelineDescriptor {
    return { label: 'body trace', layout: 'auto', compute: { module: this.device.createShaderModule({ code: bodyTraceCode(), label: 'body trace' }), entryPoint: 'body_trace' } };
  }
  /** Compiled at the first system, not before. compile() does it in the background; who draws without having waited pays for it there. */
  private get pipe(): GPUComputePipeline { return this.alive ? this.life!.pipe : this.drawsRings ? this.ringed! : this.made ??= this.device.createComputePipeline(this.plan); }
  get compiled(): boolean { return !!this.made; }
  private making?: Promise<void>;
  compile(): Promise<void> {
    if (this.made) return Promise.resolve();
    return this.making ??= computePipeline(this.device, 'body trace', this.plan).then(p => { this.made ??= p; }).finally(() => { this.making = undefined; });
  }

  /** Are there rings to draw, and is their shader here? A shader that is refused is said once, and rings stay away. */
  private withRings(scene: BodyScene): boolean {
    if (!scene.spheres.some(s => s.ring)) return false;
    if (this.ringed === undefined) {
      this.ringed = null;
      void computePipeline(this.device, 'body trace, rings', { ...this.plan, label: 'body trace, rings', compute: { module: this.device.createShaderModule({ code: withRings(bodyTraceCode()), label: 'body trace, rings' }), entryPoint: 'body_trace' } })
        .then(p => { this.ringed = p; this.ringsWaited = false; this.onLand(); }, (e: unknown) => { this.ringsWaited = false; console.error('Rings cannot be drawn.', e); });
      this.ringsWaited = true;
    }
    return !!this.ringed;
  }
  /** The rings' shader is still being made: a tool that waits for a finished picture waits for it. */
  ringsWaited = false;

  /** Whether a planet with sea, weather or belts can be drawn now. Its trace holds the rings too where the scene has any. */
  private living(scene: BodyScene): boolean {
    if (!scene.spheres.some(s => s.planet)) return false;
    return (this.life ??= new LivingPass(this.device, rings => livingTrace(rings ? withRings(bodyTraceCode()) : bodyTraceCode()), this.onLand)).ask(scene.spheres.some(s => s.ring));
  }
  /** For tests and tools. */
  get livingPass(): LivingPass | undefined { return this.life; }
  /** As many strips as the pixels need. */
  private suit(): void {
    const count = this.alive ? LIVING_STRIPS : STRIPS;
    if (this.strips.length === count) return;
    for (const s of this.strips.splice(count)) s.rows.destroy();
    while (this.strips.length < count) this.strips.push(this.strip());
    this.layStrips();
  }
  private strip() { return { rows: this.device.createBuffer({ label: 'body strip', size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }) }; }
  private layStrips(): void { this.strips.forEach((s, k) => this.device.queue.writeBuffer(s.rows, 0, new Uint32Array([0, 8 * k * this.stripGroups, 0, 0]))); }

  /** True when the planes were made again: every pass that reads them must bind again. */
  size(width: number, height: number): boolean {
    if (!this.scene) width = height = 1;
    if (this.light?.width === width && this.light.height === height) return false;
    for (const t of [this.light, this.through, this.dist]) t?.destroy();
    const make = (label: string, format: GPUTextureFormat) => this.device.createTexture({ label, format, size: [width, height],
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING });
    this.light = make('layer light', 'r32uint');
    this.through = make('layer through', 'rgba8unorm');
    this.dist = make('layer distance', 'r32float');
    this.layStrips();
    this.bg = null;
    return true;
  }

  /** One of the planes could not be made: the next size() makes them again. */
  remake(): void {
    for (const t of [this.light, this.through, this.dist]) t?.destroy();
    this.light = this.through = this.dist = undefined!;
    this.bg = null;
  }

  /** The store of ground pages again with one layer. False when it is that small already. */
  shed(): boolean {
    if (this.landKey.length < 3 || this.landLayers === 1) return false;
    this.landLayers = 1; this.landKey = '';
    return true;
  }

  /** Rows of 8 pixels in a strip. */
  private get stripGroups() { return Math.ceil(this.light.height / 8 / this.strips.length); }

  /** The store for the spheres that have ground. It is made with the first and stays. */
  private grounds(): void {
    const s = this.scene!, lands = s.spheres.filter(x => x.land), key = JSON.stringify(lands.map(x => [x.id, x.radiusM, x.land]));
    if (key !== this.landKey) {
      if (lands.length && this.landKey.length < 3) { this.land.destroy(); this.land = new LandStore(this.device, lands, this.onLand, { make: this.makePage, layers: this.landLayers }); this.bg = null; }
      else this.land.scene(lands);
    } else if (s !== this.landOf) this.land.scene(lands);
    this.landKey = key; this.landOf = s;
    this.land.keep = this.keep;
    if (this.landVersion !== this.land.version) { this.landVersion = this.land.version; this.bg = null; }
  }

  /** `near`: the star field's usual start, scene units. `seconds` since the last frame, endless after a cut. */
  write(camera: CameraState, frames: FlightFrames, near: number, solidAngleArcsec2: number, bands: Bands, seconds = Infinity): void {
    this.cfg.fill(0); this.at.fill(0); this.hidden.fill(0);
    this.frame = null;
    if (!this.scene) return;
    const alive = this.living(this.scene), drawsRings = alive ? this.life!.rings : this.withRings(this.scene), turned = alive !== this.alive;
    this.alive = alive; this.suit();
    if (turned || drawsRings !== this.drawsRings || alive && this.life!.turned) { this.drawsRings = drawsRings; this.bg = null; for (const s of this.strips) s.bg = undefined; }
    this.grounds();
    this.land.update(this.scene, camera, frames, seconds);
    const means = new Map(this.scene.spheres.flatMap(x => { const mean = this.land.mean(x.id, bands); return mean ? [[x.id, { mean: alive ? LivingPass.mean(x, mean) : mean, row: this.land.row(x.id)! }] as const] : []; }));
    const dev = this.device, f = this.frame = bodyFrame(this.scene, camera, frames, bands, means);
    const focal = cameraFocalPx(camera), unitM = frames.scene.unitPc * M_PER_PC, w = camera.width, h = camera.height;
    const view = new Float32Array([w, h, focal, solidAngleArcsec2 * SR_PER_ARCSEC2, 0, 0, 0, 0]);
    new Uint32Array(view.buffer).set([f.order.length, f.sourceRow.length], 4);
    dev.queue.writeBuffer(this.view, 0, view);
    const data = [f.balls, f.sources, f.pairs, f.cover];
    if (data.some((d, i) => this.buffers[i]?.size !== d.byteLength)) {
      for (const b of this.buffers) b.destroy();
      this.buffers = data.map(d => dev.createBuffer({ size: d.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }));
      this.bg = null;
    }
    const life = alive ? this.life! : null;
    life?.store.choose(f);
    this.writeAir(f, bands);
    life?.write(this.scene, camera, frames, f, bands, () => this.airNow, this.airOf, this.airGround);
    this.land.write(this.scene, camera, frames, f, bands, 1 / focal);
    this.writeWarm(f, bands);
    if (drawsRings) (this.rings ??= new RingLayer(dev)).write(f, bands);
    data.forEach((d, i) => dev.queue.writeBuffer(this.buffers[i]!, 0, d.buffer as ArrayBuffer));
    this.bg ??= dev.createBindGroup({ layout: this.pipe.getBindGroupLayout(0), entries: [
      { binding: 0, resource: { buffer: this.view } },
      { binding: 16, resource: this.warm.createView({ dimension: '2d-array' }) },
      ...this.buffers.map((buffer, i) => ({ binding: 1 + i, resource: { buffer } })),
      ...[this.light, this.through, this.dist].map((t, i) => ({ binding: 5 + i, resource: t.createView() })),
      { binding: 8, resource: { buffer: this.land.data } }, { binding: 9, resource: { buffer: this.land.heads } }, { binding: 10, resource: this.land.sampler }, { binding: 15, resource: { buffer: this.air } },
      ...[this.land.tiles.height, this.land.tiles.share, this.land.tiles.state, this.land.tiles.cover].map((t, i) => ({ binding: 11 + i, resource: t.createView({ dimension: '2d-array' }) })),
      ...drawsRings ? [{ binding: 17, resource: { buffer: this.rings!.data } }, { binding: 18, resource: this.rings!.texture.createView() }] : [],
    ] });
    this.cfg.set([1, 1e3 / unitM, starsFrom(f, near * unitM) / unitM]);
    const depth = -f.eyeKm[0]![2] * 1e3 / unitM;
    if (depth > 0) this.at.set([w / 2 - f.eyeKm[0]![0] / f.eyeKm[0]![2] * focal, h / 2 - f.eyeKm[0]![1] / f.eyeKm[0]![2] * focal, depth]);
    // The march can leave out what the largest two hide. Suns too: nothing shines through them.
    const r = cameraRotationMatrix(camera), wide = f.eyeKm.map((c, i) => {
      const d = Math.hypot(...c), margin = MARGIN_PX / focal;
      return { c, d, a: Math.asin(Math.min(f.order[i]!.radiusM / 1e3 / d, 1)) - margin };
    }).filter(x => x.a > 0 && x.d * 1e3 < near * unitM).sort((x, y) => y.a - x.a);
    wide.slice(0, 2).forEach(({ c, d, a }, i) =>
      this.hidden.set([0, 1, 2].map(k => (r[k]! * c[0] + r[3 + k]! * c[1] + r[6 + k]! * c[2]) / d).concat(Math.cos(a)), 4 * i));
  }

  private writeWarm(f: BodyFrame, bands: Bands): void {
    if (this.warm?.depthOrArrayLayers !== Math.max(f.days.length, 1)) {
      retire(this.device, this.warm);
      this.warm = this.device.createTexture({ label: 'heat of spheres', format: 'rgba32float', size: [COLUMNS, ROWS, Math.max(f.days.length, 1)], usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
      this.warmOf = []; this.bg = null;
    }
    const suns = f.sourceRow.map(r => f.order[r]!);
    f.days.forEach(({ sphere, day }, z) => {
      const own = sphere.land ? this.land.glow(sphere.id, bands) : null, key = JSON.stringify([sphere.id, bands, own?.name ?? [day.suns, day.spin, sphere.albedo, sphere.inertia]]);
      if (key === this.warmOf[z]) return;
      this.warmOf[z] = key;
      this.device.queue.writeTexture({ texture: this.warm, origin: [0, 0, z] }, own?.map() ?? greyGlow(sphere, day, suns, bands, !!this.scene!.calm), { bytesPerRow: COLUMNS * 16 }, [COLUMNS, ROWS]);
    });
  }

  /** Its tables are made again only when the air, the bands or the colour of the ground change. */
  private writeAir(f: BodyFrame, bands: Bands): void {
    const ball = this.alive ? this.life!.store.ball : null, row = ball ? ball.air ? f.order.indexOf(ball) : -1 : f.order.findIndex(s => s.air), s = f.order[row], bare = s && this.land.mean(s.id, bands), mean = ball && bare ? LivingPass.mean(ball, bare) : bare, ground = (mean ?? [0, 1, 2].map(() => s?.albedo ?? 0)).map(x => Math.round(x * 50) / 50) as V3;
    const longest = ball ? 1e7 : undefined, key = s ? JSON.stringify([s.air, s.radiusM, s.gravity, bands, ground, ...longest ? [longest] : []]) : 'none';
    if (key !== this.airOf) { this.airOf = key; this.airGround = ground; this.device.queue.writeBuffer(this.air, 0, this.airNow = s ? airTables(s.air!, s.radiusM, s.gravity!, bands, ground, longest) as Float32Array<ArrayBuffer> : new Float32Array(4)); }
    this.device.queue.writeBuffer(this.air, 0, new Uint32Array([Math.max(row, 0)]));
  }

  /** The passes before a living planet's trace alone: for tests that let its clouds settle. */
  encodeLife(enc: GPUCommandEncoder): void { if (this.alive) this.life!.encode(enc); }
  encode(enc: GPUCommandEncoder, timestampWrites?: GPUComputePassTimestampWrites, between?: () => void): void {
    const life = this.alive ? this.life! : null;
    life?.encode(enc);
    const groups = Math.ceil(this.light.height / 8), count = Math.ceil(groups / this.stripGroups);
    for (let k = 0; k < count; k++) {
      if (k || life) between?.();
      // The first strip's pass takes the time it starts, the last one's the time it ends.
      const from = k === 0 ? timestampWrites?.beginningOfPassWriteIndex : undefined, to = k === count - 1 ? timestampWrites?.endOfPassWriteIndex : undefined;
      const p = enc.beginComputePass({ label: 'body trace', timestampWrites: timestampWrites && (from !== undefined || to !== undefined)
        ? { querySet: timestampWrites.querySet, beginningOfPassWriteIndex: from, endOfPassWriteIndex: to } : undefined });
      p.setPipeline(this.pipe);
      p.setBindGroup(0, this.bg!); 
      if (life) { p.setBindGroup(2, life.group); p.setBindGroup(3, life.seaGroup); }
      const strip = this.strips[k]!;
      p.setBindGroup(1, strip.bg ??= this.device.createBindGroup({ layout: this.pipe.getBindGroupLayout(1), entries: [{ binding: 0, resource: { buffer: strip.rows } }] }));
      p.dispatchWorkgroups(Math.ceil(this.light.width / 8), Math.min(this.stripGroups, groups - k * this.stripGroups));
      p.end();
    }
  }

  destroy(): void {
    this.land.destroy(); this.rings?.destroy(); this.life?.destroy();
    for (const t of [this.light, this.through, this.dist, this.front, this.warm]) t?.destroy();
    for (const b of [this.view, this.air, ...this.strips.map(x => x.rows), ...this.buffers]) b.destroy();
  }
}
