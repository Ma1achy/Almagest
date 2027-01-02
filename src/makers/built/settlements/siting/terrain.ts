import { hypot } from '../../../../core/math/det';
import { succeeded, unhandled, type Fault, type Result } from '../../../../core/result';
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

export interface RegionCellReading {
  readonly elevationM: Metres;
  readonly sea: boolean;
  readonly depthM: Metres;
  readonly freshWater: boolean;
  readonly wellDepthM?: Metres;
  readonly fertility: Ratio;
  readonly ore?: Ratio;
  readonly wood?: Ratio;
  readonly temperatureK: Kelvin;
  readonly rainMYr: number;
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
  nearestSurfaceWater(point: LocalPoint2): { at: LocalPoint2; elevationM: Metres } | undefined;
  pointM(index: number): LocalPoint2;
  elevationAtM(eastM: Metres, northM: Metres): Metres;
  drainsTo(from: LocalPoint2, to: LocalPoint2, steps: number): boolean;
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
  readonly wellDepthM: Float32Array;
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
  const rows = readRegionGrid<never>((eastM, northM) => {
    const elevationM = surface.elevationM(eastM, northM);
    const depthM = surface.waterDepthM(eastM, northM);
    const sea = depthM > 0.1;
    return succeeded({
      elevationM, sea, depthM, freshWater: !sea && surface.hasFreshWater(eastM, northM),
      fertility: sea ? 0 : surface.soilFertility(eastM, northM),
      ore: surface.oreDensity?.(eastM, northM), wood: surface.woodDensity?.(eastM, northM),
      temperatureK: surface.temperatureK(eastM, northM), rainMYr: surface.rainMYr(eastM, northM),
    });
  }, seed, options, surface.windDirRad);
  const built = finishSurvey(rows);
  return built.ok ? built.value : unhandled(built.error);
}

export function finishSurvey<T>(rows: Generator<void, T>): T {
  let row = rows.next();
  while (!row.done) row = rows.next();
  return row.value;
}

export function* readRegionGrid<E extends Fault>(
  at: (eastM: Metres, northM: Metres, cellM: Metres) => Result<RegionCellReading, E>,
  seed: number,
  options: { readonly size?: number; readonly halfExtentM?: Metres },
  windDirRad = 0,
): Generator<void, Result<RegionGrid, E>> {
  const size = options.size ?? 96;
  const halfExtentM = options.halfExtentM ?? 9600;
  const stepM = (2 * halfExtentM) / size;
  const total = size * size;

  const elevationM = new Float32Array(total);
  const seaDepthM = new Float32Array(total);
  const filledElevationM = new Float32Array(total);
  const flowDownIndex = new Int32Array(total).fill(-1);
  const drainageKm2 = new Float32Array(total);
  const isSea = new Uint8Array(total);
  const wellDepthM = new Float32Array(total).fill(Infinity);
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
  const unknown = new Set<'ore' | 'wood'>();

  for (let iy = 0; iy < size; iy++) {
    yield;
    const northM = (iy + 0.5) * stepM - halfExtentM;
    for (let ix = 0; ix < size; ix++) {
      const eastM = (ix + 0.5) * stepM - halfExtentM;
      const idx = iy * size + ix;
      const read = at(eastM, northM, stepM);
      if (!read.ok) return read;
      const cell = read.value;
      elevationM[idx] = cell.elevationM;
      if (cell.sea) {
        isSea[idx] = 1;
        seaDepthM[idx] = cell.depthM;
      }
      else if (cell.freshWater) isFresh[idx] = 1;
      else if (cell.wellDepthM !== undefined) wellDepthM[idx] = cell.wellDepthM;
      if (cell.ore === undefined) unknown.add('ore');
      if (cell.wood === undefined) unknown.add('wood');
      soilWorth[idx] = cell.sea ? 0 : clampUnit(cell.fertility);
      oreWorth[idx] = cell.sea ? 0 : clampUnit(cell.ore ?? 0);
      woodWorth[idx] = cell.sea ? 0 : clampUnit(cell.wood ?? 0);
      tempSum += cell.temperatureK;
      rainSum += cell.rainMYr;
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
      slopeRatio[idx] = hypot(gradEast[idx]!, gradNorth[idx]!);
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
    else if (isFresh[i] || Number.isFinite(wellDepthM[i])) freshSeedCells.push(i);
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
    seaDepthM,
    slopeRatio,
    distToSeaM,
    distToFreshWaterM,
    defenceWorth,
    harbourWorth,
  );

  return succeeded<RegionGrid>({
    nearestSurfaceWater(point) {
      let closest = Infinity;
      let intake: { at: LocalPoint2; elevationM: Metres } | undefined;
      for (const cell of freshSeedCells) {
        if (!isFresh[cell]) continue;
        const at = this.pointM(cell);
        const distanceM = distance2M(point, at);
        if (distanceM >= closest) continue;
        closest = distanceM;
        intake = { at, elevationM: elevationM[cell]! };
      }
      return intake;
    },
    pointM(index) { return gridPointOf(this, index); },
    elevationAtM(eastM, northM) { return sampleGridField(this, this.elevationM, eastM, northM); },
    drainsTo(from, to, steps) {
      const target = gridCellOf(this, ...to);
      return traceDownhillPath(this, gridCellOf(this, ...from), steps).some(step => step.cell === target);
    },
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
    wellDepthM,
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
    unknown: [...unknown],
    meanTemperatureK: tempSum / total,
    meanRainMYr: rainSum / total,
    windDirRad,
  });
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
