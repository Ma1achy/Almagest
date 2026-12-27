import { clampUnit, distance2M, smoothStep, type Kelvin, type LocalPoint2, type Metres, type Ratio } from './units';

export interface SurfaceQuery {
  elevationM(eastM: Metres, northM: Metres): Metres;
  waterDepthM(eastM: Metres, northM: Metres): Metres;
  soilFertility(eastM: Metres, northM: Metres): Ratio;
  hasFreshWater(eastM: Metres, northM: Metres): boolean;
  oreDensity?(eastM: Metres, northM: Metres): Ratio;
  woodDensity?(eastM: Metres, northM: Metres): Ratio;
  temperatureK(eastM: Metres, northM: Metres): Kelvin;
  rainMYr(eastM: Metres, northM: Metres): number;
  readonly windDirRad?: number;
}

export interface RiverStream {
  readonly id: string;
  readonly points: readonly LocalPoint2[];
  readonly elevationsM: readonly Metres[];
  readonly widthsM: readonly Metres[];
  readonly drainageKm2: number;
  readonly order: 0 | 1 | 2;
}

export interface RegionGrid {
  readonly seed: number;
  readonly size: number;
  readonly halfExtentM: Metres;
  readonly stepM: Metres;
  readonly elevationM: Float32Array;
  readonly filledElevationM: Float32Array;
  readonly flowDownIndex: Int32Array;
  readonly drainageKm2: Float32Array;
  readonly isSea: Uint8Array;
  readonly heightOverWaterM: Float32Array;
  readonly slopeRatio: Float32Array;
  readonly gradEast: Float32Array;
  readonly gradNorth: Float32Array;
  readonly distToFreshWaterM: Float32Array;
  readonly distToSeaM: Float32Array;
  readonly soilWorth: Float32Array;
  readonly oreWorth: Float32Array;
  readonly woodWorth: Float32Array;
  readonly harbourWorth: Float32Array;
  readonly crossingWorth: Float32Array;
  readonly defenceWorth: Float32Array;
  readonly streams: readonly RiverStream[];
  readonly streamWidthAtCellM: Float32Array;
  readonly unknown: readonly ('ore' | 'wood')[];
  readonly meanTemperatureK: Kelvin;
  readonly meanRainMYr: number;
  readonly windDirRad: number;
}

const NEIGHBOURS_8: readonly (readonly [number, number, number])[] = [
  [1, 0, 1],
  [1, 1, Math.SQRT2],
  [0, 1, 1],
  [-1, 1, Math.SQRT2],
  [-1, 0, 1],
  [-1, -1, Math.SQRT2],
  [0, -1, 1],
  [1, -1, Math.SQRT2],
];

class MinHeap {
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

export function gridCellOf(grid: RegionGrid, eastM: Metres, northM: Metres): number {
  const ix = Math.min(grid.size - 1, Math.max(0, Math.floor((eastM + grid.halfExtentM) / grid.stepM)));
  const iy = Math.min(grid.size - 1, Math.max(0, Math.floor((northM + grid.halfExtentM) / grid.stepM)));
  return iy * grid.size + ix;
}

export function gridPointOf(grid: RegionGrid, cellIndex: number): LocalPoint2 {
  const ix = cellIndex % grid.size;
  const iy = (cellIndex / grid.size) | 0;
  return [(ix + 0.5) * grid.stepM - grid.halfExtentM, (iy + 0.5) * grid.stepM - grid.halfExtentM];
}

export function sampleGridField(grid: RegionGrid, field: Float32Array, eastM: Metres, northM: Metres): number {
  const u = Math.min(grid.size - 1.0001, Math.max(0, (eastM + grid.halfExtentM) / grid.stepM - 0.5));
  const v = Math.min(grid.size - 1.0001, Math.max(0, (northM + grid.halfExtentM) / grid.stepM - 0.5));
  const ix = u | 0;
  const iy = v | 0;
  const fx = u - ix;
  const fy = v - iy;
  const row0 = iy * grid.size + ix;
  const row1 = row0 + grid.size;
  const a = field[row0]! * (1 - fx) + field[row0 + 1]! * fx;
  const b = field[row1]! * (1 - fx) + field[row1 + 1]! * fx;
  return a * (1 - fy) + b * fy;
}

function boxBlur(input: Float32Array, size: number, radius: number): Float32Array {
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

function multiSourceDistance(seedCells: readonly number[], size: number, stepM: Metres): Float32Array {
  const dist = new Float32Array(size * size).fill(1e9);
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

export function buildRegionGrid(
  surface: SurfaceQuery,
  seed: number,
  options: { readonly size?: number; readonly halfExtentM?: Metres } = {},
): RegionGrid {
  const size = options.size ?? 96;
  const halfExtentM = options.halfExtentM ?? 9600;
  const stepM = (2 * halfExtentM) / size;
  const total = size * size;

  const elevationM = new Float32Array(total);
  const filledElevationM = new Float32Array(total);
  const flowDownIndex = new Int32Array(total).fill(-1);
  const drainageKm2 = new Float32Array(total);
  const isSea = new Uint8Array(total);
  const isFresh = new Uint8Array(total);
  const heightOverWaterM = new Float32Array(total);
  const slopeRatio = new Float32Array(total);
  const gradEast = new Float32Array(total);
  const gradNorth = new Float32Array(total);
  const soilWorth = new Float32Array(total);
  const oreWorth = new Float32Array(total);
  const woodWorth = new Float32Array(total);
  const harbourWorth = new Float32Array(total);
  const crossingWorth = new Float32Array(total);
  const defenceWorth = new Float32Array(total);
  const streamWidthAtCellM = new Float32Array(total);

  let tempSum = 0;
  let rainSum = 0;

  for (let iy = 0; iy < size; iy++) {
    const northM = (iy + 0.5) * stepM - halfExtentM;
    for (let ix = 0; ix < size; ix++) {
      const eastM = (ix + 0.5) * stepM - halfExtentM;
      const idx = iy * size + ix;
      const elev = surface.elevationM(eastM, northM);
      const depth = surface.waterDepthM(eastM, northM);
      elevationM[idx] = elev;
      if (elev <= 0 || depth > 0.1) isSea[idx] = 1;
      else if (surface.hasFreshWater(eastM, northM)) isFresh[idx] = 1;
      soilWorth[idx] = isSea[idx] ? 0 : clampUnit(surface.soilFertility(eastM, northM));
      oreWorth[idx] = isSea[idx] ? 0 : clampUnit(surface.oreDensity?.(eastM, northM) ?? 0);
      woodWorth[idx] = isSea[idx] ? 0 : clampUnit(surface.woodDensity?.(eastM, northM) ?? 0);
      tempSum += surface.temperatureK(eastM, northM);
      rainSum += surface.rainMYr(eastM, northM);
    }
  }

  // source: Barnes, Lehman & Mulla (2014) Priority-Flood depression filling for guaranteed downhill drainage.
  const floodHeap = new MinHeap(total);
  const visited = new Uint8Array(total);
  const order: number[] = [];
  for (let i = 0; i < total; i++) {
    const ix = i % size;
    const iy = (i / size) | 0;
    const onEdge = ix === 0 || iy === 0 || ix === size - 1 || iy === size - 1;
    if (isSea[i] || onEdge) {
      filledElevationM[i] = elevationM[i]!;
      visited[i] = 1;
      floodHeap.push(filledElevationM[i]!, i);
    }
  }
  while (floodHeap.length) {
    const cur = floodHeap.pop();
    order.push(cur);
    const cx = cur % size;
    const cy = (cur / size) | 0;
    for (const [dx, dy] of NEIGHBOURS_8) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
      const next = ny * size + nx;
      if (visited[next]) continue;
      visited[next] = 1;
      filledElevationM[next] = Math.max(elevationM[next]!, filledElevationM[cur]! + 0.01);
      flowDownIndex[next] = cur;
      floodHeap.push(filledElevationM[next]!, next);
    }
  }

  for (let iy = 1; iy < size - 1; iy++) {
    for (let ix = 1; ix < size - 1; ix++) {
      const idx = iy * size + ix;
      gradEast[idx] = (elevationM[idx + 1]! - elevationM[idx - 1]!) / (2 * stepM);
      gradNorth[idx] = (elevationM[idx + size]! - elevationM[idx - size]!) / (2 * stepM);
      slopeRatio[idx] = Math.hypot(gradEast[idx]!, gradNorth[idx]!);
      if (isSea[idx]) {
        flowDownIndex[idx] = -1;
        continue;
      }
      let bestDrop = 0;
      let target = flowDownIndex[idx]!;
      for (const [dx, dy, mult] of NEIGHBOURS_8) {
        const next = idx + dy * size + dx;
        const drop = (filledElevationM[idx]! - filledElevationM[next]!) / mult;
        if (drop > bestDrop) {
          bestDrop = drop;
          target = next;
        }
      }
      flowDownIndex[idx] = target;
    }
  }

  const cellAreaKm2 = (stepM * stepM) / 1e6;
  drainageKm2.fill(cellAreaKm2);
  const byHeightDesc = Int32Array.from(order).sort((a, b) => filledElevationM[b]! - filledElevationM[a]!);
  for (let k = 0; k < byHeightDesc.length; k++) {
    const idx = byHeightDesc[k]!;
    const down = flowDownIndex[idx]!;
    if (down >= 0 && !isSea[idx]) drainageKm2[down]! += drainageKm2[idx]!;
  }

  const freshSeedCells: number[] = [];
  const seaSeedCells: number[] = [];
  for (let i = 0; i < total; i++) {
    if (isSea[i]) seaSeedCells.push(i);
    else if (isFresh[i]) freshSeedCells.push(i);
  }
  const distToFreshWaterM = multiSourceDistance(freshSeedCells, size, stepM);
  const distToSeaM = multiSourceDistance(seaSeedCells, size, stepM);

  for (let k = byHeightDesc.length - 1; k >= 0; k--) {
    const idx = byHeightDesc[k]!;
    if (isSea[idx]) {
      heightOverWaterM[idx] = 0;
      continue;
    }
    const down = flowDownIndex[idx]!;
    if (isFresh[idx] || down < 0) {
      heightOverWaterM[idx] = 0;
    } else if (isSea[down]) {
      heightOverWaterM[idx] = Math.max(0, elevationM[idx]!);
    } else {
      heightOverWaterM[idx] = heightOverWaterM[down]! + Math.max(0, filledElevationM[idx]! - filledElevationM[down]!);
    }
  }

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
      const widthM = 2.4 * Math.pow(Math.max(0.4, drainageKm2[c]!), 0.42);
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
      const cell = gridCellOf({ size, halfExtentM, stepM } as RegionGrid, p[0], p[1]);
      const cx = cell % size;
      const cy = (cell / size) | 0;
      const firm =
        !isSea[cell] && slopeRatio[cell]! < 0.14 ? smoothStep(3, 12, w) : 0;
      if (firm <= 0) continue;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
          const nIdx = ny * size + nx;
          if (!isSea[nIdx]) {
            crossingWorth[nIdx] = Math.max(crossingWorth[nIdx]!, firm * smoothStep(3, 0.5, Math.hypot(dx, dy)));
          }
        }
      }
    }
  }

  const dryElev = new Float32Array(total);
  for (let i = 0; i < total; i++) dryElev[i] = Math.max(0, elevationM[i]!);
  const localMeanElev = boxBlur(dryElev, size, 4);
  for (let i = 0; i < total; i++) {
    if (isSea[i]) continue;
    defenceWorth[i] = clampUnit((elevationM[i]! - localMeanElev[i]!) / 25);
    if (distToSeaM[i]! <= stepM * 1.6 && elevationM[i]! < 20 && slopeRatio[i]! < 0.16) {
      const cx = i % size;
      const cy = (i / size) | 0;
      let seaCount = 0;
      let landShelter = 0;
      let maxDepth = 0;
      for (let dy = -3; dy <= 3; dy++) {
        for (let dx = -3; dx <= 3; dx++) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
          const nIdx = ny * size + nx;
          if (isSea[nIdx]) {
            seaCount++;
            maxDepth = Math.max(maxDepth, -elevationM[nIdx]!);
          } else {
            landShelter++;
          }
        }
      }
      const shelterBalance = 4 * (seaCount / 49) * (landShelter / 49);
      const riverBonus = 1 + 0.5 * smoothStep(400, 0, distToFreshWaterM[i]!);
      harbourWorth[i] = clampUnit(shelterBalance * smoothStep(0.5, 8, maxDepth) * riverBonus);
    }
  }

  return {
    seed,
    size,
    halfExtentM,
    stepM,
    elevationM,
    filledElevationM,
    flowDownIndex,
    drainageKm2,
    isSea,
    heightOverWaterM,
    slopeRatio,
    gradEast,
    gradNorth,
    distToFreshWaterM,
    distToSeaM,
    soilWorth,
    oreWorth,
    woodWorth,
    harbourWorth,
    crossingWorth,
    defenceWorth,
    streams,
    streamWidthAtCellM,
    unknown: [...surface.oreDensity ? [] : ['ore' as const], ...surface.woodDensity ? [] : ['wood' as const]],
    meanTemperatureK: tempSum / total,
    meanRainMYr: rainSum / total,
    windDirRad: surface.windDirRad ?? 0,
  };
}

export function traceDownhillPath(grid: RegionGrid, startCell: number, maxSteps = 200): readonly { readonly cell: number; readonly point: LocalPoint2; readonly elevationM: Metres }[] {
  const path: { cell: number; point: LocalPoint2; elevationM: Metres }[] = [];
  let cur = startCell;
  let prevElev = Infinity;
  const seen = new Set<number>();
  for (let step = 0; step < maxSteps && cur >= 0; step++) {
    if (seen.has(cur)) break;
    seen.add(cur);
    const elev = Math.min(prevElev, grid.filledElevationM[cur]!);
    prevElev = elev;
    path.push({ cell: cur, point: gridPointOf(grid, cur), elevationM: elev });
    if (grid.isSea[cur]) break;
    const next = grid.flowDownIndex[cur]!;
    if (next < 0 || next === cur) break;
    if (path.length >= 2 && distance2M(path[path.length - 1]!.point, gridPointOf(grid, next)) === 0) break;
    cur = next;
  }
  return path;
}
