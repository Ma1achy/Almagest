/** What a living planet adds to the body trace (compose.ts) and the passes before it. Made with the first such planet: a scene without one holds none of this. */
import type { CameraState, FlightFrames } from '../../../core/camera';
import type { Bands } from '../../../core/bands';
import type { BodyFrame } from '../../../engine/body/body-frame';
import type { V3 } from '../../../core/sunlight';
import type { BodyScene, Sphere } from '../../../engine/body/scene';
import { convert, convertVector, PC_PER_KM } from '../../../core/frames';
import { cameraFocalPx, cameraPlace } from '../../../core/camera';
import { seconds } from '../../../universe/clock';
import { viewAxes } from '../../../engine/body/frame';
import type { AirNow, PartLayer } from '../../../engine/body/trace-part.gpu';
import { livingPart } from './compose';
import { LivingClouds } from './clouds';
import { LivingWaves } from './waves';
import { carried, type Eye } from '../../../engine/body/weather-view';
import { WeatherLayer } from '../../weather/layer';
import { onOld } from '../land/made';
import { FILES, seenBy, sharesOf, TOP_KM, waterShares } from './old-weather';
import { LivingStream, SIDE, WIDE_M } from './stream';
import { streamIn, type River } from './river';
import { LivingRows, LivingStore, isAlive, type Carried } from './living';
import { dayOf } from '../../../engine/body/day';
import { wet } from './record';
import { retire } from '../../../engine/gpu/retired';

export class LivingPass implements PartLayer {
  readonly part = livingPart;
  /** A living ball takes several times the work of a plain one: the picture is cut into more strips. */
  readonly cutInto = 32;
  static wanted(this: void, scene: BodyScene) { return scene.spheres.some(s => s.planet); }
  wanted(scene: BodyScene) { return LivingPass.wanted(scene); }
  readonly store: LivingStore;
  get footprint() {
    const data = this.store.data;
    const head = new Uint32Array(data.buffer, data.byteOffset, 3);
    const sky = head[1] || head[2] || data[LivingRows.float('eye', 'under')];
    return { live_row: (head[0]! + 1) >>> 0, live_sky: Number(!!sky) };
  }
  /** The trace it was last bound with. */
  private pipe: GPUComputePipeline | null = null;
  /** Maps, clouds or waves are still being made. */
  waits = false;
  holding = false;
  get count() { return Number(this.store.active); }
  get seaDrawn() { return !!this.count && wet(this.store.ball!.planet); }
  get cloudsDrawn() { return this.showing || !!this.oldOn; }
  readonly clouds: LivingClouds; readonly waves: LivingWaves; readonly stream: LivingStream; private sea?: GPUBindGroup;
  /** Group 2 of the trace, by the parity of the clouds' frame. */
  private bgs: (GPUBindGroup | undefined)[] = []; private showing = false;
  /** The old makers' weather, for a planet that names it, and the distances of the trace's last picture. */
  private lookingAtWeather = false;
  private old: { of: string; layer: WeatherLayer } | null = null; private oldOn: GPUTexture | null = null; private was: Carried | undefined; ends: GPUTexture | null = null;
  constructor(private readonly device: GPUDevice, private readonly again: () => void) { this.store = new LivingStore(device, again); this.clouds = new LivingClouds(device, this.store, again); this.waves = new LivingWaves(device, this.store, again);
    this.stream = new LivingStream(device, maker => { const b = this.store.ball!; return this.store.ask<{ river: River }>({ planet: b.planet, radiusM: b.radiusM, river: { maker, n: SIDE, sideM: WIDE_M } }).then(r => r.river); }, again);
  }

  /** Share of light the whole planet sends back, with its sea and clouds: what it has as a point, and what lights its air from below. `ground`: of its land. */
  static mean(s: Sphere, ground: V3): V3 {
    if (!isAlive(s)) return ground;
    const p = s.planet, sea = wet(p) ? p.water : 0, cloud = wet(p) && p.clouds !== 'off' ? 0.5 : 0;
    return ground.map(g => (1 - cloud) * ((1 - sea) * g + sea * 0.06) + cloud * 0.55) as V3;
  }

  write(f: BodyFrame, bands: Bands, scene: BodyScene, from: { camera: CameraState; frames: FlightFrames; seconds?: number }, { tables, key: airKey, ground }: AirNow): boolean {
    const { camera, frames } = from, air = () => tables, s = this.store, ball = s.ball, p = ball?.planet, was = this.showing;
    this.showing = this.lookingAtWeather = false; let looked = false;
    if (ball && p && s.globe && wet(p) && p.clouds !== 'off' && ball.air) {
      const solid = frames.solid!.find(x => x.frame.id === `${scene.frame.id}/${ball.id}`)!.ground, k = solid.unitPc / PC_PER_KM, eye = convert(cameraPlace(camera, frames), solid).offset.map(x => x * k) as V3, far = Math.hypot(...eye), axes = viewAxes(camera, frames, solid);
      const star = f.order[f.sourceRow[0]!]!, to = convertVector(star.position.map((x, i) => x - ball.position[i]!) as V3, scene.frame, solid), l = Math.hypot(...to), minus = (v: V3) => v.map(x => -x) as V3;
      // Clouds count for nothing where the planet is a few pixels wide.
      if (ball.radiusM / 1e3 / far * cameraFocalPx(camera) > 6) {
        looked = true;
        const current = this.clouds.update(p, s.globe, ball.radiusM, { at: eye.map(x => x / far) as V3, altKm: far - ball.radiusM / 1e3, right: axes[0]!, up: minus(axes[1]!), fwd: minus(axes[2]!), focalPx: cameraFocalPx(camera), width: camera.width, height: camera.height, sun: to.map(x => x / l) as V3, turn: p.still ? 0 : -3600 * dayOf(scene, ball, [star]).spin, hours: seconds(scene.time) / 3600, seconds: from.seconds }, air, airKey, ground);
        this.showing = current && this.clouds.ready;
        if (this.showing) this.device.queue.writeBuffer(s.suns, 0, this.clouds.suns(axes));
      }
    }
    const oldNow = this.weather(f, bands, scene, camera, frames); if (oldNow !== this.oldOn) { this.oldOn = oldNow; this.bgs = []; }
    if (was !== this.showing || this.drawn !== this.clouds.passes) { this.bgs = []; this.drawn = this.clouds.passes; }
    const river = ball && s.globe ? this.stream.update(ball, scene, camera, frames, this.toSun(f, ball, scene, frames)) : null;
    s.write(scene, camera, frames, f, bands, this.oldOn ? 2 : this.showing ? 1 : 0, river ?? (ball && !streamIn(ball) && p && s.globe && wet(p) && p.waves !== 'off' ? this.waves.update(p, s.globe, ball, scene, camera, frames) : null), this.was);
    if (s.giant.changed) { s.giant.changed = false; this.bgs = []; this.sea = undefined; }
    if (!!p?.giant !== this.gas) { this.gas = !!p?.giant; this.bgs = []; this.sea = undefined; }
    if (this.waves.changed || this.stream.changed) { this.waves.changed = this.stream.changed = false; this.sea = undefined; }
    // Its map, its waves, or clouds that are looked at: a planet of a few pixels has none, and those of the planet before do not count for it.
    this.holding = !!ball && (s.missing || !!p?.giant && s.giant.holding || looked && !this.showing && this.clouds.settling || this.lookingAtWeather && !this.oldOn && !!this.old?.layer.waiting);
    this.waits = this.waves.building || this.stream.building || this.lookingAtWeather && !!this.old?.layer.waiting || !!ball && (s.waiting || looked && this.clouds.settling);
    Object.assign(globalThis, { __livingReady: !this.waits, __livingSeen: this.clouds.seen && !this.waves.building });
    return this.sized(camera.width, camera.height);
  }
  /** The planes of the old weather for this view, where they are there. */
  private weather(f: BodyFrame, bands: Bands, scene: BodyScene, camera: CameraState, frames: FlightFrames): GPUTexture | null {
    const ball = this.store.ball, name = ball?.planet.weather, of = ball && name ? JSON.stringify([ball.id, name, ball.planet.seed, ball.radiusM, scene.hours]) : '';
    if (of !== (this.old?.of ?? '')) { this.old?.layer.destroy(); this.old = ball && name ? { of, layer: new WeatherLayer(this.device, { key: name, made: name, seed: ball.planet.seed, like: [0, 0, 0, 0, 0], hours: scene.hours ?? 48, radiusKm: ball.radiusM / 1e3, topKm: TOP_KM }, FILES[name], this.again) } : null; }
    this.was = undefined;
    // Only while its clouds are drawn: the present ones go by the globe's map.
    this.store.own = this.old && seenBy(bands) ? this.old.layer.surface : null;
    if (!this.old || !ball || !seenBy(bands)) return null;
    const solid = frames.solid!.find(x => x.frame.id === `${scene.frame.id}/${ball.id}`)!.ground, k = solid.unitPc / PC_PER_KM, eye = convert(cameraPlace(camera, frames), solid).offset.map(x => x * k) as V3, far = Math.hypot(...eye), axes = viewAxes(camera, frames, solid);
    const star = f.order[f.sourceRow[0]!]!, to = convertVector(star.position.map((x, i) => x - ball.position[i]!) as V3, scene.frame, solid), l = Math.hypot(...to), R = ball.radiusM / 1e3;
    if (R / far * cameraFocalPx(camera) < 6) return null;
    const now: Eye = { at: onOld(eye.map(x => x / far) as V3), altKm: far - R, axes: [onOld(axes[0]! as V3), onOld(axes[1]! as V3), onOld(axes[2]! as V3)], focalPx: cameraFocalPx(camera), width: camera.width, height: camera.height, star: onOld(to.map(x => x / l) as V3), shares: sharesOf(bands, star.temperatureK) };
    this.lookingAtWeather = true;
    this.old.layer.update(now); this.waves.dome = this.old.layer.dome; this.waves.shares = waterShares(bands, star.temperatureK); const p = this.old.layer.picture; if (!p) return null;
    this.was = { ...carried(p.eye, now, R), size: [p.eye.focalPx, p.eye.width, p.eye.height], same: p.same, ...(this.waves.mirrors ? { over: this.old.layer.domeWays(now) } : {}) };
    return p.texture;
  }
  private drawn: unknown = null; private gas = false;
  /** The way to the first sun in the frame of the ball's ground. */
  private toSun(f: BodyFrame, ball: Sphere, scene: BodyScene, frames: FlightFrames): V3 {
    const star = f.order[f.sourceRow[0]!], solid = frames.solid!.find(x => x.frame.id === `${scene.frame.id}/${ball.id}`)!.ground; if (!star) return [0, 0, -1];
    const to = convertVector(star.position.map((x, i) => x - ball.position[i]!) as V3, scene.frame, solid), l = Math.hypot(...to); return to.map(x => x / l) as V3;
  }
  /** Bound with the trace as its third and fourth group. */
  groups(pipe: GPUComputePipeline): GPUBindGroup[] {
    if (pipe !== this.pipe) { this.pipe = pipe; this.bgs = []; this.sea = undefined; }
    return [this.group(pipe), this.sea ??= this.device.createBindGroup({ label: 'living sea', layout: pipe.getBindGroupLayout(3), entries: this.waves.entries(this.gas ? this.store.giant.piece && { map: this.store.giant.piece } : this.stream.bound()) })];
  }
  /** What a metre of its water takes of light that goes down to a thing and up again, in the bands, as the trace has it for the bed; null: it has none. */
  get seaTakes(): V3 | null { const u = this.store.data, a = LivingRows.float('soak'), b = LivingRows.float('murk'); return u[a + 3]! > 1 ? [0, 1, 2].map(c => 2.3 * (u[a + c]! + u[b + c]!)) as unknown as V3 : null; }
  /** What each pixel of water mirrors and what stands in it needs (world.wgsl `mirrored`), for the passes that put things into it. One texel until `mirrors` is set. */
  mirror!: GPUTexture;
  /** Somebody will read `mirror`: from the next picture on it has the picture's size. */
  mirrors = false;
  private sized(width: number, height: number): boolean {
    const [w, h] = this.mirrors ? [width, height] : [1, 1];
    if (this.mirror?.width === w && this.mirror.height === h) return false;
    retire(this.device, this.mirror);
    this.mirror = this.device.createTexture({ label: 'water mirror', format: 'rgba32uint', size: [w, h], usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING });
    return true;
  }
  entries(): GPUBindGroupEntry[] { return [{ binding: 25, resource: this.mirror.createView() }]; }
  private group(pipe: GPUComputePipeline): GPUBindGroup {
    const s = this.store, k = this.showing ? this.clouds.number & 1 : 0, planes = this.showing ? this.clouds.passes!.history(this.clouds.number) : s.blank, sun = this.showing ? this.clouds.passes!.sunDepth : s.blank.sun;
    // A ball of gas has its own weather and light in the places of a living ground's.
    const map = this.gas && s.giant.map || s.weather, cloud = this.gas && s.giant.light || this.oldOn || planes.cloud;
    return this.bgs[k] ??= this.device.createBindGroup({ label: 'living', layout: pipe.getBindGroupLayout(2), entries: [
      { binding: 0, resource: { buffer: s.uniform } }, { binding: 1, resource: s.wrap }, { binding: 2, resource: map.createView({ dimension: '2d-array' }) },
      { binding: 4, resource: cloud.createView({ dimension: '2d-array' }) }, { binding: 5, resource: planes.place.createView() }, { binding: 6, resource: sun.createView() }, { binding: 7, resource: { buffer: s.suns } },
    ] });
  }
  encode(enc: GPUCommandEncoder, between?: () => void): void { if (this.waves.encode(enc, between)) between?.(); if (this.stream.encode(enc)) between?.(); if (this.old && this.ends) this.old.layer.encode(enc, this.ends, between); if (this.showing) { this.clouds.encode(enc); between?.(); } }
  destroy(): void { this.old?.layer.destroy(); this.mirror?.destroy(); this.waves.destroy(); this.stream.destroy(); this.clouds.destroy(); this.store.destroy(); }
}
