import { direction, faceOf, onFace } from '../../../core/math/geometry/cube';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { succeeded, unhandled, type Fault, type Result } from '../../../core/result';
import type { Moment } from '../../../universe/time/clock';
import { knownGround, type BuildingSample, type GroundSample, type WayGroundSource, type WayReading } from './ground-sample';

export const WAY_TILE_SIDE = 16;
export const WAY_MAX_LEVEL = 22;

export interface WayTileAddress {
  worldAddress: string;
  face: number;
  level: number;
  tx: number;
  ty: number;
}

export interface WayCellCoord {
  face: number;
  level: number;
  gx: number;
  gy: number;
}

export interface WayCellRecord {
  dir: Vec3;
  sample: GroundSample;
  blockedWallShare: number;
  meanHeightM: number;
}

export interface WayTile {
  address: WayTileAddress;
  key: string;
  when: Moment;
  cellWidthM: number;
  cells: readonly WayCellRecord[];
  meanHeightM: number;
  maxRoadUse: number;
}

export function faceCellsAtLevel(level: number): number {
  return WAY_TILE_SIDE * 2 ** level;
}

export function tilesPerFaceSide(level: number): number {
  return 2 ** level;
}

export function wayCellWidthM(radiusM: number, level: number): number {
  return (2 * radiusM) / faceCellsAtLevel(level);
}

export function levelForCellWidthM(radiusM: number, targetCellM: number): number {
  let level = 0;
  while (level < WAY_MAX_LEVEL && wayCellWidthM(radiusM, level) > targetCellM * 1.4142135623730951) {
    level++;
  }
  return level;
}

export function wayTileKey(address: WayTileAddress, stateKey = ''): string {
  return `${address.worldAddress}${stateKey ? '@' + stateKey : ''}/way-tile/${address.face}/${address.level}/${address.tx}/${address.ty}`;
}

export function cellToDirection(face: number, level: number, gx: number, gy: number): Vec3 {
  const n = faceCellsAtLevel(level);
  const u = (2 * (gx + 0.5)) / n - 1;
  const v = (2 * (gy + 0.5)) / n - 1;
  return direction(face, u, v);
}

export function directionToCell(dir: Vec3, level: number): WayCellCoord {
  const { face, u, v } = faceOf(dir);
  const n = faceCellsAtLevel(level);
  const gx = Math.max(0, Math.min(n - 1, Math.floor(((u + 1) * 0.5) * n)));
  const gy = Math.max(0, Math.min(n - 1, Math.floor(((v + 1) * 0.5) * n)));
  return { face, level, gx, gy };
}

export function stepCubeCell(coord: WayCellCoord, dx: number, dy: number): WayCellCoord {
  const n = faceCellsAtLevel(coord.level);
  const nx = coord.gx + dx;
  const ny = coord.gy + dy;
  if (nx >= 0 && ny >= 0 && nx < n && ny < n) {
    return { face: coord.face, level: coord.level, gx: nx, gy: ny };
  }
  const u = (2 * (nx + 0.5)) / n - 1;
  const v = (2 * (ny + 0.5)) / n - 1;
  const crossed = faceOf(onFace(coord.face, u, v));
  const gx = Math.max(0, Math.min(n - 1, Math.floor(((crossed.u + 1) * 0.5) * n)));
  const gy = Math.max(0, Math.min(n - 1, Math.floor(((crossed.v + 1) * 0.5) * n)));
  return { face: crossed.face, level: coord.level, gx, gy };
}

export function tileAddressOfCell(worldAddress: string, coord: WayCellCoord): { tile: WayTileAddress; cx: number; cy: number } {
  const tx = Math.floor(coord.gx / WAY_TILE_SIDE);
  const ty = Math.floor(coord.gy / WAY_TILE_SIDE);
  return {
    tile: { worldAddress, face: coord.face, level: coord.level, tx, ty },
    cx: coord.gx - tx * WAY_TILE_SIDE,
    cy: coord.gy - ty * WAY_TILE_SIDE,
  };
}

function combineBuilding(samples: readonly GroundSample[]): { building: BuildingSample | null; blockedWallShare: number } {
  let blockedCount = 0;
  let anyBuilding = false;
  let bestDoorW = 0;
  let bestDoorH = 0;
  let maxCeiling = 0;
  let minStep = Infinity;
  let anyIndoor = false;
  for (const s of samples) {
    const b = s.building;
    if (!b) {
      minStep = 0;
      continue;
    }
    anyBuilding = true;
    if (b.blockedWall && !(b.doorWidthM > 0 && b.doorHeightM > 0)) blockedCount++;
    bestDoorW = Math.max(bestDoorW, b.doorWidthM);
    bestDoorH = Math.max(bestDoorH, b.doorHeightM);
    maxCeiling = Math.max(maxCeiling, b.ceilingHeightM);
    minStep = Math.min(minStep, b.stepM);
    if (b.indoor) anyIndoor = true;
  }
  const blockedWallShare = blockedCount / samples.length;
  if (!anyBuilding) return { building: null, blockedWallShare: 0 };
  if (blockedCount === samples.length) {
    return {
      building: {
        blockedWall: true,
        doorWidthM: bestDoorW,
        doorHeightM: bestDoorH,
        ceilingHeightM: maxCeiling,
        floorOffsetM: 0,
        stepM: Number.isFinite(minStep) ? minStep : 0,
        indoor: anyIndoor,
      },
      blockedWallShare: 1,
    };
  }
  if (blockedCount > 0 && samples.every(s => s.building !== null)) {
    return {
      building: {
        blockedWall: bestDoorW > 0 && blockedCount === samples.length,
        doorWidthM: bestDoorW,
        doorHeightM: bestDoorH,
        ceilingHeightM: maxCeiling,
        floorOffsetM: 0,
        stepM: Number.isFinite(minStep) ? minStep : 0,
        indoor: anyIndoor,
      },
      blockedWallShare,
    };
  }
  return { building: null, blockedWallShare };
}

export function combineFourCellRecords(dir: Vec3, records: readonly [WayCellRecord, WayCellRecord, WayCellRecord, WayCellRecord]): WayCellRecord {
  const samples = records.map(r => r.sample);
  const open = records.filter(r => !(r.sample.building?.blockedWall && r.sample.building.doorWidthM === 0));
  const pool = open.length ? open.map(r => r.sample) : samples;
  const meanOf = (fn: (s: GroundSample) => number) => pool.reduce((acc, s) => acc + fn(s), 0) / pool.length;
  const exactMeanHeightM = (records[0].meanHeightM + records[1].meanHeightM + records[2].meanHeightM + records[3].meanHeightM) * 0.25;
  const minHeightM = Math.min(...samples.map(s => s.minHeightM));
  const maxHeightM = Math.max(...samples.map(s => s.maxHeightM));
  const dryPool = pool.filter(s => s.waterDepthM <= 0.01);
  const corridorPool = dryPool.length ? dryPool : pool;
  const corridorMean = (fn: (s: GroundSample) => number) => corridorPool.reduce((acc, s) => acc + fn(s), 0) / corridorPool.length;
  const wetSamples = corridorPool.filter(s => s.waterSurfaceM !== null);
  const waterSurfaceM = wetSamples.length === corridorPool.length
    ? wetSamples.reduce((acc, s) => acc + s.waterSurfaceM!, 0) / wetSamples.length
    : null;
  const heightM = corridorMean(s => s.heightM), figureRiseM = corridorMean(s => s.figureRiseM ?? 0);
  const waterDepthM = waterSurfaceM === null ? 0 : Math.max(0, waterSurfaceM - heightM);
  const wind = pool.every(s => s.windMS !== undefined)
    ? [meanOf(s => s.windMS![0]), meanOf(s => s.windMS![1]), meanOf(s => s.windMS![2])] as Vec3
    : undefined;
  const { building, blockedWallShare: localWall } = combineBuilding(samples);
  const blockedWallShare = Math.max(
    localWall,
    (records[0].blockedWallShare + records[1].blockedWallShare + records[2].blockedWallShare + records[3].blockedWallShare) * 0.25
  );
  return {
    dir,
    meanHeightM: exactMeanHeightM,
    blockedWallShare,
    sample: {
      heightM,
      ...figureRiseM !== 0 && { figureRiseM },
      minHeightM,
      maxHeightM,
      slopeTan: Math.min(...corridorPool.map(s => s.slopeTan)) * 0.65 + corridorMean(s => s.slopeTan) * 0.35,
      stepM: Math.min(...corridorPool.map(s => s.stepM)),
      waterSurfaceM,
      waterDepthM,
      waterFlowMps: [meanOf(s => s.waterFlowMps[0]), meanOf(s => s.waterFlowMps[1]), meanOf(s => s.waterFlowMps[2])],
      windMS: wind,
      grip: Math.max(...corridorPool.map(s => s.grip)),
      loose: Math.max(...corridorPool.map(s => s.loose)),
      kelvin: corridorMean(s => s.kelvin),
      pressurePa: corridorMean(s => s.pressurePa),
      airDensityKgM3: corridorMean(s => s.airDensityKgM3),
      treeCover: Math.max(...pool.map(s => s.treeCover)),
      treeHeightM: Math.max(...pool.map(s => s.treeHeightM)),
      building,
      fear: Math.min(...corridorPool.map(s => s.fear)) * 0.5 + corridorMean(s => s.fear) * 0.5,
      roadUse: Math.max(...samples.map(s => s.roadUse)),
    },
  };
}

function readWayTile<E extends Fault>(
  address: WayTileAddress,
  source: WayReading<E>,
  when: Moment,
  stratifiedSubSamples = false,
  counter?: { samplesRead: number }
): Result<WayTile, E> {
  const { face, level, tx, ty } = address;
  const cellWidthM = wayCellWidthM(source.radiusM, level);
  const cells: WayCellRecord[] = new Array(WAY_TILE_SIDE * WAY_TILE_SIDE);
  const baseGx = tx * WAY_TILE_SIDE;
  const baseGy = ty * WAY_TILE_SIDE;
  let sumHeight = 0;
  let maxRoadUse = 0;

  for (let cy = 0; cy < WAY_TILE_SIDE; cy++) {
    for (let cx = 0; cx < WAY_TILE_SIDE; cx++) {
      const gx = baseGx + cx;
      const gy = baseGy + cy;
      const dir = cellToDirection(face, level, gx, gy);
      let record: WayCellRecord;
      if (stratifiedSubSamples && level < WAY_MAX_LEVEL) {
        const subWidthM = cellWidthM * 0.5;
        const sub: WayCellRecord[] = [];
        for (let sy = 0; sy < 2; sy++) {
          for (let sx = 0; sx < 2; sx++) {
            const sDir = cellToDirection(face, level + 1, gx * 2 + sx, gy * 2 + sy);
            const read = source.sample(sDir, subWidthM, when);
            if (counter) counter.samplesRead++;
            if (!read.ok) return read;
            const s = read.value;
            const wall = s.building?.blockedWall && s.building.doorWidthM === 0 ? 1 : 0;
            sub.push({ dir: sDir, sample: s, blockedWallShare: wall, meanHeightM: s.heightM });
          }
        }
        record = combineFourCellRecords(dir, sub as [WayCellRecord, WayCellRecord, WayCellRecord, WayCellRecord]);
      } else {
        const read = source.sample(dir, cellWidthM, when);
        if (counter) counter.samplesRead++;
        if (!read.ok) return read;
        const sample = read.value;
        const blockedWallShare = sample.building?.blockedWall && sample.building.doorWidthM === 0 ? 1 : 0;
        record = { dir, sample, blockedWallShare, meanHeightM: sample.heightM };
      }
      cells[cy * WAY_TILE_SIDE + cx] = record;
      sumHeight += record.meanHeightM;
      if (record.sample.roadUse > maxRoadUse) maxRoadUse = record.sample.roadUse;
    }
  }

  return succeeded({
    address,
    key: wayTileKey(address, source.stateKey),
    when,
    cellWidthM,
    cells,
    meanHeightM: sumHeight / (WAY_TILE_SIDE * WAY_TILE_SIDE),
    maxRoadUse,
  });
}

export function makeWayTile(address: WayTileAddress, source: WayGroundSource, when: Moment, stratifiedSubSamples = false): WayTile {
  const made = readWayTile(address, knownGround(source), when, stratifiedSubSamples);
  return made.ok ? made.value : unhandled(made.error);
}

export function coarsenFourWayTiles(
  parentAddress: WayTileAddress,
  children: readonly [WayTile, WayTile, WayTile, WayTile],
  radiusM: number,
  stateKey = ''
): WayTile {
  const { face, level, tx, ty } = parentAddress;
  const cells: WayCellRecord[] = new Array(WAY_TILE_SIDE * WAY_TILE_SIDE);
  const half = WAY_TILE_SIDE >> 1;
  let sumHeight = 0;
  let maxRoadUse = 0;

  for (let cy = 0; cy < WAY_TILE_SIDE; cy++) {
    for (let cx = 0; cx < WAY_TILE_SIDE; cx++) {
      const childIndex = (cy >= half ? 2 : 0) + (cx >= half ? 1 : 0);
      const childTile = children[childIndex]!;
      const lx = (cx % half) * 2;
      const ly = (cy % half) * 2;
      const dir = cellToDirection(face, level, tx * WAY_TILE_SIDE + cx, ty * WAY_TILE_SIDE + cy);
      const r00 = childTile.cells[ly * WAY_TILE_SIDE + lx]!;
      const r10 = childTile.cells[ly * WAY_TILE_SIDE + lx + 1]!;
      const r01 = childTile.cells[(ly + 1) * WAY_TILE_SIDE + lx]!;
      const r11 = childTile.cells[(ly + 1) * WAY_TILE_SIDE + lx + 1]!;
      const combined = combineFourCellRecords(dir, [r00, r10, r01, r11]);
      cells[cy * WAY_TILE_SIDE + cx] = combined;
      sumHeight += combined.meanHeightM;
      if (combined.sample.roadUse > maxRoadUse) maxRoadUse = combined.sample.roadUse;
    }
  }

  return {
    address: parentAddress,
    key: wayTileKey(parentAddress, stateKey),
    when: children[0].when,
    cellWidthM: wayCellWidthM(radiusM, level),
    cells,
    meanHeightM: sumHeight / (WAY_TILE_SIDE * WAY_TILE_SIDE),
    maxRoadUse,
  };
}

interface ResidentTile {
  tile: WayTile;
  weight: number;
}

export interface WayTileStoreStats {
  hits: number;
  misses: number;
  made: number;
  evicted: number;
  samplesRead: number;
}

export interface WayCells { cell(coord: WayCellCoord, source: WayGroundSource, when: Moment, weight?: number): WayCellRecord }
export interface ReadWayCells<E extends Fault> { cell(coord: WayCellCoord, source: WayReading<E>, when: Moment, weight?: number): Result<WayCellRecord, E> }

export class WayTileStore {
  private readonly entries = new Map<string, ResidentTile>();
  readonly stats: WayTileStoreStats = { hits: 0, misses: 0, made: 0, evicted: 0, samplesRead: 0 };

  constructor(readonly maxTiles = 256, readonly stratifiedCoarse = true) {}

  get size(): number {
    return this.entries.size;
  }

  clear(): void {
    this.entries.clear();
  }

  resetStats(): void {
    this.stats.hits = 0;
    this.stats.misses = 0;
    this.stats.made = 0;
    this.stats.evicted = 0;
    this.stats.samplesRead = 0;
  }

  tile(address: WayTileAddress, source: WayGroundSource, when: Moment, weight = 1, finestLevel = WAY_MAX_LEVEL): WayTile {
    const tile = this.readTile(address, knownGround(source), when, weight, finestLevel);
    return tile.ok ? tile.value : unhandled(tile.error);
  }

  private readTile<E extends Fault>(address: WayTileAddress, source: WayReading<E>, when: Moment, weight: number, finestLevel: number): Result<WayTile, E> {
    const stratify = this.stratifiedCoarse && address.level < finestLevel;
    const cacheKey = `${wayTileKey(address, source.stateKey)}@${when.toString()}${stratify ? '/four' : ''}`;
    const existing = this.entries.get(cacheKey);
    if (existing) {
      this.stats.hits++;
      if (weight > existing.weight) existing.weight = weight;
      return succeeded(existing.tile);
    }
    this.stats.misses++;
    const tile = readWayTile(address, source, when, stratify, this.stats);
    if (!tile.ok) return tile;
    this.stats.made++;
    this.insert(cacheKey, tile.value, weight);
    return tile;
  }

  cell(coord: WayCellCoord, source: WayGroundSource, when: Moment, weight = 1, finestLevel = WAY_MAX_LEVEL): WayCellRecord {
    const { tile: addr, cx, cy } = tileAddressOfCell(source.worldAddress, coord);
    const tile = this.tile(addr, source, when, weight, finestLevel);
    return tile.cells[cy * WAY_TILE_SIDE + cx]!;
  }

  downTo(finestLevel: number): WayCells {
    return { cell: (coord, source, when, weight) => this.cell(coord, source, when, weight, finestLevel) };
  }

  readDownTo<E extends Fault>(finestLevel: number): ReadWayCells<E> {
    return { cell: (coord, source, when, weight = 1) => {
      const { tile: address, cx, cy } = tileAddressOfCell(source.worldAddress, coord);
      const tile = this.readTile(address, source, when, weight, finestLevel);
      return tile.ok ? succeeded(tile.value.cells[cy * WAY_TILE_SIDE + cx]!) : tile;
    } };
  }

  private insert(cacheKey: string, tile: WayTile, weight: number): void {
    if (this.entries.size >= this.maxTiles && !this.entries.has(cacheKey)) {
      let worstKey = '';
      let worstWeight = Infinity;
      for (const [key, entry] of this.entries) {
        if (entry.weight < worstWeight || (entry.weight === worstWeight && key < worstKey)) {
          worstWeight = entry.weight;
          worstKey = key;
        }
      }
      if (worstKey) {
        this.entries.delete(worstKey);
        this.stats.evicted++;
      }
    }
    this.entries.set(cacheKey, { tile, weight });
  }
}
