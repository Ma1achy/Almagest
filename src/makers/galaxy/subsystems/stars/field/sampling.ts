import { MERGER_GRID_N, MERGER_GRID_BOUND } from '../../volume-grid';
import type { GalaxyStructureContext } from '../../galaxy-field';
import { evalSpiralResponse } from '../../disc/stellar-response';
import { discDensity } from './density';

export interface MergerDensityVolume {
  dens: Float32Array;
  sf: Float32Array;
}

export function sampleMergerVolume(
  vol: MergerDensityVolume,
  x: number,
  y: number,
  z: number,
): { totalDens: number; sfFrac: number } {
  const N = MERGER_GRID_N;
  const invSpan = N / (2.0 * MERGER_GRID_BOUND);
  const fx = (x + MERGER_GRID_BOUND) * invSpan - 0.5;
  const fy = (y + MERGER_GRID_BOUND) * invSpan - 0.5;
  const fz = (z + MERGER_GRID_BOUND) * invSpan - 0.5;
  let gD = 0;
  let gSf = 0;
  if (fx >= 0 && fx < N - 1 && fy >= 0 && fy < N - 1 && fz >= 0 && fz < N - 1) {
    const ix = Math.floor(fx);
    const iy = Math.floor(fy);
    const iz = Math.floor(fz);
    const tx = fx - ix;
    const ty = fy - iy;
    const tz = fz - iz;
    for (let dz = 0; dz <= 1; dz++) {
      const wz = dz === 0 ? 1 - tz : tz;
      for (let dy = 0; dy <= 1; dy++) {
        const wy = (dy === 0 ? 1 - ty : ty) * wz;
        for (let dx = 0; dx <= 1; dx++) {
          const w = (dx === 0 ? 1 - tx : tx) * wy;
          const idx = ((iz + dz) * N + (iy + dy)) * N + (ix + dx);
          gD += vol.dens[idx]! * w;
          gSf += vol.sf[idx]! * w;
        }
      }
    }
  }
  return {
    totalDens: gD,
    sfFrac: gD > 1e-6 ? Math.min(1.0, gSf / gD) : 0,
  };
}

export function evalLocalGalaxyDensity3D(
  ctx: GalaxyStructureContext,
  x: number,
  y: number,
  z: number,
  mergerVol?: MergerDensityVolume | null,
  column?: ReturnType<typeof evalSpiralResponse>,
): { totalDens: number; bulgeDens?: number; sfFrac: number } {
  const p = ctx.params;
  if (p.subjectMode === 'star' || p.subjectMode === 'artefact') {
    return { totalDens: 0, sfFrac: 0 };
  }
  if (mergerVol) {
    return sampleMergerVolume(mergerVol, x, y, z);
  }

  return discDensity(ctx, x, y, z, column);
}
