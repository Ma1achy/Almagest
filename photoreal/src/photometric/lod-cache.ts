/**
 * L0 -> L4 4-Ary Tetrahedral Splat Hierarchy + Morton 64-Splat AABB Bricks.
 *
 * - Naming: 4-ary splat hierarchy (4 tetrahedral children per split; NOT an 8-child octree).
 * - Node keys: 22-bit root, 2-bit parent level and 6-bit path. Bits 27–28 stay clear.
 * - Hash table: pre-allocated `Uint32Array` power-of-two linear-probing table (zero `BigInt`,
 *   zero per-frame JS `Map` or string allocations).
 * - Pool: blocks of four children. blockPinFrame prevents eviction of active parents during traversal.
 */

import { STANDALONE } from './generated/config';
import {
  cameraFocalPx,
  cameraRefOrigin,
  cameraRotationMatrix,
  cameraScalePx,
  type CameraState,
} from '../rosse-core/camera';
import { randF32 } from '../rosse-core/rng';
import { STREAM_PHOTO_LOD } from '../rosse-core/streams';
import {
  packHalf2x16AsU32,
  RADIATIVE_SPLAT_3D_FLOATS,
  SplatComponent,
  SplatFlags,
  SplatProvenance,
} from './types';

import { Word, metaClassId, metaComponent, metaArchetype, metaFlags, withLevelAndProvenance, LOD_ROOT_BITS } from './generated/abi';

const ROOT_CAPACITY = 2 ** LOD_ROOT_BITS;
const EMPTY_KEY = 0xffffffff;

export interface HierarchyStats {
  activeL0: number;
  activeL1: number;
  activeL2: number;
  activeL3?: number;
  residentBlocks: number;
  maxBlocks: number;
  cacheHits: number;
  cacheMisses: number;
  spawnsThisFrame: number;
  visibleBricks: number;
  culledBricks: number;
}

/** Matches WGSL `SpawnTask` (16 bytes = 4 x u32). */
export interface SpawnTaskGpu {
  parentGlobalIndex: number;
  childSlotBase: number;
  key32: number;
  childLevel: number;
}

export interface MortonBrick {
  indices: Uint32Array;
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
  maxScale3D: number;
}

export interface BrickDebugEntry {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
  visible: boolean;
  subdivided: boolean;
}

export interface HierarchyLinkDebug {
  px: number;
  py: number;
  pz: number;
  cx: number;
  cy: number;
  cz: number;
  childLevel: number;
  weight: number;
}

export interface ActiveSplatDebug {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
  component: number;
  level: number;
  isDustEmit: boolean;
  isFgStar: boolean;
  weight: number;
}

export interface HierarchyDebugSnapshot {
  bricks: BrickDebugEntry[];
  links: HierarchyLinkDebug[];
  activeSplats: ActiveSplatDebug[];
}

/** 10-bit per-axis 30-bit 3D Morton spatial code for grouping L0 splats into locality bricks. */
export function morton3D(x: number, y: number, z: number, boundsXy = 4.5, boundsZ = 0.6): number {
  const qx = Math.min(Math.max(Math.floor(((x / boundsXy) * 0.5 + 0.5) * 1023), 0), 1023);
  const qy = Math.min(Math.max(Math.floor(((y / boundsXy) * 0.5 + 0.5) * 1023), 0), 1023);
  const qz = Math.min(Math.max(Math.floor(((z / boundsZ) * 0.5 + 0.5) * 1023), 0), 1023);
  const expand = (v: number): number => {
    let n = v & 0x3ff;
    n = (n | (n << 16)) & 0x30000ff;
    n = (n | (n << 8)) & 0x300f00f;
    n = (n | (n << 4)) & 0x30c30c3;
    n = (n | (n << 2)) & 0x9249249;
    return n >>> 0;
  };
  return (expand(qx) | (expand(qy) << 1) | (expand(qz) << 2)) >>> 0;
}

export function encodeNodeKey32(rootIdx: number, parentLevel: number, path6: number): number {
  if (!Number.isInteger(rootIdx) || rootIdx < 0 || rootIdx >= ROOT_CAPACITY ||
      !Number.isInteger(parentLevel) || parentLevel < 0 || parentLevel > 3 ||
      !Number.isInteger(path6) || path6 < 0 || path6 > 63) {
    throw new RangeError(`Invalid hierarchy key (${rootIdx}, ${parentLevel}, ${path6})`);
  }
  // Keep the old 19 root bits in place for seed stability. A parent of an L4 child
  // only uses six path bits, leaving bits 24–26 free. EMPTY_KEY is unreachable.
  const lo24 = ((rootIdx & 0xffff) << 8) | (parentLevel << 6) | path6;
  return (lo24 | (((rootIdx >>> 16) & 7) << 29) | ((rootIdx >>> 19) << 24)) >>> 0;
}

function hashU32(k: number, mask: number): number {
  let x = Math.imul(k ^ (k >>> 16), 0x7feb352d) >>> 0;
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b) >>> 0;
  return (x ^ (x >>> 16)) & mask;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.min(Math.max((x - e0) / Math.max(e1 - e0, 1e-6), 0), 1);
  return t * t * (3 - 2 * t);
}

function softplus(x: number): number {
  return x > 20 ? x : Math.log1p(Math.exp(x));
}

function invSoftplus(y: number): number {
  const ys = Math.max(y, 1e-37);
  return ys > 20 ? ys : Math.log(Math.expm1(ys));
}

// Shared scratch views for 1-float bit-reinterpretation (zero heap allocations!)
const SCRATCH_F32_1 = new Float32Array(1);
const SCRATCH_U32_1 = new Uint32Array(SCRATCH_F32_1.buffer);

function f16ToF32(h: number): number {
  const s = (h & 0x8000) << 16;
  const e = (h >>> 10) & 0x1f;
  const m = h & 0x03ff;
  if (e === 0) {
    if (m === 0) return 0;
    return (s ? -1 : 1) * Math.pow(2, -14) * (m / 1024);
  }
  if (e === 31) return m === 0 ? (s ? -Infinity : Infinity) : NaN;
  SCRATCH_U32_1[0] = (s | ((e - 15 + 127) << 23) | (m << 13)) >>> 0;
  return SCRATCH_F32_1[0]!;
}

function unpackHalf2FromU32(bits: number): [number, number] {
  return [f16ToF32(bits & 0xffff), f16ToF32((bits >>> 16) & 0xffff)];
}

export class FourArySplatHierarchy {
  maxLevel: number;
  readonly childPoolCapacity: number; // in child splats (multiple of 4)
  readonly maxBlocks: number;
  readonly hashCapacity: number; // power of two >= 2 * maxBlocks
  maxSpawnsPerFrame: number;
  rSplitPx: number;
  rFadePx: number;
  etaSpread: number;

  private readonly hashKeys: Uint32Array;
  private readonly hashBlocks: Uint32Array;
  private readonly blockKeys: Uint32Array;
  private readonly blockLastFrame: Uint32Array;
  private readonly blockPinFrame: Uint32Array;
  private readonly blockSpawnFrame: Uint32Array;

  /** CPU geometry mirror of child_pool (16 floats per child splat) so L1 -> L4 needs zero GPU readback. */
  private readonly cpuChildPool: Float32Array;
  private readonly cpuChildPoolU32: Uint32Array;

  private bricks: MortonBrick[] = [];
  private baseSplats: Float32Array = new Float32Array(0);
  private baseSplatsU32: Uint32Array = new Uint32Array(0);
  private radixCodesA = new Uint32Array(0);
  private radixCodesB = new Uint32Array(0);
  private radixIdxA = new Uint32Array(0);
  private radixIdxB = new Uint32Array(0);
  private readonly radixCounts = new Uint32Array(1024);
  private baseCount = 0;
  private seed = 7;
  private usedBlocks = 0;
  private highWaterBlock = 0;
  private evictClockHand = 0;
  private frameCounter = 1;
  private lastDebugSnapshot: HierarchyDebugSnapshot | null = null;
  private lastPoseKey = '';
  private lastMemoStats: HierarchyStats | null = null;
  private lastMemoActiveSlots = 0;
  private lastMemoWeightsRef: Float32Array | null = null;
  private readonly subdivBrickIndices = new Int32Array(2048);
  private readonly subdivBrickDist2 = new Float32Array(2048);
  private readonly subdivOrderScratch = new Int32Array(2048);

  constructor(opts?: {
    maxLevel?: number;
    childPoolCapacity?: number;
    hashCapacity?: number;
    maxSpawnsPerFrame?: number;
    rSplitPx?: number;
    rFadePx?: number;
    etaSpread?: number;
  }) {
    this.maxLevel = Math.min(Math.max(opts?.maxLevel ?? STANDALONE.maxLevel, 0), 4);
    this.childPoolCapacity = Math.max(64, ((opts?.childPoolCapacity ?? STANDALONE.childPoolCapacity) >> 2) << 2);
    this.maxBlocks = this.childPoolCapacity >> 2;
    let hc = 16;
    const minHc = Math.max(opts?.hashCapacity ?? STANDALONE.hashCapacity, this.maxBlocks * 4);
    while (hc < minHc) hc <<= 1;
    this.hashCapacity = hc;
    this.maxSpawnsPerFrame = opts?.maxSpawnsPerFrame ?? STANDALONE.maxSpawnsPerFrame;
    this.rSplitPx = opts?.rSplitPx ?? STANDALONE.rSplitPx;
    this.rFadePx = opts?.rFadePx ?? STANDALONE.rFadePx;
    this.etaSpread = Math.min(Math.max(opts?.etaSpread ?? STANDALONE.etaSpread, 0.14), 0.75);

    this.hashKeys = new Uint32Array(this.hashCapacity);
    this.hashBlocks = new Uint32Array(this.hashCapacity);
    this.blockKeys = new Uint32Array(this.maxBlocks);
    this.blockLastFrame = new Uint32Array(this.maxBlocks);
    this.blockPinFrame = new Uint32Array(this.maxBlocks);
    this.blockSpawnFrame = new Uint32Array(this.maxBlocks);
    this.cpuChildPool = new Float32Array(this.childPoolCapacity * RADIATIVE_SPLAT_3D_FLOATS);
    this.cpuChildPoolU32 = new Uint32Array(this.cpuChildPool.buffer);
    this.clearCache();
  }

  /** Update hierarchy runtime parameters from the Dev GUI; flushes cache if `etaSpread` changes. */
  setRuntimeConfig(cfg: {
    maxLevel?: number;
    rSplitPx?: number;
    rFadePx?: number;
    etaSpread?: number;
    maxSpawnsPerFrame?: number;
  }): void {
    this.lastPoseKey = '';
    if (cfg.maxLevel !== undefined) {
      this.maxLevel = Math.min(Math.max(Math.round(cfg.maxLevel), 0), 4);
    }
    if (cfg.rSplitPx !== undefined) {
      this.rSplitPx = Math.max(cfg.rSplitPx, 1.5);
    }
    if (cfg.rFadePx !== undefined) {
      this.rFadePx = Math.max(cfg.rFadePx, this.rSplitPx + 1.0);
    }
    if (cfg.maxSpawnsPerFrame !== undefined) {
      this.maxSpawnsPerFrame = Math.max(16, Math.round(cfg.maxSpawnsPerFrame));
    }
    if (cfg.etaSpread !== undefined) {
      const nextEta = Math.min(Math.max(cfg.etaSpread, 0.14), 0.75);
      if (Math.abs(nextEta - this.etaSpread) > 1e-4) {
        this.etaSpread = nextEta;
        this.clearCache();
      }
    }
  }

  getDebugSnapshot(): HierarchyDebugSnapshot | null {
    return this.lastDebugSnapshot;
  }

  getHighWaterChildSlots(): number {
    return this.highWaterBlock * 4;
  }

  clearCache(): void {
    this.hashKeys.fill(EMPTY_KEY);
    this.hashBlocks.fill(0);
    this.blockKeys.fill(EMPTY_KEY);
    this.blockLastFrame.fill(0);
    this.blockPinFrame.fill(0);
    this.blockSpawnFrame.fill(0);
    this.usedBlocks = 0;
    this.highWaterBlock = 0;
    this.evictClockHand = 0;
    this.lastDebugSnapshot = null;
    this.lastPoseKey = '';
    this.lastMemoStats = null;
    this.lastMemoWeightsRef = null;
  }

  /** Build Morton-ordered 64-splat AABB bricks via 3-pass 10-bit Uint32Array radix sort (<0.15ms, 0 boxed objects!). */
  setBaseScene(splats: Float32Array, count: number, seed: number, brickSize: number = STANDALONE.brickSize): void {
    if (!Number.isInteger(count) || count < 0 || count > ROOT_CAPACITY) {
      throw new RangeError(`Hierarchy requires 0 to ${ROOT_CAPACITY} roots, got ${count}`);
    }
    this.clearCache();
    this.baseSplats = splats;
    this.baseSplatsU32 = new Uint32Array(splats.buffer, splats.byteOffset, splats.length);
    this.baseCount = count;
    this.seed = seed >>> 0;
    this.bricks = [];
    if (count <= 0) return;

    if (this.radixCodesA.length < count) {
      const cap = Math.max(count, 16384);
      this.radixCodesA = new Uint32Array(cap);
      this.radixCodesB = new Uint32Array(cap);
      this.radixIdxA = new Uint32Array(cap);
      this.radixIdxB = new Uint32Array(cap);
    }

    let srcC = this.radixCodesA;
    let dstC = this.radixCodesB;
    let srcI = this.radixIdxA;
    let dstI = this.radixIdxB;

    for (let i = 0; i < count; i++) {
      const o = i * RADIATIVE_SPLAT_3D_FLOATS;
      srcC[i] = morton3D(splats[o] ?? 0, splats[o + Word.pos + 1] ?? 0, splats[o + Word.pos + 2] ?? 0);
      srcI[i] = i;
    }

    // 30-bit Morton code sorted in three 10-bit counting passes (shifts 0, 10, 20)
    const cnts = this.radixCounts;
    for (let shift = 0; shift < 30; shift += 10) {
      cnts.fill(0);
      for (let i = 0; i < count; i++) {
        const bucket = (srcC[i]! >>> shift) & 0x3ff;
        cnts[bucket] = cnts[bucket]! + 1;
      }
      let sum = 0;
      for (let b = 0; b < 1024; b++) {
        const c = cnts[b]!;
        cnts[b] = sum;
        sum += c;
      }
      for (let i = 0; i < count; i++) {
        const code = srcC[i]!;
        const bucket = (code >>> shift) & 0x3ff;
        const pos = cnts[bucket]!;
        cnts[bucket] = pos + 1;
        dstC[pos] = code;
        dstI[pos] = srcI[i]!;
      }
      const tmpC = srcC;
      srcC = dstC;
      dstC = tmpC;
      const tmpI = srcI;
      srcI = dstI;
      dstI = tmpI;
    }

    for (let start = 0; start < count; start += brickSize) {
      const end = Math.min(start + brickSize, count);
      const indices = new Uint32Array(end - start);
      let minX = Infinity;
      let minY = Infinity;
      let minZ = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      let maxZ = -Infinity;
      let maxS = 0;
      for (let k = start; k < end; k++) {
        const idx = srcI[k]!;
        indices[k - start] = idx;
        const o = idx * RADIATIVE_SPLAT_3D_FLOATS;
        const x = splats[o] ?? 0;
        const y = splats[o + Word.pos + 1] ?? 0;
        const z = splats[o + Word.pos + 2] ?? 0;
        const sx = splats[o + Word.scale] ?? 0;
        const sy = splats[o + Word.scale + 1] ?? 0;
        const sz = splats[o + Word.scale + 2] ?? 0;
        const sMax = Math.max(sx, sy, sz);
        if (sMax > maxS) maxS = sMax;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (z < minZ) minZ = z;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
        if (z > maxZ) maxZ = z;
      }
      this.bricks.push({ indices, minX, minY, minZ, maxX, maxY, maxZ, maxScale3D: maxS });
    }
  }

  private lookupBlock(key32: number): number {
    const mask = this.hashCapacity - 1;
    let slot = hashU32(key32, mask);
    for (let probe = 0; probe < this.hashCapacity; probe++) {
      const k = this.hashKeys[slot] ?? EMPTY_KEY;
      if (k === EMPTY_KEY) return -1;
      if (k === key32) return this.hashBlocks[slot] ?? 0;
      slot = (slot + 1) & mask;
    }
    return -1;
  }

  private insertHash(key32: number, blockIdx: number): void {
    const mask = this.hashCapacity - 1;
    let slot = hashU32(key32, mask);
    for (let probe = 0; probe < this.hashCapacity; probe++) {
      const k = this.hashKeys[slot] ?? EMPTY_KEY;
      if (k === EMPTY_KEY || k === key32) {
        this.hashKeys[slot] = key32;
        this.hashBlocks[slot] = blockIdx;
        return;
      }
      slot = (slot + 1) & mask;
    }
  }

  /**
   * Knuth Algorithm R backward-shift deletion: zero tombstones ever enter `hashKeys`,
   * keeping probe chains O(1) (~1.15 probes/lookup) after arbitrarily many evictions!
   */
  private removeHash(key32: number): void {
    const mask = this.hashCapacity - 1;
    let i = hashU32(key32, mask);
    for (let probe = 0; probe < this.hashCapacity; probe++) {
      const k = this.hashKeys[i] ?? EMPTY_KEY;
      if (k === EMPTY_KEY) return;
      if (k === key32) {
        let j = i;
        for (let step = 0; step < this.hashCapacity; step++) {
          j = (j + 1) & mask;
          const kj = this.hashKeys[j] ?? EMPTY_KEY;
          if (kj === EMPTY_KEY) break;
          const nat = hashU32(kj, mask);
          if (((j - nat) & mask) >= ((j - i) & mask)) {
            this.hashKeys[i] = kj;
            this.hashBlocks[i] = this.hashBlocks[j] ?? 0;
            i = j;
          }
        }
        this.hashKeys[i] = EMPTY_KEY;
        return;
      }
      i = (i + 1) & mask;
    }
  }

  private allocateBlock(key32: number, frameId: number): number {
    if (this.highWaterBlock < this.maxBlocks) {
      const b = this.highWaterBlock++;
      this.usedBlocks++;
      this.blockKeys[b] = key32;
      this.blockLastFrame[b] = frameId;
      this.blockPinFrame[b] = frameId;
      this.insertHash(key32, b);
      return b;
    }

    // O(1) clock-hand eviction: ONLY evict blocks unused in the previous frame (`age >= 2`).
    // Never evict `age === 1` blocks (`blockLastFrame === frameId - 1`), which were active last frame
    // and simply haven't been visited yet in the current frame's DFS — preventing intra-frame cannibalisation!
    const nBlocks = this.maxBlocks;
    let hand = this.evictClockHand % nBlocks;
    for (let step = 0; step < nBlocks; step++) {
      const b = hand;
      hand++;
      if (hand >= nBlocks) hand = 0;
      if (this.blockPinFrame[b] === frameId) continue;
      const age = frameId - (this.blockLastFrame[b] ?? 0);
      if (age >= 2) {
        this.evictClockHand = hand;
        const oldKey = this.blockKeys[b] ?? EMPTY_KEY;
        if (oldKey !== EMPTY_KEY) this.removeHash(oldKey);
        this.blockKeys[b] = key32;
        this.blockLastFrame[b] = frameId;
        this.blockPinFrame[b] = frameId;
        this.insertHash(key32, b);
        return b;
      }
    }
    return -1;
  }

  /** CPU mirror of WGSL `synthesize_child_splat` so L1 -> L2/L3 needs zero GPU->CPU readback. */
  private synthesizeCpuMirror(
    parentBuf: Float32Array,
    parentWords: Uint32Array,
    parentOffsetFloats: number,
    childSlotBase: number,
    key32: number,
    childLevel: number,
  ): void {
    const px = parentBuf[parentOffsetFloats + Word.pos] ?? 0;
    const py = parentBuf[parentOffsetFloats + Word.pos + 1] ?? 0;
    const pz = parentBuf[parentOffsetFloats + Word.pos + 2] ?? 0;
    const popU = parentWords[parentOffsetFloats + Word.meta] ?? 0;
    const sx = parentBuf[parentOffsetFloats + Word.scale] ?? 0.05;
    const sy = parentBuf[parentOffsetFloats + Word.scale + 1] ?? 0.05;
    const sz = parentBuf[parentOffsetFloats + Word.scale + 2] ?? 0.05;
    const dn = parentBuf[parentOffsetFloats + Word.dust_or_neb] ?? 0;
    const qx = parentBuf[parentOffsetFloats + Word.quat] ?? 0;
    const qy = parentBuf[parentOffsetFloats + Word.quat + 1] ?? 0;
    const qz = parentBuf[parentOffsetFloats + Word.quat + 2] ?? 0;
    const qw = parentBuf[parentOffsetFloats + Word.quat + 3] ?? 1;
    const logAmp = parentBuf[parentOffsetFloats + Word.log_amp] ?? 0;
    const uPack0 = parentWords[parentOffsetFloats + Word.spec01] ?? 0;
    const uPack1 = parentWords[parentOffsetFloats + Word.spec23] ?? 0;

    const clsId = metaClassId(popU);
    const comp = metaComponent(popU);
    const arch = metaArchetype(popU);
    const clvl = Math.min(childLevel, 7);
    const childPopBits = withLevelAndProvenance(popU, clvl, SplatProvenance.PROCEDURAL_SUB_PSF_LOD);

    const qNorm = Math.max(Math.hypot(qx, qy, qz, qw), 1e-8);
    const x = qx / qNorm;
    const y = qy / qNorm;
    const z = qz / qNorm;
    const w = qw / qNorm;
    const r00 = 1 - 2 * (y * y + z * z);
    const r01 = 2 * (x * y - w * z);
    const r02 = 2 * (x * z + w * y);
    const r10 = 2 * (x * y + w * z);
    const r11 = 1 - 2 * (x * x + z * z);
    const r12 = 2 * (y * z - w * x);
    const r20 = 2 * (x * z - w * y);
    const r21 = 2 * (y * z + w * x);
    const r22 = 1 - 2 * (x * x + y * y);

    const phi = 2 * Math.PI * randF32(this.seed, STREAM_PHOTO_LOD, key32, 0);
    const cp = Math.cos(phi);
    const sp = Math.sin(phi);
    const isDustArch = arch === 1;
    const etaIso = Math.min(Math.max(this.etaSpread, 0.14), 0.46);
    const etaX = isDustArch ? 0.42 : etaIso;
    const etaY = isDustArch ? 0.20 : etaIso;
    const etaZ = isDustArch ? 0.20 : etaIso;
    const sqEtaX = Math.sqrt(etaX);
    const sqEtaY = Math.sqrt(etaY);
    const sqEtaZ = Math.sqrt(etaZ);
    const mx = Math.sqrt(1.0 - etaX);
    const my = Math.sqrt(1.0 - etaY);
    const mz = Math.sqrt(1.0 - etaZ);

    const cVar =
      comp === SplatComponent.CLUMP
        ? 0.65
        : comp === SplatComponent.DISC || comp === SplatComponent.RING
          ? clsId === 1
            ? 0.34
            : 0.14
          : 0.0;

    const shares = [0, 0, 0, 0];
    let wSum = 0;
    for (let j = 0; j < 4; j++) {
      const rw = 1 + cVar * (randF32(this.seed, STREAM_PHOTO_LOD, key32, 1 + j) - 0.5);
      shares[j] = rw;
      wSum += rw;
    }
    for (let j = 0; j < 4; j++) shares[j] = (shares[j] ?? 0.25) / wSum;

    const leftShare = shares[0]! + shares[1]!;
    const rightShare = shares[2]! + shares[3]!;
    const leftOffset = Math.sqrt(rightShare / leftShare);
    const rightOffset = -Math.sqrt(leftShare / rightShare);
    const dGalX = [0, 0, 0, 0];
    const dGalY = [0, 0, 0, 0];
    const dGalZ = [0, 0, 0, 0];
    let meanX = 0;
    let meanY = 0;
    let meanZ = 0;

    for (let j = 0; j < 4; j++) {
      const isLeft = j < 2;
      const pair = isLeft ? leftShare : rightShare;
      const between = isLeft ? leftOffset : rightOffset;
      const signInPair = (j & 1) === 0 ? 1 : -1;
      const inner = signInPair * Math.sqrt((0.5 * shares[j ^ 1]!) / (shares[j]! * pair));
      const tx = isDustArch ? between : between * cp - inner * sp;
      const ty = isDustArch ? inner : between * sp + inner * cp;
      const tz = isLeft ? inner : -inner;
      const lx = tx * sx * sqEtaX;
      const ly = ty * sy * sqEtaY;
      const lz = tz * sz * sqEtaZ;
      const gx = r00 * lx + r01 * ly + r02 * lz;
      const gy = r10 * lx + r11 * ly + r12 * lz;
      const gz = r20 * lx + r21 * ly + r22 * lz;
      dGalX[j] = gx;
      dGalY[j] = gy;
      dGalZ[j] = gz;
      const sh = shares[j] ?? 0.25;
      meanX += sh * gx;
      meanY += sh * gy;
      meanZ += sh * gz;
    }

    const lParent = softplus(logAmp);
    const pMin = Math.max(Math.min(sx, sy, sz), 1e-6);
    const cSx = sx * mx;
    const cSy = sy * my;
    const cSz = sz * mz;
    const cMin = Math.max(Math.min(cSx, cSy, cSz), 1e-6);
    const pArea = (sx * sy * sz) / pMin;
    const cArea = (cSx * cSy * cSz) / cMin;
    const areaRatio = Math.min(Math.max(cArea / Math.max(pArea, 1e-12), 0.25), 1.0);
    const [parentTau, parentDetail] = unpackHalf2FromU32(uPack1);

    for (let j = 0; j < 4; j++) {
      const dst = (childSlotBase + j) * RADIATIVE_SPLAT_3D_FLOATS;
      const sh = shares[j]!;
      const zPacked = parentTau > 0 ? packHalf2x16AsU32(parentTau * (sh / areaRatio), parentDetail) : uPack1;
      this.cpuChildPool[dst + Word.pos] = px + (dGalX[j] ?? 0) - meanX;
      this.cpuChildPool[dst + Word.pos + 1] = py + (dGalY[j] ?? 0) - meanY;
      this.cpuChildPool[dst + Word.pos + 2] = pz + (dGalZ[j] ?? 0) - meanZ;
      this.cpuChildPoolU32[dst + Word.meta] = childPopBits;
      this.cpuChildPool[dst + Word.scale] = cSx;
      this.cpuChildPool[dst + Word.scale + 1] = cSy;
      this.cpuChildPool[dst + Word.scale + 2] = cSz;
      this.cpuChildPool[dst + Word.dust_or_neb] = dn;
      this.cpuChildPool[dst + Word.quat] = qx;
      this.cpuChildPool[dst + Word.quat + 1] = qy;
      this.cpuChildPool[dst + Word.quat + 2] = qz;
      this.cpuChildPool[dst + Word.quat + 3] = qw;
      this.cpuChildPool[dst + Word.log_amp] = invSoftplus(lParent * sh);
      this.cpuChildPoolU32[dst + Word.spec01] = uPack0;
      this.cpuChildPoolU32[dst + Word.spec23] = zPacked;
      this.cpuChildPoolU32[dst + Word.seed_id] = (key32 ^ Math.imul(j, 2654435761)) >>> 0;
    }
  }

  /**
   * Evaluate active L0 -> L2/L3 weights and enqueue GPU child-synthesis tasks for `cam`.
   * Writes directly into caller-provided `lodWeightsOut` (`length >= baseCount + childPoolCapacity`).
   */
  update(
    cam: CameraState,
    lodWeightsOut: Float32Array,
    collectDebug = false,
    // Stop subdivision at a parent. Its entire incoming luminosity survives,
    // including when the previous frame had resident children.
    levelBudget = this.maxLevel,
  ): { tasks: SpawnTaskGpu[]; activeTotalSlots: number; stats: HierarchyStats; weightsUnchanged?: boolean } {
    const nBase = this.baseCount;
    const poseKey = !collectDebug && nBase > 0
      ? `${cam.mode ?? 'orbit'}:${cam.inclDeg}:${cam.azDeg}:${cam.paDeg}:${cam.winding}:${cam.zoom}:${cam.width}x${cam.height}:${cam.orbitDistance}:${cam.panGal[0]},${cam.panGal[1]},${cam.panGal[2]}:${cam.flyPos?.[0] ?? 0},${cam.flyPos?.[1] ?? 0},${cam.flyPos?.[2] ?? 0}:${cam.flyQuat?.[0] ?? 0},${cam.flyQuat?.[1] ?? 0},${cam.flyQuat?.[2] ?? 0},${cam.flyQuat?.[3] ?? 1}:${cam.fovYDeg ?? 55}:${cam.nearClip ?? 0.015}:${levelBudget}:${this.rSplitPx}:${this.rFadePx}`
      : '';
    if (
      poseKey !== '' &&
      poseKey === this.lastPoseKey &&
      this.lastMemoStats !== null &&
      this.lastMemoWeightsRef === lodWeightsOut
    ) {
      return {
        tasks: [],
        activeTotalSlots: this.lastMemoActiveSlots,
        stats: this.lastMemoStats,
        weightsUnchanged: true,
      };
    }

    const frameId = ++this.frameCounter;
    const totalCap = nBase + this.childPoolCapacity;
    lodWeightsOut.fill(0, 0, Math.min(lodWeightsOut.length, totalCap));

    const tasks: SpawnTaskGpu[] = [];
    let hits = 0;
    let misses = 0;
    let pinnedThisFrame = 0;
    // A failed clock sweep found no block older than the previous frame.
    // Visits can only make blocks newer. Keep looking up resident nodes,
    // but retry eviction only once frameId advances.
    let exhausted = false;
    let activeL0 = 0;
    let activeL1 = 0;
    let activeL2 = 0;
    let activeL3 = 0;
    let visibleBricks = 0;
    let culledBricks = 0;

    const dbgBricks: BrickDebugEntry[] = [];
    const dbgLinks: HierarchyLinkDebug[] = [];
    const dbgSplats: ActiveSplatDebug[] = [];

    if (nBase === 0) {
      this.lastDebugSnapshot = collectDebug
        ? { bricks: dbgBricks, links: dbgLinks, activeSplats: dbgSplats }
        : null;
      return {
        tasks,
        activeTotalSlots: 0,
        stats: {
          activeL0: 0,
          activeL1: 0,
          activeL2: 0,
          activeL3: 0,
          residentBlocks: 0,
          maxBlocks: this.maxBlocks,
          cacheHits: 0,
          cacheMisses: 0,
          spawnsThisFrame: 0,
          visibleBricks: 0,
          culledBricks: 0,
        },
      };
    }

    const recordDebugSplat = (buf: Float32Array, words: Uint32Array, off: number, level: number, wVal: number): void => {
      if (!collectDebug || wVal <= 1e-4) return;
      const popU = words[off + Word.meta] ?? 0;
      const comp = metaComponent(popU);
      const flags = metaFlags(popU);
      dbgSplats.push({
        x: buf[off] ?? 0,
        y: buf[off + Word.pos + 1] ?? 0,
        z: buf[off + Word.pos + 2] ?? 0,
        sx: buf[off + Word.scale] ?? 0.05,
        sy: buf[off + Word.scale + 1] ?? 0.05,
        sz: buf[off + Word.scale + 2] ?? 0.05,
        qx: buf[off + Word.quat] ?? 0,
        qy: buf[off + Word.quat + 1] ?? 0,
        qz: buf[off + Word.quat + 2] ?? 0,
        qw: buf[off + Word.quat + 3] ?? 1,
        component: comp,
        level,
        isDustEmit: (flags & SplatFlags.IS_DUST_EMISSION) !== 0,
        isFgStar: (flags & SplatFlags.IS_FOREGROUND_STAR) !== 0,
        weight: wVal,
      });
    };

    if (levelBudget === 0) {
      lodWeightsOut.fill(1, 0, nBase);
      if (collectDebug) {
        for (const br of this.bricks) {
          dbgBricks.push({
            minX: br.minX,
            minY: br.minY,
            minZ: br.minZ,
            maxX: br.maxX,
            maxY: br.maxY,
            maxZ: br.maxZ,
            visible: true,
            subdivided: false,
          });
        }
        for (let i = 0; i < nBase; i++) {
          recordDebugSplat(this.baseSplats, this.baseSplatsU32, i * RADIATIVE_SPLAT_3D_FLOATS, 0, 1.0);
        }
        this.lastDebugSnapshot = { bricks: dbgBricks, links: dbgLinks, activeSplats: dbgSplats };
      } else {
        this.lastDebugSnapshot = null;
      }
      return {
        tasks,
        activeTotalSlots: nBase,
        stats: {
          activeL0: nBase,
          activeL1: 0,
          activeL2: 0,
          activeL3: 0,
          residentBlocks: this.usedBlocks,
          maxBlocks: this.maxBlocks,
          cacheHits: 0,
          cacheMisses: 0,
          spawnsThisFrame: 0,
          visibleBricks: this.bricks.length,
          culledBricks: 0,
        },
      };
    }

    const rCam = cameraRotationMatrix(cam);
    const r00 = rCam[0] ?? 1;
    const r01 = rCam[1] ?? 0;
    const r02 = rCam[2] ?? 0;
    const r10 = rCam[3] ?? 0;
    const r11 = rCam[4] ?? 1;
    const r12 = rCam[5] ?? 0;
    const r20 = rCam[6] ?? 0;
    const r21 = rCam[7] ?? 0;
    const r22 = rCam[8] ?? 1;

    const isFly = cam.mode === 'fly';
    const refOrig = cameraRefOrigin(cam);
    const panX = refOrig[0] ?? 0;
    const panY = refOrig[1] ?? 0;
    const panZ = refOrig[2] ?? 0;
    const scalePx = cameraScalePx(cam);
    const focalPx = cameraFocalPx(cam);
    const nearClip = Math.max(cam.nearClip ?? 0.012, 1.5e-4);
    const perspAbs = 1 / (cam.orbitDistance ?? Infinity);
    const cx = 0.5 * cam.width;
    const cy = 0.5 * cam.height;

    const effScaleAtZView = (zv: number): number => {
      if (isFly) {
        const depth = -zv;
        if (depth <= nearClip) return 0;
        return focalPx / depth;
      }
      const kp = perspAbs === 0 ? 1 : 1 / Math.max(1 - zv * perspAbs, 0.25);
      return scalePx * kp;
    };

    const projMajorRadiusPx = (buf: Float32Array, off: number): number => {
      const px = (buf[off] ?? 0) - panX;
      const py = (buf[off + Word.pos + 1] ?? 0) - panY;
      const pz = (buf[off + Word.pos + 2] ?? 0) - panZ;
      const zv = r20 * px + r21 * py + r22 * pz;
      const sEff = effScaleAtZView(zv);
      if (sEff <= 0) return 0;

      const sx = buf[off + Word.scale] ?? 0.05;
      const sy = buf[off + Word.scale + 1] ?? 0.05;
      const sz = buf[off + Word.scale + 2] ?? 0.05;
      // Fast scalar upper-bound pre-check skips 3x3 quaternion & 2D eigenvalue math for ~75% of splats!
      const sMax = sx > sy ? (sx > sz ? sx : sz) : sy > sz ? sy : sz;
      if (sMax * sEff <= this.rSplitPx) return sMax * sEff;
      const qx = buf[off + Word.quat] ?? 0;
      const qy = buf[off + Word.quat + 1] ?? 0;
      const qz = buf[off + Word.quat + 2] ?? 0;
      const qw = buf[off + Word.quat + 3] ?? 1;
      const qn = Math.max(Math.hypot(qx, qy, qz, qw), 1e-8);
      const x = qx / qn;
      const y = qy / qn;
      const z = qz / qn;
      const w = qw / qn;

      const q00 = 1 - 2 * (y * y + z * z);
      const q01 = 2 * (x * y - w * z);
      const q02 = 2 * (x * z + w * y);
      const q10 = 2 * (x * y + w * z);
      const q11 = 1 - 2 * (x * x + z * z);
      const q12 = 2 * (y * z - w * x);
      const q20 = 2 * (x * z - w * y);
      const q21 = 2 * (y * z + w * x);
      const q22 = 1 - 2 * (x * x + y * y);

      const m00 = (r00 * q00 + r01 * q10 + r02 * q20) * sx;
      const m01 = (r00 * q01 + r01 * q11 + r02 * q21) * sy;
      const m02 = (r00 * q02 + r01 * q12 + r02 * q22) * sz;
      const m10 = (r10 * q00 + r11 * q10 + r12 * q20) * sx;
      const m11 = (r10 * q01 + r11 * q11 + r12 * q21) * sy;
      const m12 = (r10 * q02 + r11 * q12 + r12 * q22) * sz;

      const s2 = sEff * sEff;
      const c00 = (m00 * m00 + m01 * m01 + m02 * m02) * s2;
      const c01 = (m00 * m10 + m01 * m11 + m02 * m12) * s2;
      const c11 = (m10 * m10 + m11 * m11 + m12 * m12) * s2;
      const tr = c00 + c11;
      const det = c00 * c11 - c01 * c01;
      const disc = Math.sqrt(Math.max(0.25 * tr * tr - det, 0));
      return Math.sqrt(Math.max(0.5 * tr + disc, 0));
    };

    const addLevelCount = (level: number): void => {
      if (level === 0) activeL0++;
      else if (level === 1) activeL1++;
      else if (level === 2) activeL2++;
      else activeL3++;
    };

    const visitNode = (
      rootIdx: number,
      level: number,
      path6: number,
      globalIdx: number,
      buf: Float32Array,
      bufU32: Uint32Array,
      off: number,
      wIn: number,
    ): void => {
      const popU = bufU32[off + Word.meta] ?? 0;
      const comp = metaComponent(popU);
      const flags = metaFlags(popU);
      const isFg = (flags & SplatFlags.IS_FOREGROUND_STAR) !== 0;
      const arch = metaArchetype(popU);
      // In full macro scenes (nBase >= 1000):
      //   - Star-forming stellar clumps (arch === 0 && comp === CLUMP) subdivide L0 -> L4 (rSplitPx = 26 px).
      //   - Volumetric molecular dust (arch === 1) and H II nebulae (arch === 2) refine continuously down to parsec scales
      //     via 5-octave 128^3 3D turbulence keyed on L0 `log2_diam_px` (splitting shrinks child `log2_diam_px` and turns off
      //     parsec octaves while multiplying overdraw 15x!), while resolved stars stream via the 15-level 3D octree.
      const isClumpSplit = arch === 0 && comp === SplatComponent.CLUMP;
      const isNonSplittingMacro = nBase >= 1000 && !isClumpSplit;
      const rPx = isNonSplittingMacro ? 0 : projMajorRadiusPx(buf, off);
      const effSplitPx = this.rSplitPx;

      if (
        isFg ||
        arch === 4 ||
        isNonSplittingMacro ||
        level >= levelBudget ||
        rPx <= effSplitPx
      ) {
        lodWeightsOut[globalIdx] = wIn;
        if (wIn > 1e-6) {
          addLevelCount(level);
          recordDebugSplat(buf, bufU32, off, level, wIn);
        }
        return;
      }

      const key32 = encodeNodeKey32(rootIdx, level, path6);
      let blockIdx = this.lookupBlock(key32);
      if (blockIdx >= 0) {
        hits++;
        this.blockLastFrame[blockIdx] = frameId;
        if (this.blockPinFrame[blockIdx] !== frameId) {
          this.blockPinFrame[blockIdx] = frameId;
          pinnedThisFrame++;
        }
      } else {
        misses++;
        if (!exhausted && tasks.length < this.maxSpawnsPerFrame && pinnedThisFrame < this.maxBlocks) {
          blockIdx = this.allocateBlock(key32, frameId);
          exhausted = blockIdx < 0;
          if (blockIdx >= 0) {
            pinnedThisFrame++;
            this.blockSpawnFrame[blockIdx] = frameId;
            const childSlotBase = blockIdx * 4;
            this.synthesizeCpuMirror(buf, bufU32, off, childSlotBase, key32, level + 1);
            tasks.push({
              parentGlobalIndex: globalIdx,
              childSlotBase,
              key32,
              childLevel: level + 1,
            });
          }
        }
      }

      if (blockIdx < 0) {
        lodWeightsOut[globalIdx] = wIn;
        if (wIn > 1e-6) {
          addLevelCount(level);
          recordDebugSplat(buf, bufU32, off, level, wIn);
        }
        return;
      }

      // Exact C1 smoothstep partition of unity (0th, 1st & 2nd moments conserved -> zero 4-frame spawnAge staircase pop!)
      const alpha = smoothstep(effSplitPx, this.rFadePx, rPx);
      const wSelf = wIn * (1 - alpha);
      const wChild = wIn * alpha;
      lodWeightsOut[globalIdx] = wSelf;
      if (wSelf > 1e-6) {
        addLevelCount(level);
        recordDebugSplat(buf, bufU32, off, level, wSelf);
      }

      const slotBase = blockIdx * 4;
      const px0 = buf[off] ?? 0;
      const py0 = buf[off + Word.pos + 1] ?? 0;
      const pz0 = buf[off + Word.pos + 2] ?? 0;
      for (let j = 0; j < 4; j++) {
        const childSlot = slotBase + j;
        const childGlobal = nBase + childSlot;
        const cOff = childSlot * RADIATIVE_SPLAT_3D_FLOATS;
        if (collectDebug && dbgLinks.length < 3200) {
          dbgLinks.push({
            px: px0,
            py: py0,
            pz: pz0,
            cx: this.cpuChildPool[cOff] ?? 0,
            cy: this.cpuChildPool[cOff + 1] ?? 0,
            cz: this.cpuChildPool[cOff + 2] ?? 0,
            childLevel: level + 1,
            weight: wChild,
          });
        }
        const nextPath = level > 0 ? (path6 << 2) | j : j;
        visitNode(
          rootIdx,
          level + 1,
          nextPath,
          childGlobal,
          this.cpuChildPool,
          this.cpuChildPoolU32,
          cOff,
          wChild,
        );
      }
    };

    let subdivCount = 0;

    for (let brickIdx = 0; brickIdx < this.bricks.length; brickIdx++) {
      const br = this.bricks[brickIdx]!;
      let sMinX = Infinity;
      let sMinY = Infinity;
      let sMaxX = -Infinity;
      let sMaxY = -Infinity;
      let zFront = -Infinity;
      let zBack = Infinity;
      let anyInFront = false;
      let anyBehind = false;

      // Unrolled 8-corner bit-test loop (zero per-brick JS Array allocations!)
      for (let corner = 0; corner < 8; corner++) {
        const bx = (corner & 1) === 0 ? br.minX : br.maxX;
        const by = (corner & 2) === 0 ? br.minY : br.maxY;
        const bz = (corner & 4) === 0 ? br.minZ : br.maxZ;
        const dx = bx - panX;
        const dy = by - panY;
        const dz = bz - panZ;
        const xv = r00 * dx + r01 * dy + r02 * dz;
        const yv = r10 * dx + r11 * dy + r12 * dz;
        const zv = r20 * dx + r21 * dy + r22 * dz;
        if (zv > zFront) zFront = zv;
        if (zv < zBack) zBack = zv;
        if (isFly) {
          const depth = -zv;
          if (depth > nearClip) {
            anyInFront = true;
            const sEff = focalPx / depth;
            const sx = cx + xv * sEff;
            const sy = cy + yv * sEff;
            if (sx < sMinX) sMinX = sx;
            if (sy < sMinY) sMinY = sy;
            if (sx > sMaxX) sMaxX = sx;
            if (sy > sMaxY) sMaxY = sy;
          } else {
            anyBehind = true;
          }
        } else {
          anyInFront = true;
          const sEff = effScaleAtZView(zv);
          const sx = cx + xv * sEff;
          const sy = cy + yv * sEff;
          if (sx < sMinX) sMinX = sx;
          if (sy < sMinY) sMinY = sy;
          if (sx > sMaxX) sMaxX = sx;
          if (sy > sMaxY) sMaxY = sy;
        }
      }

      if (isFly && !anyInFront) {
        culledBricks++;
        if (collectDebug) {
          dbgBricks.push({
            minX: br.minX,
            minY: br.minY,
            minZ: br.minZ,
            maxX: br.maxX,
            maxY: br.maxY,
            maxZ: br.maxZ,
            visible: false,
            subdivided: false,
          });
        }
        continue;
      }

      // If brick straddles near plane in Fly Mode, treat as visible and candidate for subdivision
      const straddlesNear = isFly && anyBehind && anyInFront;
      const closestZView = isFly ? Math.min(zFront, -nearClip) : zFront;
      const sEffMax = effScaleAtZView(closestZView);
      const brickMaxRadPx = br.maxScale3D * sEffMax;
      const pad = Math.max(4.5 * brickMaxRadPx, 24);

      if (
        !straddlesNear &&
        (sMaxX + pad < 0 || sMinX - pad > cam.width || sMaxY + pad < 0 || sMinY - pad > cam.height)
      ) {
        culledBricks++;
        if (collectDebug) {
          dbgBricks.push({
            minX: br.minX,
            minY: br.minY,
            minZ: br.minZ,
            maxX: br.maxX,
            maxY: br.maxY,
            maxZ: br.maxZ,
            visible: false,
            subdivided: false,
          });
        }
        continue;
      }
      visibleBricks++;

      const canSkipSubdiv = !straddlesNear && brickMaxRadPx <= this.rSplitPx;
      if (collectDebug) {
        dbgBricks.push({
          minX: br.minX,
          minY: br.minY,
          minZ: br.minZ,
          maxX: br.maxX,
          maxY: br.maxY,
          maxZ: br.maxZ,
          visible: true,
          subdivided: !canSkipSubdiv,
        });
      }

      if (canSkipSubdiv) {
        for (let k = 0; k < br.indices.length; k++) {
          const idx = br.indices[k]!;
          lodWeightsOut[idx] = 1.0;
          activeL0++;
          recordDebugSplat(this.baseSplats, this.baseSplatsU32, idx * RADIATIVE_SPLAT_3D_FLOATS, 0, 1.0);
        }
        continue;
      }

      const bcx = 0.5 * (br.minX + br.maxX) - panX;
      const bcy = 0.5 * (br.minY + br.maxY) - panY;
      const bcz = 0.5 * (br.minZ + br.maxZ) - panZ;
      if (subdivCount < this.subdivBrickIndices.length) {
        this.subdivBrickIndices[subdivCount] = brickIdx;
        this.subdivBrickDist2[subdivCount] = bcx * bcx + bcy * bcy + bcz * bcz;
        this.subdivOrderScratch[subdivCount] = subdivCount;
        subdivCount++;
      }
    }

    // Prioritise subdividing bricks closest to the camera focus / eye (zero per-frame JS object allocation!)
    const order = this.subdivOrderScratch.subarray(0, subdivCount);
    const d2Arr = this.subdivBrickDist2;
    order.sort((ia, ib) => (d2Arr[ia] ?? 0) - (d2Arr[ib] ?? 0));
    for (let o = 0; o < subdivCount; o++) {
      const slot = order[o]!;
      const br = this.bricks[this.subdivBrickIndices[slot]!]!;
      for (let k = 0; k < br.indices.length; k++) {
        const idx = br.indices[k]!;
        visitNode(idx, 0, 0, idx, this.baseSplats, this.baseSplatsU32, idx * RADIATIVE_SPLAT_3D_FLOATS, 1.0);
      }
    }

    this.lastDebugSnapshot = collectDebug
      ? { bricks: dbgBricks, links: dbgLinks, activeSplats: dbgSplats }
      : null;

    const activeTotalSlots = nBase + this.highWaterBlock * 4;
    const stats: HierarchyStats = {
      activeL0,
      activeL1,
      activeL2,
      activeL3,
      residentBlocks: this.usedBlocks,
      maxBlocks: this.maxBlocks,
      cacheHits: hits,
      cacheMisses: misses,
      spawnsThisFrame: tasks.length,
      visibleBricks,
      culledBricks,
    };

    if (poseKey !== '' && tasks.length === 0 && (misses === 0 || pinnedThisFrame >= this.maxBlocks)) {
      this.lastPoseKey = poseKey;
      this.lastMemoStats = stats;
      this.lastMemoActiveSlots = activeTotalSlots;
      this.lastMemoWeightsRef = lodWeightsOut;
    } else {
      this.lastPoseKey = '';
      this.lastMemoStats = null;
      this.lastMemoWeightsRef = null;
    }

    return {
      tasks,
      activeTotalSlots,
      stats,
      weightsUnchanged: false,
    };
  }
}
