import type { FlowSpec } from '../../makers/galaxy/flow-spec';
import { InputSnapshot } from '../../core/input-snapshot';
import { UniformWrites } from '../gpu/uniform-writes';
/**
 * Stored flows (VtPrimKind.FLOW): a solved volume from a small library, placed in a
 * scene as a box with its own frame. This file loads the pieces, keeps their texture,
 * and once a frame works out each box's ray frame in double precision and the packets
 * that carry its light. The march reads it in engine/volume/shaders/flow.wgsl.
 *
 * Light. A flow owns three packets of the catalogue, one per line group, whose band
 * flux comes from the engine's own band tables (spectra.ts flowLineRows, in every
 * filter layer). The volume spreads each packet over the box, the far view spreads the
 * same light over a string of points in the star pass; one weight moves it across.
 *
 * Any kind of object can use it: a piece is a file (tools/objects/live-jets/bake.py) and
 * a name in FLOW_PIECES. Nothing here knows what a jet is but `seededJets`.
 */
import { heard } from '../../core/spawn';
import { cameraFocalPx, cameraFrame, cameraRotationMatrix, type CameraState } from '../../core/camera';
import { RADIATIVE_SPLAT_3D_FLOATS as STRIDE, SplatArchetype, SplatComponent, Word } from '../../makers/galaxy/types';
import { packHalf2x16AsU32, packPopulationBits, packSplatFlags } from '../../makers/galaxy/types';
import { flowSpectrumIndex } from '../../makers/galaxy/physics/gas/flow-spectra';
import { VtPrimKind } from './layout';
import type { VtPrimSource } from './prim-source';
import { type FlowHead, type PlacedFlow, flowPoint, placeFlow, flowWeight } from './placed-flow';

type V3 = [number, number, number];

export const FLOW_PIECES: Record<string, () => Promise<{ default: string }>> = {
  'young-star': () => import('../../makers/galaxy/physics/data/flow-young-star.flow?url'),
};

/** Records of flows drawn as volumes at once (flow.wgsl VT_FLOW_MAX), the largest on screen first. */
export const FLOW_MAX = 32;
/** 28 floats: seven vec4 (flow.wgsl VtFlow). */
export const FLOW_FLOATS = 28;
const BLOCK = 8;
/** Emitter family of line packets (tile-cull-count.wgsl FAMILY_LINES). */
export const FAMILY_LINES = 2;
const LINES = 3, POINTS = 64;
/** Catalogue slots a flow takes: its line packets, its points, then its star. */
export const FLOW_SLOTS = LINES + POINTS + 1;
export interface FlowPiece {
  head: FlowHead;
  /** rgba8 texels of each level. */
  levels: Uint8Array<ArrayBuffer>[];
  /**
   * Per block of level 0, how far it is clear: 0 a read there can meet something, k none can within k - 1 blocks.
   * Low four bits for reads of levels 0 and 1, high four for level 2, which reach further.
   */
  map: Uint8Array<ArrayBuffer>;
}

const levelDims = (d: V3, l: number) => d.map(n => n >> l) as V3;
const blocks = (d: V3) => d.map(n => Math.ceil(n / BLOCK)) as V3;

/**
 * Undo bake.py: header, block bits, and differences along x, then y, then z inside a block.
 * `drop` leaves out the finest levels: an eighth of the memory each, for a device short of it.
 */
export async function readFlow(file: ArrayBuffer, drop = 0): Promise<FlowPiece> {
  const text = new TextDecoder();
  if (text.decode(new Uint8Array(file, 0, 4)) !== 'RFLW') throw new Error('Not a stored flow');
  const size = new DataView(file).getUint32(4, true);
  const head = JSON.parse(text.decode(new Uint8Array(file, 8, size))) as FlowHead;
  if (flowSpectrumIndex(head.spectrum) < 0) throw new Error(`Unknown spectrum ${head.spectrum} of a stored flow`);
  const body = new Response(new Blob([new Uint8Array(file, 8 + size)]).stream().pipeThrough(new DecompressionStream('deflate-raw')));
  const data = new Uint8Array(await body.arrayBuffer());
  let at = 0;
  let map: Uint8Array<ArrayBuffer> | undefined;
  const levels = Array.from({ length: head.levels }, (_, l) => {
    const [nx, ny, nz] = levelDims(head.dims, l), [bx, by, bz] = blocks([nx, ny, nz]);
    const out = new Uint8Array(4 * nx * ny * nz), bits = data.subarray(at, at += Math.ceil(bx * by * bz / 8));
    const cube = new Uint8Array(BLOCK ** 3);
    // Channels lie apart: every block of the first, then the second.
    const first = at, full = head.filled[l]!;
    for (let b = 0, k = 0; b < bx * by * bz; b++) {
      if (!(bits[b >> 3]! >> (b & 7) & 1)) continue;
      const x0 = BLOCK * (b % bx), y0 = BLOCK * (Math.floor(b / bx) % by), z0 = BLOCK * Math.floor(b / (bx * by));
      for (let c = 0; c < 4; c++) {
        const src = first + (c * full + k) * BLOCK ** 3;
        for (let i = 0; i < BLOCK ** 3; i++) {
          const before = i & 7 ? 1 : i & 56 ? 8 : i ? 64 : 0;
          const v = cube[i] = (data[src + i]! + (before ? cube[i - before]! : 0)) & 255;
          const x = x0 + (i & 7), y = y0 + (i >> 3 & 7), z = z0 + (i >> 6);
          if (v && x < nx && y < ny && z < nz) out[4 * ((z * ny + y) * nx + x) + c] = v;
        }
      }
      k++;
    }
    at += 4 * full * BLOCK ** 3;
    if (l === drop) map = clearance(reach(out, [nx, ny, nz]), [bx, by, bz]);
    return out;
  });
  if (at !== data.length) throw new Error('A stored flow does not match its header');
  if (!drop) return { head, levels, map: map! };
  const k = 2 ** drop;
  return { levels: levels.slice(drop), map: map!, head: { ...head, dims: levelDims(head.dims, drop), levels: head.levels - drop, filled: head.filled.slice(drop),
    share: head.share.map(s => s * k ** 3) as V3, dust: head.dust * k, star: head.star.map(x => x / k) as V3, cellPc: head.cellPc * k,
    points: head.points.map(q => q.map((x, i) => i < 3 ? x / k : x)) } };
}

/** Cells beyond a block that a linear read between levels 0 and 1 inside it can touch. */
const APRON = 3;
/** Per block: 1 it holds something, 2 a cell within APRON of it does. */
export function reach(texels: Uint8Array, [nx, ny, nz]: V3): Uint8Array {
  const [bx, by, bz] = blocks([nx, ny, nz]), out = new Uint8Array(bx * by * bz), words = new Uint32Array(texels.buffer, texels.byteOffset, texels.length / 4);
  for (let z = 0; z < bz; z++) for (let y = 0; y < by; y++) for (let x = 0; x < bx; x++) {
    // Extent of what the block holds, cells from its corner.
    let x0 = 8, y0 = 8, z0 = 8, x1 = -1, y1 = -1, z1 = -1;
    for (let k = 0; k < BLOCK && 8 * z + k < nz; k++) for (let j = 0; j < BLOCK && 8 * y + j < ny; j++) for (let i = 0; i < BLOCK && 8 * x + i < nx; i++) {
      if (!words[((8 * z + k) * ny + 8 * y + j) * nx + 8 * x + i]) continue;
      x0 = Math.min(x0, i); x1 = Math.max(x1, i); y0 = Math.min(y0, j); y1 = Math.max(y1, j); z0 = Math.min(z0, k); z1 = k;
    }
    if (x1 < 0) continue;
    const near = (lo: number, hi: number) => [lo < APRON ? -1 : 0, hi >= BLOCK - APRON ? 1 : 0];
    const [ax, cx] = near(x0, x1), [ay, cy] = near(y0, y1), [az, cz] = near(z0, z1);
    for (let k = az!; k <= cz!; k++) for (let j = ay!; j <= cy!; j++) for (let i = ax!; i <= cx!; i++) {
      const X = x + i, Y = y + j, Z = z + k;
      if (X >= 0 && Y >= 0 && Z >= 0 && X < bx && Y < by && Z < bz) out[(Z * by + Y) * bx + X]! |= i || j || k ? 2 : 3;
    }
  }
  return out;
}

/** The block map from what each block can reach (FlowPiece.map). */
export function clearance(held: ArrayLike<number>, [bx, by, bz]: V3): Uint8Array<ArrayBuffer> {
  const n = bx * by * bz;
  // Chessboard distance to a marked block, one axis at a time: the largest of three offsets.
  const distance = (bit: number) => {
    let from = Uint8Array.from({ length: n }, (_, b) => held[b]! & bit ? 0 : 255);
    for (const [step, count] of [[1, bx], [bx, by], [bx * by, bz]] as const) {
      const to = new Uint8Array(n);
      for (let b = 0; b < n; b++) {
        const i = Math.floor(b / step) % count;
        let best = 255;
        for (let j = 0; j < count; j++) best = Math.min(best, Math.max(Math.abs(i - j), from[b + (j - i) * step]!));
        to[b] = best;
      }
      from = to;
    }
    return from;
  };
  const fine = distance(2), coarse = distance(1);
  return Uint8Array.from({ length: n }, (_, b) => Math.min(15, fine[b]!) | Math.min(15, Math.max(0, coarse[b]! - 1)) << 4);
}
const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;

/**
 * A flow's record (flow.wgsl VtFlow). A pixel's ray in the frame of the box, in cells, is
 *   q(t) = c0 + (bx sx + by sy) (t + shift) - bz (t - tc)
 * with (sx, sy) the slope in view space and tc the depth of the centre: the large parts
 * of eye and centre cancel here, in double precision, not on the GPU.
 */
export function flowRecord(p: PlacedFlow, head: FlowHead, at: V3, camera: CameraState, tag: number, on: boolean): Float32Array {
  const { eye, shift } = cameraFrame(camera), r = cameraRotationMatrix(camera);
  const axis = (k: number) => p.rows.map(row => (row[0] * r[3 * k]! + row[1] * r[3 * k + 1]! + row[2] * r[3 * k + 2]!) / p.cell) as V3;
  const bx = axis(0), by = axis(1), bz = axis(2);
  const rel = eye.map((x, i) => x - p.centre[i]!), depth = rel[0]! * r[6]! + rel[1]! * r[7]! + rel[2]! * r[8]!;
  const c0 = p.rows.map((row, i) => head.star[i]! + dot(row, rel) / p.cell - bz[i]! * depth);
  const out = new Float32Array(FLOW_FLOATS);
  out.set([...c0, depth - shift, ...bx, head.dims[0], ...by, head.dims[1], ...bz, head.dims[2],
    ...at, head.levels - 1, tag, on ? 1 / p.cell ** 3 : 0, head.dust * p.dust, p.cell, ...head.share, head.decades]);
  return out;
}

const f32 = new Float32Array(1);
/** The three line packets of the volume, the far view's points, then the star, which is a point at every distance. Positions keep what f32 drops (the cull's subpixel tail). */
export function flowPackets(p: PlacedFlow, head: FlowHead, out: Float32Array, at: number): void {
  const words = new Uint32Array(out.buffer, out.byteOffset, out.length);
  const put = (k: number, pos: V3, share: readonly number[], archetype: number) => {
    const o = (at + k) * STRIDE, light = share.map((s, i) => s * head.lines[i]!), sum = light[0]! + light[1]! + light[2]!;
    out.fill(0, o, o + STRIDE);
    pos.forEach((x, i) => { f32[0] = x; out[o + Word.pos + i] = f32[0]!; out[o + Word.quat + i] = x - f32[0]!; });
    out[o + Word.quat + 3] = 2;
    words[o + Word.meta] = packPopulationBits(0, SplatComponent.CLUMP, 0, packSplatFlags({ archetype, emitterFamily: FAMILY_LINES }));
    out[o + Word.log_amp] = sum * p.lum > 0 ? Math.log(Math.expm1(p.lum * sum)) : -22;
    words[o + Word.spec01] = packHalf2x16AsU32(light[0]! / (sum || 1), light[1]! / (sum || 1));
    words[o + Word.spec23] = packHalf2x16AsU32(light[2]! / (sum || 1), flowSpectrumIndex(head.spectrum));
  };
  for (let i = 0; i < LINES; i++) put(i, p.centre, [0, 1, 2].map(j => i === j ? 1 : 0), SplatArchetype.AGN_OUTFLOW);
  for (let i = 0; i < POINTS; i++) {
    const q = head.points[i];
    put(LINES + i, q ? flowPoint(p, head.star, q) : p.centre, q ? q.slice(3) : [0, 0, 0], SplatArchetype.POINT_STAR);
  }
  put(LINES + POINTS, p.centre, [0, 0, 0], SplatArchetype.POINT_STAR);
  if (head.source && p.star > 0) {
    const o = (at + LINES + POINTS) * STRIDE;
    words[o + Word.meta] = packPopulationBits(0, SplatComponent.CLUMP, 0, packSplatFlags({ archetype: SplatArchetype.POINT_STAR }));
    out[o + Word.log_amp] = Math.log(Math.expm1(1e-6 * head.source.lumLsun * p.star));
    words[o + Word.spec01] = packHalf2x16AsU32(head.source.logAge, head.source.logZ);
    words[o + Word.spec23] = 0;
  }
}

/** A box of the scene that holds the whole piece, for the octree. */
export function flowPrim(p: PlacedFlow, head: FlowHead, record: number): VtPrimSource {
  const lo: V3 = [Infinity, Infinity, Infinity], hi: V3 = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < 8; k++) {
    const c = flowPoint(p, head.star, head.dims.map((n, i) => k >> i & 1 ? n : 0));
    for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i]!, c[i]!); hi[i] = Math.max(hi[i]!, c[i]!); }
  }
  return { kind: VtPrimKind.FLOW, centre: p.centre, params: [record, 0, 0, 0], lo, hi };
}

interface Loaded { piece: FlowPiece; at: V3 }

/** The library on the GPU: pieces stacked along z in one texture and one block map, loaded when a scene first asks. */
export class FlowLibrary {
  readonly uniforms: GPUBuffer;
  texture: GPUTexture;
  map: GPUTexture;
  readonly sampler: GPUSampler;
  /** Changes with the texture: bind groups must follow. */
  version = 0;
  onLoad?: () => void;
  private readonly loaded = new Map<string, Loaded>();
  private readonly wanted = new Map<string, Promise<void>>();
  private size: V3 = [0, 0, 0];

  /** `drop`: finest levels to leave out (readFlow). */
  constructor(private device: GPUDevice, private drop = 0) {
    this.uniforms = device.createBuffer({ label: 'stored flows', size: 4 * FLOW_FLOATS * FLOW_MAX, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
    // Bound but never read until a piece is loaded: four bytes and one.
    [this.texture, this.map] = this.allocate([1, 1, 1], [1, 1, 1], 1);
  }
  private allocate(size: V3, map: V3, levels: number): [GPUTexture, GPUTexture] {
    const usage = GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC;
    return [this.device.createTexture({ label: 'stored flows', size, dimension: '3d', format: 'rgba8unorm', mipLevelCount: levels, usage }),
      this.device.createTexture({ label: 'stored flow blocks', size: map, dimension: '3d', format: 'r8uint', usage })];
  }
  get(name: string): Loaded | undefined { return this.loaded.get(name); }
  /** Pieces that did not load. Their flows stay points: nothing waits for them. */
  readonly failed = new Set<string>();
  /** Bytes of the texture and the block map. */
  get bytes(): number { return [...this.loaded.values()].reduce((s, l) => s + l.piece.levels.reduce((a, b) => a + b.length, 0) + l.piece.map.length, 0); }

  want(name: string): Promise<void> {
    let p = this.wanted.get(name);
    if (!p) {
      const url = FLOW_PIECES[name];
      p = !url ? Promise.reject(new RangeError(`No stored flow named ${name}`)) :
        url().then(m => fetch(m.default)).then(r => { if (!r.ok) throw new Error(`Stored flow ${name}: ${r.status}`); return r.arrayBuffer(); })
          .then(file => readFlow(file, this.drop)).then(piece => this.add(name, piece));
      p = p.catch((e: unknown) => { this.failed.add(name); console.error(`The stored flow ${name} did not load and is not drawn.`, e); });
      this.wanted.set(name, p);
    }
    return p;
  }
  private add(name: string, piece: FlowPiece): void {
    const d = piece.head.dims, at: V3 = [0, 0, this.size[2]];
    const size: V3 = [Math.max(this.size[0], d[0]), Math.max(this.size[1], d[1]), at[2] + d[2]];
    const levels = Math.min(...[piece, ...[...this.loaded.values()].map(l => l.piece)].map(p => p.head.levels));
    const [texture, map] = this.allocate(size, blocks(size), levels), Q = this.device.queue;
    // Outside a piece the map is never read and the texels are zero.
    if (this.size[2]) {
      const enc = this.device.createCommandEncoder();
      for (let l = 0; l < levels; l++) enc.copyTextureToTexture({ texture: this.texture, mipLevel: l }, { texture, mipLevel: l }, levelDims(this.size, l));
      enc.copyTextureToTexture({ texture: this.map }, { texture: map }, blocks(this.size));
      Q.submit([enc.finish()]);
    }
    for (let l = 0; l < levels; l++) {
      const [x, y, z] = levelDims(d, l);
      Q.writeTexture({ texture, mipLevel: l, origin: [0, 0, at[2] >> l] }, piece.levels[l]!, { bytesPerRow: 4 * x, rowsPerImage: y }, [x, y, z]);
    }
    const [bx, by, bz] = blocks(d);
    Q.writeTexture({ texture: map, origin: [0, 0, at[2] / BLOCK] }, piece.map, { bytesPerRow: bx, rowsPerImage: by }, [bx, by, bz]);
    this.texture.destroy();
    this.map.destroy();
    this.texture = texture;
    this.map = map;
    this.size = size;
    // The texels live on the GPU now; keep the lengths, drop the bytes.
    this.loaded.set(name, { piece: { ...piece, levels: piece.levels.map(l => ({ length: l.length }) as Uint8Array<ArrayBuffer>) }, at });
    this.version++;
    this.onLoad?.();
  }
  destroy() { this.uniforms.destroy(); this.texture.destroy(); this.map.destroy(); }
}

/** The stored flows of the scene that is shown. */
export class FlowScene {
  /** Those drawn as volumes at this camera, as octree prims (world frame). */
  prims: VtPrimSource[] = [];
  /** Changes when `prims` or the packets do. */
  version = 0;
  /** Some flow gives light as a volume at this camera. */
  drawn = false;
  /** Volumes need the spliced march; until it is compiled every flow is its points. */
  marchReady = false;
  /** Whether the octree has room for a box (engine/volume/host.ts). A flow it cannot hold stays points. */
  holds: (box: VtPrimSource) => boolean = () => false;
  private key = '';
  private specs: readonly FlowSpec[] = [];
  private readonly inputs = new InputSnapshot();
  private readonly recordsSent = new UniformWrites();
  private kpcPerUnit = 1;
  private placed: ({ p: PlacedFlow; at: Loaded; k: number } | null)[] = [];
  private packets = new Float32Array(0);
  private weights = new Float32Array(0);
  private members = '';
  private uploaded = '';

  constructor(readonly library: FlowLibrary) {}

  set(specs: readonly FlowSpec[], kpcPerUnit: number): void {
    const key = this.inputs.json([specs, kpcPerUnit, this.library.version]);
    if (key === this.key) return;
    this.key = key;
    this.specs = specs;
    this.kpcPerUnit = kpcPerUnit;
    for (const s of specs) heard(this.library.want(s.piece), `The stored flow ${s.piece} could not be asked for`);
    this.packets = new Float32Array(specs.length * FLOW_SLOTS * STRIDE);
    this.placed = specs.map((s, k) => {
      const at = this.library.get(s.piece);
      if (!at) return null;
      const p = placeFlow(s, at.piece.head, kpcPerUnit);
      flowPackets(p, at.piece.head, this.packets, k * FLOW_SLOTS);
      return { p, at, k };
    });
    this.members = this.uploaded = '';
    this.version++;
  }
  get active(): boolean { return this.specs.length > 0; }
  get slots(): number { return this.specs.length * FLOW_SLOTS; }
  /** Every piece the scene asks for has arrived. */
  async ready(): Promise<void> { await Promise.all(this.specs.map(s => this.library.want(s.piece))); this.set(this.specs, this.kpcPerUnit); }
  get pending(): boolean { return this.specs.some(s => !this.library.get(s.piece) && !this.library.failed.has(s.piece)); }

  /** The near plane must not cut a flow the camera is close to: a quarter of the way to the nearest. */
  nearClip(eye: readonly number[], near: number): number {
    for (const f of this.placed) {
      if (!f) continue;
      const range = Math.hypot(...eye.map((x, i) => x - f.p.centre[i]!)), half = 0.5 * f.p.cell * f.at.piece.head.dims[0];
      near = Math.min(near, 0.25 * Math.max(range - half, 0.05 * half));
    }
    return near;
  }

  /**
   * Packets, weights and records for this camera, written behind the catalogue's last
   * slot. Returns how many slots they take.
   */
  upload(queue: GPUQueue, splats: GPUBuffer, weightBuffer: GPUBuffer | ((first: number, end: number) => void), weightsCpu: Float32Array, start: number, camera: CameraState): number {
    const { eye } = cameraFrame(camera), focal = cameraFocalPx(camera);
    const sized = this.placed.flatMap(f => f ? [{ ...f, ...flowWeight(f.p, f.at.piece.head.dims, eye, focal) }] : []);
    const volumes = this.marchReady ? sized.filter(f => f.weight > 0 && this.holds(flowPrim(f.p, f.at.piece.head, 0))).sort((a, b) => b.px - a.px || a.k - b.k).slice(0, FLOW_MAX).sort((a, b) => a.k - b.k) : [];
    if (this.weights.length !== this.slots) this.weights = new Float32Array(this.slots);
    this.weights.fill(0);
    for (const f of sized) this.weights.fill(1, f.k * FLOW_SLOTS + LINES, (f.k + 1) * FLOW_SLOTS);
    const records = new Float32Array(FLOW_FLOATS * FLOW_MAX);
    volumes.forEach((f, i) => {
      const o = f.k * FLOW_SLOTS;
      this.weights.fill(f.weight, o, o + LINES).fill(1 - f.weight, o + LINES, o + LINES + POINTS);
      records.set(flowRecord(f.p, f.at.piece.head, f.at.at, camera, start + o, true), i * FLOW_FLOATS);
    });
    this.recordsSent.write(queue, this.library.uniforms, 0, records);
    this.drawn = volumes.length > 0;
    const members = volumes.map(f => f.k).join();
    if (members !== this.members) {
      this.members = members;
      this.prims = volumes.map((f, i) => flowPrim(f.p, f.at.piece.head, i));
      this.version++;
    }
    const where = `${this.version}|${start}`;
    if (where !== this.uploaded || this.buffer !== splats) {
      queue.writeBuffer(splats, 4 * STRIDE * start, this.packets);
      this.uploaded = where;
      this.buffer = splats;
    }
    weightsCpu.set(this.weights, start);
    if (typeof weightBuffer === 'function') weightBuffer(start, start + this.slots);
    else queue.writeBuffer(weightBuffer, 4 * start, this.weights);
    return this.slots;
  }
  private buffer?: GPUBuffer;
}
