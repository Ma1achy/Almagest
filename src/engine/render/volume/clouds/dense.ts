import { latticeWeather } from '../../../../core/random/lattice.twin';
import type { Vector3 } from '../../../../core/math/vec';
import type { VolumeBoundRecord } from '../march';
import { packSkyVolumeBound, type CloudVoxInput, type Flame } from './pack';

function grad3(h: number, x: number, y: number, z: number): number {
  const a = (h & 1023) * (2 / 1023) - 1;
  const b = ((h >>> 10) & 1023) * (2 / 1023) - 1;
  const c = ((h >>> 20) & 1023) * (2 / 1023) - 1;
  return a * x + b * y + c * z;
}

const COMPACT_BILLOW_SIDE = 32;
let compactBillowsCache: Float32Array | undefined;

// source: cloud/planet-clouds-4 noise.rs Block::get (periodic 16-cell Worley + 3D gradient noise at compact 32^3).
function compactBillows(): Float32Array {
  if (compactBillowsCache) return compactBillowsCache;
  const N = COMPACT_BILLOW_SIDE;
  const M = 16;
  const wrap = (a: number) => ((a % M) + M) % M;
  const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  const out = new Float32Array(N * N * N * 4);
  const step = M / N;
  for (let k = 0; k < N; k++) {
    const qz = k * step, cz = Math.floor(qz), fz = qz - cz, wz = fade(fz);
    for (let j = 0; j < N; j++) {
      const qy = j * step, cy = Math.floor(qy), fy = qy - cy, wy = fade(fy);
      for (let i = 0; i < N; i++) {
        const qx = i * step, cx = Math.floor(qx), fx = qx - cx, wx = fade(fx);
        let d = 9;
        for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const h = latticeWeather(wrap(cx + dx), wrap(cy + dy), wrap(cz + dz), 900);
          const u = cx + dx + (h & 1023) / 1023 - qx;
          const v = cy + dy + ((h >>> 10) & 1023) / 1023 - qy;
          const w = cz + dz + ((h >>> 20) & 1023) / 1023 - qz;
          const dd = u * u + v * v + w * w;
          if (dd < d) d = dd;
        }
        const at = ((k * N + j) * N + i) * 4;
        out[at] = 0.55 - Math.sqrt(d);
        for (let a = 0; a < 3; a++) {
          const seed = 950 + a;
          const gv = (ox: number, oy: number, oz: number) =>
            grad3(latticeWeather(wrap(cx + ox), wrap(cy + oy), wrap(cz + oz), seed), fx - ox, fy - oy, fz - oz);
          out[at + 1 + a] = 3.52 * mix(
            mix(mix(gv(0, 0, 0), gv(1, 0, 0), wx), mix(gv(0, 1, 0), gv(1, 1, 0), wx), wy),
            mix(mix(gv(0, 0, 1), gv(1, 0, 1), wx), mix(gv(0, 1, 1), gv(1, 1, 1), wx), wy),
            wz,
          );
        }
      }
    }
  }
  compactBillowsCache = out;
  return out;
}

interface DenseGrid {
  readonly up: Vector3;
  readonly halfM: number;
  readonly lowM: number;
  readonly topM: number;
  readonly cellM: number;
  readonly flames?: readonly Flame[];
  extinctionPerKm(eastM: number, northM: number, heightM: number): number;
}

function freeWays(filled: Uint8Array, nx: number, nz: number): Float32Array {
  const ways = Float32Array.from(filled, full => full ? 0 : 1e3), at = (i: number, j: number, k: number) => (k * nx + j) * nx + i;
  // source: Borgefors (1986), two sweeps over the cells already passed give the way to the nearest full one along sides and corners
  for (const way of [1, -1]) {
    const order = (n: number) => Array.from({ length: n }, (_, i) => way > 0 ? i : n - 1 - i), across = order(nx);
    for (const k of order(nz)) for (const j of across) for (const i of across) {
      let least = ways[at(i, j, k)]!;
      for (let step = 0; step < 13 && least > 0; step++) {
        const x = i + way * (step % 3 - 1), y = j + way * (Math.floor(step / 3) % 3 - 1), z = k + way * (Math.floor(step / 9) - 1);
        if (x >= 0 && y >= 0 && z >= 0 && x < nx && y < nx && z < nz) least = Math.min(least, 1 + ways[at(x, y, z)]!);
      }
      ways[at(i, j, k)] = least;
    }
  }
  return ways;
}

function denseBlock({ up, halfM, lowM, topM, cellM, extinctionPerKm }: DenseGrid): CloudVoxInput {
  const nx = Math.ceil(2 * halfM / cellM) + 4, nz = Math.ceil((topM - lowM) / cellM) + 3, halfKm = nx * cellM / 2000;
  const rawPairs = new Float32Array(2 * nx * nx * nz), filled = new Uint8Array(nx * nx * nz);
  for (let k = 0, o = 0; k < nz; k++) for (let j = 0; j < nx; j++) for (let i = 0; i < nx; i++, o++) {
    const perKm = extinctionPerKm((i + 0.5 - nx / 2) * cellM, (j + 0.5 - nx / 2) * cellM, lowM + k * cellM);
    rawPairs[2 * o] = perKm;
    filled[o] = Number(perKm > 0);
  }
  freeWays(filled, nx, nz).forEach((cells, o) => { rawPairs[2 * o + 1] = Math.max(0, cells - 1) * cellM * 1e-3; });
  return { c: up, halfKm, nx, nz, cellKm: cellM * 1e-3, rawPairs, foot: new Float32Array(nx * nx), dense: true };
}

// source: OURS, every box that cuts a small cloud reads one block of all of it, so that no joint can show
export function packDenseVolume(grid: DenseGrid, radiusM: number, box: { readonly leastM: Vector3; readonly sizeM: Vector3 }, star: Vector3): VolumeBoundRecord {
  const block = denseBlock(grid), most = block.rawPairs.reduce((top, x, i) => i % 2 ? top : Math.max(top, x), 0);
  return { ...packSkyVolumeBound({
    sky: { radiusKm: (radiusM + grid.lowM) * 1e-3, topKm: (block.nz - 1) * block.cellKm, hours: 48, eyeDir: grid.up, flowKmH: [0, 0, 0], starDir: star, quality: 1, lean: true, drawClouds: true, shafts: false,
      billowSide: COMPACT_BILLOW_SIDE, sheets: [], billows: compactBillows(), vox: [block], flames: grid.flames },
    ...box, up: grid.up, minStepM: 0, maxExtinctionPerM: 2 * most * 1e-3, lamps: [],
  }), sharedBillows: true, dense: true };
}
