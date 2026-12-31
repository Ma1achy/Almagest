// source: trace.wgsl typed GPU buffer layout and 2-level BVH packer
import type { LaidCopy, LaidMesh } from '../../../../../src/makers/shared/laid/scene';
import { type Affine, type Vector3, cross, len, mad, smooth, sub, transformPoint, unit } from '../../../../../src/makers/life/flora/growth/kit';
import type { ReefPicturePacket } from '../../../../../src/makers/life/reef/picture';
import type { ReefRenderHints } from '../../../../../src/makers/life/reef/views';
import { BANDS, LAM, band, bandToLinearRgbMatrix, flat, radianceToLinearRgb, record, waterOpticsByBand } from '../../../../../src/makers/life/reef/stuff';

export const REEF_FRAME_WORDS = 256;
export const BVH_NODE_WORDS = 8;
export const REEF_INSTANCE_WORDS = 28;
export const REEF_VERTEX_WORDS = 12;
export const REEF_TRI_WORDS = 4;
export const REEF_MATERIAL_WORDS = 104;
export const EMPTY_BVH_ROOT = 0xffffffff;

export const REEF_FRAME_FIELDS = {
  eyeTanX: 0,
  fwdTanY: 4,
  rightWidth: 8,
  upHeight: 12,
  cameraLens: 16,
  sunDay: 20,
  waterOptics: 24,
  foamBox: 28,
  foamExtra: 32,
  counts: 36,
  sceneCounts: 40,
  flags: 44,
  kWater: 48,
  bWater: 64,
  sunSurface: 80,
  lampSpec: 96,
  filterSpec: 112,
  bandToR: 128,
  bandToG: 144,
  bandToB: 160,
  lamps: 176,
  smokeVols: 192,
} as const;

export interface ReefTraceOptions {
  readonly widthPx: number;
  readonly heightPx: number;
  readonly spp?: number;
  readonly maxBounces?: number;
  readonly seed?: number;
  readonly volSteps?: number;
}

export interface PackedReefGeometry {
  readonly tlasNodes: Uint32Array;
  readonly tlasRoot: number;
  readonly instances: Uint32Array;
  readonly blasNodes: Uint32Array;
  readonly verts: Float32Array;
  readonly tris: Uint32Array;
  readonly totalVerts: number;
  readonly totalTris: number;
  readonly copyCount: number;
}

export interface PackedReefGpuBuffers {
  readonly frame: Uint32Array;
  readonly tlasNodes: Uint32Array;
  readonly instances: Uint32Array;
  readonly blasNodes: Uint32Array;
  readonly verts: Float32Array;
  readonly tris: Uint32Array;
  readonly mats: Float32Array;
  readonly smokeDens: Float32Array;
  readonly outRgb: Float32Array;
  readonly bindings: readonly (Uint32Array | Float32Array)[];
  readonly cardRgb: readonly [number, number, number];
  readonly geometry: PackedReefGeometry;
}

interface BvhItem {
  readonly minX: number;
  readonly minY: number;
  readonly minZ: number;
  readonly maxX: number;
  readonly maxY: number;
  readonly maxZ: number;
  readonly cx: number;
  readonly cy: number;
  readonly cz: number;
  readonly index: number;
}

interface BuiltBvh {
  readonly buf: ArrayBuffer;
  readonly nodeCount: number;
  readonly order: Uint32Array;
  readonly root: number;
}

function buildBvh(items: readonly BvhItem[], maxLeaf = 4): BuiltBvh {
  const n = items.length;
  if (n === 0) {
    return { buf: new ArrayBuffer(BVH_NODE_WORDS * 4), nodeCount: 1, order: new Uint32Array(0), root: EMPTY_BVH_ROOT };
  }
  const idx = new Uint32Array(n);
  for (let i = 0; i < n; i++) idx[i] = i;
  let capNodes = Math.max(4, 2 * n + 2);
  let buf = new ArrayBuffer(capNodes * BVH_NODE_WORDS * 4);
  let f32 = new Float32Array(buf);
  let u32 = new Uint32Array(buf);
  let i32 = new Int32Array(buf);
  let nodeCount = 0;

  const allocNode = (): number => {
    const id = nodeCount++;
    if (nodeCount > capNodes) {
      capNodes *= 2;
      const nextBuf = new ArrayBuffer(capNodes * BVH_NODE_WORDS * 4);
      new Uint32Array(nextBuf).set(u32);
      buf = nextBuf;
      f32 = new Float32Array(buf);
      u32 = new Uint32Array(buf);
      i32 = new Int32Array(buf);
    }
    return id;
  };

  const buildRange = (start: number, count: number, depth: number): number => {
    const nodeId = allocNode();
    let minX = 1e20, minY = 1e20, minZ = 1e20;
    let maxX = -1e20, maxY = -1e20, maxZ = -1e20;
    let cMinX = 1e20, cMinY = 1e20, cMinZ = 1e20;
    let cMaxX = -1e20, cMaxY = -1e20, cMaxZ = -1e20;
    for (let i = start; i < start + count; i++) {
      const it = items[idx[i]!]!;
      if (it.minX < minX) minX = it.minX;
      if (it.minY < minY) minY = it.minY;
      if (it.minZ < minZ) minZ = it.minZ;
      if (it.maxX > maxX) maxX = it.maxX;
      if (it.maxY > maxY) maxY = it.maxY;
      if (it.maxZ > maxZ) maxZ = it.maxZ;
      if (it.cx < cMinX) cMinX = it.cx;
      if (it.cy < cMinY) cMinY = it.cy;
      if (it.cz < cMinZ) cMinZ = it.cz;
      if (it.cx > cMaxX) cMaxX = it.cx;
      if (it.cy > cMaxY) cMaxY = it.cy;
      if (it.cz > cMaxZ) cMaxZ = it.cz;
    }
    const nb = nodeId * BVH_NODE_WORDS;
    f32[nb + 0] = minX - 1e-4;
    f32[nb + 1] = minY - 1e-4;
    f32[nb + 2] = minZ - 1e-4;
    f32[nb + 4] = maxX + 1e-4;
    f32[nb + 5] = maxY + 1e-4;
    f32[nb + 6] = maxZ + 1e-4;

    if (count <= maxLeaf || depth >= 42) {
      u32[nb + 3] = start >>> 0;
      i32[nb + 7] = count | 0;
      return nodeId;
    }

    const ex = cMaxX - cMinX;
    const ey = cMaxY - cMinY;
    const ez = cMaxZ - cMinZ;
    let axis = 0;
    let span = ex;
    if (ey > span) { axis = 1; span = ey; }
    if (ez > span) { axis = 2; span = ez; }

    let split = start + (count >> 1);
    if (span > 1e-7) {
      const bins = 8;
      const bCount = new Int32Array(bins);
      const bMinX = new Float64Array(bins).fill(1e20);
      const bMinY = new Float64Array(bins).fill(1e20);
      const bMinZ = new Float64Array(bins).fill(1e20);
      const bMaxX = new Float64Array(bins).fill(-1e20);
      const bMaxY = new Float64Array(bins).fill(-1e20);
      const bMaxZ = new Float64Array(bins).fill(-1e20);
      const cMin = axis === 0 ? cMinX : axis === 1 ? cMinY : cMinZ;
      const scaleB = bins / span;
      for (let i = start; i < start + count; i++) {
        const it = items[idx[i]!]!;
        const c = axis === 0 ? it.cx : axis === 1 ? it.cy : it.cz;
        const b = Math.min(bins - 1, Math.max(0, Math.floor((c - cMin) * scaleB)));
        bCount[b]!++;
        if (it.minX < bMinX[b]!) bMinX[b] = it.minX;
        if (it.minY < bMinY[b]!) bMinY[b] = it.minY;
        if (it.minZ < bMinZ[b]!) bMinZ[b] = it.minZ;
        if (it.maxX > bMaxX[b]!) bMaxX[b] = it.maxX;
        if (it.maxY > bMaxY[b]!) bMaxY[b] = it.maxY;
        if (it.maxZ > bMaxZ[b]!) bMaxZ[b] = it.maxZ;
      }
      const leftArea = new Float64Array(bins - 1);
      const leftCnt = new Int32Array(bins - 1);
      let lMinX = 1e20, lMinY = 1e20, lMinZ = 1e20, lMaxX = -1e20, lMaxY = -1e20, lMaxZ = -1e20, lc = 0;
      for (let b = 0; b < bins - 1; b++) {
        lc += bCount[b]!;
        leftCnt[b] = lc;
        if (bCount[b]! > 0) {
          lMinX = Math.min(lMinX, bMinX[b]!); lMinY = Math.min(lMinY, bMinY[b]!); lMinZ = Math.min(lMinZ, bMinZ[b]!);
          lMaxX = Math.max(lMaxX, bMaxX[b]!); lMaxY = Math.max(lMaxY, bMaxY[b]!); lMaxZ = Math.max(lMaxZ, bMaxZ[b]!);
          const dx = lMaxX - lMinX, dy = lMaxY - lMinY, dz = lMaxZ - lMinZ;
          leftArea[b] = dx * dy + dy * dz + dz * dx;
        }
      }
      let bestCost = 1e30;
      let bestBin = -1;
      let rMinX = 1e20, rMinY = 1e20, rMinZ = 1e20, rMaxX = -1e20, rMaxY = -1e20, rMaxZ = -1e20, rc = 0;
      for (let b = bins - 1; b > 0; b--) {
        rc += bCount[b]!;
        if (bCount[b]! > 0) {
          rMinX = Math.min(rMinX, bMinX[b]!); rMinY = Math.min(rMinY, bMinY[b]!); rMinZ = Math.min(rMinZ, bMinZ[b]!);
          rMaxX = Math.max(rMaxX, bMaxX[b]!); rMaxY = Math.max(rMaxY, bMaxY[b]!); rMaxZ = Math.max(rMaxZ, bMaxZ[b]!);
        }
        const lcAt = leftCnt[b - 1]!;
        if (lcAt === 0 || rc === 0) continue;
        const dx = rMaxX - rMinX, dy = rMaxY - rMinY, dz = rMaxZ - rMinZ;
        const rArea = dx * dy + dy * dz + dz * dx;
        const cost = lcAt * leftArea[b - 1]! + rc * rArea;
        if (cost < bestCost) {
          bestCost = cost;
          bestBin = b;
        }
      }
      if (bestBin > 0) {
        const splitPos = cMin + (bestBin / bins) * span;
        let lo = start;
        let hi = start + count - 1;
        while (lo <= hi) {
          const it = items[idx[lo]!]!;
          const c = axis === 0 ? it.cx : axis === 1 ? it.cy : it.cz;
          if (c < splitPos) lo++;
          else {
            const tmp = idx[lo]!;
            idx[lo] = idx[hi]!;
            idx[hi] = tmp;
            hi--;
          }
        }
        if (lo > start && lo < start + count) split = lo;
      }
    }

    const leftId = buildRange(start, split - start, depth + 1);
    const rightId = buildRange(split, start + count - split, depth + 1);
    u32[nb + 3] = leftId >>> 0;
    i32[nb + 7] = -(rightId | 0);
    return nodeId;
  };

  const root = buildRange(0, n, 0);
  const order = new Uint32Array(n);
  for (let i = 0; i < n; i++) order[i] = items[idx[i]!]!.index;
  return { buf: buf.slice(0, nodeCount * BVH_NODE_WORDS * 4), nodeCount, order, root };
}

function invertAffine3x4(m: readonly number[]): number[] {
  const a00 = m[0]!, a01 = m[1]!, a02 = m[2]!, tx = m[3]!;
  const a10 = m[4]!, a11 = m[5]!, a12 = m[6]!, ty = m[7]!;
  const a20 = m[8]!, a21 = m[9]!, a22 = m[10]!, tz = m[11]!;
  const c00 = a11 * a22 - a12 * a21;
  const c01 = a12 * a20 - a10 * a22;
  const c02 = a10 * a21 - a11 * a20;
  const det = a00 * c00 + a01 * c01 + a02 * c02;
  const invDet = Math.abs(det) > 1e-12 ? 1 / det : 1;
  const r00 = c00 * invDet;
  const r01 = (a02 * a21 - a01 * a22) * invDet;
  const r02 = (a01 * a12 - a02 * a11) * invDet;
  const r10 = c01 * invDet;
  const r11 = (a00 * a22 - a02 * a20) * invDet;
  const r12 = (a02 * a10 - a00 * a12) * invDet;
  const r20 = c02 * invDet;
  const r21 = (a01 * a20 - a00 * a21) * invDet;
  const r22 = (a00 * a11 - a01 * a10) * invDet;
  return [
    r00, r01, r02, -(r00 * tx + r01 * ty + r02 * tz),
    r10, r11, r12, -(r10 * tx + r11 * ty + r12 * tz),
    r20, r21, r22, -(r20 * tx + r21 * ty + r22 * tz),
  ];
}

const GEOM_CACHE = new WeakMap<Iterable<LaidCopy>, PackedReefGeometry>();

export function packReefGeometry(meshes: readonly LaidMesh[], copies: Iterable<LaidCopy>): PackedReefGeometry {
  const cached = GEOM_CACHE.get(copies);
  if (cached) return cached;

  const copyList: LaidCopy[] = [];
  const usedMesh = new Uint8Array(meshes.length);
  for (const copy of copies) {
    if (copy.mesh >= 0 && copy.mesh < meshes.length) {
      usedMesh[copy.mesh] = 1;
      copyList.push(copy);
    }
  }

  const meshBlasRoots: number[] = new Array(meshes.length).fill(-1);
  const meshLocalBounds: ({ readonly min: Vector3; readonly max: Vector3 } | null)[] = new Array(meshes.length).fill(null);

  let totalVerts = 0;
  let totalTris = 0;
  for (let mi = 0; mi < meshes.length; mi++) {
    if (!usedMesh[mi]) continue;
    const m = meshes[mi]!;
    if (m.triangles === 0) continue;
    totalVerts += m.corners;
    totalTris += m.triangles;
  }

  const verts = new Float32Array(Math.max(REEF_VERTEX_WORDS, totalVerts * REEF_VERTEX_WORDS));
  let blasCapNodes = Math.max(8, Math.ceil(totalTris * 0.8));
  let blasBuf = new ArrayBuffer(blasCapNodes * BVH_NODE_WORDS * 4);
  let blasU32 = new Uint32Array(blasBuf);
  let blasI32 = new Int32Array(blasBuf);
  let blasNodeCursor = 0;
  const tris = new Uint32Array(Math.max(REEF_TRI_WORDS, totalTris * REEF_TRI_WORDS));
  let vertCursor = 0;
  let triCursor = 0;

  for (let mi = 0; mi < meshes.length; mi++) {
    if (!usedMesh[mi]) continue;
    const m = meshes[mi]!;
    if (m.triangles === 0) continue;
    const vOff = vertCursor;
    vertCursor += m.corners;
    for (let vi = 0; vi < m.corners; vi++) {
      const dst = (vOff + vi) * REEF_VERTEX_WORDS;
      verts[dst + 0] = m.p[3 * vi]!;
      verts[dst + 1] = m.p[3 * vi + 1]!;
      verts[dst + 2] = m.p[3 * vi + 2]!;
      verts[dst + 3] = m.n[3 * vi]!;
      verts[dst + 4] = m.n[3 * vi + 1]!;
      verts[dst + 5] = m.n[3 * vi + 2]!;
      verts[dst + 6] = m.t[3 * vi]!;
      verts[dst + 7] = m.t[3 * vi + 1]!;
      verts[dst + 8] = m.c[3 * vi]!;
      verts[dst + 9] = m.c[3 * vi + 1]!;
      verts[dst + 10] = m.c[3 * vi + 2]!;
      verts[dst + 11] = m.t[3 * vi + 2] ?? 1;
    }

    const triItems: BvhItem[] = new Array(m.triangles);
    let mMinX = 1e20, mMinY = 1e20, mMinZ = 1e20;
    let mMaxX = -1e20, mMaxY = -1e20, mMaxZ = -1e20;
    for (let t = 0; t < m.triangles; t++) {
      const a = m.f[3 * t]!;
      const b = m.f[3 * t + 1]!;
      const c = m.f[3 * t + 2]!;
      const ax = m.p[3 * a]!, ay = m.p[3 * a + 1]!, az = m.p[3 * a + 2]!;
      const bx = m.p[3 * b]!, by = m.p[3 * b + 1]!, bz = m.p[3 * b + 2]!;
      const cx = m.p[3 * c]!, cy = m.p[3 * c + 1]!, cz = m.p[3 * c + 2]!;
      const minX = Math.min(ax, bx, cx), minY = Math.min(ay, by, cy), minZ = Math.min(az, bz, cz);
      const maxX = Math.max(ax, bx, cx), maxY = Math.max(ay, by, cy), maxZ = Math.max(az, bz, cz);
      if (minX < mMinX) mMinX = minX;
      if (minY < mMinY) mMinY = minY;
      if (minZ < mMinZ) mMinZ = minZ;
      if (maxX > mMaxX) mMaxX = maxX;
      if (maxY > mMaxY) mMaxY = maxY;
      if (maxZ > mMaxZ) mMaxZ = maxZ;
      triItems[t] = {
        minX, minY, minZ, maxX, maxY, maxZ,
        cx: (ax + bx + cx) / 3, cy: (ay + by + cy) / 3, cz: (az + bz + cz) / 3,
        index: t,
      };
    }

    const blas = buildBvh(triItems, 8);
    const nodeOffset = blasNodeCursor;
    const triOffset = triCursor;
    const needNodes = blasNodeCursor + blas.nodeCount;
    if (needNodes > blasCapNodes) {
      while (blasCapNodes < needNodes) blasCapNodes *= 2;
      const grown = new ArrayBuffer(blasCapNodes * BVH_NODE_WORDS * 4);
      new Uint32Array(grown).set(blasU32.subarray(0, blasNodeCursor * BVH_NODE_WORDS));
      blasBuf = grown;
      blasU32 = new Uint32Array(blasBuf);
      blasI32 = new Int32Array(blasBuf);
    }

    const srcU32 = new Uint32Array(blas.buf);
    const srcI32 = new Int32Array(blas.buf);
    for (let ni = 0; ni < blas.nodeCount; ni++) {
      const sOff = ni * BVH_NODE_WORDS;
      const dOff = (blasNodeCursor + ni) * BVH_NODE_WORDS;
      blasU32[dOff + 0] = srcU32[sOff + 0]!;
      blasU32[dOff + 1] = srcU32[sOff + 1]!;
      blasU32[dOff + 2] = srcU32[sOff + 2]!;
      blasU32[dOff + 4] = srcU32[sOff + 4]!;
      blasU32[dOff + 5] = srcU32[sOff + 5]!;
      blasU32[dOff + 6] = srcU32[sOff + 6]!;
      const meta = srcI32[sOff + 7]!;
      if (meta > 0) {
        blasU32[dOff + 3] = (srcU32[sOff + 3]! + triOffset) >>> 0;
        blasI32[dOff + 7] = meta;
      } else {
        blasU32[dOff + 3] = (srcU32[sOff + 3]! + nodeOffset) >>> 0;
        blasI32[dOff + 7] = -((Math.abs(meta) + nodeOffset) | 0);
      }
    }
    blasNodeCursor = needNodes;

    for (let k = 0; k < blas.order.length; k++) {
      const origT = blas.order[k]!;
      const dst = (triOffset + k) * REEF_TRI_WORDS;
      tris[dst + 0] = (vOff + m.f[3 * origT]!) >>> 0;
      tris[dst + 1] = (vOff + m.f[3 * origT + 1]!) >>> 0;
      tris[dst + 2] = (vOff + m.f[3 * origT + 2]!) >>> 0;
      tris[dst + 3] = m.m[origT]! >>> 0;
    }
    triCursor += m.triangles;
    meshBlasRoots[mi] = nodeOffset + blas.root;
    meshLocalBounds[mi] = { min: [mMinX, mMinY, mMinZ], max: [mMaxX, mMaxY, mMaxZ] };
  }

  const blasNodes = blasNodeCursor > 0
    ? new Uint32Array(blasBuf, 0, blasNodeCursor * BVH_NODE_WORDS)
    : new Uint32Array(BVH_NODE_WORDS);

  const validCopies: { readonly copy: LaidCopy; readonly blasRoot: number }[] = [];
  const tlasItems: BvhItem[] = [];
  for (const copy of copyList) {
    const blasRoot = meshBlasRoots[copy.mesh] ?? -1;
    const lb = meshLocalBounds[copy.mesh];
    if (blasRoot < 0 || !lb) continue;
    const m: Affine = [...copy.m];
    let minX = 1e20, minY = 1e20, minZ = 1e20;
    let maxX = -1e20, maxY = -1e20, maxZ = -1e20;
    for (let c = 0; c < 8; c++) {
      const p = transformPoint(m, [
        c & 1 ? lb.max[0] : lb.min[0],
        c & 2 ? lb.max[1] : lb.min[1],
        c & 4 ? lb.max[2] : lb.min[2],
      ]);
      if (p[0] < minX) minX = p[0];
      if (p[1] < minY) minY = p[1];
      if (p[2] < minZ) minZ = p[2];
      if (p[0] > maxX) maxX = p[0];
      if (p[1] > maxY) maxY = p[1];
      if (p[2] > maxZ) maxZ = p[2];
    }
    const idx = validCopies.length;
    validCopies.push({ copy, blasRoot });
    tlasItems.push({
      minX, minY, minZ, maxX, maxY, maxZ,
      cx: 0.5 * (minX + maxX), cy: 0.5 * (minY + maxY), cz: 0.5 * (minZ + maxZ),
      index: idx,
    });
  }

  const tlas = buildBvh(tlasItems, 2);
  const instBuf = new ArrayBuffer(Math.max(1, validCopies.length) * REEF_INSTANCE_WORDS * 4);
  const instF32 = new Float32Array(instBuf);
  const instU32 = new Uint32Array(instBuf);
  for (let k = 0; k < tlas.order.length; k++) {
    const entry = validCopies[tlas.order[k]!]!;
    const fwd = entry.copy.m;
    const inv = invertAffine3x4(fwd);
    const base = k * REEF_INSTANCE_WORDS;
    for (let j = 0; j < 12; j++) instF32[base + j] = inv[j]!;
    for (let j = 0; j < 12; j++) instF32[base + 12 + j] = fwd[j]!;
    instF32[base + 24] = entry.copy.tint[0];
    instF32[base + 25] = entry.copy.tint[1];
    instF32[base + 26] = entry.copy.tint[2];
    instU32[base + 27] = entry.blasRoot >>> 0;
  }

  const packed: PackedReefGeometry = {
    tlasNodes: new Uint32Array(tlas.buf),
    tlasRoot: tlas.root,
    instances: instU32,
    blasNodes,
    verts,
    tris,
    totalVerts,
    totalTris,
    copyCount: validCopies.length,
  };
  GEOM_CACHE.set(copies, packed);
  return packed;
}

export function packReefGpuBuffers(
  packet: ReefPicturePacket,
  camera: { readonly eye: Vector3; readonly look: Vector3; readonly fovDeg: number },
  hints: ReefRenderHints,
  options: ReefTraceOptions,
): PackedReefGpuBuffers {
  const width = Math.max(16, Math.round(options.widthPx));
  const height = Math.max(16, Math.round(options.heightPx));
  const spp = Math.max(1, Math.round(options.spp ?? 12));
  const maxBounces = Math.max(1, Math.round(options.maxBounces ?? 3));
  const volSteps = Math.max(0, Math.round(options.volSteps ?? 6));

  const geometry = packReefGeometry(packet.surfaces.meshes, packet.surfaces.copies);

  const matCount = Math.max(1, packet.stuffs.length);
  const mats = new Float32Array(matCount * REEF_MATERIAL_WORDS);
  for (let i = 0; i < packet.stuffs.length; i++) {
    mats.set(record(packet.stuffs[i]!.s), i * REEF_MATERIAL_WORDS);
  }

  const smokeVols = packet.volumes.filter(v => v.kind === 'vent-smoke').slice(0, 4);
  const totalSmokeLen = smokeVols.reduce((acc, v) => acc + v.density.length, 0);
  const smokeDens = new Float32Array(Math.max(1, totalSmokeLen));
  const smokeOffsets: number[] = [];
  let sOff = 0;
  for (const v of smokeVols) {
    smokeOffsets.push(sOff);
    smokeDens.set(v.density, sOff);
    sOff += v.density.length;
  }

  const forward = unit(sub(camera.look, camera.eye));
  const rawRight = cross(forward, [0, 0, 1]);
  const right = len(rawRight) > 1e-4 ? unit(rawRight) : ([1, 0, 0] as Vector3);
  const up = cross(right, forward);
  // source: legacy living-coast/planet-ocean/src/camera.rs horizontal FOV convention
  const aspect = width / height;
  const tanHalfX = Math.tan((camera.fovDeg * Math.PI) / 360);
  const tanHalfY = tanHalfX / aspect;

  const azRad = (hints.sunAzimuthDeg * Math.PI) / 180;
  const elRad = (hints.sunElevationDeg * Math.PI) / 180;
  const sunDir: Vector3 = unit([
    Math.cos(elRad) * Math.sin(azRad),
    Math.cos(elRad) * Math.cos(azRad),
    Math.sin(elRad),
  ]);

  const { attenuationPerM: kWater, backscatterPerM: bWater } = waterOpticsByBand(
    hints.seaKdPerM,
    hints.seaSilt,
    hints.seaCdom,
  );
  const sunSurface = band(nm => {
    const solar = 1.0 - 0.12 * smooth(590, 700, nm) - 0.14 * smooth(435, 400, nm);
    return hints.dayScale * 5.2 * solar;
  });

  const isVentDark = packet.cover.community === 'hydrothermal-vent' || (hints.warmLamp ?? 0) > 0;
  const isDrifterDark = packet.cover.community === 'pelagic-drifters' || (hints.dayScale < 0.01 && !hints.blueExcitation && !isVentDark);

  // source: royal-blue 450 nm narrowband excitation LED + Schott GG495 long-pass barrier filter; broadband ROV/dive lamps otherwise
  const lampSpec = hints.blueExcitation
    ? band(nm => 22.0 * Math.exp(-(((nm - 450) / 15.5) ** 2)))
    : isVentDark
      ? band(nm => 0.72 + 0.42 * smooth(440, 660, nm))
      : isDrifterDark
        ? band(nm => 0.85 + 0.20 * smooth(440, 660, nm))
        : band(nm => 0.65 + 0.35 * smooth(440, 640, nm));

  // source: Schott GG495 3 mm long-pass yellow barrier filter (>= OD5 below 495 nm, ~1e-5 transmittance at 450 nm)
  const filterSpec = hints.yellowBarrierFilter
    ? band(nm => 1e-5 + 0.99999 * smooth(496, 516, nm))
    : flat(1);

  const proj = bandToLinearRgbMatrix();
  const bandToR = new Float32Array(BANDS);
  const bandToG = new Float32Array(BANDS);
  const bandToB = new Float32Array(BANDS);
  for (let b = 0; b < BANDS; b++) {
    bandToR[b] = proj[b]![0];
    bandToG[b] = proj[b]![1];
    bandToB[b] = proj[b]![2];
  }

  const frameBuf = new ArrayBuffer(REEF_FRAME_WORDS * 4);
  const f = new Float32Array(frameBuf);
  const u = new Uint32Array(frameBuf);

  f[REEF_FRAME_FIELDS.eyeTanX + 0] = camera.eye[0];
  f[REEF_FRAME_FIELDS.eyeTanX + 1] = camera.eye[1];
  f[REEF_FRAME_FIELDS.eyeTanX + 2] = camera.eye[2];
  f[REEF_FRAME_FIELDS.eyeTanX + 3] = tanHalfX;

  f[REEF_FRAME_FIELDS.fwdTanY + 0] = forward[0];
  f[REEF_FRAME_FIELDS.fwdTanY + 1] = forward[1];
  f[REEF_FRAME_FIELDS.fwdTanY + 2] = forward[2];
  f[REEF_FRAME_FIELDS.fwdTanY + 3] = tanHalfY;

  f[REEF_FRAME_FIELDS.rightWidth + 0] = right[0];
  f[REEF_FRAME_FIELDS.rightWidth + 1] = right[1];
  f[REEF_FRAME_FIELDS.rightWidth + 2] = right[2];
  f[REEF_FRAME_FIELDS.rightWidth + 3] = width;

  f[REEF_FRAME_FIELDS.upHeight + 0] = up[0];
  f[REEF_FRAME_FIELDS.upHeight + 1] = up[1];
  f[REEF_FRAME_FIELDS.upHeight + 2] = up[2];
  f[REEF_FRAME_FIELDS.upHeight + 3] = height;

  f[REEF_FRAME_FIELDS.cameraLens + 0] = hints.lensM ?? 0;
  f[REEF_FRAME_FIELDS.cameraLens + 1] = hints.focusM ?? Math.max(0.5, len(sub(camera.look, camera.eye)));
  f[REEF_FRAME_FIELDS.cameraLens + 2] = hints.cardDepthM ?? camera.look[2];
  f[REEF_FRAME_FIELDS.cameraLens + 3] = hints.warmLamp ?? 0;

  f[REEF_FRAME_FIELDS.sunDay + 0] = sunDir[0];
  f[REEF_FRAME_FIELDS.sunDay + 1] = sunDir[1];
  f[REEF_FRAME_FIELDS.sunDay + 2] = sunDir[2];
  f[REEF_FRAME_FIELDS.sunDay + 3] = hints.dayScale;

  f[REEF_FRAME_FIELDS.waterOptics + 0] = hints.seaKdPerM;
  f[REEF_FRAME_FIELDS.waterOptics + 1] = hints.seaSilt;
  f[REEF_FRAME_FIELDS.waterOptics + 2] = hints.seaCdom;
  f[REEF_FRAME_FIELDS.waterOptics + 3] = hints.waveSpeedMS;

  if (packet.surfFoam) {
    f[REEF_FRAME_FIELDS.foamBox + 0] = packet.surfFoam.originM[0];
    f[REEF_FRAME_FIELDS.foamBox + 1] = packet.surfFoam.originM[1];
    f[REEF_FRAME_FIELDS.foamBox + 2] = packet.surfFoam.originM[2];
    f[REEF_FRAME_FIELDS.foamBox + 3] = packet.surfFoam.reachM;
    f[REEF_FRAME_FIELDS.foamExtra + 0] = packet.surfFoam.thicknessM;
  }
  f[REEF_FRAME_FIELDS.foamExtra + 1] = volSteps;

  u[REEF_FRAME_FIELDS.counts + 0] = width >>> 0;
  u[REEF_FRAME_FIELDS.counts + 1] = height >>> 0;
  u[REEF_FRAME_FIELDS.counts + 2] = spp >>> 0;
  u[REEF_FRAME_FIELDS.counts + 3] = (options.seed ?? 1) >>> 0;

  const lamps = hints.lamps.slice(0, 4);
  u[REEF_FRAME_FIELDS.sceneCounts + 0] = geometry.tlasRoot >>> 0;
  u[REEF_FRAME_FIELDS.sceneCounts + 1] = (isDrifterDark ? Math.max(maxBounces, 6) : maxBounces) >>> 0;
  u[REEF_FRAME_FIELDS.sceneCounts + 2] = lamps.length >>> 0;
  u[REEF_FRAME_FIELDS.sceneCounts + 3] = smokeVols.length >>> 0;

  u[REEF_FRAME_FIELDS.flags + 0] = hints.blueExcitation ? 1 : 0;
  u[REEF_FRAME_FIELDS.flags + 1] = hints.yellowBarrierFilter ? 1 : 0;
  u[REEF_FRAME_FIELDS.flags + 2] = hints.infrared800nm ? 1 : 0;
  u[REEF_FRAME_FIELDS.flags + 3] = isDrifterDark ? 1 : 0;

  for (let b = 0; b < BANDS; b++) {
    f[REEF_FRAME_FIELDS.kWater + b] = kWater[b]!;
    f[REEF_FRAME_FIELDS.bWater + b] = bWater[b]!;
    f[REEF_FRAME_FIELDS.sunSurface + b] = sunSurface[b]!;
    f[REEF_FRAME_FIELDS.lampSpec + b] = lampSpec[b]!;
    f[REEF_FRAME_FIELDS.filterSpec + b] = filterSpec[b]!;
    f[REEF_FRAME_FIELDS.bandToR + b] = bandToR[b]!;
    f[REEF_FRAME_FIELDS.bandToG + b] = bandToG[b]!;
    f[REEF_FRAME_FIELDS.bandToB + b] = bandToB[b]!;
  }

  for (let li = 0; li < lamps.length; li++) {
    const l = lamps[li]!;
    const off = l.offsetLocalM;
    const wp = mad(mad(mad(camera.eye, right, off[0]), forward, off[1]), up, off[2]);
    const lb = REEF_FRAME_FIELDS.lamps + li * 4;
    f[lb + 0] = wp[0];
    f[lb + 1] = wp[1];
    f[lb + 2] = wp[2];
    f[lb + 3] = l.powerW;
  }

  for (let vi = 0; vi < smokeVols.length; vi++) {
    const v = smokeVols[vi]!;
    const vb = REEF_FRAME_FIELDS.smokeVols + vi * 16;
    f[vb + 0] = v.originM[0];
    f[vb + 1] = v.originM[1];
    f[vb + 2] = v.originM[2];
    f[vb + 3] = v.attenuationPerM;
    f[vb + 4] = v.lowM[0];
    f[vb + 5] = v.lowM[1];
    f[vb + 6] = v.lowM[2];
    f[vb + 7] = 0;
    f[vb + 8] = v.highM[0];
    f[vb + 9] = v.highM[1];
    f[vb + 10] = v.highM[2];
    f[vb + 11] = 0;
    u[vb + 12] = v.gridSize[0] >>> 0;
    u[vb + 13] = v.gridSize[1] >>> 0;
    u[vb + 14] = v.gridSize[2] >>> 0;
    u[vb + 15] = smokeOffsets[vi]! >>> 0;
  }

  // source: legacy reef-life/develop.py incident underwater white card (direct sun + diffuse sky, or ROV lamp at focus distance)
  const cardRgb: [number, number, number] = hints.whiteBalance <= 0 || hints.blueExcitation || hints.infrared800nm
    ? [0, 0, 0]
    : hints.dayScale > 0.001
      ? hints.cardDepthM === 0
        ? [0, 0, 0]
        : (() => {
            const cardDepthM = Math.max(0.2, -(hints.cardDepthM ?? camera.look[2]));
            const cosSun = Math.max(0.3, sunDir[2]);
            const cardBand = LAM.map((_, b) => {
              const directDown = sunSurface[b]! * Math.exp(-kWater[b]! * cardDepthM / cosSun) * cosSun / Math.PI;
              const skyDown = sunSurface[b]! * Math.exp(-kWater[b]! * cardDepthM * 1.05) * (0.28 + 1.8 * bWater[b]! / Math.max(0.04, kWater[b]!)) * 0.34;
              return (directDown + skyDown) * filterSpec[b]!;
            });
            return radianceToLinearRgb(cardBand);
          })()
      : lamps.length > 0
        ? (() => {
            const targetDistM = Math.max(0.8, hints.focusM ?? len(sub(camera.look, camera.eye)));
            const cardBand = LAM.map((_, b) => lampSpec[b]! * Math.exp(-kWater[b]! * targetDistM * 0.72) * filterSpec[b]!);
            return radianceToLinearRgb(cardBand);
          })()
        : [0, 0, 0];

  const outRgb = new Float32Array(width * height * 4);
  const bindings: readonly (Uint32Array | Float32Array)[] = [
    u,
    geometry.tlasNodes,
    geometry.instances,
    geometry.blasNodes,
    geometry.verts,
    geometry.tris,
    mats,
    smokeDens,
    outRgb,
  ];

  return {
    frame: u,
    tlasNodes: geometry.tlasNodes,
    instances: geometry.instances,
    blasNodes: geometry.blasNodes,
    verts: geometry.verts,
    tris: geometry.tris,
    mats,
    smokeDens,
    outRgb,
    bindings,
    cardRgb,
    geometry,
  };
}
