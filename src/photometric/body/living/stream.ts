/**
 * The moving water of a river, a lake or a fall that stands as a place on a world (src/ground/rivers): the maps its surface is read from (shaders living/stream.wgsl) and the pass that moves its waves.
 * They stand where the sea's waves stand on other worlds, for the trace has no texture to spare: near such a place the sea lies still.
 */
import mistWgsl from '../../../shaders/photometric/body/mist.wgsl?raw';
import streamWgsl from '../../../shaders/photometric/body/living/stream.wgsl?raw';
import readWgsl from '../../../shaders/photometric/body/living/stream-read.wgsl?raw';
import netWgsl from '../../../shaders/photometric/body/living/stream-net.wgsl?raw';
import tilesWgsl from '../../../shaders/photometric/body/living/stream-tiles.wgsl?raw';
import { cameraPlace, type CameraState, type FlightFrames } from '../../../core/camera';
import { PC_PER_KM, convert } from '../../../core/frames';
import { isRiver, levelAt, streamOf, wavesOf, type Maker, type RiverMaps, type Stream, type Waves } from '../../../ground/core';
import { broadAt } from '../../../ground/makers';
import { seconds } from '../../../universe/clock';
import { retire } from '../../gpu/retired';
import { viewAxes } from '../frame';
import type { V3 } from '../light';
import type { BodyScene, Sphere } from '../scene';
import { direction } from '../land/cube';
import { lieOf, type Lie } from '../land/placed';
import { WIND_ROWS } from './compose';
import type { WavePlane } from './waves';

/** Points a side of every map, their layers, and a side of the square in which the current outside the flow map is known, m. */
export const SIDE = 512, LAYERS = 15, WIDE_M = 4000;
const HOUR = 3600n << 32n, TURNS = 37;
/** Usual care of the old program: patches of small weight and bands too weak to see are let go, smoothly (stretch.rs, build). 0 is its reference, for twice the reads. */
const TRIM = 0.05;
/** Points a side of the grid from which the net of light on the bed is cast (draw.rs, Net). */
export const NET = 1300;
/** The skin's own text with the noise it shares with falling water. */
export const skinText = (): string => { const a = mistWgsl.indexOf('fn stream_mul'), b = mistWgsl.indexOf('// One drop of a fall'); if (a < 0 || b < a) throw Error('The noise of rivers is not where it was'); return mistWgsl.slice(a, b) + streamWgsl; };
export const netText = (): string => skinText() + readWgsl + netWgsl;
/** Every text of its passes, for checks. */
export const streamTexts = (): Record<string, string> => ({ 'river tiles': tilesWgsl, 'river net': netText() });
/** Where the net is cast and how fine, from the eye's place on the water, its height over it and the way it looks (stretch.rs, surface): its low corner and its step, m; null where the old program cast none. The grid moves in steps, that it is not cast again for every small move. */
export function netAt(eye: readonly number[], look: readonly number[], up: number, sunUp: number): { at: [number, number]; dx: number } | null {
  const hw = Math.max(up, 0.1); if (sunUp <= 0.05 || hw >= 30) return null;
  const r = Math.min(Math.max(3 * hw, 1.2), 14), t = look[2]! < -0.05 ? Math.min(hw / -look[2]!, 1.4 * r) : r, dx = 2 * r / NET, step = 65 * dx;
  return { at: [0, 1].map(k => Math.round((eye[k]! + look[k]! * t) / step) * step - NET / 2 * dx) as [number, number], dx };
}
/** Who makes the water of this ball, if such a place stands on it. */
export const streamIn = (s: Sphere): Maker | null => { const m = s.land?.place?.maker; return m && isRiver(m) ? m : null; };
/** All that a worker says of a river's surface: the maps, and the numbers the page would have to ask the maker for. */
export interface River { maps: RiverMaps; stream: Stream; waves: Waves; /** height of its water over that of the land in the place's middle, m */ level: number; /** The fall of the river itself there, x and y. */ tilt: [number, number] }
export const riverOf = (maker: Maker, maps: RiverMaps): River => { const stream = streamOf(maker), z = levelAt(maker, stream.at)[0]!; const [x, y] = stream.at, l = levelAt(maker, [x + 2, y, x - 2, y, x, y + 2, x, y - 2]), falls = maker.startsWith('river ') && l.every(z => z > -1e6); return { maps, stream, waves: wavesOf(maker), tilt: falls ? [(l[0]! - l[1]!) / 4, (l[2]! - l[3]!) / 4] : [0, 0], level: (z < -1e6 ? 0 : z) - broadAt(maker, [0, 0])[0]! }; };

/** The numbers of stream.wgsl's `tab`; the seconds (row 6, x) come with each picture. */
export function tableOf({ maps, stream: s, waves: w, tilt }: River, care: 0 | 1 = 1): Float32Array<ArrayBuffer> {
  const t = new Float32Array(WIND_ROWS * 4), f = maps.flow, drops = (maps.beaten.length - 48) / 8;
  t.set([f[0]! * f[1]!, f[0]!, f[2]!, f[3]!, s.rough, s.wind, s.foam, s.depth, s.speed, Math.cos(s.way), Math.sin(s.way), s.paws, ...w.sides, ...w.lives, s.gravity, w.seeds[0], w.seeds[1], care ? TRIM : 0, 0, drops, WIDE_M, care, s.at[0], s.at[1]]);
  for (let k = 0; k < 16; k++) t.set(maps.beaten.subarray(3 * k, 3 * k + 3), 4 * (8 + k));
  t[4 * 9 + 3] = tilt[0]; t[4 * 10 + 3] = tilt[1];
  t.set(maps.beaten.subarray(48), 4 * 24);
  return t;
}
/** Each wave of the four tiles as it stands at this moment: height by the cosine and sine of its phase (ripple.rs, Tiles::new). */
export function phasesOf({ list }: Waves, t: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(4 * TURNS * TURNS * 2);
  for (let o = 0; o < list.length; o += 6) { const f = list[o + 4]! - list[o + 5]! * t, at = 2 * ((list[o]! * TURNS + list[o + 2]! + 18) * TURNS + list[o + 1]! + 18); out[at] = list[o + 3]! * Math.cos(f); out[at + 1] = list[o + 3]! * Math.sin(f); }
  return out;
}
/** Numbers as halves, to the nearest. */
export function halves(v: Float32Array): Uint16Array<ArrayBuffer> {
  const out = new Uint16Array(v.length), bits = new Uint32Array(v.buffer, v.byteOffset, v.length);
  for (let i = 0; i < v.length; i++) {
    const x = bits[i]!, sign = x >>> 16 & 0x8000, e = (x >>> 23 & 255) - 112, m = x & 0x7fffff;
    out[i] = sign | (e >= 31 ? 0x7bff : e > 0 ? Math.min((e << 10 | m >>> 13) + (m >>> 12 & 1), 0x7bff) : e < -10 ? 0 : ((m | 0x800000) >>> 13 - e) + 1 >>> 1);
  }
  return out;
}
/** `each` numbers a point made four. */
export function fours(v: Float32Array, each: number, first = 0, stride = each): Float32Array<ArrayBuffer> { const n = Math.floor((v.length - first + stride - each) / stride), f = new Float32Array(4 * n); for (let i = 0; i < n; i++) for (let c = 0; c < each; c++) f[4 * i + c] = v[first + i * stride + c]!; return f; }
/** The fourth number of each point. */
export function beside(v: Float32Array<ArrayBuffer>, w: Float32Array): Float32Array<ArrayBuffer> { for (let i = 0; i < w.length; i++) v[4 * i + 3] = Math.max(-100, Math.min(100, w[i]!)); return v; }
/** One of the three numbers of a map with twice the points, four of them in each texel. */
export function inFours(v: Float32Array, c: number): Float32Array<ArrayBuffer> { const w = new Float32Array(4 * SIDE * SIDE); for (let y = 0; y < 2 * SIDE; y++) for (let x = 0; x < 2 * SIDE; x++) w[4 * ((y >> 1) * SIDE + (x >> 1)) + 2 * (y & 1) + (x & 1)] = v[3 * (y * 2 * SIDE + x) + c]!; return w; }
/** The next coarser level of a map of three numbers a point. */
function coarser(v: Float32Array, side: number): Float32Array<ArrayBuffer> {
  const h = side >> 1, w = new Float32Array(3 * h * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < h; x++) for (let c = 0; c < 3; c++) { const o = 3 * (2 * y * side + 2 * x) + c; w[3 * (y * h + x) + c] = 0.25 * (v[o]! + v[o + 3]! + v[o + 3 * side]! + v[o + 3 * side + 3]!); }
  return w;
}

type NetStep = 'net_clear' | 'net_high' | 'net_cast' | 'net_keep';
export class LivingStream {
  /** Other textures than before: bind again. */
  changed = false;
  private maker: Maker | null = null; private river: River | null = null; private lie: Lie | null = null; private failed = false; private gone = false; private on = false; private time = NaN; private last = NaN;
  private sampler?: GPUSampler; private texture?: GPUTexture; private tab?: GPUBuffer; private waves?: GPUBuffer; private pipes?: { x: GPUComputePipeline; y: GPUComputePipeline }; private groups?: { x: GPUBindGroup; y: GPUBindGroup }[];
  constructor(private readonly device: GPUDevice, private readonly ask: (maker: Maker) => Promise<River>, private readonly again: () => void) {}
  get building(): boolean { return !!this.maker && !this.river && !this.failed; }
  private net: { at: [number, number]; dx: number; sun: V3 } | null = null; private cast = ''; private netPipes?: Record<NetStep, GPUComputePipeline>; private netGroups?: Record<NetStep, GPUBindGroup>; private netAsk?: GPUBuffer; private fell?: GPUBuffer; private high?: GPUBuffer;
  /** `toSun`: the way to the first sun, in the frame of the ball's ground. The axes of the maker's place on the view's, and the eye's place on them, m. Null where no such water lies near, or its maps are not there yet. */
  update(ball: Sphere, scene: BodyScene, camera: CameraState, frames: FlightFrames, toSun: V3): WavePlane | null {
    this.on = false;
    const maker = streamIn(ball);
    if (maker !== this.maker) {
      if (this.river) this.changed = true;
      this.maker = maker; this.river = null; this.lie = null; this.failed = false;
      if (maker) this.ask(maker).then(r => { if (this.gone || this.maker !== maker) return; this.river = r; this.fill(r); this.changed = true; this.again(); }, (e: unknown) => { this.failed = true; console.error('The river has no maps; its water lies still.', e); this.again(); });
    }
    if (!this.river) return null;
    const own = frames.solid!.find(x => x.frame.id === `${scene.frame.id}/${ball.id}`)!, solid = own.ground, k = solid.unitPc / PC_PER_KM * 1e3, eye = convert(cameraPlace(camera, frames), solid).offset.map(x => x * k), lie = this.lie ??= lieOf(ball.land!.place!, direction), axes = viewAxes(camera, frames, solid);
    const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!, view = (v: V3) => axes.map(a => dot(a, v)) as V3;
    this.time = seconds((scene.time % HOUR + HOUR) % HOUR); this.on = true;
    const onPlace = (v: readonly number[]): V3 => [dot(v, lie.x), dot(v, lie.y), dot(v, lie.mid)], sun = onPlace(toSun), look = onPlace(axes[2]!.map(x => -x)), here = onPlace(eye);
    const net = netAt(here, look, here[2] - ball.radiusM - (own.height?.([...lie.mid]) ?? 0) - this.river.level, sun[2]); this.net = net && { ...net, sun };
    return { east: view(lie.x), north: view(lie.y), at: [dot(eye, lie.x), dot(eye, lie.y)], wind: [0, 0, 0, 0] };
  }
  private fill(r: River): void {
    const d = this.device, S = GPUBufferUsage.STORAGE, C = GPUBufferUsage.COPY_DST, U = GPUBufferUsage.UNIFORM, T = GPUTextureUsage, levels = Math.log2(SIDE) - 1, { flow, wide, lace } = r.maps;
    retire(d, this.texture);
    const texture = this.texture = d.createTexture({ label: 'river', format: 'rgba16float', size: [SIDE, SIDE, LAYERS], mipLevelCount: levels, usage: T.TEXTURE_BINDING | T.COPY_DST | T.STORAGE_BINDING });
    const put = (layer: number, v: Float32Array, level = 0) => { const n = SIDE >> level; d.queue.writeTexture({ texture, origin: [0, 0, layer], mipLevel: level }, halves(v), { bytesPerRow: 8 * n, rowsPerImage: n }, [n, n, 1]); };
    put(0, fours(flow, 4, 4, 7)); put(1, beside(fours(flow, 3, 8, 7), r.maps.open)); put(2, fours(wide, 2));
    for (let c = 0; c < 3; c++) put(12 + c, inFours(lace, c));
    for (let level = 0, v = coarser(lace, 2 * SIDE); level < levels; level++) { put(7, fours(v, 3), level); if (level + 1 < levels) v = coarser(v, SIDE >> level); }
    this.tab ??= d.createBuffer({ label: 'river numbers', size: WIND_ROWS * 16, usage: U | C }); d.queue.writeBuffer(this.tab, 0, tableOf(r)); this.last = NaN;
    if (!this.pipes) { const module = d.createShaderModule({ label: 'river tiles', code: tilesWgsl }), pipe = (entryPoint: string) => d.createComputePipeline({ label: `river ${entryPoint}`, layout: 'auto', compute: { module, entryPoint } }); this.pipes = { x: pipe('along_x'), y: pipe('along_y') }; }
    const { x, y } = this.pipes, waves = this.waves ??= d.createBuffer({ label: 'river waves', size: 4 * TURNS * TURNS * 8, usage: S | C });
    const rows = d.createBuffer({ label: 'river rows', size: TURNS * SIDE * 16, usage: S }), sides = d.createBuffer({ label: 'river sides', size: 16, usage: U | C }), tiles = texture.createView({ dimension: '2d-array', baseMipLevel: 0, mipLevelCount: 1 }), at = (binding: number, resource: GPUBindingResource) => ({ binding, resource });
    d.queue.writeBuffer(sides, 0, new Float32Array(r.waves.sides));
    if (!this.netPipes) { const module = d.createShaderModule({ label: 'river net', code: netText() }), pipe = (entryPoint: string) => d.createComputePipeline({ label: `river ${entryPoint}`, layout: 'auto', compute: { module, entryPoint } }); this.netPipes = { net_clear: pipe('net_clear'), net_high: pipe('net_high'), net_cast: pipe('net_cast'), net_keep: pipe('net_keep') }; }
    this.netAsk ??= d.createBuffer({ label: 'river net', size: 32, usage: U | C }); this.fell ??= d.createBuffer({ label: 'river net count', size: NET * NET * 4, usage: S }); this.high ??= d.createBuffer({ label: 'river net heights', size: NET * NET * 4, usage: S }); this.sampler ??= d.createSampler({ minFilter: 'linear', magFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat' }); this.cast = '';
    const layers = (baseArrayLayer: number, arrayLayerCount: number, mipLevelCount: number) => texture.createView({ dimension: '2d-array', baseArrayLayer, arrayLayerCount, mipLevelCount }), n = this.netPipes, count = at(4, { buffer: this.fell }), net = (p: GPUComputePipeline, entries: GPUBindGroupEntry[]) => d.createBindGroup({ layout: p.getBindGroupLayout(0), entries });
    this.netGroups = { net_clear: net(n.net_clear, [count]), net_high: net(n.net_high, [at(0, { buffer: this.netAsk }), at(1, layers(0, LAYERS, levels)), at(2, this.sampler), at(3, { buffer: this.tab }), at(6, { buffer: this.high })]), net_cast: net(n.net_cast, [at(0, { buffer: this.netAsk }), at(1, layers(0, LAYERS, levels)), at(2, this.sampler), at(3, { buffer: this.tab }), count, at(6, { buffer: this.high })]), net_keep: net(n.net_keep, [count, at(5, layers(8, 4, 1))]) };
    this.groups = [0, 1, 2, 3].map(band => {
      const ask = d.createBuffer({ label: 'river band', size: 16, usage: U | C }); d.queue.writeBuffer(ask, 0, new Uint32Array([band, 0, 0, 0]));
      return { x: d.createBindGroup({ layout: x.getBindGroupLayout(0), entries: [at(0, { buffer: ask }), at(1, { buffer: waves }), at(2, { buffer: rows }), at(4, { buffer: sides })] }), y: d.createBindGroup({ layout: y.getBindGroupLayout(0), entries: [at(0, { buffer: ask }), at(2, { buffer: rows }), at(3, tiles), at(4, { buffer: sides })] }) };
    });
  }
  /** Whether there was anything to do. */
  encode(enc: GPUCommandEncoder): boolean {
    if (!this.on || !this.river || !this.groups || !this.netGroups) return false;
    const q = this.device.queue, moved = this.time !== this.last, net = this.net, cast = net ? [this.time, ...net.at, net.dx, ...net.sun.map(x => x.toFixed(4))].join() : 'none';
    if (cast !== this.cast) { q.writeBuffer(this.tab!, 4 * (4 * 7 + 2), new Float32Array(net ? net.at : [0, 0])); q.writeBuffer(this.tab!, 4 * (4 * 8 + 3), new Float32Array([net ? net.dx : 0])); if (net) q.writeBuffer(this.netAsk!, 0, new Float32Array([...net.at, net.dx, this.river.stream.index, ...net.sun, 0])); }
    if (moved) this.move(enc);
    if (net && cast !== this.cast) { const pass = enc.beginComputePass({ label: 'river net' }), run = (k: NetStep, x: number, y: number) => { pass.setPipeline(this.netPipes![k]); pass.setBindGroup(0, this.netGroups![k]); pass.dispatchWorkgroups(x, y); }; run('net_clear', Math.ceil(NET * NET / 64), 1); run('net_high', Math.ceil(NET / 8), Math.ceil(NET / 8)); run('net_cast', Math.ceil(NET / 8), Math.ceil(NET / 8)); run('net_keep', Math.ceil(NET / 16), Math.ceil(NET / 16)); pass.end(); }
    const did = moved || !!net && cast !== this.cast; this.cast = cast; return did;
  }
  private move(enc: GPUCommandEncoder): void {
    this.last = this.time; const q = this.device.queue; q.writeBuffer(this.waves!, 0, phasesOf(this.river!.waves, this.time)); q.writeBuffer(this.tab!, 4 * 4 * 6, new Float32Array([this.time]));
    const pass = enc.beginComputePass({ label: 'river tiles' }), { x, y } = this.pipes!;
    for (const g of this.groups!) { pass.setPipeline(x); pass.setBindGroup(0, g.x); pass.dispatchWorkgroups(SIDE / 64, TURNS); pass.setPipeline(y); pass.setBindGroup(0, g.y); pass.dispatchWorkgroups(SIDE / 8, SIDE / 8); }
    pass.end();
  }
  /** What stands in the sea's place in the trace's fourth group; null while there is nothing. */
  bound(): { map: GPUTexture; tab: GPUBuffer } | null { return this.river && this.texture && this.tab ? { map: this.texture, tab: this.tab } : null; }
  destroy(): void { this.gone = true; this.texture?.destroy(); this.tab?.destroy(); this.waves?.destroy(); this.netAsk?.destroy(); this.fell?.destroy(); this.high?.destroy(); }
}
