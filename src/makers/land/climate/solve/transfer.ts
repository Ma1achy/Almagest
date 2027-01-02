import { interpolateCell } from '../grid';
import { MONTHS, type SolverState } from './state';

export function transferBetween(coarse: SolverState, fine: SolverState): void {
  const g = fine.grid, c = g.c, lapse = fine.record.lapseKM;
  const cells = new Int32Array(4 * c);
  const weights = new Float64Array(4 * c);
  for (let i = 0; i < c; i++) {
    coarse.grid.four(g.dir[3 * i]!, g.dir[3 * i + 1]!, g.dir[3 * i + 2]!, cells, weights, 4 * i);
  }
  const windWeights = new Float32Array(weights);
  const upsample = (src: Float32Array, dst: Float32Array) => {
    for (let i = 0; i < c; i++) dst[i] = interpolateCell(src, cells, weights, 4 * i);
  };
  const coarseH = new Float32Array(c);
  upsample(coarse.h, coarseH);

  for (let month = 0; month < MONTHS; month++) {
    const temperature = fine.t[month]!;
    upsample(coarse.t[month]!, temperature);
    for (let i = 0; i < c; i++) temperature[i] = Math.max(40, temperature[i]! + lapse * (coarseH[i]! - fine.h[i]!));
    upsample(coarse.snow[month]!, fine.snow[month]!);
    upsample(coarse.soil[month]!, fine.soil[month]!);
    upsample(coarse.cloud[month]!, fine.cloud[month]!);
    upsample(coarse.vap[month]!, fine.vap[month]!);
    upsample(coarse.gust[month]!, fine.gust[month]!);
    upsample(coarse.rain[month]!, fine.rain[month]!);
    const cw = coarse.wind3[month]!, fw = fine.wind3[month]!;
    for (let i = 0; i < c; i++) {
      let vx = 0, vy = 0, vz = 0;
      for (let q = 4 * i; q < 4 * i + 4; q++) {
        const k = 3 * cells[q]!, weight = windWeights[q]!;
        vx += cw[k]! * weight;
        vy += cw[k + 1]! * weight;
        vz += cw[k + 2]! * weight;
      }
      fw[3 * i] = vx;
      fw[3 * i + 1] = vy;
      fw[3 * i + 2] = vz;
    }
  }
  upsample(coarse.low, fine.low);
  upsample(coarse.parch, fine.parch);
  upsample(coarse.ground, fine.ground);
  upsample(coarse.store, fine.store);
  upsample(coarse.ice, fine.ice);
}
