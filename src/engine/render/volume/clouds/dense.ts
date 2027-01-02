import { latticeWeather } from '../../../../core/random/lattice.twin';
import type { Vector3 } from '../../../../core/math/vec';
import type { VolumeBoundRecord } from '../march';
import { packSkyVolumeBound, type CloudVoxInput } from './pack';

function grad3(h: number, x: number, y: number, z: number): number {
  const a = (h & 1023) * (2 / 1023) - 1;
  const b = ((h >>> 10) & 1023) * (2 / 1023) - 1;
  const c = ((h >>> 20) & 1023) * (2 / 1023) - 1;
  return a * x + b * y + c * z;
}

export const COMPACT_BILLOW_SIDE = 32;
let compactBillowsCache: Float32Array | undefined;

// source: cloud/planet-clouds-4 noise.rs Block::get (periodic 16-cell Worley + 3D gradient noise at compact 32^3).
export function compactBillows(): Float32Array {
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
  column(eastM: number, northM: number): (heightM: number) => number;
}

const FAR_CELLS = 1e3;
function freeWays(filled: Uint8Array, nx: number, nz: number): Float32Array {
  const side = nx + 2, ways = new Float32Array(side * side * (nz + 2)).fill(FAR_CELLS), out = new Float32Array(filled.length);
  const rows = (each: (wide: number, own: number) => void) => { for (let k = 0; k < nz; k++) for (let j = 0; j < nx; j++) each(((k + 1) * side + j + 1) * side + 1, (k * nx + j) * nx); };
  rows((wide, own) => { for (let i = 0; i < nx; i++) if (filled[own + i]) ways[wide + i] = 0; });
  // source: Borgefors (1986), two sweeps over the cells already passed give the way to the nearest full one along sides and corners
  const row = side, layer = side * side, last = ways.length - 1;
  for (const way of [1, -1]) rows((wide, _) => {
    const from = way > 0 ? wide : last - wide, r = way * row, l = way * layer;
    let before = FAR_CELLS;
    for (let i = 0; i < nx; i++) {
      const at = from + way * i, own = ways[at]!;
      if (own > 0) {
        for (let n = 0; n < 4; n++) {
          const o = n ? at - l + (n - 2) * r : at - r, one = ways[o - way]!, two = ways[o]!, three = ways[o + way]!;
          if (one < before) before = one;
          if (two < before) before = two;
          if (three < before) before = three;
        }
        before = Math.min(own, before + 1);
        ways[at] = before;
      } else before = 0;
    }
  });
  rows((wide, own) => { out.set(ways.subarray(wide, wide + nx), own); });
  return out;
}

function denseBlock({ up, halfM, lowM, topM, cellM, column }: DenseGrid): CloudVoxInput {
  const nx = Math.ceil(2 * halfM / cellM) + 4, nz = Math.ceil((topM - lowM) / cellM) + 3, halfKm = nx * cellM / 2000;
  const rawPairs = new Float32Array(2 * nx * nx * nz), filled = new Uint8Array(nx * nx * nz);
  for (let j = 0; j < nx; j++) for (let i = 0; i < nx; i++) {
    const extinctionPerKm = column((i + 0.5 - nx / 2) * cellM, (j + 0.5 - nx / 2) * cellM);
    for (let k = 0; k < nz; k++) {
      const o = (k * nx + j) * nx + i;
      const perKm = extinctionPerKm(lowM + k * cellM);
      rawPairs[2 * o] = perKm;
      filled[o] = Number(perKm > 0);
    }
  }
  freeWays(filled, nx, nz).forEach((cells, o) => { rawPairs[2 * o + 1] = Math.max(0, cells - 1) * cellM * 1e-3; });
  return { c: up, halfKm, nx, nz, cellKm: cellM * 1e-3, rawPairs, foot: new Float32Array(nx * nx), dense: true };
}

// source: OURS, every box that cuts a small cloud reads one block of all of it, so that no joint can show
export function packDenseVolume(grid: DenseGrid, radiusM: number, box: { readonly leastM: Vector3; readonly sizeM: Vector3 }, star: Vector3): VolumeBoundRecord {
  const block = denseBlock(grid);
  let most = 0;
  for (let i = 0; i < block.rawPairs.length; i += 2) most = Math.max(most, block.rawPairs[i]!);
  return { ...packSkyVolumeBound({
    sky: { radiusKm: (radiusM + grid.lowM) * 1e-3, topKm: (block.nz - 1) * block.cellKm, hours: 48, eyeDir: grid.up, flowKmH: [0, 0, 0], starDir: star, quality: 1, lean: true, drawClouds: true, shafts: false,
      billowSide: COMPACT_BILLOW_SIDE, sheets: [], billows: compactBillows(), vox: [block] },
    ...box, up: grid.up, minStepM: 0, maxExtinctionPerM: 2 * most * 1e-3, lamps: [],
  }), sharedBillows: true, dense: true };
}
