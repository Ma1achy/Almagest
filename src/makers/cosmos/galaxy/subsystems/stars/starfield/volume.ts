import * as det from '../../../../../../core/math/det';
import { MERGER_GRID_N, MERGER_GRID_BOUND, VOL_NR, VOL_NPHI, VOL_R_MAX, VOL_Z } from '../../volume-grid';
import { buildGalaxyScene, type GalaxyScene } from '../../../scene/galaxy-spec';
import { type ProceduralGalaxyParams } from '../../../types';
import { buildGalaxyStructureContext, type GalaxyStructureContext } from '../../galaxy-field';
import { evalSpiralResponse } from '../../disc/stellar-response';
import { evalLocalGalaxyDensity3D, type MergerDensityVolume } from './sampling';

export type { MergerDensityVolume } from './sampling';

export function buildSceneDensityVolume(scene: GalaxyScene, ctxs: readonly GalaxyStructureContext[]): MergerDensityVolume {
  const N = MERGER_GRID_N;
  const tot = N * N * N;
  const dens = new Float32Array(tot);
  const sf = new Float32Array(tot);
  const invSpan = N / (2.0 * MERGER_GRID_BOUND);
  const voxelVol = det.whole((2.0 * MERGER_GRID_BOUND) / N, 3);
  const dZ = VOL_Z.map((_, k) => {
    const lo = k === 0 ? VOL_Z[0]! - (VOL_Z[1]! - VOL_Z[0]!) * 0.5 : 0.5 * (VOL_Z[k - 1]! + VOL_Z[k]!);
    const hi =
      k === VOL_Z.length - 1
        ? VOL_Z[k]! + (VOL_Z[k]! - VOL_Z[k - 1]!) * 0.5
        : 0.5 * (VOL_Z[k]! + VOL_Z[k + 1]!);
    return hi - lo;
  });
  const smp = { x: [0, 0, 0] as [number, number, number], J: new Float64Array(9), stretch: 1, unbound: false };

  const deposit = (wx: number, wy: number, wz: number, wD: number, wSf: number): void => {
    const fx = (wx + MERGER_GRID_BOUND) * invSpan - 0.5;
    const fy = (wy + MERGER_GRID_BOUND) * invSpan - 0.5;
    const fz = (wz + MERGER_GRID_BOUND) * invSpan - 0.5;
    const ix = Math.floor(fx);
    const iy = Math.floor(fy);
    const iz = Math.floor(fz);
    const tx = fx - ix;
    const ty = fy - iy;
    const tz = fz - iz;
    for (let dz = 0; dz <= 1; dz++) {
      const jz = iz + dz;
      if (jz < 0 || jz >= N) continue;
      const wz2 = dz === 0 ? 1 - tz : tz;
      for (let dy = 0; dy <= 1; dy++) {
        const jy = iy + dy;
        if (jy < 0 || jy >= N) continue;
        const wy2 = (dy === 0 ? 1 - ty : ty) * wz2;
        for (let dx = 0; dx <= 1; dx++) {
          const jx = ix + dx;
          if (jx < 0 || jx >= N) continue;
          const w = (dx === 0 ? 1 - tx : tx) * wy2;
          const idx = (jz * N + jy) * N + jx;
          dens[idx] = dens[idx]! + wD * w;
          sf[idx] = sf[idx]! + wSf * w;
        }
      }
    }
  };

  scene.galaxies.forEach((g, gi) => {
    const ctx = ctxs[gi]!;
    const map = g.map;
    const s = map?.scale ?? 1;
    const norm = (s * s * s) / voxelVol;
    for (let ir = 0; ir < VOL_NR; ir++) {
      const r0 = (ir / VOL_NR) * VOL_R_MAX;
      const r1 = ((ir + 1) / VOL_NR) * VOL_R_MAX;
      const r = Math.sqrt(0.5 * (r0 * r0 + r1 * r1));
      const area = (Math.PI * (r1 * r1 - r0 * r0)) / VOL_NPHI;
      for (let ip = 0; ip < VOL_NPHI; ip++) {
        const phi = ((ip + 0.5) * 2.0 * Math.PI) / VOL_NPHI;
        const cx = r * det.cos(phi);
        const cy = r * det.sin(phi);
        const column = evalSpiralResponse(ctx, r, phi, 0);
        for (let iz = 0; iz < VOL_Z.length; iz++) {
          const cz = VOL_Z[iz]!;
          const loc = evalLocalGalaxyDensity3D(ctx, cx, cy, cz, null, column);
          if (loc.totalDens <= 1e-6) continue;
          const m = area * dZ[iz]! * norm;
          if (!map) {
            deposit(cx, cy, cz, loc.totalDens * m, loc.totalDens * loc.sfFrac * m);
            continue;
          }
          const bulge = loc.bulgeDens ?? 0;
          if (bulge > 0) {
            map.map(cx, cy, cz, true, smp);
            deposit(smp.x[0], smp.x[1], smp.x[2], bulge * m, 0);
          }
          const disc = loc.totalDens - bulge;
          map.map(cx, cy, cz, false, smp);
          deposit(smp.x[0], smp.x[1], smp.x[2], disc * m, disc * loc.sfFrac * m);
        }
      }
    }
  });
  return { dens, sf };
}

export function sceneDensityVolumeFor(p: ProceduralGalaxyParams): MergerDensityVolume {
  const scene = buildGalaxyScene(p);
  return buildSceneDensityVolume(
    scene,
    scene.galaxies.map(({ spec }) => buildGalaxyStructureContext(spec.params)),
  );
}
