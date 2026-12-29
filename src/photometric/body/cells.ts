/**
 * Astrophage from close by, in the body trace: a room of cells over the star (star-life/cell). Its triangles are made in a worker; the light among them is walked here path by path (star-life/cell/cells.wgsl), a pass a picture and more
 * while the eye stands still, as the inside of a bacterium is (small.ts). The picture stands first on the ray and lies in the one texture the trace has left (binding 21): in such a room neither corona nor growth nor hole is drawn.
 */
import { Table } from '../../engine/table';
import type { Jobs } from '../../engine/jobs';
import { cameraPlace, type CameraState, type FlightFrames } from '../../core/camera';
import { convert } from '../../core/frames';
import { STAR_LIFE } from '../../star-life/life';
import { planck } from '../../star-life/old/cell';
import { ROOMS } from '../../star-life/cell/rooms';
import type { Laid } from '../../star-life/cell/tree';
import { onSheet, smallFrameId } from '../../small/thing';
import lightWgsl from '../../star-life/cell/cells.wgsl?raw';
import swarmWgsl from '../../star-life/cell/swarm.wgsl?raw';
import noiseWgsl from '../../shaders/photometric/body/star-noise.wgsl?raw';
import seenWgsl from '../../shaders/photometric/body/cells.wgsl?raw';
import { computePipeline } from '../gpu/pipelines';
import { retire } from '../gpu/retired';
import { viewAxes, type Bands, type BodyFrame } from './frame';
import type { V3 } from './light';
import type { PartLayer, TracePart } from './parts';
import type { BodyScene } from './scene';
import { pageBands } from './small';

export const CellsRows = new Table('CELLS', { eye: ['x', 'y', 'z', 'focal'], right: ['x', 'y', 'z', 'lens'], down: ['x', 'y', 'z', 'focus'], ahead: ['x', 'y', 'z', 'star'], size: ['width:u32', 'height:u32', 'pass:u32', 'block:u32'], what: ['first:u32', 'copies:u32', 'stuffs:u32', 'glows:u32'], low: ['x', 'y', 'z', 'deep:u32'], high: ['x', 'y', 'z', 'grain'],
  sky: ['x', 'y', 'z', 'mode:u32'], earth: ['x', 'y', 'z', 'heat'], halo: ['x', 'y', 'z', 'light'], haze: ['x', 'y', 'z', 'thick'], line: ['line', 'lean', 'seed:u32', 'pad:u32'] } as const);
/** The frame both kinds of room share: the view's numbers and how a pass is kept and shown (cells.wgsl up to and after its own part). */
const [HEAD, , SHOW] = lightWgsl.split(/^\/\/ #cells.*\n/m) as [string, string, string];
export const cellsCode = `${noiseWgsl}\n${lightWgsl}`, swarmCode = `${noiseWgsl}\n${HEAD}\n${swarmWgsl}\n${SHOW}`;
export const cellsPart: TracePart = { id: 'cells', module: seenWgsl, at: { begin: `let cells_one = cells_seen(id.xy);
if (cells_one.cover > 0.0) { light += through * cells_one.light; through *= 1.0 - cells_one.cover; dist = cells_one.far * len; }` } };

/** The picture is at most so wide, points; paths a point (the old pictures had 64 and more); rows a strip and strips a picture, each with a place to cut the submit after it. */
const WIDE = 1600, PATHS = 160, ROWS = 8, STRIPS = 16;
/** A room of swarms: marches a point, and places a side of its noise tile. */
const MARCHES = 8, TILE = 128;
/** Bytes handed to the card in one picture. */
const SENT = 6e6;
/** Middle of a star's disc over the mean of it, by the first pass's darkening toward the edge (tracer.cpp, env), as the eye weighs it. */
const MIDDLE = 1 / .786;
/** Warmth of a shell over the star, K (old/cell.ts), and the wavelength past which it is seen by its own heat, um. */
const WARM_K = 370, OWN_UM = 3;
/** Wavelength of the drive's line, um, and how much brighter a working face is in a filter half a micrometre wide than the shell's own heat there: .36 mW from a face 10 um wide (scenes_cell.py, LINE_OVER_HEAT). */
const LINE_UM = 26, LINE_OVER_HEAT = 2.5e6;
const xyz = (v: ArrayLike<number>) => ({ x: v[0]!, y: v[1]!, z: v[2]! });
/** From a sheet's axes, whose third points to the eye, to the room's, whose third points away from the star. */
export const inRoom = (v: readonly number[]): V3 => [v[0]!, -v[2]!, v[1]!];

export class CellsLayer implements PartLayer {
  readonly part = cellsPart; readonly brief = true as const;
  private readonly view: GPUBuffer[]; private pipes: { swarm: boolean; light: GPUComputePipeline; show: GPUComputePipeline } | null = null; private making: boolean | null = null; private hopeless = false;
  private room: { id: string; laid: Laid | null; buffers: GPUBuffer[]; tile?: GPUTexture; sent: [number, number] } | null = null; private wantedRoom = ''; private sum: GPUBuffer | null = null; private seen: GPUTexture; private binds: { light: GPUBindGroup[]; show: GPUBindGroup } | null = null;
  private now = ''; private passes = 0; private row = 0; private any = false; private size: [number, number] = [1, 1]; private bound = false;
  constructor(private readonly device: GPUDevice, private readonly ready: () => void, private readonly jobs: () => Jobs) {
    this.view = Array.from({ length: STRIPS }, () => device.createBuffer({ label: 'cells, view', size: 16 * CellsRows.rows, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST })); this.seen = this.picture([1, 1]);
    this.even = device.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat', addressModeW: 'repeat' });
  }
  private make(swarm: boolean): void {
    if (this.making === swarm) return; this.making = swarm; this.pipes = null; this.binds = null;
    const d = this.device, name = swarm ? 'swarms' : 'cells', module = d.createShaderModule({ label: name, code: swarm ? swarmCode : cellsCode }), of = (entryPoint: string) => computePipeline(d, `${name}, ${entryPoint}`, { label: `${name}, ${entryPoint}`, layout: 'auto', compute: { module, entryPoint } });
    Promise.all([of('cells_light'), of('cells_show')]).then(([light, show]) => { if (this.making === swarm) { this.pipes = { swarm, light, show }; this.ready(); } }, (e: unknown) => { this.hopeless = true; console.error('The cells cannot be drawn.', e); });
  }
  private readonly even: GPUSampler;
  private picture(size: [number, number]): GPUTexture { return this.device.createTexture({ label: 'cells, picture', format: 'rg32uint', size: size[0] < 8 ? [1, 1] : [size[0], size[1] + 1], usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_DST }); }
  static wanted(scene: BodyScene): boolean { return !!scene.small?.some(t => t.room); }
  wanted(scene: BodyScene): boolean { return CellsLayer.wanted(scene); }
  entries(): GPUBindGroupEntry[] { return [{ binding: 21, resource: this.seen.createView() }]; }
  get waits(): boolean { return !this.hopeless && this.passes < (this.making ? MARCHES : PATHS); }

  write(f: BodyFrame, bands: Bands, scene: BodyScene, from: { camera: CameraState; frames: FlightFrames }): boolean {
    const thing = scene.small!.find(t => t.room)!, id = thing.room!, R = ROOMS[id], A = R.around, ground = `${scene.frame.id}/${thing.on}/ground`, frame = from.frames.known.find(k => k.id === smallFrameId(ground, thing.id)); this.take(id); this.make(id === 'swarm');
    const k = Math.min(1, WIDE / f.width), size: [number, number] = [Math.max(8, Math.round(f.width * k)), Math.max(8, Math.round(f.height * k))], fresh = size[0] !== this.size[0] || size[1] !== this.size[1];
    if (fresh) {
      retire(this.device, this.sum, this.seen); this.size = size; this.seen = this.picture(size); this.binds = null; this.now = '';
      this.sum = this.device.createBuffer({ label: 'cells, light', size: 16 * size[0] * size[1], usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    }
    // The room's unit of light: the middle of the star under it, or a white card in that star's light where the room is.
    const over = R.around.star > 0, row = f.order.findIndex(b => b.id === (over ? thing.on : scene.life!.star)), source = f.sourceRow.indexOf(row), star = f.order[row], at = f.order.findIndex(b => b.id === thing.on);
    if (!frame || !star || source < 0) { this.any = false; return fresh; }
    const eye = inRoom(onSheet(convert(cameraPlace(from.camera, from.frames), frame).offset)).map((x, i) => x / R.unit + R.middle[i]!) as V3, axes = viewAxes(from.camera, from.frames, frame).map(v => inRoom(onSheet(v))) as unknown as [V3, V3, V3], ahead = axes[2].map(x => -x) as V3, focal = f.focal * size[0] / f.width;
    const um = bands.channels.flatMap(c => c.map(([x]) => x / (1 + bands.z))), mean = um.reduce((a, x) => a + x, 0) / Math.max(um.length, 1), mode = Math.abs(mean - LINE_UM) < .5 ? 2 : Number(mean > OWN_UM), heat = mode ? planck(mean * 1e-6, WARM_K) / planck(mean * 1e-6, star.temperatureK) : 0;
    const now = JSON.stringify([id, eye.map(x => x.toPrecision(7)), axes.map(a => a.map(x => x.toFixed(6))), size, focal, mode, heat]);
    if (now !== this.now) { this.now = now; this.passes = this.row = 0; }
    const here = this.room?.id === id, L = here ? this.room!.laid : null, block = this.passes ? 1 : 4;
    if (here) this.view.forEach((b, i) => this.device.queue.writeBuffer(b, 0, CellsRows.write({ eye: { ...xyz(eye), focal }, right: { ...xyz(axes[0]), lens: R.lens }, down: { ...xyz(axes[1]), focus: R.focus }, ahead: { ...xyz(ahead), star: A.star }, size: { width: size[0], height: size[1], pass: this.passes, block }, what: { first: this.row + i * ROWS * block, copies: L?.copies ?? 0, stuffs: L?.stuffs ?? 0, glows: L?.glows ?? 0 },
      low: { ...xyz(L?.low ?? [0, 0, 0]), deep: L?.deep ?? 0 }, high: { ...xyz(L?.high ?? [0, 0, 0]), grain: A.grain }, sky: { ...xyz(A.sky), mode }, earth: { ...xyz(A.earth), heat }, halo: { ...xyz(A.sun), light: A.halo }, haze: { ...xyz(A.haze), thick: A.thick }, line: { line: heat * LINE_OVER_HEAT, lean: A.lean, seed: 3, pad: 0 } })));
    // What red, green and blue of it give each band.
    const AU_KM = 149597870.7, M = pageBands(bands), far = over ? star.radiusM / 1e3 : Math.hypot(...[0, 1, 2].map(i => f.eyeKm[at]![i]! - f.eyeKm[row]![i]!)), of = [0, 1, 2].map(b => (over ? MIDDLE : R.light) * f.sources[8 * source + b]! * (AU_KM / far) ** 2 / Math.PI), light = [0, 1, 2].map(p => of.map((x, b) => x * M[b]![p]!)), there = Number(this.any);
    this.device.queue.writeTexture({ texture: this.seen, origin: [0, size[1]] }, Float32Array.of(...light[0]!, there, ...light[1]!, 0, ...light[2]!, 0, size[0], size[1], R.focus * R.unit / 1e3, 0), { bytesPerRow: 64 }, [8, 1]);
    const other = fresh || !this.bound; this.bound = true; return other;
  }
  private take(id: string): void {
    const jobs = this.jobs(); if (this.room?.id === id && this.wantedRoom === '') return;
    const key = jobs.ask(STAR_LIFE, 'cells', { room: id }, 95); this.wantedRoom = key; jobs.begin(STAR_LIFE);
    for (const d of jobs.take<Laid | { tile: Uint16Array<ArrayBuffer> }>(STAR_LIFE, 2e8)) if (d.key === key) {
      if (this.room) retire(this.device, ...this.room.buffers, this.room.tile); this.binds = null; this.now = ''; this.wantedRoom = ''; this.any = false;
      if ('tile' in d.made) {
        const tile = this.device.createTexture({ label: 'swarms, noise', format: 'rg16float', dimension: '3d', size: [TILE, TILE, TILE], usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
        this.device.queue.writeTexture({ texture: tile }, d.made.tile, { bytesPerRow: 4 * TILE, rowsPerImage: TILE }, [TILE, TILE, TILE]); this.room = { id, laid: null, buffers: [], tile, sent: [0, 0] }; continue;
      }
      const laid = d.made, make = (label: string, data: Float32Array | Uint32Array) => this.device.createBuffer({ label: `cells, ${label}`, size: Math.max(32, data.byteLength), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
      this.room = { id, laid, buffers: [make('boxes', laid.nodes), make('corners', laid.corners), make('triangles', laid.tris), make('copies', laid.rows)], sent: [0, 0] };
    }
    if (jobs.hopeless(key)) this.hopeless = true;
  }
  /** A part of the room to the card; true when all of it is there. */
  private send(): boolean {
    const r = this.room!; if (!r.laid) return true; const all = [r.laid.nodes, r.laid.corners, r.laid.tris, r.laid.rows]; let left = SENT;
    while (left > 0 && r.sent[0] < all.length) { const d = all[r.sent[0]]!, n = Math.min(left, d.byteLength - r.sent[1]); this.device.queue.writeBuffer(r.buffers[r.sent[0]]!, r.sent[1], d.buffer, d.byteOffset + r.sent[1], n); left -= n; r.sent[1] += n; if (r.sent[1] >= d.byteLength) r.sent = [r.sent[0] + 1, 0]; }
    return r.sent[0] >= all.length;
  }
  encode(enc: GPUCommandEncoder, between?: () => void): void {
    const r = this.room, P = this.pipes; if (!r || !P || P.swarm !== !!r.tile || !this.sum || !this.now || !this.waits) return;
    if (!this.send()) { this.ready(); return; }
    const d = this.device, entry = (binding: number, buffer: GPUBuffer) => ({ binding, resource: { buffer } });
    const own = r.tile ? [{ binding: 1, resource: r.tile.createView() }, { binding: 2, resource: this.even }] : r.buffers.map((b, i) => entry(i + 1, b));
    this.binds ??= { light: this.view.map(v => d.createBindGroup({ layout: P.light.getBindGroupLayout(0), entries: [entry(0, v), ...own, entry(5, this.sum!)] })), show: d.createBindGroup({ layout: P.show.getBindGroupLayout(0), entries: [entry(0, this.view[0]!), entry(5, this.sum!), { binding: 6, resource: this.seen.createView() }] }) };
    if (!this.passes && !this.row) enc.clearBuffer(this.sum);
    const block = this.passes ? 1 : 4;
    for (let i = 0; i < STRIPS && this.row < this.size[1]; i++, this.row += ROWS * block) {
      if (i) between?.();
      const p = enc.beginComputePass({ label: 'cells, light' }); p.setPipeline(P.light); p.setBindGroup(0, this.binds.light[i]!); p.dispatchWorkgroups(Math.ceil(this.size[0] / block / 8), ROWS / 8); p.end();
    }
    const p = enc.beginComputePass({ label: 'cells, shown' }); p.setPipeline(P.show); p.setBindGroup(0, this.binds.show); p.dispatchWorkgroups(Math.ceil(this.size[0] / 8), Math.ceil(this.size[1] / 8)); p.end();
    this.any = true; if (this.row >= this.size[1]) { this.row = 0; this.passes++; }
    this.ready();
  }
  destroy(): void { retire(this.device, ...this.view, this.sum, this.seen, ...this.room?.buffers ?? [], this.room?.tile); }
}
