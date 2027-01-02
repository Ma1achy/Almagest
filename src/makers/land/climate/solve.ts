import type { Vector3 } from '../../../core/physics/light/sunlight';
import { seaWorldAlbedo } from '../../../core/physics/light/gas/planet-albedo';
import { ClimateGrid, gridOf } from './grid';
import { greenhouseFromWarmth, redness, type ClimateRecord } from '../../../universe/systems/air/climate/record';
import { transferBetween } from './solve/transfer';
import { finalize } from './solve/finalize';
import { makeState, type ClimateSolution, type SolveOptions } from './solve/state';
import { runYears } from './solve/years';

const ACCELERATE = false;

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
  return yield* solveOnGrids(record, elevationM, options, n, n >= 16 && (n & 1) === 0);
}

export function* solveOnGrids(
  record: ClimateRecord,
  elevationM: (dir: Vector3) => number,
  options: Omit<SolveOptions, 'n'>,
  mesh: number | ClimateGrid,
  twoLevels: boolean,
): Generator<void, ClimateSolution> {
  const accelerate = options.accelerate ?? ACCELERATE;
  const g = typeof mesh === 'number' ? gridOf(mesh) : mesh;
  const n = g.n;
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

  if (twoLevels) {
    const m = n >> 1;
    const s2 = coarsen(sea, n);
    for (let i = 0; i < s2.length; i++) s2[i] = s2[i]! > 0.5 ? 1 : 0;
    const h2 = coarsen(h, n, sea);
    for (let i = 0; i < h2.length; i++) h2[i] = h2[i]! * (1 - s2[i]!);
    const d2 = coarsen(depth, n);
    const coarse = makeState(record, firstGreenhouse(record), typeof mesh === 'number' ? m : new ClimateGrid(m), h2, d2, s2);
    const coarseYear = yield* runYears(coarse, options.coarseYears ?? 4, true, 0, accelerate);

    const fine = makeState(record, coarse.greenhouse, mesh, h, depth, sea);
    transferBetween(coarse, fine);
    yield;

    const year = yield* runYears(fine, options.fineYears ?? 2, false, coarseYear.returnHeatWm2, accelerate);
    return finalize(fine, year);
  }

  const state = makeState(record, firstGreenhouse(record), mesh, h, depth, sea);
  const year = yield* runYears(state, options.coarseYears ?? 5, true, 0, accelerate);
  return finalize(state, year);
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
