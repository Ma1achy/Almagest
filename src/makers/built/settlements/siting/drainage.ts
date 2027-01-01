import { hypot, pow } from '../../../../core/math/det';
import { clampUnit, smoothStep, type LocalPoint2, type Metres } from '../units';
import type { RiverStream } from './terrain';

export const NEIGHBOURS_8: readonly (readonly [number, number, number])[] = [
  [1, 0, 1],
  [1, 1, Math.SQRT2],
  [0, 1, 1],
  [-1, 1, Math.SQRT2],
  [-1, 0, 1],
  [-1, -1, Math.SQRT2],
  [0, -1, 1],
  [1, -1, Math.SQRT2],
];

export class MinHeap {
  private keys: Float64Array;
  private values: Int32Array;
  length = 0;
  lastKey = 0;

  constructor(capacity = 4096) {
    this.keys = new Float64Array(capacity);
    this.values = new Int32Array(capacity);
  }

  push(key: number, value: number): void {
    if (this.length === this.keys.length) {
      const nextKeys = new Float64Array(this.length * 2);
      const nextVals = new Int32Array(this.length * 2);
      nextKeys.set(this.keys);
      nextVals.set(this.values);
      this.keys = nextKeys;
      this.values = nextVals;
    }
    let idx = this.length++;
    while (idx > 0) {
      const parent = (idx - 1) >> 1;
      if (this.keys[parent]! <= key) break;
      this.keys[idx] = this.keys[parent]!;
      this.values[idx] = this.values[parent]!;
      idx = parent;
    }
    this.keys[idx] = key;
    this.values[idx] = value;
  }

  pop(): number {
    const topVal = this.values[0]!;
    this.lastKey = this.keys[0]!;
    const key = this.keys[--this.length]!;
    const value = this.values[this.length]!;
    let idx = 0;
    for (;;) {
      let child = 2 * idx + 1;
      if (child >= this.length) break;
      if (child + 1 < this.length && this.keys[child + 1]! < this.keys[child]!) child++;
      if (this.keys[child]! >= key) break;
      this.keys[idx] = this.keys[child]!;
      this.values[idx] = this.values[child]!;
      idx = child;
    }
    this.keys[idx] = key;
    this.values[idx] = value;
    return topVal;
  }
}

export function boxBlur(input: Float32Array, size: number, radius: number): Float32Array {
  const sat = new Float64Array((size + 1) * (size + 1));
  for (let y = 0; y < size; y++) {
    let rowSum = 0;
    for (let x = 0; x < size; x++) {
      rowSum += input[y * size + x]!;
      sat[(y + 1) * (size + 1) + (x + 1)] = sat[y * (size + 1) + (x + 1)]! + rowSum;
    }
  }
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(size, y + radius + 1);
    for (let x = 0; x < size; x++) {
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(size, x + radius + 1);
      const area = (x1 - x0) * (y1 - y0);
      out[y * size + x] =
        (sat[y1 * (size + 1) + x1]! - sat[y0 * (size + 1) + x1]! - sat[y1 * (size + 1) + x0]! + sat[y0 * (size + 1) + x0]!) /
        area;
    }
  }
  return out;
}

export function multiSourceDistance(seedCells: readonly number[], size: number, stepM: Metres): Float32Array {
  const dist = new Float32Array(size * size).fill(Infinity);
  const heap = new MinHeap(Math.max(256, seedCells.length * 2));
  for (const idx of seedCells) {
    dist[idx] = 0;
    heap.push(0, idx);
  }
  while (heap.length) {
    const cur = heap.pop();
    const curDist = heap.lastKey;
    if (curDist > dist[cur]! + 1e-3) continue;
    const cx = cur % size;
    const cy = (cur / size) | 0;
    for (const [dx, dy, mult] of NEIGHBOURS_8) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
      const next = ny * size + nx;
      const cand = curDist + mult * stepM;
      if (cand < dist[next]! - 1e-3) {
        dist[next] = cand;
        heap.push(cand, next);
      }
    }
  }
  return dist;
}

export function traceRegionStreams(
  size: number,
  halfExtentM: Metres,
  stepM: Metres,
  isSea: Uint8Array,
  isFresh: Uint8Array,
  flowDownIndex: Int32Array,
  drainageKm2: Float32Array,
  filledElevationM: Float32Array,
  slopeRatio: Float32Array,
  streamWidthAtCellM: Float32Array,
  crossingWorth: Float32Array,
): RiverStream[] {
  const total = size * size;
  const streams: RiverStream[] = [];
  const hasUpstream = new Uint8Array(total);
  for (let i = 0; i < total; i++) {
    if (!isSea[i] && isFresh[i] && flowDownIndex[i]! >= 0) {
      hasUpstream[flowDownIndex[i]!] = 1;
    }
  }
  const heads: number[] = [];
  for (let i = 0; i < total; i++) {
    if (!isSea[i] && isFresh[i] && !hasUpstream[i]) heads.push(i);
  }
  heads.sort((a, b) => drainageKm2[b]! - drainageKm2[a]! || a - b);

  const traced = new Uint8Array(total);
  for (const head of heads) {
    const cells: number[] = [];
    let cur = head;
    for (let guard = 0; cur >= 0 && guard < total; guard++) {
      cells.push(cur);
      if (!isFresh[cur] || traced[cur]) break;
      traced[cur] = 1;
      cur = flowDownIndex[cur]!;
    }
    if (cells.length < 3) continue;
    const points: LocalPoint2[] = [];
    const widthsM: Metres[] = [];
    const elevations: Metres[] = [];
    let prevElev = Infinity;
    for (const c of cells) {
      const ix = c % size;
      const iy = (c / size) | 0;
      points.push([(ix + 0.5) * stepM - halfExtentM, (iy + 0.5) * stepM - halfExtentM]);
      // source: Leopold & Maddock (1953) hydraulic geometry w ~ a * Q^b approximated via drainage area.
      const widthM = 2.4 * pow(Math.max(0.4, drainageKm2[c]!), 0.42);
      widthsM.push(widthM);
      streamWidthAtCellM[c] = Math.max(streamWidthAtCellM[c]!, widthM);
      const z = Math.min(prevElev, Math.max(0, filledElevationM[c]!));
      prevElev = z;
      elevations.push(z);
    }
    const mouthArea = drainageKm2[cells[Math.max(0, cells.length - 2)]!]!;
    streams.push({
      id: `stream-${streams.length + 1}`,
      points,
      elevationsM: elevations,
      widthsM,
      drainageKm2: mouthArea,
      order: mouthArea > 28 ? 2 : mouthArea > 6 ? 1 : 0,
    });
  }

  for (const stream of streams) {
    for (let i = 1; i < stream.points.length - 1; i++) {
      const p = stream.points[i]!;
      const w = stream.widthsM[i]!;
      const ix = Math.min(size - 1, Math.max(0, Math.floor((p[0] + halfExtentM) / stepM)));
      const iy = Math.min(size - 1, Math.max(0, Math.floor((p[1] + halfExtentM) / stepM)));
      const cell = iy * size + ix;
      const firm = !isSea[cell] && slopeRatio[cell]! < 0.14 ? smoothStep(3, 12, w) : 0;
      if (firm <= 0) continue;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const nx = ix + dx;
          const ny = iy + dy;
          if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
          const nIdx = ny * size + nx;
          if (!isSea[nIdx]) {
            crossingWorth[nIdx] = Math.max(crossingWorth[nIdx]!, firm * smoothStep(3, 0.5, hypot(dx, dy)));
          }
        }
      }
    }
  }
  return streams;
}

export function fillDefenceAndHarbour(
  size: number,
  stepM: Metres,
  elevationM: Float32Array,
  isSea: Uint8Array,
  seaDepthM: Float32Array,
  slopeRatio: Float32Array,
  distToSeaM: Float32Array,
  distToFreshWaterM: Float32Array,
  defenceWorth: Float32Array,
  harbourWorth: Float32Array,
): void {
  const total = size * size;
  const dryElev = new Float32Array(total);
  for (let i = 0; i < total; i++) dryElev[i] = Math.max(0, elevationM[i]!);
  const localMeanElev = boxBlur(dryElev, size, 4);
  for (let i = 0; i < total; i++) {
    if (isSea[i]) continue;
    defenceWorth[i] = clampUnit((elevationM[i]! - localMeanElev[i]!) / 25);
    if (distToSeaM[i]! <= stepM * 1.6 && slopeRatio[i]! < 0.16) {
      const cx = i % size;
      const cy = (i / size) | 0;
      let seaCount = 0;
      let landShelter = 0;
      let maxDepthM = 0, nearestM2 = Infinity, levelM = -Infinity;
      for (let dy = -3; dy <= 3; dy++) {
        for (let dx = -3; dx <= 3; dx++) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
          const nIdx = ny * size + nx;
          if (isSea[nIdx]) {
            seaCount++;
            maxDepthM = Math.max(maxDepthM, seaDepthM[nIdx]!);
            const distanceM2 = (dx * dx + dy * dy) * stepM * stepM;
            if (distanceM2 < nearestM2) {
              nearestM2 = distanceM2;
              levelM = elevationM[nIdx]! + seaDepthM[nIdx]!;
            }
          } else {
            landShelter++;
          }
        }
      }
      if (elevationM[i]! - levelM >= 20) continue;
      const shelterBalance = 4 * (seaCount / 49) * (landShelter / 49);
      const riverBonus = 1 + 0.5 * smoothStep(400, 0, distToFreshWaterM[i]!);
      harbourWorth[i] = clampUnit(shelterBalance * smoothStep(0.5, 8, maxDepthM) * riverBonus);
    }
  }
}
