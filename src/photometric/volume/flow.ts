/**
 * Stored flows (VtPrimKind.FLOW): a solved volume from a small library, placed in a
 * scene as a box with its own frame. This file loads the pieces, keeps their texture,
 * and once a frame works out each box's ray frame in double precision and the packets
 * that carry its light. The march reads it in volume/flow.wgsl.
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
import { randF32 } from '../../core/rng';
import { STREAM_PHOTO_VARIATION } from '../../core/streams';
import { RADIATIVE_SPLAT_3D_FLOATS as STRIDE, SplatArchetype, SplatComponent, Word } from '../types';
import { packHalf2x16AsU32, packPopulationBits, packSplatFlags } from '../types';
import { flowSpectrumIndex, type FlowSpectrum } from '../physics/gas/flow-spectra';
import { VtPrimKind } from './layout';
import type { VtPrimSource } from './prims';

type V3 = [number, number, number];
export interface FlowSpec {
  /** Name of the library piece (FLOW_PIECES). */
  piece: string;
  /** Where the piece's own origin (a jet's star) lies, scene units, double precision. */
  centre: readonly [number, number, number];
  /** Turns and mirrors the piece, and draws whatever is left out below. */
  seed: number;
  /** World direction of the piece's x axis. */
  axis?: readonly [number, number, number];
  /** Length of the box along x, pc. */
  lengthPc?: number;
  /** Light of all lines, solar luminosities. */
  lumLsun?: number;
  /** Brightness of the star at the origin over the piece's own (0: none). */
  star?: number;
  /** Scale of the piece's own dust channel (0: none; the engine's dust always applies). */
  dust?: number;
}

export const FLOW_PIECES: Record<string, () => Promise<{ default: string }>> = {
  'young-star': () => import('../physics/data/flow-young-star.flow?url'),
  // Radio galaxies (cloud/jets-2): a slow plume, and jets bent back by the gas of a cluster. Exact seen from `seen` of their heads, an approximation from elsewhere.
  'radio-plume': () => import('../physics/data/flow-radio-plume.flow?url'),
  'radio-tail': () => import('../physics/data/flow-radio-tail.flow?url'),
  'radio-double': () => import('../physics/data/flow-radio-double.flow?url'),
  // Another young star's whole flow, a third one's inner flow, and the front of a jet alone (cloud/jets-2, views.py far, near and front). Line light: the same from every side.
  'young-star-far': () => import('../physics/data/flow-young-star-far.flow?url'),
  'young-star-near': () => import('../physics/data/flow-young-star-near.flow?url'),
  'jet-front': () => import('../physics/data/flow-jet-front.flow?url'),
  // The jet inside a galaxy, as in M87: one solve, its radio light and its visible light.
  'm87-radio': () => import('../physics/data/flow-m87-radio.flow?url'),
  'm87-eye': () => import('../physics/data/flow-m87-eye.flow?url'),
};

/** Records of flows drawn as volumes at once (flow.wgsl VT_FLOW_MAX), the largest on screen first. */
export const FLOW_MAX = 32;
/** 28 floats: seven vec4 (flow.wgsl VtFlow). */
export const FLOW_FLOATS = 28;
/** Below `FLOW_FAR` pixels end to end a flow is a string of points, above `FLOW_NEAR` a volume. */
export const FLOW_FAR = 40, FLOW_NEAR = 60;
const BLOCK = 8;
/** Emitter family of line packets (tile-cull-count.wgsl FAMILY_LINES). */
export const FAMILY_LINES = 2;
const LINES = 3, POINTS = 64;
/** Catalogue slots a flow takes: its line packets, its points, then its star. */
export const FLOW_SLOTS = LINES + POINTS + 1;

export interface FlowHead {
  name: string;
  /** Cells x, y, z of level 0. */
  dims: V3;
  levels: number;
  decades: number;
  filled: number[];
  /** 1 / the light of level 0 in full-scale cells, per line group. */
  share: V3;
  /** Own dust: tau_V of a cell at full scale. */
  dust: number;
  /** The piece's origin, cells. */
  star: V3;
  /** Size of a cell as solved, pc. */
  cellPc: number;
  /** What the three light channels are (physics/gas/flow-spectra.ts). */
  spectrum: FlowSpectrum;
  /** Shares of the three groups in the total light. */
  lines: V3;
  /** x, y, z (cells) and the share of each line group. */
  points: number[][];
  /** The star at the origin, if the object has one: solar luminosities (r band) and the population whose colour it takes. */
  source?: { lumLsun: number; logAge: number; logZ: number };
}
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

const unit = (v: readonly number[]) => { const n = Math.hypot(...v) || 1; return v.map(x => x / n) as V3; };
const cross = (a: readonly number[], b: readonly number[]) =>
  [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!] as V3;
const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;

export interface PlacedFlow {
  /** Rows: world directions of the box's x, y, z (orthonormal; a mirrored piece has determinant -1). */
  rows: [V3, V3, V3];
  /** World size of a cell. */
  cell: number;
  /** 1e6 solar luminosities, all lines. */
  lum: number;
  centre: V3;
  dust: number;
  star: number;
}

/** Turn, mirror and size of a flow: what the spec does not say follows from its seed. */
export function placeFlow(s: FlowSpec, head: Pick<FlowHead, 'dims'>, kpcPerUnit: number): PlacedFlow {
  const u = (k: number) => randF32(s.seed, STREAM_PHOTO_VARIATION, 0x464c, k);
  const mu = 2 * u(0) - 1, ph = 2 * Math.PI * u(1), sin = Math.sqrt(1 - mu * mu);
  const x = unit(s.axis ?? [sin * Math.cos(ph), sin * Math.sin(ph), mu]);
  const e = unit(cross(Math.abs(x[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], x)), f = cross(x, e);
  const roll = 2 * Math.PI * u(2), c = Math.cos(roll), q = Math.sin(roll), flip = u(3) < 0.5 ? -1 : 1;
  const y = [0, 1, 2].map(i => c * e[i]! + q * f[i]!) as V3;
  const z = [0, 1, 2].map(i => flip * (c * f[i]! - q * e[i]!)) as V3;
  // A solution holds for any size at the same speeds: density falls as the length grows.
  const lengthPc = s.lengthPc ?? 0.15 * 8 ** u(4);
  return { rows: [x, y, z], cell: lengthPc / head.dims[0] / (1000 * kpcPerUnit), centre: [...s.centre],
    lum: 1e-6 * (s.lumLsun ?? 10 ** (-2.5 + 1.5 * u(5))), dust: s.dust ?? 0, star: s.star ?? 1 };
}

/** World point of a place in the box (cells). */
export function flowPoint(p: PlacedFlow, star: readonly number[], q: readonly number[]): V3 {
  const d = q.map((x, i) => (x - star[i]!) * p.cell);
  return [0, 1, 2].map(i => p.centre[i]! + p.rows[0][i]! * d[0]! + p.rows[1][i]! * d[1]! + p.rows[2][i]! * d[2]!) as V3;
}

/** Scene direction of one given in the frame of the box, as a piece's `seen` is. */
export function flowDirection(p: PlacedFlow, d: readonly number[]): V3 { return [0, 1, 2].map(i => p.rows[0][i]! * d[0]! + p.rows[1][i]! * d[1]! + p.rows[2][i]! * d[2]!) as V3; }

/** Pixels from end to end if it lay across the view, and the share of its light that the volume carries. */
export function flowWeight(p: PlacedFlow, dims: V3, eye: readonly number[], focalPx: number): { px: number; weight: number } {
  const length = dims[0] * p.cell, range = Math.hypot(...eye.map((x, i) => x - p.centre[i]!));
  const px = length * focalPx / Math.max(range, 1e-3 * length);
  const t = Math.min(1, Math.max(0, (px - FLOW_FAR) / (FLOW_NEAR - FLOW_FAR)));
  return { px, weight: t * t * (3 - 2 * t) };
}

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

/**
 * Jets of young stars for a galaxy: `count` of them, each in one of its young clusters,
 * all from the seed. They take nothing from the picture's stars: a jet shines with the
 * energy its gas loses, about 1e-10 of the cluster beside it.
 */
export function seededJets(anchors: readonly { x: number; y: number; z: number; radius: number; kind: number; logAge: number }[], seed: number, count: number): FlowSpec[] {
  const young = anchors.filter(a => a.kind > 0 && a.logAge < 6.8);
  return Array.from({ length: young.length ? count : 0 }, (_, i) => {
    const u = (k: number) => randF32(seed, STREAM_PHOTO_VARIATION, 0x4a00 + i, k);
    const a = young[Math.min(young.length - 1, Math.floor(u(0) * young.length))]!;
    const r = a.radius * Math.cbrt(u(1)), mu = 2 * u(2) - 1, ph = 2 * Math.PI * u(3), s = Math.sqrt(1 - mu * mu);
    return { piece: 'young-star', seed: (Math.imul(seed, 0x9e3779b1) + i) >>> 0,
      centre: [a.x + r * s * Math.cos(ph), a.y + r * s * Math.sin(ph), a.z + 0.3 * r * mu] };
  });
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
  /** Whether the octree has room for a box (volume/host.ts). A flow it cannot hold stays points. */
  holds: (box: VtPrimSource) => boolean = () => false;
  private key = '';
  private specs: readonly FlowSpec[] = [];
  private kpcPerUnit = 1;
  private placed: ({ p: PlacedFlow; at: Loaded; k: number } | null)[] = [];
  private packets = new Float32Array(0);
  private weights = new Float32Array(0);
  private members = '';
  private uploaded = '';

  constructor(readonly library: FlowLibrary) {}

  set(specs: readonly FlowSpec[], kpcPerUnit: number): void {
    const key = JSON.stringify([specs, kpcPerUnit, this.library.version]);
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
  upload(queue: GPUQueue, splats: GPUBuffer, weightBuffer: GPUBuffer, weightsCpu: Float32Array, start: number, camera: CameraState): number {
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
    queue.writeBuffer(this.library.uniforms, 0, records);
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
    queue.writeBuffer(weightBuffer, 4 * start, this.weights);
    return this.slots;
  }
  private buffer?: GPUBuffer;
}
