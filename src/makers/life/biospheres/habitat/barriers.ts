import { succeeded } from '../../../../core/result';
import type { Answer } from '../../../../universe/address/faces';
import { direction, faceOf } from '../../../../core/math/geometry/cube';

export type Dir3 = readonly [number, number, number];

// source: PRIOR, cells of some 300 km on a world like ours, so that a large island is a land of its own
export const BARRIER_GRID = 32;
const MOUNTAIN_BARRIER_M = 2400;

export interface RegionInfo {
  readonly id: number;
  readonly address: string;
  readonly isSea: boolean;
  readonly landmassId: number;
  readonly cellCount: number;
  readonly areaShare: number;
  readonly centerDir: Dir3;
  readonly meanElevationM: number;
  readonly maxElevationM: number;
}

export interface BarrierCost {
  readonly sameRegion: boolean;
  readonly sameLandmass: boolean;
  readonly seaKm: number;
  readonly maxMountainM: number;
  readonly greatCircleKm: number;
}

export interface BarrierGraph {
  readonly gridN: number;
  readonly radiusM: number;
  readonly regions: readonly RegionInfo[];
  readonly landRegions: readonly RegionInfo[];
  readonly seaRegions: readonly RegionInfo[];
  regionAt(dir: Dir3, sea?: boolean): RegionInfo | undefined;
  byTheSea(region: number): boolean;
  barrierBetween(regionA: number, regionB: number): BarrierCost;
}

const cellIndex = (n: number, face: number, i: number, j: number) => (face * n + j) * n + i;

function cellDir(n: number, face: number, i: number, j: number): Dir3 {
  const u = (2 * (i + 0.5)) / n - 1;
  const v = (2 * (j + 0.5)) / n - 1;
  return direction(face, u, v);
}

function indexAtDir(n: number, dir: Dir3): number {
  const f = faceOf([dir[0], dir[1], dir[2]]);
  const i = Math.min(n - 1, Math.max(0, Math.floor(((f.u + 1) * 0.5) * n)));
  const j = Math.min(n - 1, Math.max(0, Math.floor(((f.v + 1) * 0.5) * n)));
  return cellIndex(n, f.face, i, j);
}

function buildNeighbors(n: number): Int32Array {
  const total = 6 * n * n;
  const out = new Int32Array(total * 4);
  const step = 2 / n;
  for (let face = 0; face < 6; face++) {
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const idx = cellIndex(n, face, i, j);
        const u = (2 * (i + 0.5)) / n - 1;
        const v = (2 * (j + 0.5)) / n - 1;
        const offsets = [
          [u + step, v],
          [u - step, v],
          [u, v + step],
          [u, v - step],
        ] as const;
        for (let k = 0; k < 4; k++) {
          const [nu, nv] = offsets[k]!;
          const d = direction(face, nu, nv);
          out[idx * 4 + k] = indexAtDir(n, d);
        }
      }
    }
  }
  return out;
}

const NEIGHBOR_CACHE = new Map<number, Int32Array>();
function neighborsOf(n: number): Int32Array {
  let nb = NEIGHBOR_CACHE.get(n);
  if (!nb) NEIGHBOR_CACHE.set(n, (nb = buildNeighbors(n)));
  return nb;
}

function greatCircleKm(a: Dir3, b: Dir3, radiusM: number): number {
  const dot = Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
  return (Math.acos(dot) * radiusM) / 1000;
}

export function buildBarrierGraph(
  elevationAt: (dir: Dir3) => number,
  radiusM: number,
  gridN = BARRIER_GRID,
): BarrierGraph {
  const dirs = barrierDirections(gridN);
  return graphFrom(dirs, Float32Array.from(dirs, elevationAt), radiusM, gridN);
}

export function measuredBarriers(
  elevationAt: (dir: Dir3, cellM: number) => Answer<number>,
  radiusM: number,
  gridN = BARRIER_GRID,
  liquidSea = true,
): Answer<BarrierGraph> {
  const rows = barrierRows(elevationAt, radiusM, gridN, liquidSea);
  for (;;) {
    const row = rows.next();
    if (row.done) return row.value;
  }
}

export function* barrierRows(
  elevationAt: (dir: Dir3, cellM: number) => Answer<number>,
  radiusM: number,
  gridN: number,
  liquidSea: boolean,
): Generator<void, Answer<BarrierGraph>> {
  const dirs = barrierDirections(gridN), elev = new Float32Array(dirs.length);
  const cellM = 2 * radiusM / gridN;
  for (const [index, dir] of dirs.entries()) {
    const height = elevationAt(dir, cellM);
    if (!height.ok) return height;
    elev[index] = height.value;
    if ((index + 1) % gridN === 0) yield;
  }
  return succeeded(graphFrom(dirs, elev, radiusM, gridN, liquidSea));
}

function barrierDirections(gridN: number): Dir3[] {
  const dirs: Dir3[] = [];
  for (let face = 0; face < 6; face++) {
    for (let j = 0; j < gridN; j++) {
      for (let i = 0; i < gridN; i++) dirs.push(cellDir(gridN, face, i, j));
    }
  }
  return dirs;
}

function graphFrom(dirs: Dir3[], elev: Float32Array, radiusM: number, gridN: number, liquidSea = true): BarrierGraph {
  const isSea = (index: number): boolean => liquidSea && elev[index]! < 0;
  const total = dirs.length, nb = neighborsOf(gridN);
  const landmassOf = new Int32Array(total).fill(-1);
  let nextLandmass = 0;
  const queue = new Int32Array(total);
  for (let start = 0; start < total; start++) {
    if (landmassOf[start]! >= 0) continue;
    const sea = isSea(start);
    const id = nextLandmass++;
    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    landmassOf[start] = id;
    while (head < tail) {
      const cur = queue[head++]!;
      for (let k = 0; k < 4; k++) {
        const nxt = nb[cur * 4 + k]!;
        if (landmassOf[nxt]! >= 0) continue;
        if (isSea(nxt) !== sea) continue;
        landmassOf[nxt] = id;
        queue[tail++] = nxt;
      }
    }
  }

  const regionOf = new Int32Array(total).fill(-1);
  let nextRegion = 0;
  for (let start = 0; start < total; start++) {
    if (regionOf[start]! >= 0) continue;
    const sea = isSea(start);
    const high = !sea && elev[start]! >= MOUNTAIN_BARRIER_M;
    if (high) continue;
    const id = nextRegion++;
    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    regionOf[start] = id;
    while (head < tail) {
      const cur = queue[head++]!;
      for (let k = 0; k < 4; k++) {
        const nxt = nb[cur * 4 + k]!;
        if (regionOf[nxt]! >= 0) continue;
        const nSea = isSea(nxt);
        if (nSea !== sea) continue;
        if (!sea && elev[nxt]! >= MOUNTAIN_BARRIER_M) continue;
        regionOf[nxt] = id;
        queue[tail++] = nxt;
      }
    }
  }

  for (let pass = 0; pass < 4; pass++) {
    let assigned = false;
    for (let i = 0; i < total; i++) {
      if (regionOf[i]! >= 0) continue;
      let best = -1;
      let bestElev = Infinity;
      for (let k = 0; k < 4; k++) {
        const nxt = nb[i * 4 + k]!;
        if (regionOf[nxt]! >= 0 && !isSea(nxt) && elev[nxt]! < bestElev) {
          bestElev = elev[nxt]!;
          best = regionOf[nxt]!;
        }
      }
      if (best >= 0) {
        regionOf[i] = best;
        assigned = true;
      }
    }
    if (!assigned) break;
  }
  for (let start = 0; start < total; start++) {
    if (regionOf[start]! >= 0) continue;
    const id = nextRegion++;
    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    regionOf[start] = id;
    while (head < tail) {
      const cur = queue[head++]!;
      for (let k = 0; k < 4; k++) {
        const nxt = nb[cur * 4 + k]!;
        if (regionOf[nxt]! >= 0 || isSea(nxt)) continue;
        regionOf[nxt] = id;
        queue[tail++] = nxt;
      }
    }
  }

  const regionCount = nextRegion;
  const sumX = new Float64Array(regionCount);
  const sumY = new Float64Array(regionCount);
  const sumZ = new Float64Array(regionCount);
  const sumE = new Float64Array(regionCount);
  const maxE = new Float64Array(regionCount).fill(-Infinity);
  const counts = new Int32Array(regionCount);
  const regionLandmass = new Int32Array(regionCount);
  const regionSea = new Uint8Array(regionCount);
  const heart = new Int32Array(regionCount);
  const regionCells: number[][] = Array.from({ length: regionCount }, () => []);

  for (let i = 0; i < total; i++) {
    const r = regionOf[i]!;
    const d = dirs[i]!;
    const e = elev[i]!;
    sumX[r]! += d[0];
    sumY[r]! += d[1];
    sumZ[r]! += d[2];
    sumE[r]! += e;
    if (e > maxE[r]!) maxE[r] = e;
    if (!counts[r] || Math.abs(e) > Math.abs(elev[heart[r]!]!)) heart[r] = i;
    counts[r]!++;
    regionLandmass[r] = landmassOf[i]!;
    regionSea[r] = Number(isSea(i));
    regionCells[r]!.push(i);
  }

  const regions: RegionInfo[] = [];
  for (let r = 0; r < regionCount; r++) {
    const len = Math.hypot(sumX[r]!, sumY[r]!, sumZ[r]!) || 1;
    const c = counts[r]!;
    const mid: Dir3 = [sumX[r]! / len, sumY[r]! / len, sumZ[r]! / len], near = (c: number) => dirs[c]![0] * mid[0] + dirs[c]![1] * mid[1] + dirs[c]![2] * mid[2];
    regions.push({
      id: r,
      address: `${regionSea[r] === 1 ? 'sea' : 'land'}:${gridN}:${heart[r]}`,
      isSea: regionSea[r] === 1,
      landmassId: regionLandmass[r]!,
      cellCount: c,
      areaShare: c / total,
      centerDir: dirs[regionCells[r]!.reduce((best, k) => near(k) > near(best) ? k : best)]!,
      meanElevationM: sumE[r]! / Math.max(1, c),
      maxElevationM: maxE[r]!,
    });
  }

  const cellStepKm = (Math.PI * 0.5 * radiusM) / gridN / 1000;
  const pairCache = new Map<number, BarrierCost>();

  function barrierBetween(a: number, b: number): BarrierCost {
    const ra = regions[a];
    const rb = regions[b];
    if (!ra || !rb) {
      return { sameRegion: false, sameLandmass: false, seaKm: 1e6, maxMountainM: 1e5, greatCircleKm: 1e6 };
    }
    if (a === b) {
      return { sameRegion: true, sameLandmass: true, seaKm: 0, maxMountainM: 0, greatCircleKm: 0 };
    }
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    const key = lo * regionCount + hi;
    const cached = pairCache.get(key);
    if (cached) return cached;

    const gcKm = greatCircleKm(ra.centerDir, rb.centerDir, radiusM);
    const sameLandmass = !ra.isSea && !rb.isSea && ra.landmassId === rb.landmassId;

    let seaKm = 0;
    let maxMountainM = 0;

    if (!ra.isSea && !rb.isSea) {
      if (sameLandmass) {
        seaKm = 0;
        let saddleM = MOUNTAIN_BARRIER_M;
        const cellsA = regionCells[lo]!;
        let minEdgeM = Infinity;
        for (const c of cellsA) {
          for (let k = 0; k < 4; k++) {
            const nxt = nb[c * 4 + k]!;
            if (regionOf[nxt] === hi) {
              minEdgeM = Math.min(minEdgeM, Math.max(elev[c]!, elev[nxt]!));
            }
          }
        }
        if (Number.isFinite(minEdgeM)) saddleM = Math.max(MOUNTAIN_BARRIER_M, minEdgeM);
        maxMountainM = saddleM;
      } else {
        const dist = new Int16Array(total).fill(-1);
        let head = 0;
        let tail = 0;
        for (const c of regionCells[lo]!) {
          dist[c] = 0;
          queue[tail++] = c;
        }
        let seaSteps = gridN * 4;
        while (head < tail) {
          const cur = queue[head++]!;
          const d0 = dist[cur]!;
          if (d0 >= seaSteps) continue;
          for (let k = 0; k < 4; k++) {
            const nxt = nb[cur * 4 + k]!;
            if (regionOf[nxt] === hi) {
              seaSteps = Math.min(seaSteps, d0);
              continue;
            }
            const nextDist = d0 + (isSea(nxt) ? 1 : 0);
            if (dist[nxt]! < 0 || nextDist < dist[nxt]!) {
              dist[nxt] = nextDist;
              queue[tail++] = nxt;
            }
          }
        }
        seaKm = Math.max(cellStepKm, seaSteps * cellStepKm);
        maxMountainM = 0;
      }
    } else if (ra.isSea && rb.isSea) {
      seaKm = gcKm;
      maxMountainM = 1000;
    } else {
      let adjacent = false;
      for (const c of regionCells[lo]!) {
        for (let k = 0; k < 4; k++) {
          if (regionOf[nb[c * 4 + k]!] === hi) {
            adjacent = true;
            break;
          }
        }
        if (adjacent) break;
      }
      seaKm = adjacent ? 0 : gcKm;
    }

    const res: BarrierCost = { sameRegion: false, sameLandmass, seaKm, maxMountainM, greatCircleKm: gcKm };
    pairCache.set(key, res);
    return res;
  }

  return {
    gridN,
    radiusM,
    regions,
    landRegions: regions.filter(r => !r.isSea),
    seaRegions: regions.filter(r => r.isSea),
    regionAt(dir, sea) {
      const own = regions[regionOf[indexAtDir(gridN, dir)]!]!;
      if (sea === undefined || own.isSea === sea) return own;
      let best = -1, nearest = -2;
      for (let i = 0; i < total; i++) {
        if (isSea(i) !== sea) continue;
        const d = dirs[i]!, near = d[0] * dir[0] + d[1] * dir[1] + d[2] * dir[2];
        if (near > nearest) { nearest = near; best = i; }
      }
      return best < 0 ? undefined : regions[regionOf[best]!];
    },
    barrierBetween,
    byTheSea: region => regionCells[region]!.some(c => [0, 1, 2, 3].some(k => isSea(nb[c * 4 + k]!) !== isSea(c))),
  };
}
