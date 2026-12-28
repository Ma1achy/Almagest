import { clampUnit, distance2M, type Kelvin, type LocalPoint2, type Metres, type Ratio } from '../units';
import {
  MinHeap,
  NEIGHBOURS_8,
  fillDefenceAndHarbour,
  multiSourceDistance,
  traceRegionStreams,
} from './drainage';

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

  const streams = traceRegionStreams(
    size,
    halfExtentM,
    stepM,
    isSea,
    isFresh,
    flowDownIndex,
    drainageKm2,
    filledElevationM,
    slopeRatio,
    streamWidthAtCellM,
    crossingWorth,
  );
  fillDefenceAndHarbour(
    size,
    stepM,
    elevationM,
    isSea,
    slopeRatio,
    distToSeaM,
    distToFreshWaterM,
    defenceWorth,
    harbourWorth,
  );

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

export function traceDownhillPath(
  grid: RegionGrid,
  startCell: number,
  maxSteps = 200,
): readonly { readonly cell: number; readonly point: LocalPoint2; readonly elevationM: Metres }[] {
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
