/**
 * Maps of cloud made on the chip, a tile at a time: the weather of a tile (window.wgsl), its columns by the old law (column.wgsl, in pieces of 32 texels), then spread, sloped
 * and packed (finish.wgsl), and the clear table (wide.wgsl). The same maps as the core lays (`lay`, `packed`, `spans` of core/src/door.rs), as large as the buffers allow.
 * Hurricanes are the core's: the old page pass left them to the processor, and their columns are put in between (`stormy`).
 */
import finish from './finish.wgsl?raw';
import wide from './wide.wgsl?raw';
import windowed from './window.wgsl?raw';
import { computePipeline } from '../../photometric/gpu/pipelines';
import type { Storm, Stormy, Word } from '../core';
import { frameAt, spanCount, WORDS, type SheetAt, type V3 } from '../march/sky';
import { wordedTiles, wordedWindow, wordWords } from './word';
import { COLUMN, columnCode, FINE, pageWords, TILE, type Grown } from './pass';

/** Texels across a tile, without the rim that its neighbours' sake asks for. */
export const INNER = 120, RIM = 4, ACROSS = INNER + 2 * RIM;
export interface Made { /** 37 numbers a place, `wide` round the planet. */ fine: Float32Array; fineWide: number; /** Six numbers a place. */ land: Float32Array; landWide: number; radiusKm: number; hours: number }
/** Where a tile's weather and land come from: whole maps here, or a worker that keeps them (desk.ts `window`). Fine weather whole, of the land its height and relief. */
export interface Source { fineWide: number; landWide: number; radiusKm: number; hours: number; cut(fine: Box, land: Box): Promise<{ fine: Float32Array<ArrayBuffer>; land: Float32Array<ArrayBuffer> }>;
  /** Hurricanes, and the core's own columns where they are: the page pass leaves them to it. */ storms?: readonly Storm[]; stormy?(s: SheetAt, x: number, y: number, across: number): Promise<Stormy>; /** What the land says there, with its heights as the core counts them (km). */ word?: { say: Word; hills: Float32Array<ArrayBuffer> }; /** Grown in voxels, and left out of the pages. */ grown?: { heaps?: Grown; storms?: Grown } }
export const fromMaps = (m: Made): Source => ({ ...m, cut: (f, l) => Promise.resolve({ fine: cut(m.fine, m.fineWide, FINE, FINE, f), land: cut(m.land, m.landWide, 6, 2, l) }) });
export interface Box { x: number; y: number; w: number; h: number }

/** Direction of a texel's middle (`at_` of the shaders). */
export function dirOn(s: SheetAt, radiusKm: number, i: number, j: number): V3 {
  const [e, n] = frameAt(s.c), tx = 2 * s.half / s.size, x = (i + 0.5 - s.size / 2) * tx / radiusKm, y = (j + 0.5 - s.size / 2) * tx / radiusKm, t = Math.hypot(x, y), k = t < 1e-12 ? 1 : Math.sin(t) / t, v = s.c.map((c, q) => c * Math.cos(t) + e[q]! * x * k + n[q]! * y * k), l = Math.hypot(...v);
  return [v[0]! / l, v[1]! / l, v[2]! / l];
}
/** The part of a map of the whole planet that a tile reads: its texels' places, `more` round them. All the way round where a pole is near. `reachKm`: how far beyond the tile it looks (upwind). */
export function windowOf(s: SheetAt, radiusKm: number, x0: number, y0: number, across: number, wideMap: number, more: number, reachKm = 0): Box {
  const high = wideMap / 2, lons: number[] = [], lats: number[] = [], N = 16;
  for (let a = 0; a <= N; a++) for (let b = 0; b <= N; b++) { const d = dirOn(s, radiusKm, x0 + a * (across - 1) / N, y0 + b * (across - 1) / N); lons.push(Math.atan2(d[1], d[0])); lats.push(Math.asin(Math.min(Math.max(d[2], -1), 1))); }
  const pad = reachKm / radiusKm + 2 * across * s.half / s.size / radiusKm / N, low = Math.max(Math.min(...lats) - pad, -Math.PI / 2), top = Math.min(Math.max(...lats) + pad, Math.PI / 2), row = (la: number) => (0.5 - la / Math.PI) * high - 0.5;
  const y = Math.max(Math.floor(row(top)) - more, 0), h = Math.min(Math.ceil(row(low)) + more + 1, high) - y, thin = Math.cos(Math.max(Math.abs(low), Math.abs(top)));
  // Round the middle one, so that the seam of the map is nowhere special.
  const mid = lons[(N / 2) * (N + 1) + N / 2]!, off = lons.map(l => { const q = l - mid; return q - 2 * Math.PI * Math.round(q / (2 * Math.PI)); }), side = pad / Math.max(thin, 1e-3), from = Math.min(...off) - side, to = Math.max(...off) + side;
  if (thin < 0.02 || to - from > 0.9 * 2 * Math.PI) return { x: 0, y, w: wideMap, h };
  const col = (o: number) => ((mid + o) / (2 * Math.PI) + 0.5) * wideMap - 0.5, x = Math.floor(col(from)) - more, w = Math.ceil(col(to)) + more + 1 - x;
  return w >= wideMap ? { x: 0, y, w: wideMap, h } : { x: ((x % wideMap) + wideMap) % wideMap, y, w, h };
}
/** Cuts a window out of a map: `pick` of its `stride` numbers a place. */
export function cut(map: Float32Array, wideMap: number, stride: number, pick: number, b: Box): Float32Array<ArrayBuffer> {
  const o = new Float32Array(b.w * b.h * pick);
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) { const from = ((b.y + y) * wideMap + (b.x + x) % wideMap) * stride; for (let k = 0; k < pick; k++) o[(y * b.w + x) * pick + k] = map[from + k]!; }
  return o;
}
/** Whether a hurricane may touch a tile. */
export function reaches(q: Storm, s: SheetAt, radiusKm: number, x: number, y: number): boolean { const d = dirOn(s, radiusKm, x + ACROSS / 2, y + ACROSS / 2), far = Math.acos(Math.min(d[0] * q.c[0] + d[1] * q.c[1] + d[2] * q.c[2], 1)) * radiusKm; return far < q.reachKm + ACROSS * 2 * s.half / s.size; }
/** `said`: the land has a word (word.ts). */
export const mapCodes = (said = false) => ({ 'cloud-window': said ? wordedWindow(windowed) : windowed, 'cloud-columns': said ? wordedTiles(columnCode()) : columnCode(), 'cloud-finish': finish, 'cloud-wide': wide });

type Step = 'inputs' | 'tiles' | 'seen' | 'keep' | 'spread' | 'finish' | 'blocks' | 'empty' | 'wider' | 'join';
const FROM: Record<Step, keyof ReturnType<typeof mapCodes>> = { inputs: 'cloud-window', tiles: 'cloud-columns', seen: 'cloud-finish', keep: 'cloud-finish', spread: 'cloud-finish', finish: 'cloud-finish', blocks: 'cloud-finish', empty: 'cloud-wide', wider: 'cloud-wide', join: 'cloud-wide' };
export class MapMaker {
  private constructor(private readonly d: GPUDevice, private readonly pipes: Record<Step, GPUComputePipeline>) {}
  static async make(d: GPUDevice, said = false): Promise<MapMaker> {
    const codes = mapCodes(said), modules = new Map(Object.entries(codes).map(([label, code]) => [label, d.createShaderModule({ label, code })]));
    const all = await Promise.all((Object.keys(FROM) as Step[]).map(async entryPoint => [entryPoint, await computePipeline(d, `cloud maps ${entryPoint}`, { label: `cloud maps ${entryPoint}`, layout: 'auto', compute: { module: modules.get(FROM[entryPoint])!, entryPoint } })] as const));
    return new MapMaker(d, Object.fromEntries(all) as Record<Step, GPUComputePipeline>);
  }
  /**
   * One page, in many small pieces of work, each sent alone. `words` (three, `wordRooms`), `spans`: buffers that hold all pages, and where this one begins in them. `rest` is waited for between two
   * pieces: the page's own pictures go there.
   */
  async lay(m: Source, s: SheetAt, words: readonly GPUBuffer[], firstWord: number, spans: GPUBuffer, firstSpan: number, rest: () => Promise<void> = async () => {}): Promise<void> {
    const d = this.d, U = GPUBufferUsage, own: GPUBuffer[] = [], room = (size: number, usage: number) => { const b = d.createBuffer({ label: 'cloud maps', size, usage }); own.push(b); return b; };
    const put = (data: ArrayBuffer | Float32Array<ArrayBuffer>, usage: number) => { const b = room(data.byteLength, usage | U.COPY_DST); d.queue.writeBuffer(b, 0, data); return b; };
    const run = async (step: Step, binds: [number, GPUBuffer][], x: number, y = x) => {
      const p = this.pipes[step], enc = d.createCommandEncoder({ label: `cloud maps ${step}` }), pass = enc.beginComputePass({ label: `cloud maps ${step}` }); pass.setPipeline(p);
      pass.setBindGroup(0, d.createBindGroup({ layout: p.getBindGroupLayout(0), entries: binds.map(([binding, buffer]) => ({ binding, resource: { buffer } })) })); pass.dispatchWorkgroups(x, y); pass.end(); d.queue.submit([enc.finish()]); await rest();
    };
    try {
      const page = put(pageWords({ c: s.c, half: s.half, size: s.size, radiusKm: m.radiusKm, hours: m.hours, ...m.grown }), U.UNIFORM), texels = ACROSS * ACROSS, S = U.STORAGE;
      const fine = room(texels * FINE * 4, S), land = room(texels * 16, S), cols = room(texels * COLUMN * 4, S | U.COPY_DST), has = room(texels * 4, S), raw = room(spanCount(s.size) * 4, S), table = (level: number) => put(new Uint32Array([s.size, 0, firstSpan, level]).buffer, U.UNIFORM);
      const said: [number, GPUBuffer][] = m.word ? [[8, put(wordWords(m.word.say), U.UNIFORM)], [9, put(m.word.hills.length ? m.word.hills : new Float32Array(1), S)]] : [];
      const blocks = spanCount(s.size) / 8; await run('empty', [[0, table(0)], [1, raw]], Math.ceil(Math.min(blocks, 4096) / 64), Math.ceil(blocks / 4096));
      for (let y = 0; y < s.size; y += INNER) for (let x = 0; x < s.size; x += INNER) {
        const f = windowOf(s, m.radiusKm, x - RIM, y - RIM, ACROSS, m.fineWide, 3), l = windowOf(s, m.radiusKm, x - RIM, y - RIM, ACROSS, m.landWide, 2, 50), w = new ArrayBuffer(64), i = new Int32Array(w); i.set([x - RIM, y - RIM, ACROSS, 0, f.x, f.y, f.w, f.h, l.x, l.y, l.w, l.h]); new Float32Array(w).set([m.fineWide, m.landWide, 0, 0], 12);
        const from = own.length, win = put(w, U.UNIFORM), here = await m.cut(f, l), fineMap = put(here.fine, S), landMap = put(here.land, S);
        await run('inputs', [[0, page], [1, win], [2, fineMap], [3, landMap], [4, fine], [5, land], ...said], ACROSS / 8);
        for (let b = 0; b < ACROSS; b += TILE) for (let a = 0; a < ACROSS; a += TILE) await run('tiles', [[0, page], [1, fine], [2, land], [3, cols], [6, put(new Int32Array([x - RIM, y - RIM, ACROSS, a | b << 16]).buffer, U.UNIFORM)], ...said], TILE / 8);
        if (m.stormy && m.storms?.some(q => reaches(q, s, m.radiusKm, x - RIM, y - RIM))) { const w = await m.stormy(s, x - RIM, y - RIM, ACROSS); let from_ = 0; for (const [first, n] of w.runs) { d.queue.writeBuffer(cols, 4 * COLUMN * first, w.columns, COLUMN * from_, COLUMN * n); from_ += n; } }
        const tile = put(new Uint32Array([x, y, ACROSS, firstWord, 0, 0, 0, 0]).buffer, U.UNIFORM), all: [number, GPUBuffer][] = [[0, page], [1, tile], [2, cols], [3, has]], g = ACROSS / 8; await run('seen', all, g);
        // The clear table is of the columns with their spread heights: `add_page` binds it last.
        for (let k = 0; k < 3; k++) { await run('keep', [[1, tile], [3, has]], g); await run('spread', all, g); }
        await run('finish', [[0, page], [1, tile], [2, cols], [4, words[0]!], [6, words[1]!], [7, words[2]!]], INNER / 8); await run('blocks', [[0, page], [1, tile], [2, cols], [5, raw]], Math.ceil(INNER / 32));
        for (const b of own.splice(from)) b.destroy();
      }
      for (const l of [1, 2]) await run('wider', [[0, table(l)], [1, raw]], Math.ceil((Math.floor(s.size / (8 << 2 * l)) + 1) / 8));
      for (const l of [0, 1, 2]) await run('join', [[0, table(l)], [1, raw], [2, spans]], Math.ceil((Math.floor(s.size / (8 << 2 * l)) + 1) / 8));
    } finally { for (const b of own) b.destroy(); }
  }
}
/** Bytes in each of the three buffers of maps, for so many in all: 128 MB is the most that every device binds. An empty one keeps a texel, for the binding. */
export const ROOM = 2 ** 27, ROOMS = 3;
export const wordRooms = (bytes: number) => { if (bytes > ROOM * ROOMS) throw new Error('more maps than three buffers hold'); return Array.from({ length: ROOMS }, (_, i) => Math.max(Math.min(bytes - i * ROOM, ROOM), 32)); };
/** Bytes that a page of so many cells a side takes. */
export const pageBytes = (size: number) => size * size * WORDS * 4;
