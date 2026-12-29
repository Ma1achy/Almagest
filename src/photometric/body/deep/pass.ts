/** The inside of a gas giant: its own march (body/deep/march.wgsl), laid over the trace's planes (body/deep/seen.wgsl), for the trace has nothing left to bind it with. The far picture of the ball stands until the decks are laid. */
import { Table } from '../../../engine/table';
import { convert, convertVector, PC_PER_KM } from '../../../core/frames';
import { cameraPlace, type CameraState, type FlightFrames } from '../../../core/camera';
import { LEVELS, lightLayers } from '../../../deep/core';
import type { SiteHead } from '../../../deep/site';
import marchWgsl from '../../../shaders/photometric/body/deep/march.wgsl?raw';
import seenWgsl from '../../../shaders/photometric/body/deep/seen.wgsl?raw';
import packedWgsl from '../../../shaders/photometric/packed-light.wgsl?raw';
import { BallRows, viewAxes, type Bands, type BodyFrame } from '../frame';
import { flatOf } from '../giants/look';
import type { V3 } from '../light';
import { retire } from '../../gpu/retired';
import { radiance } from '../planck';
import type { BodyScene, Sphere } from '../scene';
import { DeepStore, gasRows, PLACES } from './store';

export const DeckRows = new Table('DECK', { cells: ['n', 'cell', 'nz', 'dz'], light: ['n', 'cell', 'nz', 'first'], at: ['fine:u32', 'wide:u32', 'table:u32', 'step:u32'], page: ['n', 'sn', 'snz', 'scell'], sun: ['first:u32', 'table:u32'] } as const);
export const DeepRows = new Table('DEEP', { right: ['x', 'y', 'z', 'tan'], up: ['x', 'y', 'z', 'tall'], ahead: ['x', 'y', 'z', 'pixel'], eye: ['x', 'y', 'z', 'fine'], sun: ['x', 'y', 'z', 'number'], size: ['w:u32', 'h:u32', 'row:u32', 'rows:u32'], unit: ['u', 'rp', 'z0', 'dz'], clouds: ['top', 'bottom', 'gas', 'haze'], rule: ['save', 'done', 'flash'],
  star: 2, wide: ['radius'], scatter: 8, absorb: 8, forward: 1, whole: 1, beamOf: 8, beamAnd: 2, softOf: 8, softAnd: 2, see: 6, decks: LEVELS.length * DeckRows.rows } as const);
export const overCode = () => `${packedWgsl}\n${seenWgsl}`;
export interface Planes { light: GPUTexture; through: GPUTexture; dist: GPUTexture }
/** Over this height, km over its unit, only the far picture is drawn; under the second only this. */
export const COMES = [400, 260] as const;
/** Rows of 8 pixels to a pass: a ray takes hundreds of steps, and a pass may not hold the card for long. */
const ROWS = 4;
const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
/** East, north and up at a place of a planet, on the axes of its map. */
export function placeAxes(lon: number, lat: number): [V3, V3, V3] { const a = lon * Math.PI / 180, b = lat * Math.PI / 180, u: V3 = [Math.cos(b) * Math.cos(a), Math.cos(b) * Math.sin(a), Math.sin(b)], e: V3 = [-Math.sin(a), Math.cos(a), 0]; return [e, [u[1] * e[2] - u[2] * e[1], u[2] * e[0] - u[0] * e[2], u[0] * e[1] - u[1] * e[0]], u]; }
/** From the ground of the place, km: a way from the planet's middle on the place's axes (radii at that latitude), as the march counts it. */
export function fromPlace(way: V3, highKm: number, radiusKm: number): V3 { const l = Math.hypot(...way), r = radiusKm + highKm, c = way[2] / l, side = (way[0] ** 2 + way[1] ** 2) / l / l; return [way[0] / l * r, way[1] / l * r, highKm - r * side / (1 + c)]; }

export class DeepLayer {
  readonly store: DeepStore;
  static wanted(this: void, scene: BodyScene) { return scene.spheres.some(s => s.planet?.inside); }
  private readonly seen: GPUBuffer; private readonly rows: GPUBuffer; private drawn: GPUTexture; private pipe: GPUComputePipeline | null = null; private making = false; private bgs: GPUBindGroup[] = [];
  private part_ = 0; private number = 0; private readonly now = new Float32Array(4 * DeepRows.rows); private stride = 256;
  constructor(private readonly device: GPUDevice, private readonly again: () => void) {
    this.store = new DeepStore(device, again); this.seen = device.createBuffer({ label: 'giant inside seen', size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.stride = Math.ceil(16 * DeepRows.rows / 256) * 256; this.rows = device.createBuffer({ label: 'giant inside', size: this.stride * 256, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); this.drawn = this.texture(1, 1);
  }
  private texture(w: number, h: number) { return this.device.createTexture({ label: 'giant inside drawn', format: 'rgba16float', size: [w, h, 2], usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING }); }
  get waits() { return this.near && (this.store.waits || !this.pipe); }
  private near = false;
  /** What the trace draws into in this picture instead of its own planes; null: those. After `write`. */
  under(like: Planes): Planes | null {
    if (!this.part_ || !this.pipe) { if (this.planes) { retire(this.device, this.planes.light, this.planes.through, this.planes.dist); this.planes = null; this.overOf = null; } return null; }
    if (this.planes?.light.width !== like.light.width || this.planes.light.height !== like.light.height) {
      if (this.planes) retire(this.device, this.planes.light, this.planes.through, this.planes.dist); this.overOf = null;
      const make = (t: GPUTexture) => this.device.createTexture({ label: `${t.label} behind`, format: t.format, size: [t.width, t.height], usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING }); this.planes = { light: make(like.light), through: make(like.through), dist: make(like.dist) };
    }
    return this.planes;
  }
  private planes: Planes | null = null; private over_: GPUComputePipeline | null = null; private overOf: { to: GPUTexture; group: GPUBindGroup } | null = null;
  /** After the trace: this over what lies behind it, into the planes. */
  over(enc: GPUCommandEncoder, to: Planes): void {
    if (!this.planes || !this.over_) return; const b = this.planes;
    if (this.overOf?.to !== to.light) this.overOf = { to: to.light, group: this.device.createBindGroup({ label: 'giant inside over', layout: this.over_.getBindGroupLayout(0), entries: [{ buffer: this.seen }, this.drawn.createView({ dimension: '2d-array' }), ...[b.light, b.through, b.dist, to.light, to.through, to.dist].map(t => t.createView())].map((resource, binding) => ({ binding, resource })) }) };
    const p = enc.beginComputePass({ label: 'giant inside over' }); p.setPipeline(this.over_); p.setBindGroup(0, this.overOf.group); p.dispatchWorkgroups(Math.ceil(to.light.width / 8), Math.ceil(to.light.height / 8)); p.end();
  }

  write(f: BodyFrame, bands: Bands, scene: BodyScene, from: { camera: CameraState; frames: FlightFrames; seconds?: number }, omega: number): void {
    const row = f.order.findIndex(s => s.planet?.inside), ball = f.order[row]; this.part_ = 0; this.near = false;
    if (ball) this.place(ball as Sphere & { planet: NonNullable<Sphere['planet']> }, f, bands, scene, from);
    if (!this.part_) return;
    this.device.queue.writeBuffer(this.seen, 0, new Float32Array([f.width, f.height, this.part_, omega * this.white, f.focal, 0, 0, 0]));
    // The ball itself is not drawn any more: too small for a pixel, and with no place in the picture.
    if (this.part_ >= 1) { const at = 4 * row * BallRows.rows; f.balls[at + BallRows.float('disc')] = 1e-9; f.balls[at + BallRows.float('disc') + 1] = 1; f.balls[at + BallRows.float('plane') + 2] = 0; }
  }
  private place(ball: Sphere & { planet: NonNullable<Sphere['planet']> }, f: BodyFrame, bands: Bands, scene: BodyScene, { camera, frames, seconds = 0 }: { camera: CameraState; frames: FlightFrames; seconds?: number }): void {
    const inside = ball.planet.inside!, solid = frames.solid?.find(x => x.frame.id === `${scene.frame.id}/${ball.id}`)?.ground; if (!solid) return;
    // The ground's axes are mirrored against the map's (giants/store.ts, near).
    const k = solid.unitPc / PC_PER_KM, map = (v: readonly number[]): V3 => [v[0]!, -v[1]!, v[2]!], [E, N, U] = placeAxes(inside.lon, inside.lat), on = (v: V3): V3 => [dot(v, E), dot(v, N), dot(v, U)];
    const at = map(convert(cameraPlace(camera, frames), solid).offset.map(x => x * k)), R = ball.radiusM / 1e3, flat = flatOf(ball.planet, ball.radiusM), sin = at[2] / Math.hypot(...at), ground = R / Math.sqrt(1 + (1 / (1 - flat) ** 2 - 1) * sin * sin), high = Math.hypot(...at) - ground, way = on(at);
    const unit = this.store.head?.u ?? 1, off = Math.hypot(way[0], way[1]) / Math.hypot(...at) * R; if (high > COMES[0] * 1.5 * unit || way[2] < 0 || off > 1500 * unit) return;
    this.near = true; const star = f.order[f.sourceRow[0]!]!, to = convertVector(star.position.map((x, i) => x - ball.position[i]!) as V3, scene.frame, solid), sunOn = on(map(to)), l = Math.hypot(...sunOn), sun = sunOn.map(x => x / l) as V3;
    this.store.open(inside.site, sun); const s = this.store, h = s.head; if (!s.ready || !h) return;
    if (!this.pipe) { if (!this.making) { this.making = true; this.device.createComputePipelineAsync({ label: 'giant inside', layout: 'auto', compute: { module: this.device.createShaderModule({ label: 'giant inside', code: marchWgsl }), entryPoint: 'deep_march' } }).then(async p => { this.over_ = await this.device.createComputePipelineAsync({ label: 'giant inside over', layout: 'auto', compute: { module: this.device.createShaderModule({ label: 'giant inside over', code: overCode() }), entryPoint: 'deep_over' } }); this.pipe = p; this.again(); }, (e: unknown) => { console.error('Cannot be drawn: the inside of a giant.', e); }); } return; }
    if (!s.gas) this.gas(h); s.step(Math.min(seconds, .1));
    const eye = fromPlace(way, high, h.radiusKm), axes = viewAxes(camera, frames, solid).map(v => on(map(v))), far = Math.hypot(...star.position.map((x, i) => x - ball.position[i]!)); s.eye = eye;
    this.part_ = Math.min(Math.max((COMES[0] * h.u - high) / (COMES[0] - COMES[1]) / h.u, 0), 1); this.fill(h, eye, axes, sun, f, bands, star.radiusM / far, star, far);
    const w = f.width, t = f.height; if (this.drawn.width !== w || this.drawn.height !== t) { this.drawn.destroy(); this.drawn = this.texture(w, t); this.bgs = []; this.overOf = null; } if (s.changed) { s.changed = false; this.bgs = []; }
  }
  private gas(h: SiteHead): void { const sun = LEVELS.map(L => lightLayers(h, L.sz)), { data, tables, suns } = gasRows({ head: h, numbers: this.store.numbers! as Float32Array<ArrayBuffer> }, LEVELS.map(L => lightLayers(h, L.lz)), sun); this.tables = tables; this.sunTables = suns; this.sunLayers = this.store.sunLayers = sun.map(z => z.length); this.store.below = sun.map(z => z.findIndex(x => x > h.zb - 1e-3)); this.store.gas = this.device.createBuffer({ label: 'giant gas', size: data.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }); this.device.queue.writeBuffer(this.store.gas, 0, data); this.bgs = []; }
  /** Light of a white card in the star's light, the strongest band: the march's picture is told over it, for half floats end at 65,000. */
  private white = 1;
  private seen_(h: SiteHead, E: ArrayLike<number>, bands: Bands, star: Sphere, far: number): Float32Array { const s = seeOf(h.lam, E, bands, star, far); this.white = Math.max(...[0, 1, 2].map(k => Array.from({ length: 8 }, (_, i) => s[8 * k + i]! * E[i]! / Math.PI).reduce((a, x) => a + x, 0)), 1e-30); return s.map(x => x / this.white); }
  private tables: number[] = []; private sunTables: number[] = []; private sunLayers: number[] = [];
  private fill(h: SiteHead, eye: V3, axes: readonly V3[], sun: V3, f: BodyFrame, bands: Bands, radius: number, star: Sphere, far: number): void {
    const n = this.store.numbers!, substances = 16 + 50 * h.rows + 6 * h.decks, tan = f.width / 2 / f.focal, u = h.u, minus = (v: V3): V3 => [-v[0], -v[1], -v[2]], v3 = (v: V3) => ({ x: v[0], y: v[1], z: v[2] }), sp = (at: number, m: number) => n.subarray(substances + 18 * m + at, substances + 18 * m + at + 8);
    const scatter = new Float32Array(32), absorb = new Float32Array(32), forward = new Float32Array(4), whole = new Float32Array(4); for (let m = 0; m < 4; m++) { scatter.set(sp(0, m), 8 * m); absorb.set(sp(8, m), 8 * m); forward[m] = n[substances + 18 * m + 16]!; whole[m] = n[substances + 18 * m + 17]!; }
    const law = (k: { law: number[] }) => ({ of: Float32Array.from({ length: 32 }, (_, i) => k.law[5 * (i >> 2) + i % 4]!), and: Float32Array.from({ length: 8 }, (_, i) => k.law[5 * i + 4]!) }), beam = law(this.store.light[0]!.made.beamLaw), soft = law(this.store.light[0]!.made.softLaw);
    const table: Parameters<typeof DeepRows.patch>[0] = {
      right: { ...v3(axes[0]!), tan }, up: { ...v3(minus(axes[1]!)), tall: f.height / f.width }, ahead: { ...v3(minus(axes[2]!)), pixel: 2 * tan / f.width }, eye: { ...v3(eye), fine: 1 }, sun: { ...v3(sun), number: this.number++ % 4096 }, size: { w: f.width, h: f.height, row: 0, rows: h.rows }, unit: { u, rp: h.radiusKm, z0: h.z0, dz: h.dz }, clouds: { top: h.zt, bottom: h.zb, gas: h.z0 + h.dz * (h.rows - 1), haze: h.hazeG }, rule: { save: .03, done: .006, flash: 0 },
      star: n.subarray(0, 8), wide: { radius }, scatter, absorb, forward, whole, beamOf: beam.of, beamAnd: beam.and, softOf: soft.of, softAnd: soft.and, see: this.seen_(h, n.subarray(0, 8), bands, star, far), decks: new Float32Array(4 * LEVELS.length * DeckRows.rows) };
    this.now.set(DeepRows.patch(table).data); LEVELS.forEach((L, l) => { const light = this.store.light[l]!; DeckRows.writeSome({ cells: { n: L.n, cell: L.cell * u, nz: L.nz, dz: (h.zt - h.zb) / (L.nz - 1) }, light: { n: L.ln, cell: L.n * L.cell * u / L.ln, nz: light.made.layers, first: light.first }, at: { fine: PLACES.of[l]!.fine, wide: PLACES.of[l]!.wide, table: this.tables[l]!, step: L.step }, page: { n: h.pages[l]!.n, sn: L.sn, snz: this.sunLayers[l]!, scell: L.n * L.cell * u / L.sn }, sun: { first: PLACES.of[l]!.sun, table: this.sunTables[l]! } }, this.now, DeepRows.at.decks + l * DeckRows.rows); });
  }
  encode(enc: GPUCommandEncoder, between?: () => void): void {
    if (!this.part_ || !this.pipe || !this.store.ready) return; const s = this.store, sampler = (mode: GPUAddressMode) => this.device.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: mode, addressModeV: mode, addressModeW: mode }), groups = Math.ceil(this.drawn.height / 8), passes = Math.ceil(groups / ROWS), all = new Uint8Array(this.stride * passes), size = 16 * DeepRows.rows;
    for (let k = 0; k < passes; k++) { new Uint32Array(this.now.buffer)[DeepRows.float('size') + 2] = 8 * ROWS * k; all.set(new Uint8Array(this.now.buffer, 0, size), this.stride * k); } this.device.queue.writeBuffer(this.rows, 0, all);
    if (this.bgs.length !== passes) { const around = sampler('repeat'), even = sampler('clamp-to-edge'), layer = (z: number) => this.drawn.createView({ dimension: '2d', baseArrayLayer: z, arrayLayerCount: 1 });
      const rest = [s.cells!.createView(), { buffer: s.blocks }, { buffer: s.asked }, s.pages!.createView({ dimension: '2d-array' }), ...s.lights.map(t => t.createView()), { buffer: s.gas! }, s.lumps!.createView(), around, even, layer(0), layer(1), ...s.near.map(t => t.createView())];
      this.bgs = Array.from({ length: passes }, (_, k) => this.device.createBindGroup({ label: 'giant inside', layout: this.pipe!.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: this.rows, offset: this.stride * k, size } }, ...rest.map((resource, i) => ({ binding: 1 + i, resource }))] })); }
    this.bgs.forEach((g, k) => { if (k) between?.(); const p = enc.beginComputePass({ label: 'giant inside' }); p.setPipeline(this.pipe!); p.setBindGroup(0, g); p.dispatchWorkgroups(Math.ceil(this.drawn.width / 8), Math.min(ROWS, groups - k * ROWS)); p.end(); });
    // By then the picture has been sent; before that the copy may not be asked for.
    const told = s.read(enc); if (told) setTimeout(told, 30);
  }
  destroy(): void { this.store.destroy(); this.seen.destroy(); this.rows.destroy(); this.drawn.destroy(); if (this.planes) for (const t of Object.values(this.planes)) (t as GPUTexture).destroy(); }
}
/** The eye's bands from light at the eight colours, W m-2 um-1 sr-1: a card in the star's light has what the trace gives it, for each colour counts by what the band takes of the star there over what the maker says it sends. */
export function seeOf(lam: readonly number[], E: ArrayLike<number>, bands: Bands, star: Sphere, farM: number): Float32Array {
  const o = new Float32Array(24), size = (star.radiusM / farM) ** 2;
  bands.channels.forEach((c, k) => { for (const [um, w] of c) { const x = um / (1 + bands.z); let i = 0; while (i < 6 && lam[i + 1]! < x) i++; const t = Math.min(Math.max((x - lam[i]!) / (lam[i + 1]! - lam[i]!), 0), 1), y = w * radiance(star.temperatureK, um, bands.z) * Math.PI * size / (E[i]! * (1 - t) + E[i + 1]! * t); o[8 * k + i]! += y * (1 - t); o[8 * k + i + 1]! += y * t; } }); return o;
}
