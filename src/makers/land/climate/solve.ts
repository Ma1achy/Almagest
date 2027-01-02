import type { Vector3 } from '../../../core/physics/light/sunlight';
import { seaWorldAlbedo } from '../../../core/physics/light/gas/planet-albedo';
import { gridOf } from './grid';
import { greenhouseFromWarmth, redness, type ClimateRecord } from '../../../universe/systems/air/climate/record';
import { finalize } from './solve/finalize';
import { MONTHS, makeState, type ClimateSolution, type SolveOptions } from './solve/state';
import { runYears } from './solve/years';

function firstGreenhouse(record: ClimateRecord): number {
  if ('greenhouse' in record.warmth) return record.warmth.greenhouse;
  const flux = record.sky.suns.reduce((sum, sun) => sum + sun.fluxWm2, 0);
  const albedo = record.hasWater ? seaWorldAlbedo(record.pressurePa, redness(record)) : 0.24;
  return greenhouseFromWarmth(flux, record.warmth.meanSeaLevelK, record.pressurePa, albedo);
}

function coarsen(src: Float32Array, n: number, landOnly?: Float32Array): Float32Array {
  const m = n >> 1, n2 = n * n, m2 = m * m;
  const out = new Float32Array(6 * m2), w = new Float32Array(6 * m2);
  for (let i = 0; i < src.length; i++) {
    const f = Math.floor(i / n2), rem = i - f * n2, y = Math.floor(rem / n), x = rem - y * n;
    const k = f * m2 + (y >> 1) * m + (x >> 1);
    const q = landOnly ? 1 - landOnly[i]! + 1e-6 : 1;
    out[k] = out[k]! + src[i]! * q;
    w[k] = w[k]! + q;
  }
  for (let i = 0; i < out.length; i++) out[i] = out[i]! / Math.max(w[i]!, 1e-12);
  return out;
}

export function* solveClimateSteps(
  record: ClimateRecord,
  elevationM: (dir: Vector3) => number,
  options: SolveOptions = {},
): Generator<void, ClimateSolution> {
  const n = options.n ?? 16;
  const g = gridOf(n);
  const c = g.c;
  const h = new Float32Array(c);
  const depth = new Float32Array(c);
  const sea = new Float32Array(c);

  for (let i = 0; i < c; i++) {
    const z = elevationM([g.dir[3 * i]!, g.dir[3 * i + 1]!, g.dir[3 * i + 2]!]);
    if (record.hasWater && z <= 0) {
      h[i] = 0;
      depth[i] = -z;
      sea[i] = 1;
    } else {
      h[i] = Math.max(0, z);
      depth[i] = 0;
      sea[i] = 0;
    }
  }
  yield;

  if (n >= 16 && (n & 1) === 0) {
    const m = n >> 1;
    const s2 = coarsen(sea, n);
    for (let i = 0; i < s2.length; i++) s2[i] = s2[i]! > 0.5 ? 1 : 0;
    const h2 = coarsen(h, n, sea);
    for (let i = 0; i < h2.length; i++) h2[i] = h2[i]! * (1 - s2[i]!);
    const d2 = coarsen(depth, n);
    const coarse = makeState(record, firstGreenhouse(record), m, h2, d2, s2);
    yield* runYears(coarse, options.coarseYears ?? 4, true);

    const fine = makeState(record, coarse.greenhouse, n, h, depth, sea);
    const cg = coarse.grid, lapse = record.lapseKM;
    const upsample = (src: Float32Array, dst: Float32Array) => {
      for (let i = 0; i < c; i++) dst[i] = cg.read(src, g.dir[3 * i]!, g.dir[3 * i + 1]!, g.dir[3 * i + 2]!);
    };
    const coarseH = new Float32Array(c);
    upsample(coarse.h, coarseH);

    for (let mo = 0; mo < MONTHS; mo++) {
      upsample(coarse.t[mo]!, fine.t[mo]!);
      for (let i = 0; i < c; i++) fine.t[mo]![i] = Math.max(40, fine.t[mo]![i]! + lapse * (coarseH[i]! - fine.h[i]!));
      upsample(coarse.snow[mo]!, fine.snow[mo]!);
      upsample(coarse.soil[mo]!, fine.soil[mo]!);
      upsample(coarse.cloud[mo]!, fine.cloud[mo]!);
      upsample(coarse.vap[mo]!, fine.vap[mo]!);
      upsample(coarse.gust[mo]!, fine.gust[mo]!);
      upsample(coarse.rain[mo]!, fine.rain[mo]!);
      const cw = coarse.wind3[mo]!, fw = fine.wind3[mo]!;
      const idx = new Int32Array(4), wt = new Float32Array(4);
      for (let i = 0; i < c; i++) {
        cg.four(g.dir[3 * i]!, g.dir[3 * i + 1]!, g.dir[3 * i + 2]!, idx, wt);
        let vx = 0, vy = 0, vz = 0;
        for (let q = 0; q < 4; q++) {
          const k = idx[q]!, wq = wt[q]!;
          vx += cw[3 * k]! * wq; vy += cw[3 * k + 1]! * wq; vz += cw[3 * k + 2]! * wq;
        }
        fw[3 * i] = vx; fw[3 * i + 1] = vy; fw[3 * i + 2] = vz;
      }
    }
    upsample(coarse.low, fine.low);
    upsample(coarse.parch, fine.parch);
    upsample(coarse.ground, fine.ground);
    upsample(coarse.store, fine.store);
    upsample(coarse.ice, fine.ice);
    fine.back = coarse.back;
    yield;

    yield* runYears(fine, options.fineYears ?? 2, false);
    return finalize(fine);
  }

  const state = makeState(record, firstGreenhouse(record), n, h, depth, sea);
  yield* runYears(state, options.coarseYears ?? 5, true);
  return finalize(state);
}

export function solveClimate(
  record: ClimateRecord,
  elevationM: (dir: Vector3) => number,
  options: SolveOptions = {},
): ClimateSolution {
  const gen = solveClimateSteps(record, elevationM, options);
  for (;;) {
    const step = gen.next();
    if (step.done) return step.value;
  }
}
