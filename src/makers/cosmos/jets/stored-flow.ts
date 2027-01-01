import { heldFile, type FileFault } from '../../../core/loading/held-file';
import { attempt, attemptAsync, failed, succeeded, type Result } from '../../../core/result';
import type { JetFault } from './record';

// source: live-jets/bake.py & live-jets/cost.py, RFLW packed multi-level flow volume format.
const RFLW_MAGIC = 0x574c4652;
const BLOCK_SIZE = 8;
const MAX_CLEARANCE = 15;

export interface StoredFlowPoint {
  readonly cell: readonly [number, number, number];
  readonly shares: readonly [number, number, number];
}

export interface StoredFlowHeader {
  readonly name: string;
  readonly spectrum: 'shock' | 'radio';
  readonly source?: { readonly lumLsun: number; readonly logAge: number; readonly logZ: number };
  readonly star: readonly [number, number, number];
  readonly cellPc: number;
  readonly lines: readonly [number, number, number];
  readonly dims: readonly [number, number, number];
  readonly levels: number;
  readonly decades: number;
  readonly filled: readonly number[];
  readonly share: readonly [number, number, number];
  readonly dust: number;
  readonly points: readonly StoredFlowPoint[];
}

export interface StoredFlowLevel {
  readonly dims: readonly [number, number, number];
  readonly texels: Uint8Array;
}

export interface StoredFlowPiece {
  readonly header: StoredFlowHeader;
  readonly levels: readonly StoredFlowLevel[];
  readonly blockDims: readonly [number, number, number];
  readonly fineClearance: Uint8Array;
  readonly coarseClearance: Uint8Array;
}

export type StoredFlowFault = FileFault | JetFault;

// source: tools/studies/birth/pack-root.py, the solved jet of planet-discs-3 within 600 au of the star
const FILES = {
  'young-star': heldFile('flow-young-star', () => new URL('../galaxy/physics/data/flow-young-star.flow', import.meta.url)),
  'young-star-root': heldFile('flow-young-star-root', () => new URL('../galaxy/physics/data/flow-young-star-root.flow', import.meta.url)),
};
export type StoredFlowName = keyof typeof FILES;
export const STORED_FLOWS = Object.keys(FILES) as readonly StoredFlowName[];

async function inflateRaw(compressed: Uint8Array): Promise<Result<Uint8Array, JetFault>> {
  if (typeof globalThis.process?.getBuiltinModule === 'function') {
    const inflated = attempt(() => {
      const zlib = globalThis.process.getBuiltinModule('node:zlib') as { inflateRawSync(buf: Uint8Array): Uint8Array };
      return new Uint8Array(zlib.inflateRawSync(compressed));
    }, why => ({ kind: 'corrupt-flow-piece', what: 'deflate stream', says: String(why) } as const));
    return inflated;
  }
  if (typeof DecompressionStream === 'undefined') {
    return failed({
      kind: 'corrupt-flow-piece',
      what: 'deflate stream',
      says: 'Neither node:zlib nor DecompressionStream is available to unpack the stored flow.',
    });
  }
  const copied = new Uint8Array(compressed.byteLength);
  copied.set(compressed);
  return attemptAsync(async () => {
    const stream = new Blob([copied.buffer]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }, why => ({ kind: 'corrupt-flow-piece', what: 'deflate stream', says: String(why) } as const));
}

function parseHeader(buffer: ArrayBuffer): Result<{ readonly header: StoredFlowHeader; readonly bodyOffset: number }, JetFault> {
  if (buffer.byteLength < 12) {
    return failed({ kind: 'corrupt-flow-piece', what: 'header', says: 'Flow file is shorter than the RFLW header.' });
  }
  const view = new DataView(buffer);
  if (view.getUint32(0, true) !== RFLW_MAGIC) {
    return failed({ kind: 'corrupt-flow-piece', what: 'magic', says: 'Expected RFLW magic header.' });
  }
  const headerLength = view.getUint32(4, true);
  if (headerLength === 0 || 8 + headerLength > buffer.byteLength) {
    return failed({ kind: 'corrupt-flow-piece', what: 'header length', says: 'RFLW header length exceeds file size.' });
  }
  const parsed = attempt(() => {
    const text = new TextDecoder().decode(new Uint8Array(buffer, 8, headerLength));
    return JSON.parse(text) as Record<string, unknown>;
  }, why => ({ kind: 'corrupt-flow-piece', what: 'header json', says: String(why) } as const));
  if (!parsed.ok) return parsed;
  const raw = parsed.value;
  const dims = raw.dims;
  const star = raw.star;
  const lines = raw.lines;
  const share = raw.share;
  const filled = raw.filled;
  const rawPoints = raw.points;
  const levels = raw.levels;
  const decades = raw.decades;
  const cellPc = raw.cellPc;
  const dust = raw.dust;
  const spectrum = raw.spectrum;
  const name = raw.name;
  if (
    typeof name !== 'string' ||
    (spectrum !== 'shock' && spectrum !== 'radio') ||
    !Array.isArray(dims) || dims.length !== 3 || !dims.every(n => typeof n === 'number' && n > 0 && Number.isInteger(n)) ||
    !Array.isArray(star) || star.length !== 3 || !star.every(n => typeof n === 'number' && Number.isFinite(n)) ||
    !Array.isArray(lines) || lines.length !== 3 || !lines.every(n => typeof n === 'number' && Number.isFinite(n)) ||
    !Array.isArray(share) || share.length !== 3 || !share.every(n => typeof n === 'number' && Number.isFinite(n)) ||
    !Array.isArray(filled) || !filled.every(n => typeof n === 'number' && n >= 0 && Number.isInteger(n)) ||
    !Array.isArray(rawPoints) ||
    typeof levels !== 'number' || !Number.isInteger(levels) || levels < 1 ||
    typeof decades !== 'number' || !(decades > 0) ||
    typeof cellPc !== 'number' || !(cellPc > 0) ||
    typeof dust !== 'number' || !Number.isFinite(dust)
  ) {
    return failed({ kind: 'corrupt-flow-piece', what: 'header fields', says: 'RFLW header is missing required numeric fields.' });
  }
  const points: StoredFlowPoint[] = [];
  for (const row of rawPoints) {
    if (!Array.isArray(row) || row.length < 6 || !row.slice(0, 6).every(n => typeof n === 'number' && Number.isFinite(n))) {
      return failed({ kind: 'corrupt-flow-piece', what: 'points', says: 'RFLW far-view point row must hold six finite numbers.' });
    }
    points.push({
      cell: [row[0] as number, row[1] as number, row[2] as number],
      shares: [row[3] as number, row[4] as number, row[5] as number],
    });
  }
  const src = raw.source as { lumLsun?: unknown; logAge?: unknown; logZ?: unknown } | undefined;
  const source = src && typeof src.lumLsun === 'number' && typeof src.logAge === 'number' && typeof src.logZ === 'number'
    ? { lumLsun: src.lumLsun, logAge: src.logAge, logZ: src.logZ }
    : undefined;
  return succeeded({
    header: {
      name,
      spectrum,
      ...(source ? { source } : {}),
      star: [star[0] as number, star[1] as number, star[2] as number],
      cellPc,
      lines: [lines[0] as number, lines[1] as number, lines[2] as number],
      dims: [dims[0] as number, dims[1] as number, dims[2] as number],
      levels,
      decades,
      filled: filled as number[],
      share: [share[0] as number, share[1] as number, share[2] as number],
      dust,
      points,
    },
    bodyOffset: 8 + headerLength,
  });
}

function buildClearanceMaps(level0: StoredFlowLevel): {
  readonly blockDims: readonly [number, number, number];
  readonly fineClearance: Uint8Array;
  readonly coarseClearance: Uint8Array;
} {
  const [nx, ny, nz] = level0.dims;
  const bx = Math.ceil(nx / BLOCK_SIZE);
  const by = Math.ceil(ny / BLOCK_SIZE);
  const bz = Math.ceil(nz / BLOCK_SIZE);
  const blockCount = bx * by * bz;
  const occupied = new Uint8Array(blockCount);
  const fineNear = new Uint8Array(blockCount);
  const texels = level0.texels;
  for (let z = 0; z < nz; z++) {
    const zMin = Math.max(0, (z - 3) >> 3), zMax = Math.min(bz - 1, (z + 3) >> 3);
    const bzIdx = z >> 3;
    for (let y = 0; y < ny; y++) {
      const yMin = Math.max(0, (y - 3) >> 3), yMax = Math.min(by - 1, (y + 3) >> 3);
      const byIdx = y >> 3;
      const rowOffset = (z * ny + y) * nx;
      for (let x = 0; x < nx; x++) {
        const base = (rowOffset + x) * 4;
        if ((texels[base]! | texels[base + 1]! | texels[base + 2]! | texels[base + 3]!) === 0) continue;
        occupied[(bzIdx * by + byIdx) * bx + (x >> 3)] = 1;
        const xMin = Math.max(0, (x - 3) >> 3), xMax = Math.min(bx - 1, (x + 3) >> 3);
        for (let kz = zMin; kz <= zMax; kz++) {
          for (let ky = yMin; ky <= yMax; ky++) {
            const bRow = (kz * by + ky) * bx;
            for (let kx = xMin; kx <= xMax; kx++) fineNear[bRow + kx] = 1;
          }
        }
      }
    }
  }
  const distanceField = (seedMask: Uint8Array): Uint8Array => {
    const dist = new Uint8Array(blockCount);
    for (let i = 0; i < blockCount; i++) dist[i] = seedMask[i] ? 0 : MAX_CLEARANCE + 1;
    const next = new Uint8Array(blockCount);
    for (let pass = 0; pass < MAX_CLEARANCE; pass++) {
      let changed = false;
      for (let kz = 0; kz < bz; kz++) {
        for (let ky = 0; ky < by; ky++) {
          for (let kx = 0; kx < bx; kx++) {
            const idx = (kz * by + ky) * bx + kx;
            let best = dist[idx]!;
            if (kx > 0) best = Math.min(best, dist[idx - 1]! + 1);
            if (kx + 1 < bx) best = Math.min(best, dist[idx + 1]! + 1);
            if (ky > 0) best = Math.min(best, dist[idx - bx]! + 1);
            if (ky + 1 < by) best = Math.min(best, dist[idx + bx]! + 1);
            if (kz > 0) best = Math.min(best, dist[idx - bx * by]! + 1);
            if (kz + 1 < bz) best = Math.min(best, dist[idx + bx * by]! + 1);
            next[idx] = best;
            if (best !== dist[idx]) changed = true;
          }
        }
      }
      dist.set(next);
      if (!changed) break;
    }
    for (let i = 0; i < blockCount; i++) dist[i] = Math.min(dist[i]!, MAX_CLEARANCE);
    return dist;
  };
  const fineClearance = distanceField(fineNear);
  const rawCoarse = distanceField(occupied);
  const coarseClearance = new Uint8Array(blockCount);
  for (let i = 0; i < blockCount; i++) coarseClearance[i] = Math.max(0, rawCoarse[i]! - 1);
  return { blockDims: [bx, by, bz], fineClearance, coarseClearance };
}

// source: live-jets/cost.py read, unpacks RFLW bitmask blocks and 3D u8 delta prefix sums per mip level.
export async function decodeStoredFlow(buffer: ArrayBuffer): Promise<Result<StoredFlowPiece, JetFault>> {
  const head = parseHeader(buffer);
  if (!head.ok) return head;
  const { header, bodyOffset } = head.value;
  const body = await inflateRaw(new Uint8Array(buffer, bodyOffset));
  if (!body.ok) return body;
  const data = body.value;
  const levels: StoredFlowLevel[] = [];
  let offset = 0;
  for (let level = 0; level < header.levels; level++) {
    const nx = Math.max(1, header.dims[0] >> level);
    const ny = Math.max(1, header.dims[1] >> level);
    const nz = Math.max(1, header.dims[2] >> level);
    const bx = Math.ceil(nx / BLOCK_SIZE);
    const by = Math.ceil(ny / BLOCK_SIZE);
    const bz = Math.ceil(nz / BLOCK_SIZE);
    const blockCount = bx * by * bz;
    const maskBytes = Math.ceil(blockCount / 8);
    if (offset + maskBytes > data.byteLength) {
      return failed({ kind: 'corrupt-flow-piece', what: 'block bitmask', says: `Truncated bitmask at level ${level}.` });
    }
    const filledIndices: number[] = [];
    for (let b = 0; b < blockCount; b++) {
      if ((data[offset + (b >> 3)]! >>> (b & 7)) & 1) filledIndices.push(b);
    }
    offset += maskBytes;
    const filledCount = filledIndices.length;
    const blockBytes = filledCount * 512;
    if (offset + 4 * blockBytes > data.byteLength) {
      return failed({ kind: 'corrupt-flow-piece', what: 'block payload', says: `Truncated block data at level ${level}.` });
    }
    const texels = new Uint8Array(nx * ny * nz * 4);
    for (let ch = 0; ch < 4; ch++) {
      const chBase = offset + ch * blockBytes;
      for (let fi = 0; fi < filledCount; fi++) {
        const blockIndex = filledIndices[fi]!;
        const kx = blockIndex % bx;
        const ky = Math.floor(blockIndex / bx) % by;
        const kz = Math.floor(blockIndex / (bx * by));
        const srcBase = chBase + fi * 512;
        const block = new Uint8Array(512);
        for (let i = 0; i < 512; i++) block[i] = data[srcBase + i]!;
        for (let lz = 1; lz < 8; lz++) {
          block[lz * 64] = (block[lz * 64]! + block[(lz - 1) * 64]!) & 0xff;
        }
        for (let lz = 0; lz < 8; lz++) {
          const zOff = lz * 64;
          for (let ly = 1; ly < 8; ly++) {
            block[zOff + ly * 8] = (block[zOff + ly * 8]! + block[zOff + (ly - 1) * 8]!) & 0xff;
          }
          for (let ly = 0; ly < 8; ly++) {
            const yOff = zOff + ly * 8;
            for (let lx = 1; lx < 8; lx++) {
              block[yOff + lx] = (block[yOff + lx]! + block[yOff + lx - 1]!) & 0xff;
            }
          }
        }
        const zLimit = Math.min(8, nz - kz * 8);
        const yLimit = Math.min(8, ny - ky * 8);
        const xLimit = Math.min(8, nx - kx * 8);
        for (let lz = 0; lz < zLimit; lz++) {
          const gz = kz * 8 + lz;
          for (let ly = 0; ly < yLimit; ly++) {
            const gy = ky * 8 + ly;
            const dstRow = (gz * ny + gy) * nx + kx * 8;
            const srcRow = lz * 64 + ly * 8;
            for (let lx = 0; lx < xLimit; lx++) {
              texels[(dstRow + lx) * 4 + ch] = block[srcRow + lx]!;
            }
          }
        }
      }
    }
    offset += 4 * blockBytes;
    levels.push({ dims: [nx, ny, nz], texels });
  }
  const clearance = buildClearanceMaps(levels[0]!);
  return succeeded({
    header,
    levels,
    ...clearance,
  });
}

// source: live-jets/bake.py decode, logarithmic 8-bit code to normalised cell emission.
export function decodeFlowCode(codeNorm: number, decades: number): number {
  return codeNorm > 0 ? Math.pow(10, (codeNorm - 1) * decades) : 0;
}

// source: live-jets/twin.py & bake.py, trilinear read in code space then logarithmic decode.
export function sampleStoredFlow(
  piece: StoredFlowPiece,
  cellX: number,
  cellY: number,
  cellZ: number,
  mipLevel = 0,
): readonly [number, number, number, number] {
  const clampedLevel = Math.max(0, Math.min(piece.levels.length - 1, Math.round(mipLevel)));
  const level = piece.levels[clampedLevel]!;
  const scale = 1 / (1 << clampedLevel);
  const [nx, ny, nz] = level.dims;
  const fx = Math.min(Math.max(cellX * scale - 0.5, 0), nx - 1);
  const fy = Math.min(Math.max(cellY * scale - 0.5, 0), ny - 1);
  const fz = Math.min(Math.max(cellZ * scale - 0.5, 0), nz - 1);
  const x0 = Math.floor(fx), x1 = Math.min(x0 + 1, nx - 1), tx = fx - x0;
  const y0 = Math.floor(fy), y1 = Math.min(y0 + 1, ny - 1), ty = fy - y0;
  const z0 = Math.floor(fz), z1 = Math.min(z0 + 1, nz - 1), tz = fz - z0;
  const t = level.texels;
  const idx = (x: number, y: number, z: number) => ((z * ny + y) * nx + x) * 4;
  const i000 = idx(x0, y0, z0), i100 = idx(x1, y0, z0);
  const i010 = idx(x0, y1, z0), i110 = idx(x1, y1, z0);
  const i001 = idx(x0, y0, z1), i101 = idx(x1, y0, z1);
  const i011 = idx(x0, y1, z1), i111 = idx(x1, y1, z1);
  const invX = 1 - tx, invY = 1 - ty, invZ = 1 - tz;
  const { decades, share, lines, dust } = piece.header;
  const out: [number, number, number, number] = [0, 0, 0, 0];
  for (let ch = 0; ch < 4; ch++) {
    const c00 = t[i000 + ch]! * invX + t[i100 + ch]! * tx;
    const c10 = t[i010 + ch]! * invX + t[i110 + ch]! * tx;
    const c01 = t[i001 + ch]! * invX + t[i101 + ch]! * tx;
    const c11 = t[i011 + ch]! * invX + t[i111 + ch]! * tx;
    const c0 = c00 * invY + c10 * ty;
    const c1 = c01 * invY + c11 * ty;
    const codeNorm = (c0 * invZ + c1 * tz) / 255;
    const decoded = decodeFlowCode(codeNorm, decades);
    out[ch] = ch < 3 ? decoded * share[ch]! * lines[ch]! : decoded * dust;
  }
  return out;
}

export function blockClearanceAt(
  piece: StoredFlowPiece,
  cellX: number,
  cellY: number,
  cellZ: number,
  coarse: boolean,
): number {
  const [bx, by, bz] = piece.blockDims;
  const kx = Math.min(Math.max(Math.floor(cellX / BLOCK_SIZE), 0), bx - 1);
  const ky = Math.min(Math.max(Math.floor(cellY / BLOCK_SIZE), 0), by - 1);
  const kz = Math.min(Math.max(Math.floor(cellZ / BLOCK_SIZE), 0), bz - 1);
  const map = coarse ? piece.coarseClearance : piece.fineClearance;
  return map[(kz * by + ky) * bx + kx]!;
}

let loadedYoungStarSync: StoredFlowPiece | null = null;

export function cachedYoungStarFlow(): StoredFlowPiece | null {
  return loadedYoungStarSync;
}

const cached = new Map<StoredFlowName, Promise<Result<StoredFlowPiece, StoredFlowFault>>>();
async function readFlow(name: StoredFlowName): Promise<Result<StoredFlowPiece, StoredFlowFault>> {
  const ready = await FILES[name].soon();
  if (!ready.ok) return ready;
  const raw = FILES[name].bytes();
  return raw.ok ? decodeStoredFlow(raw.value) : raw;
}
export function loadStoredFlow(name: StoredFlowName): Promise<Result<StoredFlowPiece, StoredFlowFault>> {
  let flow = cached.get(name);
  if (!flow) cached.set(name, flow = readFlow(name));
  return flow;
}
export async function loadYoungStarFlow(): Promise<Result<StoredFlowPiece, StoredFlowFault>> {
  const flow = await loadStoredFlow('young-star');
  if (flow.ok) loadedYoungStarSync = flow.value;
  return flow;
}
